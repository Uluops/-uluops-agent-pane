// DA-6 (dashboard spec §5.5, D308, DB-10, DB-16): what the command line asks for. `cli.ts` spawns are in
// `test/cli.test.ts`; these hold the decisions themselves, where the mutant runner can reach them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asksHelp, bindingOf, DASHBOARD_NO_TTY, DASHBOARD_USAGE, dashboardCall, dashboardSetup, DEFAULT_WINDOW, forDashboard, NODE_FLOOR, nodeRefusal, noSessionsText, onTerminal, SINCE_REFUSED, sessionsSaid, sweepFailedText, uninstallSaid } from '../src/command.js';
import { earlyRefusal, LOAD_FLOOR } from '../src/floor.js';
import type { Binding } from '../src/binding.js';
import { found } from './rows-fixture.js';
import { parseSince } from '../src/sessions.js';

test('DA-6: no arguments or flags are the dashboard’s, help among them too; a word and --version are not', () => {
  assert.equal(forDashboard([]), true);
  assert.equal(forDashboard(['--since', '2h']), true);
  assert.equal(forDashboard(['--plain']), true);
  assert.equal(forDashboard(['--all']), true, 'refused by the dashboard’s own text, not as a stranger');
  assert.equal(forDashboard(['follow']), false);
  assert.equal(forDashboard(['sessions', '--since', '2h']), false);
  // Review run #77: help first among flags is the dashboard's, which answers it with usage (alone, `main` answers it).
  assert.equal(forDashboard(['--help', '--plain']), true);
  assert.equal(forDashboard(['-h', '--since', '2h']), true);
  assert.equal(forDashboard(['--version', 'x']), false);
  assert.equal(forDashboard(['-x']), false);
});

test('DA-6: the TTY branch: no arguments opens the dashboard on a terminal with the default window, prints usage off one', () => {
  // Control: off a terminal, no arguments is usage (DB-10), never a refusal.
  assert.deepEqual(dashboardCall([], false, parseSince), { kind: 'usage' });
  assert.deepEqual(dashboardCall([], true, parseSince), { kind: 'open', since: DEFAULT_WINDOW, windowMs: parseSince('1h'), plain: false, mouse: true });
  assert.equal(DEFAULT_WINDOW, '1h', 'D308');
});

test('DA-6: --since, --plain and --no-mouse reach the dashboard', () => {
  assert.deepEqual(dashboardCall(['--since', '3d', '--plain', '--no-mouse'], true, parseSince), {
    kind: 'open',
    since: '3d',
    windowMs: parseSince('3d'),
    plain: true,
    mouse: false,
  });
  assert.deepEqual(dashboardCall(['--no-mouse'], true, parseSince), { kind: 'open', since: '1h', windowMs: parseSince('1h'), plain: false, mouse: false });
});

test('DA-7: --help or -h among the dashboard’s flags is usage, on a terminal or off, ahead of any refusal (issue 874c58e3)', () => {
  for (const terminal of [true, false]) {
    for (const args of [['--plain', '--help'], ['--help', '--plain'], ['--since', '2h', '-h'], ['--since', '2x', '--help'], ['--all', '-h']]) {
      assert.deepEqual(dashboardCall(args, terminal, parseSince), { kind: 'usage' }, `${terminal} ${args.join(' ')}`);
    }
  }
});

test('run #77: asksHelp finds --help or -h anywhere, and nothing else (control: a first-position-only check dies)', () => {
  for (const args of [['--help'], ['-h'], ['--plain', '--help'], ['--session', 'x', '-h']]) assert.equal(asksHelp(args), true, args.join(' '));
  for (const args of [[], ['--plain'], ['--helpful'], ['-H'], ['help']]) assert.equal(asksHelp(args), false, args.join(' '));
});

test('DA-6: with arguments and no terminal, the dashboard refuses with its own text', () => {
  assert.deepEqual(dashboardCall(['--since', '2h'], false, parseSince), { kind: 'refused', text: DASHBOARD_NO_TTY });
  assert.deepEqual(dashboardCall(['--plain'], false, parseSince), { kind: 'refused', text: DASHBOARD_NO_TTY });
});

test('DA-6: a bad window is refused with sessions’ text; a bad flag, a repeat and --all with the dashboard’s usage', () => {
  // A mistake is named before the missing terminal, on or off one.
  for (const terminal of [true, false]) {
    assert.deepEqual(dashboardCall(['--since', '2x'], terminal, parseSince), { kind: 'refused', text: SINCE_REFUSED });
    assert.deepEqual(dashboardCall(['--since', '0h'], terminal, parseSince), { kind: 'refused', text: SINCE_REFUSED });
    for (const args of [['--all'], ['--since'], ['--since', '--plain'], ['--plain', '--plain'], ['--session', 'x'], ['--plain', 'x']])
      assert.deepEqual(dashboardCall(args, terminal, parseSince), { kind: 'refused', text: DASHBOARD_USAGE }, args.join(' '));
  }
  assert.match(DASHBOARD_USAGE, /--all is for sessions/, 'DB-16');
});

test('a flag the dashboard does not have is named, on a terminal and off it (ship run #85)', () => {
  const named = (flag: string) => ({ kind: 'refused', text: `agent-pane alone has no flag ${flag}; it opens the dashboard, which takes --since <age>, --plain and --no-mouse, each at most once; a value can't start with --` });
  for (const terminal of [true, false]) {
    assert.deepEqual(dashboardCall(['--bogus'], terminal, parseSince), named('--bogus'));
    // `--since`'s value is not read as a flag.
    assert.deepEqual(dashboardCall(['--since', '-q', '--nosuch', 'x'], terminal, parseSince), named('--nosuch'));
  }
});

// Review run #76 (general-purpose F1): the wiring `cli.ts` used to build inline, where any edit survived the suite.
test('DA-6: both stdin and stdout must be terminals', () => {
  assert.equal(onTerminal({ isTTY: true }, { isTTY: true }), true);
  assert.equal(onTerminal({ isTTY: true }, {}), false, 'stdout piped');
  assert.equal(onTerminal({}, { isTTY: true }), false, 'stdin piped');
  assert.equal(onTerminal({ isTTY: false }, { isTTY: false }), false);
});

test('DA-6: the dashboard is built with the call’s window, the sweep it is given, and flag-bound pipelines over the spool found', () => {
  const call = dashboardCall(['--since', '3d'], true, parseSince);
  assert.equal(call.kind, 'open');
  if (call.kind !== 'open') return;
  const built: { binding: Binding; spool: string | undefined }[] = [];
  const sweep = () => undefined;
  const discovery = { run: () => [], dismiss: () => undefined, failed: new Set<string>(), unknown: new Set<string>() };
  const setup = dashboardSetup(call, {
    discovery,
    pipeline: (binding, spool) => {
      built.push({ binding, spool });
      return {} as never;
    },
    sweep,
  });
  assert.equal(setup.since, '3d');
  assert.equal(setup.rows.windowMs, parseSince('3d'), 'the call’s window, not the default');
  assert.equal(setup.rows.discovery, discovery);
  assert.equal(setup.sweep, sweep, 'retention is wired');
  setup.rows.open(found('cccccccc-0000-4000-8000-000000000001', 0, { slug: '-Users-x', transcript: '/p/-Users-x/c.jsonl', spool: '/panes/data/c/spool.jsonl' }));
  assert.deepEqual(built, [
    {
      binding: { source: 'flag', sessionId: 'cccccccc-0000-4000-8000-000000000001', label: '-Users-x', transcript: '/p/-Users-x/c.jsonl', present: true },
      spool: '/panes/data/c/spool.jsonl',
    },
  ]);
  assert.deepEqual(bindingOf(found('a', 0)).source, 'flag', '§5.5');
});

test('DA-6, review run #76: the line on quit names the folder, the code and what was not affected', () => {
  assert.equal(sweepFailedText('EACCES'), 'hook records in ~/.uluops/panes/data could not all be kept or cleared (EACCES); what was shown was not affected');
});

test('PC-5: a Node under the floor is refused by name, and the floor is package.json\'s', () => {
  assert.equal(nodeRefusal('18.20.8'), 'needs Node 22 or later; this is Node 18.20.8');
  assert.equal(nodeRefusal('21.99.0'), 'needs Node 22 or later; this is Node 21.99.0');
  for (const fine of ['22.0.0', '24.14.1', '100.0.0', 'v22.1.0', '']) assert.equal(nodeRefusal(fine), undefined, fine);
  const { engines } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { engines: { node: string } };
  assert.equal(engines.node, `>=${NODE_FLOOR}.0.0`);
});

test('PC-5, tracker 223af432: below the load floor everything is refused before a module loads; from it, command.ts decides', () => {
  assert.equal(LOAD_FLOOR, 16);
  assert.equal(earlyRefusal('12.22.9'), 'needs Node 22 or later; this is Node 12.22.9');
  assert.equal(earlyRefusal('v14.17.6'), 'needs Node 22 or later; this is Node v14.17.6');
  assert.equal(earlyRefusal('15.14.0'), 'needs Node 22 or later; this is Node 15.14.0');
  for (const later of ['16.0.0', '18.20.8', '21.99.0', '22.0.0', '24.14.1', '']) assert.equal(earlyRefusal(later), undefined, later);
  // 16 to 21 are still refused, later, by the same words: only the point where it happens differs.
  assert.equal(nodeRefusal('16.20.2'), 'needs Node 22 or later; this is Node 16.20.2');
});

test('PC-5: an empty listing names the filter that may have emptied it, and never --all', () => {
  const said = [[false, false], [true, false], [false, true], [true, true]].map(([since, folder]) => noSessionsText({ since: since as boolean, folder: folder as boolean }));
  assert.deepEqual(said, [
    'no sessions found; start claude, then run this again',
    'no sessions found; try a longer --since',
    'no sessions found for that folder; leave out --folder to see every one',
    'no sessions found; try a longer --since, or leave out --folder',
  ]);
});

test('run #55: sessionsSaid names the folder and exits 2 only when a fault left nothing to list', () => {
  const none = { since: false, folder: false };
  assert.deepEqual(sessionsSaid([], 3, none, false), { code: 0 });
  assert.deepEqual(sessionsSaid([], 0, none, false), { err: 'no sessions found; start claude, then run this again', code: 0 });
  assert.deepEqual(sessionsSaid([{ folder: '', code: 'EACCES' }], 0, none, false), { err: "can't read ~/.claude/projects (EACCES), so no sessions are listed", code: 2 });
  const one = { folder: '-a', code: 'EACCES' };
  assert.deepEqual(sessionsSaid([one], 0, none, false), { err: "can't read ~/.claude/projects/-a (EACCES); sessions there are not listed", code: 2 });
  assert.deepEqual(sessionsSaid([one, one], 2, none, false), { err: "can't read ~/.claude/projects/-a (EACCES) or 1 more folder; sessions there are not listed", code: 0 });
  assert.match(sessionsSaid([one, one, one], 2, none, true).err ?? '', /^can't read \$CLAUDE_CONFIG_DIR\/projects\/-a \(EACCES\) or 2 more folders;/);
});

test('PC-8: sessionsSaid names a CLAUDE_CONFIG_DIR that is not there, exit 2', () => {
  const none = { since: false, folder: false };
  assert.deepEqual(sessionsSaid([], 0, none, true, true), { err: 'CLAUDE_CONFIG_DIR names a folder that does not exist, so no sessions are listed', code: 2 });
  assert.equal(sessionsSaid([], 0, none, true, false).code, 0);
});

test('run #55: uninstallSaid exits 2 with a record left, and 0 without', () => {
  assert.deepEqual(uninstallSaid(true, 2, null, false), { out: 'hooks removed from ~/.claude/settings.json; 2 spools removed', code: 0 });
  assert.deepEqual(uninstallSaid(false, 1, null, true), { out: 'no agent-pane hooks in $CLAUDE_CONFIG_DIR/settings.json; 1 spool removed', code: 0 });
  assert.equal(uninstallSaid(false, 0, 'EPERM', false).code, 2);
  assert.match(uninstallSaid(false, 0, 'EPERM', false).err ?? '', /could not be deleted \(EPERM\)/);
});
