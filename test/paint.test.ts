import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type Layout } from '../src/apply_layout.js';
import { cells } from '../src/cells.js';
import type { Signal } from '../src/derive.js';
import { paint } from '../src/paint.js';
import type { PaneView } from '../src/project.js';
import type { Theme } from '../src/resolve.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const socrates = json<Theme>('socrates.theme.json');
const plain: Theme = { theme_id: 'plain', sprite: { glyph: 'o' } };
const sample = json<PaneView>('sample.view.json');
const view: PaneView = {
  ...sample,
  status: { ...sample.status, error_kind: null, stop: null },
  activity: { ...sample.activity, tally_estimated: false },
};
type Tweak = { [K in keyof PaneView]?: Partial<PaneView[K]> };
const tweak = (changes: Tweak): PaneView => ({
  ...view,
  ...Object.fromEntries(Object.entries(changes).map(([key, part]) => [key, { ...(view[key as keyof PaneView] as object), ...part }])),
});
const named = (name: string, more: Tweak = {}) => tweak({ ...more, identity: { name } });

const lines = (v: PaneView, tier: string, width: number, profile: Theme = plain, ordinal?: number) =>
  paint(applyLayout(layout, v, profile, ordinal === undefined ? { tier } : { tier, ordinal }), { width });
const row = (v: PaneView, width: number, profile?: Theme, ordinal?: number) => lines(v, 'row', width, profile, ordinal)[0] as string;
const tile = (v: PaneView, width: number, profile?: Theme, ordinal?: number) => lines(v, 'tile', width, profile, ordinal);

const LONG = 'software-architecture-expert-validator';
const WIDE_NAME = '検証エージェント検証エージェント検証エージェント';
const SIGNALS: Signal[] = ['working', 'long_tool', 'done', 'blocked', 'stalled', 'error'];

test('a row is the title, the status and the facts', () => {
  assert.equal(row(named('scout'), 80), 'o scout  ● working  51.0k  cache 93%  2 reported');
  assert.equal(row(view, 80, socrates), '? Socrates  ● questioning  51.0k  cache 93%  2 reported');
});

test('a tile is three lines, with status in capitals', () => {
  assert.deepEqual(tile(named('scout'), 60), [
    'o scout  ● WORKING',
    '51.0k  cache 93%  2 reported',
    '5 read · 1 written · +41 bash  › Read src/auth/session.ts',
  ]);
  assert.equal(tile(named('scout'), 42)[2], '› Read src/auth/session.ts', 'the action keeps the line');
});

test('a row gives up its cache share, then its findings, by width alone (D121, D83)', () => {
  const at = (name: string, width: number) => row(named(name), width);
  assert.equal(at('scout', 72), 'o scout  ● working  51.0k  cache 93%  2 reported');
  assert.equal(at('scout', 71), 'o scout  ● working  51.0k  2 reported');
  assert.equal(at('scout', 60), 'o scout  ● working  51.0k  2 reported');
  assert.equal(at('scout', 59), 'o scout  ● working  51.0k');
  // The same facts at one width, whatever the title: rows in a strip line up.
  for (const width of [59, 60, 71, 72]) {
    const facts = (name: string) => (at(name, width).split('  ').slice(2).join('  '));
    assert.equal(facts('scout'), facts('capability-emergence-forecaster'), `${width}`);
  }
});

test('a p99 name stays whole on a row at every width from 59 up, the steps included', () => {
  const p99 = 'pre-implementation-architect'; // 28 cells
  for (const width of [59, 60, 65, 71, 72, 80, 100]) assert.ok(row(named(p99), width).includes(p99), `${width}: ${row(named(p99), width)}`);
  assert.ok(row(named(LONG), 59).includes('software-architecture-expert-validat'), row(named(LONG), 59));
});

test('a title never clips status, at any width, for any state', () => {
  const long: Theme = { theme_id: 'long', display: { title: 'T'.repeat(40) }, sprite: { glyph: 'o' }, status_words: { working: 'aporia reached at last', done: 'aporia reached at last' } };
  for (const signal of SIGNALS) {
    const v = tweak({ status: { signal, block_s: 840 } });
    const word = { blocked: 'BLOCKED 14m', stalled: 'STALLED', error: 'ERROR', long_tool: 'in tool' }[signal as string] ?? 'aporia reached at last';
    for (let width = 24; width <= 120; width += 1) {
      assert.ok(row(v, width, long).includes(word), `row ${signal} ${width}: ${row(v, width, long)}`);
      assert.ok(tile(v, width, long)[0]?.includes(word.toUpperCase().replace('14M', '14m')), `tile ${signal} ${width}: ${tile(v, width, long)[0]}`);
    }
  }
});

test('wide characters are measured as cells, so they can overrun nothing', () => {
  for (let width = 24; width <= 120; width += 1) {
    for (const line of [row(named(WIDE_NAME), width), ...tile(named(WIDE_NAME), width)]) {
      assert.ok(cells(line) <= width, `${width}: ${line}`);
    }
    assert.ok(row(named(WIDE_NAME), width).includes('● working'), `${width}`);
    assert.ok(tile(named(WIDE_NAME), width)[0]?.includes('● WORKING'), `${width}`);
  }
});

test('a wide status word is measured too, or the clip would land on status', () => {
  const wide: Theme = { theme_id: 'wide', display: { title: 'T'.repeat(40) }, sprite: { glyph: 'o' }, status_words: { working: '検証中です' } };
  for (let width = 24; width <= 120; width += 1) {
    assert.ok(row(view, width, wide).includes('● 検証中です'), `row ${width}: ${row(view, width, wide)}`);
    assert.ok(tile(view, width, wide)[0]?.endsWith('● 検証中です'), `tile ${width}: ${tile(view, width, wide)[0]}`);
  }
  // The facts' room counts the word's cells: 10 of them, not 5.
  assert.equal(row(named('scout'), 29, { ...wide, display: {} }), 'o scout  ● 検証中です  51.0k');
  assert.equal(row(named('scout'), 28, { ...wide, display: {} }), 'o scout  ● 検証中です');
});

test('no line overflows at either tier, whatever it carries', () => {
  const heavy = tweak({
    status: { signal: 'blocked', block_s: 86_000 },
    tokens: { accuracy: 'estimated', total_effective: 999_949_000 },
    activity: { reads: 999, writes: 999, bash: 999, mcp: 999, other: 999, tally_estimated: true, latest: 'x'.repeat(300), age_s: 7200 },
  });
  for (let width = 1; width <= 200; width += 1) {
    for (const line of [row(heavy, width, socrates, 12), ...tile(heavy, width, socrates, 12)]) assert.ok(cells(line) <= width, `${width}: ${line}`);
  }
});

test('the ordinal survives the title clipping', () => {
  assert.ok(row(named(LONG), 40, plain, 12).includes(' #12  '), row(named(LONG), 40, plain, 12));
  assert.ok(tile(named(LONG), 24, plain, 2)[0]?.includes(' #2  '), tile(named(LONG), 24, plain, 2)[0]);
  assert.ok(!row(named('scout'), 80).includes('#'));
});

test('a theme with no glyph prints no glyph', () => {
  const none: Theme = { theme_id: 'none' };
  assert.equal(row(named('scout'), 59, none), 'scout  ● working  51.0k');
  assert.equal(tile(named('scout'), 40, none)[0], 'scout  ● WORKING');
});

test('a narrow row keeps status and drops its total whole, never a piece of it', () => {
  const v = tweak({ tokens: { total_effective: 1_200_000 } });
  assert.equal(row(v, 28), 'o socrates…  ● working  1.2M');
  assert.equal(row(tweak({ status: { signal: 'blocked', block_s: 840 }, tokens: { total_effective: 1_200_000 } }), 24), 'o socrat…  ⏸ BLOCKED 14m');
});

test('a tile too narrow for all its facts loses the cache share, and `reported` stays whole', () => {
  assert.equal(tile(view, 24)[1], '51.0k  2 reported');
  assert.equal(tile(view, 28)[1], '51.0k  cache 93%  2 reported');
  assert.equal(tile(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } }), 24)[1], '51.0k  — reported');
  assert.equal(tile(tweak({ findings: { count: 123456 } }), 12)[1], '51.0k');
});

test('a failed gate prints — and a skipped line ~', () => {
  const off = tweak({ tokens: { available: false } });
  assert.ok(row(off, 80).includes('—  cache —'), row(off, 80));
  assert.equal(tile(off, 60)[1], '—  cache —  2 reported');
  const est = tweak({ tokens: { accuracy: 'estimated' } });
  assert.ok(row(est, 80).includes('~51.0k'));
  assert.ok(tile(est, 60)[1]?.startsWith('~51.0k'));
});

test('a tally that lost records is marked on every count, and an exact one on none', () => {
  const lossy = tweak({ activity: { tally_estimated: true, mcp: 2, other: 3 } });
  assert.ok(tile(lossy, 80)[2]?.startsWith('~5 read · ~1 written · +~41 bash · +~2 mcp · +~3 other  › '), tile(lossy, 80)[2]);
  assert.ok(!tile(view, 80)[2]?.includes('~'));
});

test('uncounted calls print beside the counts, and a zero prints nothing', () => {
  const line = (bash: number, mcp: number, other: number) => tile(tweak({ activity: { bash, mcp, other } }), 80)[2];
  assert.ok(line(41, 2, 3)?.startsWith('5 read · 1 written · +41 bash · +2 mcp · +3 other  › '));
  assert.ok(line(0, 0, 0)?.startsWith('5 read · 1 written  › '));
  assert.ok(line(0, 2, 0)?.startsWith('5 read · 1 written · +2 mcp  › '));
});

test('a tally prints whole or not at all, and shares a line only if the action keeps 12 cells (D83, D130)', () => {
  const at = (width: number, more: object = {}) => tile(tweak({ activity: { latest: 'Read a.ts', ...more } }), width)[2] as string;
  const tally = '5 read · 1 written · +41 bash';
  assert.equal(cells(tally), 29);
  assert.equal(at(42), '› Read a.ts', '29 + 2 + 12 is 43');
  assert.equal(at(43), `${tally}  › Read a.ts`);
  // Measured, not stepped: a short tally shares the line sooner, a long one later.
  assert.equal(at(31, { bash: 0 }), '› Read a.ts', '18 + 2 + 12 is 32');
  assert.equal(at(32, { bash: 0 }), '5 read · 1 written  › Read a.ts');
  const long = { reads: 120, writes: 88, bash: 41, mcp: 12, other: 3 };
  assert.equal(at(60, long), '› Read a.ts');
  assert.ok(at(70, long).startsWith('120 read · 88 written · +41 bash · +12 mcp · +3 other  › '), at(70, long));
  for (let width = 24; width <= 90; width += 1) {
    const text = at(width, long);
    const shared = text.includes('read');
    assert.equal(text.includes('+3 other'), shared, `${width}: ${text}`);
    if (shared) assert.ok(width - cells(text.slice(0, text.lastIndexOf('  '))) - 2 >= 12, `${width}: the action got less than 12`);
  }
});

test('with a row to spare the action goes under the tally, at full width (D130)', () => {
  const v = tweak({ activity: { latest: 'Read src/auth/session.ts', age_s: 42 } });
  const at = (tier: string, width: number, rows: number) => paint(applyLayout(layout, v, plain, { tier }), { width, rows });
  assert.deepEqual(at('tile', 34, 4).slice(2), ['5 read · 1 written · +41 bash', '› Read src/auth/session.ts 42s']);
  // At its minimum a tile has three lines inside its border, and keeps to them.
  assert.deepEqual(at('tile', 34, 3).slice(2), ['› Read src/auth/session.ts 42s']);
  // A tally too wide for a line of its own still falls whole, and the action keeps its line.
  assert.deepEqual(at('tile', 24, 6).slice(2), ['› Read src/auth/session…']);
  // A card has rows to spare at its minimum.
  assert.deepEqual(at('card', 34, 11).slice(-2), ['5 read · 1 written · +41 bash', '› Read src/auth/session.ts 42s']);
  for (let rows = 1; rows <= 8; rows += 1) assert.equal(at('tile', 60, rows).length, rows >= 4 ? 4 : 3, `${rows}`);
});

test('the latest action says how long, and a block says what and how long', () => {
  const at = (more: object) => tile(tweak({ activity: more }), 30)[2];
  assert.equal(at({ latest: 'Read a.ts', age_s: 42 }), '› Read a.ts 42s');
  assert.equal(at({ latest: 'Read a.ts', age_s: null }), '› Read a.ts');
  assert.equal(at({ latest: null, age_s: null }), '› —');
  assert.equal(at({ open_block: 'Bash', block_s: 840, latest: 'Read a.ts' }), '⏸ Bash 14m');
  assert.equal(at({ open_block: 'Bash', block_s: null }), '⏸ Bash');
});

test('a card prints its top finding on a line of its own', () => {
  const card = lines(named('scout'), 'card', 60);
  assert.deepEqual(card.slice(1, 3), ['51.0k  cache 93%', '2 reported  ▲ token expiry depends on the server clock']);
  const none = lines(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } }), 'card', 60);
  assert.equal(none[2], '— reported');
});

test('a layout may leave a region out', () => {
  const bare: Layout = { tiers: [{ id: 'one', min: { cols: 1, rows: 1 }, regions: [{ region: 'header', mode: 'inline' }] }] };
  assert.equal(paint(applyLayout(bare, view, plain, { tier: 'one' }), { width: 80 })[0], 'o socrates-analyst  ● working');
  const thin: Layout = { tiers: [{ id: 'one', min: { cols: 1, rows: 1 }, regions: [{ region: 'header', mode: 'line' }] }] };
  assert.equal(paint(applyLayout(thin, view, plain, { tier: 'one' }), { width: 80 }).length, 1);
});

test('the same tree gives the same lines, and paint changes nothing it is given', () => {
  const tree = applyLayout(layout, view, socrates, { tier: 'tile' });
  const before = structuredClone(tree);
  assert.deepEqual(paint(tree, { width: 40 }), paint(tree, { width: 40 }));
  assert.deepEqual(tree, before);
});

test('under 14 columns the ordinal goes before status does, and nothing leads with a space', () => {
  const v = tweak({ status: { signal: 'done' } });
  const cases: [PaneView, string][] = [[named(LONG), '● working'], [v, '■ done']];
  for (let width = 1; width <= 20; width += 1) {
    for (const [view, status] of cases) {
      const line = row(view, width, plain, 12);
      assert.ok(cells(line) <= width, `${width}: ${line}`);
      assert.ok(!line.startsWith(' '), `${width}: ${JSON.stringify(line)}`);
      if (width >= cells(status)) assert.ok(line.includes(status), `${width}: ${line}`);
    }
  }
  assert.ok(row(named(LONG), 30, plain, 12).includes(' #12  '), 'with room, the ordinal stays');
});

test('a tally on a line of its own prints exactly when it fits', () => {
  const tally = '5 read · 1 written · +41 bash';
  const own = (width: number) => paint(applyLayout(layout, tweak({ activity: { latest: 'x' } }), plain, { tier: 'tile' }), { width, rows: 4 });
  assert.equal(own(cells(tally))[2], tally);
  assert.equal(own(cells(tally) - 1)[2], '› x', 'one cell short: the tally waits');
});

test('an interrupted agent says so on a row and a tile (D137)', () => {
  const v = tweak({ status: { signal: 'done', stop: 'interrupt' } });
  assert.ok(row(v, 80).includes('■ interrupted'), row(v, 80));
  assert.ok(tile(v, 40)[0]?.includes('■ INTERRUPTED'), tile(v, 40)[0]);
});
