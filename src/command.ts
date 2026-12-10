// What the command line asks for, decided apart from `cli.ts` (dashboard spec §5.5, D308): the binary's tests spawn
// the built `dist/cli.js`, which the mutant runner's copy does not mutate, so a decision made in `cli.ts` can carry
// no mutant. This module holds the decisions and their fixed texts; `cli.ts` does the I/O. It imports nothing, so
// `hook`, loaded on every permission prompt, never loads it.

/** The dashboard's window when `--since` is not given (D308). */
export const DEFAULT_WINDOW = '1h';

/** `sessions`' fixed text for a bad `--since` (D178), which the dashboard refuses with too (§5.5). */
export const SINCE_REFUSED = '--since takes a whole number and m, h or d, as the age column prints: 30m, 2h, 3d';

/** A dashboard flag that is not one, or one given twice. It names `--all` as `sessions`' own (DB-16). */
export const DASHBOARD_USAGE =
  "agent-pane alone opens the dashboard, which takes --since <age>, --plain and --no-mouse, each at most once (--all is for sessions); a value can't start with --";

/** No terminal, with arguments (DB-10): the dashboard's own text, so a pipe is pointed at the command that prints. */
export const DASHBOARD_NO_TTY = 'the dashboard draws to a terminal; stdin and stdout must both be one (agent-pane sessions lists sessions to a pipe)';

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

/** The arguments the dashboard reads: none, or flags. A first argument that is a word is a command. */
export function forDashboard(args: readonly string[]): boolean {
  const [first] = args;
  return first === undefined || (first.startsWith('--') && first !== '--help' && first !== '--version');
}

export type DashboardCall =
  | { readonly kind: 'usage' }
  | { readonly kind: 'refused'; readonly text: string }
  | { readonly kind: 'open'; readonly since: string; readonly windowMs: number; readonly plain: boolean; readonly mouse: boolean };

/**
 * The dashboard's arguments (§5.5, DB-10, DB-16). No terminal and no arguments prints usage, as before the dashboard;
 * any argument off a terminal is refused with the dashboard's text, after the flags and the window are checked, so a
 * mistake is named first. `parseSince` is passed in, keeping this module free of imports.
 */
export function dashboardCall(args: readonly string[], terminal: boolean, parseSince: (text: string) => number | undefined): DashboardCall {
  if (args.length === 0 && !terminal) return { kind: 'usage' };
  const given = flags(args, ['--since'], ['--plain', '--no-mouse']);
  if (given === undefined) return { kind: 'refused', text: DASHBOARD_USAGE };
  const since = given.get('--since') ?? DEFAULT_WINDOW;
  const windowMs = parseSince(since);
  if (windowMs === undefined) return { kind: 'refused', text: SINCE_REFUSED };
  if (!terminal) return { kind: 'refused', text: DASHBOARD_NO_TTY };
  return { kind: 'open', since, windowMs, plain: given.has('--plain'), mouse: !given.has('--no-mouse') };
}
