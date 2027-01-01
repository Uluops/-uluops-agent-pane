#!/usr/bin/env node
// The `agent-pane` binary (spec §8.4.6). No argument parser dependency: its one runtime dependency is the theme contract, `@uluops/agent-pane-theme` (D336).
// Every command loads its modules when it runs, so `hook`, which the harness starts on every
// permission prompt, loads the spool and nothing else.
import { constants, openSync, readFileSync, writeSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { earlyRefusal } from './floor.js';

const USAGE = `Usage: agent-pane [--since <age>] [--plain] [--no-mouse]
                              the dashboard: sessions whose age reads 1h or less, or --since
                              in the age column's units (30m, 2h, 3d); ⏎ enters one, esc comes
                              back, q quits; --plain and --no-mouse as for follow
       agent-pane follow [--session <id>] [--label <name>] [--plain] [--no-mouse]
                              a pane per subagent of one session; q quits; the wheel scrolls
                              an open pane, and --no-mouse leaves the mouse to the terminal;
                              --plain is plain words, and NO_COLOR=1 turns colour off
       agent-pane sessions [--since <age>] [--folder <path>] [--all]
                              list sessions, newest first: id, age, agents, folder; the newest
                              20 unless --all; --since 3d is the age column's units (m, h, d);
                              --folder . is sessions launched from this folder
       agent-pane hooks install|uninstall
                              add or remove the two hooks that show BLOCKED and the session's end
       agent-pane init theme <name>
                              write a starter theme for the agent <name> into ~/.uluops/panes/
       agent-pane validate <file>
                              check a theme; in a themes folder, name what it overrides
                              exits 0 when it loads, 2 when it doesn't
       agent-pane preview <file>
                              print one frame of a sample run drawn with the theme
       agent-pane -V, --version
       agent-pane -h, --help        also after any command, or among the flags
The dashboard and follow draw to a terminal. They exit 0, 2 on a refusal, 1 on an internal
failure, 128+n on signal n.
`;

// Read from the shipped manifest, so the version printed is the version installed.
function version(): string {
  const url = new URL('../package.json', import.meta.url);
  try {
    const manifest: unknown = JSON.parse(readFileSync(url, 'utf8'));
    const read = typeof manifest === 'object' && manifest !== null ? (manifest as Record<string, unknown>)['version'] : undefined;
    if (typeof read === 'string') return read;
    // AUDIT-OK(no_empty_catch): A deleted manifest. An unparseable one stops Node before this runs, so it never gets here.
  } catch {}
  return 'unknown';
}

/**
 * `value?.[key]`. This file is written in ES2019 syntax, with no `?.` or `??`, so that a Node too old for the rest of
 * the package can still parse it and be told why (`floor.ts`; test/old-node.test.ts).
 */
function fieldOf(value: unknown, key: string): unknown {
  return value === null || value === undefined ? undefined : (value as Record<string, unknown>)[key];
}

/** How much of an internal failure is printed. */
const FAILURE_CAP = 400;

/**
 * An internal failure in words (PC-7). A module of the package that isn't there is a broken install, which the person can
 * fix; anything else is ours, and says so before its cause, cleaned and capped, since it can carry a path. Here and not in
 * `command.ts`: the file that is missing can be that one, or `sanitize.js`.
 */
async function internalText(error: unknown): Promise<string> {
  if (fieldOf(error, 'code') === 'ERR_MODULE_NOT_FOUND') return 'this install is missing files; run npm install -g @uluops/agent-pane again';
  try {
    const { clean } = await import('./sanitize.js');
    return `internal error: ${clean(String(error), FAILURE_CAP)}`;
  } catch {
    return 'internal error';
  }
}

/** Said beside a refusal when the session variable was set but no `claude` process started this one (D146). */
const ENGINE_IGNORED_TEXT = 'CLAUDE_CODE_SESSION_ID was ignored: this was not started by that session (a tmux or screen server can carry it on)';

/** The package this code runs from: `dist/cli.js`'s parent folder. */
const PACKAGE_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
/** The package's own themes, beside `dist` (U20 ships them). */
const SHIPPED_THEMES = join(PACKAGE_DIR, 'themes');

/** Fixed text (D171): the name is never echoed. */
const INIT_REFUSED = {
  bad_name: 'a theme name is lower-case letters, digits, _ and -, starting with a letter or digit, at most 64 characters (it names the agent too)',
  exists: 'a theme by that name is already there; nothing was written',
  unwritable: 'the theme could not be written; check that ~/.uluops/panes is a folder and yours',
  left_partial: 'the theme could not be written, and the partial file it made could not be removed: delete it from ~/.uluops/panes before running init again',
} as const;

/** `init <name>`: writes a starter theme to `~/.uluops/panes`, never over one that is there. */
async function init(args: readonly string[]): Promise<number> {
  const [what, name] = args;
  if (args.length !== 2 || what !== 'theme' || name === undefined) {
    const text =
      what !== 'theme'
        ? 'init makes a theme: agent-pane init theme <name>'
        : name === undefined
          ? 'init theme needs a name: agent-pane init theme <name>'
          : 'init theme takes one name';
    process.stderr.write(`agent-pane: ${text}\n`);
    return 2;
  }
  const [{ initTheme }, { homeFolder, panesRoot }, { clean }] = await Promise.all([import('./init.js'), import('./spool.js'), import('./sanitize.js')]);
  const folder = panesRoot(homeFolder());
  const result = initTheme(folder, name);
  if (result !== 'written') {
    process.stderr.write(`agent-pane: ${INIT_REFUSED[result]}\n`);
    return 2;
  }
  // The name passed the pattern; the folder is the person's own home, cleaned all the same.
  const path = clean(join(folder, `${name}.theme.json`), FAILURE_CAP);
  process.stdout.write(`wrote ${path}\ncheck it with: agent-pane validate ${path}\n`);
  return 0;
}

/** `validate` and `preview` take one file, checked the same way. */
async function checked(command: 'validate' | 'preview', args: readonly string[]): Promise<import('./check.js').CheckReport | undefined> {
  if (args.length !== 1 || (args[0] as string).startsWith('-')) {
    const text =
      args.length === 0
        ? `${command} needs a theme file: agent-pane ${command} <file>`
        : args.length > 1
          ? `${command} takes one file`
          : `${command} takes a file, not a flag; a file whose name starts with - is ./-name`;
    process.stderr.write(`agent-pane: ${text}\n`);
    return undefined;
  }
  const [{ checkTheme }, { homeFolder, panesRoot }, { realpathOrSelf }] = await Promise.all([import('./check.js'), import('./spool.js'), import('./sessions.js')]);
  return checkTheme(args[0] as string, { user: panesRoot(homeFolder()), shipped: realpathOrSelf(SHIPPED_THEMES), uid: process.getuid === undefined ? undefined : process.getuid() });
}

/** `validate <file>`: prints what the theme loader makes of the file; 2 when it would not load. */
async function validate(args: readonly string[]): Promise<number> {
  const report = await checked('validate', args);
  if (report === undefined) return 2;
  process.stdout.write(`${report.lines.join('\n')}\n`);
  return report.loads ? 0 : 2;
}

/** `preview <file>`: draws a sample frame in the theme, or says why it won't. */
async function preview(args: readonly string[]): Promise<number> {
  const report = await checked('preview', args);
  if (report === undefined) return 2;
  const { loadedTheme, previewRefused } = await import('./check.js');
  const theme = loadedTheme(report);
  if (theme === undefined) {
    process.stderr.write(`agent-pane: ${previewRefused(report)}\n`);
    return 2;
  }
  const { previewCols, previewDepth, previewRows } = await import('./preview.js');
  const tty = process.stdout.isTTY === true;
  const rows = previewRows(theme, previewCols(tty, process.stdout.columns), previewDepth(tty, process.env));
  process.stdout.write(`${rows.join('\n')}\n`);
  return 0;
}

/** `hooks install` and `hooks uninstall`. */
async function hooksCommand(args: readonly string[]): Promise<number> {
  try {
    return await hooksRun(args);
  } catch (error) {
    // A system error (it has a `syscall`) is real I/O: fixed text, since its message carries a path. Anything
    // else is not what the fixed text says, so it shows its cause, cleaned and capped as `follow stopped` is.
    if (typeof fieldOf(error, 'syscall') === 'string') {
      // Fixed text: a failed read or write carries the path it failed on, and none of it is echoed (§7.4).
      const { HOOKS_IO_FAILED } = await import('./command.js');
      process.stderr.write(`agent-pane: ${HOOKS_IO_FAILED}\n`);
      return 2;
    }
    process.stderr.write(`agent-pane: hooks not changed: ${await internalText(error)}\n`);
    return 2;
  }
}

/** Prints what a command decided to say, and returns its exit code. */
function say({ out, err, code }: import('./command.js').Said): number {
  if (out !== undefined) process.stdout.write(`${out}\n`);
  if (err !== undefined) process.stderr.write(`agent-pane: ${err}\n`);
  return code;
}

async function hooksRun(args: readonly string[]): Promise<number> {
  const [what] = args;
  if (args.length !== 1 || (what !== 'install' && what !== 'uninstall')) {
    process.stderr.write('agent-pane: hooks takes install or uninstall\n');
    return 2;
  }
  const [install, run, { clearPanes, homeFolder, panesRoot, sweepSpools }] = await Promise.all([import('./install.js'), import('./install_run.js'), import('./spool.js')]);
  const { SETTINGS_REFUSED, SETTINGS_CHANGED, SETTINGS_LOSSY } = run;
  const path = install.settingsPath(process.env, homeFolder());
  const refuseRead = (read: ReturnType<typeof install.readSettings>): number => {
    if (!read.ok) process.stderr.write(`agent-pane: ${SETTINGS_REFUSED[read.reason]}\n`);
    return 2;
  };
  if (what === 'uninstall') {
    const read = install.readSettings(path);
    if (!read.ok) return refuseRead(read);
    const change = install.writeSettings(read, install.withoutOurs(read.value));
    if (change === 'conflict') {
      process.stderr.write(`agent-pane: ${SETTINGS_CHANGED}\n`);
      return 2;
    }
    if (change === 'lossy') {
      process.stderr.write(`agent-pane: ${SETTINGS_LOSSY}\n`);
      return 2;
    }
    const { uninstallSaid } = await import('./command.js');
    const fault: import('./spool.js').SweepFault = { code: null };
    const removed = sweepSpools(panesRoot(homeFolder()), Date.now(), 'all', new Set(), fault);
    clearPanes(homeFolder(), fault);
    return say(uninstallSaid(change === 'written', removed, fault.code, Boolean(process.env['CLAUDE_CONFIG_DIR'])));
  }
  const done = run.installHooks({ execPath: process.execPath, packageDir: PACKAGE_DIR, cwd: (await import('./sessions.js')).workingFolder(), settings: path });
  if (!done.ok) {
    process.stderr.write(`agent-pane: ${done.text}\n`);
    return 2;
  }
  // The path passed SAFE_PATH, so it prints as it is. Never after a `>`: this line said `SessionEnd -> <path>`, and
  // pasted into a shell that is a redirect, which emptied the installed `cli.js` (2026-12-25).
  process.stdout.write(
    `${done.written ? 'hooks installed' : 'hooks already installed'}: ${install.EVENTS.join(', ')}, run from ${done.script}\n` +
      `${(await import('./command.js')).installMeans(done.disabled)}\n`,
  );
  return 0;
}

/** `follow`: the live view of one session. Help is answered before this, in `main`. */
async function follow(args: readonly string[]): Promise<number> {
  const { flags } = await import('./command.js');
  const given = flags(args, ['--session', '--label'], ['--plain', '--no-mouse']);
  if (given === undefined) {
    process.stderr.write("agent-pane: follow takes --session <id>, --label <name>, --plain and --no-mouse, each at most once; a value can't start with --\n");
    return 2;
  }
  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    process.stderr.write('agent-pane: follow draws to a terminal; stdin and stdout must both be one\n');
    return 2;
  }
  const [{ bind, bindingNotices, REFUSAL_TEXT }, { configDirGone, resolveRoots, workingFolder }, { Follower }, spool, { Pipeline }] = await Promise.all([
    import('./binding.js'),
    import('./sessions.js'),
    import('./tty.js'),
    import('./spool.js'),
    import('./pipeline.js'),
  ]);
  const engineSession = process.env['CLAUDE_CODE_SESSION_ID'];
  // The ancestry is read only when there is a variable to vouch for (D146), and never under `--session`.
  const vouch = engineSession !== undefined && engineSession !== '' && !given.has('--session');
  const engineVouched = vouch ? (await import('./ancestry.js')).startedBySession() : false;
  const result = bind({
    roots: resolveRoots(process.env, spool.homeFolder()),
    cwd: workingFolder(),
    session: given.get('--session'),
    engineSession,
    engineVouched,
  });
  if (!result.ok) {
    if (configDirGone(process.env)) {
      process.stderr.write(`agent-pane: ${(await import('./command.js')).CONFIG_DIR_GONE}; check it, then try again\n`);
      return 2;
    }
    const ignored = result.engineIgnored === true ? `\nagent-pane: ${ENGINE_IGNORED_TEXT}` : '';
    process.stderr.write(`agent-pane: ${REFUSAL_TEXT[result.refusal]}${ignored}\n`);
    return 2;
  }
  const label = given.get('--label');
  const panes = spool.panesRoot(spool.homeFolder());
  // Retention runs at follower start (§5.3); the bound session's spool is read next, so it stays, and is kept fresh
  // for every other process's sweep (review run #76). A sweep that fails is housekeeping: follow goes on, and says
  // so on quit, as the dashboard does.
  let sweepFailed: string | null = null;
  try {
    spool.retainSpools(panes, Date.now(), new Set([result.binding.sessionId]));
  } catch (error) {
    sweepFailed = (await import('./dashboard.js')).errorCode(error);
  }
  const spoolPath = spool.spoolPath(panes, result.binding.sessionId);
  const options: import('./tty.js').FollowOptions = { ...(label === undefined ? {} : { label }), ...(await looks(panes, given.has('--plain'))) };
  // One pipeline, one view over it (dashboard spec §3): the view's start and its hooks are its own.
  const follower = new Follower(new Pipeline(result.binding, spoolPath), bindingNotices(result), options);
  const code = await drawn('follow', follower, !given.has('--no-mouse'));
  if (code === HUNG_UP) return code;
  saidAfter(follower);
  if (sweepFailed !== null) process.stderr.write(`agent-pane: ${(await import('./command.js')).sweepFailedText(sweepFailed)}\n`);
  return code;
}

/** What a view draws with, shared by `follow` and the dashboard (§3 Theme): themes load once, here (§8.4.2), the
 *  person's own, which must be theirs, then the package's; the colour depth; hook state; the spawn versions. */
async function looks(panes: string, plain: boolean): Promise<import('./tty.js').FollowOptions> {
  const [{ realpathOrSelf, workingFolder }, { depthOf }, { watchHooks }, themes, versions] = await Promise.all([
    import('./sessions.js'),
    import('./style.js'),
    import('./install.js'),
    import('./themes.js'),
    import('./versions.js'),
  ]);
  const own = themes.loadThemes(panes, { source: 'user', uid: process.getuid === undefined ? -1 : process.getuid() });
  const [{ hookOffer: offerFor }, { homeFolder }] = await Promise.all([import('./install_run.js'), import('./spool.js')]);
  const hookOffer = offerFor({ execPath: process.execPath, packageDir: PACKAGE_DIR, cwd: workingFolder(), settings: (await import('./install.js')).settingsPath(process.env, homeFolder()) });
  const shipped = themes.loadThemes(realpathOrSelf(SHIPPED_THEMES), { source: 'shipped' });
  return {
    ...(plain ? { plain: true } : {}),
    depth: depthOf(process.env),
    hooks: watchHooks(process.env, homeFolder()),
    ...(hookOffer === undefined ? {} : { hookOffer }),
    themes: [...own.themes, ...shipped.themes],
    themeNotices: themes.noticesOf([own, shipped]),
    versions: new versions.SpawnVersions(versions.spawnsPath(homeFolder()), versions.agentsRoot(homeFolder())),
  };
}

/** The code a view ends with when its terminal went away, as SIGHUP's. Nothing is said after it: nobody is there to read
 *  it, and a write to a terminal that is gone has been seen to block for good (`descriptorScreen`; ship run #83). */
const HUNG_UP = 129;

/** After the terminal is back: what the last `h` was refused with, in `hooks install`'s words (D314). */
function saidAfter(view: { readonly installRefused: string | null }): void {
  if (view.installRefused !== null) process.stderr.write(`agent-pane: ${view.installRefused}\n`);
}

/** A view has taken the terminal: `finish()` exits hard, since the view holds stdin open (§5.5). */
let viewRan = false;

/** Runs a view on the terminal until it quits, and says why when it failed. */
async function drawn(name: 'follow' | 'dashboard', view: import('./tty.js').View, mouse: boolean): Promise<number> {
  const { descriptorScreen, run } = await import('./tty.js');
  // Frames go through a non-blocking descriptor on the terminal, so a hung-up terminal fails a write
  // instead of freezing the process (see `descriptorScreen`). No terminal to open: stdout, as before.
  let screen: import('./tty.js').Screen = process.stdout;
  try {
    const fd = openSync('/dev/tty', constants.O_WRONLY | constants.O_NONBLOCK | constants.O_NOCTTY);
    screen = descriptorScreen(process.stdout, fd, (into, bytes, at) => writeSync(into, bytes, at));
    // AUDIT-OK(no_empty_catch): No controlling terminal: stdout stands.
  } catch {}
  viewRan = true;
  // The terminal is restored before the process goes, whichever way it goes. Registered before `run`, which takes the
  // terminal and runs the first tick at once: a signal during that tick (the dashboard's first discovery and sweep)
  // waits for it, then stops the view, instead of killing the process on the alternate screen (review run #76). A
  // handler runs only once this synchronous code has returned, so `shell` is set by then.
  let shell: import('./tty.js').Running | undefined;
  const stop = (code: number) => (shell === undefined ? undefined : shell.stop(code));
  const signals: [NodeJS.Signals, number][] = [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', HUNG_UP]];
  for (const [signal, code] of signals) process.once(signal, () => stop(code));
  // A backstop for any way out that skipped the rest: the terminal is given back once, whatever ran first.
  process.once('exit', () => stop(1));
  shell = run(
    {
      screen,
      keyboard: process.stdin,
      mouse,
      now: () => Date.now(),
      later: (next, ms) => {
        const timer = setTimeout(next, ms);
        return { cancel: () => clearTimeout(timer) };
      },
    },
    view,
  );
  const code = await shell.done;
  // Not fixed text: an internal error can carry a path. It passes `clean` and is capped all the same.
  if (code === 1) process.stderr.write(`agent-pane: ${name} stopped: ${await internalText(shell.failure())}\n`);
  return code;
}

/**
 * `agent-pane` alone, or with dashboard flags (dashboard spec §5.5, D308): the session dashboard on a terminal. Each
 * listed session's pipeline is bound as `--session` binds one (source `flag`), reading the spool discovery found.
 * Retention runs inside the dashboard, after its first discovery (§5.5).
 */
async function dashboard(args: readonly string[]): Promise<number> {
  const [{ dashboardCall, dashboardSetup, onTerminal, sweepFailedText }, { configDirGone, parseSince, resolveRoots }] = await Promise.all([import('./command.js'), import('./sessions.js')]);
  const call = dashboardCall(args, onTerminal(process.stdin, process.stdout), parseSince);
  if (call.kind === 'usage') {
    process.stdout.write(USAGE);
    return 0;
  }
  if (call.kind === 'refused') {
    process.stderr.write(`agent-pane: ${call.text}\n`);
    return 2;
  }
  const [{ Dashboard }, { Discovery }, { Pipeline }, spool] = await Promise.all([
    import('./dashboard.js'),
    import('./dashboard_rows.js'),
    import('./pipeline.js'),
    import('./spool.js'),
  ]);
  const panes = spool.panesRoot(spool.homeFolder());
  const view = new Dashboard({
    ...(await looks(panes, call.plain)),
    clock: () => Date.now(),
    configGone: () => configDirGone(process.env),
    ...dashboardSetup(call, {
      discovery: new Discovery(resolveRoots(process.env, spool.homeFolder()).projects, panes),
      pipeline: (binding, spoolAt) => new Pipeline(binding, spoolAt),
      sweep: (now, keep) => spool.retainSpools(panes, now, keep),
    }),
  });
  const code = await drawn('dashboard', view, call.mouse);
  if (code === HUNG_UP) return code;
  saidAfter(view);
  // After the terminal is restored, so it stays on screen (review run #76).
  if (view.sweepFailed !== null) process.stderr.write(`agent-pane: ${sweepFailedText(view.sweepFailed)}\n`);
  return code;
}

/** D178. Lines go to stdout, one a session, so a pipe gets only those; what the cut left out is said on stderr. */
async function sessions(args: readonly string[]): Promise<number> {
  const { flags, sessionsSaid, SINCE_REFUSED } = await import('./command.js');
  const given = flags(args, ['--since', '--folder'], ['--all']);
  if (given === undefined) {
    process.stderr.write("agent-pane: sessions takes --since <age>, --folder <path> and --all, each at most once, the value after a space; a value can't start with --\n");
    return 2;
  }
  const [{ byActivity, configDirGone, folderSlug, formatSessions, listSessions, parseSince, resolveRoots, selectSessions, SESSIONS_SHOWN, workingFolder }, { homeFolder, panesRoot, spoolPath }] = await Promise.all([import('./sessions.js'), import('./spool.js')]);
  const since = given.get('--since');
  const sinceMs = since === undefined ? undefined : parseSince(since);
  if (since !== undefined && sinceMs === undefined) {
    process.stderr.write(`agent-pane: ${SINCE_REFUSED}\n`);
    return 2;
  }
  const folder = given.get('--folder');
  // An empty value is an unset variable far more often than this folder, which is `.`.
  if (folder === '') {
    process.stderr.write('agent-pane: --folder takes a path; . is this folder\n');
    return 2;
  }
  const here = workingFolder();
  if (folder !== undefined && here === undefined && !isAbsolute(folder)) {
    process.stderr.write('agent-pane: the folder you are running this from has been deleted, so --folder needs a full path\n');
    return 2;
  }
  const slug = folder === undefined ? undefined : folderSlug(folder, here === undefined ? '/' : here);
  const nowMs = Date.now();
  const faults: import('./sessions.js').ReadFault[] = [];
  const panes = panesRoot(homeFolder());
  const listed = byActivity(listSessions(resolveRoots(process.env, homeFolder()), faults), (id) => spoolPath(panes, id));
  const { shown, older } = selectSessions(listed, nowMs, {
    ...(slug === undefined ? {} : { slug }),
    ...(sinceMs === undefined ? {} : { sinceMs }),
    ...(given.has('--all') ? {} : { limit: SESSIONS_SHOWN }),
  });
  // Another folder's fault says nothing about the one asked for.
  const mattering = faults.filter((f) => f.folder === '' || slug === undefined || f.folder === slug);
  const code = say(sessionsSaid(mattering, shown.length, { since: since !== undefined, folder: folder !== undefined }, Boolean(process.env['CLAUDE_CONFIG_DIR']), configDirGone(process.env)));
  process.stdout.write(formatSessions(shown, nowMs));
  if (older > 0) process.stderr.write(`${older} older: --all\n`);
  return code;
}

function main(args: readonly string[]): number | Promise<number> {
  const [first] = args;
  if (args.length === 1 && (first === '--version' || first === '-V')) {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (args.length === 1 && (first === '--help' || first === '-h')) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (first === 'hook' && args.length === 1 && process.stdin.isTTY) {
    // Typed by hand it waited for input, and none left the mark of a failed hook (ship run #77).
    process.stderr.write('agent-pane: hook is what Claude Code runs; to install the hooks, run agent-pane hooks install\n');
    return 2;
  }
  if (first === 'hook' && args.length === 1) return import('./hook.js').then(({ hook }) => hook(process.stdin));
  // A Node that can't load the other modules is told so here, before one is loaded (tracker 223af432).
  const tooOld = earlyRefusal(process.versions.node);
  if (tooOld !== undefined) {
    process.stderr.write(`agent-pane: ${tooOld}\n`);
    return 2;
  }
  // No arguments, or flags: the dashboard, which prints usage off a terminal with none (§5.5, DB-10).
  return import('./command.js').then(({ asksHelp, forDashboard, nodeRefusal, unknownFlag }) => {
    // Help still prints, and hooks can still be taken out: neither needs what an older Node lacks.
    const old = nodeRefusal(process.versions.node);
    if (old !== undefined && !asksHelp(args) && !(first === 'hooks' && args[1] === 'uninstall')) {
      process.stderr.write(`agent-pane: ${old}\n`);
      return 2;
    }
    // After any command, not only the two that take flags: the others said what was wrong with `--help` (run #65).
    if (!forDashboard(args) && asksHelp(args)) {
      process.stdout.write(USAGE);
      return 0;
    }
    return forDashboard(args) ? dashboard(args) : command(args, unknownFlag(args.slice(0, 1)));
  });
}

function command(args: readonly string[], flag: string | undefined): number | Promise<number> {
  const [first] = args;
  if (first === 'follow') return follow(args.slice(1));
  if (first === 'hooks') return hooksCommand(args.slice(1));
  if (first === 'init') return init(args.slice(1));
  if (first === 'validate') return validate(args.slice(1));
  if (first === 'preview') return preview(args.slice(1));
  if (first === 'sessions') return sessions(args.slice(1));
  // A word is not echoed: nothing here needs it, and fixed text needs no `clean` (§7.4). A flag is named only as
  // `unknownFlag` admits it.
  process.stderr.write(`agent-pane: ${flag === undefined ? 'no such command' : `no flag ${flag}`}; agent-pane --help lists them\n`);
  return 2;
}

// `agent-pane sessions | head` closes the pipe early, which is not a failure.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EPIPE') process.exit(0);
  // A full disk, a closed descriptor: one line, never a stack (ship run #72).
  process.stderr.write(`agent-pane: the output could not be written (${error.code === undefined ? 'unknown' : error.code})\n`);
  process.exit(1);
});
// Nor is a stderr that can't be written (`2>&1 | head`, a full disk): what it carries is a note or a refusal, whose
// exit code stands, and there is nowhere left to say more.
process.stderr.on('error', () => {});

function finish(code: number): void {
  process.exitCode = code;
  // A view holds stdin open; once it has ended there is nothing left to wait for (the dashboard too, §5.5). The exit
  // waits for stderr first: on macOS a pipe takes writes asynchronously, and `stopped:` could be cut (review run #76).
  // A stderr that never drains is not waited on past a second.
  if (process.argv[2] === 'follow' || viewRan) {
    const out = () => process.exit(code);
    setTimeout(out, 1000);
    process.stderr.write('', out);
  }
}

/**
 * The last resort: whatever got here is an internal failure, and can carry a path, so it is printed
 * the way `follow`'s is: through `clean`, capped, one line, exit 1. A `hook` prints nothing: it got here
 * only if `hook.js` failed to load after this module did, so its record is lost, and it leaves the
 * machine marker as `hook()` does, with 1 only when none could be left (D216; the installed entry
 * discards the status). A failure before this module runs, in the entry's `CHECK` or loading `cli.js`
 * itself, never reaches here: `CHECK` leaves the machine marker for it (ship run #74).
 */
async function failed(error: unknown): Promise<number> {
  if (process.argv[2] === 'hook') return hookLost();
  process.stderr.write(`agent-pane: ${await internalText(error)}\n`);
  return 1;
}

async function hookLost(): Promise<number> {
  try {
    const { homeFolder, markHookFailed, panesRoot } = await import('./spool.js');
    return markHookFailed(panesRoot(homeFolder())) ? 0 : 1;
  } catch {
    return 1; // The marker's own module failed too: nothing is left to record with.
  }
}

// An async wrapper, so a throw before `main` returns is a rejection too.
void (async () => main(process.argv.slice(2)))().then(finish, (error: unknown) => failed(error).then(finish, () => finish(1)));
