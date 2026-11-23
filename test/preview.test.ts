// `agent-pane preview <file>` (D170): one frame of a canned run, drawn with the theme as the person's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells } from '../src/cells.js';
import { starterTheme } from '../src/init.js';
import { cannedRun, previewCols, previewDepth, PREVIEW_ROWS, previewRows } from '../src/preview.js';
import type { Theme } from '../src/resolve.js';

const ESC = String.fromCharCode(27);
const scout = starterTheme('scout') as unknown as Theme;

test('the frame is the theme on two agents: one working, one finished with findings', () => {
  const rows = previewRows(scout, 80, 'none');
  assert.equal(rows.length, PREVIEW_ROWS);
  for (const row of rows) assert.ok(cells(row) <= 80, row);
  const text = rows.join('\n');
  assert.ok(rows[0]?.includes('1 running · 1 finished'), rows[0]);
  // The glyph in the sprite's corner, the title in the column beside it (recorder spec §6.8).
  assert.equal(text.match(/│s {13}scout/g)?.length, 2, 'both panes wear the theme: its glyph and title');
  assert.ok(text.includes('WORKING') && text.includes('DONE'), text);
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
  assert.ok(text.includes('SCOUTING') || text.includes('scouting'), text);
  const family = { ...scout, agent: { profile: 'scouts' } } as Theme;
  assert.equal(previewRows(family, 80, 'none').join('\n').match(/│s {13}scout/g)?.length, 2, 'bound by profile, still themed');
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
