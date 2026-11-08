#!/usr/bin/env node
// The `agent-pane` binary. `hooks`, `init`, `validate` and `preview` arrive with their units (spec
// §11). No argument parser dependency: spec §3's package graph keeps this binary to
// `.` and `./validate`.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { bind, bindingNotices, type Refusal } from './binding.js';
import { isDoc } from './gate.js';
import { clean } from './sanitize.js';
import { formatSessions, listSessions, resolveRoots } from './sessions.js';
import { depthOf } from './style.js';
import { Follower, run, type FollowOptions } from './tty.js';

const USAGE = `Usage: agent-pane follow [--session <id>] [--label <name>] [--plain]
                              a pane per subagent of one session; q quits
                              exits 0, 2 on a refusal, 1 on an internal failure, 128+n on signal n
       agent-pane sessions    list sessions, newest first: id, age, agents, folder
       agent-pane -V, --version
       agent-pane -h, --help
`;

// Read from the shipped manifest, so the version printed is the version installed.
function version(): string {
  const url = new URL('../package.json', import.meta.url);
  try {
    const manifest: unknown = JSON.parse(readFileSync(url, 'utf8'));
    if (isDoc(manifest) && typeof manifest['version'] === 'string') return manifest['version'];
  } catch {
    // A deleted manifest. An unparseable one stops Node before this runs, so it never gets here.
  }
  return 'unknown';
}

/** How much of an internal failure is printed. */
const FAILURE_CAP = 400;

/** Fixed text: nothing from outside is echoed (§7.4). */
const REFUSED: Readonly<Record<Refusal, string>> = {
  invalid_id: 'that is not a session id',
  invalid_path: 'the engine named a path that is not a session transcript',
  outside_root: 'the session folder resolves outside the projects root',
  not_a_file: 'the session transcript is not a regular file',
  not_found: 'no session matches that id; `agent-pane sessions` lists them',
  ambiguous: 'more than one session matches that prefix; give more of it',
  no_session: 'no session found under this folder; pass --session <id>',
};

/** `--flag value` pairs, each at most once. Undefined for anything else, so a typo isn't ignored. */
function flags(args: readonly string[], known: readonly string[], bare: readonly string[]): Map<string, string> | undefined {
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

async function follow(args: readonly string[]): Promise<number> {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(USAGE);
    return 0;
  }
  const given = flags(args, ['--session', '--label'], ['--plain']);
  if (given === undefined) {
    process.stderr.write(`agent-pane: unknown arguments\n${USAGE}`);
    return 2;
  }
  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    process.stderr.write('agent-pane: follow draws to a terminal; stdin and stdout must both be one\n');
    return 2;
  }
  const result = bind({ roots: resolveRoots(process.env, homedir()), cwd: process.cwd(), session: given.get('--session') });
  if (!result.ok) {
    process.stderr.write(`agent-pane: ${REFUSED[result.refusal]}\n`);
    return 2;
  }
  const label = given.get('--label');
  const options: FollowOptions = {
    ...(label === undefined ? {} : { label }),
    ...(given.has('--plain') ? { plain: true } : {}),
    depth: depthOf(process.env),
  };
  const view = run(
    {
      screen: process.stdout,
      keyboard: process.stdin,
      now: () => Date.now(),
      later: (next, ms) => {
        const timer = setTimeout(next, ms);
        return { cancel: () => clearTimeout(timer) };
      },
    },
    new Follower(result.binding, bindingNotices(result), options),
  );
  // The terminal is restored before the process goes, whichever way it goes.
  const signals: [NodeJS.Signals, number][] = [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]];
  for (const [signal, code] of signals) process.once(signal, () => view.stop(code));
  // A backstop for any way out that skipped the rest: the terminal is given back once, whatever ran first.
  process.once('exit', () => view.stop(1));
  const code = await view.done;
  // Not fixed text: an internal error can carry a path. It passes `clean` and is capped all the same.
  if (code === 1) process.stderr.write(`agent-pane: follow stopped: ${clean(String(view.failure()), FAILURE_CAP)}\n`);
  return code;
}

function main(args: readonly string[]): number | Promise<number> {
  const [first] = args;
  if (args.length === 1 && (first === '--version' || first === '-V')) {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (args.length === 0 || (args.length === 1 && (first === '--help' || first === '-h'))) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (first === 'follow') return follow(args.slice(1));
  if (args.length === 1 && first === 'sessions') {
    const roots = resolveRoots(process.env, homedir());
    process.stdout.write(formatSessions(listSessions(roots), Date.now()));
    return 0;
  }
  // The argument is not echoed: anything printed from outside passes `clean` (§7.4), and the CLI
  // doesn't call it until U19.
  process.stderr.write(`agent-pane: unknown arguments\n${USAGE}`);
  return 2;
}

// `agent-pane sessions | head` closes the pipe early, which is not a failure.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
  process.exit(0);
});

void Promise.resolve(main(process.argv.slice(2))).then((code) => {
  process.exitCode = code;
  // A view holds stdin open; once it has ended there is nothing left to wait for.
  if (process.argv[2] === 'follow') process.exit(code);
});
