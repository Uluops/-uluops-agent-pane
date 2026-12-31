// DA-3 part 1 (dashboard spec §7): the shared counts, asking, stalled and your turn from one function each over
// settled facts (DB-59, DB-64, DB-66), the newest standing prompt (DB-63), and the door facts (DB-79..DB-81,
// DB-101, DB-102, DB-105, DB-106, DB-112). Each test names its control; those that need a code change are
// mutants in `test/mutants.ts` under the same words.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { BG_TASK_HOLD_MS, asking, derive, needsOf, newestPrompt, stalled, yourTurn, type MainFacts, type Needs } from '../src/derive.js';
import { settle, type Readable, type Titles } from '../src/dashboard_rows.js';
import { foldAll, NO_FACTS, type Facts } from '../src/fold.js';
import type { TurnFacts } from '../src/ingest.js';
import type { PaneEvent } from '../src/normalize.js';
import { Pipeline } from '../src/pipeline.js';
import type { ViewHealth } from '../src/project.js';

let serial = 0;
const event = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3',
  event_id: `e${(serial += 1)}`,
  t_ms: t,
  session_id: 's',
  agent_instance_id: agent,
  type,
  data: data as PaneEvent['data'],
});
const spawn = (agent: string, t: number, name: string = agent) => event(agent, 'agent_spawned', t, { agent: { name } });
const call = (agent: string, t: number, id = `c${t}`) => event(agent, 'tool_call', t, { call_id: id, tool: 'Bash', phase: 'start' });
const stop = (agent: string, t: number) => event(agent, 'agent_done', t);
const fail = (agent: string, t: number) => event(agent, 'agent_error', t, { kind: 'server_error' });
const block = (agent: string, t: number) => event(agent, 'blocked', t, { block_id: `b${t}`, subject: 'Bash' });
const tokens = (agent: string, t: number, accuracy = 'exact') =>
  event(agent, 'token_delta', t, { input: 100, cached_input: 0, cache_creation: 0, cache_read: 0, output: 10, thinking: 0, accuracy });
const report = (agent: string, t: number, findings: string, count = 0, cut = false) =>
  event(agent, 'report_ready', t, {
    report_id: `r-${agent}`,
    bytes: 1,
    sha256: '0'.repeat(64),
    store: 'transcript',
    locator: 'x',
    findings,
    items: Array.from({ length: count }, (_, k) => ({ severity: 'high', title: `f${k}` })),
    ...(cut ? { items_cut: true } : {}),
  });

const MIN = 60_000;
const HEALTHY: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const TITLES: Titles = { themes: [], archetypes: new Map([['default', { theme_id: 'archetype/default' }]]) };
const QUIET: MainFacts = { blocks: [], tools: new Map(), starts: [], calls: [], results: [], interrupts: [], ticks: [], ended: null };
const NO_TURN: TurnFacts = { endedAt: null, endDueAt: null, agentsPending: false, tasks: new Map(), promptAt: null, endLost: false, interrupted: false };
const factsOf = (...events: PaneEvent[]): Facts => foldAll(NO_FACTS, events);
const row = (facts: Facts, over: { main?: Partial<MainFacts>; turn?: Partial<TurnFacts> } = {}): Readable => ({
  facts,
  mainThread: { ...QUIET, ...over.main },
  turn: { ...NO_TURN, ...over.turn },
  title: undefined,
});
const needs = (over: Partial<Needs>): Needs => ({ ended: null, mainPrompts: [], agentPrompts: [], stalls: [], turn: NO_TURN, mainActiveAt: null, ...over });

// --- asking, stalled, your turn -------------------------------------------------------------------

test('DA-3: an errored agent with a prompt standing asks: asking reads the active signals, never the first', () => {
  // Control (mutant "an agent asks only when blocked is its first signal"): `error` leads, so it would not ask.
  const facts = factsOf(spawn('a', 1000), call('a', 1100), fail('a', 1150), block('a', 1200));
  const agent = facts.instances.get('a');
  assert.ok(agent !== undefined);
  const signals = derive(agent, 2000);
  assert.equal(signals.signal, 'error');
  assert.ok(signals.active.includes('blocked'), 'the fixture holds both');
  const n = needsOf(facts, QUIET, NO_TURN, 2000);
  assert.equal(asking(n), true);
  assert.deepEqual(n.agentPrompts, [[1200]]);
});

test('DA-3: stalled is quiet past 10 min, not asking and not ended; an end clears both', () => {
  // Controls (mutants "a stalled session that asks reads stalled", "an ended session still asks").
  const facts = factsOf(spawn('a', 1000), call('a', 1100));
  assert.equal(stalled(needsOf(facts, QUIET, NO_TURN, 1100 + 10 * MIN)), true);
  assert.equal(stalled(needsOf(facts, QUIET, NO_TURN, 1100 + 9 * MIN)), false);
  assert.equal(stalled(needs({ stalls: [1], mainPrompts: [5] })), false, 'asking comes first');
  assert.equal(asking(needs({ mainPrompts: [5], ended: { t: 9, reason: 'exit' } })), false);
  assert.equal(stalled(needs({ stalls: [1], ended: { t: 9, reason: 'exit' } })), false);
});

test('DA-4: a stall is kept as the agent\'s last event time, so its age advances in a released row', () => {
  // Control (mutant "a stall's time is the prompt's clock, not the agent's last event"): taken at the clock, a
  // released row's stall would read as starting when the row was last read.
  const facts = factsOf(spawn('a', 1000), call('a', 1100), spawn('b', 1200), call('b', 1300));
  assert.deepEqual([...needsOf(facts, QUIET, NO_TURN, 1300 + 20 * MIN).stalls].sort((x, y) => x - y), [1100, 1300]);
});

test('DA-3: a turn-end line with a background agent pending is not your turn', () => {
  // Control (mutant "the pending count is ignored"): it reads `›`.
  const turn = { ...NO_TURN, endedAt: 2000 };
  assert.equal(yourTurn(needs({ turn, mainActiveAt: 1500 }), 3000), true);
  assert.equal(yourTurn(needs({ turn: { ...turn, agentsPending: true }, mainActiveAt: 1500 }), 3000), false);
  assert.equal(yourTurn(needs({ turn, mainActiveAt: 2000 }), 3000), false, 'the line must be newer than the last tick or call');
  assert.equal(yourTurn(needs({ turn: NO_TURN }), 3000), false, 'no turn-end line, no turn');
});

test('DA-3: an asking, stalled or ended session is never your turn', () => {
  // Controls (mutants "your turn does not exclude asking", "... stalled", "... an end").
  const turn = { ...NO_TURN, endedAt: 2000 };
  assert.equal(yourTurn(needs({ turn, mainPrompts: [2500] }), 3000), false);
  assert.equal(yourTurn(needs({ turn, agentPrompts: [[2500]] }), 3000), false);
  assert.equal(yourTurn(needs({ turn, stalls: [1] }), 3000), false);
  assert.equal(yourTurn(needs({ turn, ended: { t: 2500, reason: 'exit' } }), 3000), false);
});

test('DA-3: a server started in the turn holds `›` off until 10 min after its start, then shows with no new line', () => {
  // Control (mutant "the task's age is taken at the turn-end line"): 1 s old at the line, it never shows.
  const turn = { ...NO_TURN, endedAt: 2000, tasks: new Map([['bg1', 1000]]) };
  const n = needs({ turn, mainActiveAt: 1500 });
  assert.equal(yourTurn(n, 1000 + BG_TASK_HOLD_MS - 1), false);
  assert.equal(yourTurn(n, 1000 + BG_TASK_HOLD_MS), true);
  assert.equal(BG_TASK_HOLD_MS, 10 * MIN);
});

test('DA-3: the newest standing prompt is over main and agent prompts, not mainBlock’s oldest', () => {
  // Control (mutant "the main thread's prompts are mainBlock's oldest alone"): the header age reads 1000.
  const facts = factsOf(spawn('a', 100), call('a', 150), block('a', 2000));
  const n = needsOf(facts, { ...QUIET, blocks: [1000, 3000] }, NO_TURN, 4000);
  assert.deepEqual(n.mainPrompts, [1000, 3000]);
  assert.equal(newestPrompt(n), 3000);
  assert.equal(newestPrompt(needsOf(facts, { ...QUIET, blocks: [1000] }, NO_TURN, 4000)), 2000);
  assert.equal(newestPrompt(needs({})), null);
});

// --- your turn from the transcript ----------------------------------------------------------------

const SID = 'aaaaaaaa-0000-4000-8000-000000000003';
const T0 = Date.parse('2026-12-07T00:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const reply = (ms: number, id: string, content: object[] = []) => ({ type: 'assistant', uuid: `a-${id}`, timestamp: at(ms), message: { id, usage, content } });
const said = (ms: number, content: unknown) => ({ type: 'user', uuid: `u-${ms}`, timestamp: at(ms), message: { content } });
const turnEnd = (ms: number) => ({ type: 'system', subtype: 'turn_duration', durationMs: 10, timestamp: at(ms) });
const bash = (ms: number, id: string) => reply(ms, `m-${id}`, [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm run dev', run_in_background: true } }]);
const started = (ms: number, id: string, task: string) => ({
  type: 'user',
  uuid: `r-${id}`,
  timestamp: at(ms),
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'started' }] },
  toolUseResult: { backgroundTaskId: task },
});
const notification = (task: string) => `<task-notification><task-id>${task}</task-id><status>completed</status></task-notification>`;
const queued = (ms: number, task: string) => ({ type: 'queue-operation', operation: 'enqueue', timestamp: at(ms), content: notification(task) });

function transcript() {
  const dir = realpathSync(tempDir('agent-pane-rows-'));
  const path = join(dir, `${SID}.jsonl`);
  mkdirSync(join(dir, SID, 'subagents'), { recursive: true });
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript: path, present: true };
  const pipeline = new Pipeline(binding);
  const read = () => {
    for (let k = 0; k < 64 && pipeline.step().more; k += 1);
    return needsOf(pipeline.facts, pipeline.mainThread, pipeline.turn, T0 + 3_600_000);
  };
  return { write: (...lines: object[]) => appendFileSync(path, lines.map((l) => `${JSON.stringify(l)}\n`).join('')), read, pipeline };
}

test('DA-3: a <task-notification> user line after the turn-end line leaves it your turn', () => {
  // Control (0.1.10's rule, in the test): a newest-`user`-line clause would clear it; no main tick or call follows.
  const s = transcript();
  s.write(said(0, 'go'), reply(1000, 'm1'), turnEnd(2000), said(3000, notification('bg9')));
  assert.equal(yourTurn(s.read(), T0 + 3_600_000), true);
});

test('DA-3: a typed prompt after the turn-end line leaves `›` until the reply’s first line', () => {
  const s = transcript();
  s.write(said(0, 'go'), reply(1000, 'm1'), turnEnd(2000), said(3000, 'and now the README'));
  assert.equal(yourTurn(s.read(), T0 + 3_600_000), true, 'a typed prompt is neither tick nor call');
  s.write(reply(4000, 'm2'));
  assert.equal(yourTurn(s.read(), T0 + 3_600_000), false);
});

test('DA-3: a task reported before the cap releases `›` at its report', () => {
  // Control (mutant "a report on any line type closes a task", DA-2, keeps it open on the wrong line): here, held until the report.
  const s = transcript();
  s.write(said(0, 'go'), bash(1000, 'b1'), started(1500, 'b1', 'bg1'), reply(1600, 'm2'), turnEnd(2000));
  const held = s.read();
  assert.equal(yourTurn(held, T0 + 3000), false, 'held while the task is young');
  s.write(queued(3000, 'bg1'));
  assert.equal(yourTurn(s.read(), T0 + 3001), true, 'released at the report, 3 s in');
});

// --- the door facts -------------------------------------------------------------------------------

test('DA-3: this turn counts the agents back since your last typed prompt, not since the last clean turn end', () => {
  // Controls (mutants "the turn's span is dropped", "the span starts at the last turn end", DB-102).
  const facts = factsOf(spawn('early', 100), stop('early', 2000), spawn('late', 2500), stop('late', 5000));
  const s = settle(row(facts, { main: { ticks: [500] }, turn: { endedAt: 1000, promptAt: 3000 } }), HEALTHY, TITLES, 6000, 0);
  assert.equal(s.door.back?.count, 1);
  assert.equal(s.door.last?.title, 'late');
  const none = settle(row(facts, { main: { ticks: [500] } }), HEALTHY, TITLES, 6000, 0);
  assert.equal(none.door.back?.count, 2, 'with no typed prompt, from the first-line time');
  assert.equal(none.door.last?.title, 'late', 'the last back is the latest stop');
  // Control (mutant "an agent back after now counts this turn"): the span is closed at now, so a stop the clock
  // has not reached (a skewed or rewritten time) is not back yet.
  const ahead = settle(row(facts, { main: { ticks: [500] }, turn: { promptAt: 3000 } }), HEALTHY, TITLES, 4000, 0);
  assert.equal(ahead.door.back?.count, 0);
  assert.equal(ahead.door.last, null);
});

test('DA-3: pending and unavailable agents are uncounted, and a cut count makes the sum a floor', () => {
  // Control (mutant "a pending agent is summed as known"): the floor's uncounted vanish.
  const facts = factsOf(
    spawn('known', 100), stop('known', 1000), report('known', 1001, 'known', 13, true),
    spawn('wait', 100), stop('wait', 1100),
    spawn('lost', 100), stop('lost', 1200), report('lost', 1201, 'unavailable'),
  );
  const { back, last } = settle(row(facts), HEALTHY, TITLES, 2000, 0).door;
  assert.deepEqual(back, { count: 3, known: 1, reported: 13, pending: 1, unavailable: 1, cut: true });
  assert.deepEqual(last, { title: 'lost', findings: { state: 'unavailable', count: 0, cut: false } });
  const pendingOnly = settle(row(factsOf(spawn('wait', 100), stop('wait', 1100))), HEALTHY, TITLES, 2000, 0).door;
  assert.deepEqual(pendingOnly.back, { count: 1, known: 0, reported: 0, pending: 1, unavailable: 0, cut: false });
  assert.equal(pendingOnly.last?.findings.state, 'pending');
});

test('DA-3: an asking row’s door facts hold no totals; who asks names the main thread and the one agent', () => {
  // Control (mutant "an asking row keeps its totals", DB-101).
  const facts = factsOf(spawn('docs-validator', 100), call('docs-validator', 150), block('docs-validator', 2000), spawn('done', 100), stop('done', 1500));
  const door = settle(row(facts, { main: { blocks: [1800] } }), HEALTHY, TITLES, 3000, 0).door;
  assert.deepEqual(door.asks, { main: true, agents: 1, agent: 'docs-validator' });
  assert.equal(door.back, null);
  assert.equal(door.last, null);
});

test('DA-3: the at-work cell names the newest spawn; the working list leaves askers and stalled agents out, running keeps them', () => {
  // Controls (mutants "the working list is oldest first", "the working set is every agent not finished", DB-105).
  const now = 20 * MIN;
  const facts = factsOf(
    spawn('older', 1000), call('older', now - 1000),
    spawn('newer', 2000), call('newer', now - 1000),
    spawn('asker', 3000), call('asker', 3100), block('asker', now - 1000),
    spawn('quiet', 4000), call('quiet', 4100),
    spawn('?', 5000), call('?', now - 500),
  );
  const s = settle(row(facts), HEALTHY, TITLES, now, 0);
  assert.equal(s.running, 5);
  assert.deepEqual(s.door.working, { titles: ['newer', 'older'], count: 3 });
  assert.equal(s.door.newest, null, 'the newest spawn is nameless: `n working`');
  const named = settle(row(factsOf(spawn('older', 1000), call('older', now - 1000), spawn('newer', 2000), call('newer', now - 1000))), HEALTHY, TITLES, now, 0);
  assert.equal(named.door.newest, 'newer');
});

test('DA-3: spend sums the agents’ effective tokens, estimated when any meter is, unavailable when none is', () => {
  const facts = factsOf(spawn('a', 100), tokens('a', 200), spawn('b', 100), tokens('b', 300, 'estimated'));
  assert.deepEqual(settle(row(facts), HEALTHY, TITLES, 1000, 0).spend, { total: 220, estimated: true, available: true });
  assert.deepEqual(settle(row(facts), { ...HEALTHY, tokens: false }, TITLES, 1000, 0).spend, { total: 0, estimated: false, available: false });
});

test('DA-3: the settled record keeps an agent’s error for the attention cell (DB-119)', () => {
  // Control (mutant "an error is never kept").
  const failing = settle(row(factsOf(spawn('a', 1000), call('a', 1100), fail('a', 1150))), HEALTHY, TITLES, 2000, 0);
  assert.equal(failing.error, true);
  assert.equal(settle(row(factsOf(spawn('a', 1000), call('a', 1100))), HEALTHY, TITLES, 2000, 0).error, false);
});
