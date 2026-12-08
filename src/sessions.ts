// Discovery: what sessions exist under ~/.claude/projects. Reads names and stats only, never a
// transcript's content. A name failing its pattern is skipped, so everything this returns is
// safe to print. `~/.claude` means $CLAUDE_CONFIG_DIR when set (spec §5.2).
import { readdirSync, realpathSync, type Dirent } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { statOf } from './safe_open.js';

/** §5.3. The same pattern guards the spool path and `--session`. */
export const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;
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

export function realpathOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path; // Not there yet: a session writes nothing until its first message (MS-2).
  }
}

function entries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Sessions in one project folder. `isFile()` is false for a symlink, so one is never listed. */
export function sessionsIn(roots: Roots, slug: string): Session[] {
  const found: Session[] = [];
  for (const entry of entries(join(roots.projects, slug))) {
    const id = entry.name.slice(0, -'.jsonl'.length);
    if (!entry.isFile() || !entry.name.endsWith('.jsonl') || !SESSION_ID.test(id)) continue;
    const transcript = join(roots.projects, slug, entry.name);
    const stat = statOf(transcript); // A live store: it can vanish.
    if (stat !== undefined) found.push({ id, slug, transcript, mtimeMs: stat.mtimeMs });
  }
  return found;
}

/** Every session under the root, newest first; equal times fall back to the id, so order is stable. */
export function listSessions(roots: Roots): Session[] {
  return entries(roots.projects)
    .filter((entry) => entry.isDirectory() && SLUG.test(entry.name))
    .flatMap((entry) => sessionsIn(roots, entry.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs || a.id.localeCompare(b.id));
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

export function agentCount(session: Session): number {
  const dir = join(session.transcript.slice(0, -'.jsonl'.length), 'subagents');
  return entries(dir).filter((e) => e.isFile() && AGENT_FILE.test(e.name)).length;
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
