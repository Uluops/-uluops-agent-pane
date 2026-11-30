// The flight recorder's fact (recorder spec §2, D184; checks a1 to a3). `trace` keys by the epoch and
// merges in pairs, so it is bounded for any life and the same for any order of the same events,
// provided each call's start folds before its end. Real sessions get the same three checks from
// `probe/census/fold_cost.mjs --check`; these use synthetic agents and the committed fixture only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { foldAll, NO_FACTS, type AgentFacts, type Bucket, type Facts, type Trace } from '../src/fold.js';
import { HANDBACK, type PaneEvent } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const FLEET: PaneEvent[] = readFileSync(new URL('test/fixtures/fleet-run.events.jsonl', root), 'utf8')
  .split('\n')
  .filter((line) => line !== '')
  .map((line) => JSON.parse(line) as PaneEvent);

/** 2026-11-17T00:00:00Z: a whole second, so keys are easy to read. */
const T0 = 1_794_873_600_000;
let serial = 0;
const event = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3',
  event_id: `trace-${(serial += 1)}`, // Apart from the fixture's `e<n>` ids, which dedup would otherwise merge.
  t_ms: t,
  session_id: 's',
  agent_instance_id: agent,
  type,
  data: data as PaneEvent['data'],
});
const call = (t: number, tool: string, id: string, agent = 'a') => event(agent, 'tool_call', t, { call_id: id, tool, phase: 'start' });
const end = (t: number, id: string, agent = 'a') => event(agent, 'tool_call', t, { call_id: id, phase: 'end' });
const file = (t: number, op: string, agent = 'a') => event(agent, 'file_touched', t, { path: `f${t}`, op });
const spend = (t: number, data: object, agent = 'a') => event(agent, 'token_delta', t, { accuracy: 'exact', ...data });

const TOOLS = ['Read', 'Edit', 'Bash', 'mcp__x__y', 'Agent', 'TodoWrite', 'Grep', 'Glob', 'Write', 'NotebookEdit', 'WebFetch'];
const OPS: Readonly<Record<string, string>> = { Read: 'read', Grep: 'search', Glob: 'glob', Edit: 'edit', Write: 'write', NotebookEdit: 'edit' };

/** An agent living `seconds` with `calls` calls of every class, files, spend, and a hand-back at the end. */
function life(agent: string, seconds: number, calls: number): PaneEvent[] {
  const events = [event(agent, 'agent_spawned', T0, { agent: { name: agent } })];
  const step = Math.floor((seconds * 1000) / (calls + 1));
  for (let n = 0; n < calls; n += 1) {
    const t = T0 + step * (n + 1);
    const tool = TOOLS[n % TOOLS.length] as string;
    events.push(spend(t - 7, { input: 10 + n, cache_creation: n % 3, cache_read: 99, output: 5, thinking: 2 }, agent));
    events.push(call(t, tool, `${agent}${n}`, agent));
    if (OPS[tool] !== undefined) events.push(file(t, OPS[tool] as string, agent));
    events.push(end(t + ((n * 7919) % 20_000) + 1, `${agent}${n}`, agent));
  }
  const last = T0 + seconds * 1000;
  events.push(call(last, HANDBACK, `${agent}-h`, agent), end(last, `${agent}-h`, agent));
  return events;
}

const traceOf = (events: readonly PaneEvent[], agent = 'a'): Trace => {
  const found = foldAll(NO_FACTS, events).instances.get(agent);
  assert.ok(found !== undefined);
  return found.trace;
};
const range = ({ buckets }: Trace) => (buckets.length === 0 ? 0 : (buckets.at(-1)?.[0] ?? 0) - (buckets[0]?.[0] ?? 0) + 1);
const total = (trace: Trace, read: (b: Bucket) => number) => trace.buckets.reduce((sum, [, b]) => sum + read(b), 0);
const sum = (record: Readonly<Record<string, number>>) => Object.values(record).reduce((a, b) => a + b, 0);

/** A seeded shuffle that keeps every call's start before its end, as the order assumption requires (§2.1). */
function shuffled(events: readonly PaneEvent[], seed: number): PaneEvent[] {
  let s = seed >>> 0;
  const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const out = [...events];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as PaneEvent, out[i] as PaneEvent];
  }
  const key = (e: PaneEvent) => `${e.agent_instance_id} ${String(e.data['call_id'])}`;
  const startAt = new Map<string, number>();
  out.forEach((e, i) => {
    if (e.type === 'tool_call' && e.data['phase'] === 'start') startAt.set(key(e), i);
  });
  out.forEach((e, i) => {
    const at = startAt.get(key(e));
    if (e.type === 'tool_call' && e.data['phase'] !== 'start' && at !== undefined && at > i) {
      [out[i], out[at]] = [out[at] as PaneEvent, e];
      startAt.set(key(e), i);
    }
  });
  return out;
}

const TWO_HOURS = life('two', 7200, 300);
const FIFTEEN_HOURS = life('fifteen', 54_000, 1275);
/** Keys exactly 512 apart at level 0: one key more would rise. */
const BOUNDARY = [spend(T0, { output: 1 }, 'edge'), call(T0 + 300_000, 'Read', 'e1', 'edge'), spend(T0 + 511_999, { output: 1 }, 'edge')];
const SIX_HOUR_CALL = [call(T0, 'Bash', 'long', 'six'), spend(T0 + 1, { output: 3 }, 'six'), end(T0 + 6 * 3_600_000, 'long', 'six')];
/** h3 (recorder spec §3.9): messages spread over their generation, overlapping, up to the 900 s cap and
 *  past it, some clamped, over a life long enough to rise twice. Seeded, so a failure re-runs. */
function spreads(agent: string, messages: number): PaneEvent[] {
  let s = 17;
  const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const events = [event(agent, 'agent_spawned', T0, { agent: { name: agent } })];
  let t = T0;
  for (let n = 0; n < messages; n += 1) {
    const from = t + Math.floor(rand() * 5000);
    const length = n % 17 === 0 ? 600_000 + Math.floor(rand() * 400_000) : Math.floor(rand() * 40_000);
    const to = from + length;
    const at = n % 11 === 0 ? to + 3000 : from + Math.floor(rand() * (length + 1)); // some to_ms below t_ms
    const keys = n % 7 === 0 ? { to_ms: to } : { from_ms: from, to_ms: to };
    events.push(spend(at, { input: 1 + Math.floor(rand() * 50_000), cache_creation: n % 5, output: Math.floor(rand() * 9000), ...keys }, agent));
    events.push(call(to, 'Read', `${agent}${n}`, agent), end(to + 400, `${agent}${n}`, agent));
    t = from + Math.floor(length / 2);
  }
  return events;
}
const SPREADS = spreads('spread', 160);
const ALL = [...TWO_HOURS, ...FIFTEEN_HOURS, ...BOUNDARY, ...SIX_HOUR_CALL, ...SPREADS, ...FLEET];

test('the synthetic agents reach what the checks are about', () => {
  const facts = foldAll(NO_FACTS, ALL);
  const at = (id: string) => (facts.instances.get(id) as AgentFacts).trace;
  assert.equal(at('edge').level, 0, 'the boundary agent spans exactly 512 keys');
  assert.equal(range(at('edge')), 512);
  assert.ok(at('fifteen').level >= 6 && at('two').level >= 3, 'both long agents have risen');
  assert.ok(at('fifteen').buckets.some(([, b]) => b.busy) && at('edge').buckets.every(([, b]) => !b.busy), 'busy and idle both occur');
  assert.ok(FLEET.some((e) => e.type === 'tool_call') && FLEET.some((e) => e.type === 'token_delta'));
  // h3's agent: spreads over many keys, a cap passed, a level risen, every share whole.
  const spreadTrace = at('spread');
  assert.ok(spreadTrace.level >= 2, `the spread agent rises: level ${spreadTrace.level}`);
  assert.ok(spreadTrace.buckets.filter(([, b]) => b.spend > 0).length > 100, `spreads cover many keys: ${spreadTrace.buckets.length}`);
  assert.ok(spreadTrace.buckets.every(([, b]) => Number.isSafeInteger(b.spend)), 'whole tokens in every bucket');
  assert.ok(SPREADS.some((e) => e.type === 'token_delta' && (e.data['to_ms'] as number) - (e.data['from_ms'] as number) > 900_000), 'one past the cap');
});

test('a1: twenty shuffles, each start kept before its end, give the in-order trace', () => {
  const want = foldAll(NO_FACTS, ALL);
  for (let seed = 1; seed <= 20; seed += 1) {
    const got = foldAll(NO_FACTS, shuffled(ALL, seed));
    for (const [id, agent] of want.instances) assert.deepEqual(got.instances.get(id)?.trace, agent.trace, `seed ${seed}, ${id}`);
  }
});

test('a2: a 15-hour agent and a 6-hour call stay within 512 keys', () => {
  for (const [events, id] of [[FIFTEEN_HOURS, 'fifteen'], [SIX_HOUR_CALL, 'six']] as const) {
    const trace = traceOf(events, id);
    assert.ok(range(trace) <= 512, `${id}: ${range(trace)}`);
    assert.ok(trace.buckets.length <= 512);
  }
  // The 6-hour call alone sets the level, and draws as one long busy run with no gap.
  const six = traceOf(SIX_HOUR_CALL, 'six');
  assert.equal(six.level, 6);
  assert.ok(six.buckets.every(([, b]) => b.busy));
  assert.equal(six.buckets.length, range(six));
});

test('a3: spend, starts and ops are conserved through every merge', () => {
  const facts = foldAll(NO_FACTS, ALL);
  const handbacks = new Map<string, number>();
  for (const e of ALL) {
    if (e.type === 'tool_call' && e.data['phase'] === 'start' && e.data['tool'] === HANDBACK) {
      handbacks.set(e.agent_instance_id, (handbacks.get(e.agent_instance_id) ?? 0) + 1);
    }
  }
  for (const agent of facts.instances.values()) {
    const { trace, tokens: k } = agent;
    assert.equal(total(trace, (b) => b.spend), k.input - k.cached_input + k.cache_creation + k.output, `${agent.id} spend`);
    assert.equal(total(trace, (b) => sum(b.starts)), agent.tools.count - (handbacks.get(agent.id) ?? 0), `${agent.id} starts`);
    assert.equal(total(trace, (b) => sum(b.ops)), agent.files.reduce((n, f) => n + f.ops.length, 0), `${agent.id} ops`);
  }
});

test('keys count from the epoch, never from the agent\'s birth', () => {
  const trace = traceOf([spend(T0 + 2500, { output: 1 }), spend(T0 + 9100, { output: 1 })]);
  assert.deepEqual(trace.buckets.map(([key]) => key), [(T0 + 2500 - 500) / 1000, (T0 + 9100 - 100) / 1000]);
});

test('a start counts its class by tool name, and the hand-back writes nothing', () => {
  const names = ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'NotebookEdit', 'Bash', 'bash', 'mcp__a__b', 'Agent', 'TodoWrite', 'NewThing', HANDBACK];
  const trace = traceOf(names.map((name, n) => call(T0 + n * 1000, name, `c${n}`)));
  const classes = trace.buckets.map(([, b]) => Object.entries(b.starts).find(([, n]) => n > 0)?.[0]);
  // TodoWrite is `other` here though `tools.other` leaves the quiet tools out: the key says `O rest`.
  assert.deepEqual(classes, ['read', 'read', 'read', 'write', 'write', 'write', 'bash', 'bash', 'mcp', 'agent', 'other', 'other']);
  assert.ok(trace.buckets.every(([, b]) => sum(b.starts) === 1));
});

test('NotebookEdit starts a write and touches an edit', () => {
  const bucket = traceOf([call(T0, 'NotebookEdit', 'n'), file(T0, 'edit')]).buckets[0]?.[1];
  assert.deepEqual([bucket?.starts.write, bucket?.ops.edit, bucket?.ops.write], [1, 1, 0]);
});

test('an end marks its call busy from the start\'s key to its own; a call still open is not busy yet', () => {
  const open = traceOf([call(T0 + 1500, 'Bash', 'x')]);
  assert.ok(open.buckets.every(([, b]) => !b.busy));
  const done = traceOf([call(T0 + 1500, 'Bash', 'x'), end(T0 + 4200, 'x')]);
  assert.deepEqual(done.buckets.map(([key, b]) => [key - T0 / 1000, b.busy]), [[1, true], [2, true], [3, true], [4, true]]);
});

test('an end before its start is clamped to the start; an end with no start, or the hand-back\'s, marks nothing', () => {
  const late = traceOf([call(T0 + 5000, 'Bash', 'x'), end(T0 + 2000, 'x')]);
  assert.deepEqual(late.buckets.map(([key, b]) => [key - T0 / 1000, b.busy]), [[5, true]]);
  assert.deepEqual(traceOf([spend(T0, { output: 1 }), end(T0 + 9000, 'stray')]).buckets.length, 1);
  const handback = traceOf([spend(T0, { output: 1 }), call(T0 + 1000, HANDBACK, 'h'), end(T0 + 9000, 'h')]);
  assert.deepEqual(handback.buckets.map(([key, b]) => [key - T0 / 1000, b.busy]), [[0, false]]);
});

test('spend is the meter\'s effective total: fresh input, cache writes and output; a zero adds no bucket', () => {
  const trace = traceOf([spend(T0, { input: 100, cached_input: 30, cache_creation: 7, cache_read: 1000, output: 5, thinking: 4 })]);
  assert.equal(trace.buckets[0]?.[1].spend, 100 - 30 + 7 + 5);
  assert.equal(traceOf([spend(T0, { output: 1 }), spend(T0 + 3000, { cache_read: 50 })]).buckets.length, 1);
});

test('the level rises before a write would span more than 512 keys, and merged pairs keep every count', () => {
  const two = traceOf([spend(T0, { output: 2 }), spend(T0 + 1000, { output: 3 }), spend(T0 + 512_000, { output: 4 })]);
  assert.equal(two.level, 1);
  assert.deepEqual(two.buckets.map(([key, b]) => [key - T0 / 2000, b.spend]), [[0, 5], [256, 4]]);
  // Busy ORs: an idle second merged with a busy one is busy.
  const merged = traceOf([spend(T0, { output: 1 }), call(T0 + 1000, 'Bash', 'x'), end(T0 + 1500, 'x'), spend(T0 + 600_000, { output: 1 })]);
  assert.deepEqual(merged.buckets.map(([key, b]) => [key - T0 / 2000, b.busy]), [[0, true], [300, false]]);
  // A 600-second call rises once, before its fill: every key from start to end is busy, none cut.
  const call600 = traceOf([call(T0, 'Bash', 'x'), end(T0 + 600_000, 'x')]);
  assert.equal(call600.level, 1);
  assert.equal(call600.buckets.length, 301);
  assert.ok(call600.buckets.every(([, b]) => b.busy));
});

test('an unknown file op fails its event whole: no file, no trace, one skip', () => {
  const facts = foldAll(NO_FACTS, [spend(T0, { output: 1 }), file(T0 + 1000, 'chmod')]);
  const agent = facts.instances.get('a') as AgentFacts;
  assert.deepEqual([agent.files.length, agent.trace.buckets.length, facts.skipped.get('a')], [0, 1, 1]);
});

test('folding on never changes a trace already handed out, even across a rise', () => {
  const first: Facts = foldAll(NO_FACTS, [call(T0, 'Read', 'r'), end(T0 + 3000, 'r')]);
  const before = structuredClone(first.instances.get('a')?.trace);
  const later = foldAll(first, [spend(T0 + 1000, { output: 1 }), spend(T0 + 3_600_000, { output: 1 })]);
  assert.deepEqual(first.instances.get('a')?.trace, before);
  assert.ok((later.instances.get('a')?.trace.level ?? 0) > 0);
});
