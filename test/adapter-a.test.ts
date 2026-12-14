// R3-2 (main spec §11.1, D316): Adapter A turns the in-session pane's engine events into event-0.3 events.
// Exit: every event it makes passes the event schema; a planted spawn, steps, tool calls and end fold to the
// facts the matching transcript folds to (M1, now per agent); and an agent the adapter did not see spawn
// makes nothing (one source per agent). The reload half of the exit is the plugin's own test
// (`plugin/tests/adapter.test.ts`), since only the hooks runtime can show `$.state` outliving a reload.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { tempDir } from './tmp.js';
import { adapt, EMPTY_ADAPTER, type AdapterCarry, type EngineEvent, type EngineUsage } from '../src/adapter_a.js';
import type { Binding } from '../src/binding.js';
import { foldAll, NO_FACTS, type AgentFacts } from '../src/fold.js';
import { Ingest, type SourceRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac';
const AGENT = 'aceb2bcc760cccf99';
const TYPE = 'code-optimizer';
const TASK = 'Optimize the fold';
const FIXTURE = readFileSync(new URL('test/fixtures/code-optimizer-5ce5fcb2.jsonl', root), 'utf8');

function run(events: readonly EngineEvent[], from: AdapterCarry = EMPTY_ADAPTER): { carry: AdapterCarry; events: PaneEvent[] } {
  let carry = from;
  const out: PaneEvent[] = [];
  for (const event of events) {
    const next = adapt(carry, event, SID);
    carry = next.carry;
    out.push(...next.events);
  }
  return { carry, events: out };
}

/** The fixture as a follower reads it: `ingest` over a session folder, with the meta.json that names it. */
function fromTranscript(): AgentFacts {
  const dir = realpathSync(tempDir('agent-pane-adapter-'));
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `agent-${AGENT}.jsonl`), FIXTURE);
  writeFileSync(join(folder, `agent-${AGENT}.meta.json`), JSON.stringify({ agentType: TYPE, description: TASK }));
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript: join(dir, `${SID}.jsonl`), present: false };
  const ingest = new Ingest(binding);
  const records: SourceRecord[] = [];
  for (let read = ingest.poll(); ; read = ingest.poll()) {
    records.push(...read.records);
    if (!read.more) break;
  }
  let carry: Carry = EMPTY_CARRY;
  const events = records.flatMap((record) => {
    const next = normalize(record, carry);
    carry = next.carry;
    return next.events;
  });
  const agent = foldAll(NO_FACTS, events).instances.get(AGENT);
  assert.ok(agent !== undefined);
  return agent;
}

type Line = { type: string; timestamp: string; message: { id?: string; usage?: EngineUsage; content: unknown } };
type Block = { type: string; id?: string; name?: string; tool_use_id?: string };

/**
 * The engine events the same run gives a hooks module, planted from the transcript (R3-0's measured order): the
 * spawn and its turn at the first prompt; each message one `turn.step`, sent at the last prompt or result
 * before it and complete at its last line; each tool call starting at its `tool_use` line and ending at its
 * result; the turn's end at the handback's result, with the turn's whole usage. Only the times are read off
 * the transcript; nothing of its shape reaches the adapter.
 */
function planted(): EngineEvent[] {
  const lines = FIXTURE.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Line);
  const at = (line: Line) => Date.parse(line.timestamp);
  const blocks = (line: Line) => (Array.isArray(line.message.content) ? (line.message.content as Block[]) : []);
  const first = at(lines[0] as Line);
  const out: EngineEvent[] = [
    { kind: 'spawn', t: first, agentId: AGENT, toolUseId: 'toolu_parent', subagentType: TYPE, description: TASK, cwd: '' },
    { kind: 'turn_start', t: first, agentId: AGENT, turnId: 'T1' },
  ];
  const steps = new Map<string, { from: number; first: number; t: number; usage: EngineUsage }>();
  let prompt = first;
  let end = first;
  const total = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  for (const line of lines) {
    if (line.type === 'user') {
      prompt = Math.max(prompt, at(line));
      for (const block of blocks(line)) {
        if (block.type !== 'tool_result') continue;
        out.push({ kind: 'tool', t: at(line), agentId: AGENT, toolUseId: block.tool_use_id as string, tool: '', phase: 'end' });
        end = at(line);
      }
      continue;
    }
    const id = line.message.id as string;
    const usage = line.message.usage as EngineUsage;
    const seen = steps.get(id);
    steps.set(id, { from: seen?.from ?? prompt, first: seen?.first ?? at(line), t: at(line), usage });
    for (const block of blocks(line)) {
      if (block.type === 'tool_use') out.push({ kind: 'tool', t: at(line), agentId: AGENT, toolUseId: block.id as string, tool: block.name as string, phase: 'start', input: {} });
    }
  }
  let index = 0;
  for (const { from, first, t, usage } of steps.values()) {
    out.push({ kind: 'step', t, from, first, agentId: AGENT, turnId: 'T1', index: index++, usage });
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += usage[key];
  }
  out.push({ kind: 'complete', t: end, agentId: AGENT, turnId: 'T1', reason: 'answer', usage: total });
  // fold reads by time, not arrival (§5.4), so the order planted here is the engine's, sorted by time.
  return out.sort((a, b) => a.t - b.t);
}

const facts = (events: readonly PaneEvent[], id = AGENT) => foldAll(NO_FACTS, events).instances.get(id);

test('M1 per agent: the planted run folds to the facts its transcript folds to', () => {
  const want = fromTranscript();
  const got = facts(run(planted()).events);
  assert.ok(got !== undefined);
  // Not inert: the transcript's agent spent, called tools and stopped, so equal facts are about something.
  assert.ok(want.tokens.output > 0 && want.tools.count === 3 && want.life.done_t !== null);
  // One fact differs, by its source, and is pinned rather than skipped: `start_t`. The transcript writes two
  // plain prompt lines at a spawn (here 127 ms apart) and `normalize` reads each as a start, so its start is the
  // second; the engine has one spawn, so the adapter's is the spawn itself. Everything else is equal.
  const lines = FIXTURE.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Line);
  const prompts = lines.filter((l) => l.type === 'user' && !Array.isArray(l.message.content)).map((l) => Date.parse(l.timestamp));
  assert.deepEqual([got.life.start_t, want.life.start_t], [prompts[0], prompts[1]]);
  const same = (k: keyof AgentFacts) => (k === 'life' ? { ...want.life, start_t: got.life.start_t } : want[k]);
  const diff = (Object.keys(want) as (keyof AgentFacts)[]).filter((k) => text(same(k)) !== text(got[k]));
  assert.deepEqual(diff, [], diff.map((k) => `${k}\n  transcript ${text(want[k])}\n  adapter    ${text(got[k])}`).join('\n'));
});

test('M1 control: a changed step changes the facts, so the equality above can fail', () => {
  const want = fromTranscript();
  const events = planted().map((e) => (e.kind === 'step' && e.index === 1 && e.usage !== null ? { ...e, usage: { ...e.usage, output_tokens: e.usage.output_tokens + 1 } } : e));
  const got = facts(run(events).events);
  assert.ok(got !== undefined);
  assert.notEqual(text(got.tokens), text(want.tokens));
});

function text(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) => (v instanceof Map ? [...v.entries()] : v instanceof Set ? [...v] : v));
}

const USAGE = { input_tokens: 3, output_tokens: 40, cache_read_input_tokens: 100, cache_creation_input_tokens: 7, model: 'claude-sonnet-5-5' };
const T0 = 1_800_000_000_000;

/** One of every kind the adapter makes, a wake and a lost step among them. */
const EVERY: EngineEvent[] = [
  { kind: 'spawn', t: T0, agentId: 'a1', toolUseId: 'toolu_p', subagentType: 'code-auditor', description: 'Audit\tthe  fold', cwd: '/repo' },
  { kind: 'turn_start', t: T0, agentId: 'a1', turnId: 'T1' },
  { kind: 'step', t: T0 + 900, from: T0 + 10, first: T0 + 300, agentId: 'a1', turnId: 'T1', index: 0, usage: USAGE },
  { kind: 'tool', t: T0 + 900, agentId: 'a1', toolUseId: 'toolu_r', tool: 'Read', phase: 'start', input: { file_path: '/repo/src/stage/fold.ts' } },
  { kind: 'tool', t: T0 + 950, agentId: 'a1', toolUseId: 'toolu_r', tool: 'Read', phase: 'end' },
  { kind: 'tool', t: T0 + 960, agentId: 'a1', toolUseId: 'toolu_b', tool: 'Bash', phase: 'start', input: { command: 'ls' } },
  { kind: 'tool', t: T0 + 990, agentId: 'a1', toolUseId: 'toolu_b', tool: 'Bash', phase: 'end' },
  // The second step was lost (a reload mid-stream): the turn's end carries what it spent.
  { kind: 'complete', t: T0 + 2000, agentId: 'a1', turnId: 'T1', reason: 'answer', usage: { ...USAGE, output_tokens: 100, input_tokens: 6 } },
  { kind: 'turn_start', t: T0 + 700_000, agentId: 'a1', turnId: 'T2' },
  { kind: 'complete', t: T0 + 700_500, agentId: 'a1', turnId: 'T2', reason: 'aborted' },
  { kind: 'spawn', t: T0 + 10, agentId: 'a2', toolUseId: 'toolu_q', subagentType: '', description: '', cwd: '/repo' },
  { kind: 'turn_start', t: T0 + 10, agentId: 'a2', turnId: 'T3' },
  { kind: 'complete', t: T0 + 50, agentId: 'a2', turnId: 'T3', reason: 'error' },
  { kind: 'session_end', t: T0 + 800_000, reason: 'prompt_input_exit' },
];

test('every event the adapter makes passes the closed event schema, one of each kind', () => {
  const schema = JSON.parse(readFileSync(new URL('schemas/event-0.3.schema.json', root), 'utf8')) as object;
  const validate = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
  const { events } = run(EVERY);
  const kinds = new Set(events.map((e) => e.type));
  for (const kind of ['agent_spawned', 'token_delta', 'file_touched', 'tool_call', 'agent_done', 'agent_error', 'session_ended']) {
    assert.ok(kinds.has(kind), `no ${kind} in the sample, so this proves nothing about it`);
  }
  for (const event of events) assert.ok(validate(event), `${event.type}: ${JSON.stringify(validate.errors)}`);
  // The control: the same validator refuses an event grown a key.
  const grown = { ...(events[0] as PaneEvent), data: { ...(events[0] as PaneEvent).data, prompt: 'x' } };
  assert.equal(validate(grown), false);
});

test('what each kind says: label, wake, file path, spend span, stops and the session end', () => {
  const { events } = run(EVERY);
  const of = (type: string, agent = 'a1') => events.filter((e) => e.type === type && e.agent_instance_id === agent).map((e) => e.data);
  assert.deepEqual(of('agent_spawned'), [
    { agent: { name: 'code-auditor' }, task_summary: 'Audit the fold' },
    { agent: { name: 'code-auditor' }, task_summary: 'Audit the fold' },
  ]);
  assert.deepEqual(of('agent_spawned', 'a2'), [{ agent: { name: 'unknown' } }]);
  // Three segments under the spawn's cwd: relative to the cwd it is `src/stage/fold.ts`; with no cwd,
  // `relative` falls back to the last two (`stage/fold.ts`), so this tells the two apart (run #47).
  assert.deepEqual(of('file_touched'), [{ path: 'src/stage/fold.ts', op: 'read' }]);
  assert.deepEqual(of('tool_call').map((d) => `${String(d['call_id'])}:${String(d['phase'])}`), ['toolu_r:start', 'toolu_r:end', 'toolu_b:start', 'toolu_b:end']);
  const tok = events.filter((e) => e.type === 'token_delta');
  assert.deepEqual(
    tok.map((e) => [e.t_ms - T0, e.data['from_ms'], e.data['to_ms'], e.data['output'], e.data['input']]),
    [
      [300, T0 + 10, T0 + 900, 40, 3],
      [2000, undefined, undefined, 60, 3],
    ],
  );
  assert.ok(tok.every((e) => e.data['accuracy'] === 'exact' && e.data['model'] === 'claude-sonnet-5-5'));
  assert.deepEqual(of('agent_done'), [{}, { interrupted: true }]);
  assert.deepEqual([of('agent_error', 'a2'), of('agent_done', 'a2')], [[{ kind: 'api_error' }], [{}]]);
  assert.deepEqual(events.filter((e) => e.type === 'session_ended').map((e) => [e.agent_instance_id, e.data]), [['session', { reason: 'prompt_input_exit' }]]);
});

test("a turn's end adds only what its steps did not: the total is the turn's, never counted twice", () => {
  const steps = (n: number): EngineEvent[] =>
    Array.from({ length: n }, (_, index) => ({ kind: 'step', t: T0 + 100 * (index + 1), from: T0, first: T0, agentId: 'a1', turnId: 'T1', index, usage: USAGE }) as const);
  const total = { ...USAGE, input_tokens: 9, output_tokens: 120, cache_read_input_tokens: 300, cache_creation_input_tokens: 21 };
  for (const heard of [0, 1, 2, 3]) {
    const events = [EVERY[0] as EngineEvent, EVERY[1] as EngineEvent, ...steps(heard), { kind: 'complete', t: T0 + 500, agentId: 'a1', turnId: 'T1', reason: 'answer', usage: total } as const];
    const got = facts(run(events).events, 'a1');
    assert.ok(got !== undefined);
    assert.deepEqual([got.tokens.input, got.tokens.output, got.tokens.cache_read, got.tokens.cache_creation], [9, 120, 300, 21], `${heard} steps heard`);
  }
});

test('one source per agent (D316): an agent whose spawn the adapter did not see, and the main loop, make nothing', () => {
  const stranger: EngineEvent[] = [
    { kind: 'turn_start', t: T0, agentId: 'old', turnId: 'T9' },
    { kind: 'step', t: T0 + 1, from: T0, first: T0, agentId: 'old', turnId: 'T9', index: 0, usage: USAGE },
    { kind: 'tool', t: T0 + 2, agentId: 'old', toolUseId: 'toolu_x', tool: 'Read', phase: 'start', input: { file_path: '/x' } },
    { kind: 'complete', t: T0 + 3, agentId: 'old', turnId: 'T9', reason: 'answer', usage: USAGE },
    { kind: 'step', t: T0 + 1, from: T0, first: T0, agentId: '', turnId: 'M', index: 0, usage: USAGE },
    { kind: 'spawn', t: T0, agentId: 'session', toolUseId: 't', subagentType: 'x', description: '', cwd: '' },
    { kind: 'spawn', t: T0, agentId: '', toolUseId: 't', subagentType: 'x', description: '', cwd: '' },
  ];
  assert.deepEqual(run(stranger).events, []);
  // A spawn heard twice (the engine's own retry of a hook chain) starts the agent once.
  assert.equal(run([EVERY[0] as EngineEvent, EVERY[0] as EngineEvent]).events.length, 1);
});

test("ids carry the adapter's mark, so none can equal normalize's and fold's dedupe never merges two sources", () => {
  const { events } = run(EVERY);
  assert.ok(events.length > 10);
  for (const e of events) assert.match(e.event_id, /^5ce5fcb2:[^:]+:A:/);
  assert.equal(new Set(events.map((e) => e.event_id)).size, events.length);
});

test('the carry is plain JSON and never changed: a reload that keeps it in $.state resumes where it stood', () => {
  const whole = run(EVERY).events;
  for (let cut = 0; cut <= EVERY.length; cut += 1) {
    const before = run(EVERY.slice(0, cut));
    const kept = JSON.parse(JSON.stringify(before.carry)) as AdapterCarry;
    const frozen = structuredClone(kept);
    const after = run(EVERY.slice(cut), kept);
    assert.deepEqual(kept, frozen, `the carry was changed after the cut at ${cut}`);
    assert.deepEqual([...before.events, ...after.events], whole, `cut at ${cut}`);
  }
});

test('usage is read as counts: a step that spent nothing makes nothing, and a bad number is no tokens', () => {
  const at = (usage: EngineUsage): EngineEvent => ({ kind: 'step', t: T0 + 5, from: T0, first: T0, agentId: 'a1', turnId: 'T1', index: 0, usage });
  const zero = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  assert.deepEqual(run([EVERY[0] as EngineEvent, at(zero)]).events.map((e) => e.type), ['agent_spawned']);
  const bad = { input_tokens: -5, output_tokens: 2.7, cache_read_input_tokens: Number.NaN, cache_creation_input_tokens: Number.POSITIVE_INFINITY };
  const tok = run([EVERY[0] as EngineEvent, at(bad)]).events.find((e) => e.type === 'token_delta');
  assert.deepEqual([tok?.data['input'], tok?.data['output'], tok?.data['cache_read'], tok?.data['cache_creation']], [0, 2, 0, 0]);
});

test('a session end with no reason says unknown, so the schema still takes it', () => {
  const [end] = run([{ kind: 'session_end', t: T0, reason: '' }]).events;
  assert.deepEqual(end?.data, { reason: 'unknown' });
});

test('a turn heard start twice (a hook chain run again) is one run: no wake, the first nor a later one', () => {
  const start = (turnId: string, t: number): EngineEvent => ({ kind: 'turn_start', t, agentId: 'a1', turnId });
  const wakes = (events: readonly EngineEvent[]) => run([EVERY[0] as EngineEvent, ...events]).events.filter((e) => e.type === 'agent_spawned').length;
  assert.equal(wakes([start('T1', T0), start('T1', T0 + 1)]), 1);
  assert.equal(wakes([start('T1', T0), start('T2', T0 + 700_000), start('T2', T0 + 700_001)]), 2);
});

test('an id or a tool named like a prototype key is an own key, never an inherited one (run #47)', () => {
  const events: EngineEvent[] = [
    { kind: 'spawn', t: T0, agentId: 'constructor', toolUseId: 't', subagentType: 'code-auditor', description: '', cwd: '/repo' },
    { kind: 'tool', t: T0 + 1, agentId: 'constructor', toolUseId: 'toolu_x', tool: 'toString', phase: 'start', input: { path: '/repo/a/b/c.ts' } },
    { kind: 'tool', t: T0 + 2, agentId: 'constructor', toolUseId: 'toolu_x', tool: 'toString', phase: 'end' },
    // Never spawned: `toString` is not an agent, whatever Object.prototype holds.
    { kind: 'tool', t: T0 + 3, agentId: 'toString', toolUseId: 'toolu_y', tool: 'Read', phase: 'start', input: { file_path: '/repo/x.ts' } },
  ];
  const out = run(events).events;
  assert.deepEqual(out.map((e) => [e.agent_instance_id, e.type]), [
    ['constructor', 'agent_spawned'],
    ['constructor', 'tool_call'],
    ['constructor', 'tool_call'],
  ]);
  // `toString` is not a file tool: no file is touched for it.
  assert.ok(!out.some((e) => e.type === 'file_touched'));
});
