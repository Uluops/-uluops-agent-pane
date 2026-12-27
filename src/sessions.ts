// Discovery: what sessions exist under ~/.claude/projects. Reads names and stats only, never a
// transcript's content. A name failing its pattern is skipped, so everything this returns is
// safe to print. `~/.claude` means $CLAUDE_CONFIG_DIR when set (spec §5.2).
import { readdirSync, realpathSync, statSync, type Dirent } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { SESSION_ID } from './ids.js';
import { statOf } from './safe_open.js';

export { SESSION_ID } from './ids.js';
/** What `ingest` reads and `sessions` counts, so the two can't disagree on what an agent file is. */
export const AGENT_FILE = /^agent-([A-Za-z0-9_-]{8,64})\.jsonl$/;
/** D113. No dot, so `.` and `..` can't pass. */
export const SLUG = /^[A-Za-z0-9_-]+$/;

export interface Roots {
  readonly projects: string;
}

export interface Session {
  readonly id: string;
  readonly slug: string;
  readonly transcript: string;
  readonly mtimeMs: number;
}

/** The root is resolved once, at start, so a dotfile-managed folder works (D91). */
export function resolveRoots(env: NodeJS.ProcessEnv, home: string): Roots {
  return { projects: realpathOrSelf(join(env['CLAUDE_CONFIG_DIR'] || join(home, '.claude'), 'projects')) };
}

/** `CLAUDE_CONFIG_DIR` is set and names nothing (issue 1be7ebbc). Without it, a missing `~/.claude` is a Claude Code that
 *  has not run yet. Any other fault is left to the read, which names it. */
export function configDirGone(env: NodeJS.ProcessEnv): boolean {
  const dir = env['CLAUDE_CONFIG_DIR'];
  if (dir === undefined || dir === '') return false;
  try {
    return statSync(dir, { throwIfNoEntry: false }) === undefined;
  } catch {
    return false;
  }
}

export function realpathOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path; // Not there yet: a session writes nothing until its first message (MS-2).
  }
}

/** A folder that is there and was not read: its slug, or '' for the projects folder itself, and the error's code or `a link`. */
export interface ReadFault {
  readonly folder: string;
  readonly code: string;
}

function entries(dir: string, failed?: (code: string) => void): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (code !== 'ENOENT') failed?.(typeof code === 'string' ? code : 'unknown'); // Not there yet is no fault.
    return [];
  }
}

/** Sessions in one project folder. `isFile()` is false for a symlink, so one is never listed. */
export function sessionsIn(roots: Roots, slug: string, faults?: ReadFault[]): Session[] {
  const found: Session[] = [];
  for (const entry of entries(join(roots.projects, slug), (code) => faults?.push({ folder: slug, code }))) {
    const id = entry.name.slice(0, -'.jsonl'.length);
    if (!entry.isFile() || !entry.name.endsWith('.jsonl') || !SESSION_ID.test(id)) continue;
    const transcript = join(roots.projects, slug, entry.name);
    const stat = statOf(transcript); // A live store: it can vanish.
    if (stat !== undefined) found.push({ id, slug, transcript, mtimeMs: stat.mtimeMs });
  }
  return found;
}

const newestFirst = (a: Session, b: Session): number => b.mtimeMs - a.mtimeMs || a.id.localeCompare(b.id);

/**
 * The linked project folders whose sessions no list holds (ship run #79). A link is not read (D113), so one to a folder
 * outside the root is as unread as one that refuses, and is named with them. One to a project folder beside it hides
 * nothing: that folder is listed under its own name.
 */
export function linkedFolders(projects: string, entries: readonly { readonly name: string; isSymbolicLink(): boolean }[]): string[] {
  return entries
    .filter((entry) => entry.isSymbolicLink() && SLUG.test(entry.name))
    .map((entry) => entry.name)
    .filter((slug) => {
      const target = realpathOrSelf(join(projects, slug));
      try {
        return statSync(target).isDirectory() && dirname(target) !== projects;
      } catch {
        return false; // It leads nowhere, so nothing is hidden behind it.
      }
    });
}

/** The newest copy of each session: a folder renamed or copied leaves the same id in two, and it is one session, the one
 *  still being written (ship run #79). Equal times go to the path, so the choice is stable. */
export function newestCopies<T extends Pick<Session, 'id' | 'transcript' | 'mtimeMs'>>(sessions: readonly T[]): T[] {
  const kept = new Map<string, T>();
  for (const one of sessions) {
    const held = kept.get(one.id);
    if (held === undefined || one.mtimeMs > held.mtimeMs || (one.mtimeMs === held.mtimeMs && one.transcript < held.transcript)) kept.set(one.id, one);
  }
  return [...kept.values()];
}

/** Every session under the root, newest first; equal times fall back to the id, so order is stable. `faults` collects
 *  the folders that were not read, whose sessions are missing from the list (review run #55). */
export function listSessions(roots: Roots, faults?: ReadFault[]): Session[] {
  const folders = entries(roots.projects, (code) => faults?.push({ folder: '', code }));
  if (faults !== undefined) for (const folder of linkedFolders(roots.projects, folders)) faults.push({ folder, code: 'a link' });
  const found = folders
    .filter((entry) => entry.isDirectory() && SLUG.test(entry.name))
    .flatMap((entry) => sessionsIn(roots, entry.name, faults));
  return newestCopies(found).sort(newestFirst);
}

/**
 * The same sessions dated as the dashboard dates them (`Discovery`, dashboard spec §5.1): the newest of the
 * transcript, its agents' files and its spool. A main thread waiting on its agents writes nothing, so by its
 * transcript alone a busy session read as old, and `--since` left it out (review run #55). Every session's agent
 * files are looked at: which one is newest is not known before. `follow`'s guess still goes by the transcript.
 */
export function byActivity(sessions: readonly Session[], spoolOf: (id: string) => string | undefined): Session[] {
  return sessions
    .map((session) => {
      const spool = spoolOf(session.id);
      const times = [...agentFiles(session), ...(spool === undefined ? [] : [spool])].map((path) => statOf(path)?.mtimeMs ?? 0);
      return { ...session, mtimeMs: times.reduce((latest, t) => Math.max(latest, t), session.mtimeMs) };
    })
    .sort(newestFirst);
}

/**
 * The folder name Claude Code files a session under: the launch cwd with every character that isn't
 * an ASCII letter or digit turned to `-` (298 of 298 sessions, spec §5.2). `follow`'s guess and
 * `sessions --folder` both use it, so the two can't disagree on what a folder's sessions are.
 */
export function slugOf(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, '-');
}

/** D178. `sessions` prints this many unless `--all`. */
export const SESSIONS_SHOWN = 20;

const AGE_UNIT: Readonly<Record<string, number>> = { m: 60_000, h: 3_600_000, d: 86_400_000 };

/**
 * D178. `--since` in the age column's own units: a whole number from 1, then `m`, `h` or `d`. The
 * column rounds down, so a row printed `2h` is anywhere from 2h00m to 2h59m old; `--since 2h` keeps
 * every row printed 2h or less (Alex 2026-11-15). This returns the first age it drops, N + 1 units.
 * Undefined for anything else.
 */
export function parseSince(text: string): number | undefined {
  const match = /^([1-9][0-9]{0,4})([mhd])$/.exec(text);
  if (match === null) return undefined;
  return (Number(match[1]) + 1) * (AGE_UNIT[match[2] as string] as number);
}

/** The working folder, or undefined when it has been deleted: `process.cwd()` throws there, which ended every command
 *  run from a removed worktree, `follow --session` too, with an internal error (ship run #58). */
export function workingFolder(): string | undefined {
  try {
    return process.cwd();
  } catch {
    return undefined;
  }
}

/**
 * D178. The folder name Claude Code files a session launched from `path` under. It files by the
 * launch folder's real path in the case on disk, so the path goes through `realpathSync.native`,
 * which also gives that case on macOS (the JS `realpathSync` keeps the case typed). A folder that no
 * longer exists, a deleted scratchpad, resolves its longest existing ancestor and keeps the rest, so
 * `/tmp/gone` still names `-private-tmp-gone`.
 */
export function folderSlug(path: string, cwd: string): string {
  const whole = resolve(cwd, path);
  const rest: string[] = [];
  for (let head = whole; ; head = dirname(head)) {
    try {
      return slugOf(join(realpathSync.native(head), ...rest));
    } catch {
      if (dirname(head) === head) return slugOf(whole);
      rest.unshift(basename(head));
    }
  }
}

export interface Selection {
  /** Exact folder name; a substring would match every scratchpad under the same home. */
  readonly slug?: string;
  /** Keep a session younger than this, from `parseSince`; a file from the future is negative, so it is kept. */
  readonly sinceMs?: number;
  /** Keep at most this many, newest first; undefined keeps all. */
  readonly limit?: number;
}

/** D178. Filters a newest-first list, then cuts it; `older` counts what the cut left out, not what the filters did. */
export function selectSessions(
  sessions: readonly Session[],
  nowMs: number,
  { slug, sinceMs, limit }: Selection,
): { readonly shown: readonly Session[]; readonly older: number } {
  const kept = sessions.filter(
    (s) => (slug === undefined || s.slug === slug) && (sinceMs === undefined || nowMs - s.mtimeMs < sinceMs),
  );
  const shown = limit === undefined ? kept : kept.slice(0, limit);
  return { shown, older: kept.length - shown.length };
}

function agentFiles(session: Session): string[] {
  const dir = join(session.transcript.slice(0, -'.jsonl'.length), 'subagents');
  return entries(dir).flatMap((e) => (e.isFile() && AGENT_FILE.test(e.name) ? [join(dir, e.name)] : []));
}

export function agentCount(session: Session): number {
  return agentFiles(session).length;
}

/** An age in `sessions` form: minutes, hours under two days, then days (D178). The list's age cell reads it too (dashboard §5.1). */
export function sessionAge(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

/** One line a session: the prefix `--session` accepts, age, agents, then the launch-cwd slug. */
export function formatSessions(sessions: readonly Session[], nowMs: number): string {
  return sessions
    .map((s) => {
      const agents = String(agentCount(s)).padStart(4);
      return `${s.id.slice(0, 8)}  ${sessionAge(nowMs - s.mtimeMs).padStart(4)}  ${agents}  ${s.slug}\n`;
    })
    .join('');
}
