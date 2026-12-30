// What the command line asks for, decided apart from `cli.ts` (dashboard spec §5.5, D308): the binary's tests spawn
// the built `dist/cli.js`, which the mutant runner's copy does not mutate, so a decision made in `cli.ts` can carry
// no mutant. This module holds the decisions and their fixed texts, and how the dashboard is put together (review
// run #76: wiring left in `cli.ts` could be broken with every test passing); `cli.ts` does the I/O. It imports types
// only, so loading it loads nothing else, and `hook`, loaded on every permission prompt, never loads it.
import type { Binding } from './binding.js';
import type { Found, RowPipeline, RowsOptions } from './dashboard_rows.js';
import type { ReadFault } from './sessions.js';

/** The dashboard's window when `--since` is not given (D308). */
export const DEFAULT_WINDOW = '1h';

/** `sessions`' fixed text for a bad `--since` (D178), which the dashboard refuses with too (§5.5). */
export const SINCE_REFUSED = '--since takes a whole number and m, h or d, as the age column prints: 30m, 2h, 3d';

/** A dashboard flag that is not one, or one given twice. It names `--all` as `sessions`' own (DB-16). */
export const DASHBOARD_USAGE =
  "agent-pane alone opens the dashboard, which takes --since <age>, --plain and --no-mouse, each at most once (--all is for sessions); a value can't start with --";

/** A flag spelled as one. Only such a spelling is echoed (§7.4), so no value, path or control byte reaches the terminal. */
const FLAG_NAME = /^-{1,2}[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
/** Every flag `agent-pane` has, its commands' too: `no flag` would be false of one of these out of place. */
const FLAGS_HAD = ['--since', '--plain', '--no-mouse', '--session', '--label', '--folder', '--all', '--version', '-V', '--help', '-h'];

/** The first flag among `args` that `agent-pane` does not have, to be named in the refusal (ship run #85). */
export function unknownFlag(args: readonly string[]): string | undefined {
  for (let n = 0; n < args.length; n += 1) {
    const arg = args[n] as string;
    // `--since`'s value is not a flag, however it starts.
    if (arg === '--since' && !(args[n + 1] ?? '--').startsWith('--')) n += 1;
    else if (!FLAGS_HAD.includes(arg) && FLAG_NAME.test(arg)) return arg;
  }
  return undefined;
}

/** What the dashboard refuses its flags with: a flag `agent-pane` does not have is named, else its usage. */
function dashboardRefusal(args: readonly string[]): string {
  const flag = unknownFlag(args);
  return flag === undefined ? DASHBOARD_USAGE : `agent-pane alone has no flag ${flag}; it opens the dashboard, which takes --since <age>, --plain and --no-mouse, each at most once; a value can't start with --`;
}

/** No terminal, with arguments (DB-10): the dashboard's own text, so a pipe is pointed at the command that prints. */
export const DASHBOARD_NO_TTY = 'the dashboard draws to a terminal; stdin and stdout must both be one (agent-pane sessions lists sessions to a pipe)';

/** A hook install or uninstall met an I/O error: the command's text and what a view prints on quit after `h` (PC-7: the
 *  view's used to send the person to the command, which said no more). Fixed: the error's own message carries a path. */
export const HOOKS_IO_FAILED =
  "hooks not changed: a file could not be read or written. Check that Claude Code's settings folder (usually ~/.claude) is yours to write, then try again";

/** The oldest Node this runs on, by major version: `engines.node`'s floor, held to it by a test. */
export const NODE_FLOOR = 22;

/**
 * What an older Node is told, or undefined (PC-5; Alex 2026-12-23). npm only warns at install; after that 18 and 20 ran
 * untested, and 16 stopped at `structuredClone is not defined`. A version that can't be read is not refused.
 */
export function nodeRefusal(version: string): string | undefined {
  const major = /^v?(\d+)\./.exec(version)?.[1];
  return major === undefined || Number(major) >= NODE_FLOOR ? undefined : `needs Node ${NODE_FLOOR} or later; this is Node ${version}`;
}

/** What `sessions` says on stderr when it lists nothing (PC-5): it printed nothing at all. `--all` is no help here: it
 *  lifts the 20-session cut, and a cut leaves some. */
export function noSessionsText(filters: { readonly since: boolean; readonly folder: boolean }): string {
  if (filters.since && filters.folder) return 'no sessions found; try a longer --since, or leave out --folder';
  if (filters.since) return 'no sessions found; try a longer --since';
  if (filters.folder) return 'no sessions found for that folder; leave out --folder to see every one';
  return 'no sessions found; start claude, then run this again';
}

/** `CLAUDE_CONFIG_DIR` is set and nothing is there (`configDirGone`): `no sessions` alone sent people to start claude again. */
export const CONFIG_DIR_GONE = 'CLAUDE_CONFIG_DIR names a folder that does not exist';

/** What a command says and exits with, decided here so a test can hold it. */
export interface Said {
  readonly out?: string;
  readonly err?: string;
  readonly code: number;
}

/**
 * What `sessions` says besides its list (review run #55): a folder that can't be read is named with its reason, never
 * passed off as `no sessions found`. The folder is written as the person would find it, never as its resolved path;
 * a project folder's name has passed `SLUG`, so it prints as it is. Exit 2 when a fault left nothing to list.
 */
export function sessionsSaid(
  faults: readonly ReadFault[],
  shown: number,
  filters: { readonly since: boolean; readonly folder: boolean },
  configDir: boolean,
  configGone = false,
): Said {
  if (configGone) return { err: `${CONFIG_DIR_GONE}, so no sessions are listed`, code: 2 };
  const projects = `${configDir ? '$CLAUDE_CONFIG_DIR' : '~/.claude'}/projects`;
  const [first] = faults;
  if (first === undefined) return shown === 0 ? { err: noSessionsText(filters), code: 0 } : { code: 0 };
  if (first.folder === '') return { err: `can't read ${projects} (${first.code}), so no sessions are listed`, code: 2 };
  const more = faults.length - 1;
  const others = more === 0 ? '' : ` or ${more} more folder${more === 1 ? '' : 's'}`;
  return { err: `can't read ${projects}/${first.folder} (${first.code})${others}; sessions there are not listed`, code: shown === 0 ? 2 : 0 };
}

/** What `hooks uninstall` says: `fault` is the first record that could not be deleted. It said all was removed and exited
 *  0, and the next thing a person runs is `npm uninstall`, after which nothing is left to notice (review run #55). */
export function uninstallSaid(written: boolean, removed: number, fault: string | null, configDir: boolean): Said {
  // The file is named (PC-8): with a second CLAUDE_CONFIG_DIR, entries stay in the one that was not cleaned.
  const settings = `${configDir ? '$CLAUDE_CONFIG_DIR' : '~/.claude'}/settings.json`;
  const out = `${written ? 'hooks removed from' : 'no agent-pane hooks in'} ${settings}; ${removed} spool${removed === 1 ? '' : 's'} removed`;
  if (fault === null) return { out, code: 0 };
  // Never "delete ~/.uluops/panes": the person's own themes are in it.
  return { out, err: `some hook records in ~/.uluops/panes could not be deleted (${fault}); delete its data folder and hook-failed files yourself`, code: 2 };
}

/** What an install means for the person: with `disableAllHooks` set, the entries are there and none runs (review run #56). */
export function installMeans(disabled: boolean): string {
  return disabled
    ? "they won't run while disableAllHooks is set in Claude Code's settings.json; take it out to see ⏸ BLOCKED"
    : 'a session waiting for your permission or your answer now shows ⏸ BLOCKED; under auto mode fewer do, but some still ask';
}

/** `--flag value` pairs, each at most once. Undefined for anything else, so a typo isn't ignored. */
export function flags(args: readonly string[], known: readonly string[], bare: readonly string[]): Map<string, string> | undefined {
  const out = new Map<string, string>();
  for (let n = 0; n < args.length; n += 1) {
    const name = args[n] as string;
    if (bare.includes(name) && !out.has(name)) out.set(name, '');
    // A value that looks like a flag is a flag someone forgot the value for: `--label --plain` is a usage error.
    else if (known.includes(name) && !out.has(name) && n + 1 < args.length && !(args[n + 1] as string).startsWith('--'))
      out.set(name, args[(n += 1)] as string);
    else return undefined;
  }
  return out;
}

/** Help asked for anywhere among a command's flags (DA-7, issue 874c58e3, review run #77). */
export function asksHelp(args: readonly string[]): boolean {
  return args.includes('--help') || args.includes('-h');
}

/**
 * The arguments the dashboard reads: none, or flags. A first argument that is a word is a command. `--help` or `-h`
 * first with more after it is the dashboard's too, so `--help --plain` gets help as `--plain --help` does (review
 * run #77: it went to the command table and was refused); alone, `main` answers it before this is asked.
 */
export function forDashboard(args: readonly string[]): boolean {
  const [first] = args;
  return first === undefined || ((first.startsWith('--') || first === '-h') && first !== '--version');
}

export type DashboardCall =
  | { readonly kind: 'usage' }
  | { readonly kind: 'refused'; readonly text: string }
  | { readonly kind: 'open'; readonly since: string; readonly windowMs: number; readonly plain: boolean; readonly mouse: boolean };

/**
 * The dashboard's arguments (§5.5, DB-10, DB-16). No terminal and no arguments prints usage, as before the dashboard,
 * and so does `--help` or `-h` anywhere among the flags (DA-7);
 * any argument off a terminal is refused with the dashboard's text, after the flags and the window are checked, so a
 * mistake is named first. `parseSince` is passed in, keeping this module free of imports.
 */
export function dashboardCall(args: readonly string[], terminal: boolean, parseSince: (text: string) => number | undefined): DashboardCall {
  if (args.length === 0 && !terminal) return { kind: 'usage' };
  // Asked for help among the dashboard's flags (`--plain --help`): help, wherever it stands (DA-7, issue 874c58e3).
  if (asksHelp(args)) return { kind: 'usage' };
  const given = flags(args, ['--since'], ['--plain', '--no-mouse']);
  if (given === undefined) return { kind: 'refused', text: dashboardRefusal(args) };
  const since = given.get('--since') ?? DEFAULT_WINDOW;
  const windowMs = parseSince(since);
  if (windowMs === undefined) return { kind: 'refused', text: SINCE_REFUSED };
  if (!terminal) return { kind: 'refused', text: DASHBOARD_NO_TTY };
  return { kind: 'open', since, windowMs, plain: given.has('--plain'), mouse: !given.has('--no-mouse') };
}

/**
 * Said once on quit when the last spool sweep failed (Alex 2026-12-10, review run #76): not on the header, where every
 * notice is about what is on screen and a failed sweep changes nothing there. Its one effect is old hook records left
 * on disk, so the line names the folder, gives the code, and says what was not affected.
 */
export function sweepFailedText(code: string): string {
  return `hook records in ~/.uluops/panes/data could not all be kept or cleared (${code}); what was shown was not affected`;
}

/** Something that is or is not a terminal: `process.stdin`, `process.stdout`. */
export interface MaybeTerminal {
  readonly isTTY?: boolean;
}

/** The dashboard draws to a terminal and reads its keys from one: both must be (§5.5, as `follow`). */
export function onTerminal(stdin: MaybeTerminal, stdout: MaybeTerminal): boolean {
  return stdin.isTTY === true && stdout.isTTY === true;
}

/** A listed session's pipeline is bound as `--session` binds one (§5.5: source `flag`). */
export function bindingOf(found: Found): Binding {
  return { source: 'flag', sessionId: found.id, label: found.slug, transcript: found.transcript, present: true };
}

/** What `cli.ts` builds the dashboard from, apart from the looks it shares with `follow`. */
export interface DashboardParts {
  readonly discovery: RowsOptions['discovery'];
  /** A session's pipeline over its binding and the spool discovery found. */
  readonly pipeline: (binding: Binding, spool: string | undefined) => RowPipeline;
  /** Retention: keeps the sessions named fresh and sweeps what is older than `RETENTION_MS` (`retainSpools`). */
  readonly sweep: (now: number, keep: ReadonlySet<string>) => void;
}

/** What the dashboard is opened with, from its call. */
export interface DashboardSetup {
  readonly since: Extract<DashboardCall, { kind: 'open' }>['since'];
  readonly rows: Pick<RowsOptions, 'discovery' | 'open' | 'windowMs'>;
  readonly sweep: DashboardParts['sweep'];
}

/** The dashboard's own options for a call that opens it (§5.5): its window as typed and in ms, its rows, its sweep. */
export function dashboardSetup(call: Extract<DashboardCall, { kind: 'open' }>, parts: DashboardParts): DashboardSetup {
  return {
    since: call.since,
    rows: { discovery: parts.discovery, open: (found: Found) => parts.pipeline(bindingOf(found), found.spool), windowMs: call.windowMs },
    sweep: parts.sweep,
  };
}
