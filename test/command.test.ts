// DA-6 (dashboard spec §5.5, D308, DB-10, DB-16): what the command line asks for. `cli.ts` spawns are in
// `test/cli.test.ts`; these hold the decisions themselves, where the mutant runner can reach them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DASHBOARD_NO_TTY, DASHBOARD_USAGE, dashboardCall, DEFAULT_WINDOW, forDashboard, SINCE_REFUSED } from '../src/command.js';
import { parseSince } from '../src/sessions.js';

test('DA-6: no arguments or flags are the dashboard’s; a word, --help and --version are not', () => {
  assert.equal(forDashboard([]), true);
  assert.equal(forDashboard(['--since', '2h']), true);
  assert.equal(forDashboard(['--plain']), true);
  assert.equal(forDashboard(['--all']), true, 'refused by the dashboard’s own text, not as a stranger');
  assert.equal(forDashboard(['follow']), false);
  assert.equal(forDashboard(['sessions', '--since', '2h']), false);
  assert.equal(forDashboard(['--help', 'x']), false);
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
