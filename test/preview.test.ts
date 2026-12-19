// `agent-pane preview <file>` (D170): one frame of a canned run, drawn with the theme as the person's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells } from '@uluops/agent-pane-theme/width';
import { starterTheme } from '../src/init.js';
import { cannedRun, previewCols, previewDepth, PREVIEW_ROWS, previewRows } from '../src/preview.js';
import type { Theme } from '../src/resolve.js';

const ESC = String.fromCharCode(27);
const scout = starterTheme('scout') as unknown as Theme;

test('the frame opens the finished agent and lists the working one as a row (D257)', () => {
  const rows = previewRows(scout, 80, 'none');
  assert.equal(rows.length, PREVIEW_ROWS);
  for (const row of rows) assert.ok(cells(row) <= 80, row);
  const text = rows.join('\n');
  assert.ok(rows[0]?.includes('1 running · 1 finished'), rows[0]);
  // One pane is open: one top border, the sprite in its space (U20a-2) and the theme's title beside it (§6.8).
  assert.equal(text.match(/┌/g)?.length, 1, 'one pane, the open one');
  assert.equal(text.match(/│[ ▀▄█]{12} {2}scout/g)?.length, 1, 'the open pane wears the theme: its title beside the sprite');
  assert.ok(text.includes('■ DONE'), 'the finished agent is the open one');
  // The working agent is a row, under the row heading, in lower case as a row draws its state (paint.ts).
  assert.match(rows.at(-2) ?? '', /^ {2}agent +status +tokens +cache +findings$/);
  assert.match(rows.at(-1) ?? '', /^ {2}s scout #2 +● working /);
  assert.ok(text.includes('2 reported'), text);
  assert.ok(!text.includes(ESC), 'plain at none');
});

test('colour is drawn only at a depth, and the width is the one asked for', () => {
  assert.ok(previewRows(scout, 80, 'ansi16').join('').includes(ESC));
  const wide = previewRows(scout, 132, 'none');
  assert.ok(wide.some((row) => cells(row) > 80) && wide.every((row) => cells(row) <= 132));
  for (const cols of [5, 20, 40]) assert.ok(previewRows(scout, cols, 'none').every((row) => cells(row) <= cols), `${cols}: never wider than asked, as follow draws`);
});

test("a theme's own words and a profile binding both reach the frame", () => {
  const worded = { ...scout, status_words: { working: 'scouting', done: 'scouted' } } as Theme;
  const text = previewRows(worded, 100, 'none').join('\n');
  assert.ok(text.includes('● scouting'), 'the row draws the theme\'s word in lower case');
  const family = { ...scout, agent: { profile: 'scouts' } } as Theme;
  const bound = previewRows(family, 80, 'none').join('\n');
  assert.equal(bound.match(/│[ ▀▄█]{12} {2}scout/g)?.length, 1, 'bound by profile, the open pane is still themed');
  assert.match(bound, /\n {2}s scout #2 /, 'and so is the row');
  const spawned = cannedRun(family).filter((e) => e.type === 'agent_spawned').map((e) => (e.data['agent'] as { profile?: string }).profile);
  assert.deepEqual(spawned, ['scouts', 'scouts']);
});

test('colour and width are a terminal\'s only: a pipe is plain at 80 whatever the variables say (D170)', () => {
  const env = { COLORTERM: 'truecolor', TERM: 'xterm-256color' };
  assert.equal(previewDepth(false, env), 'none');
  assert.equal(previewDepth(true, env), 'truecolor');
  assert.equal(previewDepth(true, { NO_COLOR: '1' }), 'none');
  assert.equal(previewCols(false, 200), 80);
  assert.equal(previewCols(true, 200), 200);
  assert.equal(previewCols(true, undefined), 80);
  assert.equal(previewCols(true, 0), 80, 'a terminal with no size is unknown, not 0 wide');
});

test('a printed frame offers no keys: none of them work in it (§7.5, D170)', () => {
  for (const cols of [80, 132]) {
    const line = previewRows(scout, cols, 'none').join('\n');
    assert.ok(!line.includes('q quit') && !line.includes('esc back'), line);
  }
});

test('i6 (P-g), j5 (P-g2): a themed canned pane draws the stamp on one row 1, the harness name cut or dropped there, and the row heading in its 24 rows', () => {
  // The canned agents carry a version and claude-opus-5-5 (recorder spec §3.10), so a theme author sees row 1
  // cut as the live pane cuts it. They share a name, so ` #N` is reserved (3 cells).
  const theme = { theme_id: 'themed', agent: { name: 'socrates-analyst' }, display: { title: 'Socrates' }, sprite: { glyph: 'S' } } as Theme;
  const rows = previewRows(theme, previewCols(false, 200), previewDepth(false, {}));
  assert.equal(rows.length, PREVIEW_ROWS);
  // By hand at 80: the name gets 33 - 3 - 8 - 2 - 7 - 11 = 2 cells, under 3, so it is dropped (D286).
  assert.match(rows[2] ?? '', /^│[ ▀▄█]{12} {2}Socrates {2}1\.0\.0 · opus-5\.5 +2s {2}■ DONE│$/, rows[2]);
  assert.match(rows[3] ?? '', /^│[ ▀▄█]{12} {2}Review the session store +│$/, 'no row 1a: the task follows row 1');
  assert.match(rows.at(-2) ?? '', /^ {2}agent +status +tokens +cache +findings$/, 'the row heading still in the frame');
  // At 90 it gets 12 cells, cut from the right.
  const wide = previewRows(theme, 90, 'none');
  assert.match(wide[2] ?? '', /^│[ ▀▄█]{12} {2}Socrates {2}socrates-an… {2}1\.0\.0 · opus-5\.5 /, wide[2]);
  assert.ok(cannedRun(theme).filter((e) => e.type === 'token_delta').every((e) => e.data['model'] === 'claude-opus-5-5'));
});
