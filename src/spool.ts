// The spool: what the two hooks append, and what the follower tails beside the transcripts (spec
// §5.3, U17). One file a session, `~/.uluops/panes/data/<session_id>/spool.jsonl`. Directories are
// `0700` and files `0600`; an existing symlink at the data root, the session folder or the file is
// refused (D98: `O_NOFOLLOW` guards the leaf, and each directory is lstat'd before it's used). The
// panes root itself is resolved once, so a dotfile-managed `~/.uluops/panes` works (D91).
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, rmdirSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { cells } from './cells.js';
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
 * Leaves the marker: the hook still exits 0, but a lost record is not silent, since the follower reads
 * the marker's time. Best effort and never throws, with the spool's refusals (a link, a file not ours).
 */
export function markHookFailed(panes: string): void {
  try {
    mkdirSync(panes, { recursive: true, mode: 0o700 });
    const fd = openSync(join(panes, HOOK_FAILED_FILE), constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
    try {
      const stat = fstatSync(fd);
      if (stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.()) writeSync(fd, `${Date.now()}\n`);
    } finally {
      closeSync(fd);
    }
  } catch {
    // AUDIT-OK: this is the hook's last resort; nothing further can be recorded, and a hook never fails its caller.
  }
}

/** When a hook last left the marker, in ms. Undefined when there is none, or it is a link or not ours. */
export function hookFailedAt(panes: string): number | undefined {
  try {
    const stat = lstatSync(join(panes, HOOK_FAILED_FILE));
    return stat.isFile() && stat.uid === process.getuid?.() ? stat.mtimeMs : undefined;
  } catch {
    return undefined;
  }
}

/** Removes one session's spool folder: the file if it's a regular file, then the folder if empty. */
function removeSpool(dir: string): boolean {
  const file = join(dir, SPOOL_FILE);
  try {
    if (lstatSync(file, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(file);
    rmdirSync(dir); // Fails on anything left inside: that is not ours.
    return true;
  } catch {
    return false;
  }
}

/** The newest time anything in a spool folder was touched. */
function touched(dir: string): number {
  const times = [lstatSync(dir).mtimeMs];
  const file = lstatSync(join(dir, SPOOL_FILE), { throwIfNoEntry: false });
  if (file !== undefined) times.push(file.mtimeMs);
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
