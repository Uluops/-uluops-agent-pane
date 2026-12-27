// The open pane's band (recorder spec §3, §4, checks b1–b7). `stripCells` is tested on hand-built nodes,
// so each mark's case is the only thing in its band; b1 then draws real panes through `paint` and `frame`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, STATE_GLYPHS, type Layout, type RecorderNode, type Severity } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import type { Bucket, ToolClass, FileOp } from '../src/fold.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, type Looks, type Status } from '../src/frame.js';
import type { PaneEvent } from '../src/normalize.js';
import { paint } from '../src/paint.js';
import type { PaneView, ViewHealth } from '../src/project.js';
import { drawnLength, gridOf, peakRate, stripCells, type StripSpan } from '../src/recorder.js';
import { DRAW_MS } from '../src/tty.js';
import type { Theme } from '../src/resolve.js';
import { TAPE } from '@uluops/agent-pane-theme/words';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;

const T0 = 1_794_873_600_000; // a multiple of 256 s, so a bucket of any level used here starts where the band does
type Part = { starts?: Partial<Record<ToolClass, number>>; ops?: Partial<Record<FileOp, number>>; spend?: number; busy?: boolean };
const bucket = ({ starts = {}, ops = {}, spend = 0, busy = false }: Part): Bucket => ({
  starts: { read: 0, write: 0, bash: 0, mcp: 0, agent: 0, other: 0, ...starts },
  busy,
  ops: { read: 0, search: 0, glob: 0, edit: 0, write: 0, ...ops },
  spend,
});
/** Buckets by second from T0 at level 0, or by `2^level` seconds. */
const traceOf = (parts: Record<number, Part>, level = 0) => ({
  level,
  buckets: Object.entries(parts).map(([at, p]) => [Math.floor((T0 + Number(at) * 1000) / (1000 * 2 ** level)), bucket(p)] as const),
});
const node = (more: Partial<RecorderNode> = {}): RecorderNode => ({
  region: 'recorder',
  mode: 'full',
  trace: traceOf({ 0: { starts: { read: 1 }, spend: 10 } }),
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
const live = (seconds: number): StripSpan => ({ start: T0, end: T0 + seconds * 1000, live: true, held: true });
const done = (seconds: number): StripSpan => ({ start: T0, end: T0 + seconds * 1000, live: false, held: false });
const W = 47; // 40 cells
const band = (n: RecorderNode, span: StripSpan, width = W) => stripCells(n, span, width).lines;
/** A lane's cells, the label column cut off. */
const lane = (lines: readonly string[], word: string) => {
  const line = lines.find((l) => l.slice(1, 6) === word.padEnd(5)) ?? '';
  return [...line].slice(7);
};
const labelOf = (lines: readonly string[], word: string) => lines.find((l) => l.slice(1, 6) === word.padEnd(5))?.slice(0, 7);

test('the band is eight rows, each exactly the width, and nothing below eight cells (§3.3, D198)', () => {
  for (const width of [15, 47, 78, 118]) {
    const lines = band(node(), live(30), width);
    assert.equal(lines.length, 8, `${width}`);
    for (const line of lines) assert.equal(cells(line), width, `${width}: ${line}`);
  }
  assert.deepEqual(band(node(), live(30), 14), [], 'inside 14: 7 cells, under the floor');
  assert.equal(lane(band(node(), live(30), 15), 'tools').length, 8);
});

test('b5: uniform spend draws one height, and a bucket wider than a cell keeps its sum', () => {
  // Three hours at 32 s buckets, 100 tokens each, over 71 cells of 152 s: resampled by overlap, every cell
  // holds the same rate however the 128 s display buckets fall across its edges (P-e, §3.7; f3 is exact).
  const parts: Record<number, Part> = {};
  for (let t = 0; t < 10_800; t += 32) parts[t] = { spend: 100 };
  const flat = lane(band(node({ trace: traceOf(parts, 5) }), done(10_800), 7 + 71), 'spend');
  assert.equal(flat.filter((ch) => ch !== ' ').length, 71, `a done band fills its width: ${flat.join('')}`);
  assert.deepEqual([...new Set(flat.slice(0, 70))], ['▇'], `no beat: ${flat.join('')}`);
  // One 64 s bucket over 1 s cells: its letter once, at its support's midpoint (31.5 s, the span ending at
  // 63 s), its busy across, its spend shared by overlap.
  const wide = stripCells(node({ trace: traceOf({ 0: { starts: { read: 1 }, spend: 640, busy: true } }, 6) }), done(63), 7 + 71);
  const tools = lane(wide.lines, 'tools');
  assert.equal(tools.filter((ch) => ch === 'R').length, 1, tools.join(''));
  assert.equal(tools[31], 'R', tools.join(''));
  assert.equal(tools[0], '▬', 'busy marks the rest');
  assert.equal(wide.top * 64, 640, 'the top is the bucket\'s spend over its width, 64 s (D271)');
  assert.ok(wide.lines[1]?.startsWith('≥64s'), `the axis says the bucket is wider: ${wide.lines[1]}`);
  assert.ok(!band(node(), done(63), 78)[1]?.startsWith('≥'), 'not when it isn\'t');
});

test('b7: the highest class takes a cell, an open call runs to the stop, and the finding sits before ■', () => {
  const writes = node({ trace: traceOf({ 0: { starts: { read: 5, write: 1 } } }) });
  assert.equal(lane(band(writes, live(10)), 'tools')[0], 'W', 'a write among 5 reads');
  const order: [NonNullable<Part['starts']>, string][] = [
    [{ read: 1, other: 1 }, 'O'], [{ other: 1, agent: 1 }, 'A'], [{ agent: 1, mcp: 1 }, 'M'], [{ mcp: 1, bash: 1 }, 'B'], [{ bash: 1, write: 1 }, 'W'],
  ];
  for (const [starts, letter] of order) assert.equal(lane(band(node({ trace: traceOf({ 0: { starts } }) }), live(10)), 'tools')[0], letter);
  // Killed with a call open: ▬ from its start to the cell before the stop, then ■.
  const killed = band(node({ open: T0 + 3000, stop: T0 + 9000 }), done(9));
  assert.equal(lane(killed, 'tools').slice(0, 10).join(''), 'R  ▬▬▬▬▬▬■');
  const found = band(node({ stop: T0 + 9000, worst: 'high' }), done(9));
  assert.equal(lane(found, 'tools').slice(8, 10).join(''), '▲■', 'the finding, then the stop');
  assert.equal(lane(band(node({ stop: T0, worst: 'medium' }), done(0)), 'tools')[0], '●', 'a stop in the first cell: the finding over it');
  assert.ok(!lane(band(node({ worst: 'high' }), live(9)), 'tools').includes('▲'), 'no finding while live');
  assert.ok(!lane(band(node(), live(9)), 'tools').includes('■'), 'no stop while live');
});

test('b7: the highest op takes a cell, and spend rises on a square root', () => {
  const texts = (ops: Part['ops'] & object) => lane(band(node({ trace: traceOf({ 0: { ops } }) }), live(5)), 'texts')[0];
  assert.equal(texts({ read: 3, write: 1 }), '█');
  assert.equal(texts({ glob: 1, edit: 1 }), '▪');
  assert.equal(texts({ search: 1, glob: 1 }), '✻');
  assert.equal(texts({ read: 1, search: 1 }), '∘');
  assert.equal(texts({ read: 1 }), '·');
  const spend = lane(band(node({ trace: traceOf({ 0: { spend: 100 }, 1: { spend: 50 }, 2: { spend: 10 }, 3: { spend: 1 } }) }), live(5)), 'spend');
  assert.equal(spend.slice(0, 4).join(''), '▇▅▃▁', 'ceil(7 √(v / top)): 7, 5, 3, 1');
});

test('b7: an open call draws from its start to the end cell while live', () => {
  const tools = lane(band(node({ open: T0 + 4000 }), live(9)), 'tools');
  assert.equal(tools.slice(0, 10).join(''), 'R   ▬▬▬▬▬▬');
  assert.equal(tools[10], ' ', 'and not past it');
});

test('b6: each flag marks its lane, and only its lane', () => {
  const base = band(node(), live(10));
  for (const word of ['tools', 'texts', 'spend', 'waits']) assert.equal(labelOf(base, word), ` ${word.padEnd(5)} `, word);
  const partial = band(node({ partial: true }), live(10));
  assert.deepEqual(['tools', 'texts', 'spend', 'waits'].map((w) => labelOf(partial, w)?.[0]), ['~', '~', ' ', ' ']);
  const estimated = band(node({ estimated: true }), live(10));
  assert.deepEqual(['tools', 'texts', 'spend', 'waits'].map((w) => labelOf(estimated, w)?.[0]), [' ', ' ', '~', ' ']);
  const stopped = band(node({ estimated: true, tokens: false }), live(10));
  assert.equal(lane(stopped, 'spend').join(''), '—'.repeat(40), 'the meter stopped: — across the lane');
  assert.equal(labelOf(stopped, 'spend'), ' spend ', 'no ~ beside —');
  assert.ok(!stopped.at(-2)?.includes('▇'), 'and no scale in the key');
  const blind = band(node({ hooks: false, spans: [{ from: T0 + 2000, to: T0 + 5000, end: 'answered' }] }), live(10));
  assert.equal(lane(blind, 'waits').join('').trimEnd(), 'no hooks');
  assert.ok(blind.at(-2)?.includes('no hooks'), 'the key says so');
});

test('b6: waits draw how each block was held, and ~ only once one has ended', () => {
  const waits = (spans: RecorderNode['spans'], span = live(10)) => {
    const lines = band(node({ spans }), span);
    return { marks: lane(lines, 'waits').slice(0, 11).join(''), mark: labelOf(lines, 'waits')?.[0] };
  };
  assert.deepEqual(waits([{ from: T0 + 2000, to: T0 + 5000, end: 'answered' }]), { marks: '  ⏸═══     ', mark: '~' });
  assert.deepEqual(waits([{ from: T0 + 2000, to: T0 + 5000, end: 'next' }]), { marks: '  ⏸┄┄┄     ', mark: '~' });
  assert.deepEqual(waits([{ from: T0 + 2000, to: null, end: 'open' }]), { marks: '  ⏸≈≈≈≈≈≈≈≈', mark: ' ' }, 'still held, live: to the end cell');
  assert.deepEqual(waits([{ from: T0 + 2000, to: null, end: 'open' }], done(10)), { marks: '  ⏸        ', mark: ' ' }, 'open on a stopped agent');
  assert.deepEqual(waits([{ from: T0 + 2000, to: null, end: 'over' }], done(10)), { marks: '  ⏸        ', mark: ' ' }, 'over: ended, nobody knows when');
  assert.deepEqual(waits([{ from: T0 + 2000, to: T0 + 6000, end: 'answered' }, { from: T0 + 4000, to: null, end: 'open' }]).marks, '  ⏸═⏸≈≈≈≈≈≈', 'a start wins its cell, a wait still held wins the rest');
});

test('b6: the flags follow the view fields they are read from (D205)', () => {
  const sample = json<PaneView>('sample.view.json');
  const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null }, activity: { ...sample.activity, tally_estimated: false } };
  const painted = (v: PaneView) => {
    const tree = applyLayout(json<Layout>('default.layout.json'), v, { theme_id: 'plain', sprite: { glyph: 'o' } }, { tier: 'focus' });
    const r = v.recorder as NonNullable<PaneView['recorder']>;
    return paint(tree, { width: 78, span: { start: r.born, end: r.born + 30_000, live: true, held: true } });
  };
  const base = painted(view);
  assert.equal(labelOf(base, 'tools')?.[0], ' ');
  assert.equal(labelOf(painted({ ...view, activity: { ...view.activity, tally_estimated: true } }), 'tools')?.[0], '~');
  assert.equal(labelOf(painted({ ...view, tokens: { ...view.tokens, accuracy: 'estimated' } }), 'spend')?.[0], '~');
  assert.equal(lane(painted({ ...view, tokens: { ...view.tokens, available: false } }), 'spend')[0], '—');
  assert.equal(lane(painted({ ...view, activity: { ...view.activity, waited_ms: null } }), 'waits').join('').trimEnd(), 'no hooks');
});

test('b3: the band shares a glyph with the pane only where it means the same thing', () => {
  const full = band(
    node({
      trace: traceOf({ 0: { starts: { read: 1, write: 1 }, ops: { read: 1 }, spend: 50 }, 1: { starts: { bash: 1, mcp: 1, agent: 1, other: 1 }, ops: { search: 1, glob: 1, edit: 1, write: 1 }, busy: true }, 2: { starts: { mcp: 1 } }, 3: { starts: { agent: 1 } }, 4: { starts: { other: 1 } }, 5: { starts: { read: 1 } }, 6: { ops: { search: 1 } }, 7: { ops: { glob: 1 } }, 8: { ops: { edit: 1 } }, 9: { ops: { write: 1 } } }),
      open: T0 + 10_000,
      spans: [{ from: T0 + 1000, to: T0 + 3000, end: 'answered' }, { from: T0 + 4000, to: T0 + 6000, end: 'next' }, { from: T0 + 8000, to: null, end: 'over' }],
      stop: T0 + 15_000,
      worst: 'high',
    }),
    done(15),
  );
  const marks = new Set(['tools', 'texts', 'spend', 'waits'].flatMap((w) => lane(full, w)).filter((ch) => ch !== ' '));
  const theirs = new Map<string, string>([
    ...Object.entries(TAPE).map(([op, g]) => [g, `file ${op}`] as const),
    ['▲', 'finding'], ['●', 'finding'], ['○', 'finding'],
    ...STATE_GLYPHS.map((g) => [g, 'state'] as const),
    ...[...'█▓▒▚'].map((g) => [g, 'meter'] as const),
  ]);
  // Each glyph the band shares with the pane, and what it means in both places.
  const shared = [...marks].filter((g) => theirs.has(g)).sort();
  assert.deepEqual(shared, ['·', '■', '▪', '▲', '✻', '∘', '█', '⏸'].sort(), [...marks].join(''));
  // ■ is the stop on the band and `done` (stopped) in the header; ⏸ a block here and BLOCKED there; the
  // tape's marks are the file ledger's; ▲ the findings region's. Each the same thing in both places.
  // Two are older than the band and recorded, not fixed (b3): `●` a medium finding and the header's
  // `working`, and `█` the tape's write and the meter's input block.
  // The box-drawing that borders a pane, the selected one's above all, is no mark of the band's.
  const BORDER = [...'─│┌┐└┘━┃┏┓┗┛'];
  assert.deepEqual([...marks].filter((g) => BORDER.includes(g)), []);
});

test('b3: the worst finding is drawn with the findings region\'s own glyph', () => {
  const sample = json<PaneView>('sample.view.json');
  const layout = json<Layout>('default.layout.json');
  const severities: Severity[] = ['critical', 'high', 'medium', 'low', 'info', 'unrated'];
  for (const severity of severities) {
    const v: PaneView = { ...sample, findings: { ...sample.findings, items: [{ severity: severity === 'unrated' ? 'odd' : severity, title: 'x' }] } };
    const tree = applyLayout(layout, v, { theme_id: 'plain' }, { tier: 'focus' });
    const row = tree.regions.find((r) => r.region === 'findings');
    const glyph = row !== undefined && 'rows' in row ? row.rows[0]?.glyph : undefined;
    assert.equal(lane(band(node({ stop: T0 + 5000, worst: severity }), done(5)), 'tools')[4], glyph, severity);
  }
});

test('b4: a frame one second later moves only the end, the now, and what landed', () => {
  const n = node({
    trace: traceOf({ 0: { starts: { read: 1 }, ops: { read: 1 }, spend: 80 }, 6: { starts: { bash: 1 }, spend: 40, busy: true } }),
    spans: [{ from: T0 + 3000, to: T0 + 5000, end: 'answered' }],
  });
  const a = band(n, live(20));
  const b = band(n, live(21));
  for (const word of ['tools', 'texts', 'spend', 'waits']) assert.deepEqual(lane(b, word).slice(0, 20), lane(a, word).slice(0, 20), word);
  assert.deepEqual([a[0], a.at(-2), a.at(-1)], [b[0], b.at(-2), b.at(-1)], 'rules and key');
  assert.notEqual(a[1], b[1], '`now` moved');
  assert.equal((a[1] ?? '').indexOf('now') + 1, (b[1] ?? '').indexOf('now'));
});

test('b4: ticks are round times from the start, at most six, and none touches `now`', () => {
  const axis = (seconds: number, width = W) => band(node(), live(seconds), width)[1] ?? '';
  const words = (seconds: number) => (axis(seconds).slice(7).match(/\S+/g) ?? []);
  assert.deepEqual(words(30), ['0s', '10s', '20s', 'now'], '30s would touch now');
  assert.deepEqual(words(45), ['0s', '10s', '20s', '30s', 'now']);
  assert.ok(words(3600).filter((w) => w !== 'now').length <= 6, words(3600).join(' '));
  assert.deepEqual(words(3600).slice(0, 2), ['0s', '30m'], 'an hour: ten-minute ticks would be seven, so thirty');
  assert.deepEqual(band(node(), done(30))[1]?.slice(7).match(/\S+/g), ['0s', '10s', '20s', '30s'], 'stopped: no now, and room for the last tick');
});

test('d10: the 2-minute step, and the band\'s end label once its span has ended (recorder spec §6.9)', () => {
  const words = (span: StripSpan, width = 160) => band(node(), span, width)[1]?.slice(7).match(/\S+/g) ?? [];
  // c13's case: an 8-minute agent read `0s 5m` with nothing between. Live, the 8m tick touches `now` and goes.
  assert.deepEqual(words(live(480)), ['0s', '2m', '4m', '6m', 'now']);
  // Done, it gives way to the end label, which says it exactly.
  const eight = band(node(), done(500), 160)[1] ?? '';
  // The span's end is the last column (P-e, §3.7): the label ends there.
  assert.ok(/^ {7}0s +2m +4m +6m +8m 20s$/.test(eight), eight);
  assert.equal(eight.match(/8m/g)?.length, 1, 'the 8m tick gave way to `8m 20s`');
  // A 641 s agent: the 10m tick gives way to `10m 41s`, flush with the span's end cell.
  const ended = band(node(), done(641), 160)[1] ?? '';
  assert.deepEqual(ended.slice(7).match(/\S+/g), ['0s', '2m', '4m', '6m', '8m', '10m', '41s']);
  assert.ok(/ 8m +10m 41s/.test(ended), ended);
  // Live, the end label is `now`, as before.
  assert.ok(!(band(node(), live(641), 160)[1] ?? '').includes('41s'));
  // Above ten minutes the ladder steps by three: a 61-minute agent, `0s 30m`, and the 1h tick gives way to `1h 01m`.
  assert.deepEqual(words(done(3660)), ['0s', '30m', '1h', '01m']);
  // An 8-minute wave's card axis gains the 2m ticks, and carries no end label (the band's alone). Its end
  // is the last column, with no room for `8m` (P-e, §3.7).
  const card = stripCells(node({ mode: 'line' }), done(480), 60).axis ?? '';
  assert.deepEqual(card.match(/\S+/g), ['0s', '2m', '4m', '6m'], card);
  // A done band shorter than its width ends short of the last column, and its label ends with its span.
  const short = band(node(), done(30), W)[1] ?? '';
  assert.equal(short.indexOf('30s') + 3, 7 + 31, `the end label at the span's end cell, 30: ${short}`);
});

test('§3.5: the key names only what was drawn, and drops whole parts, lowest rank first', () => {
  const n = node({
    trace: traceOf({ 0: { starts: { read: 1 }, ops: { read: 1 }, spend: 9800 }, 2: { starts: { write: 1 }, ops: { edit: 1 }, busy: true }, 3: { busy: true } }),
    spans: [{ from: T0 + 4000, to: T0 + 6000, end: 'answered' }],
    stop: T0 + 9000,
    worst: 'high',
  });
  const key = (width: number) => (band(n, done(9), width).at(-2) ?? '').trim();
  assert.equal(key(118), 'R read W write  ▬ open  files · read ▪ edit  ▇ 9.8k/s  ⏸ held ═ to answer  ▲ finding ■ stop');
  // Narrower, parts go whole in rank order: files (6), the class letters (5), ▬ (4), the finding and stop
  // (3), the scale (2), a rate per second since P-c (§5.3). Each stage shows at exactly its own width, and one cell less drops the next part.
  const stages = [
    'R read W write  ▬ open  files · read ▪ edit  ▇ 9.8k/s  ⏸ held ═ to answer  ▲ finding ■ stop',
    'R read W write  ▬ open  ▇ 9.8k/s  ⏸ held ═ to answer  ▲ finding ■ stop',
    '▬ open  ▇ 9.8k/s  ⏸ held ═ to answer  ▲ finding ■ stop',
    '▇ 9.8k/s  ⏸ held ═ to answer  ▲ finding ■ stop',
    '▇ 9.8k/s  ⏸ held ═ to answer',
    '⏸ held ═ to answer',
  ];
  stages.forEach((text, k) => {
    assert.equal(key(cells(text) + 7), text, `at its own width: ${text}`);
    assert.equal(key(cells(text) + 6), stages[k + 1] ?? '', `one cell less: ${text}`);
  });
  const kept = stages;
  for (const k of kept) assert.ok(!k.includes('…'), 'never a cut part');
  assert.equal((band(node(), live(9)).at(-2) ?? '').trim(), 'R read  ▇ 10/s', 'only what was drawn: no files, no waits, no stop');
});

// P-c (recorder spec §5.1, §5.3): a band on a wave's span, and the frame's one scale.
/** A grid pane's span: the wave's, which runs past this member's own life. */
const wave = (from: number, to: number, live = true, held = live): StripSpan => ({ start: T0 + from * 1000, end: T0 + to * 1000, live, held });

test('c2: a member that stopped mid-wave draws ■ at its own stop, the finding before it, and nothing after', () => {
  const n = node({ trace: traceOf({ 0: { starts: { read: 1 }, spend: 10 }, 5: { starts: { bash: 1 } } }), stop: T0 + 9000, worst: 'high', spans: [{ from: T0 + 7000, to: null, end: 'open' }] });
  const lines = band(n, wave(0, 39));
  const tools = lane(lines, 'tools');
  assert.equal(tools[9], '■', tools.join(''));
  assert.equal(tools[8], '▲');
  assert.deepEqual(tools.slice(10).join('').trim(), '', 'nothing after its stop');
  assert.equal(lane(lines, 'waits')[7], '⏸');
  assert.ok(!lane(lines, 'waits').includes('≈'), 'a stopped member holds nothing now');
  assert.match(lines.at(-2) ?? '', /■ stop/, 'its key says so');
  // A call open at its stop draws ▬ to the stop, never past it.
  const killed = lane(band(node({ open: T0 + 2000, stop: T0 + 5000 }), wave(0, 39)), 'tools');
  assert.equal(killed.slice(0, 7).join(''), 'R ▬▬▬■ ', killed.join(''));
});

test('c2: a held prompt draws ≈ to the span\'s end; a capped member\'s draws ⏸ alone', () => {
  const n = node({ spans: [{ from: T0 + 3000, to: null, end: 'open' }] });
  const held = lane(band(n, wave(0, 20, true, true)), 'waits');
  assert.equal(held[3], '⏸');
  assert.deepEqual([...new Set(held.slice(4, 21))], ['≈'], held.join(''));
  const capped = lane(band(n, wave(0, 20, true, false)), 'waits');
  assert.equal(capped[3], '⏸');
  assert.ok(!capped.includes('≈'), capped.join(''));
});

test('c2: a woken member\'s strip clips what came before it: no block, no ⏸ in cell 0, only its share of spend', () => {
  // Born at T0, woken at T0 + 600 s; the strip starts at the wake.
  const n = node({
    trace: traceOf({ 0: { spend: 900 }, 600: { starts: { read: 1 }, spend: 10 } }),
    spans: [{ from: T0 + 100_000, to: T0 + 200_000, end: 'answered' }, { from: T0 + 500_000, to: T0 + 605_000, end: 'answered' }],
  });
  const lines = band(n, wave(600, 639));
  const waits = lane(lines, 'waits');
  assert.ok(!waits.includes('⏸'), `the earlier blocks start before the strip: ${waits.join('')}`);
  assert.equal(waits[0], '═', 'one still running into it fills from cell 0');
  assert.equal(waits[30], ' ', 'and the one that ended before it is not drawn');
  const gone = node({ trace: traceOf({ 600: { starts: { read: 1 }, spend: 10 } }), spans: [{ from: T0 + 100_000, to: T0 + 200_000, end: 'answered' }] });
  assert.equal(lane(band(gone, wave(600, 639)), 'waits').join('').trim(), '', 'a block wholly before the strip draws nothing');
  // A bucket straddling the strip's start counts only the share the strip draws toward the top (D271,
  // Alex 2026-11-27): half of a 64 s bucket of 640, over the bucket's 64 s. From the birth it counts whole.
  const straddle = node({ born: T0, trace: traceOf({ 0: { spend: 640 } }, 6) });
  assert.equal(peakRate(straddle, wave(32, 71), W), 5, 'half of 640, over 64 s');
  assert.equal(peakRate(straddle, wave(0, 39), W), 10, 'from the birth, 640 over 64 s');
});

test('c2: a bucket that ended before a woken member\'s strip start adds no spend, even inside cell 0 (tracker run #21)', () => {
  // Strip from T0 + 601.5 s: 2 s cells, so cell 0 starts at T0 + 600 s and takes the bucket of second 600,
  // which ended at T0 + 601 s, before the strip. Its share was (601 - 601.5) / 1 = -0.5, so it took 200 out of
  // cell 0's 50.
  const real = { 601: { starts: { read: 1 }, spend: 100 } }; // straddles the start: half its spend is the strip's, in cell 0
  const without = node({ born: T0, trace: traceOf(real) });
  const withPre = node({ born: T0, trace: traceOf({ 600: { spend: 400 }, ...real }) });
  const span: StripSpan = { start: T0 + 601_500, end: T0 + 601_500 + 60_000, live: true, held: true };
  const expected = peakRate(without, span, W);
  assert.ok(expected > 0, `the case without the pre-wake bucket has spend: ${expected}`);
  assert.equal(peakRate(withPre, span, W), expected, 'a pre-wake bucket adds nothing to the scale');
  assert.deepEqual(lane(band(withPre, span), 'spend'), lane(band(without, span), 'spend'), 'nor to the spend lane');
});

test('c4: a cell\'s rate is its spend per second, one top serves every strip, and the key says it as a rate', () => {
  const n = node({ trace: traceOf({ 0: { starts: { read: 1 }, spend: 400 }, 1: { spend: 100 } }) });
  assert.equal(peakRate(n, live(39), W), 400);
  const own = band(n, live(39));
  assert.equal(lane(own, 'spend').slice(0, 2).join(''), '▇▄', 'own top: √(100/400) gives step 4');
  assert.match(own.at(-2) ?? '', /▇ 400\/s/);
  const shared = stripCells(n, live(39), W, { top: 1600, estimated: false }).lines;
  assert.equal(lane(shared, 'spend').slice(0, 2).join(''), '▄▂', 'a higher frame top lowers both');
  assert.match(shared.at(-2) ?? '', /▇ 1\.6k\/s/);
  const key = (top: number, estimated = false) => (stripCells(n, live(39), W, { top, estimated }).lines.at(-2) ?? '').trim();
  assert.match(key(4), /▇ 4\.0\/s/, 'one decimal below 10 a second');
  assert.match(key(0.04), /▇ <0\.1\/s/, 'never 0/s');
  // The last thousand that rounds below a million, and the first that does not: never `1000.0k/s` (ship run #74).
  assert.deepEqual([key(999_949), key(999_950)].map((k) => /▇ (\S+)/.exec(k)?.[1]), ['999.9k/s', '1.0M/s']);
  assert.match(key(400, true), /▇ ~400\/s/, 'an estimated top says so');
  // At 2 s cells a cell's 400 tokens are 200 a second.
  assert.equal(peakRate(node({ trace: traceOf({ 0: { spend: 400 } }) }), live(79), W), 200);
  // A cell's glyph is its rate per second of the cell, not its spend: under a passed top of 800, 200 a
  // second draws step 4 (√¼ of 7, rounded up), where 400 would draw step 5 (P-e, §3.7: the top is a
  // bucket rate, so only the glyph still reads the cell's width).
  const twoSecond = stripCells(node({ trace: traceOf({ 0: { spend: 400 } }) }), live(79), W, { top: 800, estimated: false }).lines;
  assert.equal(lane(twoSecond, 'spend')[0], '▄');
});

test('D271: the top is a display bucket\'s drawn spend over its width, not over its support or a cell', () => {
  // A heavy birth sliver: born 1.9 s into a 2 s bucket holding 1,000 tokens. Over the sliver it would be
  // 10,000 a second, a top no cell draws; over the display width it is 500.
  const sliver = node({ born: T0 + 1900, trace: traceOf({ 0: { spend: 1000 }, 2: { spend: 100 } }, 1) });
  assert.equal(peakRate(sliver, { start: T0 + 1900, end: T0 + 40_000, live: true, held: true }, W), 500);
  // A re-fit that keeps the display level, with no new spend: the spike straddles a cell edge in one frame
  // and not the other, so the largest cell rate moves, and the top does not.
  const spike = node({ trace: traceOf({ 5: { spend: 50 }, 20: { spend: 800 }, 30: { spend: 50 } }) });
  const [one, two] = [41, 44].map((t) => live(t));
  const cellPeak = (span: StripSpan) => Math.max(...gridOf(spike, span, 40).rates);
  assert.notEqual(cellPeak(one as StripSpan), cellPeak(two as StripSpan), 'the case is live: cell rates differ across the re-fit');
  assert.deepEqual([peakRate(spike, one as StripSpan, W), peakRate(spike, two as StripSpan, W)], [800, 800]);
  // Two trace buckets merged into one display bucket (D270): 500 over 2 s, not each bucket's own over 2 s.
  assert.equal(peakRate(node({ trace: traceOf({ 0: { spend: 400 }, 1: { spend: 100 } }) }), live(79), W), 250);
});

test('D266: a live band\'s base is at least the seconds whose 6.5% step outlasts the redraw', () => {
  // `DRAW_MS / (2^(1/11) − 1)`, rounded up: a change to either fails here rather than loosening the bound.
  assert.equal(drawnLength(T0, T0 + 1, 8, true), Math.ceil(DRAW_MS / (2 ** (1 / 11) - 1) / 1000) * 1000);
  assert.equal(drawnLength(T0, T0 + 1, 40, true), 40_000, 'a base of n seconds where n is wider');
});

// b1: through `paint` and `frame`, on real panes.
const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
let serial = 0;
const ev = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3', event_id: `b${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'],
});
const agentRun = (agent: string, t: number, calls = 4) => [
  ev(agent, 'agent_spawned', t, { agent: { name: `scout-${agent}`, agent_type: 'explorer' }, task_summary: 'look' }),
  ...Array.from({ length: calls }, (_, i) => [
    ev(agent, 'tool_call', t + 1000 + i * 4000, { call_id: `${agent}${i}`, tool: i % 2 === 0 ? 'Read' : 'Bash', phase: 'start' }),
    ev(agent, 'tool_call', t + 2500 + i * 4000, { call_id: `${agent}${i}`, phase: 'end' }),
    ev(agent, 'token_delta', t + 2600 + i * 4000, { input: 300, cached_input: 100, cache_creation: 50, cache_read: 100, output: 40, thinking: 0, accuracy: 'exact' }),
  ]).flat(),
  ev(agent, 'blocked', t + 6000, { block_id: `blk${agent}`, subject: 'Bash' }),
];
const shown = (events: PaneEvent[], vp: { cols: number; rows: number }, ui = {}, now = T0 + 60_000) =>
  frame(foldAll(NO_FACTS, events), HEALTH, now, vp, ui, STATUS, LOOKS).rows;
const hasBand = (rows: readonly string[]) => rows.some((r) => /│ tools /.test(r) || /│~tools /.test(r));

test('b1: the open pane draws the band at 80×24 with one agent and with two, scrolled, and at 120×40', () => {
  const one = agentRun('a', T0);
  for (const [events, vp] of [[one, { cols: 80, rows: 24 }], [[...one, ...agentRun('b', T0 + 500)], { cols: 80, rows: 24 }], [one, { cols: 120, rows: 40 }]] as const) {
    const rows = shown([...events], vp, { cursor: 'a', selected: 'a' });
    assert.ok(hasBand(rows), rows.join('\n'));
    for (const row of rows) assert.ok(cells(row) <= vp.cols, row);
    const key = rows.find((r) => r.includes('⏸ held'));
    assert.ok(key !== undefined, `the key keeps its waits part: ${rows.join('\n')}`);
  }
});

test('h5: ⋯ draws on the spend lane from when the request began to the span\'s end, in the cells with no spend (D277)', () => {
  // Spend in seconds 0-2; a result at 10 s, the request open since, at 20 s of a live 40-cell band.
  const asked = node({ trace: traceOf({ 0: { starts: { read: 1 }, spend: 50 }, 2: { spend: 50 } }), writing: T0 + 10_000 });
  const lines = band(asked, live(20));
  const spend = lane(lines, 'spend');
  const { at, m } = gridOf(asked, live(20), 40);
  const from = at(T0 + 10_000);
  // Independently of `gridOf`: a live 40-cell band 20 s in draws 40 s (the ladder's base), a second a cell.
  assert.deepEqual([from, m], [10, 21]);
  assert.ok(from > at(T0 + 2_000) + 1, 'a blank stretch between the spend and the request, for the control');
  assert.deepEqual(spend.slice(from, m), Array.from({ length: m - from }, () => '⋯'), spend.join(''));
  assert.ok(spend.slice(at(T0 + 2_000) + 1, from).every((c) => c === ' '), 'nothing before it began');
  assert.ok(spend.slice(m).every((c) => c === ' '), 'nothing past the end cell');
  // A spread landing inside the stretch takes its cells back: spend draws, `⋯` fills only the rest.
  const landed = node({ ...asked, trace: traceOf({ 0: { starts: { read: 1 }, spend: 50 }, 2: { spend: 50 }, 15: { spend: 50 } }) });
  const after = lane(band(landed, live(20)), 'spend');
  const cell = gridOf(landed, live(20), 40).at(T0 + 15_000);
  assert.notEqual(after[cell], '⋯', 'a spend cell draws spend');
  assert.ok(after[cell] !== ' ', after.join(''));
  assert.equal(after[from], '⋯');
  // A start outside the span clamps to its cells: before it, from the first cell; far past it, the end cell.
  const early = lane(band(node({ ...asked, writing: T0 - 5_000 }), live(20)), 'spend');
  assert.deepEqual(early.slice(3, m), Array.from({ length: m - 3 }, () => '⋯'), early.join(''));
  assert.equal(early.length, 40);
  const late = lane(band(node({ ...asked, writing: Number.MAX_SAFE_INTEGER }), live(20)), 'spend');
  assert.deepEqual(late.map((c, i) => (c === '⋯' ? i : -1)).filter((i) => i >= 0), [m - 1], late.join(''));
  // No `writing`, no mark; no meter, no mark (the lane draws `—`).
  assert.ok(!lane(band(node({ ...asked, writing: null }), live(20)), 'spend').includes('⋯'));
  assert.ok(!band(node({ ...asked, tokens: false }), live(20)).join('').includes('⋯'));
  // Bands only: the strips' keys have no room (§5.4).
  for (const mode of ['line', 'inline'] as const) {
    const strip = stripCells(node({ ...asked, mode }), live(20), 40);
    assert.ok(!strip.lines.join('').includes('⋯'), mode);
    assert.ok(!(strip.key ?? []).some(({ glyph }) => glyph === '⋯'), mode);
  }
});

test('h5: ⋯ writing is last in the key, dropped first, and the parts before it do not move (D277, D206)', () => {
  const asked = node({ trace: traceOf({ 0: { starts: { read: 1, bash: 1 }, spend: 50 }, 3: { ops: { read: 1 } } }), writing: T0 + 10_000 });
  const key = (n: RecorderNode, width = W) => (band(n, live(20), width).at(-2) ?? '').trim();
  const without = key(node({ ...asked, writing: null }));
  const with_ = key(asked);
  assert.ok(with_.endsWith('  ⋯ writing'), with_);
  assert.equal(with_.slice(0, with_.length - '  ⋯ writing'.length), without, 'the parts before it unmoved');
  // Cut: the widest band that cannot hold it drops it whole, and nothing else.
  const wide = cells(with_) + 7;
  assert.equal(key(asked, wide), with_);
  assert.equal(key(asked, wide - 1), without, `at ${wide - 1} only ⋯ writing goes`);
});

test('h8, b1: a band from the first transcript line, so the rows below sit under it from the start and never move (D281)', () => {
  const spawned = [ev('a', 'agent_spawned', T0, { agent: { name: 'scout-a', agent_type: 'explorer' }, task_summary: 'look' }), ev('a', 'token_delta', T0 + 500, { input: 10, cached_input: 0, cache_creation: 0, cache_read: 0, output: 2, thinking: 0, accuracy: 'exact' })];
  const before = shown(spawned, { cols: 80, rows: 24 }, { cursor: 'a', selected: 'a' }, T0 + 1000);
  assert.ok(hasBand(before), `a band in the first request: ${before.join('\n')}`);
  const called = [...spawned, ev('a', 'tool_call', T0 + 1500, { call_id: 'c', tool: 'Read', phase: 'start' })];
  const after = shown(called, { cols: 80, rows: 24 }, { cursor: 'a', selected: 'a' }, T0 + 2000);
  const meter = (rows: readonly string[]) => rows.findIndex((r) => r.includes('TOKENS'));
  assert.ok(meter(before) >= 0, 'the meter is drawn');
  assert.equal(meter(after), meter(before), 'the first tool call moves no row');
});

test('c2: a span whose end is before its start (a clock stepped back) with a call open draws, no failure (tracker run #21)', () => {
  const open = [ev('a', 'agent_spawned', T0, { agent: { name: 'scout-a', agent_type: 'explorer' }, task_summary: 'look' }), ev('a', 'tool_call', T0 + 1000, { call_id: 'c', tool: 'Read', phase: 'start' })];
  const back = T0 - 5000;
  const single = shown(open, { cols: 80, rows: 24 }, { cursor: 'a', selected: 'a' }, back);
  assert.ok(!single.some((r) => r.includes('recorder failed')), single.join('\n'));
  const two = [...open, ...agentRun('b', T0 + 500)];
  const grid = shown(two, { cols: 200, rows: 50 }, {}, back);
  assert.ok(!grid.some((r) => r.includes('recorder failed')), grid.join('\n'));
  assert.ok(hasBand(grid), 'the grid still draws its bands');
});

test('b1, P-c: grid focus panes draw the band on their wave\'s span, and an inside width of 14 draws none', () => {
  // Two agents half a second apart are one wave: their axes and their cells are the same moments.
  const two = [...agentRun('a', T0), ...agentRun('b', T0 + 500)];
  const grid = shown(two, { cols: 200, rows: 50 });
  assert.ok(grid.some((r) => r.includes('TOKENS')), 'focus panes, full');
  const axes = grid.filter((r) => /│ {7}0s /.test(r));
  assert.equal(axes.length, 1, `one row carries both axes: ${grid.join('\n')}`);
  const [left, right] = (axes[0] ?? '').split('││');
  assert.equal(left?.replace(/^│/, ''), right?.replace(/│$/, ''), 'one wave, one axis');
  // A grid member holding a prompt draws ≈: it is held to now (D208).
  const asking = [...agentRun('a', T0, 2), ev('a', 'tool_call', T0 + 9000, { call_id: 'ask', tool: 'Bash', phase: 'start' }), ev('a', 'blocked', T0 + 9100, { block_id: 'p', subject: 'Bash' }), ...agentRun('b', T0 + 500)];
  const held = shown(asking, { cols: 200, rows: 50 }).filter((r) => /│[ ~]waits /.test(r)).map((r) => r.split('││')[0] ?? '');
  assert.ok(held.some((r) => r.includes('≈')), held.join('\n'));
  // The open pane draws its own life, not its wave: b, born 20 s after a, starts at cell 0.
  const later = [...agentRun('a', T0), ...agentRun('b', T0 + 20_000)];
  const open = shown(later, { cols: 80, rows: 40 }, { cursor: 'b', selected: 'b' }, T0 + 40_000);
  const tools = open.find((r) => r.includes('│ tools ')) ?? '';
  assert.match(tools, /│ tools  ?[RB]/, tools);
  // c4: one top for the frame, so both keys print one rate, though the two spent differently.
  const big = ev('a', 'token_delta', T0 + 20_000, { input: 9000, cached_input: 0, cache_creation: 0, cache_read: 0, output: 900, thinking: 0, accuracy: 'exact' });
  const two2 = [...agentRun('a', T0, 6), big, ...agentRun('b', T0 + 500, 2)];
  const rates = shown(two2, { cols: 200, rows: 50 }).flatMap((r) => [...r.matchAll(/▇ ([\d.k~<]+\/s)/g)].map((x) => x[1]));
  assert.equal(rates.length, 2, rates.join(' '));
  assert.equal(rates[0], rates[1], 'one scale');
  // The top is the larger of the two: the quieter pane on the right never reaches the top step.
  const quiet = shown(two2, { cols: 200, rows: 50 }).filter((r) => r.includes('│ spend ')).map((r) => r.split('││')[1] ?? '');
  assert.ok(quiet.length === 1 && !(quiet[0] ?? '').includes('▇'), quiet.join('\n'));
  const narrow = shown(agentRun('a', T0), { cols: 16, rows: 40 }, { cursor: 'a', selected: 'a' });
  assert.ok(!hasBand(narrow), narrow.join('\n'));
  assert.ok(hasBand(shown(agentRun('a', T0), { cols: 17, rows: 40 }, { cursor: 'a', selected: 'a' })), 'inside 15: eight cells');
});

test('b1: a stopped agent\'s band ends at its stop, however long after it is looked at', () => {
  const events = [...agentRun('a', T0, 6), ev('a', 'agent_done', T0 + 26_000)];
  const at = (now: number) => shown(events, { cols: 80, rows: 40 }, { cursor: 'a', selected: 'a' }, now).filter((r) => /│[ ~](tools|texts|spend|waits) /.test(r) || r.includes('■ stop'));
  assert.ok(at(T0 + 30_000).some((r) => r.includes('■')), at(T0 + 30_000).join('\n'));
  assert.deepEqual(at(T0 + 3_600_000), at(T0 + 30_000), 'an hour later, the same band');
});

test('b1: every line of an open pane with a band fits, at every width from 9 to 200', () => {
  const events = [...agentRun('a', T0, 30), ev('a', 'agent_done', T0 + 130_000)];
  for (let cols = 9; cols <= 200; cols += 7) {
    for (const row of shown(events, { cols, rows: 40 }, { cursor: 'a', selected: 'a' }, T0 + 140_000)) assert.ok(cells(row) <= cols, `${cols}: ${row}`);
  }
});

test('the band\'s own try: a throw costs it one line, never the pane', () => {
  const sample = json<PaneView>('sample.view.json');
  const broken: PaneView = { ...sample, recorder: { ...(sample.recorder as NonNullable<PaneView['recorder']>), trace: { level: 0, buckets: [[Math.floor(T0 / 1000), null as unknown as Bucket]] } } };
  const tree = applyLayout(json<Layout>('default.layout.json'), broken, { theme_id: 'plain' }, { tier: 'focus' });
  const lines = paint(tree, { width: 60, span: { start: T0, end: T0 + 30_000, live: true, held: true } });
  const failed = lines.filter((l) => l.startsWith('recorder failed: '));
  assert.equal(failed.length, 1, lines.join('\n'));
  assert.ok(lines.some((l) => l.includes('TOKENS')), 'the rest of the pane still paints');
});

test('ship run #83: a strip whose span has no end stops, whatever it draws', () => {
  // In a process of its own: the loop it guards never gives the thread back, so no timeout here could stop it.
  const url = new URL('../src/recorder.js', import.meta.url).href;
  const strip = { start: T0, end: Infinity, live: true };
  const run = `import { gridOf } from ${JSON.stringify(url)};
    const node = { ...${JSON.stringify(node())}, born: ${T0} };
    try { gridOf(node, { ...${JSON.stringify(strip)}, end: Infinity }, 40); } catch {}
    process.stdout.write('stopped');`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', run], { encoding: 'utf8', timeout: 10_000, killSignal: 'SIGKILL' });
  assert.equal(r.stdout, 'stopped', `${String(r.signal)} ${r.stderr}`);
});
