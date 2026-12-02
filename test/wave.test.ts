// The wave clock (recorder spec §5.1, checks c1 and c3): a member's start and end, and the waves they
// chain into. Built from events through fold, derive and project, as `frame` builds them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atEnd, derive } from '../src/derive.js';
import { foldAll, NO_FACTS, type Facts } from '../src/fold.js';
import type { PaneEvent } from '../src/normalize.js';
import { project, type ViewHealth } from '../src/project.js';
import { drawnLength } from '../src/recorder.js';
import { LIVE_CAP_MS, member, waveSpans, type Member } from '../src/wave.js';

const MIN = 60_000;
const T0 = 1_794_873_600_000;
const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
let serial = 0;
const ev = (agent: string, type: string, t: number, data: object = {}, more: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3', event_id: `w${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'], ...more,
});
const spawn = (a: string, t: number) => ev(a, 'agent_spawned', t, { agent: { name: `scout-${a}`, agent_type: 'explorer' } });
const call = (a: string, t: number, id = `${a}${t}`) => ev(a, 'tool_call', t, { call_id: id, tool: 'Read', phase: 'start' });
const close = (a: string, t: number, id = `${a}${t - 1}`) => ev(a, 'tool_call', t, { call_id: id, phase: 'end' });
const ask = (a: string, t: number) => ev(a, 'token_delta', t, { input: 3, cached_input: 0, cache_creation: 0, cache_read: 0, output: 2, thinking: 0, accuracy: 'exact' });
/** A turn: a request, a call, its result. */
const turn = (a: string, t: number) => [ask(a, t), call(a, t + 1), close(a, t + 2)];
const stop = (a: string, t: number) => ev(a, 'agent_done', t);
const ended = (t: number) => ev('session', 'session_ended', t, { reason: 'exit' });

/** `member` as `frame` calls it, at `now`. */
function memberAt(events: PaneEvent[], id: string, now: number) {
  const facts: Facts = foldAll(NO_FACTS, events);
  const raw = facts.instances.get(id);
  assert.ok(raw !== undefined, id);
  const agent = atEnd(raw, facts.ends);
  const signals = derive(agent, now);
  return member(project(agent, signals, HEALTH), signals, raw.life, facts.ends);
}

test('c1: a member ends at its stop, at an ended session, or runs to now', () => {
  const run = [spawn('a', T0), ...turn('a', T0 + 1000)];
  assert.deepEqual(memberAt(run, 'a', T0 + 5000), { born: T0, end: null }, 'running: to now');
  assert.deepEqual(memberAt([...run, stop('a', T0 + 4000)], 'a', T0 + 9000)?.end, T0 + 4000, 'its stop');
  assert.deepEqual(memberAt([...run, ended(T0 + 7000)], 'a', T0 + 9000)?.end, T0 + 7000, 'the session ended it');
});

test('h8: an agent in its first request is a member from its prompt, and one known from a hook alone is none (D281)', () => {
  // Its first request: the prompt, no response yet. It draws `⋯` from the prompt and holds its wave to now.
  const first = [spawn('a', T0)];
  assert.deepEqual(memberAt(first, 'a', T0 + 5000), { born: T0, end: null });
  const facts = foldAll(NO_FACTS, first);
  const agent = facts.instances.get('a');
  assert.ok(agent !== undefined);
  assert.equal(project(agent, derive(agent, T0 + 5000), HEALTH).recorder?.writing, T0, '⋯ from its prompt');
  // An agent that never calls a tool: spend, then its stop.
  assert.deepEqual(memberAt([spawn('a', T0), ask('a', T0 + 3000), stop('a', T0 + 4000)], 'a', T0 + 9000), { born: T0, end: T0 + 4000 });
  // Known only from a hook: no band, so no member, until a line of it is folded.
  const hooked = [ev('a', 'blocked', T0, { block_id: 'b', subject: 'Bash' })];
  assert.equal(memberAt(hooked, 'a', T0 + 5000), null);
  assert.deepEqual(memberAt([...hooked, ask('a', T0 + 2000)], 'a', T0 + 5000), { born: T0, end: null });
  // So it chains: b, in its first request when a stops, joins a's wave rather than waiting for a call.
  const both = [spawn('a', T0), ...turn('a', T0 + 1000), stop('a', T0 + 4000), spawn('b', T0 + 3000)];
  const members = ['a', 'b'].map((id) => {
    const m = memberAt(both, id, T0 + 9000);
    assert.ok(m !== null, `${id} is a member`);
    return { id, born: m.born, end: m.end ?? T0 + 9000, held: m.end === null };
  });
  assert.deepEqual(waveSpans(members).get('b'), { start: T0, end: T0 + 9000, live: true, held: true });
});

test('c1: a resumed agent runs to now, though stoppedAt still has its old stop', () => {
  const events = [spawn('a', T0), ...turn('a', T0 + 1000), stop('a', T0 + 4000), ...turn('a', T0 + 5000)];
  assert.equal(memberAt(events, 'a', T0 + 6000)?.end, null);
});

test('c1: silence ends a member at its last event only when it holds nothing open', () => {
  const quiet = [spawn('a', T0), ...turn('a', T0 + 1000)];
  assert.equal(memberAt(quiet, 'a', T0 + 12 * MIN)?.end, T0 + 1002, 'stalled, nothing open');
  assert.equal(memberAt(quiet, 'a', T0 + 5 * MIN)?.end, null, 'quiet five minutes: still live');
  // A call open for 12 minutes writes nothing, and stays live.
  const calling = [spawn('a', T0), ask('a', T0 + 1000), call('a', T0 + 1001)];
  assert.equal(memberAt(calling, 'a', T0 + 12 * MIN)?.end, null, 'a long call');
  // A prompt held for 12 minutes stays live (Alex 2026-11-18).
  const held = [...calling, ev('a', 'blocked', T0 + 1500, { block_id: 'p1', subject: 'Bash' })];
  assert.equal(memberAt(held, 'a', T0 + 12 * MIN)?.end, null, 'a held prompt');
  // Past the cap, a call or a prompt ends at its last event: a session that died holding one.
  assert.equal(memberAt(calling, 'a', T0 + 7 * 60 * MIN)?.end, T0 + 1001, 'a call quiet seven hours');
  assert.equal(memberAt(held, 'a', T0 + 1500 + LIVE_CAP_MS)?.end, T0 + 1500, 'a prompt at the cap');
});

test('c1: an errored agent that is also stalled still ends at its last event', () => {
  const events = [spawn('a', T0), ...turn('a', T0 + 1000), ev('a', 'agent_error', T0 + 2000, { kind: 'overloaded' })];
  const signals = derive(foldAll(NO_FACTS, events).instances.get('a') as never, T0 + 12 * MIN);
  assert.equal(signals.signal, 'error', 'error outranks stalled');
  assert.equal(memberAt(events, 'a', T0 + 12 * MIN)?.end, T0 + 2000);
});

test('c1: a woken member\'s wave starts at its wake, while it runs and after it stops again', () => {
  const wake = T0 + 3 * 60 * MIN;
  const first = [spawn('a', T0), ...turn('a', T0 + 1000), stop('a', T0 + 4000)];
  const woken = [...first, ...turn('a', wake)];
  assert.equal(memberAt(woken, 'a', wake + 5000)?.born, wake, 'running after the wake');
  assert.equal(memberAt([...woken, stop('a', wake + 9000)], 'a', wake + 20_000)?.born, wake, 'stopped again');
  // Stop, wake, stop, wake: the second wake.
  const again = T0 + 6 * 60 * MIN;
  const twice = [...woken, stop('a', wake + 9000), ...turn('a', again)];
  assert.equal(memberAt(twice, 'a', again + 5000)?.born, again);
  // A reply two minutes after a stop is no wake.
  assert.equal(memberAt([...first, ...turn('a', T0 + 4000 + 2 * MIN)], 'a', T0 + 3 * MIN + 9000)?.born, T0);
});

test('c1: an agent the session\'s end left running, resumed later, starts its wave after the end', () => {
  const resumed = T0 + 2 * 60 * MIN;
  const events = [spawn('a', T0), ...turn('a', T0 + 1000), ended(T0 + 5000), ...turn('a', resumed)];
  assert.equal(memberAt(events, 'a', resumed + 5000)?.born, resumed);
});

test('c1: a member cut at the first end, woken, cut at the second and woken again starts at the last wake (D287)', () => {
  const [e1, e2] = [T0 + 30 * MIN, T0 + 80 * MIN];
  const early = [spawn('a', T0), ...turn('a', T0 + 1000), ended(e1), ...turn('a', T0 + 45 * MIN), ended(e2)];
  const last = T0 + 95 * MIN;
  assert.equal(memberAt([...early, ...turn('a', last)], 'a', last + 5000)?.born, last, 'the second wake, not the first');
  // The second end followed only by a two-minute reply: the first wake is the last real one.
  const quick = T0 + 82 * MIN;
  assert.equal(memberAt([...early, ...turn('a', quick)], 'a', quick + 5000)?.born, T0 + 45 * MIN, 'a quick reply is no wake; the first wake stands');
});

const m = (id: string, born: number, end: number, held = false): Member => ({ id, born, end, held });

test('c1: waves chain by birth against the running end', () => {
  const spans = waveSpans([m('a', 0, 100), m('b', 50, 300), m('c', 300, 400), m('d', 401, 500, true)]);
  assert.deepEqual(spans.get('a'), { start: 0, end: 400, live: false, held: false }, 'born at the running end joins');
  assert.deepEqual(spans.get('c'), spans.get('b') && { ...spans.get('b'), held: false });
  assert.deepEqual(spans.get('d'), { start: 401, end: 500, live: true, held: true }, 'born after it starts a wave');
});

test('c1: a wave is live while any member is held, and ends at its latest end', () => {
  const spans = waveSpans([m('a', 0, 500), m('b', 50, 300, true)]);
  assert.deepEqual(spans.get('a'), { start: 0, end: 500, live: true, held: false }, 'the first-born ends last');
  assert.equal(spans.get('b')?.held, true);
});

test('c1: two agents born in the same ms place the same way in either order', () => {
  const both = [m('x', 10, 20), m('y', 10, 90)];
  assert.deepEqual([...waveSpans(both)], [...waveSpans([...both].reverse())]);
});

test('c3, f7: members of one wave in panes of one width choose one drawn length, so cell k is one moment', () => {
  const spans = waveSpans([m('a', T0, T0 + 40_000), m('b', T0 + 30_000, T0 + 200_000, true)]);
  const [a, b] = [spans.get('a'), spans.get('b')];
  assert.ok(a !== undefined && b !== undefined);
  assert.equal(drawnLength(a.start, a.end, 34, a.live), drawnLength(b.start, b.end, 34, b.live));
  assert.equal(a.start, b.start);
  // Control: `T` from a member's own life in place of the wave's span differs.
  assert.notEqual(drawnLength(T0, T0 + 40_000, 34, false), drawnLength(b.start, b.end, 34, b.live));
});
