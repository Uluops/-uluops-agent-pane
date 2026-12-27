import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interact, keys, type Action, unfinishedAt } from '../src/interact.js';

const ids = ['a', 'b', 'c'];
const shape = { lines: 10, page: 4 };

test('next and prev walk the cursor and wrap both ways', () => {
  let ui = { cursor: 'a' };
  const seen: string[] = [];
  for (const key of ['next', 'next', 'next', 'prev'] as Action[]) {
    ui = interact(ui, key, ids) as { cursor: string };
    seen.push(ui.cursor);
  }
  assert.deepEqual(seen, ['b', 'c', 'a', 'c']);
  assert.equal(interact({ cursor: 'a' }, 'prev', ids).cursor, 'c');
});

test('open selects the cursor’s pane at its top; close returns to the grid', () => {
  const opened = interact({ cursor: 'b', scroll: 5 }, 'open', ids);
  assert.deepEqual(opened, { cursor: 'b', selected: 'b', scroll: 0 });
  assert.deepEqual(interact(opened, 'close', ids), { cursor: 'b', selected: null, scroll: 0 });
  assert.equal(interact({ cursor: 'gone' }, 'open', ids).selected, 'a', 'a vanished cursor falls back to the first');
});

test('in the grid, next moves only the cursor', () => {
  assert.deepEqual(interact({ cursor: 'a', scroll: 3 }, 'next', ids), { cursor: 'b', scroll: 3 });
});

test('in an open pane, next moves the open pane, from the open pane, and starts it at the top', () => {
  const wide = ['a', 'b', 'c', 'd', 'e'];
  const opened = { cursor: 'b', selected: 'b', scroll: 3 };
  assert.deepEqual(interact(opened, 'next', wide, shape), { cursor: 'c', selected: 'c', scroll: 0 });
  assert.deepEqual(interact(opened, 'prev', wide, shape), { cursor: 'a', selected: 'a', scroll: 0 });
  assert.equal(interact({ cursor: 'a', selected: 'c' }, 'next', wide, shape).selected, 'd', 'from the open pane, not the cursor');
  assert.equal(interact({ cursor: 'z', selected: 'z', scroll: 2 }, 'next', wide, shape).selected, 'b', 'a vanished open pane recovers');
});

test('scroll is clamped by the painted line count, a page at a time', () => {
  const cases: [string, number, Action, object | undefined, number][] = [
    ['up at the top', 0, 'up', shape, 0],
    ['down', 2, 'down', shape, 3],
    // D143: ten lines in a page of four stop at 6, the last line on the bottom row. The prototype stopped at 9.
    ['down at the last page', 6, 'down', shape, 6],
    ['down past it (a resize)', 40, 'down', shape, 6],
    ['down with no count', 0, 'down', undefined, 0],
    ['down in a one-line pane', 0, 'down', { lines: 1, page: 4 }, 0],
    ['a page down', 0, 'page_down', shape, 4],
    ['a page down near the end', 5, 'page_down', shape, 6],
    ['a pane that fits never scrolls', 0, 'page_down', { lines: 3, page: 4 }, 0],
    ['a page up', 6, 'page_up', shape, 2],
    ['a page up near the top', 2, 'page_up', shape, 0],
    ['a page of no lines is one', 0, 'page_down', { lines: 10, page: 0 }, 1],
    ['no page given is one line', 9, 'down', { lines: 10 }, 9],
  ];
  for (const [name, scroll, key, view, want] of cases) assert.equal(interact({ scroll }, key, ids, view as never).scroll, want, name);
});

test('with no panes, nothing moves or opens, and nothing throws', () => {
  for (const key of ['next', 'prev', 'open'] as Action[]) assert.deepEqual(interact({ cursor: null }, key, []), { cursor: null });
  assert.deepEqual(interact({ selected: 'a', scroll: 2 }, 'close', []), { selected: null, scroll: 0 });
});

test('keys: each key read whole, in order', () => {
  assert.deepEqual(keys('\u001b[C\u001b[D\u001bOC\u001bOD'), ['next', 'prev', 'next', 'prev']);
  assert.deepEqual(keys('\u001b[A\u001b[B\u001bOA\u001bOB'), ['up', 'down', 'up', 'down']);
  assert.deepEqual(keys('\u001b[5~\u001b[6~ '), ['page_up', 'page_down', 'page_down']);
  assert.deepEqual(keys('\r\n'), ['open', 'open']);
  assert.deepEqual(keys('q'), ['quit']);
  assert.deepEqual(keys('h'), ['hooks'], 'D314: h is the first-run install');
  assert.deepEqual(keys('hh'), [], 'review run #45: two at once is not a key press');
  assert.deepEqual(keys('ship it\r'), ['page_down', 'open'], 'an h in pasted text does nothing; the rest still acts (the space is page down)');
  assert.deepEqual(keys('\u001b[Ah'), ['up'], 'nor an h riding with another sequence');
  assert.deepEqual(keys('H'), [], 'H is not: a caps-lock press installs nothing');
  assert.deepEqual(keys('Q\u0003'), ['quit', 'quit']);
});

test('ship run #77: a chunk that ends inside a sequence says where', () => {
  for (const cut of ['\u001b', '\u001bO', '\u001b[', '\u001b[<65;1', '\u001b[M', '\u001b[M q']) assert.equal(unfinishedAt(`q${cut}`), 1, JSON.stringify(cut));
  for (const whole of ['', 'q', '\u001b[A', '\u001bOA', '\u001b[<65;1;1M', '\u001b[M q!', '\u001bq', `\u001b[${'1'.repeat(65)}`]) assert.equal(unfinishedAt(whole), whole.length, JSON.stringify(whole));
});

test('keys: esc alone or before another esc closes; before anything else it is an alt chord, skipped', () => {
  assert.deepEqual(keys('\u001b'), ['close']);
  assert.deepEqual(keys('\u001b\u001b'), ['close', 'close']);
  assert.deepEqual(keys('\u001b\u001b[C'), ['close', 'next']);
  assert.deepEqual(keys('\u001bq'), [], 'alt-q is not a quit');
  assert.deepEqual(keys('\u001bqq'), ['quit']);
});

test('keys: an unknown sequence is one key, and its bytes never read as others', () => {
  assert.deepEqual(keys('\u001b[1;5q'), [], 'its final byte is q, and it is not a quit');
  assert.deepEqual(keys('\u001b[200~q\u001b[201~'), ['quit'], 'bracketed paste markers are skipped; the pasted q is a key');
  assert.deepEqual(keys('\u001b[1;5C\u001b[C'), ['next'], 'ctrl-right is not right');
  assert.deepEqual(keys('\u001b[12'), [], 'a cut sequence runs to the chunk’s end');
  assert.deepEqual(keys('\u001bO'), [], 'a cut SS3');
  assert.deepEqual(keys('xyz\t'), []);
});

// D177: the wheel, as mouse reporting sends it. Probed 2026-11-13 (iTerm2; tmux, mouse off and on).
const sgr = (button: number, end = 'M') => `\u001b[<${button};40;12${end}`;

test('keys: a wheel turn is a line up or down, one per report, a modifier held or not', () => {
  assert.deepEqual(keys(sgr(64) + sgr(65)), ['up', 'down']);
  assert.deepEqual(keys(sgr(65).repeat(5)), Array<string>(5).fill('down'), 'a trackpad flick is as many lines as it reports');
  assert.deepEqual(keys(sgr(64 + 4) + sgr(65 + 8) + sgr(64 + 16) + sgr(65 + 28)), ['up', 'down', 'up', 'down'], 'shift, meta, ctrl');
  assert.deepEqual(keys(`${sgr(65)}q`), ['down', 'quit'], 'a key after it is read as one');
});

test('keys: a click, a release, a drag or a sideways wheel does nothing, and never reads as a key', () => {
  assert.deepEqual(keys(sgr(0) + sgr(0, 'm') + sgr(2) + sgr(32) + sgr(96) + sgr(66) + sgr(67) + sgr(64, 'm')), []);
  // The SGR form's digits can't be keys, but the old form's raw bytes can: x = 81 is `q`.
  assert.deepEqual(keys('\u001b[M qq'), [], 'an old-form click at column 81 does not quit');
  assert.deepEqual(keys('\u001b[M`!!\u001b[Ma!!'), ['up', 'down'], 'and its wheel scrolls');
  assert.deepEqual(keys('\u001b[M qqq'), ['quit'], 'a q after the report is a q');
  assert.deepEqual(keys('\u001b[M '), [], 'cut short, nothing');
});

test('D314: h leaves the cursor, an open pane, its scroll and the key as they were', () => {
  const ui = { cursor: 'b', selected: 'b', scroll: 3, key: true };
  assert.deepEqual(interact(ui, 'hooks', ['a', 'b'], { lines: 20, page: 5 }), ui);
});
