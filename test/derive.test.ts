import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atEnd, blockSpans, blockState, derive, endOf, failing, finished, mainActiveAt, mainBlock, PAIRING_SLACK_MS, standingEnd, stopCause, stoppedAt, unrecordedAnswers, type MainFacts, type Signal } from '../src/derive.js';
import { foldAll, NO_FACTS, wakeOf, type AgentFacts, type Facts } from '../src/fold.js';
import { shuffled } from './shuffled.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from '../src/normalize.js';

let serial = 0;
const event = (type: string, t: number, data: object = {}, more: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3',
  event_id: `e${(serial += 1)}`,
  t_ms: t,
  session_id: 's',
  agent_instance_id: 'a',
  type,
  data: data as PaneEvent['data'],
  ...more,
});
const start = (t: number) => event('agent_spawned', t, { agent: { name: 'scout' } });
const call = (t: number, id = 'c', tool = 'Bash') => event('tool_call', t, { call_id: id, tool, phase: 'start' });
const result = (t: number, id = 'c', more: object = {}) => event('tool_call', t, { call_id: id, phase: 'end', ...more });
const answer = (t: number, id = 'c') => result(t, id, { answered: true });
const tokens = (t: number) =>
  event('token_delta', t, { input: 1, cache_creation: 0, cache_read: 0, output: 1, accuracy: 'exact' });
const stop = (t: number) => event('agent_done', t);
const flag = (t: number) => event('agent_done', t, {}, { source: { inferred: true } });
const error = (t: number) => event('agent_error', t, { kind: 'server_error' });
const block = (t: number, id = `b${t}`) => event('blocked', t, { block_id: id, subject: 'Bash' });
const ended = (t: number) => event('session_ended', t, { reason: 'exit' }, { agent_instance_id: 'session' });

const agentOf = (events: PaneEvent[]): AgentFacts => {
  const agent = foldAll(NO_FACTS, events).instances.get('a');
  assert.ok(agent !== undefined);
  return agent;
};
const signalAt = (events: PaneEvent[], now: number): Signal => derive(agentOf(events), now).signal;
const lifeOf = (events: PaneEvent[]) => agentOf(events).life;

function orders<T>(items: readonly T[]): T[][] {
  if (items.length < 2) return [[...items]];
  return items.flatMap((item, at) => orders(items.filter((_, n) => n !== at)).map((rest) => [item, ...rest]));
}

test('silence alone never reads as trouble until ten minutes', () => {
  const live = [start(1000)];
  const ladder = [0, 6000, 31000, 153000, 599999, 600000].map((q) => signalAt(live, 1000 + q));
  assert.deepEqual(ladder, ['working', 'working', 'working', 'working', 'working', 'stalled']);
});

test('age shows from ten seconds on an agent still running, and never on a stopped one', () => {
  const live = [start(1000)];
  assert.equal(derive(agentOf(live), 10_999).age_s, null);
  assert.equal(derive(agentOf(live), 11_000).age_s, 10);
  assert.equal(derive(agentOf(live), 43_500).age_s, 42);
  assert.equal(derive(agentOf([...live, stop(2000)]), 90_000).age_s, null);
});

test('an open tool goes long at twenty seconds and can\'t hold off stalled', () => {
  const open = [start(1000), call(1000)];
  const ladder = [6000, 19_999, 20_000, 599_999, 900_000].map((q) => signalAt(open, 1000 + q));
  assert.deepEqual(ladder, ['working', 'working', 'long_tool', 'long_tool', 'stalled']);
  assert.equal(derive(agentOf(open), 43_000).age_s, 42);
  assert.deepEqual(derive(agentOf(open), 25_000).active, ['long_tool', 'working']);
});

test('the in-tool age is the oldest open call\'s, not the quiet time (e564b54c, D136)', () => {
  // Two parallel calls: the oldest opened 90 s before the last event, and now is 30 s after it.
  const open = [start(0), call(1000, 'old'), call(91_000, 'new')];
  const signals = derive(agentOf(open), 121_000);
  assert.deepEqual([signals.signal, signals.tool_s, signals.age_s], ['long_tool', 120, 30]);
  assert.equal(derive(agentOf([start(0), call(1000), stop(2000)]), 121_000).tool_s, null, 'a stopped agent has none');
  assert.equal(derive(agentOf([start(0)]), 121_000).tool_s, null);
});

test('the oldest open tool decides long_tool', () => {
  const two = [start(0), call(1000, 'old'), call(15_000, 'new')];
  assert.equal(signalAt(two, 21_000), 'long_tool');
});

test('a block never times out, and says how long its oldest has waited', () => {
  const held = [start(1000), call(1000), block(1000)];
  const day = derive(agentOf(held), 1000 + 86_400_000);
  assert.deepEqual([day.signal, day.block_s], ['blocked', 86_400]);
  assert.equal(derive(agentOf([...held, block(5000)]), 11_000).block_s, 10);
  assert.equal(derive(agentOf([start(1)]), 5).block_s, null);
  assert.deepEqual(derive(agentOf(held), 1000 + 86_400_000).active, ['blocked', 'long_tool']);
});

test('done shows at once, and a line flushed after the stop can\'t reopen it', () => {
  assert.equal(signalAt([start(1), stop(1000)], 1000), 'done');
  const flushed = [start(1), stop(1000), tokens(1500), call(900), event('report_ready', 2000, {}), result(1800)];
  assert.equal(finished(lifeOf(flushed)), true);
  assert.equal(signalAt(flushed, 3_600_000), 'done', 'a stopped agent never drifts off done');
});

test('a handback never reopens, and activity timed after the stop does', () => {
  assert.equal(finished(lifeOf([start(1), stop(10), call(20, 'h', 'SubagentHandback')])), true);
  assert.equal(finished(lifeOf([start(1), stop(10), call(20, 'w', 'Read')])), false);
  assert.equal(finished(lifeOf([start(1), stop(10), start(20)])), false);
  assert.equal(finished(lifeOf([start(10), stop(10)])), true, 'a stop at the same time as the start stands');
});

test('a flag finishes only while no direct stop stands at or after the last start', () => {
  assert.equal(finished(lifeOf([start(0), flag(5)])), true);
  assert.equal(finished(lifeOf([flag(5)])), true);
  assert.equal(finished(lifeOf([start(0), flag(5), start(6)])), false);
  assert.equal(finished(lifeOf([start(0), flag(5), start(6), flag(8)])), true);
  assert.equal(finished(lifeOf([start(0), stop(5), start(6), flag(8)])), true, 'a run with no direct stop of its own');
  assert.equal(finished(lifeOf([start(0), stop(5), call(6, 'x', 'Read'), flag(7)])), false, 'a leftover flag can\'t outrank activity');
  assert.equal(finished(lifeOf([start(0), call(9, 'x', 'Read'), flag(7)])), false);
  assert.equal(finished(lifeOf([start(5), stop(5), call(6, 'x', 'Read'), flag(7)])), false, 'a stop at the start still covers it');
  assert.equal(finished(lifeOf([start(5), flag(5)])), true, 'a flag at the same time as the last activity stands');
});

test('whether a flag finishes an agent doesn\'t depend on arrival order', () => {
  const run = [start(0), stop(5), start(6), flag(8)];
  assert.deepEqual([...new Set(orders(run).map((events) => finished(lifeOf(events))))], [true]);
});

test('stoppedAt is the stronger stop, or nothing, and a flag\'s mtime never sets it (a42ff9a7)', () => {
  assert.equal(stoppedAt(lifeOf([stop(1000), flag(9000)])), 1000, 'the direct stop, not the flag written after it');
  assert.equal(stoppedAt(lifeOf([start(1), stop(5000), flag(8000)])), 5000, 'done at T, flag mtime at T + 3 s');
  assert.equal(stoppedAt(lifeOf([start(1), call(2), flag(8000)])), 8000, 'a flag that stands alone is the stop');
  assert.equal(stoppedAt(lifeOf([stop(9000), flag(1000)])), 9000);
  assert.equal(stoppedAt(lifeOf([flag(1000)])), 1000);
  assert.equal(stoppedAt(lifeOf([start(1)])), null);
});

test('stoppedAt: a stop at the very time of the last activity stands, whatever flag follows it', () => {
  assert.equal(stoppedAt(lifeOf([start(1), call(5000), stop(5000), flag(8000)])), 5000, 'done === act_t: >=, not >');
});

test('stoppedAt: a resumed agent reports its old stop, or an old flag, rather than nothing', () => {
  assert.equal(stoppedAt(lifeOf([start(1), stop(2000), call(3000), flag(9000)])), 2000, 'done before act, flag later: done wins `done ?? flag`');
  assert.equal(stoppedAt(lifeOf([start(5000), call(6000), flag(1000)])), 1000, 'no stop at all and a flag that does not count: the flag');
});

test('a finished agent says what ended it, and a running one says nothing (D127)', () => {
  const interrupt = (t: number) => event('agent_done', t, { interrupted: true });
  assert.equal(stopCause(lifeOf([start(1)])), null);
  assert.equal(stopCause(lifeOf([start(1), interrupt(5)])), 'interrupt');
  assert.equal(stopCause(lifeOf([start(1), stop(5)])), 'handback');
  assert.equal(stopCause(lifeOf([start(1), flag(5)])), 'flag');
  assert.equal(stopCause(lifeOf([start(1), call(5, 'x', 'Read'), stop(5), flag(6)])), 'handback', 'a stop at the very time of the last act is direct');
  assert.equal(stopCause(lifeOf([start(1), interrupt(5), flag(6)])), 'interrupt', 'a flag lands after any stop');
  assert.equal(stopCause(lifeOf([start(1), interrupt(5), call(6, 'x', 'Read')])), null, 'activity after it: running again');
  assert.equal(stopCause(lifeOf([start(1), interrupt(5), start(6), stop(7)])), 'handback', 'an old interrupt outlives no wake');
  assert.equal(stopCause(lifeOf([start(1), stop(5), start(6), interrupt(7)])), 'interrupt');
  assert.equal(stopCause(lifeOf([start(1), stop(5), start(6), flag(7)])), 'flag', 'a direct stop before the wake is not this stop');
  assert.equal(stopCause(lifeOf([start(1), interrupt(5), start(6), flag(7)])), 'flag', 'nor is an interrupt before the wake');
  assert.equal(stopCause(lifeOf([stop(5), event('agent_done', 3, { interrupted: true })])), 'handback', 'the later stop stands');
  assert.equal(stopCause(lifeOf([event('agent_done', 3, { interrupted: 'yes' })])), 'handback', 'the mark is exactly true');
});

test('the cause doesn\'t depend on arrival order', () => {
  const run = [start(1), event('agent_done', 5, { interrupted: true }), flag(6), tokens(3)];
  assert.deepEqual([...new Set(orders(run).map((events) => stopCause(lifeOf(events))))], ['interrupt']);
  const twice = [event('agent_done', 5, { interrupted: true }), event('agent_done', 3, { interrupted: true })];
  assert.deepEqual([...new Set(orders(twice).map((events) => stopCause(lifeOf(events))))], ['interrupt']);
});

test('a session\'s end is the cause only where it did the stopping', () => {
  const facts = foldAll(NO_FACTS, [start(1), call(2), ended(9)]);
  const agent = facts.instances.get('a') as AgentFacts;
  assert.equal(stopCause(agent.life), null, 'until atEnd has run');
  assert.equal(stopCause(atEnd(agent, facts.ends).life), 'session');
  const before = foldAll(NO_FACTS, [start(1), stop(3), ended(9)]);
  assert.equal(stopCause(atEnd(before.instances.get('a') as AgentFacts, before.ends).life), 'handback');
});

test('an error holds until the agent does something later, and outranks every state', () => {
  assert.equal(failing(lifeOf([start(1), error(5)])), true);
  assert.equal(failing(lifeOf([error(5)])), true);
  assert.equal(failing(lifeOf([start(1), error(5), call(6)])), false);
  assert.equal(failing(lifeOf([start(5), error(5)])), true, 'at the same time it still stands');
  assert.equal(failing(lifeOf([start(1)])), false);
  assert.equal(failing(lifeOf([start(1), error(5), tokens(6)])), false, 'a retry that answers in text clears it');
  assert.equal(signalAt([start(1), error(5), tokens(6), stop(7)], 8), 'done');
  assert.equal(failing(lifeOf([start(1), tokens(5), error(5)])), true, 'the failed request\'s own moment does not');
  assert.equal(failing(lifeOf([start(1), tokens(4), error(5)])), true);
  assert.equal(signalAt([start(1), error(5), call(6, 'c', 'Read')], 7), 'working');
  assert.equal(signalAt([start(1), call(2), block(3), error(5), stop(6), flag(7)], 8), 'error');
  const both = derive(agentOf([start(1), call(1), error(2), block(3)]), 4);
  assert.deepEqual([both.signal, both.active], ['error', ['error', 'blocked']]);
});

test('each state claims only what holds: a stopped agent is not stalled or long, and a stalled one not working', () => {
  assert.deepEqual(derive(agentOf([start(1), stop(5), call(4)]), 3_600_000).active, ['done']);
  assert.deepEqual(derive(agentOf([start(1)]), 3_600_000).active, ['stalled']);
  assert.deepEqual(derive(agentOf([start(1)]), 5).active, ['working']);
});

test('the precedence holds: blocked over done, done over stalled', () => {
  const stoppedWithCall = [start(1), stop(5), call(4), block(6)];
  assert.equal(signalAt(stoppedWithCall, 7), 'blocked', 'an open call makes it a real prompt');
  assert.deepEqual(derive(agentOf(stoppedWithCall), 7).active, ['blocked', 'done']);
  assert.equal(signalAt([start(1), stop(5)], 3_600_000), 'done');
});

test('blockSpans pairs each block with its end, oldest first: answered, next, over or open (recorder §3.4)', () => {
  const running = blockSpans(agentOf([block(40, 'd'), block(10, 'a'), answer(15, 'x'), block(20, 'b'), tokens(25), block(30, 'c')]));
  assert.deepEqual(running, [
    { id: 'a', subject: 'Bash', from: 10, to: 15, end: 'answered' },
    { id: 'b', subject: 'Bash', from: 20, to: 25, end: 'next' },
    { id: 'c', subject: 'Bash', from: 30, to: null, end: 'open' },
    { id: 'd', subject: 'Bash', from: 40, to: null, end: 'open' },
  ]);
  const stopped = blockSpans(agentOf([start(1), stop(5), block(6, 'late')]));
  assert.deepEqual(stopped, [{ id: 'late', subject: 'Bash', from: 6, to: null, end: 'over' }]);
});

test('blockState sums only answered and next spans; an over or open span adds no wait, and only an ended one is inferred', () => {
  const mixed = agentOf([block(10, 'a'), answer(15, 'x'), block(20, 'b'), tokens(26), block(30, 'c')]);
  assert.deepEqual(blockState(mixed), { open: [{ subject: 'Bash', t: 30 }], waited_ms: 5 + 6, inferred: true });
  const over = agentOf([start(1), block(2, 'a'), answer(4, 'x'), stop(9), block(12, 'late')]);
  assert.deepEqual([blockState(over).waited_ms, blockState(over).inferred], [2, true]);
  const open = agentOf([start(1), block(2, 'a'), block(3, 'b')]);
  assert.deepEqual(blockState(open), { open: [{ subject: 'Bash', t: 2 }, { subject: 'Bash', t: 3 }], waited_ms: 0, inferred: false });
});

test('a block ends at its first later sign of life, and an earlier one can\'t end it', () => {
  const before = [tokens(1000), tokens(4000), block(5000)];
  assert.equal(blockState(agentOf(before)).open.length, 1);
  const later = blockState(agentOf([...before, tokens(9000), tokens(7000)]));
  assert.deepEqual([later.open, later.waited_ms, later.inferred], [[], 2000, true]);
});

test('no block, no wait: nothing is inferred', () => {
  assert.deepEqual(blockState(agentOf([start(1)])), { open: [], waited_ms: 0, inferred: false });
  assert.deepEqual(blockState(agentOf([block(5)])).inferred, false, 'an open block ended nothing');
});

test('a stop, an error and an answer each end a block, and a tool call does not', () => {
  const held = [call(1), block(5)];
  assert.equal(blockState(agentOf([...held, stop(9)])).waited_ms, 4);
  assert.equal(blockState(agentOf([...held, stop(9)])).open.length, 0, 'with a call open, only the stop ended it');
  assert.equal(blockState(agentOf([...held, error(8)])).waited_ms, 3);
  assert.equal(blockState(agentOf([...held, answer(7)])).waited_ms, 2);
  assert.equal(blockState(agentOf([...held, call(6, 'other'), result(7, 'other')])).open.length, 1);
});

test('a recorded answer outranks an earlier tick, and its wait is still inferred (D69)', () => {
  const state = blockState(agentOf([block(10), tokens(15), answer(30)]));
  assert.deepEqual([state.open.length, state.waited_ms, state.inferred], [0, 20, true]);
  assert.equal(blockState(agentOf([block(10), answer(30)])).inferred, true, 'an answer is the answer plus the tool\'s run');
});

test('each answer closes one block, oldest first, however they arrive', () => {
  const run = [block(10), block(20), answer(30, 'x'), answer(50, 'y')];
  for (const events of orders(run)) {
    const state = blockState(agentOf(events));
    assert.deepEqual([state.open.length, state.waited_ms], [0, 20 + 30]);
  }
  const one = blockState(agentOf([block(10), block(20), answer(30, 'x')]));
  assert.deepEqual(one.open, [{ subject: 'Bash', t: 20 }]);
  assert.equal(one.waited_ms, 20);
});

test('an older answer or tick can\'t close a newer block, and nor can one at the same moment', () => {
  assert.equal(blockState(agentOf([answer(5, 'x'), block(10)])).open.length, 1);
  assert.equal(blockState(agentOf([answer(10, 'x'), block(10)])).open.length, 1);
  assert.equal(blockState(agentOf([tokens(10), block(10)])).open.length, 1);
});

test('open blocks come back oldest first, whichever was folded first', () => {
  const open = blockState(agentOf([block(20), block(10)])).open;
  assert.deepEqual(open.map((b) => b.t), [10, 20]);
});

test('a block stamped after the stop, with no call open, is a late hook, not a prompt (D123)', () => {
  const late = [start(1), call(2), result(3), tokens(4), stop(5), block(6)];
  assert.equal(signalAt(late, 3_600_000), 'done');
  const state = blockState(agentOf(late));
  assert.deepEqual([state.open, state.waited_ms, state.inferred], [[], 0, true]);
  assert.equal(finished(lifeOf(late)), true, 'the stamp reopens nothing');
});

test('a flag counts as stopped for that rule too (D123)', () => {
  assert.equal(signalAt([start(1), flag(5), block(6)], 7), 'done');
});

test('a running agent\'s block stands with no call open, so a hook landing first shows at once (D123)', () => {
  assert.equal(signalAt([start(1), block(6)], 7), 'blocked');
  assert.equal(signalAt([block(6)], 7), 'blocked');
});

test('a prompt on a woken agent shows whichever record lands first (D123)', () => {
  const stopped = [start(1), stop(5)];
  const wake = [call(7), block(8)];
  for (const events of orders(wake)) assert.equal(signalAt([...stopped, ...events], 9), 'blocked');
  assert.equal(signalAt([...stopped, block(8)], 9), 'done', 'until the call\'s own line is read');
});

test('a session\'s end stops what it left open and ends its blocks, in any arrival order', () => {
  const held = [start(1), call(2), block(3), tokens(2)];
  for (const events of orders([...held, ended(9)])) {
    const facts = foldAll(NO_FACTS, events);
    const agent = atEnd(facts.instances.get('a') as AgentFacts, facts.ends);
    assert.equal(finished(agent.life), true);
    assert.deepEqual([blockState(agent).open.length, blockState(agent).waited_ms], [0, 6]);
    assert.deepEqual(agent.life.ticks, [2, 9]);
  }
});

test('a session\'s end leaves a resumed agent running, and an earlier stop or flag where it is', () => {
  const resumed = foldAll(NO_FACTS, [start(1), ended(5), call(9, 'z', 'Read')]);
  assert.equal(finished(atEnd(resumed.instances.get('a') as AgentFacts, resumed.ends).life), false);
  for (const events of [[start(1), stop(3), ended(5)], [start(1), flag(3), ended(5)]]) {
    const facts = foldAll(NO_FACTS, events);
    const agent = facts.instances.get('a') as AgentFacts;
    assert.equal(atEnd(agent, facts.ends), agent);
  }
  const none = agentOf([start(1)]);
  assert.equal(atEnd(none, []), none);
});

test('the end stands exactly while nothing is timed after it', () => {
  const stood: Facts = foldAll(NO_FACTS, [start(1), ended(5)]);
  assert.deepEqual(standingEnd(stood), { t: 5, reason: 'exit' });
  assert.equal(standingEnd(foldAll(stood, [call(9, 'z', 'Read')])), null);
  assert.deepEqual(standingEnd(foldAll(stood, [flag(9)])), { t: 5, reason: 'exit' }, 'a late stop is not a resume');
  assert.deepEqual(standingEnd(foldAll(stood, [call(5, 'z', 'Read')])), { t: 5, reason: 'exit' }, 'at the end is not after it');
  assert.equal(standingEnd(NO_FACTS), null);
});

test('an agent cut at the first end, woken, cut at the second and woken again: the wave starts at the last wake', () => {
  const MIN = 60_000;
  const events = [as('a', start(0)), as('a', tokens(1)), as('a', call(2)), as('a', tokens(45 * MIN)), as('a', call(45 * MIN + 1, 'w1')), as('a', tokens(95 * MIN)), as('a', call(95 * MIN + 1, 'w2'))];
  const life = foldAll(NO_FACTS, events).instances.get('a')!.life;
  assert.equal(wakeOf(life, [30 * MIN, 80 * MIN]), 95 * MIN, 'the last wake, after the second end');
  assert.equal(wakeOf(life, [30 * MIN]), 45 * MIN, 'with the first end alone the earlier wake is the last');
  assert.equal(wakeOf(life, [80 * MIN]), 95 * MIN);
  // The second end followed only by a quick reply: the earlier wake stands, which the last end alone would lose.
  const quick = foldAll(NO_FACTS, [as('a', start(0)), as('a', tokens(1)), as('a', call(2)), as('a', tokens(45 * MIN)), as('a', call(45 * MIN + 1, 'w1')), as('a', tokens(82 * MIN)), as('a', call(82 * MIN + 1, 'w2'))]).instances.get('a')!.life;
  assert.equal(wakeOf(quick, [30 * MIN, 80 * MIN]), 45 * MIN, 'a two-minute reply is no wake: the first wake stands');
  assert.equal(wakeOf(quick, [80 * MIN]), null, 'the second end alone has no wake after it');
});

test('the end stands only while neither a subagent nor the main thread acts after it (spec 6.2)', () => {
  const stood: Facts = foldAll(NO_FACTS, [start(1), ended(5)]);
  const main = (t: number): MainFacts => ({ blocks: [], tools: new Map(), starts: [], calls: [], results: [], interrupts: [], ticks: [t], ended: null });
  assert.equal(mainActiveAt(main(65)), 65);
  assert.equal(mainActiveAt({ ...main(1), ticks: [3, 9], calls: [{ id: 'c', t: 12 }] }), 12, 'the latest of requests and calls');
  assert.equal(mainActiveAt({ ...main(1), ticks: [] }), null);
  assert.deepEqual(standingEnd(stood, null), { t: 5, reason: 'exit' }, 'no main activity: it stands');
  assert.deepEqual(standingEnd(stood, 5), { t: 5, reason: 'exit' }, 'at the end is not after it');
  assert.equal(standingEnd(stood, 65), null, 'the main thread worked after it');
  assert.equal(standingEnd(foldAll(stood, [call(9, 'z', 'Read')]), 3), null, 'a subagent resume still clears it');
});

const endedAs = (t: number, reason: string) => event('session_ended', t, { reason }, { agent_instance_id: 'session' });
const as = (id: string, e: PaneEvent): PaneEvent => ({ ...e, agent_instance_id: id });

test('an agent stops at the first end after its last activity, whatever the arrival order (D287)', () => {
  // a is cut at 5 and never acts again; b acts after 5 and is cut at 10. One session, resumed under its own id.
  const run = [as('a', start(1)), as('a', call(2)), as('b', start(1)), as('b', call(8, 'z', 'Read')), endedAs(5, 'first'), endedAs(10, 'second')];
  for (let seed = 1; seed <= 25; seed += 1) {
    const facts = foldAll(NO_FACTS, shuffled(run, seed));
    const stopAt = (id: string) => stoppedAt(atEnd(facts.instances.get(id) as AgentFacts, facts.ends).life);
    assert.deepEqual([stopAt('a'), stopAt('b')], [5, 10], `seed ${seed}`);
    assert.deepEqual(standingEnd(facts), { t: 10, reason: 'second' }, 'the view line names the latest end');
  }
});

test('an agent with no end after its last activity is untouched, and one with no activity takes the first end', () => {
  const facts = foldAll(NO_FACTS, [as('a', start(1)), as('a', call(20)), endedAs(5, 'x'), endedAs(10, 'y')]);
  const a = facts.instances.get('a') as AgentFacts;
  assert.equal(atEnd(a, facts.ends), a);
  assert.equal(endOf(lifeOf([tokens(3)]), facts.ends)?.t, 5);
  assert.equal(endOf(lifeOf([start(5)]), facts.ends)?.t, 5, 'an end at the last activity stops it');
});

test('an agent born after an end is not stopped by it: a block seen first at 5000 outlives an end at 1000 (D287)', () => {
  const facts = foldAll(NO_FACTS, [as('a', block(5000)), endedAs(1000, 'early'), endedAs(9000, 'late')]);
  const a = facts.instances.get('a') as AgentFacts;
  assert.deepEqual([a.life.act_t, a.life.born_t], [null, 5000], 'seen first by its prompt: no activity, born at the prompt');
  assert.equal(endOf(a.life, facts.ends)?.t, 9000, 'the end before its birth is not its end');
  const read = atEnd(a, facts.ends);
  assert.equal(read.life.done_t, 9000);
  assert.equal(derive(atEnd(a, [{ t: 1000, reason: 'early' }]), 6000).signal, 'blocked', 'only the earlier end: still blocked');
  assert.equal(blockState(atEnd(a, [{ t: 1000, reason: 'early' }])).open.length, 1, 'its open prompt is not hidden as done');
  assert.equal(endOf({ ...lifeOf([start(1)]), act_t: null, born_t: null }, [{ t: 1, reason: 'x' }, { t: 5, reason: 'y' }])?.t, 1, 'no anchor at all: the first end');
});

test('past the cap an agent cut at a dropped end stops at the earliest end kept (D287 limit)', () => {
  const ends = Array.from({ length: 100 }, (_, k) => endedAs(k + 1, `r${k + 1}`));
  const facts = foldAll(NO_FACTS, [as('a', start(1)), as('a', call(2)), ...ends]);
  const a = facts.instances.get('a') as AgentFacts;
  assert.equal(facts.ends.length, 64);
  assert.equal(endOf(a.life, facts.ends)?.t, 37, 'its own end, 2, is gone: the earliest kept one stops it');
  assert.equal(stoppedAt(atEnd(a, facts.ends).life), 37);
});

test('derive gives the same answer for the same facts and now, and leaves them unchanged', () => {
  const agent = agentOf([start(1), call(2), block(3), answer(4)]);
  const before = structuredClone(agent);
  assert.deepEqual(derive(agent, 100), derive(agent, 100));
  blockState(agent);
  atEnd(agent, [{ t: 50, reason: 'exit' }]);
  assert.deepEqual(agent, before);
});

// The exits, from transcript-shaped lines on.
const AT = (second: number) => new Date(Date.UTC(2026, 10, 7, 0, 0, second)).toISOString();
const line = (type: string, uuid: string, second: number, message: object) => ({
  event: 'line' as const,
  session_id: 'aaaaaaaa-0000-4000-8000-000000000001',
  agent: 'a',
  line: { type, uuid, timestamp: AT(second), message },
});
const usage = (output: number) => ({ input_tokens: 1, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
function factsFrom(records: ReturnType<typeof line>[]): AgentFacts {
  let carry: Carry = EMPTY_CARRY;
  const events = records.flatMap((record) => {
    const next = normalize(record, carry);
    carry = next.carry;
    return next.events;
  });
  return foldAll(NO_FACTS, events).instances.get('a') as AgentFacts;
}

test('a cumulative run turns `estimated`, and a run that falls clears it', () => {
  const run = (outputs: number[]) =>
    outputs.map((output, n) => line('assistant', `u${n}`, n, { id: `m${n}`, usage: usage(output), content: [] }));
  assert.equal(factsFrom(run([1, 2, 3, 4])).tokens.accuracy, 'exact');
  assert.equal(factsFrom(run([1, 2, 3, 4, 5])).tokens.accuracy, 'estimated');
  assert.equal(factsFrom(run([1, 2, 3, 4, 5, 2])).tokens.accuracy, 'exact');
});

test('a killed session\'s sub-agent reads done, not stalled (MS-3)', () => {
  const handback = { type: 'tool_use', id: 'h', name: 'SubagentHandback', input: {} };
  const records = [
    line('user', 'u', 0, { content: 'go' }),
    line('assistant', 'a', 1, { id: 'm', usage: usage(1), content: [handback] }),
    line('user', 'r', 2, { content: [{ type: 'tool_result', tool_use_id: 'h' }] }),
  ];
  const agent = factsFrom(records);
  assert.equal(derive(agent, Date.parse(AT(2)) + 3_600_000).signal, 'done');
  // kill -9 writes no stop and fires no SessionEnd: what was mid-turn is the narrow case that does stall.
  const midTurn = factsFrom(records.slice(0, 1));
  assert.equal(derive(midTurn, Date.parse(AT(0)) + 3_600_000).signal, 'stalled');
});

// --- D147, D149: the main thread's prompt, on the view line -----------------------------------

const main = (over: Partial<MainFacts> = {}): MainFacts => ({ blocks: [100], tools: new Map(), starts: [], calls: [], results: [], interrupts: [], ticks: [], ended: null, ...over });
/** A result, naming the call it answers or not; a call, by id. */
const res = (t: number, id: string | null = null) => ({ id, t });
const asked = (t: number, id: string) => ({ id, t });

test('a main-thread prompt stands until a result, an interrupt, a new request or the end (D147, D149)', () => {
  assert.equal(mainBlock(main()), 100);
  assert.equal(mainBlock(main({ results: [res(150)] })), null, 'a result: a Yes, or the is_error result of a No or an Esc');
  assert.equal(mainBlock(main({ results: [res(50)] })), 100, 'a result from before the prompt answers something else');
  assert.equal(mainBlock(main({ results: [res(100)] })), 100, 'nor does one at the same instant');
  assert.equal(mainBlock(main({ interrupts: [150] })), null, 'the marker a No or an Esc leaves');
  assert.equal(mainBlock(main({ interrupts: [50] })), 100, 'an interrupt from before it stopped something else');
  assert.equal(mainBlock(main({ interrupts: [100] })), 100, 'nor does one at the same instant');
  assert.equal(mainBlock(main({ ticks: [150] })), null, 'a new request');
  assert.equal(mainBlock(main({ ticks: [100] })), 100, 'the request that asked is not after it');
  assert.equal(mainBlock(main({ ended: 150 })), null);
  assert.equal(mainBlock(main({ ended: 100 })), null, 'an end at the same instant ends it');
  assert.equal(mainBlock(main({ ended: 50 })), 100, 'an end before it ended something earlier (a resume)');
  assert.equal(mainBlock(main({ blocks: [] })), null);
});

test('a main prompt stands with its own call already on disk before it (DB-74, C-9)', () => {
  // C-9, 2026-12-06: 8 of 8 main prompts had their tool_use on disk 63 to 85 ms before the PermissionRequest
  // while the prompt stood. Under D152's rule each of these read as answered (control: D152 closed them all).
  for (const before of [63, 85, 5_000]) {
    assert.equal(mainBlock(main({ blocks: [10_000], calls: [asked(10_000 - before, 'w')] })), 10_000, `call ${before} ms before`);
  }
  assert.equal(mainBlock(main({ blocks: [10_000], calls: [asked(10_000, 'w')] })), 10_000, 'at the same instant');
  assert.equal(mainBlock(main({ blocks: [1000], ticks: [931] })), 1000, 'the request that made the call is before it');
});

test('after a Yes with no start written (2.1.316), a main prompt stands until its call returns (DB-74, stated limit)', () => {
  // C-9: an approved 20 s command wrote nothing to any file from the prompt to its result.
  const facts = (results: readonly ReturnType<typeof res>[]) => main({ blocks: [10_000], calls: [asked(9_925, 'w')], ticks: [9_000], results });
  assert.equal(mainBlock(facts([])), 10_000, 'running, approved: still BLOCKED');
  assert.equal(mainBlock(facts([res(30_000, 'w')])), null, 'its result closes it');
});

test('a Yes closes a main prompt at its call\'s start, for the tool it asks about (DB-138)', () => {
  const begin = (t: number, id: string, name = 'Bash') => ({ t, id, name });
  const bash = (over: Partial<MainFacts>) => main({ blocks: [100], tools: new Map([[100, 'Bash'], [200, 'Bash'], [300, 'Write']]), ...over });
  assert.equal(mainBlock(bash({ starts: [begin(150, 'w')] })), null, 'approved and running');
  assert.equal(mainBlock(bash({ starts: [begin(50, 'w')] })), 100, 'a call begun before the prompt');
  assert.equal(mainBlock(bash({ starts: [begin(100, 'w')] })), 100, 'nor one at the same instant');
  assert.equal(mainBlock(bash({ starts: [begin(150, 'w', 'Read')] })), 100, 'another tool');
  assert.equal(mainBlock(main({ starts: [begin(150, 'w')] })), 100, 'a prompt whose tool is not known waits for its result');
  assert.equal(mainBlock(bash({ blocks: [100, 200], starts: [begin(150, 'w')], results: [res(250, 'w')] })), 200, 'the approved call\'s result closes no later prompt');
  assert.equal(mainBlock(bash({ blocks: [100, 200], starts: [begin(150, 'w')] })), 200, 'one start, one prompt');
  // A No at 150 leaves a result and no start; the start at 250 answers the second prompt, not the first.
  assert.equal(mainBlock(bash({ blocks: [100, 200], starts: [begin(250, 'v')], results: [res(150, 'w')] })), null, 'whichever came first closes it');
  assert.equal(mainBlock(bash({ blocks: [100, 200], starts: [begin(250, 'v'), begin(150, 'w')] })), null, 'in time order, whatever the arrival order');
});

test('each result closes one main prompt, oldest first; an interrupt closes all before it (D149)', () => {
  assert.equal(mainBlock(main({ blocks: [300, 100], results: [res(150)] })), 300);
  assert.equal(mainBlock(main({ blocks: [100, 200], results: [res(250)] })), 200, 'one result, two prompts: the newer stands');
  assert.equal(mainBlock(main({ blocks: [100, 200], results: [res(250), res(260)] })), null);
  assert.equal(mainBlock(main({ blocks: [100, 200], results: [res(250), res(150)] })), null, 'results in time order, whatever the arrival order');
  assert.equal(mainBlock(main({ blocks: [200, 100] })), 100, 'the oldest, whatever the arrival order');
  assert.equal(mainBlock(main({ blocks: [100, 200], interrupts: [250] })), null, 'an interrupt ends the turn, and every prompt in it');
  assert.equal(mainBlock(main({ blocks: [100, 300], interrupts: [250] })), 300, 'but not a prompt raised after it');
});

test('one id, one prompt: a repeated result id closes only the first (D152, kept by DB-74)', () => {
  assert.equal(mainBlock(main({ blocks: [100, 200], results: [res(250, 'w'), res(300, 'w')] })), 200);
  assert.equal(mainBlock(main({ blocks: [100, 200], results: [res(250, 'w'), res(300, 'v')] })), null, 'two ids, two prompts');
  assert.equal(mainBlock(main({ blocks: [100, 200], results: [res(250, null), res(300, null)] })), null, 'a result naming no id is its own');
});

test('the known limit: a sibling call in the same message clears the prompt when it returns (DB-74)', () => {
  // The PermissionRequest payload carries no tool_use_id, so a sibling's result is taken for the answer.
  // Under D152 the sibling's call alone closed it; now its result does, later. KNOWN-LIMIT: a change that
  // keeps the prompt open here is the limit lifted: flip it to 10_000 and say so in the README.
  const sibling = main({ blocks: [10_000], calls: [asked(9_925, 'w'), asked(9_920, 'sibling')] });
  assert.equal(mainBlock(sibling), 10_000, 'while the sibling runs');
  assert.equal(mainBlock({ ...sibling, results: [res(12_000, 'sibling')] }), null, 'its result clears the prompt early');
});

// --- D151: answers no prompt accounts for ---------------------------------------------------------

test('each prompt accounts for one answer, oldest first, and none recorded long after it (D151, D299)', () => {
  assert.deepEqual(unrecordedAnswers([10], []), [10]);
  assert.deepEqual(unrecordedAnswers([10], [10]), []);
  assert.deepEqual(unrecordedAnswers([10], [10 + 2_700]), [], 'recorded just after its answer: the dialog does not wait for the hook (T-4)');
  assert.deepEqual(unrecordedAnswers([10], [10 + PAIRING_SLACK_MS]), [], 'to the slack');
  assert.deepEqual(unrecordedAnswers([10], [11 + PAIRING_SLACK_MS]), [10], 'a prompt far after the answer is no partner');
  assert.deepEqual(unrecordedAnswers([10, 20], [5]), [20], 'one prompt, one answer');
  assert.deepEqual(unrecordedAnswers([20, 10], [5, 15]), [], 'in any arrival order');
  assert.deepEqual(unrecordedAnswers([10, 20_000], [19_000]), [10], 'the early answer has nothing near it');
  assert.deepEqual(unrecordedAnswers([], [5]), []);
});

test('a time ahead of the clock has waited no time, never less than none', () => {
  const s = derive(agentOf([start(0), call(90_000), block(90_000)]), 1000);
  assert.deepEqual([s.block_s, s.tool_s], [0, 0]);
  const later = derive(agentOf([start(0), call(90_000), block(90_000)]), 95_500);
  assert.deepEqual([later.block_s, later.tool_s], [5, 5], 'control');
});
