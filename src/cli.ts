#!/usr/bin/env node
// The `agent-pane` binary (spec §8.4.6). No argument parser dependency: spec §3's package graph keeps this binary to `.` and `./validate`.
// Every command loads its modules when it runs, so `hook`, which the harness starts on every
// permission prompt, loads the spool and nothing else.
import { constants, openSync, readFileSync, realpathSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { OwnerMember, OwnerRefusal, ProvenanceRefusal } from './install.js';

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
                              check a theme; in a folder follow reads, name what it overrides
                              exits 0 when it loads, 2 when it doesn't
       agent-pane preview <file>
                              print one frame of a sample run drawn with the theme
       agent-pane -V, --version
       agent-pane -h, --help        also among the dashboard's or follow's flags
The dashboard and follow draw to a terminal. They exit 0, 2 on a refusal, 1 on an internal
failure, 128+n on signal n.
`;

// Read from the shipped manifest, so the version printed is the version installed.
function version(): string {
  const url = new URL('../package.json', import.meta.url);
  try {
    const manifest: unknown = JSON.parse(readFileSync(url, 'utf8'));
    if (typeof manifest === 'object' && manifest !== null && typeof (manifest as Record<string, unknown>)['version'] === 'string') {
      return (manifest as Record<string, string>)['version'] as string;
    }
  } catch {
    // A deleted manifest. An unparseable one stops Node before this runs, so it never gets here.
  }
  return 'unknown';
}

/** How much of an internal failure is printed. */
const FAILURE_CAP = 400;

/** Said beside a refusal when the session variable was set but no `claude` process started this one (D146). */
const ENGINE_IGNORED_TEXT = 'CLAUDE_CODE_SESSION_ID was ignored: this was not started by that session (a tmux or screen server can carry it on)';

/** Fixed text. Paths aren't echoed for a refusal: the one that failed may hold anything. */
const NOT_INSTALLED: Readonly<Record<Exclude<ProvenanceRefusal, OwnerRefusal>, string>> = {
  node_unresolved: 'the running node cannot be resolved',
  node_layout: 'the running node is not <prefix>/bin/node',
  not_global: "this copy is not the running node's own global install; install the package with that node's npm (npm install -g), then run that copy",
  prefix_mismatch:
    "npm installed this copy under a different prefix from the running node's; install it with the npm that came with this node, or use a node from nvm or nodejs.org",
  cwd_work_tree: 'the node or package to install sits inside the git work tree you are running this from; run it again from a folder outside that tree, such as your home folder',
  in_work_tree: 'the node or package to install sits inside a git work tree; use a node installed outside any project (nvm, nodejs.org, Homebrew)',
  unsafe_path: 'the install path holds a shell metacharacter',
};

/**
 * Fixed text (D295), one per refusal and per thing that failed, since each is fixed differently. The
 * commands compute the path themselves, so none is echoed (D148). A group-writable install is the usual
 * result of umask 002 (Linux user-private groups), where installing again writes the same modes, so that
 * text says `chmod`, not reinstall (review run #44: the old single text sent the person round that loop).
 */
const OWNER_REFUSED: Readonly<Record<OwnerRefusal, Readonly<Record<OwnerMember, string>>>> = {
  foreign_owner: {
    node: 'node is owned by another user, neither you nor root; use a node installed by you or by root (nvm, nodejs.org, Homebrew)',
    package: 'this package is owned by another user, neither you nor root; install it again with npm install -g, as yourself or as root',
  },
  shared_writable: {
    node: 'node can be written by its group or by others (usual under umask 002); run n="$(realpath "$(command -v node)")"; chmod go-w "$n" "$(dirname "$n")", then install the hooks again',
    package:
      'this package can be written by its group or by others (usual under umask 002); run chmod -R go-w "$(npm root -g)/@uluops/agent-pane", then install the hooks again',
  },
};

function notInstalled(refused: { readonly refusal: ProvenanceRefusal; readonly member?: OwnerMember }): string {
  const { refusal } = refused;
  return refusal === 'foreign_owner' || refusal === 'shared_writable' ? OWNER_REFUSED[refusal][refused.member ?? 'package'] : NOT_INSTALLED[refusal];
}

/** Fixed text (D150): the entry's pin differs and its version doesn't, so something changed the code without a release. */
// Ship run #27 (anxiety F1): this said "reinstall the package", which cannot help after a new build of
// the same version, and every pre-release build is 0.0.0; it then sent every new build through uninstall,
// which deletes every spool. D219 (Alex 2026-12-06, option A): a build's stamp is part of the version, so a
// new build re-pins with no refusal, and what is left here is code changed under an unchanged stamp.
const REPIN_REFUSED =
  "the hook's code changed but its version and build stamp didn't, so this is not a new build; look at what changed it. To pin it anyway, run `agent-pane hooks uninstall` (it deletes every spool), then `agent-pane hooks install`";

const SETTINGS_REFUSED = {
  unparseable: 'settings.json is not valid JSON; nothing was changed',
  not_object: 'settings.json is not a JSON object; nothing was changed',
  unreadable: 'settings.json cannot be read; nothing was changed',
  dangling_link: 'settings.json is a link to a missing file; nothing was changed',
} as const;

const SETTINGS_CHANGED = 'settings.json changed while installing; run it again';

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
  const [{ initTheme }, { panesRoot }, { clean }] = await Promise.all([import('./init.js'), import('./spool.js'), import('./sanitize.js')]);
  const folder = panesRoot(homedir());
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
  const [{ checkTheme }, { panesRoot }, { realpathOrSelf }] = await Promise.all([import('./check.js'), import('./spool.js'), import('./sessions.js')]);
  return checkTheme(args[0] as string, { user: panesRoot(homedir()), shipped: realpathOrSelf(SHIPPED_THEMES), uid: process.getuid?.() });
}

async function validate(args: readonly string[]): Promise<number> {
  const report = await checked('validate', args);
  if (report === undefined) return 2;
  process.stdout.write(`${report.lines.join('\n')}\n`);
  return report.loads ? 0 : 2;
}

async function preview(args: readonly string[]): Promise<number> {
  const report = await checked('preview', args);
  if (report === undefined) return 2;
  const { loadedTheme } = await import('./check.js');
  const theme = loadedTheme(report);
  if (theme === undefined) {
    process.stderr.write(`agent-pane: ${report.reason ?? 'that theme does not load'}; agent-pane validate says why\n`);
    return 2;
  }
  const { previewCols, previewDepth, previewRows } = await import('./preview.js');
  const tty = process.stdout.isTTY === true;
  const rows = previewRows(theme, previewCols(tty, process.stdout.columns), previewDepth(tty, process.env));
  process.stdout.write(`${rows.join('\n')}\n`);
  return 0;
}

/** Fixed text: a failed read or write carries the path it failed on, and none of it is echoed (§7.4). */
const HOOKS_IO_FAILED =
  'hooks not changed: a file this needs could not be read or written; check that the folder holding settings.json exists and is yours to write';

async function hooksCommand(args: readonly string[]): Promise<number> {
  try {
    return await hooksRun(args);
  } catch (error) {
    // A system error (it has a `syscall`) is real I/O: fixed text, since its message carries a path. Anything
    // else is not what the fixed text says, so it shows its cause, cleaned and capped as `follow stopped` is.
    if (typeof (error as { syscall?: unknown } | null)?.syscall === 'string') {
      process.stderr.write(`agent-pane: ${HOOKS_IO_FAILED}\n`);
      return 2;
    }
    let cause = 'internal failure';
    try {
      const { clean } = await import('./sanitize.js');
      cause = clean(String(error), FAILURE_CAP);
    } catch {
      // The fixed text stands.
    }
    process.stderr.write(`agent-pane: hooks not changed: ${cause}\n`);
    return 2;
  }
}

async function hooksRun(args: readonly string[]): Promise<number> {
  const [what] = args;
  if (args.length !== 1 || (what !== 'install' && what !== 'uninstall')) {
    process.stderr.write('agent-pane: hooks takes install or uninstall\n');
    return 2;
  }
  const install = await import('./install.js');
  const path = install.settingsPath(process.env, homedir());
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
    const { panesRoot, sweepSpools } = await import('./spool.js');
    const removed = sweepSpools(panesRoot(homedir()), Date.now(), 'all');
    process.stdout.write(`${change === 'written' ? 'hooks removed' : 'no agent-pane hooks were installed'}; ${removed} spool folders removed\n`);
    return 0;
  }
  const done = installHooks(install, path);
  if (!done.ok) {
    process.stderr.write(`agent-pane: ${done.text}\n`);
    return 2;
  }
  // Both paths passed SAFE_PATH, so they print as they are.
  process.stdout.write(
    `${done.written ? 'hooks installed' : 'hooks already installed'}: ${install.EVENTS.join(', ')} -> ${done.script}\n` +
      'a file tool under auto can still rewrite settings or the install; the README names the deny rule that stops it\n',
  );
  return 0;
}

type InstallModule = typeof import('./install.js');

/** What an install did: written or already there, with the script it points at; or why not, as `hooks install` prints it. */
type Installed = { readonly ok: true; readonly written: boolean; readonly script: string } | { readonly ok: false; readonly text: string };

/**
 * `hooks install`'s checks and write, once, for the command and for the views' `h` (D314 (1)): the same
 * provenance, owner guard, D150 re-pin refusal and conflict check, whoever asks. Sync, so a key can run
 * it; signing hashes `node`, so the view stops for that long (about a second for a 119 MB static node).
 * A thrown I/O error is the caller's: the command and the views word it each their own way.
 */
function installHooks(install: InstallModule, path: string): Installed {
  const checked = install.provenance(process.execPath, PACKAGE_DIR, process.cwd());
  if (!checked.ok) return { ok: false, text: `not installed: ${notInstalled(checked)}` };
  // Signing hashes `node` (up to ~119 MB on a static node), so settings are read after it: an edit made meanwhile is read,
  // not overwritten. What is left is the gap writeSettings re-checks. The guard re-applies D295 to each
  // file through the fd it hashes, so a file swapped in after `provenance` can't be pinned (run #44, M1).
  let signature: ReturnType<typeof install.signatureOf>;
  try {
    signature = install.signatureOf(checked.target, install.ownerGuard);
  } catch (error) {
    if (!(error instanceof install.OwnerRefused)) throw error;
    return { ok: false, text: `not installed: ${notInstalled(error)}` };
  }
  const command = install.commandOf(checked.target, signature);
  const read = install.readSettings(path);
  if (!read.ok) return { ok: false, text: SETTINGS_REFUSED[read.reason] };
  if (install.repinRefused(read.value, signature)) return { ok: false, text: `not installed: ${REPIN_REFUSED}` };
  const change = install.writeSettings(read, install.withOurs(read.value, command));
  if (change === 'conflict') return { ok: false, text: SETTINGS_CHANGED };
  return { ok: true, written: change === 'written', script: checked.target.script };
}

/**
 * D314 (2): a run of the dashboard, `follow` or `sessions` that finds our entries pinned to another
 * version of this same install re-pins them through `hooks install`'s checks, and says so in one line on
 * stderr. Not the hook (it runs on every prompt and stays write-only to the spool), and not the theme
 * commands, which read no hook state. Never stops the command: a re-pin that can't be done says so, and the
 * view's own hook state says the rest. Detection reads settings and `package.json` only; signing, which
 * hashes `node`, runs only when a re-pin is due.
 */
async function repinOnUpgrade(): Promise<void> {
  try {
    const install = await import('./install.js');
    const path = install.settingsPath(process.env, homedir());
    const read = install.readSettings(path);
    if (!read.ok) return;
    const checked = install.provenance(process.execPath, PACKAGE_DIR, process.cwd());
    const to = install.versionOf(PACKAGE_DIR);
    // Refused by provenance, the entries are still this package's when they name its script: a new build
    // installed group-writable (umask 002) is the usual case, and the view alone would say `hooks refused:
    // code changed`, which is not why. Any other copy (an npx cache) finds entries naming another script.
    const target = checked.ok ? checked.target : { script: join(realpathSync(PACKAGE_DIR), 'dist', 'cli.js') };
    const from = install.upgradeDue(read.value, target, to);
    if (from === undefined) return;
    const done: Installed = checked.ok ? installHooks(install, path) : { ok: false, text: `not installed: ${notInstalled(checked)}` };
    // Both versions passed VERSION's pattern, so they print as they are.
    process.stderr.write(done.ok ? `agent-pane: hooks re-pinned to this version (${from} -> ${to})\n` : `agent-pane: hooks not re-pinned: ${done.text}\n`);
  } catch {
    process.stderr.write('agent-pane: hooks not re-pinned: a file it needs could not be read or written; run agent-pane hooks install to try again\n');
  }
}

async function follow(args: readonly string[]): Promise<number> {
  const { asksHelp, flags } = await import('./command.js');
  // Help anywhere among follow's flags, as the dashboard's (review run #77).
  if (asksHelp(args)) {
    process.stdout.write(USAGE);
    return 0;
  }
  const given = flags(args, ['--session', '--label'], ['--plain', '--no-mouse']);
  if (given === undefined) {
    process.stderr.write("agent-pane: follow takes --session <id>, --label <name>, --plain and --no-mouse, each at most once; a value can't start with --\n");
    return 2;
  }
  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    process.stderr.write('agent-pane: follow draws to a terminal; stdin and stdout must both be one\n');
    return 2;
  }
  const [{ bind, bindingNotices, REFUSAL_TEXT }, { resolveRoots }, { Follower }, spool, { Pipeline }] = await Promise.all([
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
    roots: resolveRoots(process.env, homedir()),
    cwd: process.cwd(),
    session: given.get('--session'),
    engineSession,
    engineVouched,
  });
  if (!result.ok) {
    const ignored = result.engineIgnored === true ? `\nagent-pane: ${ENGINE_IGNORED_TEXT}` : '';
    process.stderr.write(`agent-pane: ${REFUSAL_TEXT[result.refusal]}${ignored}\n`);
    return 2;
  }
  await repinOnUpgrade();
  const label = given.get('--label');
  const panes = spool.panesRoot(homedir());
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
  saidAfter(follower);
  if (sweepFailed !== null) process.stderr.write(`agent-pane: ${(await import('./command.js')).sweepFailedText(sweepFailed)}\n`);
  return code;
}

/** What a view draws with, shared by `follow` and the dashboard (§3 Theme): themes load once, here (§8.4.2), the
 *  person's own, which must be theirs, then the package's; the colour depth; hook state; the spawn versions. */
async function looks(panes: string, plain: boolean): Promise<import('./tty.js').FollowOptions> {
  const [{ realpathOrSelf }, { depthOf }, { watchHooks }, themes, versions] = await Promise.all([
    import('./sessions.js'),
    import('./style.js'),
    import('./install.js'),
    import('./themes.js'),
    import('./versions.js'),
  ]);
  const own = themes.loadThemes(panes, { source: 'user', uid: process.getuid?.() ?? -1 });
  const hookOffer = await offerOf();
  const shipped = themes.loadThemes(realpathOrSelf(SHIPPED_THEMES), { source: 'shipped' });
  return {
    ...(plain ? { plain: true } : {}),
    depth: depthOf(process.env),
    hooks: watchHooks(process.env, homedir()),
    ...(hookOffer === undefined ? {} : { hookOffer }),
    themes: [...own.themes, ...shipped.themes],
    themeNotices: themes.noticesOf([own, shipped]),
    versions: new versions.SpawnVersions(versions.spawnsPath(homedir()), versions.agentsRoot(homedir())),
  };
}

/**
 * What `h` can do from this copy (D314 (1)), from provenance alone: it stats, and signs nothing, so a view
 * starts as fast as before. `not_global` and `prefix_mismatch` are the copies a global install would fix (an
 * `npx` cache, a linked checkout); any other refusal gets no offer, and `hooks install` says why.
 */
async function offerOf(): Promise<import('./tty.js').HookOffer | undefined> {
  const install = await import('./install.js');
  const checked = install.provenance(process.execPath, PACKAGE_DIR, process.cwd());
  if (checked.ok) return { kind: 'ready', install: () => installHooks(install, install.settingsPath(process.env, homedir())) };
  return checked.refusal === 'not_global' || checked.refusal === 'prefix_mismatch' ? { kind: 'global' } : undefined;
}

/** After the terminal is back: what the last `h` was refused with, in `hooks install`'s words (D314). */
function saidAfter(view: { readonly installRefused: string | null }): void {
  if (view.installRefused !== null) process.stderr.write(`agent-pane: ${view.installRefused}\n`);
}

/** A view has taken the terminal: `finish()` exits hard, since the view holds stdin open (§5.5). */
let viewRan = false;

/** Runs a view on the terminal until it quits, and says why when it failed. */
async function drawn(name: 'follow' | 'dashboard', view: import('./tty.js').View, mouse: boolean): Promise<number> {
  const [{ clean }, { descriptorScreen, run }] = await Promise.all([import('./sanitize.js'), import('./tty.js')]);
  // Frames go through a non-blocking descriptor on the terminal, so a hung-up terminal fails a write
  // instead of freezing the process (see `descriptorScreen`). No terminal to open: stdout, as before.
  let screen: import('./tty.js').Screen = process.stdout;
  try {
    const fd = openSync('/dev/tty', constants.O_WRONLY | constants.O_NONBLOCK | constants.O_NOCTTY);
    screen = descriptorScreen(process.stdout, fd, (into, bytes, at) => writeSync(into, bytes, at));
  } catch {
    // No controlling terminal: stdout stands.
  }
  viewRan = true;
  // The terminal is restored before the process goes, whichever way it goes. Registered before `run`, which takes the
  // terminal and runs the first tick at once: a signal during that tick (the dashboard's first discovery and sweep)
  // waits for it, then stops the view, instead of killing the process on the alternate screen (review run #76). A
  // handler runs only once this synchronous code has returned, so `shell` is set by then.
  let shell: import('./tty.js').Running | undefined;
  const stop = (code: number) => shell?.stop(code);
  const signals: [NodeJS.Signals, number][] = [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]];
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
  if (code === 1) process.stderr.write(`agent-pane: ${name} stopped: ${clean(String(shell.failure()), FAILURE_CAP)}\n`);
  return code;
}

/**
 * `agent-pane` alone, or with dashboard flags (dashboard spec §5.5, D308): the session dashboard on a terminal. Each
 * listed session's pipeline is bound as `--session` binds one (source `flag`), reading the spool discovery found.
 * Retention runs inside the dashboard, after its first discovery (§5.5).
 */
async function dashboard(args: readonly string[]): Promise<number> {
  const [{ dashboardCall, dashboardSetup, onTerminal, sweepFailedText }, { parseSince, resolveRoots }] = await Promise.all([import('./command.js'), import('./sessions.js')]);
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
  await repinOnUpgrade();
  const panes = spool.panesRoot(homedir());
  const view = new Dashboard({
    ...(await looks(panes, call.plain)),
    clock: () => Date.now(),
    ...dashboardSetup(call, {
      discovery: new Discovery(resolveRoots(process.env, homedir()).projects, panes),
      pipeline: (binding, spoolAt) => new Pipeline(binding, spoolAt),
      sweep: (now, keep) => spool.retainSpools(panes, now, keep),
    }),
  });
  const code = await drawn('dashboard', view, call.mouse);
  saidAfter(view);
  // After the terminal is restored, so it stays on screen (review run #76).
  if (view.sweepFailed !== null) process.stderr.write(`agent-pane: ${sweepFailedText(view.sweepFailed)}\n`);
  return code;
}

/** D178. Lines go to stdout, one a session, so a pipe gets only those; what the cut left out is said on stderr. */
async function sessions(args: readonly string[]): Promise<number> {
  const { flags, SINCE_REFUSED } = await import('./command.js');
  const given = flags(args, ['--since', '--folder'], ['--all']);
  if (given === undefined) {
    process.stderr.write("agent-pane: sessions takes --since <age>, --folder <path> and --all, each at most once; a value can't start with --\n");
    return 2;
  }
  const { folderSlug, formatSessions, listSessions, parseSince, resolveRoots, selectSessions, SESSIONS_SHOWN } = await import('./sessions.js');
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
  const slug = folder === undefined ? undefined : folderSlug(folder, process.cwd());
  await repinOnUpgrade();
  const nowMs = Date.now();
  const { shown, older } = selectSessions(listSessions(resolveRoots(process.env, homedir())), nowMs, {
    ...(slug === undefined ? {} : { slug }),
    ...(sinceMs === undefined ? {} : { sinceMs }),
    ...(given.has('--all') ? {} : { limit: SESSIONS_SHOWN }),
  });
  process.stdout.write(formatSessions(shown, nowMs));
  if (older > 0) process.stderr.write(`${older} older: --all\n`);
  return 0;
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
  if (first === 'hook' && args.length === 1) return import('./hook.js').then(({ hook }) => hook(process.stdin));
  // No arguments, or flags: the dashboard, which prints usage off a terminal with none (§5.5, DB-10).
  return import('./command.js').then(({ forDashboard }) => (forDashboard(args) ? dashboard(args) : command(args)));
}

function command(args: readonly string[]): number | Promise<number> {
  const [first] = args;
  if (first === 'follow') return follow(args.slice(1));
  if (first === 'hooks') return hooksCommand(args.slice(1));
  if (first === 'init') return init(args.slice(1));
  if (first === 'validate') return validate(args.slice(1));
  if (first === 'preview') return preview(args.slice(1));
  if (first === 'sessions') return sessions(args.slice(1));
  // The argument is not echoed: nothing here needs it, and fixed text needs no `clean` (§7.4).
  process.stderr.write('agent-pane: no such command; agent-pane --help lists them\n');
  return 2;
}

// `agent-pane sessions | head` closes the pipe early, which is not a failure.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
  process.exit(0);
});
// Nor is a closed stderr (`2>&1 | head`): what it carries is a note or a refusal, whose exit code stands.
process.stderr.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
});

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
 * itself, never reaches here and leaves no marker (ship run #26): `CHECK` swallows it by design.
 */
async function failed(error: unknown): Promise<number> {
  if (process.argv[2] === 'hook') return hookLost();
  let text = 'internal failure';
  try {
    const { clean } = await import('./sanitize.js');
    text = clean(String(error), FAILURE_CAP);
  } catch {
    // The fixed text stands.
  }
  process.stderr.write(`agent-pane: failed: ${text}\n`);
  return 1;
}

async function hookLost(): Promise<number> {
  try {
    const { markHookFailed, panesRoot } = await import('./spool.js');
    return markHookFailed(panesRoot(homedir())) ? 0 : 1;
  } catch {
    return 1; // The marker's own module failed too: nothing is left to record with.
  }
}

// An async wrapper, so a throw before `main` returns is a rejection too.
void (async () => main(process.argv.slice(2)))().then(finish, (error: unknown) => failed(error).then(finish, () => finish(1)));
