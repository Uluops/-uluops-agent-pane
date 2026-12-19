import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type Layout } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { compose, inner, type PaintedPane } from '../src/compose.js';
import { paint } from '../src/paint.js';
import type { PaneView } from '../src/project.js';
import { viewLine } from '../src/view_line.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const pane = (more: Partial<PaintedPane> = {}): PaintedPane => ({ id: 'a', tier: 'tile', x: 0, y: 0, w: 20, h: 3, lines: ['hello'], ...more });

test('the view line is the top row, a pane sits below it in its border', () => {
  assert.deepEqual(compose([pane()], 'the line', { cols: 20, rows: 4 }), [
    'the line',
    '┌──────────────────┐',
    '│hello             │',
    '└──────────────────┘',
  ]);
});

test('no pane covers the view line, even one placed at the top', () => {
  const frame = compose([pane({ h: 1, lines: ['strip'] })], 'line', { cols: 20, rows: 2 });
  assert.equal(frame[0], 'line');
  assert.equal(frame[1], '  strip');
});

test('the cursor shows on a strip as a mark and on a box as a heavy edge', () => {
  assert.equal(compose([pane({ h: 1, lines: ['strip'] })], '', { cols: 20, rows: 2 }, 'a')[1], '▸ strip');
  const frame = compose([pane()], '', { cols: 20, rows: 4 }, 'a');
  assert.equal(frame[1], `┏`.replace('┏', '┌') + '━'.repeat(18) + '┐');
  assert.equal(frame[3], '└' + '━'.repeat(18) + '┘');
  assert.equal(compose([pane()], '', { cols: 20, rows: 4 }, 'b')[1], '┌' + '─'.repeat(18) + '┐');
});

test('scroll moves the content, and stops with the last line at the bottom (D143)', () => {
  const lines = ['one', 'two', 'three', 'four'];
  const at = (scroll: number) => compose([pane({ h: 4, lines, scroll })], '', { cols: 20, rows: 5 }).slice(2, 4).map((r) => r.slice(1, 6));
  assert.deepEqual(at(0), ['one  ', 'two  ']);
  assert.deepEqual(at(1), ['two  ', 'three']);
  assert.deepEqual(at(2), ['three', 'four ']);
  assert.deepEqual(at(9), ['three', 'four '], 'a scroll past the end shows the last full page');
  const short = (scroll: number) => compose([pane({ h: 4, lines: ['only'], scroll })], '', { cols: 20, rows: 5 })[2]?.slice(1, 5);
  assert.equal(short(5), 'only', 'a pane that fits never scrolls');
});

test('nothing a pane carries can run over its border or another pane', () => {
  const long = 'x'.repeat(50);
  const frame = compose([pane({ lines: [long] }), pane({ id: 'b', x: 20, lines: ['neighbour'] })], '', { cols: 40, rows: 4 });
  assert.equal(frame[2], `│${'x'.repeat(17)}…││neighbour${' '.repeat(9)}│`);
  const strip = compose([pane({ h: 1, w: 10, lines: [long] }), pane({ id: 'b', h: 1, x: 10, w: 10, lines: ['next'] })], '', { cols: 20, rows: 2 });
  assert.equal(strip[1], `  ${'x'.repeat(7)}…  next`);
});

test('a frame is a grid of cells: wide characters take two and shift nothing', () => {
  const wide = '検証エージェント検証エージェント';
  const frame = compose(
    [pane({ w: 11, lines: [wide] }), pane({ id: 'b', x: 11, w: 9, lines: ['ok'] })],
    `${wide}${wide}`,
    { cols: 20, rows: 4 },
  );
  for (const row of frame) assert.ok(cells(row) <= 20, row);
  assert.equal(frame[0], '検証エージェント検…');
  assert.equal(frame[2], '│検証エー…││ok     │');
  assert.equal(cells((frame[2] as string).slice(0, (frame[2] as string).indexOf('││') + 1)), 11, 'the second pane starts at its own column');
});

test('a wide character cut by the right edge leaves a space, not half of itself', () => {
  // Every line is fitted before it's drawn, so only a placement past the viewport reaches the edge.
  const past = pane({ h: 1, x: 15, w: 20, lines: ['ab検検'] });
  assert.equal(compose([past], '', { cols: 20, rows: 2 })[1], `${' '.repeat(17)}ab`);
  assert.equal(compose([past], '', { cols: 21, rows: 2 })[1], `${' '.repeat(17)}ab検`);
  assert.equal(compose([], 'abc検', { cols: 4, rows: 1 })[0], 'abc…', 'the view line is fitted first');
  // Over another pane's text, the half that can't be drawn is blanked, not left showing what was there.
  const under = pane({ id: 'u', h: 1, x: 0, w: 21, lines: ['x'.repeat(19)] });
  assert.equal(compose([under, past], '', { cols: 20, rows: 2 })[1], `  ${'x'.repeat(13)}  ab`, 'and its own mark area covers the x below it');
});

test('writing over half a wide character blanks the other half', () => {
  // A strip overlapping the view line's row can't happen; a pane over a pane is the case that can.
  const under = pane({ h: 1, x: 0, w: 12, lines: ['検証検証検'] });
  const over = pane({ id: 'b', h: 1, x: 5, w: 6, lines: ['zz'] });
  const row = compose([under, over], '', { cols: 12, rows: 2 })[1] as string;
  assert.ok(cells(row) <= 12, row);
  assert.equal(row, '  検   zz 検');
});

test('a combining mark stays with its letter', () => {
  assert.equal(compose([], 'café ok', { cols: 20, rows: 1 })[0], 'café ok');
});

test('a control byte never reaches the frame, whichever path it took', () => {
  const evil = 'a\u001b[31mred\u0007\u202ebidi\u0000';
  const frame = compose([pane({ w: 40, lines: [evil] })], evil, { cols: 40, rows: 4 });
  for (const row of frame) for (const char of row) {
    const code = char.codePointAt(0) as number;
    assert.ok(!(code < 32 || (code >= 127 && code < 160) || code === 0x202e), `U+${code.toString(16)} in ${JSON.stringify(row)}`);
  }
});

test('the frame is the viewport, and nothing is drawn outside it', () => {
  const frame = compose([pane({ y: 5, lines: ['below'] }), pane({ id: 'b', x: 15, w: 20 })], 'line', { cols: 20, rows: 4 });
  assert.equal(frame.length, 4);
  for (const row of frame) assert.ok(cells(row) <= 20);
});

test('inner is what paint gets: a strip keeps two cells for its mark, a box loses its border', () => {
  assert.deepEqual(inner(pane({ h: 1, w: 80 })), { width: 78, rows: 1 });
  assert.deepEqual(inner(pane({ w: 40, h: 7 })), { width: 38, rows: 5 });
});

test('a row painted to its inside keeps every fact it chose, which the prototype cut off (D129)', () => {
  const layout = json<Layout>('default.layout.json');
  const sample = json<PaneView>('sample.view.json');
  const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null }, activity: { ...sample.activity, tally_estimated: false } };
  for (const w of [24, 40, 59, 60, 61, 72, 73, 80, 120]) {
    const placement = { id: 'a', tier: 'row', x: 0, y: 0, w, h: 1 };
    const lines = paint(applyLayout(layout, view, { theme_id: 't', sprite: { glyph: 'o' } }, { tier: 'row' }), inner(placement));
    const row = compose([{ ...placement, lines }], '', { cols: w, rows: 2 })[1] as string;
    assert.equal(row.trimEnd(), `  ${lines[0]}`.trimEnd(), `${w}: compose cut what paint fitted`);
    assert.ok(!row.endsWith('…'), `${w}: ${row}`);
  }
});

test('a tile with a row to spare puts the action under the tally, through compose (D130)', () => {
  const layout = json<Layout>('default.layout.json');
  const sample = json<PaneView>('sample.view.json');
  const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null }, activity: { ...sample.activity, tally_estimated: false, latest: 'Read a.ts', age_s: 42 } };
  const tree = applyLayout(layout, view, { theme_id: 't', sprite: { glyph: 'o' } }, { tier: 'tile' });
  const tall = { id: 'a', tier: 'tile', x: 0, y: 0, w: 36, h: 7 };
  const frame = compose([{ ...tall, lines: paint(tree, inner(tall)) }], '', { cols: 36, rows: 8 });
  assert.equal(frame[4], `│5 read · 1 written · +41 bash${' '.repeat(5)}│`);
  assert.equal(frame[5], `│› Read a.ts 42s${' '.repeat(19)}│`);
  const tight = { ...tall, h: 5 };
  const small = compose([{ ...tight, lines: paint(tree, inner(tight)) }], '', { cols: 36, rows: 6 });
  assert.equal(small[4], `│› Read a.ts 42s${' '.repeat(19)}│`, '34 inside, a 29-cell tally and 12 for the action do not fit');
});

test('the guess notice survives the clamp, on the frame itself (D114)', () => {
  const notices = [
    { kind: 'hooks', text: 'hooks not installed: waits and blocks unknown' },
    { kind: 'report', text: 'report unavailable: transcript gone' },
    { kind: 'bind', text: 'bound by guess: -Users-me-project-agent-pane' },
  ];
  for (const cols of [40, 60, 80]) {
    const line = viewLine({ session: 'abcdef0123456789', label: '-Users-me-project-agent-pane', running: 3, finished: 9, hidden: 4, replaying: false, notices }, cols);
    const top = compose([], line, { cols, rows: 1 })[0] as string;
    assert.ok(top.startsWith('abcdef01 '), `${cols}: ${top}`);
    assert.ok(top.includes('⚠ bound by'), `${cols}: ${top}`);
    assert.ok(cells(top) <= cols);
  }
});

test('a combining mark on the first letter of a write stays with it', () => {
  assert.equal(compose([], 'e\u0301x', { cols: 10, rows: 1 })[0], 'e\u0301x');
  const box = compose([pane({ x: 3, w: 10, lines: ['e\u0301x'] })], '', { cols: 20, rows: 4 });
  assert.equal(box[2], '   │e\u0301x      │');
});

test('a box with lines below it says how many on its bottom edge (D82)', () => {
  const lines = ['1', '2', '3', '4', '5'];
  const at = (more: Partial<PaintedPane>) => compose([pane({ h: 4, lines, ...more })], '', { cols: 20, rows: 5 })[4];
  assert.equal(at({ w: 20 }), `└${'─'.repeat(7)} ↓ 3 more ─┘`);
  assert.equal(at({ scroll: 2 }), `└${'─'.repeat(7)} ↓ 1 more ─┘`);
  assert.equal(at({ scroll: 3 }), `└${'─'.repeat(18)}┘`, 'nothing below, no mark');
  assert.equal(at({ lines: ['1', '2'] }), `└${'─'.repeat(18)}┘`, 'all shown, no mark');
  assert.equal(compose([pane({ h: 4, w: 7, lines })], '', { cols: 20, rows: 5 })[4], '└─ ↓ ─┘', 'too narrow for the count');
  assert.equal(compose([pane({ h: 4, w: 6, lines })], '', { cols: 20, rows: 5 })[4], '└────┘', 'too narrow for the mark');
  assert.equal(compose([pane({ h: 4, lines })], '', { cols: 20, rows: 5 }, 'a')[4], `└${'━'.repeat(7)} ↓ 3 more ━┘`, 'in the cursor’s edge');
});
