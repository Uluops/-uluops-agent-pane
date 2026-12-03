import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayout } from '../src/apply_layout.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { atEnd, derive, stoppedAt } from '../src/derive.js';
import { foldAll, NO_FACTS, type AgentFacts } from '../src/fold.js';
import type { PaneEvent } from '../src/normalize.js';
import { project, type PaneView, type ViewHealth } from '../src/project.js';
import { shuffled } from './shuffled.js';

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
const start = (t: number, agent: object = { name: 'scout', agent_type: 'explorer' }) =>
  event('agent_spawned', t, { agent, task_summary: 'look' });
const stop = (t: number) => event('agent_done', t);
const tokens = (t: number, more: object = {}) =>
  event('token_delta', t, { input: 100, cached_input: 40, cache_creation: 20, cache_read: 30, output: 5, thinking: 2, accuracy: 'exact', ...more });
const touch = (t: number, path: string, op: string) => event('file_touched', t, { path, op });
const call = (t: number, tool: string, id = `c${t}`) => event('tool_call', t, { call_id: id, tool, phase: 'start' });
const report = (findings: string, items: object[] = []) =>
  event('report_ready', 5, { report_id: 'r', bytes: 1, sha256: '0'.repeat(64), store: 'transcript', locator: 'x', findings, items });

const HEALTHY: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const agentOf = (events: PaneEvent[]): AgentFacts => foldAll(NO_FACTS, events).instances.get('a') as AgentFacts;
const viewOf = (events: PaneEvent[], health: Partial<ViewHealth> = {}, now = 1e6): PaneView => {
  const agent = agentOf(events);
  return project(agent, derive(agent, now), { ...HEALTHY, ...health });
};

test('totals are worked out once, and the cache_read that dwarfs them stays out of the total', () => {
  const { tokens: view } = viewOf([tokens(1)]);
  assert.equal(view.uncached_input, 60);
  assert.equal(view.total_effective, 60 + 20 + 5);
  assert.equal(view.cache_read, 30);
  assert.equal(view.thinking, 2);
  assert.equal(view.output, 5);
  assert.equal(view.cache_creation, 20);
  assert.equal(view.cache_share, 30 / (60 + 20 + 30));
});

test('an in-tool pane\'s age is the oldest open call\'s, not the quiet since the last event (e564b54c, D136)', () => {
  const run = [start(0), call(1000, 'Bash', 'old'), call(91_000, 'Bash', 'new')];
  assert.equal(viewOf(run, {}, 121_000).status.quiet_s, 120);
  assert.equal(viewOf([start(0)], {}, 121_000).status.quiet_s, 121, 'a stall or a quiet agent keeps the quiet time');
});

test('no prompt side is a zero share, not a NaN', () => {
  assert.equal(viewOf([start(1)]).tokens.cache_share, 0);
});

test('a skipped line makes that agent\'s tokens and tally estimates, and only that agent\'s', () => {
  const run = [tokens(1)];
  assert.equal(viewOf(run).tokens.accuracy, 'exact');
  const skipped = viewOf(run, { skipped: new Map([['a', 1]]) });
  assert.equal(skipped.tokens.accuracy, 'estimated');
  assert.equal(skipped.activity.tally_estimated, true);
  const other = viewOf(run, { skipped: new Map([['b', 3]]) });
  assert.equal(other.tokens.accuracy, 'exact', 'another agent\'s skips say nothing here');
  assert.equal(other.activity.tally_estimated, false);
});

test('a lost tool block shorts the tally and not the tokens', () => {
  const view = viewOf([tokens(1)], { lostBlocks: new Map([['a', new Map([['Read', 2]])]]) });
  assert.equal(view.activity.tally_estimated, true);
  assert.equal(view.tokens.accuracy, 'exact');
  const other = viewOf([tokens(1)], { lostBlocks: new Map([['b', new Map([['Read', 2]])]]) });
  assert.equal(other.activity.tally_estimated, false);
  const none = viewOf([tokens(1)], { lostBlocks: new Map([['a', new Map()]]) });
  assert.equal(none.activity.tally_estimated, false);
});

test('an estimate from the canary stays one, skips or no skips', () => {
  assert.equal(viewOf([tokens(1, { accuracy: 'estimated' })]).tokens.accuracy, 'estimated');
});

test('a stopped meter is unavailable, whatever the counts say', () => {
  assert.equal(viewOf([tokens(1)], { tokens: false }).tokens.available, false);
  assert.equal(viewOf([tokens(1)]).tokens.available, true);
});

test('with no hooks a wait is unknown, not zero (D124)', () => {
  const run = [call(1, 'Bash', 'c'), event('blocked', 2, { block_id: 'b', subject: 'Bash' }), tokens(5)];
  assert.equal(viewOf(run).activity.waited_ms, 3);
  assert.equal(viewOf(run).activity.waited_estimated, true);
  assert.equal(viewOf(run, { hooks: false }).activity.waited_ms, null);
  assert.equal(viewOf([start(1)]).activity.waited_ms, 0, 'with hooks, no wait is a true zero');
  assert.equal(viewOf([start(1)]).activity.waited_estimated, false);
});

test('an open block names its subject, oldest first, and says how long', () => {
  const run = [call(1, 'Bash', 'c'), event('blocked', 3, { block_id: 'y', subject: 'Write' }), event('blocked', 2, { block_id: 'x', subject: 'Bash' })];
  const view = viewOf(run, {}, 12_000);
  assert.equal(view.activity.open_block, 'Bash');
  assert.equal(view.activity.block_s, 11);
  assert.equal(view.status.block_s, 11);
  assert.equal(viewOf([start(1)]).activity.open_block, null);
});

test('findings wait for a stop and a report, and reopen with a wake', () => {
  assert.equal(viewOf([start(1)]).findings.state, 'pending');
  assert.equal(viewOf([start(1), stop(3)]).findings.state, 'pending', 'stopped, no report read yet');
  const items = [{ title: 'first', severity: 'high' }, { title: 'second' }];
  const known = [start(1), stop(3), report('known', items)];
  assert.deepEqual(viewOf(known).findings, {
    state: 'known',
    trust: 'agent-reported',
    count: 2,
    cut: false,
    items: [{ severity: 'high', title: 'first' }, { severity: undefined, title: 'second' }],
  });
  assert.equal(viewOf([start(1), report('known', items)]).findings.state, 'pending', 'a running agent\'s report isn\'t read');
  assert.equal(viewOf([...known, call(9, 'Read')]).findings.state, 'pending', 'a wake takes it back');
  assert.equal(viewOf([...known, call(9, 'Read')]).findings.count, 0);
});

test('a report with no usable block reads unavailable, never as zero findings', () => {
  const view = viewOf([start(1), stop(3), report('unavailable')]).findings;
  assert.deepEqual(view, { state: 'unavailable', trust: null, count: 0, cut: false, items: [] });
  const zero = viewOf([start(1), stop(3), report('known')]).findings;
  assert.deepEqual([zero.state, zero.trust, zero.count], ['known', 'agent-reported', 0]);
});

test('files tape their ops in time order, cap the tape, and count an agent\'s reads and writes by path', () => {
  const run = [touch(1, 'a', 'read'), touch(2, 'a', 'edit'), touch(3, 'b', 'write'), touch(4, 'c', 'search'), touch(5, 'd', 'glob')];
  const view = viewOf(run);
  assert.deepEqual(view.files.map((f) => [f.path, f.tape]), [['d', '✻'], ['c', '∘'], ['b', '█'], ['a', '·▪']]);
  assert.deepEqual([view.activity.files, view.activity.reads, view.activity.writes], [4, 3, 2]);
  assert.equal(viewOf([touch(1, 'a', 'read'), touch(2, 'a', 'read')]).activity.reads, 1, 'a path counts once, however often');
  const long = Array.from({ length: 20 }, (_, n) => touch(n, 'x', n < 4 ? 'edit' : 'read'));
  assert.equal(viewOf(long).files[0]?.tape, '·'.repeat(16), 'the newest sixteen');
});

test('thrashing counts writes on a path, at eight and not before', () => {
  const edits = (n: number) => Array.from({ length: n }, (_, at) => touch(at, 'x', at % 2 === 0 ? 'edit' : 'write'));
  assert.equal(viewOf(edits(7)).files[0]?.thrashing, false);
  assert.equal(viewOf(edits(8)).files[0]?.thrashing, true);
  const reads = Array.from({ length: 20 }, (_, at) => touch(at, 'x', 'read'));
  assert.equal(viewOf(reads).files[0]?.thrashing, false);
});

test('the view carries the counters the pane prints', () => {
  const run = [call(1, 'Bash'), call(2, 'mcp__x__y'), call(3, 'NewThing'), call(4, 'Read')];
  const { activity } = viewOf(run, {}, 20_000);
  assert.deepEqual([activity.tool_calls, activity.bash, activity.mcp, activity.other], [4, 1, 1, 1]);
  assert.equal(activity.latest, 'Read');
  assert.equal(activity.age_s, 19);
});

test('every signal has its mood, and a theme has no say in it', () => {
  const moods = (events: PaneEvent[], now: number) => viewOf(events, {}, now).status;
  assert.deepEqual(['signal', 'mood'].map((k) => (moods([start(1)], 2) as Record<string, unknown>)[k]), ['working', 'working']);
  assert.equal(moods([start(1)], 700_000).mood, 'working', 'stalled keeps the working sprite');
  assert.equal(moods([start(1)], 700_000).signal, 'stalled');
  assert.equal(moods([start(1), stop(2)], 3).mood, 'done');
  assert.equal(moods([start(1), event('agent_error', 2, { kind: 'k' })], 3).mood, 'error');
  assert.equal(moods([event('blocked', 2, { block_id: 'b' })], 3).mood, 'waiting');
  assert.equal(moods([start(1), call(1, 'Bash')], 25_000).mood, 'working');
  assert.equal(moods([start(1), call(1, 'Bash')], 25_000).signal, 'long_tool');
});

test('quiet_s: a long call shows how long the oldest call has been open; a stalled agent holding one keeps the quiet time', () => {
  const long = viewOf([start(1000), call(1000, 'Bash'), call(15_000, 'Read')], {}, 25_000);
  assert.deepEqual([long.status.signal, long.status.quiet_s], ['long_tool', 24], 'the oldest call, though a second call reset the quiet time to 10');
  const stalled = viewOf([start(1000), call(1000, 'Bash'), touch(100_000, '/w/a', 'read')], {}, 700_000);
  assert.deepEqual([stalled.status.signal, stalled.status.quiet_s], ['stalled', 600], 'quiet since 100 s, not open since 1 s (699)');
});

test('an error kind reaches the lead, and the cause of a stop reaches the header (D107, D127)', () => {
  const failed = viewOf([start(1), event('agent_error', 2, { kind: 'rate_limit' })]);
  assert.equal(failed.status.error_kind, 'rate_limit');
  assert.equal(viewOf([start(1)]).status.error_kind, null);
  assert.equal(viewOf([start(1), event('agent_done', 2, { interrupted: true })]).status.stop, 'interrupt');
  assert.equal(viewOf([start(1), stop(2)]).status.stop, 'handback');
  assert.equal(viewOf([start(1)]).status.stop, null);
  const facts = foldAll(NO_FACTS, [start(1), event('session_ended', 5, { reason: 'clear' }, { agent_instance_id: 'session' })]);
  const ended = atEnd(facts.instances.get('a') as AgentFacts, facts.ends);
  assert.equal(project(ended, derive(ended, 9), HEALTHY).status.stop, 'session');
});

test('a version is the shell\'s label: only health names it, by agent, and only a string prints (D74)', () => {
  const run = [start(1, { name: 'scout', version: '9.9.9' })];
  assert.equal(viewOf(run).identity.version, null, 'an event can\'t smuggle one in');
  assert.equal(viewOf(run, { versions: new Map([['a', '1.2.0']]) }).identity.version, '1.2.0');
  assert.equal(viewOf(run, { versions: new Map([['b', '1.2.0']]) }).identity.version, null);
  assert.equal(viewOf(run, { versions: new Map([['a', 7]]) }).identity.version, null);
  assert.equal(viewOf(run).identity['name'], 'scout');
  assert.equal(viewOf(run).identity['task_summary'], 'look');
});

test('the report passes through as the fact it is', () => {
  const run = [start(1), stop(3), report('known')];
  assert.deepEqual(viewOf(run).report, agentOf(run).report);
  assert.equal(viewOf(run).report?.ref, 'r');
  assert.equal(viewOf([start(1)]).report, null);
});

test('project keeps its shape, and leaves the facts unchanged', () => {
  const view = viewOf([start(1), stop(3)]);
  const keys = (doc: object) => Object.keys(doc).sort();
  assert.deepEqual(keys(view), [
    // `recorder` (recorder spec §4): the open pane's band, which needs times the totals don't keep.
    'activity', 'files', 'findings', 'identity', 'recorder', 'report', 'status', 'tokens',
  ]);
  const band = viewOf([start(1), call(2, 'Read'), event('blocked', 3, { block_id: 'b', subject: 'Read' })]).recorder;
  assert.ok(band !== null);
  // `writing` (recorder spec D277): when the request still open began, for the band's `⋯`.
  assert.deepEqual(keys(band), ['born', 'open', 'spans', 'stop', 'trace', 'writing']);
  assert.equal(band.spans.length, 1, 'a span to look at');
  assert.deepEqual(keys(band.spans[0] as object), ['end', 'from', 'to'], 'no id or subject: the band has no use for them');
  assert.deepEqual(keys(view.status), ['block_s', 'error_kind', 'mood', 'quiet_s', 'signal', 'stop']);
  // `cut` (D142): the count is a floor when the report listed more than 500.
  assert.deepEqual(keys(view.findings), ['count', 'cut', 'items', 'state', 'trust']);
  assert.deepEqual(keys(view.tokens), [
    'accuracy', 'available', 'cache_creation', 'cache_read', 'cache_share', 'output', 'thinking', 'total_effective', 'uncached_input',
  ]);
  assert.deepEqual(keys(view.activity), [
    'age_s', 'bash', 'block_s', 'files', 'latest', 'mcp', 'open_block', 'other', 'reads', 'tally_estimated', 'tool_calls', 'waited_estimated', 'waited_ms', 'writes',
  ]);
  const agent = agentOf([start(1), call(2, 'Read')]);
  const before = structuredClone(agent);
  project(agent, derive(agent, 5), HEALTHY);
  assert.deepEqual(agent, before);
});

test('project is the stage\'s one export: a mood stage doesn\'t come back', async () => {
  const stage = await import('../src/project.js');
  assert.deepEqual(Object.keys(stage), ['project']);
});

test('a findings word that is none of ours reads unavailable, never pending or known', () => {
  const odd = { ...report('maybe'), event_id: 'odd' };
  const seen = agentOf([start(0), tokens(1), stop(2), odd as PaneEvent]);
  const view = project(seen, derive(seen, 10), HEALTHY);
  assert.equal(view.findings.state, 'unavailable');
  assert.equal(view.findings.count, 0);
  const known = agentOf([start(0), stop(2), report('known', [{ severity: 'high', title: 't' }])]);
  assert.equal(project(known, derive(known, 10), HEALTHY).findings.state, 'known', 'and ours passes');
});

test('a report cut at 500 findings prints a floor, from the event to the text (D79, D142)', () => {
  const items = Array.from({ length: 500 }, (_, k) => ({ title: `f${k}` }));
  const cut = event('report_ready', 5, { report_id: 'r', bytes: 1, sha256: '0'.repeat(64), store: 'transcript', locator: 'x', findings: 'known', items, items_cut: true });
  const view = viewOf([start(1), stop(3), cut]);
  assert.equal(view.findings.cut, true);
  assert.equal(view.findings.count, 500);
  const tree = applyLayout(DEFAULT_LAYOUT, view, { theme_id: 'plain' }, { tier: 'focus' });
  assert.ok(JSON.stringify(tree).includes('"500+ reported"'));
  const whole = viewOf([start(1), stop(3), report('known', items)]);
  assert.equal(whole.findings.cut, false, 'exactly 500, uncut');
  assert.ok(JSON.stringify(applyLayout(DEFAULT_LAYOUT, whole, { theme_id: 'plain' }, { tier: 'focus' })).includes('"500 reported"'));
  assert.equal(viewOf([start(1), cut]).findings.cut, false, 'a running agent’s report isn’t read, so it isn’t cut either');
});

const end = (t: number, id: string) => event('tool_call', t, { call_id: id, phase: 'end' });

const blocked = (t: number) => event('blocked', t, { block_id: `b${t}`, subject: 'Bash' });
const flagged = (t: number) => event('agent_done', t, {}, { source: { inferred: true } });

test('h8: the band exists from the agent\'s first transcript line, and not from a hook or an inferred stop (D281)', () => {
  const born = (events: PaneEvent[]) => {
    const band = viewOf(events).recorder;
    return band === null ? null : { born: band.born, open: band.open, stop: band.stop };
  };
  // Each of a line's four kinds starts it, alone.
  assert.deepEqual(born([start(1000)]), { born: 1000, open: null, stop: null }, 'the prompt, before any response');
  assert.deepEqual(born([tokens(2000)]), { born: 2000, open: null, stop: null }, 'spend alone');
  assert.deepEqual(born([touch(2000, 'a.ts', 'read')]), { born: 2000, open: null, stop: null });
  assert.deepEqual(born([call(2000, 'Read')]), { born: 2000, open: 2000, stop: null });
  // An agent whose only call is its hand-back: spend, then ■.
  assert.deepEqual(born([start(1000), tokens(1500), call(2000, 'SubagentHandback'), stop(2500)]), { born: 1000, open: null, stop: 2500 });
  // Known only from a hook, or a meta flag: no band until a line of it is folded. Q8c's gate (a tool
  // start) fails the cases above; a gate on `born_t` (any event) fails these two.
  assert.equal(viewOf([blocked(1000)]).recorder, null, 'a hook alone');
  assert.equal(viewOf([flagged(1000)]).recorder, null, 'an inferred stop alone');
  assert.equal(viewOf([blocked(1000), flagged(3000)]).recorder, null);
  // Once a line arrives the band runs from the life's birth, the hook's stamp included (§3.9).
  assert.deepEqual(born([blocked(1000), tokens(2000)]), { born: 1000, open: null, stop: null });
  assert.equal(agentOf([blocked(1000), tokens(2000)]).life.line_t, 2000);
  assert.equal(agentOf([tokens(2000), blocked(1000)]).life.line_t, 2000, 'a hook is no line, in either order');
  assert.equal(agentOf([tokens(3000), start(2000)]).life.line_t, 2000, 'a minimum: the order changes nothing');
});

test('h5: writing is the newest prompt or result once nothing has answered it, while working with no call open (D277)', () => {
  const writing = (events: PaneEvent[], now = 10_000) => viewOf(events, {}, now).recorder?.writing ?? null;
  // The first request: the prompt, and nothing back yet.
  assert.equal(writing([start(1000)]), 1000);
  // A response lands: a call, a file, or the spend's last line answers it.
  assert.equal(writing([start(1000), call(2000, 'Read', 'r')]), null, 'a call is open');
  assert.equal(writing([start(1000), call(2000, 'Read', 'r'), end(3000, 'r')]), 3000, 'the result opens the next request');
  assert.equal(writing([start(1000), call(2000, 'Read', 'r'), end(3000, 'r'), tokens(3000, { to_ms: 4000 })]), null, 'its message landed');
  assert.equal(writing([start(1000), tokens(900, { to_ms: 1200 })]), null, 'to_ms, not t_ms, is where it landed');
  assert.equal(writing([start(1000), tokens(1200, { to_ms: 900 })]), null, 'to_ms clamped up to t_ms, as its spend is');
  assert.equal(writing([start(1000), touch(1500, 'a.ts', 'read')]), null);
  // Equal stamps: answered. A strict `>`, so a result and a line in the same ms open nothing.
  assert.equal(writing([start(1000), tokens(1000)]), null);
  // A sibling call still open, or the hand-back: no `⋯` (the parallel windows of §3.9's probes).
  const parallel = [start(1000), call(2000, 'Read', 'r'), call(2000, 'Read', 's'), end(3000, 'r')];
  assert.equal(writing(parallel), null, 'a sibling is open');
  assert.equal(writing([...parallel, end(3500, 's')]), 3500, 'both back');
  assert.equal(writing([start(1000), tokens(1500), call(2000, 'SubagentHandback', 'h')]), null, 'the report is being written');
  // A sibling's result after the hand-back opened is newer than every answer: only the open hand-back says no.
  assert.equal(writing([start(1000), call(1800, 'Read', 'r'), call(2000, 'SubagentHandback', 'h'), end(2100, 'r')]), null, 'the hand-back counts as open');
  // A call's start answers too. Its end always follows it, so this shows only when the result shares its ms.
  assert.equal(writing([start(1000), call(2000, 'Read', 'r'), end(2000, 'r')]), null, 'answered by the call at 2000');
  // Not working: blocked, stalled, or stopped.
  assert.equal(writing([start(1000), blocked(1500)]), null, 'blocked');
  assert.equal(writing([start(1000)], 1000 + 599_999), 1000, 'quiet under STALLED_MS');
  assert.equal(writing([start(1000)], 1000 + 600_000), null, 'stalled: the state cell speaks');
  assert.equal(writing([start(1000), tokens(1500), stop(2000)]), null, 'a done agent never draws it');
  // An API error is the API's answer: no `⋯` beside ✖ while the agent waits to be retried (run #35, F1).
  const failed = [start(1000), event('agent_error', 1300, { kind: 'rate_limit' })];
  assert.equal(viewOf(failed, {}, 10_000).status.signal, 'error', 'the state cell says it');
  assert.equal(writing(failed), null, 'answered by the error');
  assert.equal(writing([...failed, start(2000)]), 2000, 'a new prompt opens a request again');
  assert.equal(writing([start(1000), stop(2000), end(3000, 'late')]), null, 'nor a stopped one with a late result');
});

test('h5: writing is the same in any order of the same events (D277: two maxima, not one nullable fact)', () => {
  const run = [start(1000), call(2000, 'Read', 'r'), call(2100, 'Bash', 'b'), end(2500, 'r'), touch(2600, 'a.ts', 'edit'), end(3000, 'b'), tokens(3000, { to_ms: 4200 }), call(4200, 'Read', 'q'), end(5000, 'q')];
  const at = (events: PaneEvent[]) => viewOf(events, {}, 10_000).recorder?.writing ?? null;
  const want = at(run);
  assert.equal(want, 5000, 'the fixture ends with a request open');
  const answered = at(run.slice(0, 7));
  assert.equal(answered, null, 'and passes through an answered one');
  for (let seed = 1; seed <= 20; seed += 1) {
    const order = shuffled(run, seed);
    assert.equal(at(order), want, order.map((e) => `${e.type}@${e.t_ms}`).join(' '));
    assert.equal(at(shuffled(run.slice(0, 7), seed)), null);
  }
});

test('the open call is the earliest still open, the hand-back left out', () => {
  const run = [start(1000), call(1500, 'SubagentHandback', 'h'), call(2000, 'Read', 'r'), call(3000, 'Bash', 'b')];
  assert.equal(viewOf(run).recorder?.open, 2000, 'not the hand-back at 1500');
  assert.equal(viewOf([...run, end(3500, 'r')]).recorder?.open, 3000, 'the read ended, so the bash is the earliest');
  assert.equal(viewOf([...run, end(3500, 'r'), end(3600, 'b')]).recorder?.open, null, 'only the hand-back is open');
});

test('the band\'s stop is the stop, and none while live', () => {
  const run = [start(1000), call(2000, 'Read')];
  assert.equal(viewOf(run).recorder?.stop, null);
  assert.equal(viewOf([...run, stop(5000)]).recorder?.stop, 5000);
  // Woken: a stop with activity after it is no stop, though it is still the last one recorded.
  const woken = agentOf([...run, stop(5000), call(6000, 'Bash')]);
  assert.equal(stoppedAt(woken.life), 5000, 'the old stop is still there to be read');
  assert.equal(viewOf([...run, stop(5000), call(6000, 'Bash')]).recorder?.stop, null);
});

test('the band\'s spans are blockSpans\' pairing, oldest first', () => {
  const run = [start(1000), call(2000, 'Bash', 'c'), event('blocked', 3000, { block_id: 'y', subject: 'Write' }), event('blocked', 2500, { block_id: 'x', subject: 'Bash' })];
  assert.deepEqual(viewOf(run).recorder?.spans, [
    { from: 2500, to: null, end: 'open' },
    { from: 3000, to: null, end: 'open' },
  ]);
});
