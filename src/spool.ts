// The spool: what the two hooks append, and what the follower tails beside the transcripts (spec
// §5.3, U17). One file a session, `~/.uluops/panes/data/<session_id>/spool.jsonl`. Directories are
// `0700` and files `0600`; an existing symlink at the data root, the session folder or the file is
// refused (D98: `O_NOFOLLOW` guards the leaf, and each directory is lstat'd before it's used). The
// panes root itself is resolved once, so a dotfile-managed `~/.uluops/panes` works (D91).
import { closeSync, constants, fstatSync, ftruncateSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, rmdirSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { cells } from './cells.js';
import { closeQuietly, safeOpen } from './safe_open.js';
import { realpathOrSelf, SESSION_ID } from './sessions.js';

export const SPOOL_FILE = 'spool.jsonl';
/** The two hooks (D63). Anything else a payload names is not ours to keep. */
export const HOOK_EVENTS: readonly string[] = ['PermissionRequest', 'SessionEnd'];
/** Names cut here, which is what keeps a spool line short enough for `O_APPEND` to keep whole (D79). */
export const NAME_CELLS = 128;
/** And here, in UTF-8: zero-cell characters (combining marks) cost bytes but no cells. */
export const NAME_BYTES = 512;
/** §5.3: spool folders untouched this long go at the next follower start. */
export const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const APPEND = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** `~/.uluops/panes`, resolved once. Its `data` folder is never followed. */
export function panesRoot(home: string): string {
  return realpathOrSelf(join(home, '.uluops', 'panes'));
}

export function dataRoot(panes: string): string {
  return join(panes, 'data');
}

/** Undefined for an id that fails the pattern: nothing is ever built from one. */
export function spoolPath(panes: string, sessionId: string): string | undefined {
  return SESSION_ID.test(sessionId) ? join(dataRoot(panes), sessionId, SPOOL_FILE) : undefined;
}

/**
 * Cut by cells and by bytes, whole characters only, in one pass. A combining mark is zero cells, so
 * cells alone bound nothing: 3M marks made a 6 MB line, and the old loop re-measured the whole kept
 * text per character (quadratic: 20k marks took 4.3 s). Cells add per code point (`cells` is a sum),
 * so each is measured once, and the loop stops at whichever limit comes first.
 */
function cut(text: string, limit: number): string {
  let kept = '';
  let used = 0;
  let bytes = 0;
  for (const char of text) {
    const size = Buffer.byteLength(char);
    used += cells(char);
    bytes += size;
    if (used > limit || bytes > NAME_BYTES) break;
    kept += char;
  }
  return kept;
}

function name(value: unknown): string | undefined {
  return typeof value === 'string' ? cut(value, NAME_CELLS) : undefined;
}

/**
 * The allow-list (§5.3): the hook's name, the ids, `tool_name`, `agent_type`, `SessionEnd`'s `reason`,
 * and the time it arrived. No content, no paths, no prompts. Undefined for a payload that isn't one
 * of the two hooks or names no valid session, so nothing is written for it.
 */
export function spoolRecord(payload: unknown, tRecvMs: number): string | undefined {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return undefined;
  const p = payload as Record<string, unknown>;
  const event = p['hook_event_name'];
  const session = p['session_id'];
  if (typeof event !== 'string' || !HOOK_EVENTS.includes(event)) return undefined;
  if (typeof session !== 'string' || !SESSION_ID.test(session)) return undefined;
  const kept: Record<string, string> = { session_id: session };
  // An agent id that fails the pattern names no agent file, so it is dropped, not cut.
  if (typeof p['agent_id'] === 'string' && SESSION_ID.test(p['agent_id'])) kept['agent_id'] = p['agent_id'];
  for (const key of ['tool_name', 'agent_type', ...(event === 'SessionEnd' ? ['reason'] : [])]) {
    const value = name(p[key]);
    if (value !== undefined) kept[key] = value;
  }
  return `${JSON.stringify({ event, t_recv: tRecvMs / 1000, payload: kept })}\n`;
}

/**
 * A real directory of ours, made `0700` if it isn't there. False for a link or anything else in its
 * place, for one owned by someone else, and for one others can write to: a line appended under it
 * could land where another user chose (§5.3, P1).
 */
function ensureDir(path: string): boolean {
  try {
    mkdirSync(path, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return false;
  }
  try {
    const stat = lstatSync(path);
    return stat.isDirectory() && stat.uid === process.getuid?.() && (stat.mode & 0o022) === 0;
  } catch {
    return false;
  }
}

/**
 * Appends one spool line. Never throws: a hook prints nothing and exits 0 whatever happens (§5.2).
 * The panes root is made if it's missing; below it, a link anywhere is refused.
 */
export function appendSpool(panes: string, sessionId: string, line: string): boolean {
  const path = spoolPath(panes, sessionId);
  if (path === undefined) return false;
  try {
    mkdirSync(panes, { recursive: true, mode: 0o700 });
  } catch {
    return false;
  }
  if (!ensureDir(dataRoot(panes)) || !ensureDir(join(dataRoot(panes), sessionId))) return false;
  let fd: number;
  try {
    fd = openSync(path, APPEND, 0o600);
  } catch {
    return false; // ELOOP on a symlinked spool, ENXIO on a FIFO with no reader.
  }
  let written: boolean;
  try {
    // One name, ours: a hard link planted at the spool name would take the append into the linked file.
    const stat = fstatSync(fd);
    const ours = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();
    const bytes = Buffer.from(line, 'utf8');
    written = ours && writeSync(fd, bytes) === bytes.length; // One write, so O_APPEND keeps the line whole.
  } catch {
    written = false;
  }
  try {
    closeSync(fd);
  } catch {
    return false; // A failed close can mean the bytes never landed (a full disk, a network home), as init.ts holds.
  }
  return written;
}

/** The marker a hook leaves when it could not record its payload (ship run #21, Alex 2026-11-19). */
export const HOOK_FAILED_FILE = 'hook-failed';

/**
 * Where a lost record's marker goes (Alex 2026-11-19, Q1 B): the session's own folder when the payload
 * named a valid session, so one session's failure is not another's notice; the panes root, machine-wide,
 * when it named none (a cut payload, a bad id). One file per scope, so the last failure's time is what
 * a view reads; a single file naming sessions would let the last writer erase the others.
 */
export function markerPath(panes: string, sessionId?: string): string {
  return sessionId !== undefined && SESSION_ID.test(sessionId) ? join(dataRoot(panes), sessionId, HOOK_FAILED_FILE) : join(panes, HOOK_FAILED_FILE);
}

/**
 * Leaves the marker, with the spool's refusals: no link is followed, and a file that is not ours alone
 * (another owner, or a second name: a hard link) is left untouched. It is opened without `O_TRUNC` and
 * emptied only after that check, since truncating at the open would empty whatever a planted hard link
 * points at. `session` writes the session's own marker; without it, the machine one, which `names` the
 * session it stands in for when that session's folder couldn't take the marker (Alex 2026-11-20), so a
 * view of that session still shows it at any age. True when the whole marker was written; never throws.
 * `write` is `writeSync`'s shape, a parameter so a test can make the write short.
 */
export function markHookFailed(
  panes: string,
  at: { readonly session?: string | undefined; readonly names?: string | undefined } = {},
  write: (fd: number, bytes: Buffer) => number = writeSync,
): boolean {
  const session = at.session !== undefined && SESSION_ID.test(at.session) ? at.session : undefined;
  const names = session === undefined && at.names !== undefined && SESSION_ID.test(at.names) ? ` ${at.names}` : '';
  try {
    mkdirSync(panes, { recursive: true, mode: 0o700 });
  } catch {
    return false;
  }
  if (session !== undefined && !(ensureDir(dataRoot(panes)) && ensureDir(join(dataRoot(panes), session)))) return false;
  let fd: number;
  try {
    fd = openSync(markerPath(panes, session), constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  } catch {
    return false; // ELOOP on a link, ENXIO on a FIFO with no reader.
  }
  let marked: boolean;
  try {
    const stat = fstatSync(fd);
    const mine = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();
    if (mine) ftruncateSync(fd);
    const bytes = Buffer.from(`${Date.now()}${names}\n`, 'utf8');
    marked = mine && write(fd, bytes) === bytes.length;
  } catch {
    marked = false;
  }
  try {
    closeSync(fd);
  } catch {
    return false; // As the spool holds: a failed close can mean the write never landed.
  }
  return marked;
}

/** A marker is a time and, for the machine one, at most a session id: well under this. */
const MARKER_BYTES = 128;

/** A marker's time, and the session it names if any: a regular file of ours with one name, never a link. */
function readMarker(path: string): { readonly t: number; readonly names: string | undefined } | undefined {
  const opened = safeOpen(path);
  if (!opened.ok) return undefined;
  try {
    const { stat } = opened;
    if (stat.nlink !== 1 || stat.uid !== process.getuid?.()) return undefined;
    let text = '';
    try {
      const buffer = Buffer.alloc(MARKER_BYTES);
      text = buffer.toString('utf8', 0, readSync(opened.fd, buffer, 0, MARKER_BYTES, 0));
    } catch {
      text = ''; // Unreadable contents name no session; the marker's time still stands.
    }
    // Only ever compared with a view's own, valid, session id, so an id here needs no check of its own.
    return { t: stat.mtimeMs, names: text.trim().split(' ')[1] };
  } finally {
    closeQuietly(opened.fd);
  }
}

/** A real directory of ours: a session folder that is a link is never read through. */
function ownDir(path: string): boolean {
  try {
    const stat = lstatSync(path);
    return stat.isDirectory() && stat.uid === process.getuid?.();
  } catch {
    return false;
  }
}

/**
 * When a hook last failed to record, in ms, by scope (Q1 B). `session` is this session's own failure:
 * its marker, or the machine one when that names this session (the fallback). `machine` is the machine
 * marker whatever it names. Each is undefined when it is not there. A session marker under a linked
 * folder is not read.
 */
export interface HookFailures {
  readonly session: number | undefined;
  readonly machine: number | undefined;
}

export function hookFailures(panes: string, sessionId?: string): HookFailures {
  const valid = sessionId !== undefined && SESSION_ID.test(sessionId);
  const own = valid && ownDir(dataRoot(panes)) && ownDir(join(dataRoot(panes), sessionId)) ? readMarker(markerPath(panes, sessionId))?.t : undefined;
  const machine = readMarker(markerPath(panes));
  const standIn = valid && machine?.names === sessionId ? machine.t : undefined;
  const times = [own, standIn].filter((t): t is number => t !== undefined);
  return { session: times.length === 0 ? undefined : Math.max(...times), machine: machine?.t };
}

/** Removes one session's spool folder: the spool and its marker if each is a regular file, then the folder if empty. */
function removeSpool(dir: string): boolean {
  try {
    for (const name of [SPOOL_FILE, HOOK_FAILED_FILE]) {
      const file = join(dir, name);
      if (lstatSync(file, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(file);
    }
    rmdirSync(dir); // Fails on anything left inside: that is not ours.
    return true;
  } catch {
    return false;
  }
}

/** The newest time anything in a spool folder was touched: the folder, its spool, its marker. */
function touched(dir: string): number {
  const times = [lstatSync(dir).mtimeMs];
  for (const name of [SPOOL_FILE, HOOK_FAILED_FILE]) {
    const file = lstatSync(join(dir, name), { throwIfNoEntry: false });
    if (file !== undefined) times.push(file.mtimeMs);
  }
  return Math.max(...times);
}

/**
 * Retention (§5.3): only real directories under the data root whose names match the id pattern are
 * touched, and nothing is followed. `'all'` removes every one (uninstall). Returns
 * how many went. A data root that is a link is left alone. `keep` names a session whose folder is never
 * removed (the follower's bound session, read right after the sweep).
 */
export function sweepSpools(panes: string, nowMs: number, olderThanMs: number | 'all' = RETENTION_MS, keep?: string): number {
  const root = dataRoot(panes);
  let entries;
  try {
    if (!lstatSync(root).isDirectory()) return 0;
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !SESSION_ID.test(entry.name)) continue;
    if (entry.name === keep) continue; // The session the follower is bound to stays, however old its spool.
    const dir = join(root, entry.name);
    try {
      if (olderThanMs !== 'all' && nowMs - touched(dir) < olderThanMs) continue;
    } catch {
      continue;
    }
    if (removeSpool(dir)) removed += 1;
  }
  return removed;
}
