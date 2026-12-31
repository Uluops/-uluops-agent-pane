// The spool: what the two hooks append, and what the follower tails beside the transcripts (spec
// §5.3, U17). One file a session, `~/.uluops/panes/data/<session_id>/spool.jsonl`. Directories are
// `0700` and files `0600`; an existing symlink at the data root, the session folder or the file is
// refused (D98: `O_NOFOLLOW` guards the leaf, and each directory is lstat'd before it's used). The
// panes root itself is resolved once, so a dotfile-managed `~/.uluops/panes` works (D91).
import { closeSync, constants, fstatSync, ftruncateSync, lstatSync, lutimesSync, mkdirSync, openSync, readdirSync, readSync, rmdirSync, unlinkSync, writeSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { closeQuietly, safeOpen } from './safe_open.js';
import { realpathOrSelf, SESSION_ID } from './sessions.js';

export { HOOK_EVENTS, NAME_BYTES, NAME_CELLS, spoolRecord } from './spool_record.js';

/** §5.3: spool folders untouched this long go at the next follower start. */
export const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export const SPOOL_FILE = 'spool.jsonl';
const APPEND = constants.O_RDWR | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/**
 * `os.homedir()` returns `HOME` as it stands, so an empty one, which `HOME="$HOME"` makes of one that is not set, put
 * the spool under the session's own folder, where no view looks (ship run #78). A `HOME` that is no absolute path
 * gives way to the account's own home. Throws when there is neither. `CHECK` (install.ts) holds the same rule.
 */
export function homeFolder(named: () => string = homedir, account: () => string = () => userInfo().homedir): string {
  const home = named();
  if (isAbsolute(home)) return home;
  const own = account();
  if (!isAbsolute(own)) throw new Error('no home folder');
  return own;
}

/**
 * `~/.uluops/panes`, resolved once. A `data` folder that is a link is refused by the writes and sweeps here
 * (`appendSpool`, `sweepSpools`) and followed by the reads (discovery, `follow`): only the user can make it in a
 * folder created 0700, and whoever can could write the spool itself (spec §9.1). Until ship run #89 (O-1) this said
 * the folder is never followed.
 */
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
    return false; // ELOOP on a symlinked spool. A FIFO opens, and is refused below.
  }
  let written: boolean;
  try {
    // One name, ours: a hard link planted at the spool name would take the append into the linked file.
    const stat = fstatSync(fd);
    const ours = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();
    // A write cut short (a full disk) leaves a line with no newline, and this one glued to it would be lost with it,
    // reported as recorded (ship run #72): so it starts a line of its own. Never truncated back: another hook may
    // have written since.
    const last = Buffer.alloc(1);
    const torn = ours && stat.size > 0 && (readSync(fd, last, 0, 1, stat.size - 1) !== 1 || last[0] !== 0x0a);
    const bytes = Buffer.from(torn ? `\n${line}` : line, 'utf8');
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

/** `hook-failed.<session>`: a stand-in marker in the panes root, one file per session (D216). */
const STAND_IN = new RegExp(`^${HOOK_FAILED_FILE}\\.(.+)$`);

/**
 * The stand-in for a session whose own folder couldn't take its marker (Alex 2026-11-20): in the panes
 * root, one file per session, so no later failure, named or not, overwrites it. Ship run #26 found the
 * first form, the machine marker naming the session, erased by the next machine-wide write: the very
 * last-writer shape D216 rejects. Undefined for an id the pattern refuses.
 */
export function standInPath(panes: string, sessionId: string): string | undefined {
  return SESSION_ID.test(sessionId) ? join(panes, `${HOOK_FAILED_FILE}.${sessionId}`) : undefined;
}

/**
 * Leaves the marker, with the spool's refusals: no link is followed, and a file that is not ours alone
 * (another owner, or a second name: a hard link) is left untouched. It is opened without `O_TRUNC` and
 * emptied only after that check, since truncating at the open would empty whatever a planted hard link
 * points at. `session` writes the session's own marker; else `standIn` writes that session's stand-in in
 * the panes root, for when its folder couldn't take the marker, so a view of it still shows it at any
 * age; else the machine one. An id the pattern refuses counts as none. True when the whole marker was
 * written; never throws. `write` is `writeSync`'s shape, a parameter so a test can make the write short.
 */
export function markHookFailed(
  panes: string,
  at: { readonly session?: string | undefined; readonly standIn?: string | undefined } = {},
  write: (fd: number, bytes: Buffer) => number = writeSync,
): boolean {
  const session = at.session !== undefined && SESSION_ID.test(at.session) ? at.session : undefined;
  const standIn = session === undefined && at.standIn !== undefined ? standInPath(panes, at.standIn) : undefined;
  try {
    mkdirSync(panes, { recursive: true, mode: 0o700 });
  } catch {
    return false;
  }
  if (session !== undefined && !(ensureDir(dataRoot(panes)) && ensureDir(join(dataRoot(panes), session)))) return false;
  let fd: number;
  try {
    fd = openSync(standIn ?? markerPath(panes, session), constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  } catch {
    return false; // ELOOP on a link, ENXIO on a FIFO with no reader.
  }
  let marked: boolean;
  try {
    const stat = fstatSync(fd);
    const mine = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();
    if (mine) ftruncateSync(fd);
    const bytes = Buffer.from(`${Date.now()}\n`, 'utf8');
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

/**
 * A marker's time, its mtime: a regular file of ours with one name, never a link. What it holds is not
 * read: the scope is in its path, and the time in its contents is for a person looking at the file.
 */
function readMarker(path: string): number | undefined {
  const opened = safeOpen(path);
  if (!opened.ok) return undefined;
  try {
    const { stat } = opened;
    return stat.nlink === 1 && stat.uid === process.getuid?.() ? stat.mtimeMs : undefined;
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
 * its marker or its stand-in, the later. `machine` is the marker of a payload that named no session.
 * Each is undefined when it is not there. A session marker under a linked folder is not read.
 */
export interface HookFailures {
  readonly session: number | undefined;
  readonly machine: number | undefined;
}

export function hookFailures(panes: string, sessionId?: string): HookFailures {
  const valid = sessionId !== undefined && SESSION_ID.test(sessionId);
  const own = valid && ownDir(dataRoot(panes)) && ownDir(join(dataRoot(panes), sessionId)) ? readMarker(markerPath(panes, sessionId)) : undefined;
  const standInFile = sessionId === undefined ? undefined : standInPath(panes, sessionId);
  const standIn = standInFile === undefined ? undefined : readMarker(standInFile);
  const times = [own, standIn].filter((t): t is number => t !== undefined);
  return { session: times.length === 0 ? undefined : Math.max(...times), machine: readMarker(markerPath(panes)) };
}

/**
 * What a sweep could not clear (review run #77): the first failure's code, kept so a reader can say on quit that
 * old records were left (DB-132). Before, every error was swallowed and the quit line could never print. Two codes
 * are not failures: `ENOENT`, something already gone (another sweep, a race), and `ENOTEMPTY`, a folder holding
 * what is not ours, which the sweep leaves by design. Neither leaves anything the sweep was due to clear.
 */
export interface SweepFault {
  code: string | null;
  /** The failure `code` names. */
  cause?: unknown;
}

const NOT_FAILURES: readonly string[] = ['ENOENT', 'ENOTEMPTY'];

function noteFault(fault: SweepFault | undefined, error: unknown): void {
  if (fault === undefined || fault.code !== null) return;
  const code = (error as { code?: unknown } | null)?.code;
  const text = typeof code === 'string' ? code : 'unknown';
  if (NOT_FAILURES.includes(text)) return;
  fault.code = text;
  fault.cause = error;
}

/** Removes one session's spool folder: the spool and its marker if each is a regular file, then the folder if empty. */
function removeSpool(dir: string, fault?: SweepFault): boolean {
  try {
    for (const name of [SPOOL_FILE, HOOK_FAILED_FILE]) {
      const file = join(dir, name);
      if (lstatSync(file, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(file);
    }
    rmdirSync(dir); // Fails on anything left inside: that is not ours.
    return true;
  } catch (error) {
    noteFault(fault, error);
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

/** A stand-in's mtime when it is a regular file: a link or anything else is no stand-in. */
function standInTime(panes: string, sessionId: string): number | undefined {
  const path = standInPath(panes, sessionId);
  const stat = path === undefined ? undefined : lstatSync(path, { throwIfNoEntry: false });
  return stat?.isFile() === true ? stat.mtimeMs : undefined;
}

/** A session folder's `touched()`, when it is a real directory; undefined when absent or not one. */
function folderTime(panes: string, sessionId: string): number | undefined {
  const dir = join(dataRoot(panes), sessionId);
  try {
    return lstatSync(dir).isDirectory() ? touched(dir) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * When a session was last touched, for retention: the newest of its folder, spool and own marker
 * (`touched()`) and its stand-in. One clock for both, so a stand-in lives as long as its session and a
 * fresh stand-in keeps an old folder, as the session's own marker does. Ship run #27 (code-auditor) found
 * the stand-in going on its own age alone: another session's follower erased a live session's notice.
 */
function sessionTime(panes: string, sessionId: string): number | undefined {
  const times = [folderTime(panes, sessionId), standInTime(panes, sessionId)].filter((t): t is number => t !== undefined);
  return times.length === 0 ? undefined : Math.max(...times);
}

/**
 * Retention (§5.3): only real directories under the data root whose names match the id pattern are
 * touched, and nothing is followed. `'all'` removes every one (uninstall). Returns
 * how many went. A data root that is a link is left alone. `keep` names the sessions whose folders are never
 * removed: the follower's bound session, read right after the sweep, or every session the dashboard lists
 * (dashboard spec §5.5), whose window can reach past `RETENTION_MS`. A session's age is `sessionTime`:
 * its folder and its stand-in go together. Stand-ins are not counted: they are a session's marker, not
 * its spool.
 */
export function sweepSpools(
  panes: string,
  nowMs: number,
  olderThanMs: number | 'all' = RETENTION_MS,
  keep: ReadonlySet<string> = new Set(),
  fault?: SweepFault,
): number {
  const removed = sweepFolders(panes, nowMs, olderThanMs, keep, fault);
  sweepStandIns(panes, nowMs, olderThanMs, keep, fault);
  return removed;
}

/**
 * A reader keeps the folders of the sessions it reads fresh (Alex 2026-12-10, review run #76): retention judges a
 * session by its folder's time among others (`touched()`), so a folder set to now is one no process sweeps for
 * `RETENTION_MS`, whoever sweeps and whatever that process lists. Without it, a dashboard's hourly sweep took the
 * spool of an old session a `follow` elsewhere was reading, and a `follow` starting took a wide dashboard's listed
 * spools. Only the folder is set, never the spool file: discovery dates a session by the file (recency, the prompt
 * screen), so setting the file would make an old session look new. Real directories only, a link never followed
 * (`lutimesSync`). A session with none gets none: there is no spool to keep.
 */
export function keepFresh(panes: string, ids: ReadonlySet<string>, nowMs: number, fault?: SweepFault): void {
  const root = dataRoot(panes);
  try {
    if (!lstatSync(root).isDirectory()) return;
  } catch (error) {
    noteFault(fault, error);
    return;
  }
  const at = nowMs / 1000;
  for (const id of ids) {
    if (!SESSION_ID.test(id)) continue;
    const dir = join(root, id);
    try {
      if (lstatSync(dir).isDirectory()) lutimesSync(dir, at, at);
    } catch (error) {
      // Retention then judges it by what it has, so another reader's sweep can take a session that is open here
      // (ship run #58). Gone is no fault.
      noteFault(fault, error);
    }
  }
}

/** Retention for a reader (§5.5): the sessions it reads kept fresh, then everything older than `RETENTION_MS` swept,
 *  those sessions kept. `follow` runs it at its start; the dashboard after its first discovery, then hourly. The
 *  sweep runs to its end; if anything due could not be cleared, it then throws an error carrying the first failure's
 *  code, which each reader keeps for its line on quit (DB-132, review run #77). `keepFresh` reports the
 *  same way: a session it could not mark can be swept by another reader while it is open here (ship run #58). */
export function retainSpools(panes: string, nowMs: number, keep: ReadonlySet<string>): number {
  const fault: SweepFault = { code: null };
  keepFresh(panes, keep, nowMs, fault);
  const removed = sweepSpools(panes, nowMs, RETENTION_MS, keep, fault);
  if (fault.code !== null) throw Object.assign(new Error(`spool sweep left records (${fault.code})`, { cause: fault.cause }), { code: fault.code });
  return removed;
}

function sweepFolders(panes: string, nowMs: number, olderThanMs: number | 'all', keep: ReadonlySet<string>, fault?: SweepFault): number {
  const root = dataRoot(panes);
  let entries;
  try {
    if (!lstatSync(root).isDirectory()) return 0;
    entries = readdirSync(root, { withFileTypes: true });
  } catch (error) {
    noteFault(fault, error);
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !SESSION_ID.test(entry.name)) continue;
    if (keep.has(entry.name)) continue; // A session being read stays, however old its spool.
    const dir = join(root, entry.name);
    try {
      if (olderThanMs !== 'all' && nowMs - Math.max(touched(dir), standInTime(panes, entry.name) ?? -Infinity) < olderThanMs) continue;
    } catch (error) {
      noteFault(fault, error);
      continue;
    }
    if (removeSpool(dir, fault)) removed += 1;
  }
  return removed;
}

/**
 * What `hooks uninstall` clears after the sweep (PC-8): the machine-wide marker, which no sweep takes since it names no
 * session, then `data`, `panes` and `~/.uluops`, each only when it is a real folder and empty. A theme of the person's
 * own, or another UluOps tool's file, keeps the folder that holds it. `home` and not the resolved panes root: a
 * dotfile-managed link (D91) and the folder it leads to are the person's, and removing the folder would leave the link
 * pointing at nothing. The next view or hook makes the folders again.
 */
export function clearPanes(home: string, fault?: SweepFault): void {
  const uluops = join(home, '.uluops');
  const panes = join(uluops, 'panes');
  const root = realpathOrSelf(panes);
  try {
    const marker = markerPath(root);
    if (lstatSync(marker, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(marker);
  } catch (error) {
    noteFault(fault, error);
  }
  for (const dir of [dataRoot(root), panes, uluops]) {
    try {
      if (lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true) rmdirSync(dir);
    } catch (error) {
      noteFault(fault, error); // `ENOTEMPTY` is not a failure: something there is not ours to clear.
    }
  }
}

/**
 * The stand-ins' share of retention: regular files named for a valid id, in a panes root that is a real
 * directory, aged by `sessionTime`, so a live session's folder keeps its stand-in.
 */
function sweepStandIns(panes: string, nowMs: number, olderThanMs: number | 'all', keep: ReadonlySet<string>, fault?: SweepFault): void {
  let entries;
  try {
    if (!lstatSync(panes).isDirectory()) return;
    entries = readdirSync(panes, { withFileTypes: true });
  } catch (error) {
    noteFault(fault, error);
    return;
  }
  for (const entry of entries) {
    const id = STAND_IN.exec(entry.name)?.[1];
    if (!entry.isFile() || id === undefined || !SESSION_ID.test(id) || keep.has(id)) continue;
    const file = join(panes, entry.name);
    try {
      if (olderThanMs === 'all' || nowMs - (sessionTime(panes, id) ?? lstatSync(file).mtimeMs) >= olderThanMs) unlinkSync(file);
    } catch (error) {
      // Gone already (not a failure), or not ours to remove: the next sweep tries again, and the reader says so on quit.
      noteFault(fault, error);
    }
  }
}
