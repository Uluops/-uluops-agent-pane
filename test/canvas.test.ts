// The canvas (recorder spec §7.2-§7.5, P-d1b): each pane's cells settled into a role and the pane's
// paint, the open pane on its theme's ground, every other pane on the terminal's, and the painter's
// colours per depth. Checks e1, e2, e3, e5's drawn half and e8. Frames are built from canned events
// through `frame`, so a theme binds by profile through `resolve` as it does in `follow`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Layout } from '../src/apply_layout.js';
import { composeCanvas, textOf, type Canvas, type PaintedPane } from '../src/compose.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, type Frame } from '../src/frame.js';
import type { Ui } from '../src/interact.js';
import type { PaneEvent } from '../src/normalize.js';
import type { Theme } from '../src/resolve.js';
import { GREY, paletteOf, RESET, screenRows, sgr, STATE_STYLE, styleOf, type CellMark, type Depth, type HeaderSpan, type PaneMark, type PanePaint, type Palette, type SpriteMark } from '../src/style.js';
import { ARCHETYPES } from '../src/tty.js';

const DEPTHS = ['truecolor', 'ansi256', 'ansi16'] as const;
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../test/fixtures/${name}.theme.json`, import.meta.url), 'utf8')) as Theme;
const THEMES = Object.fromEntries(['confucius', 'rams', 'socrates', 'nietzsche'].map((name) => [name, fixture(name)])) as Record<string, Theme>;
const profileOf = (theme: Theme) => (theme.agent?.profile ?? '') as string;
const paletteFor = (theme: Theme) => paletteOf(theme) as Palette;

const T0 = 1_800_000_000_000;
const HEALTH = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const STATUS = { session: 's', label: 'canvas', replaying: false, notices: [], keys: false };

/** A canned run: each agent spawned bound to a profile (or none), reading a file, some finished. */
function run(agents: readonly { readonly id: string; readonly profile?: string; readonly done?: boolean }[]): PaneEvent[] {
  let n = 0;
  const at = (dt: number, agent: string, type: string, data: Record<string, unknown>): PaneEvent => ({
    spec: 'agent-pane-event/0.3',
    event_id: `e${(n += 1)}`,
    t_ms: T0 + dt,
    session_id: 's',
    agent_instance_id: agent,
    type,
    data,
  });
  return agents.flatMap(({ id, profile, done }, k) => [
    at(k, id, 'agent_spawned', { agent: { name: `agent-${id}`, agent_type: 'analyst', ...(profile === undefined ? {} : { profile }) }, task_summary: `Task ${id}` }),
    at(100 + k, id, 'tool_call', { call_id: `${id}1`, tool: 'Read', phase: 'start' }),
    at(110 + k, id, 'file_touched', { path: `src/${id}.ts`, op: 'read' }),
    at(200 + k, id, 'tool_call', { call_id: `${id}1`, tool: 'Read', phase: 'end' }),
    at(300 + k, id, 'token_delta', { input: 4000, cache_creation: 1000, cache_read: 2000, output: 300, accuracy: 'exact' }),
    ...(done === true ? [at(500 + k, id, 'agent_done', {})] : []),
  ]);
}

function frameOf(
  agents: readonly { readonly id: string; readonly profile?: string; readonly done?: boolean }[],
  themes: readonly Theme[],
  ui: Ui = {},
  viewport = { cols: 120, rows: 40 },
  layout: Layout = DEFAULT_LAYOUT,
): Frame {
  const facts = foldAll(NO_FACTS, run(agents));
  const looks = { layout, themes: themes.map((theme) => ({ source: 'user' as const, theme })), archetypes: ARCHETYPES };
  return frame(facts, HEALTH, T0 + 3000, viewport, ui, STATUS, looks);
}

/** Every cell of a placed pane's rectangle, with its character and mark. The canvas's row 0 is the view line. */
function cellsOf(f: Frame, id: string): { x: number; y: number; char: string; mark: CellMark | null }[] {
  const p = f.plan.placements.find((placement) => placement.id === id);
  assert.ok(p !== undefined, `pane ${id} is placed`);
  const out = [];
  for (let y = p.y + 1; y < p.y + 1 + p.h; y += 1) {
    for (let x = p.x; x < p.x + p.w; x += 1) out.push({ x, y, char: f.canvas.chars[y]?.[x] ?? '', mark: f.canvas.marks[y]?.[x] ?? null });
  }
  return out;
}

const isState = (mark: CellMark | null) => mark !== null && 'state' in mark;
const paneMark = (mark: CellMark | null): PaneMark => {
  assert.ok(mark !== null && 'paint' in mark && 'role' in mark, `a settled pane mark: ${JSON.stringify(mark)}`);
  return mark;
};
/** A settled cell in a pane: a role's mark, or a sprite cell's (U20a-2), each with its pane's paint. */
const settled = (mark: CellMark | null): PaneMark | SpriteMark => {
  assert.ok(mark !== null && 'paint' in mark, `a settled cell: ${JSON.stringify(mark)}`);
  return mark;
};
/** A sprite cell whose halves take two roles draws the lower one behind the upper (U20a-2): its background is
 *  that role's colour, not a ground, which `sprite.test.ts` checks. Every other cell's background is the ground's. */
const split = (mark: CellMark | null) => mark !== null && 'halves' in mark && mark.halves.top !== null && mark.halves.bottom !== null && mark.halves.top !== mark.halves.bottom;
const LINES = new Set(['─', '━', '│', '┌', '┐', '└', '┘']);
/** The line characters on a pane's border, as `compose` draws them. */
function borderOf(f: Frame, id: string) {
  const p = f.plan.placements.find((placement) => placement.id === id);
  assert.ok(p !== undefined);
  return cellsOf(f, id).filter(({ x, y, char }) => (y === p.y + 1 || y === p.y + p.h || x === p.x || x === p.x + p.w - 1) && LINES.has(char));
}

const ESC_SGR = /\u001b\[[0-9;]*m/g;
const strip = (row: string) => row.replace(ESC_SGR, '');

// e1 (D251). No colour, no change.

test('e1: at none the screen is the canvas text, and at every depth the only escapes are sgr\'s', () => {
  const frames = [
    frameOf([{ id: 'a', profile: 'socrates' }], [THEMES['socrates'] as Theme]),
    frameOf(Object.keys(THEMES).map((name) => ({ id: name, profile: profileOf(THEMES[name] as Theme) })), Object.values(THEMES)),
  ];
  for (const f of frames) {
    assert.deepEqual(screenRows(f.canvas, 'none'), textOf(f.canvas));
    for (const depth of DEPTHS) {
      const allowed = new Set([RESET, ...f.canvas.marks.flat().flatMap((mark) => (mark === null ? [] : [sgr(styleOf(mark, depth), depth)]))]);
      const rows = screenRows(f.canvas, depth);
      for (const row of rows) for (const code of row.match(/\u001b\[[0-9;?]*[ -/]*[@-~]/g) ?? []) assert.ok(allowed.has(code), `${depth}: ${JSON.stringify(code)}`);
      // Uncoloured, the rows are the text.
      assert.deepEqual(rows.map((row) => strip(row).trimEnd()), textOf(f.canvas));
    }
  }
});

// e2 (D235, D238, D263). The ground.

test('e2: an open Socrates pane, a lone agent, stands on its ground at every depth but for the state cell', () => {
  const socrates = THEMES['socrates'] as Theme;
  const f = frameOf([{ id: 'a', profile: 'socrates' }], [socrates]);
  const palette = paletteFor(socrates);
  const cells = cellsOf(f, 'a');
  assert.ok(cells.some(({ mark }) => isState(mark)), 'the state cell is there');
  for (const depth of DEPTHS) {
    for (const { x, y, mark } of cells.filter(({ mark }) => !isState(mark) && !split(mark))) {
      assert.deepEqual(styleOf(settled(mark), depth).bg, palette.ground, `${depth} at ${x},${y}`);
    }
  }
  // One paint for the whole rectangle, read from the theme, grounded.
  const paints = new Set(cells.filter(({ mark }) => !isState(mark)).map(({ mark }) => settled(mark).paint));
  assert.equal(paints.size, 1);
  const [paint] = [...paints] as [PanePaint];
  assert.equal(paint.grounded, true);
  assert.deepEqual(paint.palette, palette);
});

test('e2: after the pass every cell of a pane is the state or a pane mark with its paint, a role span included', () => {
  const paint: PanePaint = { palette: paletteFor(THEMES['socrates'] as Theme), grounded: true };
  const pane: PaintedPane = {
    id: 'a', tier: 'tile', x: 0, y: 0, w: 12, h: 3, lines: ['ab cd ef'], paint,
    spans: [[{ at: 0, cells: 2, mark: { role: 'accent' } }, { at: 3, cells: 2, mark: { role: 'muted' } }, { at: 6, cells: 2, mark: { state: 'neutral' } }]],
  };
  const canvas = composeCanvas([pane], '', { cols: 12, rows: 4 });
  const roles = (canvas.marks[2] ?? []).map((mark) => (mark === null ? '.' : 'state' in mark ? 's' : 'emphasis' in mark ? 'b' : 'halves' in mark ? 'p' : mark.role[0]));
  assert.equal(roles.join(''), 'maaimmissiim', 'border muted, accent and muted spans kept as roles, the state left, the rest ink');
  for (let y = 1; y <= 3; y += 1) {
    for (const mark of canvas.marks[y] ?? []) if (mark !== null && !('state' in mark)) assert.equal('paint' in mark ? mark.paint : undefined, paint);
  }
});

test('e2: no grid pane carries a ground, and a host surface draws none', () => {
  const grid = frameOf(Object.keys(THEMES).map((name) => ({ id: name, profile: profileOf(THEMES[name] as Theme) })), Object.values(THEMES));
  assert.equal(grid.plan.placements.length, 4);
  assert.ok(grid.plan.placements.every((p) => p.scroll === undefined), 'nothing is open');
  for (const depth of DEPTHS) {
    for (const mark of grid.canvas.marks.flat()) if (mark !== null && !isState(mark) && !split(mark)) assert.equal(styleOf(mark, depth).bg, undefined, depth);
  }
  // A hand-built host layout: no user path reaches it yet (§7.5), so this is the read's one check.
  const host = frameOf([{ id: 'a', profile: 'socrates' }], [THEMES['socrates'] as Theme], {}, { cols: 120, rows: 40 }, { ...DEFAULT_LAYOUT, surface: 'host' });
  for (const { mark } of cellsOf(host, 'a').filter(({ mark }) => !isState(mark) && !split(mark))) {
    assert.equal(settled(mark).paint.grounded, false);
    for (const depth of DEPTHS) assert.equal(styleOf(settled(mark), depth).bg, undefined);
  }
});

test('e2: a light theme\'s open pane draws no ground (D238)', () => {
  for (const name of ['confucius', 'rams']) {
    const f = frameOf([{ id: 'a', profile: profileOf(THEMES[name] as Theme) }], [THEMES[name] as Theme]);
    for (const { mark } of cellsOf(f, 'a').filter(({ mark }) => !isState(mark) && !split(mark))) {
      for (const depth of DEPTHS) assert.equal(styleOf(settled(mark), depth).bg, undefined, `${name} ${depth}`);
    }
  }
});

test('e2: a one-row open pane stands on its ground, and its trailing ground survives screenRows (D263)', () => {
  const socrates = THEMES['socrates'] as Theme;
  const f = frameOf([{ id: 'a', profile: 'socrates' }], [socrates], {}, { cols: 60, rows: 2 });
  const [open] = f.plan.placements;
  assert.ok(open !== undefined && open.h === 1 && open.scroll !== undefined, 'a two-row terminal draws the open pane as a row');
  const ground = paletteFor(socrates).ground;
  for (const { mark } of cellsOf(f, 'a').filter(({ mark }) => !isState(mark) && !split(mark))) assert.deepEqual(styleOf(settled(mark), 'truecolor').bg, ground);
  // That row fills its width, so the trailing blanks are read on a short grounded row: they carry the
  // ground, so `screenRows` keeps them where `textOf` trims them.
  const short = composeCanvas([{ id: 'r', tier: 'focus', x: 0, y: 0, w: 20, h: 1, lines: ['ab'], scroll: 0, paint: { palette: paletteFor(socrates), grounded: true } }], '', { cols: 20, rows: 2 });
  assert.equal(textOf(short)[1], '  ab');
  const row = screenRows(short, 'truecolor')[1] ?? '';
  assert.equal(strip(row), '  ab'.padEnd(20));
  assert.ok(row.endsWith(RESET), 'and the line still ends plain');
});

// e3 (D236, D250, D252) and e5's drawn half (D243).

test('e3: the cursor pane\'s border lines take cursor, every other pane\'s muted', () => {
  const ids = Object.keys(THEMES);
  const f = frameOf(ids.map((name) => ({ id: name, profile: profileOf(THEMES[name] as Theme) })), Object.values(THEMES), { cursor: 'socrates' });
  assert.equal(f.cursor, 'socrates');
  for (const id of ids) {
    const border = borderOf(f, id);
    assert.ok(border.length > 0);
    for (const { mark } of border) assert.equal(paneMark(mark).role, id === 'socrates' ? 'cursor' : 'muted', id);
  }
});

test('e3: with no cursor set, the first drawn pane carries the cursor border (§7.5)', () => {
  const ids = Object.keys(THEMES);
  const f = frameOf(ids.map((name) => ({ id: name, profile: profileOf(THEMES[name] as Theme) })), Object.values(THEMES));
  const first = f.plan.placements[0]?.id as string;
  assert.equal(f.cursor, first);
  assert.ok(borderOf(f, first).every(({ mark }) => paneMark(mark).role === 'cursor'));
});

test('e3: text in a border takes ink: a grounded pane\'s ↓ N more, and an axis\'s labels between its line cells', () => {
  const paint: PanePaint = { palette: paletteFor(THEMES['socrates'] as Theme), grounded: true };
  const more: PaintedPane = { id: 'a', tier: 'focus', x: 0, y: 0, w: 20, h: 3, lines: ['1', '2', '3', '4'], scroll: 0, paint };
  const canvas = composeCanvas([more], '', { cols: 20, rows: 4 }, 'a');
  const bottom = canvas.chars[3]?.join('') ?? '';
  assert.match(bottom, /↓ 3 more/);
  bottom.split('').forEach((char, x) => {
    const mark = paneMark(canvas.marks[3]?.[x] ?? null);
    assert.equal(mark.role, LINES.has(char) ? 'cursor' : 'ink', `${x}: ${JSON.stringify(char)}`);
  });
  // A card's axis in its bottom border: its blanks become line characters, its labels stay text.
  const axis: PaintedPane = { id: 'b', tier: 'card', x: 0, y: 0, w: 14, h: 3, lines: ['x'], bottom: '4m    now   ', paint: { palette: null, grounded: false } };
  const drawn = composeCanvas([axis], '', { cols: 14, rows: 4 });
  const edge = drawn.chars[3]?.join('') ?? '';
  assert.equal(edge, '└4m────now───┘');
  edge.split('').forEach((char, x) => assert.equal(paneMark(drawn.marks[3]?.[x] ?? null).role, LINES.has(char) ? 'muted' : 'ink', `${x}: ${char}`));
});

test('e3, e5: a selected border draws the accent where it is kept and grey where it drops (D243)', () => {
  const border = (name: string, depth: Exclude<Depth, 'none'>) => {
    const theme = THEMES[name] as Theme;
    const others = Object.keys(THEMES).filter((n) => n !== name);
    const f = frameOf([name, ...others].map((n) => ({ id: n, profile: profileOf(THEMES[n] as Theme) })), Object.values(THEMES), { cursor: name });
    const fgs = new Set(borderOf(f, name).map(({ mark }) => JSON.stringify(styleOf(paneMark(mark), depth).fg ?? null)));
    assert.equal(fgs.size, 1, `${name} ${depth}: one colour round the border`);
    return { fg: (JSON.parse([...fgs][0] as string) ?? undefined) as unknown, accent: paletteFor(theme).accent };
  };
  // Confucius: grey at truecolor (2.6:1), its accent at 256 (3.7:1), and at 16 colours (1.8:1), where
  // there is no grey (D262), the terminal's own text colour.
  assert.deepEqual(border('confucius', 'truecolor').fg, GREY);
  assert.equal(border('confucius', 'ansi16').fg, undefined);
  const kept = border('confucius', 'ansi256');
  assert.deepEqual(kept.fg, kept.accent);
  // Rams: dropped at 16 colours only, where it is the terminal's text colour. Nietzsche: its accent everywhere.
  assert.equal(border('rams', 'ansi16').fg, undefined);
  for (const depth of ['truecolor', 'ansi256'] as const) assert.deepEqual(border('rams', depth).fg, border('rams', depth).accent, depth);
  for (const depth of DEPTHS) assert.deepEqual(border('nietzsche', depth).fg, border('nietzsche', depth).accent, depth);
});

test('e5: an accent that clears its own ground but not the terminal\'s keeps it open and drops it in a grid', () => {
  const dark: Theme = {
    ...(THEMES['socrates'] as Theme),
    theme_id: 'dim',
    agent: { profile: 'dim' },
    palette: {
      ground: { truecolor: '#000000', ansi256: 16, ansi16: 'black' },
      ink: { truecolor: '#ffffff', ansi256: 231, ansi16: 'bright_white' },
      accent: { truecolor: '#5a5a5a', ansi256: 240, ansi16: 'bright_black' },
      alert: { truecolor: '#d0605c', ansi256: 167, ansi16: 'red' },
      muted: { truecolor: '#8a8a8a', ansi256: 245, ansi16: 'bright_black' },
    },
  };
  const accent = paletteFor(dark).accent;
  const open = frameOf([{ id: 'a', profile: 'dim' }], [dark]);
  for (const { mark } of borderOf(open, 'a')) assert.deepEqual(styleOf(paneMark(mark), 'truecolor').fg, accent, 'on its own ground');
  const grid = frameOf([{ id: 'a', profile: 'dim' }, { id: 'b', profile: 'dim' }], [dark], { cursor: 'a' });
  for (const { mark } of borderOf(grid, 'a')) assert.deepEqual(styleOf(paneMark(mark), 'truecolor').fg, GREY, 'on #1e1e1e');
});

test('e3: a row holding the cursor draws ▸ as the cursor, the open pane\'s border is then muted, and ▸ in a name is text', () => {
  const paint: PanePaint = { palette: paletteFor(THEMES['nietzsche'] as Theme), grounded: false };
  const open: PaintedPane = { id: 'o', tier: 'focus', x: 0, y: 0, w: 20, h: 3, lines: ['open'], scroll: 0, paint: { ...paint, grounded: true } };
  const row: PaintedPane = { id: 'r', tier: 'row', x: 0, y: 3, w: 20, h: 1, lines: ['Z name ▸ x'], paint };
  const other: PaintedPane = { id: 's', tier: 'row', x: 0, y: 4, w: 20, h: 1, lines: ['▸ lead'], paint };
  const canvas = composeCanvas([open, row, other], '', { cols: 20, rows: 6 }, 'r');
  assert.equal(canvas.chars[4]?.join('').trimEnd(), '▸ Z name ▸ x');
  const rowRoles = (canvas.marks[4] ?? []).map((mark) => paneMark(mark).role);
  assert.equal(rowRoles[0], 'cursor', 'the ▸ compose draws, by position');
  assert.equal(rowRoles[9], 'ink', 'the ▸ in the name takes nothing from it');
  assert.equal(styleOf(paneMark(canvas.marks[4]?.[0] ?? null), 'truecolor').fg, paint.palette?.accent, 'in the row\'s accent');
  // A row not under the cursor whose text starts with ▸: its own first column is a blank, ink.
  assert.equal(canvas.chars[5]?.join('').trimEnd(), '  ▸ lead');
  assert.ok((canvas.marks[5] ?? []).every((mark) => paneMark(mark).role === 'ink'));
  for (const x of [0, 19]) assert.equal(paneMark(canvas.marks[2]?.[x] ?? null).role, 'muted', 'the open pane is not the cursor pane');
});

test('e3: a pane with no palette, an archetype\'s or a failed one, draws grey borders at each depth, under the cursor too', () => {
  // An archetype-bound pane: no theme binds `agent-a`.
  const archetype = frameOf([{ id: 'a' }, { id: 'b' }], [], { cursor: 'a' });
  // A failed pane: a theme whose voice throws when paint reads it.
  const failing = { theme_id: 'boom', agent: { profile: 'boom' }, sprite: { glyph: 'b' } } as Theme;
  Object.defineProperty(failing, 'voice', { get: () => { throw new Error('boom'); }, enumerable: true });
  const failed = frameOf([{ id: 'a', profile: 'boom' }, { id: 'b' }], [failing], { cursor: 'a' });
  assert.match(textOf(failed.canvas).join('\n'), /pane failed/);
  for (const f of [archetype, failed]) {
    for (const id of ['a', 'b']) {
      for (const { mark } of borderOf(f, id)) {
        assert.equal(paneMark(mark).paint.palette, null);
        for (const depth of DEPTHS) assert.deepEqual(styleOf(paneMark(mark), depth).fg, depth === 'ansi16' ? undefined : GREY, `${id} ${depth}`);
      }
    }
  }
});

// e8 (D241). The chip.

test('e8: every state cell draws the fixed table, grounded or not, at each depth', () => {
  const frames = [
    frameOf([{ id: 'a', profile: 'socrates' }], [THEMES['socrates'] as Theme]),
    frameOf(Object.keys(THEMES).map((name, k) => ({ id: name, profile: profileOf(THEMES[name] as Theme), done: k % 2 === 0 })), Object.values(THEMES), { selected: 'socrates' }),
  ];
  let seen = 0;
  for (const f of frames) {
    for (const mark of f.canvas.marks.flat()) {
      if (mark === null || !('state' in mark)) continue;
      seen += 1;
      for (const depth of DEPTHS) assert.deepEqual(styleOf(mark, depth), STATE_STYLE[mark.state], depth);
    }
  }
  assert.ok(seen > 0, 'state cells were found');
});

test('e8: a role span laid over the state cell leaves it the state\'s, in either order', () => {
  const state = { at: 1, cells: 2, mark: { state: 'alert' } } as const;
  const role = { at: 0, cells: 4, mark: { role: 'accent' } } as const;
  for (const spans of [[role, state], [state, role]]) {
    const canvas: Canvas = composeCanvas([{ id: 'a', tier: 'tile', x: 0, y: 0, w: 8, h: 3, lines: ['abcd'], spans: [spans] }], '', { cols: 8, rows: 4 });
    const marks = (canvas.marks[2] ?? []).map((mark) => (mark === null ? '.' : 'state' in mark ? 'S' : 'emphasis' in mark ? 'B' : 'halves' in mark ? 'P' : mark.role[0]));
    assert.equal(marks.join(''), 'maSSaiim', JSON.stringify(spans.map((span) => span.mark)));
    assert.deepEqual(canvas.marks[2]?.[2], { state: 'alert' });
  }
});

// Run #29: what the review asked to be pinned.

test('after compose every cell in a frame is null (outside every pane), the state, or a settled pane mark', () => {
  const ids = Object.keys(THEMES);
  const many = Array.from({ length: 30 }, (_, k) => ({ id: `t${k}`, profile: profileOf(THEMES[ids[k % 4] as string] as Theme), done: k % 3 === 0 }));
  const frames = [
    frameOf([{ id: 'a', profile: 'socrates' }], [THEMES['socrates'] as Theme]),
    frameOf(ids.map((name) => ({ id: name, profile: profileOf(THEMES[name] as Theme) })), Object.values(THEMES), { selected: 'socrates' }),
    // A full grid with the key laid over its top row (`?`), the one overlay a frame draws.
    frameOf(many, Object.values(THEMES), { key: true }, { cols: 100, rows: 30 }),
    frameOf(many, Object.values(THEMES), {}, { cols: 60, rows: 12 }),
  ];
  let settled = 0;
  for (const f of frames) {
    f.canvas.marks.forEach((row, y) => row.forEach((mark, x) => {
      if (mark === null) return;
      assert.ok('state' in mark || 'paint' in mark, `unsettled at ${x},${y}: ${JSON.stringify(mark)}`);
      settled += 1;
    }));
    assert.ok(f.canvas.marks[0]?.every((mark) => mark === null), 'the view line is outside every pane');
  }
  assert.ok(settled > 1000, `cells were checked: ${settled}`);
});

test('a pane too narrow for its border text draws a plain edge, every cell settled', () => {
  const paint: PanePaint = { palette: paletteFor(THEMES['socrates'] as Theme), grounded: true };
  for (const w of [2, 3, 4, 5, 6, 7]) {
    const canvas = composeCanvas([{ id: 'a', tier: 'focus', x: 0, y: 0, w, h: 3, lines: ['one', 'two', 'three', 'four'], scroll: 0, paint }], '', { cols: 8, rows: 4 }, 'a');
    const bottom = (canvas.chars[3] ?? []).slice(0, w).join('');
    for (let x = 0; x < w; x += 1) {
      const mark = paneMark(canvas.marks[3]?.[x] ?? null);
      assert.equal(mark.role, LINES.has(bottom[x] as string) ? 'cursor' : 'ink', `w ${w} at ${x}: ${bottom}`);
    }
    // The count needs its own cells and an edge either side: at 7 wide ` ↓ ` fits, and under it none does.
    assert.equal(bottom.includes('↓'), w >= 7, `w ${w}: ${bottom}`);
  }
});

test('a hand-built palette whose truecolor is not a string draws its pane, the bad colour left out, and nothing throws (D341)', () => {
  // Until D341 `nearest256` threw on it, inside `paletteOf`, and the pane read `pane failed`. Bad colour input is
  // NaN now, never an exception: the colour reads as no colour, at every depth, and the draw never throws.
  const bad = { ...(THEMES['socrates'] as Theme), theme_id: 'bad', agent: { profile: 'bad' } } as Theme;
  const palette = { ...(bad['palette'] as Record<string, object>), ink: { truecolor: 12345, ansi16: 'white' } };
  const theme = { ...bad, palette } as Theme;
  const f = frameOf([{ id: 'a', profile: 'bad' }, { id: 'b' }], [theme], { selected: 'a' });
  assert.doesNotMatch(textOf(f.canvas).join('\n'), /pane failed/);
  for (const depth of DEPTHS) assert.doesNotThrow(() => screenRows(f.canvas, depth), depth);
  const ink = paletteOf(theme)?.ink;
  assert.ok(ink !== undefined && Number.isNaN(ink.ansi256), 'its derived ansi256 is NaN');
  for (const depth of ['truecolor', 'ansi256'] as const) assert.equal(sgr({ fg: ink }, depth), '', `no escape at ${depth}`);
});

test('D262: at 16 colours the grey is not drawn, so muted and grey borders are the terminal\'s own text colour', () => {
  const unthemed: PanePaint = { palette: null, grounded: false };
  for (const role of ['muted', 'cursor'] as const) {
    const mark: PaneMark = { role, paint: unthemed };
    assert.deepEqual(styleOf(mark, 'ansi16'), {}, `${role} at 16`);
    assert.equal(sgr(styleOf(mark, 'ansi16'), 'ansi16'), '', 'no escape at all');
    for (const depth of ['truecolor', 'ansi256'] as const) assert.deepEqual(styleOf(mark, depth), { fg: GREY }, `${role} at ${depth}`);
  }
  // Confucius's accent is dropped at truecolor and 16: grey at truecolor, the terminal's own at 16.
  const dropped: PaneMark = { role: 'cursor', paint: { palette: paletteFor(THEMES['confucius'] as Theme), grounded: false } };
  assert.deepEqual(styleOf(dropped, 'truecolor'), { fg: GREY });
  assert.deepEqual(styleOf(dropped, 'ansi16'), {});
  // A kept accent still draws at 16 colours: Nietzsche's cursor border.
  const kept: PaneMark = { role: 'cursor', paint: { palette: paletteFor(THEMES['nietzsche'] as Theme), grounded: false } };
  assert.deepEqual(styleOf(kept, 'ansi16'), { fg: paletteFor(THEMES['nietzsche'] as Theme).accent });
});

// h1-h3 (DA-0, DB-48). The dashboard's header: the title bold in the terminal's own ink, the count of
// asking sessions in the state table's `attention`, as a BLOCKED cell is. Nothing else changes.

const HEADER = ' AGENT PANE · sessions, last 1h · ⚠ 2 asking · 40s';
const TITLE: HeaderSpan = { at: 1, cells: 10, mark: { emphasis: 'bold' } };
const COUNT: HeaderSpan = { at: HEADER.indexOf('⚠'), cells: '⚠ 2 asking · 40s'.length, mark: { state: 'attention' } };
const headerPane = (): PaintedPane => ({ id: 'a', tier: 'focus', x: 0, y: 0, w: 20, h: 3, lines: ['ab'], spans: [[{ at: 0, cells: 1, mark: { role: 'accent' } }]], scroll: 0, paint: { palette: paletteFor(THEMES['socrates'] as Theme), grounded: true } });

test('h1: header spans mark row 0 (title bold, count attention), and every pane cell is as it was without them', () => {
  const viewport = { cols: 60, rows: 5 };
  const plain = composeCanvas([headerPane()], HEADER, viewport, 'a');
  const styled = composeCanvas([headerPane()], HEADER, viewport, 'a', [TITLE, COUNT]);
  assert.deepEqual(textOf(styled), textOf(plain), 'spans change no character');
  assert.deepEqual(styled.marks.slice(1), plain.marks.slice(1), 'no pane cell changes');
  assert.ok(plain.marks[0]?.every((mark) => mark === null), 'without spans row 0 is plain, as before');
  const top = styled.marks[0] ?? [];
  const kinds = top.map((mark) => (mark === null ? '.' : 'emphasis' in mark ? 'B' : 'state' in mark ? mark.state[0] : '?')).join('');
  assert.equal(kinds.slice(0, 12), '.BBBBBBBBBB.', 'the title, and only the title, is bold');
  assert.equal(kinds.slice(COUNT.at, COUNT.at + COUNT.cells), 'a'.repeat(COUNT.cells), 'the count is attention');
  assert.equal(kinds.replace(/[Ba]/g, '.'), '.'.repeat(kinds.length), 'nothing else on row 0 is marked');
});

test('h2: the title draws as SGR 1 alone at every depth, the count as a BLOCKED cell does, and at none nothing is styled', () => {
  const canvas = composeCanvas([headerPane()], HEADER, { cols: 60, rows: 5 }, 'a', [TITLE, COUNT]);
  assert.deepEqual(screenRows(canvas, 'none'), textOf(canvas));
  for (const depth of DEPTHS) {
    const row = screenRows(canvas, depth)[0] ?? '';
    assert.ok(row.startsWith(` \u001b[1mAGENT PANE${RESET}`), `${depth}: ${JSON.stringify(row.slice(0, 24))}`);
    assert.ok(row.includes(`${sgr(STATE_STYLE.attention, depth)}⚠ 2 asking · 40s${RESET}`), depth);
    assert.equal(sgr({ bold: true }, depth), '\u001b[1m');
    assert.equal(styleOf({ emphasis: 'bold' }, depth).fg, undefined, 'weight, never a colour');
  }
  assert.equal(sgr({ bold: true }, 'none'), '');
  assert.deepEqual(styleOf({ emphasis: 'bold' }, 'none'), {});
});

test('h3: a header cut to the width cuts its spans with it; the cut line\'s … is never marked', () => {
  const canvas = composeCanvas([], HEADER, { cols: 30, rows: 1 }, null, [TITLE, COUNT]);
  const row = canvas.marks[0] ?? [];
  assert.equal(textOf(canvas)[0]?.endsWith('…'), true);
  assert.equal(row[29], null, 'the … is plain');
  assert.ok(row.slice(0, 29).every((mark) => mark === null || 'emphasis' in mark), 'the cut count leaves no attention cell');
});
