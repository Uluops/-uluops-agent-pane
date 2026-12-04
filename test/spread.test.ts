// P-f1 (recorder spec §3.9, checks h1, h2, h6 and h7): a message's spend is spread over its generation, in
// whole tokens. h3 is in trace.test.ts beside a1 and a3; h4, the holdback, in holdback.test.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { tempDir } from './tmp.js';
import type { RecorderNode } from '../src/apply_layout.js';
import type { Binding } from '../src/binding.js';
import { foldAll, NO_FACTS, type AgentFacts, type Trace } from '../src/fold.js';
import { Ingest, type LineRecord, type SourceRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from '../src/normalize.js';
import { gridOf, stripCells, type StripSpan } from '../src/recorder.js';
import { spread, SPREAD_CAP_MS } from '../src/spread.js';

const root = new URL('../../', import.meta.url);

/** A seeded generator, so a failing case can be re-run. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

// h1. Exact shares (D280).

test('h1: shares are whole, sum exactly, and sit within one token of their proportional share', () => {
  const rand = seeded(7);
  let cases = 0;
  for (let n = 0; n < 2000; n += 1) {
    const tokens = 1 + Math.floor(rand() ** 3 * 1e6);
    const length = Math.floor(rand() * (SPREAD_CAP_MS + 1));
    const from = 1_794_873_600_000 + Math.floor(rand() * 86_400_000);
    const to = from + length;
    const shares = spread(tokens, from, to);
    assert.equal(shares.reduce((sum, [, x]) => sum + x, 0), tokens, `sum, case ${n}`);
    const keys = shares.map(([k]) => k);
    assert.deepEqual(keys, [...keys].sort((a, b) => a - b), 'keys ascending');
    for (const [key, share] of shares) {
      assert.ok(Number.isSafeInteger(share) && share > 0, `whole and above 0: ${share}`);
      if (length === 0) continue;
      const overlap = Math.min(to, (key + 1) * 1000) - Math.max(from, key * 1000);
      assert.ok(Math.abs(share - (tokens * overlap) / length) < 1, `case ${n}, key ${key}: ${share} vs ${(tokens * overlap) / length}`);
    }
    cases += 1;
  }
  assert.equal(cases, 2000);
});

test('h1: the edge cases: a point, a spread smaller than its keys, a tie, and every key met', () => {
  assert.deepEqual(spread(5, 12_345, 12_345), [[12, 5]], 'from = to is a point');
  assert.deepEqual(spread(0, 0, 9000), [], 'no tokens, no write');
  // Two tokens over four equal seconds: the remainders tie, so the earlier keys take them.
  assert.deepEqual(spread(2, 0, 4000), [[0, 1], [1, 1]]);
  // An edge key a millisecond deep gets nothing; the shares still sum.
  assert.deepEqual(spread(10, 999, 3000), [[1, 5], [2, 5]]);
  assert.deepEqual(spread(7, 1500, 3500).map(([k]) => k), [1, 2, 3]);
  // An exact proportion has no remainder to place.
  assert.deepEqual(spread(3000, 0, 3000), [[0, 1000], [1, 1000], [2, 1000]]);
});

test('h1: a 901 s spread and one whose product reaches 2^53 are points at to_ms; 900 s is spread', () => {
  const from = 1_794_873_600_000;
  assert.deepEqual(spread(1000, from, from + SPREAD_CAP_MS + 1000), [[(from + SPREAD_CAP_MS + 1000) / 1000, 1000]]);
  assert.equal(spread(1000, from, from + SPREAD_CAP_MS).length, 900);
  const length = 1000;
  const big = Math.ceil(2 ** 53 / length);
  assert.deepEqual(spread(big, from, from + length), [[(from + length) / 1000, big]]);
  assert.equal(spread(big - 1, from, from + length).length, 1, 'under the cap: one key, the whole second');
  assert.equal(spread(big - 1, from + 500, from + 500 + length).length, 2);
});

test('h1: a point and a spread over one key write through the same path as an unmarked delta', () => {
  const T = 1_794_873_600_000;
  const at = (data: object) => traceOf([delta('a', T + 2500, { output: 9, ...data })]);
  const plain = at({});
  assert.deepEqual(at({ from_ms: T + 2500, to_ms: T + 2500 }), plain);
  assert.deepEqual(at({ from_ms: T + 2100, to_ms: T + 2900 }), plain);
  assert.deepEqual(plain.buckets.map(([k, b]) => [k, b.spend]), [[(T + 2000) / 1000, 9]]);
});

// h7. The contract and the clamp.

let serial = 0;
function delta(agent: string, t: number, data: object): PaneEvent {
  return {
    spec: 'agent-pane-event/0.3',
    event_id: `spread-${(serial += 1)}`,
    t_ms: t,
    session_id: 's',
    agent_instance_id: agent,
    type: 'token_delta',
    data: { input: 0, cache_creation: 0, cache_read: 0, output: 0, accuracy: 'exact', ...data } as PaneEvent['data'],
  };
}
function traceOf(events: readonly PaneEvent[], agent = 'a'): Trace {
  const found = foldAll(NO_FACTS, events).instances.get(agent);
  assert.ok(found !== undefined);
  return found.trace;
}
/** Each key's spend, by second from `base`. */
const spendBy = (trace: Trace, base: number) => trace.buckets.map(([k, b]) => [k - base / 1000, b.spend]);

test('h7: event-0.3 takes token_delta with and without from_ms and to_ms, and refuses them unwhole', () => {
  const schema = JSON.parse(readFileSync(new URL('schemas/event-0.3.schema.json', root), 'utf8')) as object;
  const valid = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
  const base = delta('a', 1000, { output: 1 });
  for (const extra of [{}, { to_ms: 1200 }, { from_ms: 900, to_ms: 1200 }, { from_ms: 900 }]) {
    assert.ok(valid({ ...base, data: { ...base.data, ...extra } }), JSON.stringify([extra, valid.errors]));
  }
  for (const extra of [{ to_ms: 1.5 }, { from_ms: '900' }, { to_ms: null }]) {
    assert.equal(valid({ ...base, data: { ...base.data, ...extra } }), false, JSON.stringify(extra));
  }
});

test('h7: the clamp raises to_ms to t_ms, then lowers from_ms to to_ms, in that order', () => {
  const T = 1_794_873_600_000;
  const s = (n: number) => T + n * 1000;
  // from > to: a point at to.
  assert.deepEqual(spendBy(traceOf([delta('a', s(10), { output: 4, from_ms: s(12), to_ms: s(11) })]), T), [[11, 4]]);
  // to < t: to rises to t, and the spread runs from from.
  assert.deepEqual(spendBy(traceOf([delta('a', s(10), { output: 4, from_ms: s(6), to_ms: s(8) })]), T), [[6, 1], [7, 1], [8, 1], [9, 1]]);
  // Both at once, from 5, to 3, t 10: [5, 10]. The reversed order would give [3, 10].
  assert.deepEqual(spendBy(traceOf([delta('a', s(10), { output: 5, from_ms: s(5), to_ms: s(3) })]), T), [[5, 1], [6, 1], [7, 1], [8, 1], [9, 1]]);
});

test('h7: to_ms alone is a point at to_ms; from_ms alone and neither are a point at t_ms', () => {
  const T = 1_794_873_600_000;
  const s = (n: number) => T + n * 1000;
  assert.deepEqual(spendBy(traceOf([delta('a', s(2), { output: 3, to_ms: s(7) })]), T), [[7, 3]]);
  assert.deepEqual(spendBy(traceOf([delta('a', s(2), { output: 3, from_ms: s(0) })]), T), [[2, 3]]);
  assert.deepEqual(spendBy(traceOf([delta('a', s(2), { output: 3 })]), T), [[2, 3]]);
});

test('h7: a time that is not a whole number fails its event whole, as any malformed field does', () => {
  const facts = foldAll(NO_FACTS, [delta('a', 1000, { output: 3, from_ms: 900.5, to_ms: 1200 })]);
  assert.deepEqual([facts.instances.has('a'), facts.skipped.get('a')], [false, 1]);
});

// h6. The start, in `normalize`, over records in file order.

const SID = 'aaaaaaaa-0000-4000-8000-0000000000f1';
const line = (agent: string, doc: object, last?: number): LineRecord => ({
  event: 'line',
  session_id: SID,
  agent,
  line: doc as LineRecord['line'],
  ...(last === undefined ? {} : { message_last_ms: last }),
});
const stamp = (ms: number) => new Date(1_794_873_600_000 + ms).toISOString();
const userAt = (uuid: string, ms: number, content: unknown = 'go') => ({ type: 'user', uuid, timestamp: stamp(ms), message: { content } });
const assistantAt = (uuid: string, ms: number, id: string, output: number, content: unknown[] = []) => ({
  type: 'assistant',
  uuid,
  timestamp: stamp(ms),
  message: { id, usage: { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: output }, content },
});
function eventsOf(records: readonly SourceRecord[]): PaneEvent[] {
  let carry: Carry = EMPTY_CARRY;
  return records.flatMap((record) => {
    const next = normalize(record, carry);
    carry = next.carry;
    return next.events;
  });
}
const deltas = (events: readonly PaneEvent[]) =>
  events.filter((e) => e.type === 'token_delta').map((e) => [e.t_ms - 1_794_873_600_000, e.data['from_ms'], e.data['to_ms']]);
const T1 = 1_794_873_600_000;

test('h6: a message starts at the largest user stamp before its first line; a result inside it moves nothing', () => {
  const read = { type: 'tool_use', id: 'r1', name: 'Read', input: {} };
  const records = [
    line('a', userAt('p', 0)),
    line('a', userAt('p2', 100)),
    // 2.1.280's shape: a later line of the message carries more output, after a result interleaved in it.
    line('a', assistantAt('m1a', 3000, 'M1', 5, [read]), T1 + 4000),
    line('a', userAt('r', 3500, [{ type: 'tool_result', tool_use_id: 'r1' }])),
    line('a', assistantAt('m1b', 4000, 'M1', 9), T1 + 4000),
    line('a', assistantAt('m2', 6000, 'M2', 2), T1 + 6000),
  ];
  assert.deepEqual(deltas(eventsOf(records)), [
    [3000, T1 + 100, T1 + 4000],
    [4000, T1 + 100, T1 + 4000],
    [6000, T1 + 3500, T1 + 6000],
  ]);
});

test('h6: a transcript with no user line before its first message gives it no from_ms, and a point at its last line', () => {
  const records = [
    line('a', assistantAt('m1', 1000, 'M1', 4), T1 + 2000),
    line('a', assistantAt('m1b', 2000, 'M1', 4), T1 + 2000),
    line('a', userAt('r', 2500, [{ type: 'tool_result', tool_use_id: 'x' }])),
    line('a', assistantAt('m2', 4000, 'M2', 3), T1 + 4000),
  ];
  const events = eventsOf(records);
  assert.deepEqual(deltas(events), [
    [1000, undefined, T1 + 2000],
    [4000, T1 + 2500, T1 + 4000],
  ]);
  const first = events.find((e) => e.type === 'token_delta');
  assert.ok(first !== undefined && !Object.hasOwn(first.data, 'from_ms'), 'absent, not 0 or null');
  // M1's five at its last line, 2 s; M2's four over [2.5, 4] s, one in key 2 and three in key 3.
  assert.deepEqual(spendBy(traceOf(events), T1), [[2, 6], [3, 3]]);
});

test('h6: a line ingest could not mark carries neither key, and the starts are kept per agent', () => {
  const records = [
    line('a', userAt('pa', 0)),
    line('b', userAt('pb', 5000)),
    line('a', assistantAt('ma', 6000, 'MA', 2)),
    line('b', assistantAt('mb', 7000, 'MB', 2), T1 + 7000),
  ];
  assert.deepEqual(deltas(eventsOf(records)), [
    [6000, undefined, undefined],
    [7000, T1 + 5000, T1 + 7000],
  ]);
});

test('h6: a user line stamped earlier than one already seen never lowers the start', () => {
  // `ingest` re-sends the first prompt once meta.json is readable, after the lines read with it.
  const late: LineRecord = { ...line('a', userAt('p', 0)), joined: { agent: { name: 'x' }, late: true } };
  const records = [
    line('a', userAt('p', 0)),
    line('a', assistantAt('m1', 1000, 'M1', 2, [{ type: 'tool_use', id: 'c', name: 'Bash', input: {} }]), T1 + 1000),
    line('a', userAt('r', 2000, [{ type: 'tool_result', tool_use_id: 'c' }])),
    late,
    line('a', assistantAt('m2', 3000, 'M2', 2), T1 + 3000),
  ];
  assert.deepEqual(deltas(eventsOf(records)).at(-1), [3000, T1 + 2000, T1 + 3000]);
});

// h2. The real case (D276): code-optimizer in session 5ce5fcb2, cut to its user and assistant lines.

const AGENT = 'aceb2bcc760cccf99';
const FIXTURE = readFileSync(new URL('test/fixtures/code-optimizer-5ce5fcb2.jsonl', root), 'utf8');

/** The fixture read through `ingest` and the stages, as a follower reads it. */
function replay(text: string): AgentFacts {
  const dir = realpathSync(tempDir('agent-pane-spread-'));
  const sid = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac';
  const folder = join(dir, sid, 'subagents');
  mkdirSync(folder, { recursive: true });
  appendFileSync(join(folder, `agent-${AGENT}.jsonl`), text);
  const binding: Binding = { source: 'flag', sessionId: sid, label: '-x', transcript: join(dir, `${sid}.jsonl`), present: false };
  const ingest = new Ingest(binding);
  const records: SourceRecord[] = [];
  for (let read = ingest.poll(); ; read = ingest.poll()) {
    records.push(...read.records);
    if (!read.more) break;
  }
  const agent = foldAll(NO_FACTS, eventsOf(records)).instances.get(AGENT);
  assert.ok(agent !== undefined);
  return agent;
}

/** The band as `2bab893` drew it: records `ingest` never marked, so every message's spend is a point
 *  where its gain appears. */
function asBuilt(text: string): AgentFacts {
  const records = text
    .split('\n')
    .filter((l) => l !== '')
    .map((l) => line(AGENT, JSON.parse(l) as object));
  const agent = foldAll(NO_FACTS, eventsOf(records)).instances.get(AGENT);
  assert.ok(agent !== undefined);
  return agent;
}

function bandOf(agent: AgentFacts, n: number) {
  const born = agent.life.born_t as number;
  const stop = agent.life.done_t as number;
  const node: RecorderNode = {
    region: 'recorder',
    mode: 'full',
    trace: agent.trace,
    open: null,
    writing: null,
    spans: [],
    born,
    stop,
    worst: null,
    estimated: false,
    partial: false,
    tokens: true,
    hooks: true,
  };
  const strip: StripSpan = { start: born, end: stop, live: false, held: false };
  return { grid: gridOf(node, strip, n), lines: stripCells(node, strip, n + 7).lines };
}

const FIRST_MS = Date.parse('2026-11-08T17:27:12.649Z');
/** Cells whose whole extent lies inside one of the intervals, in seconds from the band's start (the
 *  agent's first line, which the test asserts). */
function insideCells({ grid }: ReturnType<typeof bandOf>, intervals: readonly (readonly [number, number])[]): number[] {
  const inside: number[] = [];
  for (let i = 0; i < grid.m; i += 1) {
    const a = (i * grid.c) / 1000;
    const z = ((i + 1) * grid.c) / 1000;
    if (intervals.some(([s, e]) => a >= s && z <= e)) inside.push(i);
  }
  return inside;
}
const REQUESTS = [
  [0.13, 3.91],
  [4.6, 8.8],
  [10.0, 44.2],
] as const;
const laneOf = (lines: readonly string[], word: string) => [...(lines.find((l) => l.slice(1, 6) === word.padEnd(5)) ?? '')].slice(7);

test('h2: the real case draws spend in every cell inside a request; the tools lane is as built on 2bab893', () => {
  const agent = replay(FIXTURE);
  assert.equal(agent.life.born_t, FIRST_MS, 'the band starts at the first line');
  for (const n of [40, 80, 200]) {
    const band = bandOf(agent, n);
    const inside = insideCells(band, REQUESTS);
    // The check reaches every request, the report most of all (the drawn length can run past the life).
    for (const request of REQUESTS) assert.ok(insideCells(band, [request]).length > 0, `${n} cells: none inside ${request.join('-')} s`);
    const blank = inside.filter((i) => !((band.grid.cells[i]?.spend ?? 0) > 0));
    assert.deepEqual(blank, [], `${n} cells: blank spend inside a request`);
    const spend = laneOf(band.lines, 'spend');
    assert.deepEqual(inside.filter((i) => spend[i] === ' '), [], `${n} cells: a blank glyph inside a request`);
    const old = bandOf(asBuilt(FIXTURE), n);
    assert.deepEqual(laneOf(band.lines, 'tools'), laneOf(old.lines, 'tools'), `${n} cells: the tools lane`);
  }
});

test('h2 control: the band as built on 2bab893 is blank inside the report, from 13 s to 44 s', () => {
  const old = asBuilt(FIXTURE);
  const band = bandOf(old, 80);
  const report = insideCells(band, [[13, 44]]);
  assert.ok(report.length > 0);
  assert.ok(report.every((i) => (band.grid.cells[i]?.spend ?? 0) === 0), 'every report cell blank');
  // And the same events with the keys: the spend total is unchanged, only where it lands.
  const sum = (a: AgentFacts) => a.trace.buckets.reduce((n, [, b]) => n + b.spend, 0);
  assert.equal(sum(replay(FIXTURE)), sum(old));
});

// Review run #34's follow-ups: a spend that is not positive, and held writes applied in runs (security F1).

test('a spend that is not positive writes nothing, while the meter still counts its parts', () => {
  assert.deepEqual(spread(-5, 0, 1000), []);
  assert.deepEqual(spread(-5, 4000, 4000), [], 'a point too');
  const T = 1_794_873_600_000;
  const facts = foldAll(NO_FACTS, [delta('a', T + 2000, { input: 10, cached_input: 30, output: 5, from_ms: T, to_ms: T + 2000 })]);
  const agent = facts.instances.get('a');
  assert.deepEqual([agent?.tokens.input, agent?.tokens.cached_input, agent?.tokens.output], [10, 30, 5]);
  assert.deepEqual(agent?.trace.buckets, [], 'no bucket for -15');
  // A delta of exactly zero after the cached part is no write either, as before P-f1.
  assert.deepEqual(traceOf([delta('a', T, { input: 30, cached_input: 30 })]).buckets, []);
});

/** `n` messages of one agent, each a 900 s spread and a tool call, so one batch makes ~901 n writes. */
function longSpreads(n: number, T = 1_794_873_600_000): PaneEvent[] {
  const events: PaneEvent[] = [];
  for (let k = 0; k < n; k += 1) {
    const from = T + k * 7000;
    events.push(delta('a', from + 900_000, { input: 3, cache_creation: 900 + k, output: 40, from_ms: from, to_ms: from + 900_000 }));
    events.push({ ...delta('a', from + 450_000, {}), type: 'tool_call', data: { call_id: `c${k}`, tool: 'Bash', phase: 'start' } });
    events.push({ ...delta('a', from + 452_000, {}), type: 'tool_call', data: { call_id: `c${k}`, phase: 'end' } });
  }
  return events;
}

test('held trace writes applied in runs give the trace applying them at once gives', () => {
  // 12 messages make ~10,800 writes: two runs of 4,096 and a remainder, against one event per batch.
  const events = longSpreads(12);
  const once = foldAll(NO_FACTS, events).instances.get('a')?.trace;
  let facts = NO_FACTS;
  for (const event of events) facts = foldAll(facts, [event]);
  assert.ok(once !== undefined && once.buckets.length > 0);
  assert.deepEqual(once, facts.instances.get('a')?.trace);
  assert.ok(once.buckets.some(([, b]) => b.busy), 'busy writes interleave with the spreads');
});

test('one batch of 10,000 900 s spreads folds within a 256 MB heap (security F1)', () => {
  // ~9M writes: held to the batch's end they need well over a gigabyte. A child process with a small
  // heap is the check that can fail: holding them all makes it run out and exit non-zero.
  const fold = new URL('../src/fold.js', import.meta.url).href;
  const script = `
    const { foldAll, NO_FACTS } = await import(${JSON.stringify(fold)});
    const T = 1794873600000, events = [];
    for (let k = 0; k < 10000; k += 1) {
      const from = T + k * 7000;
      events.push({ spec: 'agent-pane-event/0.3', event_id: 'e' + k, t_ms: from + 900000, session_id: 's', agent_instance_id: 'a', type: 'token_delta',
        data: { input: 3, cache_creation: 900, cache_read: 0, output: 40, accuracy: 'exact', from_ms: from, to_ms: from + 900000 } });
    }
    const trace = foldAll(NO_FACTS, events).instances.get('a').trace;
    process.stdout.write(String(trace.buckets.reduce((n, [, b]) => n + b.spend, 0)));`;
  const run = spawnSync(process.execPath, ['--max-old-space-size=256', '--input-type=module', '-e', script], { encoding: 'utf8', timeout: 50_000 });
  assert.equal(run.status, 0, `exit ${String(run.status)} ${run.signal ?? ''} ${run.stderr.slice(-300)}`);
  assert.equal(run.stdout, String(10_000 * 943), 'every token lands');
});

test('a tokens that is not a safe integer gives no pairs (NaN, a fraction, Infinity)', () => {
  assert.deepEqual(spread(Number.NaN, 5000, 5000), []);
  assert.deepEqual(spread(1.5, 0, 1000), []);
  assert.deepEqual(spread(Number.POSITIVE_INFINITY, 0, 0), []);
});
