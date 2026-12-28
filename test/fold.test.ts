import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { DORMANT_MS, fold, foldAll, MAX_ENDS, NO_FACTS, wakeOf, type AgentFacts, type Facts } from '../src/fold.js';
import { Ingest } from '../src/ingest.js';
import { isSeverity } from '../src/severity.js';
import { EMPTY_CARRY, normalize, type Carry, type HookRecord, type PaneEvent, type StageRecord } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const FLEET: PaneEvent[] = readFileSync(new URL('test/fixtures/fleet-run.events.jsonl', root), 'utf8')
  .split('\n')
  .filter((line) => line !== '')
  .map((line) => JSON.parse(line) as PaneEvent);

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
const start = (t: number, agent: object = { name: 'unknown' }, more: object = {}) =>
  event('agent_spawned', t, { agent, ...more });
const call = (t: number, tool: string, id = `c${t}`) =>
  event('tool_call', t, { call_id: id, tool, phase: 'start' });
const end = (t: number, id: string, more: object = {}) =>
  event('tool_call', t, { call_id: id, phase: 'end', ...more });
const tokens = (t: number, output = 1, more: object = {}) =>
  event('token_delta', t, { input: 2, cache_creation: 3, cache_read: 4, output, accuracy: 'exact', ...more });
const flag = (t: number) => event('agent_done', t, {}, { source: { inferred: true } });
const report = (id: string, items: object[] | undefined) =>
  event('report_ready', 9, {
    report_id: id,
    bytes: 7,
    sha256: 'abcdef01'.repeat(8),
    store: 'transcript',
    locator: 'x',
    findings: items?.length ?? 'unavailable',
    ...(items === undefined ? {} : { items }),
  });
const agentOf = (events: PaneEvent[], id = 'a'): AgentFacts => {
  const agent = foldAll(NO_FACTS, events).instances.get(id);
  assert.ok(agent !== undefined);
  return agent;
};
const oneByOne = (events: PaneEvent[], from: Facts = NO_FACTS) => events.reduce(fold, from);

test('a batch, event by event and in two halves all give the same facts', () => {
  const whole = foldAll(NO_FACTS, FLEET);
  assert.ok(whole.instances.size > 1, 'the fixture has to hold a fleet for this to mean anything');
  assert.deepEqual(oneByOne(FLEET), whole);
  const half = Math.floor(FLEET.length / 2);
  assert.deepEqual(foldAll(foldAll(NO_FACTS, FLEET.slice(0, half)), FLEET.slice(half)), whole);
});

test('a repeated event changes nothing, in a later batch or the same one', () => {
  const whole = foldAll(NO_FACTS, FLEET);
  assert.deepEqual(foldAll(whole, FLEET.slice(0, 5)), whole);
  assert.deepEqual(foldAll(NO_FACTS, [...FLEET, ...FLEET]), whole);
  assert.equal(whole.seen.size, FLEET.length);
});

test('fold leaves what it was given unchanged, and NO_FACTS stays empty', () => {
  const whole = foldAll(NO_FACTS, FLEET);
  const before = structuredClone(whole);
  const id = FLEET[0]?.agent_instance_id ?? '';
  for (const type of ['tool_call', 'token_delta', 'blocked', 'agent_done', 'file_touched']) {
    const data = { call_id: 'n', tool: 'Read', phase: 'start', block_id: 'b', path: 'p', op: 'read', accuracy: 'exact' };
    fold(whole, event(type, 9e12, data, { agent_instance_id: id }));
  }
  fold(whole, event('tool_call', 9e12, { call_id: 's1', phase: 'end' }, { agent_instance_id: id }));
  fold(whole, event('session_ended', 9e12, { reason: 'x' }));
  fold(whole, event('nonsense', 9e12, {}, { agent_instance_id: 'new' }));
  assert.deepEqual(whole, before);
  assert.deepEqual(NO_FACTS, { seen: new Set(), instances: new Map(), ends: [], skipped: new Map() });
});

test('which source arrives first decides nothing, in any fact', () => {
  const whole = foldAll(NO_FACTS, FLEET);
  const isHook = (e: PaneEvent) => ['agent_spawned', 'agent_done', 'blocked', 'session_ended'].includes(e.type);
  const hooks = FLEET.filter(isHook);
  const lines = FLEET.filter((e) => !isHook(e));
  assert.ok(hooks.length > 0 && lines.length > 0);
  assert.deepEqual(foldAll(NO_FACTS, [...hooks, ...lines]), whole);
  assert.deepEqual(foldAll(NO_FACTS, [...lines, ...hooks]), whole);
});

test('times are running maxima, and ticks and answers keep time order, however they arrive', () => {
  const stops = [event('agent_done', 50), event('agent_done', 20), flag(90), flag(10)];
  const answers = [end(70, 'x', { answered: true }), end(30, 'y', { answered: true })];
  const { life } = agentOf([...stops, ...answers, tokens(60), tokens(5)]);
  assert.equal(life.born_t, 5);
  assert.equal(life.last_t, 90);
  assert.equal(life.done_t, 50);
  assert.equal(life.flag_t, 90);
  assert.deepEqual(life.ticks, [5, 10, 20, 50, 60, 90]);
  assert.deepEqual(life.answers, [30, 70]);
});

// Recorder spec D213: a woken agent's wave starts at its wake, which `done_t` alone can't say once it stops again.
const MIN = 60000;
const done = (t: number) => event('agent_done', t);
/** A turn: a request, then a tool start. */
const turn = (t: number) => [tokens(t), call(t + 1, 'Read', `w${t}`)];

test('stops are every direct stop, in time order, once each; a flag is not one', () => {
  const { life } = agentOf([start(0), done(50), done(20), done(50), flag(90)]);
  assert.deepEqual(life.stops, [20, 50]);
});

test('a wake is the first sign of life after a stop that stood ten minutes, followed by a tool start', () => {
  const at = 20 * MIN;
  const woken = agentOf([start(0), ...turn(1), done(MIN), ...turn(at)]);
  assert.equal(wakeOf(woken.life, []), at);
  // A quick reply is no wake.
  const quick = agentOf([start(0), ...turn(1), done(MIN), ...turn(MIN + 2 * MIN)]);
  assert.equal(wakeOf(quick.life, []), null);
  // Exactly the threshold counts; a request with no tool start after the stop does not.
  assert.equal(wakeOf(agentOf([start(0), done(MIN), ...turn(MIN + DORMANT_MS)]).life, []), MIN + DORMANT_MS);
  assert.equal(wakeOf(agentOf([start(0), call(1, 'Read'), done(MIN), tokens(at)]).life, []), null);
  // Never stopped, or stopped for good.
  assert.equal(wakeOf(agentOf([start(0), ...turn(1)]).life, []), null);
  assert.equal(wakeOf(agentOf([start(0), ...turn(1), done(MIN)]).life, []), null);
});

test('a wake holds through a later stop, and a quick reply does not hide it', () => {
  const wake = 3 * 60 * MIN;
  const events = [start(0), ...turn(1), done(MIN), ...turn(wake), done(wake + MIN), ...turn(wake + 2 * MIN), done(wake + 3 * MIN)];
  assert.equal(wakeOf(agentOf(events).life, []), wake);
});

test('a session end inside the life counts as a stop for the wake', () => {
  const ended = 30 * MIN;
  const { life } = agentOf([start(0), ...turn(1), ...turn(ended + 15 * MIN)]);
  assert.equal(wakeOf(life, [ended]), ended + 15 * MIN);
  assert.equal(wakeOf(life, []), null);
  // An end before the agent was born is not its stop.
  assert.equal(wakeOf(agentOf([start(ended), ...turn(ended + 15 * MIN)]).life, [0]), null);
});

test('which source says a stop first changes no wake', () => {
  const lines = [start(0), ...turn(1), ...turn(40 * MIN), call(41 * MIN, 'Read', 'late')];
  const hooks = [done(MIN)];
  const one = foldAll(NO_FACTS, [...hooks, ...lines]).instances.get('a') as AgentFacts;
  const two = foldAll(NO_FACTS, [...lines, ...hooks]).instances.get('a') as AgentFacts;
  assert.deepEqual(one.life, two.life);
  assert.equal(wakeOf(one.life, []), 40 * MIN);
});

test('a line stop and a flag are kept apart', () => {
  assert.deepEqual([agentOf([flag(5)]).life.done_t, agentOf([flag(5)]).life.flag_t], [null, 5]);
  const direct = agentOf([event('agent_done', 5)]);
  assert.deepEqual([direct.life.done_t, direct.life.flag_t], [5, null]);
});

test('activity is a start or a tool start, and a handback or a block is not one (D123)', () => {
  assert.equal(agentOf([start(4)]).life.act_t, 4);
  assert.equal(agentOf([start(4)]).life.start_t, 4);
  assert.equal(agentOf([event('blocked', 5, { block_id: 'b' })]).life.act_t, null);
  assert.equal(agentOf([event('blocked', 5, { block_id: 'b' })]).life.start_t, null);
  assert.equal(agentOf([call(6, 'Read')]).life.act_t, 6);
  assert.equal(agentOf([call(6, 'Read')]).life.start_t, null, 'a tool start is activity, not a start');
  assert.equal(agentOf([call(6, 'SubagentHandback')]).life.act_t, null);
  assert.equal(agentOf([end(7, 'x')]).life.act_t, null);
  assert.equal(agentOf([tokens(8), event('agent_done', 9), flag(10)]).life.act_t, null);
  assert.equal(agentOf([call(6, 'SubagentHandback')]).tools.count, 1, 'it is still a call');
});

test('only a request, a stop or an error is a tick: a tool call says no prompt is over', () => {
  const quiet = [call(1, 'Read', 'c'), end(2, 'c'), start(3), event('blocked', 4, { block_id: 'b' })];
  assert.deepEqual(agentOf(quiet).life.ticks, []);
  assert.deepEqual(agentOf([tokens(1), event('agent_done', 2), event('agent_error', 3, { kind: 'k' })]).life.ticks, [1, 2, 3]);
});

test('an answer needs the mark, and the mark is exactly true', () => {
  assert.deepEqual(agentOf([end(1, 'c')]).life.answers, []);
  assert.deepEqual(agentOf([end(1, 'c', { answered: 'true' })]).life.answers, []);
  assert.deepEqual(agentOf([end(1, 'c', { answered: true })]).life.answers, [1]);
});

test('an error keeps the latest kind by arrival and the latest time by time', () => {
  const agent = agentOf([event('agent_error', 5, { kind: 'one' }), event('agent_error', 3, { kind: 'two' })]);
  assert.equal(agent.error_kind, 'two');
  assert.equal(agent.life.error_t, 5);
  assert.equal(agentOf([tokens(1), event('agent_done', 2)]).life.error_t, null, 'only an error sets it');
});

test('a wake with no label keeps what an earlier start carried', () => {
  const named = start(1, { name: 'scout', agent_type: 'Explore' }, { task_summary: 'look' });
  const { identity } = agentOf([named, start(2)]);
  assert.deepEqual(identity, { name: 'scout', agent_type: 'Explore', task_summary: 'look' });
});

test('a later label fills an unnamed start, and an unnamed agent stays `unknown`', () => {
  assert.equal(agentOf([start(1), start(2, { name: 'scout' })]).identity['name'], 'scout');
  assert.equal(agentOf([start(1)]).identity['name'], 'unknown');
  assert.equal(agentOf([start(1), start(2)]).identity['name'], 'unknown');
  assert.equal(agentOf([tokens(1)]).identity['name'], '?', 'no start at all is not the same as no name');
  assert.equal(agentOf([start(1, { name: 'a' }), start(2, { name: 'b' })]).identity['name'], 'b');
  assert.equal(agentOf([start(1, { name: 'a' }), start(2, {})]).identity['name'], 'a', 'a start that names nobody erases no name');
  assert.equal(agentOf([start(1, {})]).identity['name'], '?', 'and never leaves one undefined (ship run #72)');
});

test('tokens add up by class, and the accuracy is the run\'s latest word, not a latch', () => {
  const run = [tokens(1, 5, { cached_input: 1, thinking: 2 }), tokens(2, 6, { accuracy: 'estimated' })];
  const agent = agentOf(run);
  assert.deepEqual(agent.tokens, {
    input: 4,
    cached_input: 1,
    cache_creation: 6,
    cache_read: 8,
    output: 11,
    thinking: 2,
    accuracy: 'estimated',
  });
  assert.equal(agentOf([...run, tokens(3, 2)]).tokens.accuracy, 'exact');
});

test('the hand-back is the agent stopping, not work: the latest action stays what it last did (D133)', () => {
  const agent = agentOf([start(0), call(1, 'Bash'), call(2, 'SubagentHandback')]);
  assert.equal(agent.latest, 'Bash');
  assert.equal(agent.tools.other, 0, 'and it is not an uncounted call');
  assert.equal(agentOf([start(0), call(1, 'SubagentHandback')]).latest, null, 'nothing done yet stays nothing');
});

test('files keep every op, newest path first, and the latest names the tool and path', () => {
  const touched = (t: number, path: string, op: string) => event('file_touched', t, { path, op });
  const agent = agentOf([call(1, 'Read'), touched(1, 'a', 'read'), call(2, 'Edit'), touched(2, 'b', 'edit'), touched(3, 'a', 'read')]);
  assert.deepEqual(agent.files, [
    { path: 'a', ops: ['read', 'read'] },
    { path: 'b', ops: ['edit'] },
  ]);
  assert.equal(agent.latest, 'Edit a');
  assert.equal(agentOf([touched(1, 'x y', 'read')]).latest, 'read x y', 'with no tool yet, the op stands in');
});

test('calls are counted by kind, and any tool nobody listed is `other`', () => {
  const names = ['Bash', 'bash', 'mcp__x__y', 'Read', 'Agent', 'TodoWrite', 'SubagentHandback', 'NewThing', 'my_mcp_tool', 'constructor'];
  const { tools, latest } = agentOf(names.map((name, n) => call(n, name)));
  assert.deepEqual([tools.count, tools.bash, tools.mcp, tools.other], [10, 2, 1, 3]);
  assert.equal(latest, 'constructor');
});

test('a call stays open until its own result, and a stray result closes nothing', () => {
  const opened = [call(1, 'Bash', 'x'), call(2, 'Read', 'y')];
  assert.deepEqual([...agentOf(opened).tools.open], [
    ['x', { tool: 'Bash', t: 1 }],
    ['y', { tool: 'Read', t: 2 }],
  ]);
  assert.deepEqual([...agentOf([...opened, end(3, 'x')]).tools.open.keys()], ['y']);
  assert.deepEqual([...agentOf([...opened, end(3, 'z')]).tools.open.keys()], ['x', 'y']);
  assert.equal(agentOf([...opened, end(3, 'x')]).tools.count, 2);
  assert.equal(agentOf([...opened, end(3, 'x')]).latest, 'Read', 'a result is not news');
});

test('blocks are kept by id with their subject and time', () => {
  const blocks = [event('blocked', 1, { block_id: 'p', subject: 'Bash' }), event('blocked', 2, { block_id: 'q' })];
  assert.deepEqual([...agentOf(blocks).blocks], [
    ['p', { subject: 'Bash', t: 1 }],
    ['q', { subject: undefined, t: 2 }],
  ]);
});

test('a later report replaces the earlier one, findings and all, even when it lists none', () => {
  const first = report('r1', [{ title: 'gone', severity: 'low', extra: 1 }, { title: 'also' }]);
  assert.deepEqual(agentOf([first]).findings, [
    { severity: 'low', title: 'gone' },
    { severity: undefined, title: 'also' },
  ]);
  assert.deepEqual(agentOf([first]).report, {
    ready: true,
    ref: 'r1',
    bytes: 7,
    store: 'transcript',
    sha256_prefix: 'abcdef01',
    findings: 2,
    cut: false,
    verdict_summary: undefined,
    source: null,
  });
  const replaced = agentOf([first, report('r2', undefined)]);
  assert.deepEqual([replaced.findings, replaced.report?.ref, replaced.report?.findings], [[], 'r2', 'unavailable']);
});

test('a report keeps its source when it is one of ours, and none otherwise (recorder spec §6.6)', () => {
  const sourced = (source: unknown) => {
    const e = report('r', []);
    return agentOf([{ ...e, data: { ...e.data, source } }]).report?.source;
  };
  assert.equal(sourced('handback'), 'handback');
  assert.equal(sourced('final_text'), 'final_text');
  assert.equal(sourced('transcript_tail'), 'transcript_tail');
  // Not ours is a fact with no source, drawn `(source unknown)`: never a skipped report, never a handback.
  for (const other of ['HANDBACK', 'final text', 7, null, undefined]) assert.equal(sourced(other), null, String(other));
  // The report still lands: its findings stand.
  const e = report('r', [{ title: 'kept' }]);
  assert.equal(agentOf([{ ...e, data: { ...e.data, source: 'forged' } }]).findings.length, 1);
});

test('a session end belongs to the session: it makes no instance, and every end is kept in time order (D287)', () => {
  const ended = (t: number, reason: string) => event('session_ended', t, { reason }, { agent_instance_id: 'session' });
  const facts = foldAll(NO_FACTS, [ended(5, 'first'), ended(3, 'older')]);
  assert.deepEqual(facts.ends, [{ t: 3, reason: 'older' }, { t: 5, reason: 'first' }]);
  assert.equal(facts.instances.size, 0);
  assert.deepEqual(foldAll(facts, [ended(8, 'later')]).ends.map((e) => e.reason), ['older', 'first', 'later']);
  assert.deepEqual(foldAll(NO_FACTS, [ended(3, 'older'), ended(5, 'first')]).ends, facts.ends);
});

test('two ends at one time are ordered by reason, whichever arrives first (D287)', () => {
  const ended = (t: number, reason: string) => event('session_ended', t, { reason }, { agent_instance_id: 'session' });
  const one = foldAll(NO_FACTS, [ended(5, 'exit'), ended(5, 'clear')]).ends;
  const other = foldAll(NO_FACTS, [ended(5, 'clear'), ended(5, 'exit')]).ends;
  assert.deepEqual(one, [{ t: 5, reason: 'clear' }, { t: 5, reason: 'exit' }]);
  assert.deepEqual(other, one, 'same ends list in either arrival order');
});

test('only the latest MAX_ENDS ends are kept, in order, so a spool of distinct SessionEnds cannot grow the facts without bound', () => {
  const ended = (t: number) => event('session_ended', t, { reason: `r${t}` }, { agent_instance_id: 'session' });
  const times = Array.from({ length: 100 }, (_, k) => k + 1);
  const all = foldAll(NO_FACTS, times.map(ended)).ends;
  assert.equal(MAX_ENDS, 64);
  assert.deepEqual(all.map((e) => e.t), times.slice(100 - MAX_ENDS), 'the latest 64, order intact');
  const reversed = foldAll(NO_FACTS, [...times].reverse().map(ended)).ends;
  assert.deepEqual(reversed, all, 'arrival order decides nothing, the cap included');
  const stepwise = times.reduce((facts, t) => foldAll(facts, [ended(t)]), NO_FACTS).ends;
  assert.deepEqual(stepwise, all, 'one at a time, across calls, gives the same');
  assert.deepEqual(foldAll(foldAll(NO_FACTS, times.map(ended)), [ended(3)]).ends, all, 'an end older than every kept one is dropped');
});

test('event data of the wrong type is skipped and counted, never folded (ship run #24)', () => {
  // Each of these folded before, as an undefined or a number where the contract (event-0.3) has a string.
  const cases: [string, PaneEvent][] = [
    ['tool start with no tool', event('tool_call', 2, { call_id: 'c1', phase: 'start' })],
    ['tool end with no call id', event('tool_call', 2, { phase: 'end' })],
    ['file with no path', event('file_touched', 2, { op: 'read' })],
    ['file op not in the contract', event('file_touched', 2, { path: '/w/a', op: 'chmod' })],
    ['tokens with an unknown accuracy', tokens(2, 1, { accuracy: 'roughly' })],
    ['block with no id', event('blocked', 2, { subject: 'Bash' })],
    ['error kind that is a number', event('agent_error', 2, { kind: 7 })],
    ['report bytes as text', { ...report('r', [{ title: 'x' }]), data: { ...report('r', [{ title: 'x' }]).data, bytes: '7' } }],
    ['finding title that is a number', report('r', [{ title: 5 }])],
    ['finding severity outside the contract', report('r', [{ title: 'x', severity: 'urgent' }])],
    ['report bytes below 0', { ...report('r', []), data: { ...report('r', []).data, bytes: -1 } }],
    ['report bytes not whole', { ...report('r', []), data: { ...report('r', []).data, bytes: 1.5 } }],
    ['report bytes not a number', { ...report('r', []), data: { ...report('r', []).data, bytes: Number.NaN } }],
    ['report bytes infinite', { ...report('r', []), data: { ...report('r', []).data, bytes: Number.POSITIVE_INFINITY } }],
    ['report bytes past the safe integers', { ...report('r', []), data: { ...report('r', []).data, bytes: Number.MAX_SAFE_INTEGER + 1 } }],
    ['findings that are not a list', { ...report('r', []), data: { ...report('r', []).data, items: { title: 'x' } } }],
    ['spawn with no agent object', event('agent_spawned', 2, { agent: 'scout' })],
  ];
  for (const [what, bad] of cases) {
    const before = foldAll(NO_FACTS, [start(1)]);
    const after = foldAll(before, [bad]);
    assert.equal(after.skipped.get('a'), 1, what);
    assert.deepEqual(after.instances.get('a'), before.instances.get('a'), `${what}: no fact moved`);
  }
});

test('report bytes of 0, and of the largest safe integer, are counts (ship run #26)', () => {
  // The other side of the boundary the wrong-type table pins: a check of `<= 0` would refuse an empty report.
  for (const bytes of [0, Number.MAX_SAFE_INTEGER]) {
    const facts = foldAll(NO_FACTS, [start(1), { ...report('r', []), data: { ...report('r', []).data, bytes } }]);
    assert.equal(facts.skipped.get('a'), undefined, String(bytes));
    assert.equal(facts.instances.get('a')?.report?.bytes, bytes);
  }
});

// Spelled out here, not read from SEVERITIES: a word dropped from the shared list must fail a test
// (ship run #27, test-architect: removing 'info' passed the whole suite).
const CONTRACT_SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];

test('every severity the event contract names survives the fold; a word outside it does not', () => {
  for (const word of CONTRACT_SEVERITIES) assert.equal(isSeverity(word), true, word);
  for (const word of ['unrated', 'HIGH', '', undefined, 1]) assert.equal(isSeverity(word), false, String(word));
  const facts = foldAll(NO_FACTS, [start(1), report('r', CONTRACT_SEVERITIES.map((severity) => ({ title: severity, severity })))]);
  assert.deepEqual(facts.instances.get('a')?.findings.map((f) => f.severity), CONTRACT_SEVERITIES);
});

test('a finding with no severity keeps none; one in the contract keeps it', () => {
  const facts = foldAll(NO_FACTS, [start(1), report('r', [{ title: 'a' }, { title: 'b', severity: 'high' }])]);
  assert.deepEqual(facts.instances.get('a')?.findings, [{ severity: undefined, title: 'a' }, { severity: 'high', title: 'b' }]);
});

test('a session end whose reason is not a string still ends the session, as unknown', () => {
  // As normalize reads a missing reason: losing the end over its label would hide a finished session.
  const facts = foldAll(NO_FACTS, [event('session_ended', 5, { reason: 7 }, { agent_instance_id: 'session' })]);
  assert.deepEqual(facts.ends, [{ t: 5, reason: 'unknown' }]);
  assert.equal(facts.skipped.size, 0);
  assert.deepEqual(foldAll(NO_FACTS, [event('session_ended', 5, { reason: 'exit' }, { agent_instance_id: 'session' })]).ends, [{ t: 5, reason: 'exit' }]);
});

test('an event that fails is skipped and counted once, half-done work is dropped, and the run goes on', () => {
  const bad = event('report_ready', 50, {}, { agent_instance_id: 'a' }); // No sha256 to read.
  const good = tokens(7);
  const facts = foldAll(NO_FACTS, [tokens(1), bad, bad, good]);
  assert.equal(facts.skipped.get('a'), 1);
  const agent = facts.instances.get('a');
  assert.deepEqual(agent?.life.ticks, [1, 7]);
  assert.equal(agent?.life.last_t, 7, 'its time must not land');
  assert.equal(foldAll(facts, [bad]).skipped.get('a'), 1, 'a replayed failure is a repeat');
  assert.equal(foldAll(NO_FACTS, [event('agent_spawned', 1, {})]).skipped.get('a'), 1);
  assert.equal(foldAll(NO_FACTS, [event('agent_spawned', 1, {})]).instances.size, 0, 'an agent nothing is known of');
});

test('an unknown event type still counts as life, and nothing else', () => {
  const agent = agentOf([event('something_new', 4, { tool: 'Read' })]);
  assert.deepEqual([agent.life.last_t, agent.life.act_t, agent.tools.count], [4, null, 0]);
});

// The exit: a real follower, killed mid-session, against one that ran through.
const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT = 'a16c5fbf1e4addb06';
const T0 = Date.parse('2026-11-06T00:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 };
const user = (uuid: string, ms: number, content: unknown = 'go') => ({
  type: 'user',
  uuid,
  timestamp: at(ms),
  version: '2.1.316',
  message: { content },
});
const assistant = (uuid: string, ms: number, content: unknown[] = []) => ({
  type: 'assistant',
  uuid,
  timestamp: at(ms),
  version: '2.1.316',
  message: { id: `m-${uuid}`, usage, content },
});
const useTool = (id: string, name: string, input = {}) => ({ type: 'tool_use', id, name, input });
const result = (id: string) => ({ type: 'tool_result', tool_use_id: id });

function store() {
  const dir = realpathSync(tempDir('agent-pane-fold-'));
  const transcript = join(dir, `${SID}.jsonl`);
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: false };
  return {
    binding,
    lines: (...docs: object[]) =>
      appendFileSync(join(folder, `agent-${AGENT}.jsonl`), docs.map((d) => `${JSON.stringify(d)}\n`).join('')),
    meta: (doc: object, ms: number) => {
      const path = join(folder, `agent-${AGENT}.meta.json`);
      writeFileSync(path, JSON.stringify(doc));
      utimesSync(path, (T0 + ms) / 1000, (T0 + ms) / 1000);
    },
  };
}

/** The stages from a follower on: what the shell does, with its memory in the open. */
function follower(binding: Binding) {
  const ingest = new Ingest(binding);
  let carry: Carry = EMPTY_CARRY;
  let facts = NO_FACTS;
  return {
    poll() {
      for (let read = ingest.poll(); ; read = ingest.poll()) {
        const batch: PaneEvent[] = [];
        for (const record of read.records) {
          const next = normalize(record, carry);
          carry = next.carry;
          batch.push(...next.events);
        }
        facts = foldAll(facts, batch);
        if (!read.more) return facts;
      }
    },
  };
}

const named = { agentType: 'Explore', description: 'look' };
const firstHalf = [
  user('u1', 0),
  assistant('a1', 10, [useTool('t1', 'Read', { file_path: '/w/a.ts' })]),
  user('r1', 20, [result('t1')]),
];
const secondHalf = [
  assistant('a2', 30, [useTool('t2', 'Bash', { command: 'x' })]),
  user('r2', 40, [result('t2')]),
  assistant('a3', 50, [useTool('h1', 'SubagentHandback')]),
  user('r3', 60, [result('h1')]),
];

test('killed mid-session and restarted, a follower reaches the same ids and facts', () => {
  const s = store();
  s.meta(named, 0);
  s.lines(...firstHalf);
  const ran = follower(s.binding);
  const killed = follower(s.binding);
  ran.poll();
  const before = killed.poll();
  s.lines(...secondHalf);
  const through = ran.poll();
  const restarted = follower(s.binding).poll();
  assert.ok(through.seen.size > before.seen.size, 'the second half has to add something');
  for (const id of before.seen) assert.ok(restarted.seen.has(id), `${id} went missing`);
  assert.deepEqual(restarted, through);
  assert.equal(restarted.instances.get(AGENT)?.life.done_t, T0 + 60);
});

test('spool first or transcripts first, through normalize, the facts agree', () => {
  const s = store();
  s.meta(named, 0);
  s.lines(...firstHalf, ...secondHalf);
  const ingest = new Ingest(s.binding);
  const lines = ingest.poll().records;
  const payload = { session_id: SID, agent_id: AGENT };
  const hooks: HookRecord[] = [
    { event: 'PermissionRequest', t_recv: (T0 + 25) / 1000, payload: { ...payload, tool_name: 'Bash' } },
    { event: 'SessionEnd', t_recv: (T0 + 70) / 1000, payload: { session_id: SID, reason: 'other' } },
  ];
  const run = (records: readonly StageRecord[]) => {
    let carry: Carry = EMPTY_CARRY;
    const events = records.flatMap((record) => {
      const next = normalize(record, carry);
      carry = next.carry;
      return next.events;
    });
    return foldAll(NO_FACTS, events);
  };
  const spoolFirst = run([...hooks, ...lines]);
  assert.deepEqual(spoolFirst, run([...lines, ...hooks]));
  assert.deepEqual(spoolFirst, run([...lines.slice(0, 3), hooks[0] as HookRecord, ...lines.slice(3), hooks[1] as HookRecord]));
  assert.equal(spoolFirst.instances.get(AGENT)?.blocks.size, 1);
  assert.equal(spoolFirst.ends[0]?.t, T0 + 70);
});

test('a start sent again for a late name is the one id a restart does not repeat, and no fact moves', () => {
  const s = store();
  s.lines(...firstHalf);
  const ran = follower(s.binding);
  ran.poll();
  s.meta(named, 0);
  s.lines(...secondHalf);
  const through = ran.poll();
  const restarted = follower(s.binding).poll();
  const extra = [...through.seen].filter((id) => !restarted.seen.has(id));
  assert.deepEqual(extra, [`${SID.slice(0, 8)}:${AGENT}:start:u1:named`]);
  assert.deepEqual({ ...restarted, seen: null }, { ...through, seen: null });
});

test('a flag a wake cleared before the restart is lost to it, and only that (D117)', () => {
  const s = store();
  s.lines(...firstHalf);
  s.meta({ ...named, finished: true }, 25);
  const ran = follower(s.binding);
  ran.poll();
  s.meta(named, 26); // The wake rewrites meta.json with the flag gone.
  s.lines(user('u2', 30), ...secondHalf.slice(0, 2));
  const through = ran.poll();
  const restarted = follower(s.binding).poll();
  const live = through.instances.get(AGENT);
  const replayed = restarted.instances.get(AGENT);
  assert.equal(live?.life.flag_t, T0 + 25);
  assert.equal(replayed?.life.flag_t, null);
  const { life: a, ...restLive } = live as AgentFacts;
  const { life: b, ...restReplayed } = replayed as AgentFacts;
  assert.deepEqual(restReplayed, restLive);
  const calm = ({ flag_t: _flag, ticks, ...life }: AgentFacts['life']) => ({ ...life, ticks: ticks.filter((t) => t !== T0 + 25) });
  assert.deepEqual(calm(b), calm(a));
});

// Ship run #84: each agent's files, open calls, prompts and times were copied whole at every event, so an agent of N calls
// cost N squared (8,000: 2.2 s; 32,000: over 20 s), and `follow` answered no key meanwhile. One list grows per case, so
// putting any one copy back fails its own case.
const GROWS: Readonly<Record<string, (n: number) => PaneEvent>> = {
  'open calls': (n) => call(n, 'Read', `c${n}`),
  files: (n) => event('file_touched', n, { path: `src/${n}`, op: 'read' }),
  'one file': (n) => event('file_touched', n, { path: 'src/a', op: 'read' }),
  prompts: (n) => event('blocked', n, { block_id: `b${n}` }),
  requests: (n) => tokens(n),
  'requests, newest first': (n) => tokens(1_000_000 - n),
  answers: (n) => end(n, `c${n}`, { answered: true }),
  stops: (n) => event('agent_done', n),
};
/** The best of three in ms, or the first over 2 s: linear code takes some 20 ms, so that one is no busy machine. */
const timed = (make: (n: number) => PaneEvent, size: number): number => {
  const events = Array.from({ length: size }, (_, n) => make(n));
  let best = Infinity;
  for (let k = 0; k < 3; k += 1) {
    const from = performance.now();
    foldAll(NO_FACTS, events);
    best = Math.min(best, performance.now() - from);
    if (best > 2000) break;
  }
  return best;
};
for (const [what, make] of Object.entries(GROWS)) {
  test(`a batch of N events costs about N, not N squared: ${what}`, () => {
    let ratio = Infinity;
    // Eight times the events. A busy machine slows one side and not the other, so it is measured again (as `normalize-carry` does).
    for (let round = 0; round < 5 && ratio >= 24; round += 1) {
      const large = timed(make, 24_000);
      assert.ok(large < 2000, `24k events took ${large.toFixed(0)} ms`);
      ratio = large / timed(make, 3000);
    }
    assert.ok(ratio < 24, `24k/3k = ${ratio.toFixed(1)}; linear is 8, quadratic 64`);
  });
}

test('a batch changes nothing it was given, and an event that fails part way changes nothing at all', () => {
  const first = [start(0), call(1, 'Read', 'x'), event('file_touched', 2, { path: 'a', op: 'read' }), event('blocked', 3, { block_id: 'b' }), tokens(4), event('agent_done', 5)];
  const held = foldAll(NO_FACTS, first);
  const copy = structuredClone(held);
  const more = [end(6, 'x', { answered: true }), event('file_touched', 7, { path: 'a', op: 'edit' }), event('blocked', 8, { block_id: 'b' }), tokens(9), event('agent_done', 10)];
  assert.notDeepEqual(foldAll(held, more), copy, 'control: the second batch changes every list');
  assert.deepEqual(held, copy);
  const broken = [event('tool_call', 6, { call_id: 'y', phase: 'start' }), event('file_touched', 6, { path: 'z' }), event('token_delta', 6, { accuracy: 'guess' })];
  const after = foldAll(held, broken);
  assert.deepEqual(after.instances, held.instances);
  assert.equal(after.skipped.get('a'), 3);
  assert.equal(foldAll(NO_FACTS, [event('file_touched', 6, { path: 'z' })]).instances.size, 0, 'an agent whose every event failed is none');
});
