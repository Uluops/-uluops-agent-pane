// Discovery: what sessions exist under ~/.claude/projects. Reads names and stats only, never a
// transcript's content. A name failing its pattern is skipped, so everything this returns is
// safe to print. `~/.claude` means $CLAUDE_CONFIG_DIR when set (spec §5.2).
import { readdirSync, realpathSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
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

export function agentCount(session: Session): number {
  const dir = join(session.transcript.slice(0, -'.jsonl'.length), 'subagents');
  return entries(dir).filter((e) => e.isFile() && AGENT_FILE.test(e.name)).length;
}

function age(ms: number): string {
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
      return `${s.id.slice(0, 8)}  ${age(nowMs - s.mtimeMs).padStart(4)}  ${agents}  ${s.slug}\n`;
    })
    .join('');
}
