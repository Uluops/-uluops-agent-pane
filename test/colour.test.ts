// The style channel (U13b, recorder spec §7.2-§7.3): `paintStyled` marks each pane's state cell,
// `composeCanvas` carries the mark cell by cell and then settles every other cell in a pane into a role
// with the pane's paint, and the painter colours it. These check the state lands on the state cell and
// nowhere else, and what the pass gives every other cell.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type HeaderNode, type Layout } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { composeCanvas, compose, type PaintedPane } from '../src/compose.js';
import type { Signal } from '../src/derive.js';
import { lookOf } from '../src/frame.js';
import { paint, paintStyled } from '../src/paint.js';
import type { PaneView } from '../src/project.js';
import type { Theme } from '../src/resolve.js';
import type { CellMark, Mark } from '../src/style.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const sample = json<PaneView>('sample.view.json');
const plain: Theme = { theme_id: 'plain', sprite: { glyph: 'o' } };
const SIGNALS: Signal[] = ['working', 'long_tool', 'done', 'blocked', 'stalled', 'error'];
const TIERS = layout.tiers.map((tier) => tier.id);
const TONE: Record<Signal, string> = { working: 'neutral', long_tool: 'neutral', done: 'neutral', blocked: 'attention', stalled: 'warn', error: 'alert' };

const viewOf = (signal: Signal, name = 'software-architecture-expert-validator'): PaneView => ({
  ...sample,
  identity: { ...sample.identity, name },
  status: { ...sample.status, signal, error_kind: signal === 'error' ? 'api_error' : null, stop: null },
});

/** The text in cells `at` to `at + n` of a line. */
function slice(text: string, at: number, n: number): string {
  let used = 0;
  let out = '';
  for (const char of text) {
    const size = cells(char);
    if (used >= at && used + size <= at + n) out += char;
    used += size;
  }
  return out;
}

test('every pane marks exactly one state cell, in its tone, at every tier and width; every other span is a role or a sprite cell', () => {
  let checked = 0;
  for (const signal of SIGNALS) {
    for (const tier of TIERS) {
      const tree = applyLayout(layout, viewOf(signal), plain, { tier, ordinal: 2 });
      const { status } = tree.regions[0] as HeaderNode;
      const word = tier === 'row' ? status.word : status.word.toUpperCase();
      const whole = [status.glyph, word, status.age].filter((part) => part !== null).join(' ');
      for (let width = 4; width <= 120; width += 1) {
        const lines = paintStyled(tree, { width, rows: 30 });
        assert.deepEqual(
          lines.map((line) => line.text),
          paint(tree, { width, rows: 30 }),
          'the text is paint’s',
        );
        const spans = lines.flatMap((line) => line.spans.map((span) => ({ line, span })));
        // Role spans arrive with P-d2a (recorder spec §7.6), sprite cells with U20a-2 (one cell each, a half set); none is a state.
        for (const { span } of spans) {
          if ('state' in span.mark) continue;
          if ('halves' in span.mark) assert.ok(span.cells === 1 && (span.mark.halves.top !== null || span.mark.halves.bottom !== null), `${signal} ${tier} ${width}: a sprite cell`);
          else assert.ok(span.mark.role === 'accent' || span.mark.role === 'muted', `${signal} ${tier} ${width}: a role`);
        }
        for (const line of lines) {
          const taken = new Set<number>();
          for (const span of line.spans) {
            const where = `${signal} ${tier} ${width}: ${JSON.stringify(line.text)}`;
            assert.ok(span.at >= 0 && span.cells > 0 && span.at + span.cells <= cells(line.text), `${where}: a span inside its line`);
            for (let x = span.at; x < span.at + span.cells; x += 1) {
              assert.ok(!taken.has(x), `${where}: cell ${x} in one span only`);
              taken.add(x);
            }
            if (!('state' in span.mark)) assert.ok(!slice(line.text, span.at, span.cells).includes('…'), `${where}: a cut mark takes no role`);
          }
        }
        const marked = spans.filter(({ span }) => 'state' in span.mark);
        assert.equal(marked.length, 1, `${signal} ${tier} ${width}: one state cell`);
        const { line, span } = marked[0] as (typeof marked)[number];
        assert.deepEqual(span.mark, { state: TONE[signal] });
        assert.ok(span.at >= 0 && span.at + span.cells <= cells(line.text), `${signal} ${tier} ${width}: inside the line`);
        const text = slice(line.text, span.at, span.cells);
        assert.ok(!text.includes('…'), `${signal} ${tier} ${width}: the cut mark is never state`);
        if (width >= 24) assert.ok(text === whole || text === `${status.glyph} ${word}`, `${signal} ${tier} ${width}: ${JSON.stringify(text)}`);
        checked += 1;
      }
    }
  }
  assert.equal(checked, SIGNALS.length * TIERS.length * 117);
});

// With a theme's voice: its captions are the theme's, and only they can be cut to fit (§6.3), so a cut
// inside a paint function is reached only here (run #31, code-auditor: the plain sweep never cut one).
test('under each worked theme\'s voice, no role lands on a cut\'s …, and every span is inside its line, once per cell', () => {
  let checked = 0;
  for (const name of ['socrates', 'nietzsche', 'confucius', 'rams']) {
    const theme = json<Theme>(`${name}.theme.json`);
    for (const view of [sample, viewOf('working')]) {
      for (const tier of TIERS) {
        const tree = applyLayout(layout, view, theme, { tier, ordinal: 2 });
        for (let width = 8; width <= 200; width += 1) {
          for (const line of paintStyled(tree, { width, rows: 60 }, lookOf(theme))) {
            const taken = new Set<number>();
            for (const span of line.spans) {
              const where = `${name} ${tier} ${width}: ${JSON.stringify(line.text)}`;
              assert.ok(span.at >= 0 && span.cells > 0 && span.at + span.cells <= cells(line.text), `${where}: inside its line`);
              for (let x = span.at; x < span.at + span.cells; x += 1) {
                assert.ok(!taken.has(x), `${where}: cell ${x} in one span only`);
                taken.add(x);
              }
              if (!('state' in span.mark)) assert.ok(!slice(line.text, span.at, span.cells).includes('…'), `${where}: a cut mark takes no role`);
            }
          }
          checked += 1;
        }
      }
    }
  }
  assert.equal(checked, 4 * 2 * TIERS.length * 193);
});

test('a wide title moves the state cell by cells, not characters', () => {
  const tree = applyLayout(layout, viewOf('blocked', '検証エージェント'), plain, { tier: 'row' });
  const [line] = paintStyled(tree, { width: 80 });
  const span = line?.spans.find((s) => 'state' in s.mark);
  assert.ok(line !== undefined && span !== undefined);
  // `o ` and eight wide characters, then the gap: 2 + 16 + 2 cells, where a count of characters says 12.
  assert.equal(span.at, 20);
  assert.ok(slice(line.text, span.at, span.cells).startsWith('⏸ BLOCKED'));
});

const N: Mark = { state: 'neutral' };
const A: Mark = { state: 'alert' };
const pane = (more: Partial<PaintedPane> = {}): PaintedPane => ({ id: 'a', tier: 'tile', x: 0, y: 0, w: 12, h: 3, lines: ['ab cd'], ...more });
/** A row's marks as letters: a state's first letter in lower case, a settled role in capitals (`I`nk,
 *  `M`uted, `C`ursor, `A`ccent), `.` for none. */
const ROLE_LETTER: Record<string, string> = { ink: 'I', muted: 'M', cursor: 'C', accent: 'A' };
const marksOf = (row: readonly (CellMark | null)[] | undefined) =>
  (row ?? []).map((mark) => (mark === null ? '.' : 'state' in mark ? mark.state[0] : 'emphasis' in mark ? 'B' : 'halves' in mark ? 'P' : (ROLE_LETTER[mark.role] ?? '?')));

test('a box carries its state marks inside its border; the pass gives the border its role and the rest ink', () => {
  const canvas = composeCanvas([pane({ spans: [[{ at: 3, cells: 2, mark: N }]] })], '', { cols: 12, rows: 4 });
  assert.equal(canvas.chars[2]?.join(''), '│ab cd     │');
  assert.deepEqual(marksOf(canvas.marks[2]).join(''), 'MIIInnIIIIIM');
  assert.equal(marksOf(canvas.marks[1]).join(''), 'MMMMMMMMMMMM', 'not the cursor: the border is muted');
  assert.equal(marksOf(canvas.marks[3]).join(''), 'MMMMMMMMMMMM');
  assert.ok(canvas.marks[0]?.every((mark) => mark === null), 'the view line is outside every pane');
});

test('a strip shifts its marks past the cursor mark', () => {
  const canvas = composeCanvas([pane({ h: 1, spans: [[{ at: 0, cells: 2, mark: A }]] })], '', { cols: 12, rows: 2 }, 'a');
  assert.equal(canvas.chars[1]?.join('').trimEnd(), '▸ ab cd');
  assert.equal(marksOf(canvas.marks[1]).join(''), 'CIaaIIIIIIII', '▸ is the cursor, by position');
});

test('a scrolled pane marks the line that is shown', () => {
  const canvas = composeCanvas([pane({ h: 3, lines: ['one', 'two'], scroll: 1, spans: [[{ at: 0, cells: 3, mark: A }], [{ at: 0, cells: 1, mark: N }]] })], '', { cols: 12, rows: 4 });
  assert.equal(canvas.chars[2]?.join('').slice(0, 4), '│two');
  assert.equal(marksOf(canvas.marks[2]).join('').slice(0, 4), 'MnII');
});

test('a line cut by compose never marks its ellipsis', () => {
  const canvas = composeCanvas([pane({ w: 7, lines: ['abcdefgh'], spans: [[{ at: 2, cells: 6, mark: N }]] })], '', { cols: 12, rows: 4 });
  assert.equal(canvas.chars[2]?.join('').slice(0, 7), '│abcd…│');
  assert.equal(marksOf(canvas.marks[2]).join('').slice(0, 7), 'MIInnIM', 'the … takes ink, never a role');
});

test('a wide character half overwritten leaves its other half blank and unmarked', () => {
  const under = pane({ lines: ['検x'], spans: [[{ at: 0, cells: 3, mark: N }]] });
  // A second box whose left border lands on the right half of `検`.
  const over = pane({ id: 'b', x: 2, w: 6, lines: [''] });
  const canvas = composeCanvas([under, over], '', { cols: 12, rows: 4 });
  assert.equal(canvas.chars[2]?.[1], ' ');
  assert.equal(canvas.marks[2]?.[1], null);
  assert.equal(canvas.chars[2]?.[2], '│');
  assert.equal(marksOf(canvas.marks[2])[2], 'M', 'the second box\'s border, settled by its own pass');
});

test('compose’s text is the canvas’s, marked or not', () => {
  const panes = [pane({ spans: [[{ at: 0, cells: 5, mark: N }]] }), pane({ id: 'b', y: 3, h: 1, lines: ['strip'], spans: [[{ at: 0, cells: 5, mark: A }]] })];
  const viewport = { cols: 14, rows: 5 };
  assert.deepEqual(
    composeCanvas(panes, 'top', viewport).chars.map((row) => row.join('').trimEnd()),
    compose(panes, 'top', viewport),
  );
});
