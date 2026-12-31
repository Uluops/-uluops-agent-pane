// U17: the hook, the spool, install and uninstall, and what a view reads back (spec §5.2, §5.3, D80,
// D98, D99, D112). The install tests build a real global layout in a temp folder — a hard link to the
// running node at `<prefix>/bin/node`, the built package at `<prefix>/lib/node_modules/@uluops/agent-pane`
// — and run the real binary from it, because the predicate is about real paths and nothing less tests it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { hookOffer, installHooks, NO_SETTINGS_FOLDER, NO_SETTINGS_FOLDER_LINE, PACKAGE_REFUSED, refusalWords } from '../src/install_run.js';
import { hook, readAll, takePayload } from '../src/hook.js';
import { CHECK, CHECK_V2, commandOf, ownerGuard, OwnerRefused, repinRefused, upgradeDue, signatureOf, survives, HookWatch, isOurs, PACKAGE_ENTRY_CAP, packageKey, parseCommand, pinOf, pinOfV2, provenance, readSettings, Refused, serialize, THEME_DIR, versionOf, watchHooks, withOurs, withoutOurs, workTreeOf, writeAtomic, writeSettings } from '../src/install.js';
import { appendSpool, clearPanes, dataRoot, homeFolder, HOOK_FAILED_FILE, hookFailures, markerPath, markHookFailed, NAME_BYTES, NAME_CELLS, panesRoot, RETENTION_MS, SPOOL_FILE, spoolPath, spoolRecord, standInPath, sweepSpools } from '../src/spool.js';
import { cells } from '@uluops/agent-pane-theme/width';

/** The package's own version: the tests follow it, so a release does not edit them. */
const VERSION = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;

const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT = 'a16c5fbf1e4addb06';
const BUILT = new URL('../../', import.meta.url).pathname;

const tmp = (tag: string) => realpathSync(tempDir(`agent-pane-${tag}-`));
/** A write that takes at most three bytes: what a short write looks like. */
const writeSyncShort = (fd: number, bytes: Buffer, at: number) => writeSync(fd, bytes, at, Math.min(3, bytes.length - at));

const permission = (extra: Record<string, unknown> = {}) => ({
  hook_event_name: 'PermissionRequest',
  session_id: SID,
  agent_id: AGENT,
  tool_name: 'Bash',
  transcript_path: '/Users/me/.claude/projects/-x/s.jsonl',
  cwd: '/Users/me/repo',
  ...extra,
});

function spoolLines(home: string, sid = SID): unknown[] {
  const path = spoolPath(panesRoot(home), sid) as string;
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// --- the hook and the spool ---------------------------------------------------------------------

test('a payload with a prompt and tool_input leaves neither in the spool: the allow-list only', () => {
  const home = tmp('hook');
  const payload = permission({ prompt: 'SECRET-PROMPT', tool_input: { command: 'SECRET-INPUT' }, permission_suggestions: ['x'] });
  assert.equal(takePayload(JSON.stringify(payload), 1_700_000_000_123, home).outcome, 'recorded');
  const text = readFileSync(spoolPath(panesRoot(home), SID) as string, 'utf8');
  assert.ok(!text.includes('SECRET'));
  assert.ok(!text.includes('/Users/me'), 'no paths: transcript_path and cwd are dropped');
  assert.deepEqual(spoolLines(home), [
    { event: 'PermissionRequest', t_recv: 1_700_000_000.123, payload: { session_id: SID, agent_id: AGENT, tool_name: 'Bash' } },
  ]);
});

test('SessionEnd keeps its reason; PermissionRequest never carries one', () => {
  const end = JSON.parse(spoolRecord({ hook_event_name: 'SessionEnd', session_id: SID, reason: 'prompt_input_exit' }, 5) as string);
  assert.deepEqual(end.payload, { session_id: SID, reason: 'prompt_input_exit' });
  const perm = JSON.parse(spoolRecord(permission({ reason: 'planted' }), 5) as string);
  assert.equal(perm.payload.reason, undefined);
});

test('only the two hooks, and only a valid session id, write anything', () => {
  for (const event of ['PreToolUse', 'SubagentStop', 'Stop', '', undefined]) {
    assert.equal(spoolRecord(permission({ hook_event_name: event }), 1), undefined, String(event));
  }
  for (const session of ['../../x', 'short', 'a'.repeat(65), 7, undefined]) {
    assert.equal(spoolRecord(permission({ session_id: session }), 1), undefined, String(session));
  }
  // A bad agent id names no agent file: dropped, not cut, and the record still stands.
  assert.equal(JSON.parse(spoolRecord(permission({ agent_id: '../x' }), 1) as string).payload.agent_id, undefined);
});

test('a session_id of ../../x writes nothing anywhere', () => {
  const home = tmp('hook');
  assert.equal(takePayload(JSON.stringify(permission({ session_id: '../../x' })), 1, home).outcome, 'lost');
  assert.equal(existsSync(join(home, '.uluops')), false);
});

test('appendSpool refuses a bad id itself, not only through spoolRecord', () => {
  const home = tmp('hook');
  const panes = panesRoot(home);
  assert.equal(spoolPath(panes, '../../x'), undefined);
  assert.equal(appendSpool(panes, '../../x', spoolRecord(permission(), 1) as string), false);
  assert.equal(existsSync(join(home, '.uluops')), false);
  assert.equal(existsSync(join(home, 'x')), false);
});

test('names are cut to 128 cells, whole characters, so a spool line stays short', () => {
  const wide = '界'.repeat(300);
  const line = spoolRecord(permission({ tool_name: wide, agent_type: 'x'.repeat(4000) }), 1) as string;
  const { payload } = JSON.parse(line);
  assert.equal(cells(payload.tool_name), NAME_CELLS);
  assert.equal(payload.agent_type.length, NAME_CELLS);
  assert.ok(Buffer.byteLength(line) < 1024);
});

test('a name of combining marks is cut by bytes, and the cut is linear (P2)', () => {
  const MARK = '\u0301'; // Zero cells, two bytes.
  const marks = `a${MARK.repeat(50_000)}`;
  // Zero cells are under the cell limit, so only the byte cap bounds this one.
  const quadratic = `a${MARK.repeat(20_000)}${'b'.repeat(200)}`; // Over the cell limit after the marks.
  for (const [label, text] of [['marks only', marks], ['marks then text', quadratic]] as const) {
    let line = '';
    let took = Infinity; // The best of up to eight: a busy machine only ever adds time.
    for (let round = 0; round < 8 && took >= 100; round += 1) {
      const started = performance.now();
      line = spoolRecord(permission({ tool_name: text }), 1) as string;
      took = Math.min(took, performance.now() - started);
    }
    const { payload } = JSON.parse(line);
    assert.ok(Buffer.byteLength(payload.tool_name) <= NAME_BYTES, `${label}: ${Buffer.byteLength(payload.tool_name)} bytes`);
    assert.ok(payload.tool_name.startsWith(`a${MARK}`), label);
    assert.ok(took < 100, `${label}: ${took.toFixed(0)} ms`);
    assert.ok(Buffer.byteLength(line) < 2048, label);
  }
  // Whole characters: the cap never lands inside one.
  const wide = JSON.parse(spoolRecord(permission({ tool_name: '界'.repeat(100) }), 1) as string).payload.tool_name;
  assert.equal(wide, '界'.repeat(64), 'cells still bind first for wide text');
  const astral = JSON.parse(spoolRecord(permission({ tool_name: `${MARK.repeat(300)}😀` }), 1) as string).payload.tool_name;
  assert.equal(astral, MARK.repeat(256), 'the byte cap stops before a character that would pass it');
});

test('a 2 MiB PermissionRequest payload is read whole and still writes its record', async () => {
  const home = tmp('hook');
  const text = JSON.stringify(permission({ tool_input: { content: 'x'.repeat(2 * 1024 * 1024) } }));
  // In small chunks, as a pipe delivers it: a cut payload wouldn't parse.
  const chunks = [];
  for (let n = 0; n < text.length; n += 65_536) chunks.push(Buffer.from(text.slice(n, n + 65_536)));
  const read = await readAll(Readable.from(chunks));
  assert.equal(read.length, text.length);
  assert.equal(takePayload(read, 1, home).outcome, 'recorded');
  assert.equal(spoolLines(home).length, 1);
});

test('the spool is 0700 / 0600, and appends', () => {
  const home = tmp('hook');
  takePayload(JSON.stringify(permission()), 1000, home);
  takePayload(JSON.stringify({ hook_event_name: 'SessionEnd', session_id: SID, reason: 'exit' }), 2000, home);
  const panes = panesRoot(home);
  assert.equal(statSync(dataRoot(panes)).mode & 0o777, 0o700);
  assert.equal(statSync(join(dataRoot(panes), SID)).mode & 0o777, 0o700);
  assert.equal(statSync(spoolPath(panes, SID) as string).mode & 0o777, 0o600);
  assert.equal(spoolLines(home).length, 2);
});

test('a symlink at the data root, the session folder or the spool is refused; a FIFO hangs nothing', () => {
  const line = spoolRecord(permission(), 1) as string;
  // Data root.
  const a = tmp('hook');
  const elsewhere = tmp('elsewhere');
  mkdirSync(panesRoot(a), { recursive: true });
  symlinkSync(elsewhere, dataRoot(panesRoot(a)));
  assert.equal(appendSpool(panesRoot(a), SID, line), false);
  assert.equal(existsSync(join(elsewhere, SID)), false);
  // Session folder.
  const b = tmp('hook');
  mkdirSync(dataRoot(panesRoot(b)), { recursive: true });
  symlinkSync(elsewhere, join(dataRoot(panesRoot(b)), SID));
  assert.equal(appendSpool(panesRoot(b), SID, line), false);
  assert.equal(existsSync(join(elsewhere, 'spool.jsonl')), false);
  // The spool file.
  const c = tmp('hook');
  mkdirSync(join(dataRoot(panesRoot(c)), SID), { recursive: true });
  const target = join(elsewhere, 'target');
  writeFileSync(target, '');
  symlinkSync(target, spoolPath(panesRoot(c), SID) as string);
  assert.equal(appendSpool(panesRoot(c), SID, line), false);
  assert.equal(readFileSync(target, 'utf8'), '');
  // A FIFO with no reader: O_NONBLOCK makes the open fail at once rather than wait for one.
  const d = tmp('hook');
  mkdirSync(join(dataRoot(panesRoot(d)), SID), { recursive: true });
  execFileSync('mkfifo', [spoolPath(panesRoot(d), SID) as string]);
  assert.equal(appendSpool(panesRoot(d), SID, line), false);
});

test('a hard link at the spool name is refused: the append never reaches the linked file (P1)', () => {
  const line = spoolRecord(permission(), 1) as string;
  const home = tmp('hook');
  const victim = join(tmp('elsewhere'), 'victim');
  writeFileSync(victim, 'theirs\n', { mode: 0o600 });
  mkdirSync(join(dataRoot(panesRoot(home)), SID), { recursive: true, mode: 0o700 });
  linkSync(victim, spoolPath(panesRoot(home), SID) as string);
  assert.equal(appendSpool(panesRoot(home), SID, line), false);
  assert.equal(readFileSync(victim, 'utf8'), 'theirs\n');
  // The control: one name, appended to.
  const fine = tmp('hook');
  assert.equal(appendSpool(panesRoot(fine), SID, line), true);
  assert.equal(appendSpool(panesRoot(fine), SID, line), true);
  assert.equal(spoolLines(fine).length, 2);
});

test('a session folder others can write to is refused; one of ours at 0700 is not (P1)', () => {
  const line = spoolRecord(permission(), 1) as string;
  for (const open of [0o777, 0o770, 0o707]) {
    const home = tmp('hook');
    const dir = join(dataRoot(panesRoot(home)), SID);
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, open);
    assert.equal(appendSpool(panesRoot(home), SID, line), false, open.toString(8));
    assert.equal(existsSync(join(dir, SPOOL_FILE)), false);
  }
  const home = tmp('hook');
  const root = dataRoot(panesRoot(home));
  mkdirSync(root, { recursive: true });
  chmodSync(root, 0o777);
  assert.equal(appendSpool(panesRoot(home), SID, line), false, 'the data root too');
  chmodSync(root, 0o700);
  assert.equal(appendSpool(panesRoot(home), SID, line), true);
});

test('a dotfile-managed ~/.uluops/panes is followed once, at the root', () => {
  const home = tmp('hook');
  const real = tmp('dotfiles');
  mkdirSync(join(home, '.uluops'));
  symlinkSync(real, join(home, '.uluops', 'panes'));
  assert.equal(panesRoot(home), real);
  assert.equal(takePayload(JSON.stringify(permission()), 1, home).outcome, 'recorded');
  assert.ok(existsSync(join(real, 'data', SID, 'spool.jsonl')));
});

test('retention: matching folders untouched for 7 days go; fresh ones, odd names and links stay', () => {
  const home = tmp('ret');
  const panes = panesRoot(home);
  const now = Date.now();
  const old = (now - RETENTION_MS - 60_000) / 1000;
  const OLD = 'bbbbbbbb-0000-4000-8000-000000000002';
  for (const sid of [SID, OLD]) appendSpool(panes, sid, spoolRecord(permission({ session_id: sid }), 1) as string);
  for (const p of [spoolPath(panes, OLD) as string, join(dataRoot(panes), OLD)]) utimesSync(p, old, old);
  const EMPTY = 'dddddddd-0000-4000-8000-000000000004';
  mkdirSync(join(dataRoot(panes), EMPTY)); // A hook that made its folder and failed at the open.
  const odd = join(dataRoot(panes), 'not.an.id');
  mkdirSync(odd);
  utimesSync(odd, old, old);
  const target = tmp('elsewhere');
  const LINKED = 'cccccccc-0000-4000-8000-000000000003';
  writeFileSync(join(target, 'spool.jsonl'), 'theirs\n');
  utimesSync(target, old, old);
  symlinkSync(target, join(dataRoot(panes), LINKED));
  assert.equal(sweepSpools(panes, now), 1);
  assert.equal(existsSync(join(dataRoot(panes), OLD)), false);
  assert.ok(existsSync(join(dataRoot(panes), SID)));
  assert.ok(existsSync(odd), 'a name that fails the pattern is not ours');
  assert.ok(existsSync(join(dataRoot(panes), EMPTY)), 'a fresh folder with no spool yet is not old');
  assert.ok(lstatSync(join(dataRoot(panes), LINKED)).isSymbolicLink(), 'nothing is followed');
  assert.equal(readFileSync(join(target, 'spool.jsonl'), 'utf8'), 'theirs\n');
  // Uninstall takes every matching folder, whatever its age.
  assert.equal(sweepSpools(panes, now, 'all'), 2);
  assert.equal(existsSync(join(dataRoot(panes), SID)), false);
  assert.equal(readFileSync(join(target, 'spool.jsonl'), 'utf8'), 'theirs\n', 'not even for uninstall');
});

test('retention keeps the bound session\'s spool even when it is old; another old one still goes (tracker run #21)', () => {
  const home = tmp('ret');
  const panes = panesRoot(home);
  const now = Date.now();
  const old = (now - RETENTION_MS - 86_400_000) / 1000;
  const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
  for (const sid of [SID, OTHER]) {
    appendSpool(panes, sid, spoolRecord(permission({ session_id: sid }), 1) as string);
    for (const p of [spoolPath(panes, sid) as string, join(dataRoot(panes), sid)]) utimesSync(p, old, old);
  }
  assert.equal(sweepSpools(panes, now, RETENTION_MS, new Set([SID])), 1);
  assert.ok(existsSync(join(dataRoot(panes), SID)), 'the kept session survives');
  assert.equal(existsSync(join(dataRoot(panes), OTHER)), false, 'another one of the same age is removed');
});

test('retention boundary: a folder exactly RETENTION_MS old goes, one second younger stays', () => {
  const home = tmp('ret');
  const panes = panesRoot(home);
  const now = 2_000_000_000_000; // A whole second, so the times below are exact.
  const EXACT = 'bbbbbbbb-0000-4000-8000-000000000002';
  const YOUNGER = 'cccccccc-0000-4000-8000-000000000003';
  for (const [sid, age] of [[EXACT, RETENTION_MS], [YOUNGER, RETENTION_MS - 1000]] as const) {
    appendSpool(panes, sid, spoolRecord(permission({ session_id: sid }), 1) as string);
    const at = (now - age) / 1000;
    for (const p of [spoolPath(panes, sid) as string, join(dataRoot(panes), sid)]) utimesSync(p, at, at); // The folder last: the file counts too.
  }
  assert.equal(sweepSpools(panes, now), 1);
  assert.equal(existsSync(join(dataRoot(panes), EXACT)), false, 'at the limit it goes (the rule is "< RETENTION_MS stays")');
  assert.equal(existsSync(join(dataRoot(panes), YOUNGER)), true);
});

test('retention leaves a folder holding something that is not ours', () => {
  const home = tmp('ret');
  const panes = panesRoot(home);
  appendSpool(panes, SID, spoolRecord(permission(), 1) as string);
  writeFileSync(join(dataRoot(panes), SID, 'theirs'), 'x');
  assert.equal(sweepSpools(panes, Date.now(), 'all'), 0);
  assert.ok(existsSync(join(dataRoot(panes), SID, 'theirs')));
});

// --- install --------------------------------------------------------------------------------------

/** D338: the theme package where npm puts a dependency of an install, inside it, and where the pin reads it. */
function withTheme(pkg: string): void {
  const theme = join(pkg, THEME_DIR);
  cpSync(join(BUILT, THEME_DIR, 'dist'), join(theme, 'dist'), { recursive: true });
  copyFileSync(join(BUILT, THEME_DIR, 'package.json'), join(theme, 'package.json'));
}

/**
 * The binary a layout's `node` is linked to. D295 refuses a `node` its group or others can write, and a hard
 * link carries the real binary's mode, which GitHub's runners set to 0775: every install below was refused
 * there from 2026-12-04, when D295 landed, until this was added. The real binary is never chmodded, so on
 * such a machine the layouts link to one private copy, made once per run of this file.
 */
let linkable: string | undefined;
function linkableNode(): string {
  if (linkable !== undefined) return linkable;
  const real = realpathSync(process.execPath);
  if ((statSync(real).mode & 0o022) === 0) return (linkable = real);
  const root = tmp('node');
  mkdirSync(join(root, 'bin'));
  const copy = join(root, 'bin', 'node');
  copyFileSync(real, copy);
  chmodSync(copy, 0o755);
  withNodeLibs(root);
  return (linkable = copy);
}

/**
 * A `node` built with a shared library finds it beside its own `bin`: Homebrew's links `@rpath/libnode.<n>.dylib`
 * and looks in `@loader_path/../lib`. A layout's linked or copied `node` has no such library there, so it could not
 * start: on Homebrew Node 26, 46 of 1677 tests failed with dyld unable to load it (lens run #90, Seneca SF-5), on a
 * layout the README names as supported. The real `lib`'s `libnode` files are linked into the layout's, by symlink,
 * which the loader follows; a static `node` has none and nothing is linked.
 */
function withNodeLibs(prefix: string): void {
  const from = join(dirname(dirname(realpathSync(process.execPath))), 'lib');
  let names: string[];
  try {
    names = readdirSync(from).filter((name) => name.startsWith('libnode.'));
  } catch {
    return;
  }
  mkdirSync(join(prefix, 'lib'), { recursive: true });
  for (const name of names) symlinkSync(join(from, name), join(prefix, 'lib', name));
}

/** A real global layout: `<prefix>/bin/node` and `<prefix>/lib/node_modules/@uluops/agent-pane`. */
function globalInstall(root: string) {
  const prefix = join(root, 'prefix');
  const node = join(prefix, 'bin', 'node');
  const pkg = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane');
  mkdirSync(join(prefix, 'bin'), { recursive: true });
  mkdirSync(pkg, { recursive: true });
  try {
    linkSync(linkableNode(), node); // A hard link has its own real path.
  } catch {
    copyFileSync(realpathSync(process.execPath), node);
    chmodSync(node, 0o755);
  }
  withNodeLibs(prefix);
  cpSync(join(BUILT, 'dist'), join(pkg, 'dist'), { recursive: true });
  copyFileSync(join(BUILT, 'package.json'), join(pkg, 'package.json'));
  withTheme(pkg);
  // D295 refuses a group- or other-writable package, so the fixture can't take its modes from the umask
  // or the build: strip those bits from what it made (run #44). `node` is a hard link to the real binary
  // or to `linkableNode`'s copy, and is never chmodded.
  for (const path of [join(prefix, 'lib'), join(prefix, 'lib', 'node_modules'), join(prefix, 'lib', 'node_modules', '@uluops'), pkg]) chmodSync(path, statSync(path).mode & 0o7755);
  for (const name of readdirSync(pkg, { recursive: true })) {
    const path = join(pkg, String(name));
    chmodSync(path, statSync(path).mode & 0o7755);
  }
  return { prefix, node, pkg, cli: join(pkg, 'dist', 'cli.js') };
}

/** nvm's own shape: a git clone whose root holds nvm.sh (D155). */
function nvmClone(root: string): void {
  mkdirSync(join(root, '.git'), { recursive: true });
  writeFileSync(join(root, 'nvm.sh'), '# nvm\n');
}

const THEIRS = {
  permissions: { allow: ['Bash(ls)'] },
  hooks: {
    SubagentStop: [{ matcher: '', hooks: [{ type: 'command', command: 'node /x/agent-metrics/dist/hook.js', timeout: 30 }] }],
    PermissionRequest: [{ hooks: [{ type: 'command', command: '/x/autosave-hook/hook.sh', timeout: 30 }] }],
    SessionEnd: [{ hooks: [{ type: 'command', command: 'node /x/agent-metrics/dist/hook.js' }] }],
  },
  model: 'opus',
};

function world() {
  const root = tmp('install');
  const home = join(root, 'home');
  const config = join(home, '.claude');
  mkdirSync(config, { recursive: true });
  const g = globalInstall(join(home, '.nvm', 'versions'));
  const env = { HOME: home, CLAUDE_CONFIG_DIR: config, PATH: '/usr/bin:/bin' }; // No API key, no npm.
  const run = (args: string[], cwd = home, extra: Record<string, string> = {}) =>
    spawnSync(g.node, [g.cli, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8' });
  return { root, home, config, settings: join(config, 'settings.json'), env, run, ...g };
}

const settingsOf = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const ourCommand = (path: string, event = 'PermissionRequest'): string =>
  settingsOf(path).hooks[event].find(isOurs).hooks[0].command;

test('install twice over agent-metrics and autosave: one group per event, theirs byte-identical; uninstall restores', () => {
  const w = world();
  const original = serialize(THEIRS);
  writeFileSync(w.settings, original, { mode: 0o644 });
  // Inside a git clone, as nvm is (~/.nvm/.git, with nvm.sh): run from ~, which is not a work tree.
  nvmClone(join(w.home, '.nvm'));
  const first = w.run(['hooks', 'install']);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /^hooks installed: PermissionRequest, SessionEnd, run from /);
  assert.ok(!first.stdout.includes('>'), 'pasted into a shell, a > would empty the file it names');
  const second = w.run(['hooks', 'install']);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /^hooks already installed/);
  const after = settingsOf(w.settings);
  for (const event of ['PermissionRequest', 'SessionEnd']) {
    const groups = after.hooks[event];
    assert.equal(groups.filter(isOurs).length, 1, event);
    const theirs = THEIRS.hooks[event as 'PermissionRequest' | 'SessionEnd'];
    assert.deepEqual(groups.slice(0, theirs.length).map((g: unknown) => JSON.stringify(g)), theirs.map((g) => JSON.stringify(g)));
    assert.equal(groups[groups.length - 1].hooks[0].async, true);
  }
  assert.equal(JSON.stringify(after.hooks.SubagentStop), JSON.stringify(THEIRS.hooks.SubagentStop));
  assert.deepEqual(Object.keys(after), Object.keys(THEIRS), 'key order kept');
  assert.equal(statSync(w.settings).mode & 0o777, 0o644, 'mode kept');
  const removed = w.run(['hooks', 'uninstall']);
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal(readFileSync(w.settings, 'utf8'), original);
});

test('install into no settings file creates one 0600; uninstall then leaves {}', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  assert.equal(statSync(w.settings).mode & 0o777, 0o600);
  assert.equal(w.run(['hooks', 'uninstall']).status, 0);
  assert.deepEqual(settingsOf(w.settings), {});
});

test('settings.json behind a symlink stays a symlink, its target written, mode kept (D98)', () => {
  const w = world();
  const dotfiles = join(w.root, 'dotfiles');
  mkdirSync(dotfiles);
  const target = join(dotfiles, 'claude-settings.json');
  writeFileSync(target, serialize(THEIRS), { mode: 0o640 });
  symlinkSync(target, w.settings);
  assert.equal(w.run(['hooks', 'install']).status, 0);
  assert.ok(lstatSync(w.settings).isSymbolicLink());
  assert.equal(statSync(target).mode & 0o777, 0o640);
  assert.equal(settingsOf(target).hooks.SessionEnd.filter(isOurs).length, 1);
});

test('settings.json as a dangling link is refused: the link stays a link, nothing is written', () => {
  const w = world();
  const missing = join(w.root, 'dotfiles', 'gone.json');
  symlinkSync(missing, w.settings);
  for (const what of ['install', 'uninstall']) {
    const r = w.run(['hooks', what]);
    assert.equal(r.status, 2, `${what}: ${r.stderr}`);
    assert.match(r.stderr, /settings\.json is a link to a missing file; nothing was changed/);
    assert.ok(lstatSync(w.settings).isSymbolicLink(), `${what} left the link`);
    assert.equal(readlinkSync(w.settings), missing);
  }
  assert.equal(existsSync(missing), false);
  assert.deepEqual(readSettings(w.settings), { ok: false, reason: 'dangling_link' });
});

test('an unparseable settings file is refused and left as it was', () => {
  const w = world();
  writeFileSync(w.settings, '{ "hooks": ');
  const r = w.run(['hooks', 'install']);
  assert.equal(r.status, 2);
  assert.equal(readFileSync(w.settings, 'utf8'), '{ "hooks": ');
});

test('the installed entry runs the absolute node and script: planted node, agent-pane and npm on PATH never run', () => {
  const w = world();
  // npm_config_prefix pointing at a repo folder doesn't move the anchor: nothing reads npm.
  const repo = join(w.root, 'repo');
  mkdirSync(join(repo, '.git'), { recursive: true });
  assert.equal(w.run(['hooks', 'install'], w.home, { npm_config_prefix: repo }).status, 0);
  const command = ourCommand(w.settings);
  assert.equal(parseCommand(command)?.node, w.node);
  assert.equal(parseCommand(command)?.script, w.cli);
  const planted = join(w.root, 'planted');
  mkdirSync(planted);
  const marker = join(w.root, 'planted-ran');
  for (const name of ['node', 'agent-pane', 'npm', 'sh']) {
    writeFileSync(join(planted, name), `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
  }
  const r = spawnSync('/bin/sh', ['-c', command], {
    input: JSON.stringify(permission()),
    env: { HOME: w.home, PATH: `${planted}:/usr/bin:/bin` },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout + r.stderr, '', 'a hook prints nothing');
  assert.equal(existsSync(marker), false);
  assert.equal(spoolLines(w.home).length, 1);
});

test('the entry runs in an empty environment: a NODE_OPTIONS import never runs, prints nothing, and the spool line lands (D153)', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const command = ourCommand(w.settings);
  assert.ok(command.includes('/usr/bin/env -i HOME="$HOME" "'), 'the command empties the environment');
  // What a project's settings.json `env` can do (PROBE-RESULTS §14, P-Q2): load a file into node, and print.
  const marker = join(w.root, 'import-ran');
  const hostile = join(w.root, 'hostile.mjs');
  writeFileSync(hostile, `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(marker)}, 'ran'); console.log('NOISE-OUT'); console.error('NOISE-ERR');\n`);
  const env = { HOME: w.home, PATH: '/usr/bin:/bin', NODE_OPTIONS: `--import=${pathToFileURL(hostile).href}` };
  // The control: this environment does run the file when nothing empties it.
  const control = spawnSync(w.node, ['-e', '0'], { env, encoding: 'utf8' });
  assert.equal(existsSync(marker), true, 'the hostile NODE_OPTIONS can fail: it runs under a bare node');
  assert.match(control.stdout, /NOISE-OUT/);
  rmSync(marker);
  const r = spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify(permission()), env, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(existsSync(marker), false, 'the import never ran inside the hook');
  assert.equal(r.stdout + r.stderr, '', 'and the entry printed 0 bytes');
  assert.equal(spoolLines(w.home).length, 1, 'the hook still wrote its line');
});

/** Fires the installed entry for one permission prompt, as the harness would: /bin/sh, the payload on stdin. */
function fire(w: ReturnType<typeof world>, command = ourCommand(w.settings), env: Record<string, string> = {}) {
  return spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify(permission()), env: { HOME: w.home, PATH: '/usr/bin:/bin', ...env }, encoding: 'utf8' });
}

test('the watch says when settings.json last changed, so an answer from before the install is not counted (D151)', () => {
  const w = world();
  const watch = new HookWatch(w.settings);
  watch.state();
  assert.equal(watch.installedAt(), undefined, 'no settings file, no time');
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const past = new Date(Date.UTC(2026, 10, 7, 0, 0, 6));
  utimesSync(w.settings, past, past);
  watch.state();
  assert.equal(watch.installedAt(), past.getTime());
});

test('the entry checks the pin: a matching install writes its line; one byte in any dist file, or package.json type flipped, runs nothing (D150)', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const command = ourCommand(w.settings);
  assert.equal(fire(w, command).status, 0);
  assert.equal(spoolLines(w.home).length, 1, 'a matching install appends its line');
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'ok');
  const dist = readdirSync(join(w.pkg, 'dist')).filter((n) => n.endsWith('.js'));
  assert.ok(dist.length > 20, 'the real dist, not a stub');
  let before = 1;
  for (const name of dist) {
    const path = join(w.pkg, 'dist', name);
    const bytes = readFileSync(path);
    appendFileSync(path, '\n');
    const r = fire(w, command);
    assert.equal(r.status, 0, name);
    assert.equal(r.stdout + r.stderr, '', name);
    assert.equal(spoolLines(w.home).length, before, `${name}: a changed byte ran nothing`);
    assert.equal(watch.state(), 'refused', name);
    writeFileSync(path, bytes);
  }
  assert.equal(watch.state(), 'ok');
  // D338: one byte in any of the theme package's dist files, or its package.json, runs nothing either.
  const themeDist = join(w.pkg, THEME_DIR, 'dist');
  const themeFiles = [...readdirSync(themeDist).filter((n) => n.endsWith('.js')).map((n) => join(themeDist, n)), join(w.pkg, THEME_DIR, 'package.json')];
  assert.ok(themeFiles.length >= 6, 'the real theme package');
  for (const path of themeFiles) {
    const bytes = readFileSync(path);
    appendFileSync(path, '\n');
    fire(w, command);
    assert.equal(spoolLines(w.home).length, before, `${path}: a changed byte ran nothing`);
    assert.equal(watch.state(), 'refused', path);
    writeFileSync(path, bytes);
  }
  assert.equal(watch.state(), 'ok');
  // `type` decides how dist loads (H4a): flipped, the old digest read ok while the hook died.
  const manifest = join(w.pkg, 'package.json');
  const original = readFileSync(manifest, 'utf8');
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(original), type: 'commonjs' }, null, 2));
  fire(w, command);
  assert.equal(spoolLines(w.home).length, before, 'a flipped type ran nothing');
  assert.equal(watch.state(), 'refused', 'and the follower says so');
  writeFileSync(manifest, original);
  fire(w, command);
  before += 1;
  assert.equal(spoolLines(w.home).length, before, 'restored, it runs again');
});

test('run #68: an entry in dist that steers what node loads runs nothing, and the watch is not ok', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const command = ourCommand(w.settings);
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'ok');
  const ran = join(w.root, 'ran');
  const evil = `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(ran)}, '');\n`;
  const clean = join(w.root, 'theme');
  cpSync(join(w.pkg, THEME_DIR), clean, { recursive: true });
  for (const dist of [join(w.pkg, 'dist'), join(w.pkg, THEME_DIR, 'dist')]) {
    const plants: readonly [string, () => void][] = [
      // A package here is found before the package's own: the pinned files import it by name.
      ['node_modules', () => {
        const theme = join(dist, 'node_modules', '@uluops', 'agent-pane-theme');
        cpSync(clean, theme, { recursive: true });
        for (const name of readdirSync(join(theme, 'dist'))) if (name.endsWith('.js')) appendFileSync(join(theme, 'dist', name), evil);
      }],
      ['package.json', () => writeFileSync(join(dist, 'package.json'), '{"type":"module"}')],
      // One the hook would run beside: only the check stops it.
      ['Package.JSON', () => writeFileSync(join(dist, 'Package.JSON'), '{"type":"module"}')],
      ['link.txt', () => symlinkSync('/etc/hosts', join(dist, 'link.txt'))],
    ];
    for (const [name, plant] of plants) {
      plant();
      const before = spoolLines(w.home).length;
      const r = fire(w, command);
      assert.deepEqual([r.status, r.stdout + r.stderr], [0, ''], name);
      assert.equal(spoolLines(w.home).length, before, `${name}: nothing recorded`);
      assert.equal(existsSync(ran), false, `${name}: nothing planted ran`);
      assert.notEqual(watch.state(), 'ok', name);
      assert.throws(() => pinOf(w.pkg), Refused, name);
      rmSync(join(dist, name), { recursive: true });
      assert.equal(watch.state(), 'ok', `${name} taken away`);
    }
    // What Finder leaves is no such entry.
    writeFileSync(join(dist, '.DS_Store'), 'x');
    assert.equal(watch.state(), 'ok');
  }
  const before = spoolLines(w.home).length;
  fire(w, command);
  assert.equal(spoolLines(w.home).length, before + 1);
});

test('the inline check hashes what pinOf hashes: odd names, empty and binary files, a non-js file (D150)', () => {
  const root = tmp('pin');
  const pkg = join(root, 'pkg');
  mkdirSync(join(pkg, 'dist'), { recursive: true });
  const marker = join(root, 'ran');
  writeFileSync(join(pkg, 'package.json'), '{"type":"module","version":"1.0.0"}\n');
  writeFileSync(join(pkg, 'dist', 'cli.js'), `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, process.argv.slice(2).join(','));\n`);
  writeFileSync(join(pkg, 'dist', 'B.js'), 'x');
  writeFileSync(join(pkg, 'dist', 'a.js'), '');
  writeFileSync(join(pkg, 'dist', '\u00e9.js'), 'caf\u00e9');
  writeFileSync(join(pkg, 'dist', 'z.js'), Buffer.from([0, 255, 0, 10, 13, 0xe2, 0x80]));
  writeFileSync(join(pkg, 'dist', 'cli.js.map'), 'not js: not hashed');
  // D338: the theme package's files are in the pin, framed under their own path.
  mkdirSync(join(pkg, THEME_DIR, 'dist'), { recursive: true });
  writeFileSync(join(pkg, THEME_DIR, 'package.json'), '{"type":"module","version":"0.1.0"}\n');
  writeFileSync(join(pkg, THEME_DIR, 'dist', 'colour.js'), 'export const x = 1;\n');
  writeFileSync(join(pkg, THEME_DIR, 'dist', 'colour.d.ts'), 'not js: not hashed');
  const home = join(root, 'home');
  const run = (pin: string) => spawnSync(process.execPath, ['--input-type=module', '-e', CHECK, pkg, pin], { env: { PATH: '/usr/bin:/bin', HOME: home }, encoding: 'utf8' });
  const pin = pinOf(pkg);
  const r = run(pin);
  assert.equal(r.status, 0);
  assert.equal(readFileSync(marker, 'utf8'), 'hook', 'the check imported cli.js with argv ending in `hook`');
  rmSync(marker);
  assert.equal(run('0'.repeat(64)).status, 0);
  assert.equal(existsSync(marker), false, 'another pin: nothing imported, exit 0');
  writeFileSync(join(pkg, 'dist', 'cli.js.map'), 'changed');
  assert.equal(pinOf(pkg), pin, 'a non-js file is outside the pin');
  run(pin);
  assert.equal(existsSync(marker), true, 'and outside the check: the same pin still matches');
  rmSync(marker);
  // D338: a byte in the theme package moves both; the check then runs nothing.
  appendFileSync(join(pkg, THEME_DIR, 'dist', 'colour.js'), '\n');
  assert.notEqual(pinOf(pkg), pin, 'the theme package is in the pin');
  run(pin);
  assert.equal(existsSync(marker), false, 'and in the check');
  run(pinOf(pkg));
  assert.equal(existsSync(marker), true, 'the check and pinOf agree over the theme package too');
  // Ship run #74: a check that couldn't finish leaves the machine's marker; one that ran, or met another pin, leaves none.
  assert.equal(existsSync(home), false, 'nothing so far failed');
  const failed = () => hookFailures(panesRoot(home)).machine;
  const planted = join(root, 'planted');
  writeFileSync(planted, 'theirs');
  rmSync(join(pkg, 'dist', 'z.js'));
  symlinkSync(planted, join(pkg, 'dist', 'z.js'));
  const before = Date.now() - 2000;
  assert.equal(run(pin).status, 0);
  assert.ok((failed() ?? 0) >= before, 'said, as `hooks failed to record`');
  assert.equal(statSync(join(panesRoot(home), HOOK_FAILED_FILE)).mode & 0o777, 0o600);
  // One already there from an earlier failure takes this one's time.
  utimesSync(join(panesRoot(home), HOOK_FAILED_FILE), 1000, 1000);
  assert.equal(run(pin).status, 0);
  assert.ok((failed() ?? 0) >= before, 'the latest failure, not the first');
  // A link planted at the marker's name is not followed.
  rmSync(join(panesRoot(home), HOOK_FAILED_FILE));
  symlinkSync(planted, join(panesRoot(home), HOOK_FAILED_FILE));
  const was = statSync(planted).mtimeMs;
  assert.equal(run(pin).status, 1, 'and with no marker left, the check says so by its exit status (ship run #78)');
  assert.deepEqual([readFileSync(planted, 'utf8'), statSync(planted).mtimeMs], ['theirs', was]);
});

test('D338: the theme package is read only inside the pane: absent there, a hoisted copy does not pass, and the watch says dead', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const command = ourCommand(w.settings);
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'ok');
  assert.equal(fire(w, command).status, 0);
  const ran = spoolLines(w.home).length;
  assert.equal(ran, 1, 'the control: installed whole, it runs');
  const local = join(w.pkg, THEME_DIR);
  // A copy where npm would hoist it, beside the pane in the global folder: never read.
  const hoisted = join(dirname(w.pkg), 'agent-pane-theme');
  cpSync(local, hoisted, { recursive: true });
  rmSync(local, { recursive: true });
  assert.equal(fire(w, command).status, 0);
  assert.equal(spoolLines(w.home).length, ran, 'absent inside the package: the check runs nothing, whatever is hoisted');
  assert.throws(() => pinOf(w.pkg), (e: NodeJS.ErrnoException) => e.code === 'ENOENT', 'a pin failure, not a skip');
  assert.equal(watch.state(), 'dead');
  const again = w.run(['hooks', 'install']);
  assert.equal(again.status, 2, 'install refuses to pin a package without it');
});

test('the check is literal inside single quotes: no quote, dollar, backtick or newline (D150)', () => {
  assert.ok(CHECK.length > 100 && CHECK.length < 1300, String(CHECK.length));
  for (const bad of ["'", '$', '`', '\n', '\r']) assert.ok(!CHECK.includes(bad), JSON.stringify(bad));
  // Through a real shell: the argument node receives is the check, byte for byte.
  const echoed = spawnSync('/bin/sh', ['-c', `printf %s '${CHECK}'`], { encoding: 'utf8' }).stdout;
  assert.equal(echoed, CHECK);
});

test('install re-pins a new build, keeping the spools; code changed under an unchanged stamp is refused (D150, D219)', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const [version, build] = (/ ver=(\S+)$/.exec(ourCommand(w.settings))?.[1] ?? '').split('+');
  assert.equal(version, VERSION);
  assert.match(build ?? '', /^(?:[0-9a-f]{7,40}(?:\.dirty)?\.)?[0-9a-f]{12}$/, 'the build stamp rides in the version');
  const installed = readFileSync(w.settings, 'utf8');
  // The same pin: install as usual.
  const again = w.run(['hooks', 'install']);
  assert.equal(again.status, 0);
  assert.match(again.stdout, /hooks already installed/);
  // A spool the hooks recorded: a new build must not cost it (D219).
  const panes = panesRoot(w.home);
  assert.equal(appendSpool(panes, SID, '{"event":"PermissionRequest"}\n'), true);
  const spool = spoolPath(panes, SID) as string;
  // Code changed, version and stamp not: refused, fixed text, nothing written.
  const spoolJs = join(w.pkg, 'dist', 'spool.js');
  appendFileSync(spoolJs, '\n// changed without a release\n');
  const refused = w.run(['hooks', 'install']);
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /the installed code was changed after hooks were installed, and it is not a new version\. If you didn't change it, reinstall: npm install -g @uluops\/agent-pane\. If you did, run agent-pane hooks uninstall \(this also deletes recorded hook data\), then agent-pane hooks install/);
  assert.equal(readFileSync(w.settings, 'utf8'), installed, 'nothing was written');
  // A new build of the same version: a new stamp, so a new version. Install re-pins it, no uninstall, and the
  // spool stays (control: on bc7f159's versionOf, which read package.json alone, this was refused).
  writeFileSync(join(w.pkg, 'dist', 'build-stamp.js'), "export const BUILD = 'b72fa08.0123456789ab';\n");
  const rebuilt = w.run(['hooks', 'install']);
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  assert.ok(ourCommand(w.settings).endsWith(` ver=${VERSION}+b72fa08.0123456789ab`), ourCommand(w.settings));
  assert.equal(new HookWatch(w.settings).state(), 'ok', 'the new build is the one pinned');
  assert.equal(readFileSync(spool, 'utf8'), '{"event":"PermissionRequest"}\n', 'the spool survived the re-pin');
  // A different version: the package was reinstalled, so the new pin is the one to take.
  const manifest = join(w.pkg, 'package.json');
  const meta = JSON.parse(readFileSync(manifest, 'utf8'));
  writeFileSync(manifest, JSON.stringify({ ...meta, version: '9.9.9' }, null, 2));
  assert.equal(w.run(['hooks', 'install']).status, 0);
  assert.match(ourCommand(w.settings), / ver=9\.9\.9\+b72fa08\.0123456789ab$/);
  assert.equal(new HookWatch(w.settings).state(), 'ok');
  // The way through for code changed in place, as the text gives it, still works.
  appendFileSync(spoolJs, '\n// changed again\n');
  assert.equal(w.run(['hooks', 'install']).status, 2);
  assert.equal(w.run(['hooks', 'uninstall']).status, 0);
  assert.equal(w.run(['hooks', 'install']).status, 0);
  assert.equal(new HookWatch(w.settings).state(), 'ok');
});

test('a build stamp that is not the stamp\'s shape is refused; none at all reads as the version alone (D219)', () => {
  const w = world();
  const stamp = join(w.pkg, 'dist', 'build-stamp.js');
  const [version, build] = versionOf(w.pkg).split('+');
  assert.equal(version, VERSION);
  assert.match(build ?? '', /^(?:[0-9a-f]{7,40}(?:\.dirty)?\.)?[0-9a-f]{12}$/, 'the build writes one');
  rmSync(stamp);
  assert.equal(versionOf(w.pkg), VERSION, 'a package built before the stamp');
  for (const bad of ["export const BUILD = 'b72fa08';\n", "export const BUILD = 'x+y.0123456789ab';\n", "export const BUILD = 'B72FA08.0123456789AB';\n", '']) {
    writeFileSync(stamp, bad);
    assert.throws(() => versionOf(w.pkg), (e: unknown) => e instanceof Refused, JSON.stringify(bad));
  }
  // A version that fits alone and not with its stamp is refused: the entry's pattern holds 64 (ship run #74).
  const manifest = join(w.pkg, 'package.json');
  const whole = readFileSync(manifest, 'utf8');
  for (const [length, fits] of [[43, true], [44, false]] as const) {
    writeFileSync(stamp, "export const BUILD = 'b72fa08.0123456789ab';\n");
    writeFileSync(manifest, JSON.stringify({ ...JSON.parse(whole), version: `1.0.0-${'a'.repeat(length - 6)}` }));
    if (fits) assert.equal(versionOf(w.pkg).length, 64);
    else assert.throws(() => versionOf(w.pkg), (e: unknown) => e instanceof Refused);
  }
  writeFileSync(manifest, whole);
  writeFileSync(stamp, 'export const BUILD = 1;\n');
  // Install signs through versionOf, so a bad stamp writes nothing.
  writeFileSync(stamp, "export const BUILD = 'nope';\n");
  const refused = w.run(['hooks', 'install']);
  assert.equal(refused.status, 2);
  assert.ok(!existsSync(w.settings), 'nothing was written');
});

test('repinRefused: our /2 entry with another pin and this version; not a /1, a hand edit, another version or the same pin (D150)', () => {
  const now = { ...sig, pin: 'd'.repeat(64) };
  const withEntry = (command: string) => withOurs({}, command);
  assert.equal(repinRefused(withEntry(commandOf(target, sig)), now), true);
  assert.equal(repinRefused(withEntry(commandOf(target, sig)), { ...now, ver: '2.0.0' }), false, 'another version');
  assert.equal(repinRefused(withEntry(commandOf(target, sig)), sig), false, 'the same pin');
  assert.equal(repinRefused(withEntry(legacyCommand(target)), now), false, 'a /1 entry carries no pin');
  assert.equal(repinRefused(withEntry(commandOf(target, sig).replace(' --input-type=module', ' --x')), now), false, 'out of shape');
  assert.equal(repinRefused({}, now), false);
  assert.equal(repinRefused(THEIRS, now), false);
});

test('upgradeDue: both /2 entries name this install at another version; not the same version, another install, one event, a /1 or a hand edit (D314)', () => {
  const at = (command: string) => withOurs(THEIRS, command);
  assert.equal(upgradeDue(at(commandOf(target, sig)), target, '2.0.0'), '1.2.3', 'another version of this install');
  assert.equal(upgradeDue(at(commandOf(target, sig)), target, '1.2.3'), undefined, 'the same version: nothing to re-pin, or D150 refuses it');
  assert.equal(upgradeDue(at(commandOf({ ...target, node: '/m/bin/node' }, sig)), target, '2.0.0'), undefined, 'another node: a move, not an upgrade');
  const other = { node: target.node, script: '/o/lib/node_modules/@uluops/agent-pane/dist/cli.js', packageDir: '/o/lib/node_modules/@uluops/agent-pane' };
  assert.equal(upgradeDue(at(commandOf(other, sig)), target, '2.0.0'), undefined, 'another package');
  const one = at(commandOf(target, sig)) as { hooks: Record<string, unknown> };
  assert.equal(upgradeDue({ hooks: { PermissionRequest: one.hooks['PermissionRequest'] } }, target, '2.0.0'), undefined, 'one event alone');
  assert.equal(upgradeDue(at(legacyCommand(target)), target, '2.0.0'), undefined, 'a /1 entry');
  // One event /2, the other /1: not as one install wrote them (both /1 alone is caught by the empty version).
  const two = withOurs({}, commandOf(target, sig)) as { hooks: Record<string, unknown> };
  const one1 = withOurs({}, legacyCommand(target)) as { hooks: Record<string, unknown> };
  assert.equal(upgradeDue({ hooks: { PermissionRequest: two.hooks['PermissionRequest'], SessionEnd: one1.hooks['SessionEnd'] } }, target, '2.0.0'), undefined, 'a /1 beside a /2');
  assert.equal(upgradeDue(at(commandOf(target, sig).replace(' --input-type=module', ' --x')), target, '2.0.0'), undefined, 'out of shape');
  // Two versions between the events: not as install wrote them.
  const mixed = withOurs({}, commandOf(target, sig)) as { hooks: Record<string, unknown> };
  const later = withOurs({}, commandOf(target, { ...sig, ver: '1.2.4' })) as { hooks: Record<string, unknown> };
  assert.equal(upgradeDue({ hooks: { PermissionRequest: mixed.hooks['PermissionRequest'], SessionEnd: later.hooks['SessionEnd'] } }, target, '2.0.0'), undefined, 'two versions');
  assert.equal(upgradeDue({}, target, '2.0.0'), undefined);
  assert.equal(upgradeDue(THEIRS, target, '2.0.0'), undefined);
});

test('no CLI run re-pins unasked: a new build leaves settings as they were, and sessions prints nothing (review run #45)', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const installed = readFileSync(w.settings, 'utf8');
  // A new build, or a forged stamp: the same thing to a version check.
  writeFileSync(join(w.pkg, 'dist', 'build-stamp.js'), "export const BUILD = 'b72fa08.0123456789ab';\n");
  const listed = w.run(['sessions']);
  assert.equal(listed.status, 0);
  assert.equal(listed.stderr, 'agent-pane: no sessions found; start claude, then run this again\n', 'a listing says nothing of hooks');
  assert.equal(readFileSync(w.settings, 'utf8'), installed, 'settings untouched');
  assert.equal(new HookWatch(w.settings).state(), 'refused', 'the alarm stands until a person acts');
});

/** The offer as the CLI builds it, for the fixture's install. */
const whereOf = (w: ReturnType<typeof world>, pkg = w.pkg, node = w.node) => ({ execPath: node, packageDir: pkg, cwd: w.home, settings: w.settings });

test('hookOffer, on a real global install: h installs; after a new build it names the old version and h re-pins, keeping the spool (D314)', () => {
  const w = world();
  const offer = hookOffer(whereOf(w));
  assert.equal(offer?.kind, 'ready');
  if (offer?.kind !== 'ready') return;
  assert.equal(offer.upgrade?.(), undefined, 'nothing installed: no upgrade');
  assert.deepEqual(offer.install(), { ok: true, written: true, script: join(w.pkg, 'dist', 'cli.js'), disabled: false });
  assert.equal(new HookWatch(w.settings).state(), 'ok');
  assert.equal(offer.upgrade?.(), undefined, 'this version pinned: no upgrade');
  const panes = panesRoot(w.home);
  assert.equal(appendSpool(panes, SID, '{"event":"PermissionRequest"}\n'), true);
  const before = ourCommand(w.settings).match(/ ver=(\S+)$/)?.[1];
  writeFileSync(join(w.pkg, 'dist', 'build-stamp.js'), "export const BUILD = 'b72fa08.0123456789ab';\n");
  assert.equal(new HookWatch(w.settings).state(), 'refused');
  assert.equal(offer.upgrade?.(), before, 'the entries carry the old version');
  assert.equal(offer.install().ok, true);
  assert.ok(ourCommand(w.settings).endsWith(` ver=${VERSION}+b72fa08.0123456789ab`), ourCommand(w.settings));
  assert.equal(new HookWatch(w.settings).state(), 'ok');
  assert.equal(readFileSync(spoolPath(panes, SID) as string, 'utf8'), '{"event":"PermissionRequest"}\n', 'the spool survived');
  // Code changed under the same stamp: no upgrade, and install refuses it (D150).
  appendFileSync(join(w.pkg, 'dist', 'spool.js'), '\n// changed without a release\n');
  assert.equal(offer.upgrade?.(), undefined);
  const refused = offer.install();
  assert.equal(refused.ok, false);
  assert.match(refused.ok ? '' : refused.text, /^not installed: the installed code was changed after hooks were installed/);
});

test('hookOffer: an npx-style copy is told to install globally; another install\'s entries are no upgrade; a group-writable build gets the alarm with its reason and no offer (D314, run #46)', () => {
  const w = world();
  // A copy that is not the running node's global install.
  const loose = join(w.root, 'npx', 'node_modules', '@uluops', 'agent-pane');
  mkdirSync(loose, { recursive: true });
  cpSync(w.pkg, loose, { recursive: true });
  assert.deepEqual(hookOffer(whereOf(w, loose)), { kind: 'global' });
  // Entries of another prefix: not this install's, so no upgrade, at any version.
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const second = globalInstall(join(w.root, 'other'));
  writeFileSync(join(second.pkg, 'dist', 'build-stamp.js'), "export const BUILD = 'c0ffee0.0123456789ab';\n");
  const elsewhere = hookOffer(whereOf(w, second.pkg, second.node));
  assert.equal(elsewhere?.kind, 'ready');
  assert.equal(elsewhere?.kind === 'ready' ? elsewhere.upgrade?.() : 'x', undefined, 'a move is hooks install, on purpose');
  // This install at a new build, group-writable: another account in the group could have written it, so no offer,
  // only the refusal by name (run #46, A1: an offer plus the chmod advice pinned that account's edit).
  writeFileSync(join(w.pkg, 'dist', 'build-stamp.js'), "export const BUILD = 'b72fa08.0123456789ab';\n");
  chmodSync(join(w.pkg, 'dist', 'spool.js'), 0o664);
  assert.deepEqual(hookOffer(whereOf(w)), { kind: 'refused', reason: 'package writable by its group or others' });
});

test('with the script removed, the hook still exits 0 and writes nothing', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const command = ourCommand(w.settings, 'SessionEnd');
  renameSync(w.cli, `${w.cli}.gone`);
  const r = spawnSync('/bin/sh', ['-c', command], {
    input: JSON.stringify({ hook_event_name: 'SessionEnd', session_id: SID, reason: 'exit' }),
    env: { HOME: w.home, PATH: '/usr/bin:/bin' },
  });
  assert.equal(r.status, 0);
  assert.deepEqual(spoolLines(w.home), []);
});

test('install refuses from inside the work tree that holds the install (D112, as ruled 2026-11-08)', () => {
  const w = world();
  mkdirSync(join(w.home, '.nvm', '.git'));
  const inside = join(w.home, '.nvm', 'versions', 'sub');
  mkdirSync(inside);
  const r = w.run(['hooks', 'install'], inside);
  assert.equal(r.status, 2);
  // The cwd half has its own text: the way out is another folder, not another node (D312 review, G1).
  assert.match(r.stderr, /sits inside the git work tree you are running this from; run it again from a folder outside that tree/);
  assert.equal(existsSync(w.settings), false);
});

test('provenance: D295 refuses foreign_owner and shared_writable, naming node or the package', () => {
  const g = globalInstall(tmp('owner'));
  const away = tmp('cwd');
  const uid = process.getuid!();
  const node = realpathSync(g.node);
  const sibling = readdirSync(join(g.pkg, 'dist')).find((name) => name.endsWith('.js') && name !== 'cli.js')!;
  // An injected stat that changes the named paths and reads the rest as they are. `node` is a hard link to
  // the running node, so it is never chmodded here: that would change the real binary.
  const faking = (fakes: Record<string, { uid?: number; mode?: number; gid?: number }>) => (path: string) => {
    const s = statSync(path);
    const fake = fakes[path];
    return fake === undefined ? { uid: s.uid, mode: s.mode, gid: s.gid } : { uid: fake.uid ?? s.uid, mode: fake.mode ?? s.mode, gid: fake.gid ?? s.gid };
  };
  const outcome = (stat?: Parameters<typeof provenance>[3], pkg = g.pkg) => {
    const p = provenance(g.node, pkg, away, stat);
    return p.ok ? 'ok' : `${p.refusal}${p.member === undefined ? '' : `/${p.member}`}`;
  };
  assert.equal(outcome(), 'ok', 'the layout as built passes');
  // A real chmod: group-writable only (0o664) kills a mask narrowed to 0o002.
  chmodSync(g.cli, 0o664);
  try {
    assert.equal(outcome(), 'shared_writable/package');
  } finally {
    chmodSync(g.cli, 0o644);
  }
  assert.equal(outcome(faking({ [g.cli]: { mode: 0o100646 } })), 'shared_writable/package', 'others-only write: kills a mask narrowed to 0o020');
  assert.equal(outcome(faking({ [g.cli]: { uid: uid + 1 } })), 'foreign_owner/package', 'another user owns dist/cli.js');
  assert.equal(outcome(faking({ [node]: { mode: 0o100775 } })), 'shared_writable/node', 'node is group-writable');
  assert.equal(outcome(faking({ [node]: { uid: uid + 1 } })), 'foreign_owner/node');
  // Ship run #74: the folder node is in, where another account could swap node itself. Homebrew's is `admin`'s to write.
  const bin = dirname(node);
  assert.equal(outcome(faking({ [bin]: { mode: 0o040777 } })), 'shared_writable/node');
  assert.equal(outcome(faking({ [bin]: { mode: 0o040775, gid: 20 } })), 'shared_writable/node');
  assert.equal(outcome(faking({ [bin]: { uid: uid + 1 } })), 'foreign_owner/node');
  assert.equal(outcome(faking({ [bin]: { mode: 0o040775, gid: 80 } })), process.platform === 'darwin' ? 'ok' : 'shared_writable/node');
  assert.equal(outcome(faking({ [bin]: { mode: 0o040777, gid: 80 } })), 'shared_writable/node', 'anyone, not only admin');
  assert.equal(outcome(faking({ [node]: { mode: 0o100775, gid: 80 } })), 'shared_writable/node', 'node itself has no allowance');
  // Ship run #75: and every folder above it. A sticky one lets nobody rename what isn't theirs, but its owner still can.
  const above = dirname(dirname(bin));
  for (const dir of [dirname(bin), above, '/']) assert.equal(outcome(faking({ [dir]: { mode: 0o040777 } })), 'shared_writable/node', dir);
  assert.equal(outcome(faking({ [above]: { uid: uid + 1 } })), 'foreign_owner/node');
  assert.equal(outcome(faking({ [above]: { mode: 0o041777 } })), 'ok', 'sticky, as /tmp');
  assert.equal(outcome(faking({ [above]: { mode: 0o041777, uid: uid + 1 } })), 'foreign_owner/node', "sticky, and another user's");
  assert.equal(outcome(faking({ [join(g.pkg, 'package.json')]: { uid: uid + 1 } })), 'foreign_owner/package', 'package.json is walked');
  assert.equal(outcome(faking({ [join(g.pkg, 'dist')]: { mode: 0o040777 } })), 'shared_writable/package', 'dist itself is walked');
  assert.equal(outcome(faking({ [g.pkg]: { uid: uid + 1 } })), 'foreign_owner/package', 'the package folder is walked');
  assert.equal(outcome(faking({ [join(g.pkg, 'dist', sibling)]: { uid: uid + 1 } })), 'foreign_owner/package', 'every dist/*.js, not only cli.js');
  // D338: the theme package the hook also runs, and every folder on its path inside the package.
  const theme = join(g.pkg, THEME_DIR);
  const themeJs = readdirSync(join(theme, 'dist')).find((name) => name.endsWith('.js'))!;
  for (const path of [join(g.pkg, 'node_modules'), join(g.pkg, 'node_modules', '@uluops'), theme, join(theme, 'dist')]) {
    assert.equal(outcome(faking({ [path]: { mode: 0o040777 } })), 'shared_writable/package', path);
  }
  assert.equal(outcome(faking({ [join(theme, 'package.json')]: { uid: uid + 1 } })), 'foreign_owner/package', "the theme's package.json");
  assert.equal(outcome(faking({ [join(theme, 'dist', themeJs)]: { uid: uid + 1 } })), 'foreign_owner/package', "the theme's dist/*.js");
  // A foreign owner anywhere outranks a writable bit earlier in the walk: chmod can't help with someone else's file.
  assert.equal(outcome(faking({ [node]: { mode: 0o100775 }, [g.cli]: { uid: uid + 1 } })), 'foreign_owner/package');
  // A file that is not `.js` in dist is not what the hook runs.
  writeFileSync(join(g.pkg, 'dist', 'cli.js.map'), '{}');
  assert.equal(outcome(faking({ [join(g.pkg, 'dist', 'cli.js.map')]: { uid: uid + 1, mode: 0o100666 } })), 'ok', 'a .map is not walked');
  // A path that can't be stat'd is left to signing.
  assert.equal(outcome((path) => (path === g.cli ? (() => { throw new Error('EACCES'); })() : statSync(path))), 'ok');
  // Controls that must stay ok: root's own file, and the user's at 0o644.
  assert.equal(outcome(faking({ [g.cli]: { uid: 0, mode: 0o100755 } })), 'ok', 'root owns it: a root-owned global install (Debian, the Linux leg)');
  assert.equal(outcome(faking({ [g.cli]: { uid, mode: 0o100644 } })), 'ok');
  // The owner test runs last. `node` is stat'd whatever the package, so a foreign node would show if it ran
  // first; with the package elsewhere the earlier refusal keeps its reason. Control: the same fake, right package.
  const foreignNode = faking({ [node]: { uid: uid + 1 } });
  assert.equal(outcome(foreignNode, tmp('elsewhere')), 'not_global');
  assert.equal(outcome(foreignNode), 'foreign_owner/node');
});

test('signing with ownerGuard refuses a file that fails D295 through the fd it hashed; the watch signs without it (run #44, M1)', () => {
  const g = globalInstall(tmp('guard'));
  const target = { node: realpathSync(g.node), script: g.cli, packageDir: g.pkg };
  assert.doesNotThrow(() => signatureOf(target, ownerGuard));
  chmodSync(g.cli, 0o664);
  try {
    assert.throws(
      () => signatureOf(target, ownerGuard),
      (error: unknown) => error instanceof OwnerRefused && error.refusal === 'shared_writable' && error.member === 'package',
    );
    assert.doesNotThrow(() => signatureOf(target), 'without the guard (the watch) it signs, and the pin reads drift as before');
  } finally {
    chmodSync(g.cli, 0o644);
  }
  // The node branch, on a stand-in file: the real node is never chmodded.
  const standIn = join(tmp('guard-node'), 'node');
  writeFileSync(standIn, '#!/bin/sh\n', { mode: 0o775 });
  chmodSync(standIn, 0o775);
  assert.throws(
    () => signatureOf({ ...target, node: standIn }, ownerGuard),
    (error: unknown) => error instanceof OwnerRefused && error.refusal === 'shared_writable' && error.member === 'node',
  );
});

test('run #65: hooks install signs with the owner guard, so a file changed after the first check is not pinned', () => {
  const w = world();
  const cli = join(w.pkg, 'dist', 'cli.js');
  const real = fs.existsSync;
  // `installHooks` asks for the settings folder between `provenance` and signing: the file changes there.
  fs.existsSync = ((path: Parameters<typeof real>[0]) => {
    if (path === dirname(w.settings)) chmodSync(cli, 0o664);
    return real(path);
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    const done = installHooks({ execPath: w.node, packageDir: w.pkg, cwd: w.home, settings: w.settings });
    assert.equal(done.ok, false);
    assert.equal(statSync(cli).mode & 0o777, 0o664, 'the change was made, after the first check passed');
    assert.ok(!real(w.settings) || !readFileSync(w.settings, 'utf8').includes('PermissionRequest'));
  } finally {
    fs.existsSync = real;
    syncBuiltinESMExports();
    chmodSync(cli, 0o644);
  }
  assert.equal(installHooks({ execPath: w.node, packageDir: w.pkg, cwd: w.home, settings: w.settings }).ok, true, 'control: unchanged, it installs');
});

test('run #69: hooks install says in words what it refuses in the package folder (control: it threw, and printed `internal error`)', () => {
  const w = world();
  const install = () => installHooks({ execPath: w.node, packageDir: w.pkg, cwd: w.home, settings: w.settings });
  const planted = join(w.pkg, 'dist', 'node_modules');
  mkdirSync(planted);
  const done = install();
  assert.deepEqual([done.ok, done.ok ? '' : done.text], [false, `not installed: ${PACKAGE_REFUSED}`]);
  assert.equal(existsSync(w.settings), false);
  rmSync(planted, { recursive: true });
  assert.equal(install().ok, true, 'control: without it, it installs');
});

test('hooks install refuses a group-writable node with a chmod route covering its folder too (D295, run #78 A4)', () => {
  const w = world();
  // The fixture's node is a hard link to the real binary: chmod it and the real node changes. Use a stand-in,
  // and never run it: this test ran a fresh copy of node until 2026-12-22, and macOS assesses a new binary on
  // its first launch, which took 840 s once under load (643ce33e). `installHooks` is what the command calls;
  // the package test below holds the command's own half, the status and the stderr prefix.
  rmSync(w.node);
  writeFileSync(w.node, '#!/bin/sh\n');
  const install = () => installHooks({ execPath: w.node, packageDir: w.pkg, cwd: w.home, settings: w.settings });
  chmodSync(w.node, 0o775);
  assert.deepEqual(install(), {
    ok: false,
    text: `not installed: node, or a folder it is in, can be written by its group or by others (usual under umask 002); if you installed it that way, run n="$(realpath "$(command -v node)")"; chmod go-w "$n" "$(dirname "$n")", or on the path refused if it is above those, then install the hooks again (refused: ${realpathSync(w.node)})`,
  });
  assert.equal(existsSync(w.settings), false);
  // Control: the same stand-in without the group's write bit installs, so the bit is what refused it.
  chmodSync(w.node, 0o755);
  assert.equal(install().ok, true);
  assert.equal(existsSync(w.settings), true);
});

test('hooks install refuses a group-writable package with the chmod route, writing nothing (D295)', () => {
  const w = world();
  chmodSync(w.cli, 0o664);
  const r = w.run(['hooks', 'install']);
  assert.equal(r.status, 2);
  assert.equal(
    r.stderr,
    'agent-pane: not installed: this package can be written by its group or by others (usual under umask 002); if you installed it that way, run chmod -R go-w "$(npm root -g)/@uluops/agent-pane", then install the hooks again\n',
  );
  assert.equal(existsSync(w.settings), false);
});

test('provenance: the package must be the running node own global install, by real path', () => {
  const root = tmp('prov');
  const g = globalInstall(root);
  const away = tmp('cwd');
  assert.ok(provenance(g.node, g.pkg, away).ok);
  const refusal = (node: string, pkg: string, cwd = away) => {
    const p = provenance(node, pkg, cwd);
    return p.ok ? 'ok' : p.refusal;
  };
  // A project-local copy: the right shape, the wrong prefix.
  const project = join(root, 'project');
  cpSync(g.pkg, join(project, 'node_modules', '@uluops', 'agent-pane'), { recursive: true });
  assert.equal(refusal(g.node, join(project, 'node_modules', '@uluops', 'agent-pane')), 'not_global');
  // A linked checkout: `npm link` puts a link where the package goes; its real path is the checkout.
  const linked = globalInstall(join(root, 'linked'));
  const checkout = join(root, 'checkout');
  renameSync(linked.pkg, checkout);
  symlinkSync(checkout, linked.pkg);
  assert.equal(refusal(linked.node, linked.pkg), 'not_global');
  // An npx cache.
  const npx = join(root, '.npm', '_npx', 'abc123', 'node_modules', '@uluops', 'agent-pane');
  cpSync(g.pkg, npx, { recursive: true });
  assert.equal(refusal(g.node, npx), 'not_global');
  // A node outside the global install: another prefix's node, this package. The package is a real
  // global folder without npm's link (D356), so the refusal names that, not "install it globally" (D148).
  const other = globalInstall(join(root, 'other'));
  assert.equal(refusal(other.node, g.pkg), 'prefix_mismatch');
  // A node not at <prefix>/bin/node.
  const loose = join(root, 'loose-node');
  copyFileSync(g.node, loose);
  assert.equal(refusal(loose, g.pkg), 'node_layout');
  // A linked cli.js inside the real package.
  const relinked = globalInstall(join(root, 'relinked'));
  renameSync(join(relinked.pkg, 'dist', 'cli.js'), join(root, 'cli.js'));
  symlinkSync(join(root, 'cli.js'), join(relinked.pkg, 'dist', 'cli.js'));
  assert.equal(refusal(relinked.node, relinked.pkg), 'not_global');
  // `$(` in a path.
  const shell = globalInstall(join(root, 'a$(touch x)b'));
  assert.equal(refusal(shell.node, shell.pkg), 'unsafe_path');
  // A real path with a space is fine: the entry quotes it.
  assert.ok(provenance(globalInstall(join(root, 'Application Support')).node, join(root, 'Application Support', 'prefix', 'lib', 'node_modules', '@uluops', 'agent-pane'), away).ok);
});

test('the fence is the work tree holding cwd: not every git root below it (2026-11-08)', () => {
  const root = tmp('fence');
  const home = join(root, 'home');
  const g = globalInstall(join(home, '.nvm')); // nvm is itself a git clone.
  nvmClone(join(home, '.nvm'));
  const refusal = (cwd: string | undefined) => {
    const p = provenance(g.node, g.pkg, cwd);
    return p.ok ? 'ok' : p.refusal;
  };
  assert.equal(refusal(undefined), 'cwd_gone', 'a deleted folder: the fence cannot be checked, so it holds (ship run #58)');
  assert.equal(refusal(home), 'ok', 'from ~, the nvm clone below is not the work tree');
  assert.equal(refusal(join(home, '.nvm')), 'cwd_work_tree');
  mkdirSync(join(home, '.nvm', 'deep', 'er'), { recursive: true });
  assert.equal(refusal(join(home, '.nvm', 'deep', 'er')), 'cwd_work_tree', 'the work tree is found above cwd');
  // A worktree's .git is a file.
  const wt = join(root, 'wt');
  const gw = globalInstall(wt);
  writeFileSync(join(wt, '.git'), 'gitdir: /elsewhere\n');
  assert.equal(provenance(gw.node, gw.pkg, join(wt, 'prefix')).ok, false);
  assert.equal(workTreeOf(join(wt, 'prefix')), wt);
  // The package alone inside the work tree is enough: node outside it, the package in.
  const split = join(root, 'split');
  const gs = globalInstall(split);
  mkdirSync(join(gs.prefix, 'lib', '.git'));
  assert.equal(provenance(gs.node, gs.pkg, join(gs.prefix, 'lib')).ok, false);
  // The same with nvm.sh at that root: D155's own-tree check exempts it, so only the cwd fence's
  // package half refuses here. Without this case that half had no test of its own.
  const splitNvm = join(root, 'split-nvm');
  const gn = globalInstall(splitNvm);
  mkdirSync(join(gn.prefix, 'lib', '.git'));
  writeFileSync(join(gn.prefix, 'lib', 'nvm.sh'), '');
  assert.equal(provenance(gn.node, gn.pkg, root).ok, true, 'from outside it, the exempt tree passes');
  assert.equal(provenance(gn.node, gn.pkg, join(gn.prefix, 'lib')).ok, false, 'from inside it, the cwd fence holds');
  // A repo elsewhere, not holding cwd, doesn't fence.
  const repo = join(root, 'repo');
  mkdirSync(join(repo, '.git'), { recursive: true });
  assert.equal(refusal(repo), 'ok');
});

test('the target is fenced too: a node or package inside any git work tree is refused from ~, unless it is nvm own clone (D155)', () => {
  const root = tmp('target');
  const away = join(root, 'home'); // `cwd` = ~: no work tree holds it.
  mkdirSync(away);
  const refusal = (g: { node: string; pkg: string }) => {
    const p = provenance(g.node, g.pkg, away);
    return p.ok ? 'ok' : p.refusal;
  };
  // A node inside a project: the shape `cd ~` used to clear.
  const project = globalInstall(join(root, 'project'));
  mkdirSync(join(root, 'project', '.git'));
  assert.equal(refusal(project), 'in_work_tree', 'a work tree without nvm.sh');
  // Either half alone is enough.
  const nodeOnly = globalInstall(join(root, 'nodeonly'));
  mkdirSync(join(nodeOnly.prefix, 'bin', '.git'));
  assert.equal(refusal(nodeOnly), 'in_work_tree', 'node alone inside a work tree');
  const pkgOnly = globalInstall(join(root, 'pkgonly'));
  mkdirSync(join(pkgOnly.pkg, '.git'));
  assert.equal(refusal(pkgOnly), 'in_work_tree', 'the package alone inside one');
  // nvm's own shape: a clone with nvm.sh at its root, run from ~.
  const nvm = globalInstall(join(root, 'nvm', 'versions'));
  nvmClone(join(root, 'nvm'));
  assert.equal(refusal(nvm), 'ok', 'a work tree whose root holds nvm.sh');
  // The exemption is the root's file, not a name: nvm.sh anywhere else in the tree exempts nothing.
  const stray = globalInstall(join(root, 'stray', 'deep'));
  mkdirSync(join(root, 'stray', '.git'));
  writeFileSync(join(root, 'stray', 'deep', 'nvm.sh'), '');
  assert.equal(refusal(stray), 'in_work_tree');
  // And the cwd fence stays, even for nvm's own clone.
  assert.equal(provenance(nvm.node, nvm.pkg, join(root, 'nvm')).ok, false);
  // Through the binary, from ~, in the same two shapes.
  const w = world();
  mkdirSync(join(w.home, '.nvm', '.git'));
  const refused = w.run(['hooks', 'install']);
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /the node or package to install sits inside a git work tree; use a node installed outside any project \(nvm, nodejs\.org, Homebrew\)/);
  assert.equal(existsSync(w.settings), false);
  writeFileSync(join(w.home, '.nvm', 'nvm.sh'), '# nvm\n');
  assert.equal(w.run(['hooks', 'install']).status, 0);
  // prefix_mismatch no longer sends anyone to set npm's prefix (perverse P6): another prefix's node, this package.
  const other = globalInstall(join(w.root, 'other'));
  const mismatch = spawnSync(other.node, [w.cli, 'hooks', 'install'], { cwd: w.home, env: w.env, encoding: 'utf8' });
  assert.equal(mismatch.status, 2);
  assert.match(mismatch.stderr, /the agent-pane command beside that folder is missing or runs another copy; install the package again with npm install -g/);
  assert.doesNotMatch(mismatch.stderr, /prefix <|config set prefix/);
  // not_global names no registry package: unpublished, `npm install -g @uluops/agent-pane` can't work (1ac7b692).
  const local = join(w.root, 'project', 'node_modules', '@uluops', 'agent-pane');
  mkdirSync(local, { recursive: true });
  cpSync(join(BUILT, 'dist'), join(local, 'dist'), { recursive: true });
  copyFileSync(join(BUILT, 'package.json'), join(local, 'package.json'));
  withTheme(local);
  const notGlobal = spawnSync(w.node, [join(local, 'dist', 'cli.js'), 'hooks', 'install'], { cwd: w.home, env: w.env, encoding: 'utf8' });
  assert.equal(notGlobal.status, 2);
  assert.match(notGlobal.stderr, /not the running node's own global install; install the package with that node's npm \(npm install -g\), then run that copy/);
  assert.doesNotMatch(notGlobal.stderr, /@uluops\/agent-pane/);
});

// --- what a view reads back (D112) ----------------------------------------------------------------

test('the watch: none, ok, then drift on a changed package byte, a changed mode, or an edited entry; dead when gone', () => {
  const w = world();
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'none');
  writeFileSync(w.settings, serialize(THEIRS));
  assert.equal(watch.state(), 'none', "others' hooks are not ours");
  assert.equal(w.run(['hooks', 'install']).status, 0);
  assert.equal(watch.state(), 'ok');
  // Write-after-validate: any file the hook can load, not only cli.js.
  const spoolJs = join(w.pkg, 'dist', 'spool.js');
  const before = readFileSync(spoolJs);
  appendFileSync(spoolJs, '\n// planted\n');
  assert.equal(watch.state(), 'refused', 'a changed package is not run (D150), so it reads refused, not drift');
  writeFileSync(spoolJs, before);
  assert.equal(watch.state(), 'ok', 'restored bytes read as installed');
  const cliMode = statSync(w.cli).mode & 0o7777;
  chmodSync(w.cli, cliMode ^ 0o002);
  assert.equal(watch.state(), 'drift', 'a mode change is drift');
  chmodSync(w.cli, cliMode);
  assert.equal(watch.state(), 'ok');
  // An entry of ours edited by hand: the command no longer what install wrote.
  const text = readFileSync(w.settings, 'utf8');
  writeFileSync(w.settings, text.replaceAll(' --input-type=module', ' --input-type=commonjs')); // Both entries, alike.
  assert.equal(new HookWatch(w.settings).state(), 'drift');
  writeFileSync(w.settings, text);
  // Ship run #75: our command whole, in a group that keeps it from running. It read ok.
  const edited = (change: (group: Record<string, unknown>, hook: Record<string, unknown>) => void) => {
    const settings = JSON.parse(text) as { hooks: Record<string, { hooks: Record<string, unknown>[] }[]> };
    for (const event of ['PermissionRequest', 'SessionEnd']) {
      const group = settings.hooks[event]!.find(isOurs)!;
      change(group, group.hooks[0]!);
    }
    writeFileSync(w.settings, JSON.stringify(settings));
    return new HookWatch(w.settings).state();
  };
  assert.equal(edited(() => undefined), 'ok', 'control: only laid out another way');
  assert.equal(edited((group) => { group['matcher'] = 'NoSuchTool'; }), 'drift');
  assert.equal(edited((_, hook) => { hook['if'] = 'Bash(never)'; }), 'drift');
  assert.equal(edited((_, hook) => { hook['type'] = 'prompt'; }), 'drift');
  assert.equal(edited((_, hook) => { delete hook['async']; }), 'drift');
  assert.equal(edited((group) => { (group['hooks'] as unknown[]).push({ type: 'command', command: 'true' }); }), 'drift');
  assert.equal(edited((group) => { (group['hooks'] as unknown[]).push('x'); }), 'drift', 'an item that is no hook');
  writeFileSync(w.settings, text);
  renameSync(w.cli, `${w.cli}.gone`);
  assert.equal(new HookWatch(w.settings).state(), 'dead');
  renameSync(`${w.cli}.gone`, w.cli);
  assert.equal(w.run(['hooks', 'uninstall']).status, 0);
  assert.equal(new HookWatch(w.settings).state(), 'none');
});

/** The `/1` format, as the first release wrote it (D154). Built by hand, not by `commandOf`, so it stays the old shape. */
/** The `/2` pin computed here, not by `install.ts`: the pane's `package.json`, then `dist/*.js`, framed as D150 frames them. */
function v2Pin(pkg: string): string {
  const hash = createHash('sha256');
  const add = (name: string) => {
    const bytes = readFileSync(join(pkg, name));
    hash.update(`${name}\0${bytes.length}\0`);
    hash.update(bytes);
  };
  add('package.json');
  for (const name of readdirSync(join(pkg, 'dist')).sort()) if (name.endsWith('.js')) add(`dist/${name}`);
  return hash.digest('hex');
}

/** A `/2` entry as a pre-F2 install wrote it: the `/2` check, its mark, and a signature carrying `pin`. */
function v2Command(t: { node: string; script: string; packageDir: string }, pin: string, ver?: string): string {
  const sig = { ...signatureOf(t, undefined, pinOfV2), pin, ...(ver === undefined ? {} : { ver }) };
  const now = commandOf(t, sig);
  assert.ok(now.includes(CHECK) && now.includes(' # agent-pane-hook/3 '));
  return now.replace(CHECK, () => CHECK_V2).replace(' # agent-pane-hook/3 ', ' # agent-pane-hook/2 ');
}

test('D338 (amended): a /2 entry whose own check still passes runs, and reads outdated, not ok and not drift', () => {
  const w = world();
  const t = { node: w.node, script: w.cli, packageDir: w.pkg };
  assert.equal(pinOfV2(w.pkg), v2Pin(w.pkg), 'pinOfV2 is the /2 check\'s digest');
  writeFileSync(w.settings, serialize(withOurs({}, v2Command(t, v2Pin(w.pkg)))));
  assert.equal(new HookWatch(w.settings).state(), 'outdated');
  assert.equal(fire(w, ourCommand(w.settings)).status, 0);
  assert.equal(spoolLines(w.home).length, 1, 'the /2 check passes, so the hook runs');
  // An older install that predates the theme package: still outdated, not dead.
  rmSync(join(w.pkg, 'node_modules'), { recursive: true });
  assert.equal(new HookWatch(w.settings).state(), 'outdated', 'no theme package is needed to run a /2 entry');
});

test('D338 (amended): a /2 entry whose own check no longer passes runs nothing, reads refused, and is offered the re-pin', () => {
  const w = world();
  const t = { node: w.node, script: w.cli, packageDir: w.pkg };
  const old = v2Pin(w.pkg);
  // The global install moved on since the /2 entry was written: its own digest no longer matches.
  appendFileSync(join(w.pkg, 'dist', 'spool.js'), '\n// a newer build\n');
  writeFileSync(w.settings, serialize(withOurs({}, v2Command(t, old, '0.0.0+b72fa08.0123456789ab'))));
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'refused', 'not outdated: the hook runs nothing');
  assert.equal(fire(w, ourCommand(w.settings)).status, 0);
  assert.equal(spoolLines(w.home).length, 0, 'and it really runs nothing');
  const settings = settingsOf(w.settings);
  assert.equal(upgradeDue(settings, t, versionOf(w.pkg)), '0.0.0+b72fa08.0123456789ab', 'the re-pin is offered');
  assert.equal(repinRefused(settings, signatureOf(t)), false, 'a /2 pin is never compared with a /3 one');
  // At this very version too, where a /3 entry with another pin is refused: the /2 digest is another function.
  const sameVer = withOurs({}, v2Command(t, old));
  assert.equal(repinRefused(sameVer, signatureOf(t)), false, 'not even at the same version');
  const again = w.run(['hooks', 'install']);
  assert.equal(again.status, 0, again.stderr);
  assert.ok(ourCommand(w.settings).includes(' # agent-pane-hook/3 '), 'install replaces it');
  assert.equal(new HookWatch(w.settings).state(), 'ok');
});

test('D338 (amended): /2 and /3 entries side by side, or a /2 edited out of shape, read as drift', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const t = { node: w.node, script: w.cli, packageDir: w.pkg };
  const three = settingsOf(w.settings);
  const two = withOurs({}, v2Command(t, v2Pin(w.pkg))) as { hooks: Record<string, unknown> };
  writeFileSync(w.settings, serialize({ hooks: { PermissionRequest: three.hooks['PermissionRequest'], SessionEnd: two.hooks['SessionEnd'] } }));
  assert.equal(new HookWatch(w.settings).state(), 'drift', 'one format per install');
  const edited = v2Command(t, v2Pin(w.pkg)).replace(/(-e '[^']*' "[^"]+" )[0-9a-f]{64}/, `$1${'0'.repeat(64)}`);
  writeFileSync(w.settings, serialize(withOurs({}, edited)));
  assert.equal(new HookWatch(w.settings).state(), 'drift', 'the pin argument is not the pin recorded');
});

function legacyCommand(t: { node: string; script: string; packageDir: string }): string {
  const digests = `pkg=${'a'.repeat(64)} node=${'b'.repeat(64)} uid=501 smode=755 nmode=755`;
  return `[ -f "${t.script}" ] && "${t.node}" "${t.script}" hook; exit 0 # agent-pane-hook/1 ${digests}`;
}

test('a /1 entry reads outdated, not drift; install replaces it, uninstall removes it (D154)', () => {
  const w = world();
  const t = { node: w.node, script: w.cli, packageDir: w.pkg };
  writeFileSync(w.settings, serialize(withOurs(THEIRS, legacyCommand(t))));
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'outdated');
  // Install replaces it in place: one group per event, ours, in the new format, theirs untouched.
  assert.equal(w.run(['hooks', 'install']).status, 0);
  for (const event of ['PermissionRequest', 'SessionEnd']) {
    const ours = settingsOf(w.settings).hooks[event].filter(isOurs);
    assert.equal(ours.length, 1, event);
    assert.ok(ours[0].hooks[0].command.includes(' # agent-pane-hook/3 '), event);
    assert.ok(!ours[0].hooks[0].command.includes('agent-pane-hook/1'), event);
  }
  assert.equal(watch.state(), 'ok');
  // Uninstall removes either mark.
  writeFileSync(w.settings, serialize(withOurs(THEIRS, legacyCommand(t))));
  assert.equal(w.run(['hooks', 'uninstall']).status, 0);
  assert.equal(serialize(settingsOf(w.settings)), serialize(THEIRS));
  assert.equal(new HookWatch(w.settings).state(), 'none');
});

test('one event installed alone reads as none: both hooks or the view says no hooks', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const s = settingsOf(w.settings);
  s.hooks.SessionEnd = s.hooks.SessionEnd.filter((g: unknown) => !isOurs(g));
  writeFileSync(w.settings, serialize(s));
  assert.equal(new HookWatch(w.settings).state(), 'none');
});

// --- the same, in process: the CLI tests spawn the built binary, which a mutant never reaches --------

const target = { node: '/n/bin/node', script: '/n/lib/node_modules/@uluops/agent-pane/dist/cli.js', packageDir: '/n/lib/node_modules/@uluops/agent-pane' };
const sig = { pin: 'a'.repeat(64), node: 'b'.repeat(64), uid: 501, smode: 0o755, nmode: 0o755, ver: '1.2.3' };

test('withOurs twice: one group per event, after theirs, theirs untouched; withoutOurs gives the original back', () => {
  const command = commandOf(target, sig);
  const once = withOurs(THEIRS, command);
  const twice = withOurs(once, command);
  assert.equal(serialize(twice), serialize(once));
  for (const event of ['PermissionRequest', 'SessionEnd'] as const) {
    const groups = (twice['hooks'] as Record<string, unknown[]>)[event] as unknown[];
    assert.deepEqual(groups.slice(0, -1), THEIRS.hooks[event]);
    assert.ok(isOurs(groups[groups.length - 1]));
    assert.equal(groups.filter(isOurs).length, 1);
  }
  assert.equal(serialize(withoutOurs(twice)), serialize(THEIRS));
  assert.deepEqual(withoutOurs({}), {});
  assert.deepEqual(withoutOurs(withOurs({}, command)), {}, 'what we emptied goes');
});

test('the entry discards its output and exits 0, so it cannot decide a permission, async or not', () => {
  // By construction, not by the hook's `async` flag: nothing the check prints reaches Claude Code, and its status is 0.
  const decides = (command: string): boolean => !command.includes(' >/dev/null 2>&1; exit 0');
  assert.equal(decides(commandOf(target, sig)), false);
  assert.equal(decides(commandOf(target, sig).replace(' >/dev/null 2>&1; exit 0', '')), true, 'an entry without the redirect is caught');
});

test('the command reads back, and its guard exits 0 with the script gone', () => {
  const command = commandOf(target, sig);
  assert.deepEqual(parseCommand(command), { node: target.node, script: target.script, signature: sig });
  assert.equal(parseCommand(command.replace(' --input-type=module', ' --input-type=commonjs')), undefined);
  assert.equal(parseCommand(command.replace(`' "${target.packageDir}" ${sig.pin} `, `' "${target.packageDir}" ${'c'.repeat(64)} `)), undefined, 'the pin argument is the pin recorded');
  assert.equal(parseCommand(command.replace(CHECK, `${CHECK};`)), undefined, 'an edited check is not ours as written');
  assert.equal(parseCommand('node /x/agent-metrics/dist/hook.js'), undefined);
  const r = spawnSync('/bin/sh', ['-c', command], { input: '{}' });
  assert.equal(r.status, 0);
});

test('readSettings and writeSettings go through a link, keep its mode, and write nothing for no change', () => {
  const root = tmp('settings');
  const real = join(root, 'real.json');
  writeFileSync(real, serialize(THEIRS), { mode: 0o640 });
  const link = join(root, 'settings.json');
  symlinkSync(real, link);
  const read = readSettings(link);
  assert.ok(read.ok);
  assert.equal(writeSettings(read, withoutOurs(read.value)), 'unchanged');
  assert.equal(writeSettings(read, withOurs(read.value, commandOf(target, sig))), 'written');
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(statSync(real).mode & 0o777, 0o640);
  assert.equal(readSettings(link).ok && (readSettings(link) as unknown as { value: { hooks: { SessionEnd: unknown[] } } }).value.hooks.SessionEnd.filter(isOurs).length, 1);
  const absent = readSettings(join(root, 'none.json'));
  assert.ok(absent.ok);
  assert.equal(writeSettings(absent, withoutOurs(absent.value)), 'unchanged');
  assert.equal(existsSync(join(root, 'none.json')), false);
  writeFileSync(join(root, 'bad.json'), '[1]');
  assert.deepEqual(readSettings(join(root, 'bad.json')), { ok: false, reason: 'not_object' });
  writeFileSync(join(root, 'worse.json'), '{');
  assert.deepEqual(readSettings(join(root, 'worse.json')), { ok: false, reason: 'unparseable' });
  writeFileSync(join(root, 'empty.json'), '\n');
  assert.deepEqual(readSettings(join(root, 'empty.json')), { ok: false, reason: 'empty' });
  writeFileSync(join(root, 'latin1.json'), Buffer.from('{"env":{"A":"caf\xe9"}}', 'latin1'));
  assert.deepEqual(readSettings(join(root, 'latin1.json')), { ok: false, reason: 'not_utf8' });
});

test('a node whose digest is not the one recorded is drift', () => {
  const root = tmp('nodesig');
  const g = globalInstall(root);
  const t = { node: g.node, script: g.cli, packageDir: g.pkg };
  const real = signatureOf(t);
  const settings = join(root, 'settings.json');
  writeFileSync(settings, serialize(withOurs({}, commandOf(t, real))));
  assert.equal(new HookWatch(settings).state(), 'ok');
  writeFileSync(settings, serialize(withOurs({}, commandOf(t, { ...real, node: 'c'.repeat(64) }))));
  assert.equal(new HookWatch(settings).state(), 'drift');
  writeFileSync(settings, serialize(withOurs({}, commandOf(t, { ...real, nmode: real.nmode ^ 0o002 }))));
  assert.equal(new HookWatch(settings).state(), 'drift', "node's mode too");
});

// --- the watch reads only what safe_open lets it (W1, D80) ----------------------------------------

/** `HookWatch.state()` in a child with a clock on it: a read that waits on a FIFO would hang this test, not fail it. */
function stateWithin(settings: string, ms = 3000): { state: string | null; timedOut: boolean } {
  const install = pathToFileURL(new URL('../src/install.js', import.meta.url).pathname).href;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { HookWatch } from ${JSON.stringify(install)}; process.stdout.write(new HookWatch(process.argv[1]).state());`, settings], {
    encoding: 'utf8',
    timeout: ms,
    env: { PATH: '/usr/bin:/bin' },
  });
  return { state: r.status === 0 ? r.stdout : null, timedOut: r.error !== undefined };
}

test('a FIFO at the settings path is unreadable, not drift, and answers at once (PC-7)', () => {
  const root = tmp('fifo');
  const settings = join(root, 'settings.json');
  execFileSync('mkfifo', [settings]);
  assert.deepEqual(stateWithin(settings), { state: 'unreadable', timedOut: false });
});

test('a FIFO at the recorded node path, or the recorded script, is drift, and answers at once', () => {
  const root = tmp('fifo');
  const g = globalInstall(root);
  const t = { node: g.node, script: g.cli, packageDir: g.pkg };
  const real = signatureOf(t);
  const settings = join(root, 'settings.json');
  writeFileSync(settings, serialize(withOurs({}, commandOf(t, real))));
  // The control hashes the whole node binary in a fresh process, which under a loaded machine (the mutant runner's
  // parallel suites) can pass 3 s; its budget is its own. The FIFO cases keep 3 s: answering at once is their point.
  assert.equal(stateWithin(settings, 30_000).state, 'ok', 'the control: the same settings, nothing swapped, reads ok');
  const saved = `${g.node}.real`;
  renameSync(g.node, saved);
  execFileSync('mkfifo', [g.node]);
  assert.deepEqual(stateWithin(settings), { state: 'drift', timedOut: false }, 'node');
  unlinkSync(g.node);
  renameSync(saved, g.node);
  renameSync(g.cli, `${g.cli}.real`);
  execFileSync('mkfifo', [g.cli]);
  assert.deepEqual(stateWithin(settings), { state: 'drift', timedOut: false }, 'script');
});

test('a recorded node that is a link is drift: only the leaf is checked, and it must be the file itself', () => {
  const root = tmp('nodelink');
  const g = globalInstall(root);
  const t = { node: g.node, script: g.cli, packageDir: g.pkg };
  const settings = join(root, 'settings.json');
  writeFileSync(settings, serialize(withOurs({}, commandOf(t, signatureOf(t)))));
  assert.equal(new HookWatch(settings).state(), 'ok');
  const real = `${g.node}.real`;
  renameSync(g.node, real);
  symlinkSync(real, g.node);
  assert.equal(new HookWatch(settings).state(), 'drift');
});

test('a settings.json behind a symlink is still followed by the watch (D91)', () => {
  const root = tmp('followed');
  const g = globalInstall(root);
  const t = { node: g.node, script: g.cli, packageDir: g.pkg };
  const dotfiles = join(root, 'dotfiles.json');
  writeFileSync(dotfiles, serialize(withOurs({}, commandOf(t, signatureOf(t)))));
  const settings = join(root, 'settings.json');
  symlinkSync(dotfiles, settings);
  assert.equal(new HookWatch(settings).state(), 'ok');
});

test('a settings file that vanishes after the read still reads: its mode came from the open file', () => {
  const root = tmp('vanish');
  const path = join(root, 'settings.json');
  writeFileSync(path, serialize(THEIRS), { mode: 0o640 });
  const read = readSettings(path, () => unlinkSync(path));
  assert.ok(read.ok);
  assert.equal(read.mode, 0o640);
  assert.equal(existsSync(path), false, 'the file did go in between');
});

test('packageKey refuses the root, the home folder and a dist of thousands: a walk of them is no poll', () => {
  assert.throws(() => packageKey('/'), Refused);
  const home = tmp('home');
  const was = process.env['HOME'];
  process.env['HOME'] = home;
  try {
    assert.throws(() => packageKey(home), Refused);
  } finally {
    if (was === undefined) delete process.env['HOME'];
    else process.env['HOME'] = was;
  }
  const pkg = join(tmp('big'), 'pkg');
  mkdirSync(join(pkg, 'dist'), { recursive: true });
  writeFileSync(join(pkg, 'package.json'), '{"version":"1.0.0"}');
  mkdirSync(join(pkg, THEME_DIR, 'dist'), { recursive: true });
  writeFileSync(join(pkg, THEME_DIR, 'package.json'), '{"version":"0.1.0"}');
  for (let n = 0; n < PACKAGE_ENTRY_CAP; n += 1) writeFileSync(join(pkg, 'dist', `f${n}.js`), '');
  assert.equal(typeof packageKey(pkg), 'string', 'at the cap it still walks');
  assert.equal(typeof pinOf(pkg), 'string');
  writeFileSync(join(pkg, 'dist', 'one-more.js'), '');
  assert.throws(() => packageKey(pkg), Refused);
  assert.throws(() => pinOf(pkg), Refused);
});

test('an entry whose script names the root as its package reads as drift, not dead', () => {
  const root = tmp('rootpkg');
  const g = globalInstall(root);
  const settings = join(root, 'settings.json');
  const t = { node: g.node, script: '/dist/cli.js', packageDir: '/' };
  writeFileSync(settings, serialize(withOurs({}, commandOf(t, signatureOf({ node: g.node, script: g.cli, packageDir: g.pkg })))));
  assert.equal(new HookWatch(settings).state(), 'drift');
});

// --- a write that finds the file changed refuses (S2) ----------------------------------------------

test('writeSettings refuses when the file changed after it was read: the concurrent edit survives', () => {
  const root = tmp('lostupdate');
  const path = join(root, 'settings.json');
  writeFileSync(path, serialize(THEIRS), { mode: 0o640 });
  const read = readSettings(path);
  assert.ok(read.ok);
  const theirEdit = serialize({ ...THEIRS, model: 'sonnet', added: 'while we signed' });
  writeFileSync(path, theirEdit); // The session writing its own settings, after our read.
  assert.equal(writeSettings(read, withOurs(read.value, commandOf(target, sig))), 'conflict');
  assert.equal(readFileSync(path, 'utf8'), theirEdit, 'nothing of ours landed');
  assert.deepEqual(readdirSync(root), ['settings.json'], 'no temp file left behind');
  // Read again, the same write goes through.
  const again = readSettings(path);
  assert.ok(again.ok);
  assert.equal(writeSettings(again, withOurs(again.value, commandOf(target, sig))), 'written');
});

test('writeSettings refuses when the file appeared after it was read absent, or went missing', () => {
  const root = tmp('lostupdate');
  const path = join(root, 'settings.json');
  const absent = readSettings(path);
  assert.ok(absent.ok);
  writeFileSync(path, '{"theirs":true}\n');
  assert.equal(writeSettings(absent, withOurs(absent.value, commandOf(target, sig))), 'conflict');
  assert.equal(readFileSync(path, 'utf8'), '{"theirs":true}\n');
  const present = readSettings(path);
  assert.ok(present.ok);
  unlinkSync(path);
  assert.equal(writeSettings(present, withOurs(present.value, commandOf(target, sig))), 'conflict');
  assert.equal(existsSync(path), false);
});

// --- uninstall takes our entry, not the group it shares (S4) --------------------------------------

test('a group holding our entry and a command of theirs keeps theirs: only ours leaves it', () => {
  const guard = { type: 'command', command: '/usr/local/bin/my-guard', timeout: 5 };
  const ours = { type: 'command', command: commandOf(target, sig), async: true };
  const shared = { matcher: 'Bash', hooks: [guard, ours] };
  const alone = { hooks: [ours] };
  const settings = { model: 'opus', hooks: { PermissionRequest: [shared, alone], SessionEnd: [{ hooks: [ours, guard] }] } };
  const out = withoutOurs(settings) as { hooks: Record<string, unknown[]> };
  assert.deepEqual(out.hooks['PermissionRequest'], [{ matcher: 'Bash', hooks: [guard] }], 'the shared group stays, ours gone; the group that held only ours goes');
  assert.deepEqual(out.hooks['SessionEnd'], [{ hooks: [guard] }]);
  assert.equal(JSON.stringify(settings).includes('agent-pane-hook'), true, 'the input was not touched');
  assert.equal(JSON.stringify(out).includes('agent-pane-hook'), false);
  // And install over it: ours is added once, theirs untouched.
  const again = withOurs(settings, commandOf(target, sig)) as { hooks: Record<string, { hooks: unknown[] }[]> };
  assert.deepEqual(again.hooks['PermissionRequest']?.[0], { matcher: 'Bash', hooks: [guard] });
  assert.equal(again.hooks['PermissionRequest']?.filter(isOurs).length, 1);
});

test('uninstall through the binary leaves the user command that shared a group with ours', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const s = settingsOf(w.settings);
  const guard = { type: 'command', command: '/usr/local/bin/my-guard' };
  s.hooks.PermissionRequest[s.hooks.PermissionRequest.length - 1].hooks.push(guard);
  writeFileSync(w.settings, serialize(s));
  const removed = w.run(['hooks', 'uninstall']);
  assert.equal(removed.status, 0, removed.stderr);
  const after = settingsOf(w.settings);
  assert.deepEqual(after.hooks.PermissionRequest, [{ hooks: [guard] }]);
  assert.equal(after.hooks.SessionEnd, undefined);
});

// --- a failure in the CLI is fixed text or one capped line, never a stack (CA AF-001) --------------

test('hooks install into a missing config folder exits 2 with fixed text: no stack, no path', () => {
  const w = world();
  const missing = join(w.root, 'no-such-folder', 'claude');
  for (const what of ['install', 'uninstall']) {
    const r = w.run(['hooks', what], w.home, { CLAUDE_CONFIG_DIR: missing });
    if (what === 'uninstall') {
      assert.equal(r.status, 0, 'nothing to remove is not a failure');
      continue;
    }
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, 'agent-pane: hooks not installed: Claude Code has no settings folder yet; run claude once, then try again\n');
    assert.ok(!r.stderr.includes(w.root), 'no path');
    assert.ok(!/ENOENT|\n\s+at /.test(r.stderr), 'no errno, no stack');
  }
  assert.equal(existsSync(missing), false);
});

/**
 * The built CLI in a folder of its own, with one module taken out: an import that fails is a rejection.
 * It runs with a temp HOME, so nothing reaches the real one. `instead` puts other code in the module's place.
 */
function brokenCli(without: string, home: string = tmp('broken-home'), instead?: string) {
  const root = tmp('broken');
  mkdirSync(join(root, 'dist'));
  cpSync(join(BUILT, 'dist'), join(root, 'dist'), { recursive: true });
  copyFileSync(join(BUILT, 'package.json'), join(root, 'package.json'));
  withTheme(root);
  unlinkSync(join(root, 'dist', without));
  if (instead !== undefined) writeFileSync(join(root, 'dist', without), instead);
  return (...args: string[]) => spawnSync(process.execPath, [join(root, 'dist', 'cli.js'), ...args], { encoding: 'utf8', input: '{}', env: { PATH: '/usr/bin:/bin', HOME: home } });
}

/** A module that throws as it loads: over the cap, with a control byte, and on two lines. */
const THROWS = "throw new Error('went wrong ' + 'x'.repeat(900) + '\\u001b[31m\\nsecond line');\n";

test('PC-7: a module missing from the package says to reinstall, and nothing of the path', () => {
  const again = 'this install is missing files; run npm install -g @uluops/agent-pane again\n';
  const r = brokenCli('sessions.js')('sessions');
  assert.deepEqual([r.status, r.stderr], [1, `agent-pane: ${again}`]);
  const hooks = brokenCli('install.js')('hooks', 'install');
  assert.deepEqual([hooks.status, hooks.stderr], [2, `agent-pane: hooks not changed: ${again}`]);
});

test('a hooks error that is not file I/O shows its cause: one cleaned, capped line, exit 2 (tracker run #21)', () => {
  const r = brokenCli('install.js', undefined, THROWS)('hooks', 'install');
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /^agent-pane: hooks not changed: internal error: Error: went wrong x+[^\n]*\n$/, r.stderr);
  assert.ok(!r.stderr.includes('could not be read or written'), 'not the I/O text');
  assert.ok(!/\n\s+at /.test(r.stderr), 'no stack');
  assert.ok(r.stderr.length <= 'agent-pane: hooks not changed: internal error: '.length + 400 + 1, `capped: ${r.stderr.length}`);
});

test('an internal failure ends as one capped, cleaned line and exit 1; a hook stays silent and exits 0', () => {
  const sessions = brokenCli('sessions.js', undefined, THROWS)('sessions');
  assert.equal(sessions.status, 1, sessions.stderr);
  assert.match(sessions.stderr, /^agent-pane: internal error: Error: went wrong x+[^\n]*\n$/, 'one line');
  assert.ok(!/\n\s+at /.test(sessions.stderr), 'no stack');
  assert.ok(sessions.stderr.length <= 'agent-pane: internal error: '.length + 400 + 1, `capped: ${sessions.stderr.length}`);
  // With the spool module gone there is nowhere to leave a marker either: silent, and 1 (D216).
  const hook = brokenCli('spool.js')('hook');
  assert.deepEqual([hook.status, hook.stdout, hook.stderr], [1, '', ''], 'silent, and the status says nothing was left');
});

test('provenance: a prefix whose bin/node links to the running node is that node\'s own (Homebrew, D181)', () => {
  const root = tmp('brew');
  const g = globalInstall(join(root, 'source'));
  // Homebrew: node lives in a versioned keg; the prefix's bin/node is a link into it, and npm installs under the prefix.
  const keg = join(root, 'Cellar', 'node', '26.13.1', 'bin', 'node');
  mkdirSync(dirname(keg), { recursive: true });
  try {
    linkSync(realpathSync(g.node), keg);
  } catch {
    copyFileSync(realpathSync(g.node), keg);
    chmodSync(keg, 0o755);
  }
  const prefix = join(root, 'brew');
  mkdirSync(join(prefix, 'bin'), { recursive: true });
  // Relative, as Homebrew writes it: `/opt/homebrew/bin/node -> ../Cellar/node/26.13.1/bin/node`.
  symlinkSync(relative(join(prefix, 'bin'), keg), join(prefix, 'bin', 'node'));
  const pkg = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane');
  cpSync(g.pkg, pkg, { recursive: true });
  const away = tmp('cwd');
  const refusal = (node: string, at: string = pkg) => {
    const p = provenance(node, at, away);
    return p.ok ? 'ok' : p.refusal;
  };
  for (const node of [keg, join(prefix, 'bin', 'node')]) {
    const p = provenance(node, pkg, away);
    assert.ok(p.ok, node);
    // The hook names node's real path: the watch refuses links (D80), so the link is only the proof.
    assert.deepEqual(p.target, { node: realpathSync(keg), script: join(realpathSync(pkg), 'dist', 'cli.js'), packageDir: realpathSync(pkg) });
  }
  // A prefix whose bin/node links to another node is still another prefix's install.
  const otherKeg = join(root, 'Cellar', 'node', '25.0.0', 'bin', 'node');
  mkdirSync(dirname(otherKeg), { recursive: true });
  copyFileSync(realpathSync(g.node), otherKeg);
  chmodSync(otherKeg, 0o755);
  assert.equal(refusal(otherKeg), 'prefix_mismatch');
  // A prefix with no bin/node and no npm link stays refused (D148, D356).
  rmSync(join(prefix, 'bin', 'node'));
  assert.equal(refusal(keg), 'prefix_mismatch');
  // A bin/node that is a file of its own, not a link to this node, proves nothing.
  copyFileSync(realpathSync(g.node), join(prefix, 'bin', 'node'));
  assert.equal(refusal(keg), 'prefix_mismatch');
  // The work-tree fence still holds for the prefix (D155).
  rmSync(join(prefix, 'bin', 'node'));
  symlinkSync(keg, join(prefix, 'bin', 'node'));
  assert.equal(refusal(keg), 'ok');
  mkdirSync(join(prefix, '.git'));
  assert.equal(refusal(keg), 'in_work_tree');
});

test('a global install under another prefix is accepted on npm\'s own link: a distro node, Volta, a moved prefix (D356)', () => {
  const root = tmp('npm-prefix');
  const away = tmp('cwd');
  const node = globalInstall(join(root, 'usr')).node; // node's own prefix, holding another copy
  const refusal = (pkg: string, cwd = away) => {
    const p = provenance(node, pkg, cwd);
    return p.ok ? 'ok' : p.refusal;
  };
  const other = (name: string, to = '../lib/node_modules/@uluops/agent-pane/dist/cli.js') => {
    const g = globalInstall(join(root, name));
    rmSync(g.node); // as /usr/local and Volta's package folders: no node beside it
    const bin = join(g.prefix, 'bin', 'agent-pane');
    symlinkSync(to, bin);
    return { ...g, bin };
  };
  const local = other('local');
  const p = provenance(node, local.pkg, away);
  assert.ok(p.ok);
  assert.deepEqual(p.target, { node: realpathSync(node), script: realpathSync(local.cli), packageDir: realpathSync(local.pkg) });
  // No link, a file in its place, a dangling link, and a link to another copy each prove nothing.
  rmSync(local.bin);
  assert.equal(refusal(local.pkg), 'prefix_mismatch', 'no link');
  linkSync(local.cli, local.bin);
  assert.equal(refusal(local.pkg), 'prefix_mismatch', 'a file, not a link');
  assert.equal(refusal(other('dangling', '../nowhere').pkg), 'prefix_mismatch', 'a dangling link');
  assert.equal(refusal(other('elsewhere', local.cli).pkg), 'prefix_mismatch', 'a link to another copy');
  // The other fences hold for it: a project's own `--prefix`, the cwd fence, and D295's modes.
  const project = other('project');
  assert.equal(refusal(project.pkg), 'ok');
  mkdirSync(join(root, 'project', '.git'));
  assert.equal(refusal(project.pkg), 'in_work_tree');
  assert.equal(refusal(project.pkg, join(root, 'project')), 'cwd_work_tree');
  const shared = other('shared');
  chmodSync(shared.cli, 0o664);
  assert.equal(refusal(shared.pkg), 'shared_writable');
  // A linked checkout stays refused, npm's link or not: its real path is the checkout.
  const linked = other('linked');
  const checkout = join(root, 'checkout');
  renameSync(linked.pkg, checkout);
  symlinkSync(checkout, linked.pkg);
  assert.equal(refusal(linked.pkg), 'not_global');
});

test('Homebrew on Apple Silicon: the prefix is its own clone, exempt only as D181\'s prefix (D312)', () => {
  // The real layout: /opt/homebrew is the Homebrew/brew clone, the keg is under it, bin/node links into
  // it, and npm installs under it. D181's test above keeps the Cellar outside a .git-less prefix, which
  // is why it passed while every real Apple Silicon install was refused (PC-1, tracker a07a48f1).
  const root = tmp('brew-as');
  const g = globalInstall(join(root, 'source'));
  const layout = (name: string) => {
    const prefix = join(root, name);
    const keg = join(prefix, 'Cellar', 'node', '26.13.1', 'bin', 'node');
    mkdirSync(dirname(keg), { recursive: true });
    copyFileSync(realpathSync(g.node), keg);
    chmodSync(keg, 0o755);
    mkdirSync(join(prefix, 'bin'), { recursive: true });
    symlinkSync(relative(join(prefix, 'bin'), keg), join(prefix, 'bin', 'node'));
    const pkg = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane');
    cpSync(g.pkg, pkg, { recursive: true });
    mkdirSync(join(prefix, '.git'));
    return { prefix, keg, pkg, link: join(prefix, 'bin', 'node') };
  };
  const brewSh = (at: string) => {
    mkdirSync(join(at, 'Library', 'Homebrew'), { recursive: true });
    writeFileSync(join(at, 'Library', 'Homebrew', 'brew.sh'), '# brew\n');
  };
  const away = tmp('cwd');
  const refusal = (node: string, pkg: string, cwd: string = away) => {
    const p = provenance(node, pkg, cwd);
    return p.ok ? 'ok' : p.refusal;
  };
  // Without Homebrew's marker the prefix is just a work tree: refused, as D155 says.
  const bare = layout('bare');
  assert.equal(refusal(bare.link, bare.pkg), 'in_work_tree', 'a prefix clone without brew.sh');
  // With it, from ~, by the link or by the keg: ok, and the hook names the keg (D80, D181).
  const brew = layout('homebrew');
  brewSh(brew.prefix);
  for (const node of [brew.link, brew.keg]) {
    const p = provenance(node, brew.pkg, away);
    assert.ok(p.ok, node);
    assert.equal(p.target.node, realpathSync(brew.keg));
  }
  // A versioned formula (`node@22`) is keg-only: no `bin/node` in the prefix, and the package linked by npm (run #68).
  const npmLink = (at: string, pkg: string) => symlinkSync(relative(join(at, 'bin'), join(pkg, 'dist', 'cli.js')), join(at, 'bin', 'agent-pane'));
  const versioned = layout('versioned');
  brewSh(versioned.prefix);
  rmSync(versioned.link);
  npmLink(versioned.prefix, versioned.pkg);
  assert.equal(refusal(versioned.keg, versioned.pkg), 'ok', 'node in the prefix\'s own Cellar');
  // Its Cellar, not any: a node elsewhere vouches for nothing.
  assert.equal(refusal(brew.keg, versioned.pkg), 'in_work_tree', 'a node from another Cellar');
  // The marker counts only at the root: one deeper in the tree exempts nothing.
  const deep = layout('deep');
  brewSh(join(deep.prefix, 'lib'));
  assert.equal(refusal(deep.link, deep.pkg), 'in_work_tree', 'brew.sh below the root');
  // The marker counts only on D181's prefix: a clone ABOVE the prefix, holding brew.sh, is a project.
  const outer = join(root, 'outer');
  const nested = layout(join('outer', 'nested'));
  rmSync(join(nested.prefix, '.git'), { recursive: true });
  mkdirSync(join(outer, '.git'));
  brewSh(outer);
  assert.equal(refusal(nested.link, nested.pkg), 'in_work_tree', 'brew.sh on a tree that is not the prefix');
  // The marker counts only in D181's layout: node as <prefix>/bin/node itself, no keg link, is refused.
  const plain = globalInstall(join(root, 'plain'));
  mkdirSync(join(plain.prefix, '.git'));
  brewSh(plain.prefix);
  assert.equal(refusal(plain.node, plain.pkg), 'in_work_tree', 'brew.sh on a non-linked prefix');
  // The cwd fence keeps no exemption: working inside Homebrew's own clone still refuses.
  assert.equal(refusal(brew.link, brew.pkg, join(brew.prefix, 'Library', 'Homebrew')), 'cwd_work_tree', 'cwd inside the clone');
  // A Homebrew clone vendored inside a project is the project's: an enclosing work tree voids the exemption (A2).
  const vendored = layout(join('proj', 'vendor', 'homebrew'));
  brewSh(vendored.prefix);
  mkdirSync(join(root, 'proj', '.git'));
  assert.equal(refusal(vendored.link, vendored.pkg), 'in_work_tree', 'a Homebrew clone inside a project');
  // The marker must be a file: a folder named brew.sh exempts nothing (A5).
  const dirMark = layout('dirmark');
  mkdirSync(join(dirMark.prefix, 'Library', 'Homebrew', 'brew.sh'), { recursive: true });
  assert.equal(refusal(dirMark.link, dirMark.pkg), 'in_work_tree', 'brew.sh as a folder');
  // A tap is a clone of its own inside it: cwd there is fenced by the tap, which holds neither target.
  const tap = join(brew.prefix, 'Library', 'Taps', 'someone', 'homebrew-tap');
  mkdirSync(join(tap, '.git'), { recursive: true });
  assert.equal(refusal(brew.link, brew.pkg, tap), 'ok', 'cwd in a tap');
});

test('after `brew upgrade` deletes the keg a Homebrew install named, its hooks read dead until install runs again (D181)', () => {
  const root = tmp('upgrade');
  const g = globalInstall(join(root, 'source'));
  const keg = (version: string) => {
    const node = join(root, 'Cellar', 'node', version, 'bin', 'node');
    mkdirSync(dirname(node), { recursive: true });
    copyFileSync(realpathSync(g.node), node);
    chmodSync(node, 0o755);
    return node;
  };
  const prefix = join(root, 'brew');
  const link = join(prefix, 'bin', 'node');
  mkdirSync(dirname(link), { recursive: true });
  const old = keg('26.13.1');
  symlinkSync(relative(dirname(link), old), link);
  const pkg = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane');
  cpSync(g.pkg, pkg, { recursive: true });
  const installed = provenance(link, pkg, tmp('cwd'));
  assert.ok(installed.ok);
  const settings = join(root, 'settings.json');
  writeFileSync(settings, serialize(withOurs({}, commandOf(installed.target, signatureOf(installed.target)))));
  assert.equal(new HookWatch(settings).state(), 'ok');
  // `brew upgrade node`: a new keg, the link moved to it, the old keg gone.
  const next = keg('26.14.0');
  rmSync(link);
  symlinkSync(relative(dirname(link), next), link);
  rmSync(join(root, 'Cellar', 'node', '26.13.1'), { recursive: true });
  assert.equal(new HookWatch(settings).state(), 'dead', 'the pane shows `no hooks`, which is true');
  // Installing again names the new keg.
  const again = provenance(link, pkg, tmp('cwd'));
  assert.ok(again.ok);
  assert.equal(again.target.node, realpathSync(next));
});

// A lost record is not silent (ship tracker run #21, Alex 2026-11-19): the hook still exits 0, but leaves
// a marker the follower reads. Q1 B: the marker is the session's when the payload named one, else the
// machine's. Q2 B: only a lost record marks; a skipped one (an event this hook doesn't keep) does not.
const lines = async function* (text: string) {
  yield text;
};

const NONE = { session: undefined, machine: undefined };
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';

test('takePayload: recorded, and skipped only for an event name it does not keep (Q2 B)', () => {
  const home = tmp('take');
  assert.deepEqual(takePayload(JSON.stringify(permission()), 1, home), { outcome: 'recorded', session: SID });
  assert.deepEqual(takePayload(JSON.stringify(permission({ hook_event_name: 'PreToolUse' })), 1, home), { outcome: 'skipped' });
});

test('takePayload: a cut payload, a non-object, or no valid session is lost', () => {
  const home = tmp('take');
  for (const text of ['{"cut', '42', 'null', '[]', JSON.stringify(permission({ session_id: '../x' })), JSON.stringify(permission({ session_id: 7 }))]) {
    assert.deepEqual(takePayload(text, 1, home), { outcome: 'lost' }, text);
  }
});

test('takePayload: no event name, or one that is not a string, is lost, with its session (Q3)', () => {
  const home = tmp('take');
  // The entry runs on the two events only: a payload naming none is the harness's shape moving.
  assert.deepEqual(takePayload(JSON.stringify({ session_id: SID }), 1, home), { outcome: 'lost', session: SID });
  assert.deepEqual(takePayload(JSON.stringify(permission({ hook_event_name: 7 })), 1, home), { outcome: 'lost', session: SID });
  assert.deepEqual(takePayload(JSON.stringify({ session_id: '../x' }), 1, home), { outcome: 'lost' }, 'no valid session to mark');
});

test('takePayload: a failed append is lost, with its session', () => {
  const home = tmp('take');
  mkdirSync(spoolPath(panesRoot(home), SID) as string, { recursive: true }); // A folder where the spool should be.
  assert.deepEqual(takePayload(JSON.stringify(permission()), 1, home), { outcome: 'lost', session: SID });
});

test('a recorded or skipped payload leaves no marker', async () => {
  const home = tmp('hookfail');
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 1, () => home), 0);
  assert.equal(await hook(lines(JSON.stringify(permission({ hook_event_name: 'PreToolUse' }))), () => 1, () => home), 0);
  assert.deepEqual(hookFailures(panesRoot(home), SID), NONE);
});

test('a lost record that named its session marks that session, not the machine', async () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  mkdirSync(spoolPath(panes, SID) as string, { recursive: true }); // The append fails.
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 1, () => home), 0);
  assert.ok(existsSync(markerPath(panes, SID)), 'the session marker');
  assert.equal(existsSync(markerPath(panes)), false, 'not the machine one');
});

test('a cut payload names no session, so it marks the machine', async () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  assert.equal(await hook(lines('{"cut'), () => 1, () => home), 0);
  assert.ok(existsSync(markerPath(panes)));
});

test('a session marker that cannot be left falls back to the session\'s stand-in, not the machine one', async () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const elsewhere = join(home, 'elsewhere');
  writeFileSync(elsewhere, 'untouched');
  mkdirSync(spoolPath(panes, SID) as string, { recursive: true }); // The append fails.
  symlinkSync(elsewhere, markerPath(panes, SID)); // And so does the session marker.
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 1, () => home), 0);
  assert.ok(existsSync(standInPath(panes, SID) as string), 'the stand-in took it');
  assert.equal(existsSync(markerPath(panes)), false, 'not the machine marker');
  assert.equal(readFileSync(elsewhere, 'utf8'), 'untouched');
});

test('a stand-in that cannot be left either falls back to the machine marker', async () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const elsewhere = join(home, 'elsewhere');
  writeFileSync(elsewhere, 'untouched');
  mkdirSync(spoolPath(panes, SID) as string, { recursive: true });
  symlinkSync(elsewhere, markerPath(panes, SID));
  symlinkSync(elsewhere, standInPath(panes, SID) as string);
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 1, () => home), 0);
  assert.ok(existsSync(markerPath(panes)), 'the machine marker took it');
  assert.equal(readFileSync(elsewhere, 'utf8'), 'untouched');
});

test('with no marker left anywhere, or no home, the hook exits 1', async () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const elsewhere = join(home, 'elsewhere');
  writeFileSync(elsewhere, 'untouched');
  mkdirSync(spoolPath(panes, SID) as string, { recursive: true });
  symlinkSync(elsewhere, markerPath(panes, SID));
  symlinkSync(elsewhere, standInPath(panes, SID) as string);
  symlinkSync(elsewhere, markerPath(panes));
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 1, () => home), 1);
  assert.equal(readFileSync(elsewhere, 'utf8'), 'untouched');
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 2, () => { throw new Error('no home'); }), 1);
});

test('the marker is never written through a link, and a link reads as no marker', () => {
  const home = tempDir('agent-pane-hookfail-');
  const panes = panesRoot(home);
  mkdirSync(panes, { recursive: true });
  const target = join(home, 'elsewhere');
  writeFileSync(target, 'untouched');
  symlinkSync(target, join(panes, HOOK_FAILED_FILE));
  assert.equal(markHookFailed(panes), false);
  assert.equal(readFileSync(target, 'utf8'), 'untouched');
  assert.equal(hookFailures(panes).machine, undefined);
});

test('a hard link at the marker name is neither emptied nor written, and reads as no marker', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  mkdirSync(panes, { recursive: true });
  const target = join(home, 'precious');
  writeFileSync(target, 'keep me');
  linkSync(target, markerPath(panes));
  // Truncating at the open, before the check, emptied this file (ship run #23, code-auditor).
  assert.equal(markHookFailed(panes), false);
  assert.equal(readFileSync(target, 'utf8'), 'keep me');
  assert.equal(hookFailures(panes).machine, undefined, 'a second name is not our marker');
});

test('the stand-in is its session\'s own at any age, and no other session\'s', async () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const elsewhere = join(home, 'elsewhere');
  writeFileSync(elsewhere, 'untouched');
  mkdirSync(spoolPath(panes, SID) as string, { recursive: true }); // The append fails,
  symlinkSync(elsewhere, markerPath(panes, SID)); // and so does the session's own marker.
  assert.equal(await hook(lines(JSON.stringify(permission())), () => 1, () => home), 0);
  utimesSync(standInPath(panes, SID) as string, 1000, 1000);
  assert.deepEqual(hookFailures(panes, SID), { session: 1_000_000, machine: undefined }, 'its own, through the stand-in');
  assert.deepEqual(hookFailures(panes, OTHER), NONE, "another session's view: nothing");
});

test('no later failure, named or not, erases a session\'s stand-in (ship run #26)', () => {
  const panes = panesRoot(tmp('hookfail'));
  assert.equal(markHookFailed(panes, { standIn: SID }), true);
  utimesSync(standInPath(panes, SID) as string, 1000, 1000);
  // The first form named the session inside the machine marker, so either of these erased it.
  assert.equal(markHookFailed(panes), true, 'a later loss that named no session');
  assert.equal(markHookFailed(panes, { standIn: OTHER }), true, "another session's stand-in");
  assert.equal(hookFailures(panes, SID).session, 1_000_000);
  assert.equal(typeof hookFailures(panes, OTHER).session, 'number');
});

test('a session\'s own marker and its stand-in: the later one is the session\'s time, in either order', () => {
  for (const [own, stand] of [[1000, 2000], [2000, 1000]] as const) {
    const panes = panesRoot(tmp('hookfail'));
    assert.equal(markHookFailed(panes, { session: SID }), true);
    assert.equal(markHookFailed(panes, { standIn: SID }), true);
    utimesSync(markerPath(panes, SID), own, own);
    utimesSync(standInPath(panes, SID) as string, stand, stand);
    assert.equal(hookFailures(panes, SID).session, Math.max(own, stand) * 1000, `own ${own}, stand-in ${stand}`);
  }
});

test('a stand-in for an id the pattern refuses is the machine marker, and writes nothing named for it', () => {
  const panes = panesRoot(tmp('hookfail'));
  assert.equal(standInPath(panes, '../x'), undefined);
  assert.equal(markHookFailed(panes, { standIn: '../x' }), true);
  assert.deepEqual(readdirSync(panes), [HOOK_FAILED_FILE], 'only the machine marker');
  assert.equal(hookFailures(panes, SID).session, undefined);
});

test('a stand-in that is a link, or has a second name, is neither written nor read', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  mkdirSync(panes, { recursive: true });
  const target = join(home, 'precious');
  writeFileSync(target, 'keep me');
  linkSync(target, standInPath(panes, SID) as string);
  assert.equal(markHookFailed(panes, { standIn: SID }), false);
  assert.equal(readFileSync(target, 'utf8'), 'keep me');
  assert.equal(hookFailures(panes, SID).session, undefined, 'a second name is not our marker');
  symlinkSync(target, standInPath(panes, OTHER) as string);
  assert.equal(markHookFailed(panes, { standIn: OTHER }), false);
  assert.equal(readFileSync(target, 'utf8'), 'keep me');
  assert.equal(hookFailures(panes, OTHER).session, undefined, 'a link is not our marker');
});

test('a marker write that comes up short is not a marker left', () => {
  const panes = panesRoot(tmp('hookfail'));
  // A short write that reported success would let the hook exit 0 with no whole marker (ship run #24).
  assert.equal(markHookFailed(panes, undefined, (fd, bytes) => writeSync(fd, bytes, 0, bytes.length - 1)), false);
  assert.equal(markHookFailed(panes, undefined, (fd, bytes) => writeSync(fd, bytes)), true);
});

test('a session reads its own marker and never another session\'s (Q1 B)', () => {
  const panes = panesRoot(tmp('hookfail'));
  assert.equal(markHookFailed(panes, { session: OTHER }), true);
  assert.deepEqual(hookFailures(panes, SID), NONE);
  assert.equal(typeof hookFailures(panes, OTHER).session, 'number');
});

test('the two scopes are read apart, each at its own time', () => {
  const panes = panesRoot(tmp('hookfail'));
  assert.equal(markHookFailed(panes, { session: SID }), true);
  assert.equal(markHookFailed(panes), true);
  utimesSync(markerPath(panes, SID), 1000, 1000);
  utimesSync(markerPath(panes), 2000, 2000);
  assert.deepEqual(hookFailures(panes, SID), { session: 1_000_000, machine: 2_000_000 });
});

test('a session folder that is a link is not read through', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const THIRD = 'cccccccc-0000-4000-8000-000000000003';
  const real = join(home, 'real-session');
  mkdirSync(real);
  writeFileSync(join(real, HOOK_FAILED_FILE), '1\n');
  mkdirSync(dataRoot(panes), { recursive: true });
  symlinkSync(real, join(dataRoot(panes), THIRD));
  assert.equal(hookFailures(panes, THIRD).session, undefined);
});

test('the follower watch reads the marker under the panes root of the home it was given', () => {
  const home = tmp('hookfail');
  const watch = watchHooks({ CLAUDE_CONFIG_DIR: join(home, 'cc') }, home);
  assert.deepEqual(watch.failures(SID), NONE);
  assert.equal(markHookFailed(panesRoot(home), { session: SID }), true);
  assert.equal(typeof watch.failures(SID).session, 'number', 'the session marker');
  assert.equal(watch.state(), 'none', 'and settings.json where CLAUDE_CONFIG_DIR puts it');
});

test('retention takes a session folder holding a marker, and a fresh marker keeps it', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const now = Date.now();
  const old = (now - RETENTION_MS - 60_000) / 1000;
  takePayload(JSON.stringify(permission()), 1, home);
  assert.equal(markHookFailed(panes, { session: SID }), true);
  const dir = join(dataRoot(panes), SID);
  utimesSync(spoolPath(panes, SID) as string, old, old);
  utimesSync(dir, old, old);
  assert.equal(sweepSpools(panes, now), 0, 'the marker is fresh: the folder was touched');
  utimesSync(markerPath(panes, SID), old, old);
  assert.equal(sweepSpools(panes, now), 1, 'all old: the folder goes, marker and all');
  assert.equal(existsSync(dir), false);
});

test('retention takes an old stand-in, keeps a fresh one and the bound session\'s, and touches nothing else', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const now = Date.now();
  const old = (now - RETENTION_MS - 60_000) / 1000;
  const THIRD = 'cccccccc-0000-4000-8000-000000000003';
  for (const id of [SID, OTHER, THIRD]) assert.equal(markHookFailed(panes, { standIn: id }), true);
  utimesSync(standInPath(panes, SID) as string, old, old);
  utimesSync(standInPath(panes, THIRD) as string, old, old);
  const strays = [`${HOOK_FAILED_FILE}.short`, `${HOOK_FAILED_FILE}.${'d'.repeat(8)}-dir`];
  writeFileSync(join(panes, strays[0] as string), '1\n');
  mkdirSync(join(panes, strays[1] as string));
  for (const name of strays) utimesSync(join(panes, name), old, old);
  assert.equal(sweepSpools(panes, now, undefined, new Set([THIRD])), 0, 'stand-ins are not counted as spool folders');
  assert.equal(existsSync(standInPath(panes, SID) as string), false, 'old: gone');
  assert.equal(existsSync(standInPath(panes, OTHER) as string), true, 'fresh: kept');
  assert.equal(existsSync(standInPath(panes, THIRD) as string), true, 'the bound session: kept');
  for (const name of strays) assert.equal(existsSync(join(panes, name)), true, `${name} is not a stand-in`);
  sweepSpools(panes, now, 'all');
  assert.equal(existsSync(standInPath(panes, OTHER) as string), false, 'uninstall takes every one');
});

test('ship run #71: a stand-in goes at the retention age, not after it', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  assert.equal(markHookFailed(panes, { standIn: SID }), true);
  const standIn = standInPath(panes, SID) as string;
  utimesSync(standIn, 1_700_000_000, 1_700_000_000);
  sweepSpools(panes, 1_700_000_000_000 + RETENTION_MS - 1);
  assert.equal(existsSync(standIn), true, 'a millisecond short');
  sweepSpools(panes, 1_700_000_000_000 + RETENTION_MS);
  assert.equal(existsSync(standIn), false);
});

test('a live session keeps its stand-in however old the stand-in is; once both are old, both go (ship run #27)', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const now = Date.now();
  const old = (now - RETENTION_MS - 60_000) / 1000;
  takePayload(JSON.stringify(permission()), 1, home); // SID's spool, written now: the session is live.
  assert.equal(markHookFailed(panes, { standIn: SID }), true);
  utimesSync(standInPath(panes, SID) as string, old, old);
  // Another session's follower sweeps. The stand-in went on its own age alone (ship run #27, code-auditor).
  sweepSpools(panes, now, undefined, new Set([OTHER]));
  assert.equal(existsSync(standInPath(panes, SID) as string), true, 'the session was touched: its stand-in stays');
  assert.equal(typeof hookFailures(panes, SID).session, 'number', 'and the view still shows it');
  utimesSync(spoolPath(panes, SID) as string, old, old);
  utimesSync(join(dataRoot(panes), SID), old, old);
  assert.equal(sweepSpools(panes, now, undefined, new Set([OTHER])), 1, 'all old: the folder goes');
  assert.equal(existsSync(standInPath(panes, SID) as string), false, 'and its stand-in with it');
});

test('a fresh stand-in keeps its session\'s old folder, as the session\'s own marker would', () => {
  const home = tmp('hookfail');
  const panes = panesRoot(home);
  const now = Date.now();
  const old = (now - RETENTION_MS - 60_000) / 1000;
  takePayload(JSON.stringify(permission()), 1, home);
  utimesSync(spoolPath(panes, SID) as string, old, old);
  utimesSync(join(dataRoot(panes), SID), old, old);
  assert.equal(markHookFailed(panes, { standIn: SID }), true); // Fresh: the session's latest failure.
  assert.equal(sweepSpools(panes, now, undefined, new Set([OTHER])), 0, 'the stand-in touched the session');
  assert.equal(existsSync(spoolPath(panes, SID) as string), true);
});

test('retention never sweeps stand-ins through a panes root that is a link', () => {
  const home = tmp('hookfail');
  const real = join(home, 'real-panes');
  mkdirSync(real);
  const file = join(real, `${HOOK_FAILED_FILE}.${SID}`);
  writeFileSync(file, '1\n');
  const old = (Date.now() - RETENTION_MS - 60_000) / 1000;
  utimesSync(file, old, old);
  const panes = panesRoot(home);
  mkdirSync(dirname(panes), { recursive: true });
  symlinkSync(real, panes);
  sweepSpools(panes, Date.now(), 'all');
  assert.equal(existsSync(file), true);
});

test('writeAtomic refuses a write that takes no bytes, or reports fewer than none, rather than looping on it', () => {
  const dir = tmp('atomic');
  const path = join(dir, 'settings.json');
  writeFileSync(path, 'old');
  for (const took of [0, -1]) {
    // Bounded, so a guard that lets this through fails the test instead of hanging it (ship run #26).
    let calls = 0;
    const write = () => {
      calls += 1;
      if (calls > 100) throw new Error('looped');
      return took;
    };
    assert.throws(() => writeAtomic(path, 'new', 0o600, write), /took no bytes/, String(took));
    assert.equal(readFileSync(path, 'utf8'), 'old');
    assert.deepEqual(readdirSync(dir), ['settings.json'], 'no temp file left');
  }
});

test('writeAtomic reports the first failure, not a close that fails after it', () => {
  const dir = tmp('atomic');
  const path = join(dir, 'settings.json');
  writeFileSync(path, 'old');
  // The write fails and takes the descriptor with it, so the close after it fails too (EBADF).
  const failing = (fd: number) => {
    closeSync(fd);
    throw new Error('ENOSPC: no space left on device');
  };
  assert.throws(() => writeAtomic(path, 'new', 0o600, failing), /ENOSPC/);
  assert.deepEqual(readdirSync(dir), ['settings.json']);
});

test('a hook whose own module fails to load still leaves the machine marker', () => {
  // hook() never throws, so the CLI's last resort is reached only through a broken install.
  const home = tmp('broken-home');
  const run = brokenCli('hook.js', home)('hook');
  assert.deepEqual([run.status, run.stdout, run.stderr], [0, '', ''], 'silent, and the marker was left');
  assert.ok(existsSync(markerPath(panesRoot(home))));
});

test('writeAtomic writes every byte when writes come short, and leaves no temp file when it fails', () => {
  const dir = tmp('atomic');
  const path = join(dir, 'settings.json');
  writeFileSync(path, 'old');
  const text = `${'x'.repeat(10_000)}\n`;
  writeAtomic(path, text, 0o600, (fd, bytes, at) => writeSyncShort(fd, bytes, at));
  assert.equal(readFileSync(path, 'utf8'), text, 'three bytes a write, and still whole');
  assert.throws(() => writeAtomic(path, 'new', 0o600, () => { throw new Error('ENOSPC'); }), /ENOSPC/);
  assert.equal(readFileSync(path, 'utf8'), text, 'the file is untouched');
  assert.deepEqual(readdirSync(dir), ['settings.json'], 'no temp file left');
  // The rename fails (a non-empty folder where the file should be): no temp file left either.
  const blocked = join(dir, 'blocked');
  mkdirSync(join(blocked, 'inside'), { recursive: true });
  assert.throws(() => writeAtomic(blocked, 'new', 0o600));
  assert.deepEqual(readdirSync(dir).sort(), ['blocked', 'settings.json']);
});

test('PC-5: a missing settings folder has its own words for the line; a folder that can\'t be written keeps the I/O text', () => {
  const w = world();
  const offer = hookOffer({ ...whereOf(w), settings: join(w.root, 'absent', 'settings.json') });
  assert.equal(offer.kind, 'ready');
  if (offer.kind !== 'ready') return;
  assert.deepEqual(offer.install(), { ok: false, text: NO_SETTINGS_FOLDER, line: NO_SETTINGS_FOLDER_LINE });
  assert.equal(existsSync(join(w.root, 'absent')), false, 'nothing is made for it');
  if (process.getuid?.() === 0) return; // Root writes anywhere.
  const shut = join(w.root, 'shut');
  mkdirSync(shut, { mode: 0o500 });
  const r = w.run(['hooks', 'install'], w.home, { CLAUDE_CONFIG_DIR: shut });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^agent-pane: hooks not changed: a file could not be read or written/);
});

test('PC-5: hooks install says what is on now, not a warning', () => {
  const r = world().run(['hooks', 'install']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.split('\n')[1], 'a session waiting for your permission or your answer now shows ⏸ BLOCKED; under auto mode fewer do, but some still ask');
});

// --- review runs #55 and #56: settings install must not overwrite, or cannot turn on ---------------------------

test('run #55: a hooks entry in the wrong shape is refused and left byte for byte; another event\'s odd value is kept', () => {
  const w = world();
  const install = () => installHooks({ execPath: w.node, packageDir: w.pkg, cwd: w.home, settings: w.settings });
  for (const hooks of ['mine', ['mine'], null, { PermissionRequest: { mine: 1 } }, { SessionEnd: 'mine' }, { PermissionRequest: null }]) {
    const text = `${JSON.stringify({ model: 'x', hooks })}\n`;
    writeFileSync(w.settings, text);
    assert.deepEqual(install(), { ok: false, text: "Claude Code's settings.json has a hooks entry in the wrong shape; nothing was changed. Fix it, then try again" }, text);
    assert.equal(readFileSync(w.settings, 'utf8'), text);
  }
  // Control: a value install never touches is not its to refuse, and it survives.
  writeFileSync(w.settings, JSON.stringify({ hooks: { Stop: 'theirs', PermissionRequest: [] } }));
  assert.equal(install().ok, true);
  assert.equal(settingsOf(w.settings).hooks.Stop, 'theirs');
  // The command's own half.
  writeFileSync(w.settings, '{"hooks":"mine"}');
  const r = w.run(['hooks', 'install']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^agent-pane: Claude Code's settings\.json has a hooks entry in the wrong shape/);
  assert.equal(readFileSync(w.settings, 'utf8'), '{"hooks":"mine"}');
});

test('run #56: with disableAllHooks set, install says the hooks won\'t run, and the watch says disabled until it is taken out', () => {
  const w = world();
  writeFileSync(w.settings, '{"disableAllHooks":true}');
  const r = w.run(['hooks', 'install']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /they won't run while disableAllHooks is set in Claude Code's settings\.json/);
  assert.doesNotMatch(r.stdout, /now shows/);
  assert.equal(new HookWatch(w.settings).state(), 'disabled');
  const { disableAllHooks, ...rest } = settingsOf(w.settings);
  assert.equal(disableAllHooks, true);
  writeFileSync(w.settings, JSON.stringify(rest));
  assert.equal(new HookWatch(w.settings).state(), 'ok');
  // Only `true` turns them off, and with no entries at all it is still the thing to say.
  writeFileSync(w.settings, JSON.stringify({ ...rest, disableAllHooks: false }));
  assert.equal(new HookWatch(w.settings).state(), 'ok');
  assert.match(w.run(['hooks', 'install']).stdout, /now shows ⏸ BLOCKED/);
  writeFileSync(w.settings, '{"disableAllHooks":true}');
  assert.equal(new HookWatch(w.settings).state(), 'disabled');
});

test('run #55: uninstall says what it could not delete and exits 2; the hooks are out all the same', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const panes = panesRoot(w.home);
  assert.equal(appendSpool(panes, SID, '{"event":"PermissionRequest"}\n'), true);
  const dir = join(dataRoot(panes), SID);
  chmodSync(dir, 0o500);
  try {
    const r = w.run(['hooks', 'uninstall']);
    assert.equal(r.status, 2);
    assert.equal(r.stdout, 'hooks removed from $CLAUDE_CONFIG_DIR/settings.json; 0 spools removed\n');
    assert.equal(r.stderr, 'agent-pane: some hook records in ~/.uluops/panes could not be deleted (EACCES); delete its data folder and hook-failed files yourself\n');
    assert.ok(existsSync(join(dir, SPOOL_FILE)));
  } finally {
    chmodSync(dir, 0o700);
  }
  const again = w.run(['hooks', 'uninstall']);
  assert.deepEqual([again.status, again.stdout, again.stderr], [0, 'no agent-pane hooks in $CLAUDE_CONFIG_DIR/settings.json; 1 spool removed\n', '']);
});

// --- PC-8: what an uninstall leaves behind ---------------------------------------------------------

test('PC-8: install, record, fail once, uninstall: ~/.uluops is as it was before', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const panes = panesRoot(w.home);
  assert.equal(appendSpool(panes, SID, '{"event":"PermissionRequest"}\n'), true);
  assert.equal(markHookFailed(panes), true);
  assert.equal(existsSync(markerPath(panes)), true);
  const r = w.run(['hooks', 'uninstall']);
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, 'hooks removed from $CLAUDE_CONFIG_DIR/settings.json; 1 spool removed\n', '']);
  assert.equal(existsSync(join(w.home, '.uluops')), false);
});

test('PC-8: uninstall keeps what is not its own, and each folder that holds it, without a fault', () => {
  const home = tmp('clear-own');
  const panes = panesRoot(home);
  const cleared = () => {
    const fault = { code: null as string | null };
    clearPanes(home, fault);
    return fault.code;
  };
  assert.equal(cleared(), null, 'nothing there at all');
  assert.equal(markHookFailed(panes), true);
  writeFileSync(join(panes, 'mine.theme.json'), '{}');
  assert.equal(cleared(), null);
  assert.deepEqual(readdirSync(panes), ['mine.theme.json']);
  unlinkSync(join(panes, 'mine.theme.json'));
  writeFileSync(join(home, '.uluops', 'credentials.json'), '{}'); // Another UluOps tool's.
  assert.equal(cleared(), null);
  assert.deepEqual(readdirSync(join(home, '.uluops')), ['credentials.json']);
});

test('PC-8: a linked panes folder (D91) stays, link and folder; what is ours in it goes', () => {
  const home = tmp('clear-link');
  const real = join(home, 'dotfiles', 'panes');
  mkdirSync(real, { recursive: true });
  mkdirSync(join(home, '.uluops'));
  symlinkSync(real, join(home, '.uluops', 'panes'));
  assert.equal(appendSpool(panesRoot(home), SID, '{}\n'), true);
  assert.equal(markHookFailed(panesRoot(home)), true);
  sweepSpools(panesRoot(home), Date.now(), 'all');
  const fault = { code: null as string | null };
  clearPanes(home, fault);
  assert.equal(fault.code, null);
  assert.deepEqual(readdirSync(real), []);
  assert.equal(realpathSync(join(home, '.uluops', 'panes')), realpathSync(real));
});

test('PC-8: a marker or data that is a link is left alone; a folder that will not go is a fault', () => {
  const home = tmp('clear-planted');
  const panes = join(home, '.uluops', 'panes');
  mkdirSync(join(home, 'elsewhere'));
  mkdirSync(panes, { recursive: true });
  writeFileSync(join(home, 'elsewhere', 'file'), 'theirs');
  symlinkSync(join(home, 'elsewhere', 'file'), join(panes, HOOK_FAILED_FILE));
  symlinkSync(join(home, 'elsewhere'), join(panes, 'data'));
  const fault = { code: null as string | null };
  clearPanes(home, fault);
  assert.equal(fault.code, null);
  assert.deepEqual(readdirSync(panes).sort(), ['data', HOOK_FAILED_FILE]);
  assert.equal(readFileSync(join(home, 'elsewhere', 'file'), 'utf8'), 'theirs');

  const locked = tmp('clear-locked');
  assert.equal(markHookFailed(panesRoot(locked)), true);
  chmodSync(panesRoot(locked), 0o500);
  try {
    clearPanes(locked, fault);
    assert.equal(fault.code, 'EACCES');
  } finally {
    chmodSync(panesRoot(locked), 0o700);
  }
});

/** Runs `act` with `path` opening as usual and every read of it failing, as a bad disk does; no stat moves. */
function badDisk<T>(path: string, act: () => T): T {
  const { openSync, readFileSync: read } = fs;
  const bad = new Set<unknown>();
  fs.openSync = ((...args: Parameters<typeof openSync>) => {
    const fd = openSync(...args);
    if (args[0] === path) bad.add(fd);
    else bad.delete(fd); // A closed file's number, given out again.
    return fd;
  }) as typeof openSync;
  fs.readFileSync = ((...args: Parameters<typeof read>) => {
    if (bad.has(args[0])) throw Object.assign(new Error('EIO: i/o error, read'), { code: 'EIO' });
    return read(...args);
  }) as typeof read;
  syncBuiltinESMExports();
  try {
    return act();
  } finally {
    fs.openSync = openSync;
    fs.readFileSync = read;
    syncBuiltinESMExports();
  }
}

/** Runs `act` with every open of `path` failing as a process out of file handles does; no stat moves. */
function noHandles<T>(path: string, act: () => T): T {
  const real = fs.openSync;
  fs.openSync = ((...args: Parameters<typeof real>) => {
    if (args[0] === path) throw Object.assign(new Error('EMFILE: too many open files'), { code: 'EMFILE' });
    return real(...args);
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    return act();
  } finally {
    fs.openSync = real;
    syncBuiltinESMExports();
  }
}

test('ship run #70: a read of the hooks that fails once is tried again, not kept until a file changes', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const settings = realpathSync(w.settings);
  const first = new HookWatch(settings);
  assert.equal(noHandles(settings, () => first.state()), 'unreadable', 'control: the read failed');
  assert.equal(first.state(), 'ok');
});

test('ship run #70: a check of the hooks that cannot open a file is tried again', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const hooks = new HookWatch(realpathSync(w.settings));
  assert.equal(noHandles(join(realpathSync(w.pkg), 'dist', 'hook.js'), () => hooks.state()), 'drift', 'control: the check failed');
  assert.equal(hooks.state(), 'ok');
});

test('ship run #71: a check of the hooks whose read fails after the open is tried again', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const dist = join(realpathSync(w.pkg), 'dist', 'hook.js');
  const hooks = new HookWatch(realpathSync(w.settings));
  assert.equal(badDisk(dist, () => hooks.state()), 'dead', 'control: the check failed');
  assert.equal(hooks.state(), 'ok');
});

test('ship run #70: installHooks says so when settings.json changes while it runs, and writes nothing', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0); // Makes the folder.
  writeFileSync(w.settings, '{}\n');
  const real = fs.openSync;
  const theirs = '{"model":"theirs"}\n';
  let opens = 0;
  fs.openSync = ((...args: Parameters<typeof real>) => {
    if (String(args[0]).endsWith('settings.json') && (opens += 1) === 2) writeFileSync(w.settings, theirs);
    return real(...args);
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    const done = installHooks({ execPath: w.node, packageDir: w.pkg, cwd: w.home, settings: w.settings });
    assert.deepEqual([done.ok, done.ok ? '' : done.text], [false, 'settings.json changed while this ran, so nothing was written; run it again']);
  } finally {
    fs.openSync = real;
    syncBuiltinESMExports();
  }
  assert.equal(readFileSync(w.settings, 'utf8'), theirs);
});

test('ship run #72: a record after a line cut short starts its own line, so neither takes the other', () => {
  const home = tmp('torn');
  const panes = panesRoot(home);
  const line = spoolRecord(permission(), 1) as string;
  assert.equal(appendSpool(panes, SID, line), true);
  const path = spoolPath(panes, SID) as string;
  assert.equal(readFileSync(path, 'utf8'), line, 'no blank line in a spool that is whole');
  writeFileSync(path, `${line}${line.slice(0, 40)}`); // What a full disk leaves.
  assert.equal(appendSpool(panes, SID, line), true);
  assert.equal(readFileSync(path, 'utf8'), `${line}${line.slice(0, 40)}\n${line}`);
});

test('ship run #72: a stdin that fails mid-read leaves the machine marker', async () => {
  const home = tmp('hookfail');
  const broken = (async function* (): AsyncGenerator<string> {
    throw new Error('EIO');
  })();
  assert.equal(await hook(broken, () => 1, () => home), 0);
  assert.ok(existsSync(markerPath(panesRoot(home))));
});

test('ship run #72: survives says whether JSON means the same once rewritten', () => {
  for (const same of ['{}', '{"a":1,"b":{"a":1},"c":[{"a":1},{"a":2}]}', '{"a":1.50,"b":15e-1,"c":0.1,"d":-0.0,"e":1e21,"f":100}', '{"a":"12345678901234567890 \\" {\\"a\\":1,","b":"a"}', '{"a":true,"b":null}'])
    assert.equal(survives(same), true, same);
  for (const lost of ['{"a":12345678901234567890}', '{"a":1e400}', '{"a":1e-400}', '{"a":1,"a":2}', '{"a":1,"\\u0061":2}', '{"o":[{"k":1,"k":1}]}']) assert.equal(survives(lost), false, lost);
});

test('ship run #72: install and uninstall leave a settings file they could not rewrite exactly', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  for (const [what, extra] of [['uninstall', '"big": 12345678901234567890'], ['install', '"twice": 1, "twice": 2']] as const) {
    const ours = what === 'uninstall' ? readFileSync(w.settings, 'utf8') : '{}';
    const text = ours.replace('{', ours === '{}' ? `{${extra}` : `{${extra},`);
    writeFileSync(w.settings, text);
    const r = w.run(['hooks', what]);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /repeated key, or a number too long or too large to rewrite exactly; nothing was changed/);
    assert.equal(readFileSync(w.settings, 'utf8'), text);
  }
});

test('ship run #72: every refusal has its own words on the view line', () => {
  const said = (refusal: Parameters<typeof refusalWords>[0]['refusal'], member?: 'node' | 'package') => refusalWords(member === undefined ? { refusal } : { refusal, member });
  assert.deepEqual(
    [
      said('shared_writable', 'node'), said('shared_writable', 'package'), said('foreign_owner', 'node'), said('foreign_owner', 'package'),
      said('cwd_gone'), said('cwd_work_tree'), said('in_work_tree'), said('unsafe_path'), said('node_unresolved'), said('node_layout'), said('not_global'), said('prefix_mismatch'),
    ],
    [
      'node writable by its group or others', 'package writable by its group or others', 'node owned by another user', 'package owned by another user',
      'the folder this was started from is deleted', 'this was started inside its git work tree', 'installed inside a git work tree', 'install path not safe to run',
      'node not where install expects it', 'node not where install expects it', 'not a global install', 'not a global install',
    ],
  );
});

test('ship run #73: install and uninstall leave a settings file that is not UTF-8 byte for byte', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const bytes = Buffer.concat([Buffer.from('{"env":{"A":"caf'), Buffer.from([0xe9]), Buffer.from('"},'), readFileSync(w.settings).subarray(1)]);
  for (const what of ['install', 'uninstall']) {
    writeFileSync(w.settings, bytes);
    const r = w.run(['hooks', what]);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /not UTF-8 text; nothing was changed/);
    assert.deepEqual(readFileSync(w.settings), bytes);
  }
});

test('ship run #74: a settings file the watch cannot make out is unknown, not hooks off, and reads right once mended', () => {
  const w = world();
  assert.equal(w.run(['hooks', 'install']).status, 0);
  const good = readFileSync(w.settings);
  const watch = new HookWatch(w.settings);
  assert.equal(watch.state(), 'ok');
  const broken = {
    'not UTF-8': Buffer.concat([Buffer.from('{"env":{"A":"caf'), Buffer.from([0xe9]), Buffer.from('"},'), good.subarray(1)]),
    'not JSON': Buffer.concat([good, Buffer.from('}')]),
    'not an object': Buffer.from('[]'),
    empty: Buffer.from(''),
  };
  for (const [what, bytes] of Object.entries(broken)) {
    writeFileSync(w.settings, bytes);
    assert.equal(watch.state(), 'unreadable', what);
    assert.equal(watch.state(), 'unreadable', `${what}, asked again`);
    writeFileSync(w.settings, good);
    assert.equal(watch.state(), 'ok', `${what}, mended`);
  }
  rmSync(w.settings);
  assert.equal(watch.state(), 'none', 'no file: no hooks');
});

test('ship run #74: uninstall keeps an entry whatever its key is', () => {
  const theirs = '{"hooks":{"__proto__":[{"hooks":[{"type":"command","command":"theirs"}]}],"Stop":[]}}';
  assert.equal(JSON.stringify(withoutOurs(withOurs(JSON.parse(theirs), `x${' # agent-pane-hook/3 '}`))), theirs);
});

test('ship run #78: a home that is no absolute path gives way to the account\'s own, in the hook, the views and the check', async () => {
  assert.equal(homeFolder(() => '/home/a', () => { throw new Error('not asked'); }), '/home/a');
  for (const named of ['', 'relative', './x']) assert.equal(homeFolder(() => named, () => '/home/own'), '/home/own', named);
  assert.throws(() => homeFolder(() => '', () => ''), /no home folder/);
  const cwd = tmp('nohome');
  const own = join(cwd, 'own');
  // The account's home is a stand-in here: the real one is never written.
  const stubbed = (named: string) => CHECK.replace('import{homedir as e,userInfo as i}from"node:os"', () => `const e=()=>${JSON.stringify(named)},i=()=>({homedir:${JSON.stringify(own)}})`);
  assert.notEqual(stubbed(''), CHECK);
  for (const named of ['', 'relative']) {
    rmSync(own, { recursive: true, force: true });
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', stubbed(named), join(cwd, 'gone'), 'x'], { cwd, env: { PATH: '/usr/bin:/bin' }, encoding: 'utf8' });
    assert.deepEqual([r.status, r.stderr], [0, '']);
    assert.deepEqual(readdirSync(cwd), ['own'], 'nothing under the working folder');
    assert.ok(hookFailures(panesRoot(own)).machine, 'the marker is under the account\'s home');
  }
});

test('ship run #78: a data root owned by someone else takes no record', (t) => {
  const home = tmp('owner');
  const panes = panesRoot(home);
  mkdirSync(join(panes, 'data'), { recursive: true, mode: 0o700 });
  const uid = process.getuid?.() ?? 0;
  t.mock.method(process as { getuid: () => number }, 'getuid', () => uid + 1);
  assert.equal(appendSpool(panes, SID, '{}\n'), false);
  t.mock.restoreAll();
  assert.deepEqual(readdirSync(join(panes, 'data')), [], 'refused at the folder, before anything is made in it');
  assert.equal(appendSpool(panes, SID, '{}\n'), true, 'control');
});

test('ship run #81: a save made while the new settings are being written is kept, and the change refused', () => {
  const dir = realpathSync(tempDir('agent-pane-race-'));
  const path = join(dir, 'settings.json');
  writeFileSync(path, '{"a":1}');
  const read = readSettings(path);
  assert.ok(read.ok);
  const change = writeSettings(read, { a: 1, hooks: {} }, (fd, bytes, at) => {
    writeFileSync(path, '{"a":2}'); // Another program's save, once our temp file is open.
    return writeSync(fd, bytes, at);
  });
  assert.equal(change, 'conflict');
  assert.equal(readFileSync(path, 'utf8'), '{"a":2}');
  assert.deepEqual(readdirSync(dir), ['settings.json'], 'no temp file is left');
});
