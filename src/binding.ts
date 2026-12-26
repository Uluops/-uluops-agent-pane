// Which session a view watches (D101). In order: `--session`, the engine's id, then the `cwd` + newest
// guess. The engine's id reaches a follower started from inside the session, as `CLAUDE_CODE_SESSION_ID`
// (2026-11-08, Alex: the two hooks fire too rarely to bind, and the spool is filed by the id it would
// need). The variable is undocumented [VERIFY], so a canary in `binding.test.ts` checks it against a live
// session. The variable passes to everything a session starts, and on through a tmux server that
// outlives it, so it counts only when a `claude` process is the follower's ancestor (D146,
// `ancestry.ts`); otherwise it is ignored and says so. `transcript_path` stays for the mod (phase 5) and fixtures. The guess which MS-2 showed is wrong under worktrees and concurrent siblings and
// so always says it is one. Nothing here opens a transcript; `present` is a stat.
import { lstatSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import {
  listSessions,
  realpathOrSelf,
  sessionsIn,
  SESSION_ID,
  SLUG,
  slugOf,
  type Roots,
  type Session,
} from './sessions.js';

export type BindingSource = 'flag' | 'engine' | 'guess';

export interface Binding {
  readonly source: BindingSource;
  readonly sessionId: string;
  /** The launch-cwd slug: the legible label beside the 8-char id (D114). */
  readonly label: string;
  readonly transcript: string;
  /** False when the engine named a session with no file yet: it writes none before its first message (MS-2). */
  readonly present: boolean;
}

export type Refusal =
  | 'invalid_id' // `--session` fails the id pattern
  | 'invalid_path' // `transcript_path` isn't an absolute <slug>/<id>.jsonl
  | 'outside_root' // the transcript, or the folder a guess would read, resolves outside ~/.claude/projects (D113)
  | 'not_a_file' // the transcript is a symlink or other non-file, or can't be examined
  | 'not_found' // `--session` matched nothing
  | 'ambiguous' // `--session` matched more than one
  | 'engine_invalid' // CLAUDE_CODE_SESSION_ID fails the id pattern
  | 'engine_not_found' // CLAUDE_CODE_SESSION_ID names no transcript yet
  | 'no_session' // nothing under `cwd`
  | 'cwd_gone'; // no session named, and the working folder was deleted

/** Fixed text: nothing from outside is echoed (§7.4). */
export const REFUSAL_TEXT: Readonly<Record<Refusal, string>> = {
  invalid_id: 'a session id, or a prefix of one, is 8 to 64 letters, digits, _ or -; `agent-pane sessions` lists them',
  invalid_path: 'the engine named a path that is not a session transcript',
  outside_root: "this folder's sessions are behind a link that leaves Claude Code's projects folder, so they are not read",
  not_a_file: 'the session transcript is not a regular file',
  not_found: 'no session matches that id; `agent-pane sessions` lists them',
  ambiguous: 'more than one session matches that prefix; give more of it',
  no_session: 'no Claude Code session for this folder; start one here, or run agent-pane to see recent sessions',
  cwd_gone: 'the folder you are running this from has been deleted; run it from another folder, or pass --session <id>',
  engine_invalid: 'CLAUDE_CODE_SESSION_ID is not a session id; pass --session <id>',
  engine_not_found: 'this session has no messages yet; send one, then try again, or pass --session <id>',
};

export type BindResult = (
  | { readonly ok: true; readonly binding: Binding }
  | { readonly ok: false; readonly refusal: Refusal }
) & {
  /** CLAUDE_CODE_SESSION_ID was set and not used: no `claude` process started this one (D146). */
  readonly engineIgnored?: true;
};

export interface BindInput {
  readonly roots: Roots;
  /** Undefined when it has been deleted (`workingFolder`). */
  readonly cwd: string | undefined;
  readonly session?: string | undefined;
  /** CLAUDE_CODE_SESSION_ID, set in every process the session starts. */
  readonly engineSession?: string | undefined;
  /** A `claude` process is this follower's ancestor (D146). Unset counts as no: the variable is then
   *  ignored, so a caller that never checked can't bind by it. */
  readonly engineVouched?: boolean | undefined;
  readonly transcriptPath?: string | undefined;
}

/** Spec §7.5's notice shape, as `view_line` ranks it. */
export interface Notice {
  readonly kind: 'source' | 'bind' | 'guess' | 'skipped' | 'session' | 'file';
  readonly text: string;
}

const refuse = (refusal: Refusal): BindResult => ({ ok: false, refusal });

function bound(source: BindingSource, session: Session): BindResult {
  const { id: sessionId, slug: label, transcript } = session;
  return { ok: true, binding: { source, sessionId, label, transcript, present: true } };
}

function bindFlag(roots: Roots, wanted: string): BindResult {
  if (!SESSION_ID.test(wanted)) return refuse('invalid_id');
  const all = listSessions(roots);
  const exact = all.filter((s) => s.id === wanted);
  const matches = exact.length > 0 ? exact : all.filter((s) => s.id.startsWith(wanted));
  const [first] = matches;
  if (first === undefined) return refuse('not_found');
  return matches.length > 1 ? refuse('ambiguous') : bound('flag', first);
}

/** An exact id only: the engine gives the whole one, and a prefix match would be a guess. */
function bindEngineId(roots: Roots, id: string): BindResult {
  if (!SESSION_ID.test(id)) return refuse('engine_invalid');
  const [match] = listSessions(roots).filter((s) => s.id === id);
  return match === undefined ? refuse('engine_not_found') : bound('engine', match);
}

function isUnderRoot(roots: Roots, folder: string): boolean {
  return realpathOrSelf(folder).startsWith(roots.projects + sep);
}

function bindEngine(roots: Roots, path: string): BindResult {
  if (!isAbsolute(path) || path.split(sep).includes('..')) return refuse('invalid_path');
  const name = basename(path);
  const sessionId = name.slice(0, -'.jsonl'.length);
  const label = basename(dirname(path));
  if (!name.endsWith('.jsonl') || !SESSION_ID.test(sessionId) || !SLUG.test(label)) {
    return refuse('invalid_path');
  }
  // The path is checked against the root, then rebuilt from its two checked names, so what
  // binds is always below the root the follower resolved.
  if (realpathOrSelf(dirname(dirname(path))) !== roots.projects) return refuse('outside_root');
  const folder = join(roots.projects, label);
  const transcript = join(folder, name);
  if (!isUnderRoot(roots, folder)) return refuse('outside_root');
  let stat;
  try {
    stat = lstatSync(transcript, { throwIfNoEntry: false });
  } catch {
    return refuse('not_a_file'); // Not "not there yet": something at this path can't be read.
  }
  if (stat !== undefined && !stat.isFile()) return refuse('not_a_file');
  const present = stat !== undefined;
  return { ok: true, binding: { source: 'engine', sessionId, label, transcript, present } };
}

function bindGuess(roots: Roots, cwd: string | undefined): BindResult {
  if (cwd === undefined) return refuse('cwd_gone');
  const slug = slugOf(cwd);
  if (!isUnderRoot(roots, join(roots.projects, slug))) return refuse('outside_root');
  const [newest] = sessionsIn(roots, slug).sort(
    (a, b) => b.mtimeMs - a.mtimeMs || a.id.localeCompare(b.id),
  );
  return newest === undefined ? refuse('no_session') : bound('guess', newest);
}

/** Takes the first route given: `--session`, the engine's id when vouched for, the engine's path, then the `cwd` guess. Refuses, never throws. */
export function bind({ roots, cwd, session, engineSession, engineVouched, transcriptPath }: BindInput): BindResult {
  if (session !== undefined) return bindFlag(roots, session);
  const engine = engineSession !== undefined && engineSession !== '';
  if (engine && engineVouched === true) return bindEngineId(roots, engineSession);
  const rest = transcriptPath !== undefined ? bindEngine(roots, transcriptPath) : bindGuess(roots, cwd);
  return engine ? { ...rest, engineIgnored: true } : rest;
}

/** D146: the session variable didn't bind. It says what that means, not the variable's name (PC-7), and fits 80 columns.
 *  A `bind` notice, a fault: unlike a plain guess, something here named another session. */
export const ENGINE_IGNORED: Notice = { kind: 'bind', text: 'may be the wrong session · --session picks another' };

/** The session was picked, not named (D114). Information, not a fault (Alex 2026-12-23, D345): a plain `follow` is a
 *  guess every time, so a ⚠ here meant nothing, and its slug took the line from the hooks offer. The label beside the
 *  session id still says which folder. */
const GUESSED: Notice = { kind: 'guess', text: 'newest session here · --session picks another' };

/** A guess always speaks (D114). Empty for a bound-by-id session, which has nothing to warn of. */
export function bindingNotices(result: BindResult): Notice[] {
  const ignored = result.engineIgnored === true ? [ENGINE_IGNORED] : [];
  if (result.ok) {
    return result.binding.source === 'guess'
      ? [GUESSED, ...ignored]
      : ignored;
  }
  if (result.refusal === 'no_session') return [{ kind: 'session', text: 'no session found under cwd' }];
  return result.refusal === 'outside_root' ? [{ kind: 'session', text: 'session folder refused' }] : [];
}
