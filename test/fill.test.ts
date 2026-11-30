// P-e, the band fills its width (recorder spec §3.7, D256, D266-D271; checks f1-f6). Each check names its
// control: the rejected alternative it must tell the design from. Controls the code cannot host inline are
// f9's mutants (`test/mutants.ts`).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RecorderNode } from '../src/apply_layout.js';
import type { Bucket, ToolClass } from '../src/fold.js';
import { drawnLength, gridOf, peakRate, stripCells, type StripSpan } from '../src/recorder.js';

const T0 = 1_794_873_600_000; // a multiple of 256 s
const WEEK = 7 * 86_400_000;
const empty: Bucket = { starts: { read: 0, write: 0, bash: 0, mcp: 0, agent: 0, other: 0 }, busy: false, ops: { read: 0, search: 0, glob: 0, edit: 0, write: 0 }, spend: 0 };
const bucket = (spend: number, more: { starts?: Partial<Record<ToolClass, number>>; busy?: boolean } = {}): Bucket => ({
  ...empty,
  starts: { ...empty.starts, ...more.starts },
  busy: more.busy ?? false,
  spend,
});
/** Buckets by start time in ms at `level`. */
const traceAt = (level: number, parts: readonly (readonly [number, Bucket])[]) => ({
  level,
  buckets: parts.map(([t, b]) => [Math.floor(t / (1000 * 2 ** level)), b] as const).sort((x, y) => x[0] - y[0]),
});
const node = (more: Partial<RecorderNode> = {}): RecorderNode => ({
  region: 'recorder',
  mode: 'line',
  trace: traceAt(0, [[T0, bucket(10, { starts: { read: 1 } })]]),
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
const span = (start: number, end: number, live: boolean): StripSpan => ({ start, end, live, held: live });
const lcg = (seed: number) => {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
};
const tools = (n: RecorderNode, strip: StripSpan, width: number) => [...(stripCells(n, strip, width).lines[1] ?? '')];

test('f1: a done band fills its width from n − 1 s, a live one more than 93.8% past its base, no cell under 1 s (D266-D268)', () => {
  const rand = lcg(1);
  for (const n of [8, 15, 24, 34, 71, 200, 300]) {
    const base = Math.max(n, 16) * 1000;
    const doublings = [1, 2, 3, 4, 5, 6].flatMap((k) => [2 ** k * n * 1000 - 1, 2 ** k * n * 1000 + 1]);
    const seeded = Array.from({ length: 1000 }, () => Math.floor(rand() * WEEK));
    for (const L of [(n - 1) * 1000, n * 1000, n * 1000 + 1, 15_999, 16_001, ...doublings, ...seeded]) {
      for (const live of [false, true]) {
        const T = drawnLength(T0, T0 + L, n, live);
        const { m } = gridOf(node(), span(T0, T0 + L, live), n);
        const at = `n ${n}, L ${L}, ${live ? 'live' : 'done'}`;
        assert.ok(T >= n * 1000, `every cell at least 1 s: ${at}`);
        if (!live && L >= (n - 1) * 1000) {
          assert.equal(m, n, at);
          assert.equal(tools(node({ stop: T0 + L }), span(T0, T0 + L, false), n).at(-1), '■', `the stop in the last column: ${at}`);
        }
        if (live && L > base) assert.ok(m / n > 0.938, `${at}: ${m}`);
        if (live && L <= base) assert.deepEqual([T, m], [base, Math.min(n, Math.floor((L * n) / T) + 1)], at);
      }
    }
  }
  // Control: D198's power-of-two cells, epoch-aligned, draw about half the width at 2n s + 1 ms.
  const d198 = (s: number, e: number, n: number) => {
    let c = 1000;
    while (Math.floor(e / c) - Math.floor(s / c) + 1 > n) c *= 2;
    return Math.floor(e / c) - Math.floor(s / c) + 1;
  };
  assert.ok(d198(T0, T0 + 2 * 71_000 + 1, 71) / 71 < 0.6);
});

test('f2: a live band steps 11 times a doubling, never twice within a second, and is a function of its span (D266)', () => {
  const changes = (lengths: readonly number[], n: number) => {
    const out: number[] = [];
    lengths.forEach((L, k) => {
      if (k > 0 && drawnLength(T0, T0 + L, n, true) !== drawnLength(T0, T0 + (lengths[k - 1] as number), n, true)) out.push(L);
    });
    return out;
  };
  // The points themselves: P(1) rounds up to a whole ms; at a doubling j / 11 is whole, so P(11) is exact.
  assert.equal(drawnLength(T0, T0 + 71_001, 71, true), Math.ceil(71_000 * 2 ** (1 / 11)));
  assert.equal(drawnLength(T0, T0 + 141_999, 71, true), 142_000);
  const frames = Array.from({ length: 72 }, (_, k) => 71_370 + k * 1000);
  assert.equal(changes(frames, 71).length, 11, 'once at each of P(1) to P(11)');
  assert.equal(changes(Array.from({ length: 71 }, (_, k) => 72_000 + k * 1000), 71).length, 10, 'whole seconds end on P(11)');
  // n = 8 from 8 s to 32 s on 250 ms polls: the 16 s base keeps steps at least a second apart.
  const polls = changes(Array.from({ length: 97 }, (_, k) => 8000 + k * 250), 8);
  assert.ok(polls.length > 5, `${polls.length}`);
  polls.forEach((t, k) => k > 0 && assert.ok(t - (polls[k - 1] as number) >= 1000, `${polls.join(' ')}`));
  // The same span gives the same T whatever was asked before (control: a variant stepping from its last).
  const rand = lcg(2);
  const asked = Array.from({ length: 200 }, () => Math.floor(rand() * 3_600_000));
  const first = asked.map((L) => drawnLength(T0, T0 + L, 71, true));
  assert.deepEqual([...asked].reverse().map((L) => drawnLength(T0, T0 + L, 71, true)), [...first].reverse());
});

test('f2: between re-fits a frame changes only the end cells and the cells the newest writes meet (b4 as amended)', () => {
  // A level-1 trace (2 s buckets) at n = 71, frames 1 s apart from 71.37 s: a start and spend land in most
  // frames, none in every fifth. One Scale passed to every frame.
  const rand = lcg(3);
  const writes: [number, Bucket][] = [];
  for (let t = 500; t < 143_000; t += 1000) if (Math.floor(t / 1000) % 5 !== 0) writes.push([T0 + t + Math.floor(rand() * 400), bucket(20 + Math.floor(rand() * 200), { starts: { read: 1 }, busy: rand() < 0.5 })]);
  const scale = { top: 200, estimated: false };
  const at = (L: number) => {
    const now = T0 + L;
    const trace = traceAt(1, []);
    const merged = new Map<number, Bucket>();
    for (const [t, b] of writes.filter(([t]) => t <= now)) {
      const k = Math.floor(t / 2000);
      const was = merged.get(k) ?? empty;
      merged.set(k, { ...b, starts: { ...b.starts, read: was.starts.read + b.starts.read }, busy: was.busy || b.busy, spend: was.spend + b.spend });
    }
    const n = node({ trace: { ...trace, buckets: [...merged].sort((x, y) => x[0] - y[0]) } });
    const lines = stripCells(n, span(T0, now, true), 71, scale).lines;
    return { lines: lines.map((l) => [...l]), T: drawnLength(T0, now, 71, true), m: gridOf(n, span(T0, now, true), 71).m, keys: new Set(merged.keys()) };
  };
  let pairs = 0;
  for (let k = 0; k < 71; k += 1) {
    const [a, b] = [at(71_370 + k * 1000), at(72_370 + k * 1000)];
    if (a.T !== b.T) continue;
    pairs += 1;
    // Cells the newest writes may change: the old end cell and those the band grows into, and every cell a
    // written bucket's 2 s support meets.
    const allowed = new Set(Array.from({ length: 72 - a.m }, (_, i) => a.m - 1 + i));
    const written = writes.filter(([t]) => t > T0 + 71_370 + k * 1000 && t <= T0 + 72_370 + k * 1000).map(([t]) => Math.floor(t / 2000));
    const cellAt = (t: number) => Math.min(b.m - 1, Math.floor(((t - T0) * 71) / b.T));
    for (const key of written) for (let i = cellAt(key * 2000); i <= cellAt(key * 2000 + 1999); i += 1) allowed.add(i);
    for (const row of [0, 1]) {
      for (let i = 0; i < 71; i += 1) if (a.lines[row]?.[i] !== b.lines[row]?.[i]) assert.ok(allowed.has(i), `L ${71.37 + k} s, lane ${row}, cell ${i}: ${a.lines[row]?.join('')} / ${b.lines[row]?.join('')}`);
    }
  }
  assert.ok(pairs >= 55, `${pairs} pairs within one T`);
});

test('f2: the trace\'s own rise draws nothing new where it stays finer than a cell (D270)', () => {
  // The same spend at level 0 and risen to level 1, at n = 71 and 520 s (cells of about 7.5 s, display level
  // 2): identical cells. Control: the raw trace resampled at its own level re-shares them.
  const rand = lcg(4);
  const parts: [number, Bucket][] = Array.from({ length: 300 }, () => [T0 + Math.floor(rand() * 512_000), bucket(1 + Math.floor(rand() * 90), { starts: { bash: 1 } })]);
  const sum = (level: number) => {
    const m = new Map<number, Bucket>();
    for (const [t, b] of parts) {
      const k = Math.floor(t / (1000 * 2 ** level));
      const was = m.get(k) ?? empty;
      m.set(k, { ...b, starts: { ...b.starts, bash: was.starts.bash + 1 }, spend: was.spend + b.spend });
    }
    return { level, buckets: [...m].sort((x, y) => x[0] - y[0]) };
  };
  const strip = span(T0, T0 + 520_000, true);
  const [low, high] = [0, 1].map((level) => gridOf(node({ trace: sum(level) }), strip, 71));
  assert.ok(low !== undefined && high !== undefined);
  assert.equal(low.w, 4000, 'the display level is 2 either way');
  low.rates.forEach((r, i) => assert.ok(Math.abs(r - (high.rates[i] as number)) <= 1e-9 * Math.max(1, r), `cell ${i}`));
  assert.deepEqual(low.cells.map((c) => c.starts.bash), high.cells.map((c) => c.starts.bash));
});

test('f3: uniform spend draws one rate across a done band, display buckets straddling its cell edges (D269, D270)', () => {
  // 10,752 s at level 5, the same spend in every bucket, n = 120: cells of 89.6 s over 64 s display buckets.
  const parts: [number, Bucket][] = Array.from({ length: 336 }, (_, k) => [T0 + k * 32_000, bucket(100)]);
  const g = gridOf(node({ trace: traceAt(5, parts), stop: T0 + 10_752_000 }), span(T0, T0 + 10_752_000, false), 120);
  assert.equal(g.w, 64_000);
  for (const r of g.rates) assert.ok(Math.abs(r - (g.rates[0] as number)) <= 1e-9 * (g.rates[0] as number), `${r} vs ${g.rates[0]}`);
  // Control: each display bucket's spend whole in its midpoint's cell, as its letter is, alternates 1 : 2.
  const whole = new Array<number>(120).fill(0);
  for (let k = 0; k < 168; k += 1) {
    const i = Math.floor(((k + 0.5) * 64_000 * 120) / 10_752_000);
    whole[i] = (whole[i] ?? 0) + 200;
  }
  assert.ok(new Set(whole).size > 1, whole.join(' '));
});

// The oracle steps each support millisecond by millisecond. A cell edge falls at a fractional millisecond
// (`T / n`), so the raster can put up to 1 ms of a support in the neighbouring cell at each of a cell's two
// edges: the tolerance is that, 2 ms at the densest support's rate. The rejected supports miss by far more
// (cut at the strip's start: a straddling cell draws twice its share; no birth cut: a bucket's lead lost).
test('f4: every cell\'s spend matches a millisecond rasterization of each bucket\'s support (D269); stripCells\' own top is peakRate\'s', () => {
  const rand = lcg(5);
  for (let seed = 0; seed < 200; seed += 1) {
    const level = Math.floor(rand() * 7);
    const w = 1000 * 2 ** level;
    // A birth off bucket boundaries; a life log-uniform from 10 s to 2 h; a strip from the birth or later.
    const born = T0 + Math.floor(rand() * 600_000) + 1;
    const life = Math.floor(10_000 * 720 ** rand());
    const late = rand() < 0.4;
    const s = late ? born + Math.floor(rand() * life * 0.8) : born;
    const live = rand() < 0.5;
    const stopped = rand() < (live ? 0.3 : 0.8); // a done span without a stop: six quiet hours, or a wave's end
    const stop = stopped ? born + life : null;
    const e = live ? born + life + (stopped ? Math.floor(rand() * 60_000) : 0) : born + life;
    const parts: [number, Bucket][] = [];
    for (let t = born; t < born + life; t += Math.max(w, Math.floor(rand() * 4 * w))) parts.push([t, bucket(1 + Math.floor(rand() * 500))]);
    if (stopped && rand() < 0.5) parts.push([born + life + Math.floor(rand() * 3 * w), bucket(77)]); // written after the stop
    const trace = traceAt(level, parts);
    const n0 = node({ born, stop, trace });
    const n = 8 + Math.floor(rand() * 300);
    const strip = span(s, e, live);
    const g = gridOf(n0, strip, n);
    // The oracle: each support stepped through millisecond by millisecond, an independent formulation.
    const T = drawnLength(s, e, n, live);
    const dl = g.w;
    const want = new Array<number>(g.m).fill(0);
    let densest = 0;
    const merged = new Map<number, number>();
    for (const [key, b] of trace.buckets) merged.set(Math.floor((key * w) / dl), (merged.get(Math.floor((key * w) / dl)) ?? 0) + b.spend);
    for (const [k, spend] of merged) {
      const a = Math.max(k * dl, born);
      const z = stop !== null ? Math.min((k + 1) * dl, stop) : live ? (k + 1) * dl : Math.min((k + 1) * dl, e);
      if (z <= a) {
        const p = Math.min(a, stop ?? e);
        const i = Math.min(g.m - 1, Math.floor(((p - s) * n) / T));
        if (p >= s) want[i] = (want[i] ?? 0) + spend;
        continue;
      }
      densest = Math.max(densest, spend / (z - a));
      for (let t = Math.max(a, s); t < z; t += 1) {
        const i = Math.floor(((t - s) * n) / T);
        if (i >= g.m) break;
        want[i] = (want[i] ?? 0) + spend / (z - a);
      }
    }
    g.cells.forEach((c, i) => assert.ok(Math.abs(c.spend - (want[i] as number)) <= 2 * densest + 1e-6, `seed ${seed}, cell ${i}: ${c.spend} vs ${want[i]}`));
    const total = g.cells.reduce((x, c) => x + c.spend, 0);
    if (!live && !late) assert.ok(Math.abs(total - parts.reduce((x, [, b]) => x + b.spend, 0)) <= 1e-6, `seed ${seed}: done from the birth sums to the whole`);
    assert.equal(stripCells(n0, strip, n).top, peakRate(n0, strip, n), `seed ${seed}: one rule for the top`);
  }
});

test('f5: a letter sits in its support\'s midpoint cell, through the clamp; edges hold for every mark (D269)', () => {
  const read = bucket(10, { starts: { read: 1 } });
  const done = (L: number) => span(T0, T0 + L, false);
  // T / n = 40 s and 20 s, a read in [32 s, 64 s): its midpoint, 48 s, is in cell 1 and cell 2.
  const one = node({ trace: traceAt(5, [[T0 + 40_000, read]]), stop: T0 + 320_000 });
  assert.equal(tools(one, done(320_000), 8).indexOf('R'), 1);
  assert.equal(tools(one, done(320_000), 16).indexOf('R'), 2);
  // A woken member's strip, 4 s cells under 128 s buckets: letters one bucket, 32 cells, apart; the axis
  // says the bucket is wider.
  const woken = node({ mode: 'full', trace: traceAt(7, [[T0 + 1_024_000, read], [T0 + 1_152_000, read]]) });
  const lines = stripCells(woken, span(T0 + 1_072_000, T0 + 1_228_000, true), 47).lines;
  assert.deepEqual([...(lines[2] ?? '')].slice(7).flatMap((ch, i) => (ch === 'R' ? [i] : [])), [4, 36], lines[2]);
  assert.ok(lines[1]?.startsWith('≥128s'), lines[1]);
  // Live, a midpoint past the end cell: the letter waits in the end cell, then moves to its own.
  const deferred = node({ trace: traceAt(5, [[T0 + 40_000, read]]) });
  assert.equal(tools(deferred, span(T0, T0 + 40_000, true), 71).indexOf('R'), 40, 'in the end cell');
  assert.equal(tools(deferred, span(T0, T0 + 50_000, true), 71).indexOf('R'), 48, 'in its own once reached');
  // A woken member's bucket wholly before its strip: no letter, op or busy in cell 0.
  const before = node({ mode: 'full', trace: traceAt(5, [[T0, { ...read, busy: true, ops: { ...read.ops, read: 1 } }], [T0 + 50_000, bucket(5)]]) });
  const clipped = stripCells(before, span(T0 + 40_000, T0 + 70_000, true), 47).lines;
  assert.deepEqual([clipped[2]?.[7], clipped[3]?.[7]], [' ', ' '], clipped.join('\n'));
  // A start written after a grid member's stop: a point at the stop, its spend in the stop's cell, no
  // letter past ■ and none keyed.
  const late = node({ trace: traceAt(0, [[T0, read], [T0 + 20_000, bucket(300, { starts: { bash: 1 } })]]), stop: T0 + 10_000 });
  const strip = span(T0, T0 + 39_000, true);
  const lane = tools(late, strip, 40);
  assert.equal(lane.indexOf('■'), 10, lane.join(''));
  assert.ok(!lane.includes('B') && lane.slice(11).join('').trim() === '', lane.join(''));
  assert.ok(!(stripCells(late, strip, 40).key ?? []).some((p) => p.glyph === 'B'));
  assert.ok((gridOf(late, strip, 40).rates[10] as number) >= 300);
  // A call open from 3.5 s in a 2 s bucket that starts at 2 s: ▬ from cell 2, and the busy written at the
  // call's end changes no cell.
  const open = node({ open: T0 + 3500, trace: traceAt(1, [[T0 + 2000, read]]) });
  const ended = node({ trace: traceAt(1, [[T0 + 2000, { ...read, busy: true }], [T0 + 4000, bucket(0, { busy: true })]]) });
  const at55 = span(T0, T0 + 5500, true);
  assert.equal(tools(open, at55, 40).slice(0, 6).join(''), '  ▬R▬▬');
  assert.deepEqual(tools(ended, at55, 40), tools(open, at55, 40));
});

test('f5, f6: no bucket puts its letter in two cells; every mark lies in the drawn cells, `e` in the end cell', () => {
  const rand = lcg(6);
  for (let seed = 0; seed < 100; seed += 1) {
    const level = Math.floor(rand() * 7);
    const born = T0 + Math.floor(rand() * 100_000);
    const life = Math.floor(5_000 + rand() * 3_000_000);
    const s = rand() < 0.5 ? born : born + Math.floor(rand() * life * 0.8);
    const parts: [number, Bucket][] = Array.from({ length: 40 }, () => [born + Math.floor(rand() * life), bucket(1, { starts: { read: 1 } })]);
    const live = rand() < 0.5;
    const stop = !live || rand() < 0.3 ? born + life : null;
    const strip = span(s, born + life, live);
    const n = 8 + Math.floor(rand() * 300);
    const g = gridOf(node({ born, stop, trace: traceAt(level, parts) }), strip, n);
    // Each start once: in the strip exactly when its display bucket's support reaches it (a point, when it is
    // at or after the start).
    const e = born + life;
    const reaches = ([t]: readonly [number, Bucket]) => {
      const k = Math.floor(t / g.w);
      const a = Math.max(k * g.w, born);
      const z = stop !== null ? Math.min((k + 1) * g.w, stop) : live ? (k + 1) * g.w : Math.min((k + 1) * g.w, e);
      return z <= a ? Math.min(a, stop ?? e) >= s : z > s;
    };
    assert.equal(g.cells.reduce((x, c) => x + c.starts.read, 0), parts.filter(reaches).length, `seed ${seed}`);
    assert.equal(g.cells.length, g.m);
    assert.equal(g.at(strip.end), g.m - 1, `seed ${seed}: e in the end cell`);
    assert.ok(g.at(strip.start - 1e9) === 0 && g.at(strip.end + 1e9) === g.m - 1, 'the clamp');
  }
  // A live span on a ladder point fills; a done one under n − 1 whole seconds ends short; a clock stepped
  // back draws one cell. Control: without the clamp a done span of n s indexes cell n.
  const T = drawnLength(T0, T0 + 100_000, 71, true);
  assert.equal(gridOf(node(), span(T0, T0 + T, true), 71).m, 71);
  const short = gridOf(node(), span(T0, T0 + 30_000, false), 71);
  assert.deepEqual([short.m, short.at(T0 + 30_000)], [31, 30]);
  assert.equal(gridOf(node(), span(T0, T0 - 5_000, true), 71).m, 1);
  assert.equal(Math.floor((71_000 * 71) / drawnLength(T0, T0 + 71_000, 71, false)), 71, 'the unclamped index');
});

test('D270: a trace coarser than a cell only past 256 cells, the trace holding at most 512 keys (K, §2.2)', async () => {
  const { foldAll, NO_FACTS } = await import('../src/fold.js');
  const events = [
    { spec: 'agent-pane-event/0.3', event_id: 'k0', t_ms: T0, session_id: 's', agent_instance_id: 'a', type: 'agent_spawned', data: { agent: { name: 'x', agent_type: 'explorer' }, task_summary: 't' } },
    ...Array.from({ length: 720 }, (_, i) => [
      { spec: 'agent-pane-event/0.3', event_id: `s${i}`, t_ms: T0 + 1000 + i * 5000, session_id: 's', agent_instance_id: 'a', type: 'tool_call', data: { call_id: `c${i}`, tool: 'Read', phase: 'start' } },
      { spec: 'agent-pane-event/0.3', event_id: `e${i}`, t_ms: T0 + 2000 + i * 5000, session_id: 's', agent_instance_id: 'a', type: 'tool_call', data: { call_id: `c${i}`, phase: 'end' } },
    ]).flat(),
  ] as Parameters<typeof foldAll>[1];
  const trace = foldAll(NO_FACTS, events).instances.get('a')?.trace;
  assert.ok(trace !== undefined && trace.level > 0);
  const keys = trace.buckets.map(([k]) => k);
  const spanned = (keys.at(-1) as number) - (keys[0] as number) + 1;
  assert.ok(spanned > 256 && spanned <= 512, `${spanned} keys at level ${trace.level}`);
  const strip = span(T0, T0 + 3_600_000, false);
  for (const n of [8, 71, 200, 256]) {
    const g = gridOf(node({ trace, stop: T0 + 3_600_000 }), strip, n);
    assert.ok(g.w <= g.c, `n ${n}: display bucket ${g.w} within a cell ${g.c}`);
  }
  const wide = gridOf(node({ trace, stop: T0 + 3_600_000 }), strip, 513);
  assert.ok(wide.w > wide.c, 'at 513 cells the trace is coarser than a cell');
});
