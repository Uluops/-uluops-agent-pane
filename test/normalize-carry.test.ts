import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { LineRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, PersistentMap, type Carry, type PaneEvent } from '../src/normalize.js';

// The carry's per-id maps (issue 642a7df1): normalize copied each of them whole on every new id, so an agent of
// N messages cost N squared. These hold what must not move when they are replaced: the events a stream makes,
// the scaling, and the persistence a pure stage depends on.

const SID = 'ssssssssssss';
const stamp = (n: number) => new Date(Date.UTC(2026, 10, 4) + n * 1000).toISOString();

/** mulberry32: a seeded stream, so the same records every run. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function usage(output: number, input: number) {
  return {
    input_tokens: input,
    output_tokens: output,
    cache_read_input_tokens: input % 7,
    cache_creation_input_tokens: input % 5,
    output_tokens_details: { thinking_tokens: Math.floor(output / 3) },
  };
}

/** Several agents; ids repeat, their counters rise and fall; results land inside a message; handbacks and interrupts. */
function syntheticStream(seed: number, length: number): LineRecord[] {
  const next = mulberry32(seed);
  const agents = ['a1', 'a2', 'a3', 'a4'];
  const records: LineRecord[] = [];
  const open = new Map<string, string[]>();
  const make = (agent: string, n: number, type: string, message: object, extra: object = {}): LineRecord => ({
    event: 'line',
    session_id: SID,
    agent,
    line: { type, uuid: `u${n}`, timestamp: stamp(n), cwd: '/w', message, ...extra },
    ...(type === 'assistant' && next() < 0.5 ? { message_last_ms: Date.UTC(2026, 10, 4) + (n + 3) * 1000 } : {}),
  });
  for (let n = 0; n < length; n += 1) {
    const agent = agents[Math.floor(next() * agents.length)] as string;
    const roll = next();
    const calls = open.get(agent) ?? [];
    if (roll < 0.1) {
      records.push(make(agent, n, 'user', { content: 'go' }));
    } else if (roll < 0.15) {
      records.push(make(agent, n, 'user', { content: [{ type: 'text', text: '[Request interrupted by user]' }] }));
    } else if (roll < 0.3 && calls.length > 0) {
      const call = calls.shift() as string;
      open.set(agent, calls);
      records.push(make(agent, n, 'user', { content: [{ type: 'tool_result', tool_use_id: call }] }, next() < 0.3 ? { permissionDecision: { source: 'user_temporary' } } : {}));
    } else {
      // A message id from a small pool: repeats, and a counter that can fall.
      const id = `m${agent}${Math.floor(next() * 12)}`;
      const output = Math.floor(next() * 400);
      const call = `c${n}`;
      const handback = next() < 0.12;
      const content = [
        { type: 'text', text: 'x' },
        { type: 'tool_use', id: call, name: handback ? 'SubagentHandback' : 'Read', input: { file_path: `/w/f${n % 9}.ts` } },
      ];
      calls.push(call);
      open.set(agent, calls);
      records.push(make(agent, n, 'assistant', { id, usage: usage(output, Math.floor(next() * 90)), content, ...(next() < 0.5 ? { model: 'claude-opus-5' } : {}) }));
    }
  }
  return records;
}

function run(records: readonly LineRecord[]): { carry: Carry; events: PaneEvent[] } {
  let carry = EMPTY_CARRY;
  const events: PaneEvent[] = [];
  for (const record of records) {
    const made = normalize(record, carry);
    carry = made.carry;
    events.push(...made.events);
  }
  return { carry, events };
}

// Committed at aed211c, before the carry's maps were replaced. A change to it is a change to what normalize emits.
const STREAM_SHA256 = 'ae28ec8ed464f7a63058ec8ef824656b71e1bd5ecb996c83abdcebe346ff56e2';
const STREAM_EVENTS = 6953;

test('a seeded stream of several agents makes the events it always made (642a7df1)', () => {
  const { events } = run(syntheticStream(20261202, 4000));
  const types = new Set(events.map((e) => e.type));
  for (const type of ['token_delta', 'tool_call', 'file_touched', 'agent_spawned', 'agent_done']) assert.ok(types.has(type), `the stream reaches ${type}`);
  assert.ok(events.some((e) => e.type === 'agent_done' && (e.data as { interrupted?: boolean }).interrupted === true), 'an interrupt');
  assert.equal(events.length, STREAM_EVENTS);
  assert.equal(createHash('sha256').update(JSON.stringify(events)).digest('hex'), STREAM_SHA256);
});

/** One agent of N distinct message ids, one assistant line each. */
function distinct(n: number): LineRecord[] {
  const out: LineRecord[] = [];
  for (let k = 0; k < n; k += 1)
    out.push({ event: 'line', session_id: SID, agent: 'a', line: { type: 'assistant', uuid: `u${k}`, timestamp: stamp(k), cwd: '/w', message: { id: `msg_${k}`, usage: usage(k % 50, k % 30), content: [] } } });
  return out;
}

function bestOf3(n: number): number {
  const records = distinct(n);
  let best = Infinity;
  for (let k = 0; k < 3; k += 1) {
    const from = process.hrtime.bigint();
    run(records);
    best = Math.min(best, Number(process.hrtime.bigint() - from) / 1e6);
  }
  return best;
}

test('an agent of N distinct message ids costs about N, not N squared (642a7df1)', () => {
  let small = bestOf3(2000);
  let large = bestOf3(16_000);
  // A busy machine slows one side and not the other. Measured again, linear code comes in under the bound; quadratic
  // code never does (ship run #73: 9 of 12 runs red with six suites at once).
  for (let round = 0; round < 8 && large / small >= 24; round += 1) {
    small = bestOf3(2000);
    large = bestOf3(16_000);
  }
  const huge = bestOf3(35_000);
  console.log(`# carry scaling: 2k ${small.toFixed(1)} ms, 16k ${large.toFixed(1)} ms (x${(large / small).toFixed(1)}), 35k ${huge.toFixed(1)} ms`);
  assert.ok(large / small < 24, `16k/2k = ${(large / small).toFixed(1)}; linear is 8, quadratic 64`);
  // A bound on the clock, not the shape: far past a loaded machine's time (run #68), far under quadratic's.
  assert.ok(huge < 10_000, `35k ids took ${huge.toFixed(0)} ms`);
});

test('a persistent map keeps every earlier version whole as ids are added (642a7df1)', () => {
  const versions: PersistentMap<number>[] = [PersistentMap.EMPTY];
  for (let n = 0; n < 5000; n += 1) versions.push((versions[n] as PersistentMap<number>).set(`id-${n}`, n));
  for (let k = 0; k < versions.length; k += 25) {
    const map = versions[k] as PersistentMap<number>;
    for (let n = 0; n < 5000; n += 7) assert.equal(map.get(`id-${n}`), n < k ? n : undefined, `version ${k}, id ${n}`);
  }
  // A key set again leaves the version it was set from alone.
  const before = versions[100] as PersistentMap<number>;
  const after = before.set('id-5', -1);
  assert.equal(before.get('id-5'), 5);
  assert.equal(after.get('id-5'), -1);
  assert.equal(after.has('id-99'), true);
  assert.equal(PersistentMap.EMPTY.has('id-0'), false, 'the shared empty map is still empty');
});

test('ids that share a bucket are all kept: more ids than buckets, against a Map (642a7df1)', () => {
  // 16 bits of hash pick the bucket, so 80,000 ids put several into one bucket for certain.
  let map: PersistentMap<number> = PersistentMap.EMPTY;
  const oracle = new Map<string, number>();
  for (let n = 0; n < 80_000; n += 1) {
    map = map.set(`m${n}`, n);
    oracle.set(`m${n}`, n);
  }
  for (const [id, value] of oracle) assert.equal(map.get(id), value, id);
  assert.equal(map.get('m80000'), undefined);
  assert.equal(map.get('__proto__'), undefined);
  assert.equal(map.set('__proto__', 1).get('__proto__'), 1);
});
