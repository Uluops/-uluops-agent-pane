export { SESSION_ID } from './ids.js';
/** What `ingest` reads and `sessions` counts, so the two can't disagree on what an agent file is. */
export declare const AGENT_FILE: RegExp;
/** D113. No dot, so `.` and `..` can't pass. */
export declare const SLUG: RegExp;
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
export declare function resolveRoots(env: NodeJS.ProcessEnv, home: string): Roots;
/** `CLAUDE_CONFIG_DIR` is set and names nothing (issue 1be7ebbc). Without it, a missing `~/.claude` is a Claude Code that
 *  has not run yet. Any other fault is left to the read, which names it. */
export declare function configDirGone(env: NodeJS.ProcessEnv): boolean;
export declare function realpathOrSelf(path: string): string;
/** A folder that is there and was not read: its slug, or '' for the projects folder itself, and the error's code or `a link`. */
export interface ReadFault {
    readonly folder: string;
    readonly code: string;
}
/** Sessions in one project folder. `isFile()` is false for a symlink, so one is never listed. */
export declare function sessionsIn(roots: Roots, slug: string, faults?: ReadFault[]): Session[];
/**
 * The linked project folders whose sessions no list holds (ship run #79). A link is not read (D113), so one to a folder
 * outside the root is as unread as one that refuses, and is named with them. One to a project folder beside it hides
 * nothing: that folder is listed under its own name.
 */
export declare function linkedFolders(projects: string, entries: readonly {
    readonly name: string;
    isSymbolicLink(): boolean;
}[]): string[];
/** The newest copy of each session: a folder renamed or copied leaves the same id in two, and it is one session, the one
 *  still being written (ship run #79). Equal times go to the path, so the choice is stable. */
export declare function newestCopies<T extends Pick<Session, 'id' | 'transcript' | 'mtimeMs'>>(sessions: readonly T[]): T[];
/** Every session under the root, newest first; equal times fall back to the id, so order is stable. `faults` collects
 *  the folders that were not read, whose sessions are missing from the list (review run #55). */
export declare function listSessions(roots: Roots, faults?: ReadFault[]): Session[];
/**
 * The same sessions dated as the dashboard dates them (`Discovery`, dashboard spec §5.1): the newest of the
 * transcript, its agents' files and its spool. A main thread waiting on its agents writes nothing, so by its
 * transcript alone a busy session read as old, and `--since` left it out (review run #55). Every session's agent
 * files are looked at: which one is newest is not known before. `follow`'s guess still goes by the transcript.
 */
export declare function byActivity(sessions: readonly Session[], spoolOf: (id: string) => string | undefined): Session[];
/**
 * The folder name Claude Code files a session under: the launch cwd with every character that isn't
 * an ASCII letter or digit turned to `-` (298 of 298 sessions, spec §5.2). `follow`'s guess and
 * `sessions --folder` both use it, so the two can't disagree on what a folder's sessions are.
 */
export declare function slugOf(cwd: string): string;
/** D178. `sessions` prints this many unless `--all`. */
export declare const SESSIONS_SHOWN = 20;
/**
 * D178. `--since` in the age column's own units: a whole number from 1, then `m`, `h` or `d`. The
 * column rounds down, so a row printed `2h` is anywhere from 2h00m to 2h59m old; `--since 2h` keeps
 * every row printed 2h or less (Alex 2026-11-15). This returns the first age it drops, N + 1 units.
 * Undefined for anything else.
 */
export declare function parseSince(text: string): number | undefined;
/** The working folder, or undefined when it has been deleted: `process.cwd()` throws there, which ended every command
 *  run from a removed worktree, `follow --session` too, with an internal error (ship run #58). */
export declare function workingFolder(): string | undefined;
/**
 * D178. The folder name Claude Code files a session launched from `path` under. It files by the
 * launch folder's real path in the case on disk, so the path goes through `realpathSync.native`,
 * which also gives that case on macOS (the JS `realpathSync` keeps the case typed). A folder that no
 * longer exists, a deleted scratchpad, resolves its longest existing ancestor and keeps the rest, so
 * `/tmp/gone` still names `-private-tmp-gone`.
 */
export declare function folderSlug(path: string, cwd: string): string;
export interface Selection {
    /** Exact folder name; a substring would match every scratchpad under the same home. */
    readonly slug?: string;
    /** Keep a session younger than this, from `parseSince`; a file from the future is negative, so it is kept. */
    readonly sinceMs?: number;
    /** Keep at most this many, newest first; undefined keeps all. */
    readonly limit?: number;
}
/** D178. Filters a newest-first list, then cuts it; `older` counts what the cut left out, not what the filters did. */
export declare function selectSessions(sessions: readonly Session[], nowMs: number, { slug, sinceMs, limit }: Selection): {
    readonly shown: readonly Session[];
    readonly older: number;
};
export declare function agentCount(session: Session): number;
/** An age in `sessions` form: minutes, hours under two days, then days (D178). The list's age cell reads it too (dashboard §5.1). */
export declare function sessionAge(ms: number): string;
/** One line a session: the prefix `--session` accepts, age, agents, then the launch-cwd slug. */
export declare function formatSessions(sessions: readonly Session[], nowMs: number): string;
