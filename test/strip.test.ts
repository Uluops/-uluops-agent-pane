// The grid's strips (recorder spec §5.2, §5.5; checks c4's strip clauses, c5, c6, c7): the `line` form at
// `card` and `standard`, spend over tools pinned to the foot with its axis in the bottom border, and the
// `inline` form on a tile, the tools lane alone where a row exists.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type Layout, type PaneTree, type RecorderNode } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { composeCanvas, textOf, type PaintedPane } from '../src/compose.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import type { Bucket, FileOp, ToolClass } from '../src/fold.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, type Looks, type Status } from '../src/frame.js';
import type { PaneEvent } from '../src/normalize.js';
import { paintPane } from '../src/paint.js';
import type { PaneView, ViewHealth } from '../src/project.js';
import { peakRate, stripCells, type StripSpan } from '../src/recorder.js';
import type { Theme } from '../src/resolve.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;

const T0 = 1_794_873_600_000;
type Part = { starts?: Partial<Record<ToolClass, number>>; ops?: Partial<Record<FileOp, number>>; spend?: number; busy?: boolean };
const bucket = ({ starts = {}, ops = {}, spend = 0, busy = false }: Part): Bucket => ({
  starts: { read: 0, write: 0, bash: 0, mcp: 0, agent: 0, other: 0, ...starts },
  busy,
  ops: { read: 0, search: 0, glob: 0, edit: 0, write: 0, ...ops },
  spend,
});
const traceOf = (parts: Record<number, Part>) => ({
  level: 0,
  buckets: Object.entries(parts).map(([at, p]) => [Math.floor((T0 + Number(at) * 1000) / 1000), bucket(p)] as const),
});
const node = (mode: RecorderNode['mode'], more: Partial<RecorderNode> = {}): RecorderNode => ({
  region: 'recorder',
  mode,
  trace: traceOf({ 0: { starts: { read: 1 }, spend: 400 }, 1: { starts: { write: 1 }, spend: 100 } }),
  open: null,
  spans: [],
  born: T0,
  stop: null,
  writing: null,
  worst: null,
  estimated: false,
  partial: false,
  tokens: true,
  hooks: true,
  ...more,
});
const span = (from: number, to: number, live = true): StripSpan => ({ start: T0 + from * 1000, end: T0 + to * 1000, live, held: live });

test('c4: a `line` strip is spend over tools, a tile\'s the tools lane alone, every cell the width, no label and no ~', () => {
  const card = stripCells(node('line'), span(0, 33), 34);
  assert.equal(card.lines.length, 2);
  for (const line of card.lines) assert.equal(cells(line), 34, line);
  assert.equal(card.lines[0]?.slice(0, 2), '▇▄', 'spend first, from the first cell: no label column');
  assert.equal(card.lines[1]?.slice(0, 2), 'RW');
  assert.equal(cells(card.axis ?? ''), 34, 'its axis, for the border');
  const tile = stripCells(node('inline'), span(0, 23), 24);
  assert.deepEqual(tile.lines.map((l) => l.slice(0, 2)), ['RW']);
  assert.equal(tile.axis, undefined, 'a tile draws no axis');
  // Honesty stays on the pane's own lines (D211): a strip draws the same cells either way.
  assert.deepEqual(stripCells(node('line', { estimated: true, partial: true }), span(0, 33), 34).lines, card.lines);
  // No tokens: `—` across the spend lane, as in the band.
  assert.equal(stripCells(node('line', { tokens: false }), span(0, 33), 34).lines[0], '—'.repeat(34));
  // Under eight cells nothing is drawn.
  assert.deepEqual(stripCells(node('line'), span(0, 33), 7).lines, []);
  assert.equal(stripCells(node('inline'), span(0, 33), 8).lines.length, 1);
});

test('c4: tiles never set the frame\'s top; a `line` strip\'s cells are the full width', () => {
  assert.equal(peakRate(node('inline'), span(0, 23), 24), 0, 'a tile draws no spend');
  assert.equal(peakRate(node('line'), span(0, 33), 34), 400, 'second 0\'s bucket: 400 a second');
  // The top is a bucket rate (D271), so `n` shows through the display level (D270). At 70 s, 34 cells are
  // 2.13 s wide, so seconds 0 and 1 merge into one 2 s bucket, 500 tokens, 250 a second; 41 cells are
  // 1.76 s wide and keep 1 s buckets, 400 a second. The band keeps its label: 34 cells in 41.
  assert.equal(peakRate(node('line'), span(0, 70), 34), 250);
  assert.equal(peakRate(node('full'), span(0, 70), 41), 250, 'the band: 34 cells');
  assert.equal(peakRate(node('line'), span(0, 70), 41), 400, 'a strip: 41 cells');
});

test('c4, f7: one second later a stopped member moves only where b4 allows; a start moved back re-fits it, every mark by `at`', () => {
  // A member stopped at 12 s in a live wave (§5.1): its support's case order cuts its last bucket at its
  // stop, though the span runs on (D269). One `Scale` for both frames.
  const n = node('line', { trace: traceOf({ 0: { starts: { read: 1 }, spend: 400 }, 3: { starts: { bash: 1 }, spend: 100 }, 6: { spend: 200 }, 11: { starts: { write: 1 }, spend: 50 } }), stop: T0 + 11_500 });
  const scale = { top: 400, estimated: false };
  const a = stripCells(n, span(0, 20), 34, scale).lines;
  const b = stripCells(n, span(0, 21), 34, scale).lines;
  for (const k of [0, 1]) assert.equal(b[k]?.slice(0, 21), a[k]?.slice(0, 21), `lane ${k}`);
  assert.equal([...(a[1] ?? '')][11], '■', `the stop in its cell: ${a[1]}`);
  assert.equal([...(a[1] ?? '')].slice(12).join('').trim(), '', 'nothing past it: the last bucket is cut at the stop');
  // The wave's start moved back 1.5 s (a member born earlier drew its first call): one `T`, 34 s, so each
  // second's marks sit at `floor(t − s)` under the new start, one cell later (P-e gives up D198's epoch).
  const late = [...(stripCells(n, span(1.5, 20), 34, scale).lines[1] ?? '')];
  const early = [...(stripCells(n, span(0, 20), 34, scale).lines[1] ?? '')];
  assert.deepEqual([late.indexOf('B'), early.indexOf('B')], [2, 3], `the bash start at 3.5 s, its bucket's midpoint: ${late.join('')} / ${early.join('')}`);
  assert.deepEqual([late.indexOf('■'), early.indexOf('■')], [10, 11]);
});

// c5, c6: through `paint`, on the sample view's own trees.
const sample = json<PaneView>('sample.view.json');
const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null }, activity: { ...sample.activity, tally_estimated: false } };
const theme = json<Theme>('socrates.theme.json');
const treeOf = (v: PaneView, tier: string, layout: Layout = DEFAULT_LAYOUT) => applyLayout(layout, v, theme, { tier, ordinal: null });
const wave: StripSpan = { start: T0, end: T0 + 40_000, live: true, held: true };
const draw = (tree: PaneTree, width: number, rows: number | undefined) =>
  paintPane(tree, { width, ...(rows === undefined ? {} : { rows }), span: wave });
const tally = '5 read · 1 written · +41 bash';

test('c5: a tile draws its strip in a spare row, else in the tally\'s, else nowhere, and the action keeps its row', () => {
  const tile = treeOf(view, 'tile');
  const text = (rows: number, width = 36, t = tile) => draw(t, width, rows).lines.map((l) => l.text);
  const isStrip = (line: string | undefined) => /^[RWB▬■ ]+$/.test(line ?? '') && /[RWB]/.test(line ?? '');
  // Five inside rows: header, tokens, tally, action, strip.
  const five = text(5);
  assert.equal(five.length, 5, five.join('\n'));
  assert.equal(five[2], tally);
  assert.ok(five[3]?.startsWith('›'), 'the action');
  assert.ok(isStrip(five[4]), five.join('\n'));
  // Four: the tally gives its row up. It shares the action's line where 12 cells of action fit beside it…
  const wide = text(4, 60);
  assert.equal(wide.length, 4, wide.join('\n'));
  assert.ok(wide[2]?.startsWith(`${tally}  ›`), wide.join('\n'));
  assert.ok(isStrip(wide[3]));
  // …and at 80 columns it never does, so it goes.
  const narrow = text(4, 36);
  assert.deepEqual([narrow.length, narrow[2]?.startsWith('›'), isStrip(narrow[3])], [4, true, true], narrow.join('\n'));
  // A partial agent keeps its tally and its `~`, and draws no strip.
  const partial = treeOf({ ...view, activity: { ...view.activity, tally_estimated: true } }, 'tile');
  const kept = text(4, 36, partial);
  assert.equal(kept.length, 4, kept.join('\n'));
  assert.ok(kept[2]?.startsWith('~5 read'), kept.join('\n'));
  assert.ok(kept[3]?.startsWith('›'));
  assert.ok(!kept.some(isStrip), 'no strip');
  // Three: header, tokens and the shared line; no strip.
  const three = text(3);
  assert.equal(three.length, 3);
  assert.ok(three[2]?.includes('›'), 'the action is there at every height');
  assert.ok(!three.some(isStrip));
  // No rows given: nothing is spare, and no strip is placed.
  assert.ok(!draw(tile, 36, undefined).lines.some((l) => isStrip(l.text)));
});

test('c6: at card and standard the strip fills the last two inside rows, and no pane paints past them', () => {
  for (const [tier, width, rows] of [['card', 34, 11], ['standard', 36, 24], ['standard', 60, 40]] as const) {
    const painted = draw(treeOf(view, tier), width, rows);
    const text = painted.lines.map((l) => l.text);
    assert.equal(text.length, rows, `${tier}: ${text.join('\n')}`);
    assert.match(text.at(-1) ?? '', /^[RWB▬ ]+$/, `${tier}: tools last`);
    assert.match(text.at(-2) ?? '', /^[▁▂▃▄▅▆▇ ]+$/, `${tier}: spend above it`);
    assert.equal(cells(painted.bottom ?? ''), width, 'its axis comes with it');
  }
  // Without `rows`, nothing is pinned: the strip follows the regions.
  const loose = draw(treeOf(view, 'card'), 34, undefined).lines.map((l) => l.text);
  assert.ok(!loose.includes(''), 'no padding');
});

test('c6: a pane too short cuts upward from above the action, never the header or the action; past that, lines run over', () => {
  const tree = treeOf(view, 'standard');
  const full = draw(tree, 60, 60).lines.map((l) => l.text).filter((l) => l !== '');
  const header = (draw({ ...tree, regions: tree.regions.slice(0, 1) }, 60, 60).lines).length;
  const action = full.findIndex((l) => l.trimStart().startsWith('›'));
  assert.ok(header >= 1 && action > header, full.join('\n'));
  // Two rows short: the two lines over the action go, the rest stay in order.
  const short = full.length - 2;
  const cut = draw(tree, 60, short).lines.map((l) => l.text);
  assert.equal(cut.length, short, cut.join('\n'));
  assert.deepEqual(cut.slice(0, action - 2), full.slice(0, action - 2), 'everything above the cut, kept');
  assert.equal(cut[action - 2], full[action], 'the action, moved up two');
  assert.deepEqual(cut.slice(-2), full.slice(-2), 'the strip, pinned');
  // No room even for header and action: nothing more is cut, and the lines run past `rows`.
  const tight = draw(tree, 60, header + 2).lines.map((l) => l.text);
  assert.deepEqual(tight.slice(0, header), full.slice(0, header), 'the header whole');
  assert.equal(tight[header], full[action], 'then the action');
  assert.equal(tight.length, header + 3, 'and the strip under it, past the rows');
});

// c7: the axis in the border, through `compose`.
const pane = (more: Partial<PaintedPane>): PaintedPane => ({ id: 'a', tier: 'card', x: 0, y: 0, w: 13, h: 4, lines: ['x', 'y'], ...more });
const edge = (p: PaintedPane, cursor: string | null = null) => textOf(composeCanvas([p], '', { cols: 13, rows: 5 }, cursor))[4];

test('c7: the axis sits in the bottom border from the first inside column, the corners stay, the edge fills its blanks', () => {
  assert.equal(edge(pane({ bottom: '0s  5s now ' })), '└0s──5s─now─┘');
  assert.equal(edge(pane({ bottom: '0s  5s now ' }), 'a'), '└0s━━5s━now━┘', 'the cursor\'s edge, the axis kept');
  assert.equal(edge(pane({})), '└───────────┘', 'no axis, the plain edge');
  // Lines lost below outrank the axis.
  const lost = edge(pane({ bottom: '0s  5s now ', lines: ['1', '2', '3', '4'] })) ?? '';
  assert.match(lost, /↓/, lost);
  assert.doesNotMatch(lost, /0s|now/, 'and the axis goes');
});

// Through `frame`: real panes as cards and tiles.
const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
let serial = 0;
const ev = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3', event_id: `s${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'],
});
const run = (agent: string, t: number, calls: number, spend = 300) => [
  ev(agent, 'agent_spawned', t, { agent: { name: `scout-${agent}`, agent_type: 'explorer' }, task_summary: 'look' }),
  ...Array.from({ length: calls }, (_, i) => [
    ev(agent, 'tool_call', t + 1000 + i * 4000, { call_id: `${agent}${i}`, tool: 'Read', phase: 'start' }),
    ev(agent, 'tool_call', t + 2500 + i * 4000, { call_id: `${agent}${i}`, phase: 'end' }),
    ev(agent, 'token_delta', t + 2600 + i * 4000, { input: spend, cached_input: 0, cache_creation: 0, cache_read: 0, output: 10, thinking: 0, accuracy: 'exact' }),
  ]).flat(),
];
const at = (events: PaneEvent[], vp: { cols: number; rows: number }, now = T0 + 40_000) => frame(foldAll(NO_FACTS, events), HEALTH, now, vp, {}, STATUS, LOOKS);

test('c4, c7: cards share one spend top and one wave\'s axis, drawn in their bottom borders', () => {
  const f = at([...run('a', T0, 6, 3000), ...run('b', T0 + 500, 6, 300)], { cols: 80, rows: 24 });
  assert.ok(f.plan.placements.every((p) => p.tier === 'card'), f.plan.placements.map((p) => p.tier).join());
  const spend = f.rows.filter((r) => /│[▁▂▃▄▅▆▇ ]+│/.test(r) && /[▁-▇]/.test(r));
  assert.equal(spend.length, 1, f.rows.join('\n'));
  const [loud, quiet] = (spend[0] ?? '').split('││');
  assert.ok(loud?.includes('▇'), 'the louder pane reaches the top');
  assert.ok(!quiet?.includes('▇') && /[▁-▆]/.test(quiet ?? ''), `the quieter is scaled to it: ${quiet}`);
  const bottoms = f.rows.filter((r) => r.startsWith('└0s'));
  assert.equal(bottoms.length, 1, f.rows.join('\n'));
  const [left, right] = (bottoms[0] ?? '').split('┘└');
  assert.equal(left?.slice(1).replaceAll('━', '─'), right?.replace(/┘$/, ''), 'one wave, one axis');
});

test('c5: tiles draw the tools lane and no axis', () => {
  const events = Array.from({ length: 12 }, (_, k) => run(String.fromCharCode(97 + k), T0 + k * 100, 4)).flat();
  const f = at(events, { cols: 80, rows: 24 });
  assert.ok(f.plan.placements.some((p) => p.tier === 'tile'), f.plan.placements.map((p) => p.tier).join());
  assert.ok(!f.rows.some((r) => /└\S*\d+s/.test(r)), 'no ticks in a tile\'s border');
  for (const row of f.rows) assert.ok(cells(row) <= 80, row);
});
