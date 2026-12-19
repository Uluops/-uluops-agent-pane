import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COLUMN_AT } from '../src/open_pane.js';
import { applyLayout, type Layout } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import type { Signal } from '../src/derive.js';
import { NAME_CAP, paint, paintStyled, rowColumns, rowHeading, type Look } from '../src/paint.js';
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
  // No caption names a row's findings, so a missing count says what it is (D179).
  assert.equal(row(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } }), 80), 'o socrates-analyst  ● working  51.0k  cache 93%  findings pending');
  assert.equal(row(tweak({ findings: { state: 'unavailable', trust: null, count: 0, items: [] } }), 90).endsWith('51.0k  cache 93%  findings not counted'), true);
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
  assert.equal(tile(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } }), 32)[1], '51.0k  findings pending');
  assert.equal(tile(tweak({ findings: { state: 'unavailable', trust: null, count: 0, items: [] } }), 32)[1], '51.0k  findings not counted');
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
  assert.deepEqual(at('tile', 24, 6).slice(2), ['› Read src/auth/ses… 42s'], 'the action clips, its age stays whole');
  // A card has rows to spare at its minimum: the tally, and under it the action where no verdict is (§6.8).
  const unjudged = (tier: string, width: number, rows: number) =>
    paint(applyLayout(layout, { ...v, report: v.report === null ? null : { ...v.report, verdict_summary: null } }, plain, { tier }), { width, rows });
  assert.deepEqual(unjudged('card', 34, 11).slice(-2), ['5 read · 1 written · +41 bash', '› Read src/auth/session.ts 42s']);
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

test('a card below CARD_FLOOR is the stacked form, its top finding on a line of its own', () => {
  const card = lines(named('scout'), 'card', 32);
  assert.deepEqual(card.slice(2, 4), ['51.0k  cache 93%', '2 reported  ▲ token expiry depe…']);
  const none = lines(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } }), 'card', 32);
  assert.equal(none[3], 'findings pending');
  assert.equal(lines(tweak({ findings: { state: 'unavailable', trust: null, count: 0, items: [] } }), 'card', 32)[3], 'findings not counted');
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

/** Tokens that must print whole or not at all (\u00a73.1), and any line that ends in a cut piece of one. */
function cutTokens(tree: ReturnType<typeof applyLayout>, lines: readonly string[]): string[] {
  const tokens: string[] = [];
  for (const r of tree.regions) {
    if (r.region === 'header' && r.status.age !== null) tokens.push(r.status.age);
    if (r.region === 'token_meter') tokens.push(r.total.text, r.cache.text, ...r.segments.map((g) => g.text));
    if (r.region === 'findings') tokens.push(r.text);
    if (r.region === 'file_ledger') tokens.push(String(r.count));
    if (r.region === 'counters') tokens.push(`${r.tally.tool_calls}`, r.waited_text, ...[r.age, r.block_age].filter((a): a is string => a !== null));
    if (r.region === 'report' && r.sha256_prefix !== null) tokens.push(r.sha256_prefix, String(r.bytes));
  }
  // Free text may clip: a clipped line whose text starts a known free-text value isn't a number line.
  const free: string[] = [];
  for (const r of tree.regions) {
    if (r.region === 'header') free.push(r.title, r.name, r.task ?? '', r.lead === null ? '' : `"${r.lead}`);
    if (r.region === 'findings') free.push(...r.rows.map((x) => `${x.glyph} ${x.title}`));
    if (r.region === 'counters') free.push(`\u203a ${r.latest ?? '\u2014'}`, `\u23f8 ${String(r.open_block)}`);
  }
  const isFree = (line: string) => {
    const text = line.slice(0, -1).trimStart();
    const tail = text.slice(Math.max(text.lastIndexOf('\u203a '), text.lastIndexOf('\u23f8 '), 0));
    return free.some((f) => f !== '' && (f.startsWith(text) || f.startsWith(tail)));
  };
  const cut: string[] = [];
  for (const line of lines) {
    if (!line.endsWith('\u2026') || isFree(line)) continue;
    const before = line.slice(0, -1);
    for (const token of tokens) {
      // From two characters: a lone `2…` can't be told from free text ending in a digit, so a number cut
      // to its first character goes unseen here; the paint tests above pin the rules that prevent it.
      for (let k = 2; k < token.length; k += 1) {
        const piece = token.slice(0, k);
        if (before.endsWith(piece) && /(^|\s|~)$/.test(before.slice(0, -piece.length))) cut.push(`${token} as ${piece}\u2026 in ${line}`);
      }
    }
  }
  return cut;
}

test('the cut check can fail', () => {
  const tree = applyLayout(layout, view, plain, { tier: 'focus' });
  assert.deepEqual(cutTokens(tree, ['TOKENS   51.0k  cache 93\u2026']), ['93% as 93\u2026 in TOKENS   51.0k  cache 93\u2026']);
  const busy = applyLayout(layout, tweak({ activity: { latest: 'Read OpenAI Playground 2024.md', age_s: null } }), plain, { tier: 'focus' });
  assert.deepEqual(cutTokens(busy, ['  \u203a Read OpenAI Playground 20\u2026']), [], 'a clipped action is free text, whatever it ends in');
});

test('a lone status is not padded into a cut, and drops its age before it would be cut', () => {
  const blocked = tweak({ status: { signal: 'blocked', block_s: 86_000 } });
  for (const width of [13, 14, 15, 16, 17]) {
    const top = at(blocked, 'focus', width)[0] as string;
    assert.ok(top.includes('\u23f8 BLOCKED 23h'), `${width}: ${top}`);
  }
  assert.equal(at(blocked, 'focus', 13)[0], '\u23f8 BLOCKED 23h', 'exactly its width, with no padding before it');
  for (const tier of ['focus', 'tile', 'row']) {
    const top = at(blocked, tier, 12)[0] as string;
    assert.ok(top.endsWith('\u23f8 BLOCKED') && !top.includes('23'), `${tier}: too narrow for the age, it goes whole and the state stays: ${top}`);
  }
});

const at = (v: PaneView, tier: string, width: number, profile: Theme = plain, look?: Look, surface: object = {}) =>
  paint(applyLayout(layout, v, profile, { tier }), { width, ...surface }, look);
/** The sample, stopped by its handback: the open pane draws its report only once it has stopped (recorder
 *  spec §6.6), and the sample is a live agent with a ready report. */
const stopped = tweak({ status: { signal: 'done', stop: 'handback' } });

test('a standard pane is its header, then each region under its caption (U13a)', () => {
  assert.deepEqual(at(named('scout'), 'standard', 36), [
    // The sprite and, beside it, the text header in a 22-cell column (Alex 2026-12-16): the version gives way.
    '  ▄▀▀▀▀▀▀▄    scout        ● WORKING',
    '▄▀        ▀▄  Examine the auth desi…',
    '█          █',
    '█          █',
    ' ▀▄      ▄█ ',
    '   ▀▀▀▀▀▀ ▀█',
    'TOKENS   51.0k  cache read 93%',
    '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▒▒▒▚▚▚',
    '█ input 12  ▓ cache write 41.2k',
    '▒ output 5.1k  ▚ thinking 4.7k',
    'FINDINGS  2 reported  ▲ 1 high',
    '  ▲ token expiry depends on the ser…',
    '  ● refresh is assumed to always ex…',
    'FILES  6  · read  ∘ search  ▪ edit',
    '  src/auth/session.ts  ··▪',
    '  docs/auth-design.md  ·',
    '  src/auth/index.ts  ·∘',
    '  src/auth/refresh.ts  ·',
    '  src/auth/claims.ts  ·',
    '  +1 more',
    'ACTIVITY  11 tools  4.2s waited',
    '  5 read · 1 written · +41 bash',
    '  › Read src/auth/session.ts',
  ]);
});

test('the full header shows a themed title, the lead, the name, and status at the right edge', () => {
  // `headLines`, which `standard` draws beside the sprite (its column from `COLUMN_AT`), and `focus` below `H_FLOOR`
  // (recorder spec §6.3).
  const column = (lines: readonly string[]) => lines.map((line) => line.slice(COLUMN_AT));
  const [top, lead, name, task] = column(at(view, 'standard', 56, socrates));
  assert.equal(top, 'Socrates 1.3.5' + ' '.repeat(15) + '● QUESTIONING');
  assert.equal(cells(top as string), 56 - COLUMN_AT);
  assert.deepEqual([lead, name, task], ['"An unexamined life is not worth living."', 'socrates-analyst', 'Examine the auth design']);
  const failed = at(tweak({ status: { signal: 'error', error_kind: 'server_error' } }), 'standard', 56, socrates);
  assert.equal(column(failed)[1], 'server_error', 'on error the lead is what went wrong, a fact, not quoted (D107; Alex 2026-11-22)');
  assert.equal(column(at(view, 'standard', 56, socrates))[1], '"An unexamined life is not worth living."', 'the epigraph keeps its quotes');
  const stopped = at(tweak({ status: { signal: 'done', stop: 'interrupt' } }), 'standard', 56, socrates);
  assert.ok(stopped[0]?.endsWith('■ INTERRUPTED'), stopped[0]);
  assert.ok(!stopped.includes('interrupted'), 'no separate stop line: the state says it (D137)');
});

test('the expanded tally prints whole or not at all, where the prototype cut it (D128)', () => {
  const tally = '5 read · 1 written · +41 bash';
  for (const [tier, width] of [['standard', 36], ['focus', 54]] as const) {
    const shown = at(named('scout'), tier, width);
    // `standard` indents it under the counts; `focus` draws it in H's column, beside the sprite.
    assert.ok(shown.some((line) => line.endsWith(`  ${tally}`)), `${tier} ${width}: ${shown.join(' | ')}`);
  }
  const long = tweak({ activity: { reads: 120, writes: 88, bash: 41, mcp: 12, other: 3 } });
  for (let width = 20; width <= 80; width += 1) {
    const text = at(long, 'standard', width).join('\n');
    assert.equal(text.includes('+3 other'), text.includes('120 read'), `${width}`);
    assert.ok(!/\+\d*…|\+\d+ \w*…/.test(text), `${width}: a +n was cut`);
  }
});

test('no number and no reported count is cut mid-token at any width or expanded tier (\u00a73.1)', () => {
  const heavy = tweak({
    status: { signal: 'blocked', block_s: 86_000 },
    tokens: { accuracy: 'estimated', total_effective: 999_949_000 },
    activity: { reads: 999, writes: 999, bash: 999, mcp: 999, other: 999, tally_estimated: true, waited_ms: 123_456, waited_estimated: true, latest: 'Read a.ts', age_s: 7_200 },
    findings: { count: 123, items: [{ severity: 'high', title: 'x'.repeat(80) }] },
  });
  for (const tier of ['card', 'standard', 'focus']) {
    const tree = applyLayout(layout, heavy, socrates, { tier });
    for (let width = 8; width <= 120; width += 1) {
      const lines = paint(tree, { width });
      for (const line of lines) assert.ok(cells(line) <= width, `${tier} ${width}: ${line}`);
      const cut = cutTokens(tree, lines);
      assert.deepEqual(cut, [], `${tier} ${width}: ${cut.join(', ')}`);
    }
  }
});

/** The lines between the bar and the next region. `standard` draws the meter whole; at `focus` H draws its
 *  head beside the sprite (recorder spec §6.3), and its own tests are in `test/open-pane.test.ts`. */
const legendOf = (v: PaneView, width: number): string[] => {
  const shown = at(v, 'standard', width);
  const from = shown.findIndex((line) => line.startsWith('TOKENS')) + 2;
  return shown.slice(from, shown.findIndex((line, n) => n >= from && line.startsWith('FINDINGS')));
};

test('the meter bar is as long as the legend, at least 30 where it fits, shared by largest remainder', () => {
  const barOf = (shown: string[]) => shown[shown.findIndex((line) => line.startsWith('TOKENS')) + 1] ?? '';
  // 9 to 30: the whole pane, since the bar starts at the caption's column (D182); 52 and 62: the longer of two legend
  // lines, 31; 63, 80 and 200: the legend's one line, 63.
  assert.deepEqual([9, 15, 19, 30, 52, 62, 63, 80, 200].map((width) => cells(barOf(at(view, 'standard', width)))), [9, 15, 19, 30, 31, 31, 63, 63, 63]);
  for (const width of [9, 40, 80]) assert.match(barOf(at(view, 'standard', width)), /^[█▓▒▚]/, `${width}: the bar starts under the T of TOKENS`);
  assert.ok(!(at(view, 'standard', 15).find((line) => line.includes('▓')) ?? '').includes('…'), 'a narrow pane draws a short bar, never a cut one');
  // A placement under 2 columns leaves `inner()` a negative width (compose.ts). From -2 down an unguarded bar
  // repeats a block a negative number of times, which throws; -1 truncates to zero and can't tell.
  assert.deepEqual(at(view, 'standard', -5).filter((line) => line !== ''), [], 'a pane with no room paints nothing, and does not throw');
  const legend = legendOf(view, 80)[0] as string;
  assert.equal(cells(barOf(at(view, 'standard', 80))), cells(legend), 'the bar and the legend end together');
  const short = tweak({ tokens: { uncached_input: 0, cache_creation: 0, thinking: 0 } });
  assert.equal(cells(barOf(at(short, 'standard', 80))), 30, 'a one-part legend still gets a 30-cell bar');
  const even = tweak({ tokens: { uncached_input: 1, cache_creation: 1, output: 2, thinking: 1, total_effective: 3 } });
  assert.equal(barOf(at(even, 'standard', 10)), '███▓▓▓▒▒▚▚', 'four equal shares of 10 cells: the remainder goes to the first two');
  const off = at(tweak({ tokens: { available: false } }), 'standard', 60);
  const from = off.findIndex((line) => line.startsWith('TOKENS'));
  assert.equal(off[from], 'TOKENS   —', 'a stopped meter has no bar and no legend');
  assert.ok(off[from + 1]?.startsWith('FINDINGS'));
});


test('the legend names each part: one line, else prompt over output, all under the caption (D175, D182)', () => {
  assert.deepEqual(legendOf(view, 63), ['█ input 12  ▓ cache write 41.2k  ▒ output 5.1k  ▚ thinking 4.7k'], 'exactly its width');
  assert.deepEqual(legendOf(view, 62), ['█ input 12  ▓ cache write 41.2k', '▒ output 5.1k  ▚ thinking 4.7k']);
  assert.deepEqual(legendOf(view, 31), ['█ input 12  ▓ cache write 41.2k', '▒ output 5.1k  ▚ thinking 4.7k'], 'exactly its width');
  const quiet = tweak({ tokens: { uncached_input: 0, cache_creation: 0 } });
  assert.deepEqual(legendOf(quiet, 30), ['▒ output 5.1k  ▚ thinking 4.7k'], 'a side with nothing in it takes no line');
  assert.deepEqual(legendOf(quiet, 29), ['▒ 5.1k  ▚ 4.7k']);
});

test('the legend drops its names all at once, then whole segments, never a cut number', () => {
  assert.deepEqual(legendOf(view, 30), ['█ 12  ▓ 41.2k  ▒ 5.1k  ▚ 4.7k'], 'one cell short of the pair');
  assert.deepEqual(legendOf(view, 28), ['█ 12  ▓ 41.2k  ▒ 5.1k'], 'one cell short of the last segment');
  assert.deepEqual(legendOf(view, 13), ['█ 12  ▓ 41.2k']);
  assert.deepEqual(legendOf(view, 12), ['█ 12'], 'one cell short of the next segment');
  // A glyph named on one part and bare on the next would read as two kinds of legend.
  for (let width = 10; width <= 100; width += 1) {
    const text = legendOf(view, width).join(' ');
    const names = text.match(/input|cache write|output|thinking/g)?.length ?? 0;
    const glyphs = text.match(/[█▓▒▚]/g)?.length ?? 0;
    assert.ok(names === 0 || names === glyphs, `${width}: ${text}`);
  }
});

test('a file keeps its name when its path is long, its tape whole, and thrashing marked', () => {
  const files = [
    { path: 'packages/agent-pane/src/a/very/deep/folder/session.ts', tape: '··▪▪▪▪▪▪▪▪', thrashing: true },
    { path: 'b.ts', tape: '·', thrashing: false },
  ];
  const shown = at({ ...view, files }, 'focus', 40);
  const row = shown.find((line) => line.includes('session.ts')) as string;
  assert.ok(row.startsWith('  …') && row.includes('session.ts  ··▪▪▪▪▪▪▪▪ ⚠'), row);
  assert.ok(shown.includes('  b.ts  ·'));
  assert.ok(at({ ...view, files }, 'focus', 14).some((line) => line.trim().endsWith('session.ts') || line.includes('…')), 'too narrow for the tape: the path alone');
});

test('a stopped pane draws its report under the rule, the body under its label, and the closing after it (§6.6)', () => {
  const look: Look = { labels: { report: 'THE DIALOGUE' }, closing: 'I know that I know nothing.' };
  const shown = at(stopped, 'focus', 60, socrates, look, { report: { label: 'handback', lines: ['BODY LINE'] } });
  const from = shown.indexOf('— THE DIALOGUE — 4.1 kB · transcript · 3f9a5d1c —');
  assert.ok(from > 0, shown.join(' | '));
  // The closing after the body, so no theme text sits between the provenance and what it labels.
  assert.deepEqual(shown.slice(from, from + 4), ['— THE DIALOGUE — 4.1 kB · transcript · 3f9a5d1c —', 'handback', 'BODY LINE', '  — I know that I know nothing.']);
  const quiet = paint(applyLayout({ ...layout, voice: false }, stopped, socrates, { tier: 'focus' }), { width: 60 }, look);
  assert.ok(quiet.includes('— REPORT — 4.1 kB · transcript · 3f9a5d1c —') && !quiet.some((line) => line.includes('I know that')), 'voice off: plain caption, no closing line');
  const none = at({ ...stopped, report: null }, 'focus', 60);
  // No report rule; the one `—` line is the look rule, last (D293).
  assert.ok(none.includes('REPORT  —') && !none.slice(0, -1).some((line) => line.startsWith('—')), none.join(' | '));
  assert.equal(none.at(-1), '— LOOK — default · no theme matched —');
  // Stopped with no report read, the body the shell read still shows, under its label.
  const unread = at({ ...stopped, report: null }, 'focus', 60, plain, undefined, { report: { label: 'report unavailable: transcript gone', lines: [] } });
  assert.equal(unread[unread.indexOf('REPORT  —') + 1], 'report unavailable: transcript gone', unread.join(' | '));
});

test('a body fills the pane’s width, under its label, and a pane with no report can still show one', () => {
  const words = Array.from({ length: 40 }, (_, n) => `word${n}`).join(' ');
  const body = { label: 'no report: transcript tail', lines: [words, '', '  - an item that is long enough to wrap onto a second line of its own here'] };
  const wide = at(stopped, 'focus', 120, socrates, undefined, { report: body });
  const from = wide.indexOf('no report: transcript tail');
  assert.ok(from > 0, wide.join(' | '));
  // The meter's bar and legend come after the body when they are not beside the sprite (§6.6 done 8).
  const bar = wide.findIndex((line, n) => n > from && /^[█▓▒▚░]/.test(line));
  assert.ok(bar > from, 'the bar after the body');
  const prose = wide.slice(from + 1, bar);
  assert.ok(prose.every((line) => cells(line) <= 120), 'no line past the pane, at 120 wide');
  assert.ok(prose.some((line) => cells(line) > 72), 'and a wide pane is used: lines run past the 72 cells of before (Alex 2026-11-12)');
  assert.ok(prose.length > 3 && prose.includes(''), 'wrapped, and the blank line kept');
  assert.ok(prose.at(-1)?.startsWith('  '), 'a list item keeps its indent where it wraps');
  assert.deepEqual(prose.join(' ').split(/\s+/).filter((w) => w.startsWith('word')).length, 40, 'every word, once');
  const narrow = at(stopped, 'focus', 30, socrates, undefined, { report: body });
  assert.ok(narrow.every((line) => cells(line) <= 30));
  // Live and stalled with no report: the labelled tail takes the one-line states' place (D100, §6.6 live 2).
  const stalled = at({ ...view, report: null }, 'focus', 60, socrates, undefined, { report: { label: 'read with no stop: final text', lines: ['still here'] } });
  const tail = stalled.indexOf('read with no stop: final text');
  assert.ok(tail > 0 && stalled[tail + 1] === 'still here', stalled.join(' | '));
  assert.ok(!stalled.some((line) => line.includes('pending')), 'no states line beside the tail');
});

test('captions come from the theme only where the tier carries voice', () => {
  const look: Look = { labels: { findings: 'WORDS SPENT' }, closing: null };
  assert.ok(at(view, 'focus', 60, socrates, look).some((line) => line.startsWith('WORDS SPENT')), 'focus carries voice');
  assert.ok(!at(view, 'card', 60, socrates, look).some((line) => line.includes('WORDS SPENT')), 'card does not');
});

test('the meter takes no caption, even from a hand-built look (D163)', () => {
  const look = { labels: { token_meter: 'WORDS SPENT' }, closing: null } as unknown as Look;
  // `standard` draws the meter's caption through `caption()`; H's meter row reads the meter's own label (§6.3).
  for (const tier of ['standard', 'focus']) {
    const lines = at(view, tier, 60, socrates, look);
    assert.ok(lines.some((line) => line.includes('TOKENS')) && !lines.some((line) => line.includes('WORDS SPENT')), `${tier}\n${lines.join('\n')}`);
  }
});

test('the band takes no caption, even from a hand-built look (recorder spec b2)', () => {
  const look = { labels: { recorder: 'THE RECORD' }, closing: null } as unknown as Look;
  assert.equal(applyLayout(layout, view, socrates, { tier: 'focus' }).regions[1]?.region, 'recorder', 'the band is in the tree');
  const lines = at(view, 'focus', 60, socrates, look);
  assert.ok(lines.length > 0 && !lines.some((line) => line.includes('THE RECORD')), lines.join('\n'));
  // Until P-b2 draws it, the band changes nothing on the pane.
  assert.deepEqual(lines, at({ ...view, recorder: null }, 'focus', 60, socrates, look));
});

test('an estimated tally marks its calls and its counts', () => {
  const shown = at(tweak({ activity: { tally_estimated: true } }), 'standard', 60);
  assert.ok(shown.includes('ACTIVITY  ~11 tools  4.2s waited'), shown.join(' | '));
  assert.ok(shown.includes('  ~5 read · ~1 written · +~41 bash'));
  // H's counts row and tally row carry the same marks beside the sprite (recorder spec §6.2, D205).
  const open = at(tweak({ activity: { tally_estimated: true } }), 'focus', 80).map((line) => line.replace(/^[ ▀▄█]{12} {2}/, '').trim());
  assert.ok(open.includes('ACTIVITY ~11 tools  4.2s waited   FILES 6'), open.join(' | '));
  assert.ok(open.includes('~5 read · ~1 written · +~41 bash'), open.join(' | '));
});

test('the findings line on a card below CARD_FLOOR keeps its count whole and gives the top finding what is left', () => {
  const card = (width: number) => at(tweak({ findings: { count: 123 } }), 'card', width).find((line) => /reported/.test(line) || line === '') ;
  assert.equal(card(32), '123 reported  ▲ token expiry de…');
  assert.equal(card(30), '123 reported  ▲ token expiry …');
  assert.equal(card(14), '123 reported', 'no room for a finding');
  assert.ok(!at(tweak({ findings: { count: 123 } }), 'card', 8).some((line) => line.includes('rep')), 'too narrow for the count: none of it');
});

test('the report rule never drops its id: the label goes first, then the store, then the size (D183 (7), §6.6)', () => {
  const rule = (width: number, look?: Look) => at(stopped, 'focus', width, plain, look).find((line) => line.includes('3f9a5d1c')) ?? '';
  assert.equal(rule(60), '— REPORT — 4.1 kB · transcript · 3f9a5d1c —');
  // d9: a 20-character label at 56 columns, one cell short of drawing it.
  const twenty: Look = { labels: { report: 'T'.repeat(20) }, closing: null };
  assert.equal(rule(57, twenty), `— ${'T'.repeat(20)} — 4.1 kB · transcript · 3f9a5d1c —`);
  assert.equal(rule(56, twenty), '— 4.1 kB · transcript · 3f9a5d1c —');
  assert.equal(rule(33), '— 4.1 kB · 3f9a5d1c —');
  assert.equal(rule(20), '— 3f9a5d1c —');
});

test('the legend leaves out a part with nothing in it', () => {
  const shown = at(tweak({ tokens: { thinking: 0, output: 9800 } }), 'standard', 80);
  const legend = shown[shown.findIndex((line) => line.startsWith('TOKENS')) + 2] ?? '';
  assert.ok(legend.includes('▒ output 9.8k') && !legend.includes('▚') && !legend.includes('thinking'), legend);
});

test('an action clips and keeps its age whole', () => {
  const v = tweak({ activity: { latest: 'Read src/auth/session.ts', age_s: 42 } });
  const line = (width: number) => paint(applyLayout(layout, v, plain, { tier: 'focus' }), { width }).find((l) => l.includes('\u203a')) as string;
  assert.equal(line(40).trim(), '\u203a Read src/auth/session.ts 42s');
  assert.equal(line(20).trim(), '\u203a Read src/au\u2026 42s');
  assert.equal(line(8).trim(), '\u203a 42s', 'no room for the action: its mark and age');
});

test('an action sharing the tally line clips to the room left, keeping its age', () => {
  const v = tweak({ activity: { latest: 'Read src/auth/session.ts', age_s: 42 } });
  for (const width of [43, 50, 60]) {
    const line = tile(v, width)[2] as string;
    assert.ok(line.startsWith('5 read · 1 written · +41 bash  › ') && line.endsWith(' 42s') && cells(line) <= width, `${width}: ${line}`);
  }
});

test('the findings header counts each severity after the total, least severe dropping first (D175)', () => {
  const items = ['low', 'critical', 'medium', 'high', 'info', 'warning', 'high', undefined].map((severity, n) => ({ severity, title: `t${n}` }));
  const head = (width: number, cut = false) =>
    at(tweak({ status: { signal: 'done', stop: 'handback' }, findings: { count: items.length, cut, items } }), 'focus', width).find((line) => line.startsWith('FINDINGS'));
  assert.equal(head(100), 'FINDINGS  8 reported  ▲ 1 critical  ▲ 2 high  ● 1 medium  ○ 1 low  ○ 1 info  ○ 2 unrated');
  assert.equal(head(43), 'FINDINGS  8 reported  ▲ 1 critical', 'one cell short of the next count');
  assert.equal(head(44), 'FINDINGS  8 reported  ▲ 1 critical  ▲ 2 high');
  assert.equal(head(100, true), 'FINDINGS  8+ reported  ▲ 1+ critical  ▲ 2+ high  ● 1+ medium  ○ 1+ low  ○ 1+ info  ○ 2+ unrated', 'a floor is a floor in each count');
  const rows = at(tweak({ status: { signal: 'done', stop: 'handback' }, findings: { count: items.length, items } }), 'focus', 100);
  const from = rows.findIndex((line) => line.startsWith('FINDINGS')) + 1;
  assert.deepEqual(rows.slice(from, from + 3), ['  ▲ t1', '  ▲ t3', '  ▲ t6'], 'most severe first');
  const done = { signal: 'done', stop: 'handback' } as const;
  assert.equal(at(tweak({ status: done, findings: { state: 'pending', trust: null, count: 0, items: [] } }), 'focus', 100).find((line) => line.startsWith('FINDINGS')), 'FINDINGS  pending');
  assert.equal(at(tweak({ status: done, findings: { state: 'unavailable', trust: null, count: 0, items: [] } }), 'focus', 100).find((line) => line.startsWith('FINDINGS')), 'FINDINGS  not counted');
});

test('a table in a report body is laid out to the pane, and a body with none wraps as before (D176)', () => {
  const lines = ['Findings:', '| Agent | Score |', '|---|--:|', '| docs-validator | 83 |', '| laozi | 7 |', 'done'];
  const shown = at(stopped, 'focus', 60, plain, undefined, { report: { label: null, lines } });
  const from = shown.indexOf('Findings:');
  assert.deepEqual(shown.slice(from, from + 6), ['Findings:', 'Agent           Score', '──────────────  ─────', 'docs-validator     83', 'laozi               7', 'done']);
});

// D180: the rows read as a table, columns measured over every agent in the view.

const treeOf = (v: PaneView) => applyLayout(layout, v, plain, { tier: 'row' });
const PENDING = { findings: { state: 'pending' as const, trust: null, count: 0, items: [] } };
const fleet = [
  named('code-optimizer', { ...PENDING, tokens: { total_effective: 51_500 } }),
  named('perverse-outcome-detector', { status: { signal: 'done' }, tokens: { total_effective: 210_500 } }),
  named('test-architect', { status: { signal: 'done' }, findings: { state: 'unavailable', trust: null, count: 0, items: [] }, tokens: { total_effective: 9_100 } }),
];
const table = (width: number, vs: readonly PaneView[] = fleet, all: readonly PaneView[] = vs) => {
  const columns = rowColumns(all.map(treeOf));
  return { columns, rows: vs.map((v) => paintStyled(treeOf(v), { width, columns })[0]!), heading: rowHeading(columns, width).text };
};
const startOf = (line: string, part: string) => cells(line.slice(0, line.indexOf(part)));
const endOf = (line: string, part: string) => startOf(line, part) + cells(part);

test('table rows start each cell where every other row starts it, under a heading that names them (D180)', () => {
  const { rows, heading } = table(100);
  const texts = rows.map((r) => r.text);
  assert.ok(heading.startsWith('agent  '), heading);
  const status = startOf(heading, 'status');
  for (const line of texts) assert.equal(startOf(line, line.includes('working') ? '● working' : '■ done'), status, line);
  // Totals end where `tokens` ends; shares end where `cache` ends; findings start where `findings` does.
  const totals = ['51.5k', '210.5k', '9.1k'];
  texts.forEach((line, k) => assert.equal(endOf(line, totals[k] as string), endOf(heading, 'tokens'), line));
  for (const line of texts) assert.equal(endOf(line, '93%'), endOf(heading, 'cache'), line);
  assert.deepEqual(texts.map((line) => line.slice(line.indexOf('93%') + 5)), ['pending', '2 reported', 'not counted']);
  for (const line of texts) assert.equal(startOf(line, line.slice(line.indexOf('93%') + 5)), startOf(heading, 'findings'), line);
});

test('under the heading a cell drops the words the heading says, and a count keeps `reported`', () => {
  const [working, done] = table(100).rows.map((r) => r.text);
  assert.ok(!working?.includes('cache 93%') && !working?.includes('findings pending'), working);
  assert.ok(done?.endsWith('2 reported'), done);
});

test('the state cell is marked where its column starts', () => {
  const { rows, heading } = table(100);
  for (const r of rows) assert.deepEqual(r.spans.filter((s) => 'state' in s.mark).map((s) => s.at), [startOf(heading, 'status')], r.text);
});

test('widths come from every agent given, shown or not, and a name past the cap clips', () => {
  const long = named('x'.repeat(60), { tokens: { total_effective: 1_234_000 } });
  const shown = table(120, fleet.slice(0, 2), [...fleet, long]);
  assert.equal(shown.columns.name, NAME_CAP);
  assert.equal(shown.columns.total, cells('1.2M') > cells('tokens') ? cells('1.2M') : cells('tokens'));
  assert.equal(startOf(shown.rows[0]!.text, '●'), NAME_CAP + 2, 'the off-screen name widened the column');
  const clipped = table(120, [long]).rows[0]!.text;
  assert.ok(clipped.startsWith('o ' + 'x'.repeat(NAME_CAP - 3) + '…'), clipped);
});

test('a narrow table drops the cache column first, then findings, from every row and the heading at once', () => {
  // Status 9, totals 6, cache 5, findings 11, gaps 2: the name keeps 8 at 47 with all, 40 without cache, 28 with neither.
  const shape = (w: number) => {
    const { rows, heading } = table(w);
    return [heading.includes('cache'), heading.includes('findings'), rows.every((r) => r.text.includes('%')), rows.some((r) => r.text.endsWith('reported'))];
  };
  assert.deepEqual([47, 46, 40, 39, 28].map(shape), [
    [true, true, true, true],
    [false, true, false, true],
    [false, true, false, true],
    [false, false, false, false],
    [false, false, false, false],
  ]);
  for (const w of [100, 80, 70, 60, 50, 40, 30, 24]) {
    const { rows, heading } = table(w);
    for (const line of [heading, ...rows.map((r) => r.text)]) assert.ok(cells(line) <= w, `${w}: ${line}`);
    const status = startOf(heading, 'status');
    for (const r of rows) assert.equal(r.spans.find((s) => 'state' in s.mark)?.at, status, `${w}: ${r.text}`);
  }
});

test('a table cell is marked with its state\'s tone, and a heading word wider than every cell sets its column', () => {
  const blocked = named('waiter', { status: { signal: 'blocked', block_s: 60 }, tokens: { total_effective: 9_100 } });
  const { rows, heading } = table(100, [blocked]);
  assert.deepEqual(rows[0]?.spans.find((s) => 'state' in s.mark)?.mark, { state: 'attention' });
  // `9.1k` is narrower than `tokens`, so the column is the heading's and the total ends where it ends.
  assert.equal(endOf(rows[0]!.text, '9.1k'), endOf(heading, 'tokens'));
});
