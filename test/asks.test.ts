// R3-5 (main spec §11.1): `⏸` in the in-session pane and R3's own spool (D317, D318, D319). The held asks fold to
// the facts R1 makes from a settings hook's line; an ask ends at its own call or the agent's next request, never
// another call's end; `spool-r3.jsonl` is the settings hook's own records; and the follower and the dashboard read
// it beside `spool.jsonl`, so a line from each written in the same second both survive, and a session with only
// the plugin shows its `⏸` on the dashboard. The hooks-runtime half is `plugin/tests/asks.test.tsx`.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, realpathSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { askEvents, askKey, ASKS_CAP, hasOpen, NO_ASKS, settled, spoolText, stable, withAsk, type Asks } from '../src/asks.js';
import type { Binding } from '../src/binding.js';
import { BLOCKED_HOLD_MS, Discovery } from '../src/dashboard_rows.js';
import { blockState, derive } from '../src/derive.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { mainBlock } from '../src/derive.js';
import { ASK_TWIN_MS, Ingest } from '../src/ingest.js';
import type { Held } from '../src/pane_r3.js';
import { EMPTY_CARRY, normalize, type PaneEvent } from '../src/normalize.js';
import { ensureDataRoot, SPOOL_FILE, SPOOL_R3_FILE, spoolPaths, spoolRecord } from '../src/spool.js';

const SID = 'aaaaaaaa-0000-4000-8000-000000000005';
const AGENT = 'a16c5fbf1e4addb07';
const T0 = Date.parse('2026-12-15T09:00:00.000Z');

/** One agent's events as the plugin holds them: a spawn and one step. */
function agentEvents(): PaneEvent[] {
  const base = { spec: 'agent-pane-event/0.3' as const, session_id: SID, agent_instance_id: AGENT };
  return [
    { ...base, event_id: 's', t_ms: T0, type: 'agent_spawned', data: { agent: { name: 'code-auditor' }, task_summary: 'audit' } },
    { ...base, event_id: 'd', t_ms: T0 + 100, type: 'token_delta', data: { input: 1, cache_creation: 0, cache_read: 0, output: 1, request_id: 'r1', sent_t: T0 + 10, first_t: T0 + 50 } },
  ];
}

test('an ask ends at its own call, found by tool and input, or at the next request; never at another call', async () => {
  const bash = await askKey('Bash', { command: 'make', timeout: 5 });
  // Key order does not matter: `PermissionRequest`'s `tool_input` and `tool.call`'s fields spell one input.
  assert.equal(await askKey('Bash', { timeout: 5, command: 'make' }), bash);
  assert.notEqual(await askKey('Bash', { command: 'make -j' }), bash);
  assert.notEqual(await askKey('Read', { command: 'make', timeout: 5 }), bash);
  let asks: Asks = withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', bash);
  asks = withAsk(asks, AGENT, T0 + 300, 'Bash', bash);
  assert.ok(hasOpen(asks, AGENT));
  // Another call's end: nothing ends, and the same object comes back (no write).
  const other = await askKey('Read', { file_path: '/x' });
  assert.equal(settled(asks, AGENT, T0 + 400, { kind: 'call', key: other }), asks);
  // The asked call ends the oldest open ask it matches, asked no later than it.
  asks = settled(asks, AGENT, T0 + 400, { kind: 'call', key: bash });
  assert.deepEqual((asks.agents[AGENT] ?? []).map((a) => a.cleared), [T0 + 400, null]);
  // A request ends every open ask asked no later than it, and none asked after.
  asks = withAsk(asks, AGENT, T0 + 900, 'Edit', 'k');
  asks = settled(asks, AGENT, T0 + 500, { kind: 'request' });
  assert.deepEqual((asks.agents[AGENT] ?? []).map((a) => a.cleared), [T0 + 400, T0 + 500, null]);
  // An agent with no asks, and the main thread's, are untouched.
  assert.equal(settled(asks, 'nobody', T0 + 999, { kind: 'request' }), asks);
  assert.equal(stable({ b: [1, { d: 1, c: undefined }], a: 'x' }), '{"a":"x","b":[1,{"d":1}]}');
});

test('past the cap an ask is counted, not held', () => {
  let asks: Asks = NO_ASKS;
  for (let n = 0; n < ASKS_CAP; n += 1) asks = withAsk(asks, null, T0 + n, 'Bash', 'k');
  const over = withAsk(asks, AGENT, T0, 'Bash', 'k');
  assert.equal(over.dropped, 1);
  assert.equal(over.agents[AGENT], undefined);
  // Ended ones make room (run #65): the prompt that stands is held, and nothing is counted lost.
  const ended = settled(asks, null, T0 + 2, { kind: 'request' });
  const held = withAsk(ended, AGENT, T0 + ASKS_CAP, 'Bash', 'k');
  assert.deepEqual([held.dropped, held.agents[AGENT]?.length, held.main.length], [0, 1, ASKS_CAP - 3]);
});

test('run #65: an ask whose time is no time is counted refused, never written', () => {
  for (const t of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.deepEqual(spoolText(withAsk(NO_ASKS, null, t, 'Bash', 'k'), null, SID, new Map()), { text: '', refused: 1 }, String(t));
  }
  assert.equal(spoolText(withAsk(NO_ASKS, null, 1, 'Bash', 'k'), null, SID, new Map()).refused, 0);
});

test('held asks fold to the facts R1 makes from a settings hook\'s line and an answered call', async () => {
  const key = await askKey('Bash', { command: 'make' });
  const open = withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', key);
  // R1: the settings hook's `PermissionRequest`, normalized; the answer is the call's result marked answered.
  const hook = normalize({ event: 'PermissionRequest', t_recv: (T0 + 200) / 1000, payload: { session_id: SID, agent_id: AGENT, tool_name: 'Bash' } }, EMPTY_CARRY).events;
  const r1Open = foldAll(NO_FACTS, [...agentEvents(), ...hook]).instances.get(AGENT);
  const r3Open = foldAll(NO_FACTS, [...agentEvents(), ...askEvents(open, SID)]).instances.get(AGENT);
  assert.ok(r1Open !== undefined && r3Open !== undefined);
  assert.equal(derive(r3Open, T0 + 1000).signal, 'blocked');
  assert.deepEqual(blockState(r3Open).open.map((b) => [b.subject, b.t]), blockState(r1Open).open.map((b) => [b.subject, b.t]));
  // Ended by its call at +700: not blocked, and the wait is the span.
  const ended = settled(open, AGENT, T0 + 700, { kind: 'call', key });
  const r3Ended = foldAll(NO_FACTS, [...agentEvents(), ...askEvents(ended, SID)]).instances.get(AGENT);
  assert.ok(r3Ended !== undefined);
  assert.notEqual(derive(r3Ended, T0 + 1000).signal, 'blocked');
  assert.equal(blockState(r3Ended).waited_ms, 500);
  // Control: the same events with the answer left out are still blocked, so the end above is the answer's.
  assert.equal(derive(foldAll(NO_FACTS, [...agentEvents(), ...askEvents(ended, SID).filter((e) => e.type === 'blocked')]).instances.get(AGENT) as never, T0 + 1000).signal, 'blocked');
});

test('spool-r3\'s text is the settings hook\'s own records, in time order; one refused is counted, not written', () => {
  // Held out of time order (the agent's ask first, the main thread's after it): written in time order.
  let asks: Asks = withAsk(NO_ASKS, AGENT, T0 + 300, 'Bash', 'k');
  asks = withAsk(asks, null, T0 + 100, 'Edit', 'k');
  asks = withAsk(asks, null, T0 + 950, 'Edit', 'k');
  const { text, refused } = spoolText(asks, { t: T0 + 900, reason: 'other' }, SID, new Map([[AGENT, 'code-auditor']]));
  assert.equal(refused, 0);
  const expected = [
    spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: 'Edit' }, T0 + 100),
    spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, agent_id: AGENT, tool_name: 'Bash', agent_type: 'code-auditor' }, T0 + 300),
    spoolRecord({ hook_event_name: 'SessionEnd', session_id: SID, reason: 'other' }, T0 + 900),
    spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: 'Edit' }, T0 + 950),
  ].join('');
  assert.equal(text, expected);
  // A session id that fails the pattern: every line refused, nothing written (D318: checked as if not ours).
  assert.deepEqual(spoolText(asks, null, '../x', new Map()), { text: '', refused: 3 });
});

/** One session's files: its transcript, and both spools under a panes root. */
function session() {
  const dir = realpathSync(tempDir('agent-pane-asks-'));
  const transcript = join(dir, 'p', `${SID}.jsonl`);
  mkdirSync(join(dir, 'p', SID, 'subagents'), { recursive: true });
  writeFileSync(transcript, '');
  const panes = join(dir, 'panes');
  mkdirSync(join(panes, 'data', SID), { recursive: true });
  assert.ok(ensureDataRoot(panes));
  const [hooks, r3] = spoolPaths(panes, SID) as [string, string];
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: true };
  const line = (t: number, agent?: string) => spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: 'Bash', ...(agent === undefined ? {} : { agent_id: agent }) }, t) as string;
  return { dir, panes, binding, hooks, r3, line };
}

test('both spools are read: a settings hook line and an R3 line written in the same second both survive', () => {
  const s = session();
  // The settings hooks' spool in the session's folder; the pane's beside the folders, in the data root (run #48, F2).
  assert.deepEqual([s.hooks, s.r3].map((p) => p.slice(s.panes.length + 1)), [`data/${SID}/${SPOOL_FILE}`, `data/${SID}.${SPOOL_R3_FILE}`]);
  appendFileSync(s.hooks, s.line(T0 + 100, AGENT));
  writeFileSync(s.r3, s.line(T0 + 400, 'a2222222222222222'));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  const records = ingest.poll().records.filter((r) => 'event' in r && r.event === 'PermissionRequest');
  assert.equal(records.length, 2);
  // Control: given only the settings hooks' spool, as before R3-5, the R3 line is not read.
  assert.equal(new Ingest(s.binding, s.hooks).poll().records.filter((r) => 'event' in r && r.event === 'PermissionRequest').length, 1);
});

test('a call-started line in the main transcript closes the prompt it answers; each file\'s restart drops its own half (DB-138)', () => {
  const s = session();
  appendFileSync(s.hooks, s.line(T0 + 100));
  const begin = (name: string) => `${JSON.stringify({ type: 'call-started', sessionId: SID, timestamp: new Date(T0 + 5_000).toISOString(), toolUseId: 'toolu_1', name, input: {} })}\n`;
  const ingest = new Ingest(s.binding, s.hooks);
  ingest.poll();
  assert.deepEqual([...ingest.mainThread.tools.values()], ['Bash']);
  assert.equal(mainBlock(ingest.mainThread), T0 + 100, 'standing');
  appendFileSync(s.binding.transcript, begin('Write'));
  ingest.poll();
  assert.equal(mainBlock(ingest.mainThread), T0 + 100, 'control: another tool\'s start');
  appendFileSync(s.binding.transcript, begin('Bash'));
  ingest.poll();
  assert.equal(mainBlock(ingest.mainThread), null, 'the Yes');
  assert.deepEqual(ingest.mainThread.results, [], 'and no result yet');
  assert.equal(ingest.mainThread.starts.length, 2);
  writeFileSync(s.binding.transcript, '');
  ingest.poll();
  assert.deepEqual([ingest.mainThread.starts, [...ingest.mainThread.tools]], [[], []], 'a transcript that starts over');
});

test('R3 putting a line before one already read restarts every spool: the settings hook\'s lines are read again, not lost', () => {
  const s = session();
  // Far enough apart to be three questions, not one recorded twice.
  appendFileSync(s.hooks, s.line(T0 + 1000));
  writeFileSync(s.r3, s.line(T0 + 5000));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  ingest.poll();
  assert.deepEqual(ingest.mainThread.blocks, [T0 + 1000, T0 + 5000]);
  // R3's whole-file write, as a new file put in place; it writes the agents' asks before the main thread's.
  const next = join(s.dir, 'next.jsonl');
  writeFileSync(next, s.line(T0 + 9000) + s.line(T0 + 5000));
  renameSync(next, s.r3);
  ingest.poll();
  assert.deepEqual([...ingest.mainThread.blocks].sort(), [T0 + 1000, T0 + 5000, T0 + 9000]);
});

const asksOf = (ingest: Ingest) => ingest.poll().records.filter((r) => 'event' in r && r.event === 'PermissionRequest').map((r) => Math.round((r as { t_recv: number }).t_recv * 1000));

test('ship run #58: with the hooks and the plugin both installed, a question both record is one prompt, so a Yes clears BLOCKED', () => {
  const s = session();
  appendFileSync(s.hooks, s.line(T0 + 108));
  writeFileSync(s.r3, s.line(T0 + 100));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  assert.deepEqual(asksOf(ingest), [T0 + 108]);
  assert.deepEqual(ingest.mainThread.blocks, [T0 + 108]);
  appendFileSync(s.binding.transcript, `${JSON.stringify({ type: 'call-started', sessionId: SID, timestamp: new Date(T0 + 5_000).toISOString(), toolUseId: 'toolu_1', name: 'Bash', input: {} })}\n`);
  ingest.poll();
  // Control, the code before: the start closed one copy and the other stood until the approved command returned.
  assert.equal(mainBlock(ingest.mainThread), null);
});

test('ship run #58: what is not one question recorded twice stays two', () => {
  const both = (hooks: string, r3: string) => {
    const s = session();
    writeFileSync(s.hooks, hooks);
    writeFileSync(s.r3, r3);
    return asksOf(new Ingest(s.binding, spoolPaths(s.panes, SID))).length;
  };
  const s = session();
  const write = (t: number) => spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: 'Write' }, t) as string;
  assert.equal(both(s.line(T0) + s.line(T0 + 5), ''), 2, 'two lines of one spool');
  assert.equal(both(s.line(T0) + s.line(T0), ''), 2, 'even at one instant');
  assert.equal(both(s.line(T0) + s.line(T0 + 5), s.line(T0 + 1) + s.line(T0 + 6)), 2, 'two questions, each recorded twice');
  assert.equal(both(s.line(T0), s.line(T0 + ASK_TWIN_MS)), 1, 'at the limit');
  assert.equal(both(s.line(T0), s.line(T0 + ASK_TWIN_MS + 1)), 2, 'past it');
  assert.equal(both(s.line(T0), write(T0 + 5)), 2, 'another tool');
  assert.equal(both(s.line(T0, AGENT), s.line(T0 + 5)), 2, 'another asker');
});

test('ship run #58: a question keeps the time it was first read under when the plugin rewrites its file, so a subagent never holds it twice', () => {
  const s = session();
  writeFileSync(s.r3, s.line(T0 + 100, AGENT));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  assert.deepEqual(asksOf(ingest), [T0 + 100], 'the plugin\'s copy, read first');
  appendFileSync(s.hooks, s.line(T0 + 108, AGENT));
  assert.deepEqual(asksOf(ingest), [], 'the hook\'s copy adds nothing');
  const next = join(s.dir, 'next.jsonl');
  writeFileSync(next, s.line(T0 + 100, AGENT) + s.line(T0 + 9000, AGENT));
  renameSync(next, s.r3);
  assert.deepEqual(asksOf(ingest), [T0 + 9000], 'added at the end, it comes alone');
  // Answered: the plugin leaves it out of its file, and the hook's copy still holds it: read again, under the same time.
  writeFileSync(next, s.line(T0 + 9000, AGENT));
  renameSync(next, s.r3);
  assert.deepEqual(asksOf(ingest).sort(), [T0 + 100, T0 + 9000]);
});

const endLine = (t: number, reason = 'other') => spoolRecord({ hook_event_name: 'SessionEnd', session_id: SID, reason }, t) as string;
const endsOf = (records: readonly object[]) => records.filter((r) => 'event' in r && r.event === 'SessionEnd').length;

test('while a view catches up, a prompt\'s time moves its clock as a transcript line\'s does', () => {
  // Control (mutant "a hook line is no source time").
  const s = session();
  const go = `${JSON.stringify({ type: 'user', timestamp: new Date(T0).toISOString(), message: { content: 'go' } })}\n`;
  writeFileSync(s.binding.transcript, go);
  const first = s.line(T0 + 5000);
  appendFileSync(s.hooks, first + s.line(T0 + 60_000));
  const ingest = new Ingest(s.binding, s.hooks);
  // Room for the transcript and the first prompt, not the second.
  assert.equal(ingest.poll(Buffer.byteLength(go + first) + 10).more, true);
  assert.equal(ingest.now(T0 + 9_000_000_000), T0 + 5000);
});

test('run #68: the line a plugin turned off leaves ends no session; any other end does', () => {
  for (const [reason, ends] of [['unload', 0], ['other', 1]] as const) {
    const s = session();
    writeFileSync(s.r3, endLine(T0 + 900, reason));
    const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
    assert.equal(endsOf(ingest.poll().records), ends, reason);
    assert.equal(ingest.mainThread.ended, ends === 0 ? null : T0 + 900, reason);
  }
});

test('run #68: the pane\'s end silences no question of the hooks\' own; their end, or none asked, lets it through', () => {
  const s = session();
  writeFileSync(s.r3, endLine(T0 + 980));
  appendFileSync(s.hooks, s.line(T0 + 100));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  assert.equal(endsOf(ingest.poll().records), 0);
  assert.equal(ingest.mainThread.ended, null);
  assert.equal(mainBlock(ingest.mainThread), T0 + 100, 'still waiting');
  // The hooks record their own end: it counts, and the pane's, held till then, comes with it.
  appendFileSync(s.hooks, endLine(T0 + 950));
  ingest.poll();
  assert.equal(ingest.mainThread.ended, T0 + 980, 'the later of the two');
  // A pane that starts its file over takes back an end it had left there.
  const again = session();
  writeFileSync(again.r3, endLine(T0 + 900));
  appendFileSync(again.hooks, again.line(T0 + 100));
  const other = new Ingest(again.binding, spoolPaths(again.panes, SID));
  other.poll();
  const next = join(again.dir, 'next.jsonl');
  writeFileSync(next, '');
  renameSync(next, again.r3);
  other.poll();
  appendFileSync(again.hooks, endLine(T0 + 950));
  assert.equal(endsOf(other.poll().records), 1, 'the hooks\' alone');
});

test('run #68: a pane whose file ends on a SessionEnd is not there to record: turned off, or left by an earlier run', () => {
  const s = session();
  const now = Date.now();
  const projects = join(s.dir, 'p');
  mkdirSync(join(projects, '-w', SID, 'subagents'), { recursive: true });
  writeFileSync(join(projects, '-w', `${SID}.jsonl`), `${JSON.stringify({ type: 'user', timestamp: new Date(now).toISOString(), message: { content: 'go' } })}\n`);
  const paneSpool = () => new Discovery(projects, s.panes).run(now, 60 * 60_000).find((f) => f.id === SID)?.paneSpool;
  assert.equal(paneSpool(), false, 'no file');
  writeFileSync(s.r3, '');
  assert.equal(paneSpool(), true, 'a pane with nothing asked');
  writeFileSync(s.r3, s.line(now - 9000) + endLine(now - 5000, 'unload'));
  assert.equal(paneSpool(), false, 'turned off');
  writeFileSync(s.r3, endLine(now - 5000) + s.line(now - 1000));
  assert.equal(paneSpool(), true, 'back, and asking');
});

test('the dashboard finds a plugin-only session\'s ⏸; a SessionEnd ends the prompts of its own spool only (run #48, A3/B14)', () => {
  const s = session();
  const now = Date.now();
  const projects = join(s.dir, 'p');
  // The projects root holds slug folders: put the session under one.
  mkdirSync(join(projects, '-w', SID, 'subagents'), { recursive: true });
  writeFileSync(join(projects, '-w', `${SID}.jsonl`), `${JSON.stringify({ type: 'user', timestamp: new Date(now - 60_000).toISOString(), message: { content: 'go' } })}\n`);
  utimesSync(join(projects, '-w', `${SID}.jsonl`), (now - 60_000) / 1000, (now - 60_000) / 1000);
  writeFileSync(s.r3, s.line(now - 30_000, AGENT));
  const found = new Discovery(projects, s.panes).run(now, 60 * 60_000).find((f) => f.id === SID);
  assert.deepEqual(found?.prompts.map((p) => [p.t, p.agent]), [[now - 30_000, AGENT]]);
  assert.deepEqual(found?.spools, spoolPaths(s.panes, SID));
  const prompts = () => new Discovery(projects, s.panes).run(now, 60 * 60_000).find((f) => f.id === SID)?.prompts.map((p) => p.t);
  // A `SessionEnd` in the settings hooks' spool does not end the pane's prompt, and the pane's does not end theirs.
  const end = (t: number) => spoolRecord({ hook_event_name: 'SessionEnd', session_id: SID, reason: 'other' }, t) as string;
  appendFileSync(s.hooks, s.line(now - 40_000) + end(now - 10_000));
  assert.deepEqual(prompts(), [now - 30_000]);
  writeFileSync(s.r3, s.line(now - 30_000, AGENT) + end(now - 5_000));
  writeFileSync(s.hooks, s.line(now - 20_000));
  assert.deepEqual(prompts(), [now - 20_000]);
  assert.ok(BLOCKED_HOLD_MS > 40_000);
});

test('D319: a caught-up agent\'s ask is folded with its transcript\'s events; an ask for an agent not drawn makes no agent', async () => {
  const { heldEvents } = await import('../src/pane_r3.js');
  let asks: Asks = withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', 'k');
  asks = withAsk(asks, 'a9999999999999999', T0 + 200, 'Bash', 'k');
  const held = {
    roster: { ids: [], faults: 0 },
    logs: new Map([[AGENT, { carry: null, events: agentEvents() }]]),
    transcripts: { agents: { [AGENT]: { name: 'code-auditor', mtimeMs: T0, over: false } }, refused: 0, unread: 0 },
    asks: { ...asks, spool: 'written' as const, unwritten: 0 },
  };
  const facts = foldAll(NO_FACTS, heldEvents(held));
  assert.deepEqual([...facts.instances.keys()], [AGENT]);
  assert.equal(derive(facts.instances.get(AGENT) as never, T0 + 1000).signal, 'blocked');
  // Control: without the asks, the same agent is not blocked.
  assert.notEqual(derive(foldAll(NO_FACTS, heldEvents({ ...held, asks: null })).instances.get(AGENT) as never, T0 + 1000).signal, 'blocked');
});

test('the view line says what the asks could not record: a refused or full spool, asks past the cap', async () => {
  const { heldNotices } = await import('../src/pane_r3.js');
  const base = { roster: { ids: [], faults: 0 }, logs: new Map(), transcripts: { agents: {}, refused: 0, unread: 0 } };
  const said = (asks: NonNullable<Held['asks']>) => heldNotices({ ...base, asks }).map((n) => n.text);
  assert.deepEqual(said({ ...NO_ASKS, spool: 'written', unwritten: 0 }), []);
  assert.deepEqual(said({ ...NO_ASKS, spool: 'refused', unwritten: 0 }), ['agent-pane in a shell may miss these prompts: spool-r3 refused']);
  assert.deepEqual(said({ ...NO_ASKS, spool: 'over', unwritten: 0 }), ['agent-pane in a shell may miss these prompts: spool-r3 full']);
  assert.deepEqual(said({ ...NO_ASKS, dropped: 2, spool: 'written', unwritten: 1 }), ['3 asks not recorded']);
  assert.deepEqual(said({ ...NO_ASKS, spool: 'no-data', unwritten: 0 }), ['prompts show here only, until agent-pane runs in a shell']);
  // With the plugin alone that is no fault, so no warning mark (run #65); a write that failed is one.
  const kinds = (spool: string) => heldNotices({ ...base, asks: { ...NO_ASKS, spool, unwritten: 0 } as never }).map((n) => n.kind);
  assert.deepEqual([kinds('no-data'), kinds('failed')], [['hooks'], ['drift']]);
  assert.deepEqual(said({ ...NO_ASKS, spool: 'failed', unwritten: 0 }), ['agent-pane in a shell may miss these prompts: the write failed']);
  // A lost ask is said apart, first, and never as `not recorded` (run #48, P4).
  assert.deepEqual(said({ ...NO_ASKS, spool: 'written', unwritten: 0, lost: 1 } as never), ['1 ask lost']);
  assert.deepEqual(heldNotices({ ...base, asks: null }).map((n) => n.text), ['asks could not be read']);
});

test('run #48 F9: an agent id that names a member of Object.prototype is an agent like any other', () => {
  for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    let asks: Asks = withAsk(NO_ASKS, id, T0 + 1, 'Bash', 'k');
    assert.ok(hasOpen(asks, id), id);
    asks = settled(asks, id, T0 + 2, { kind: 'request' });
    assert.equal(hasOpen(asks, id), false, id);
    assert.equal(spoolText(withAsk(NO_ASKS, id, T0 + 1, 'Bash', 'k'), null, SID, new Map()).refused, 0, id);
  }
});

test('run #48 P6: the spool holds open asks only; an ended one leaves it, the main thread\'s too', () => {
  let asks: Asks = withAsk(NO_ASKS, AGENT, T0 + 100, 'Bash', 'a');
  asks = withAsk(asks, null, T0 + 200, 'Edit', 'm');
  const lines = (a: Asks) => spoolText(a, null, SID, new Map()).text.split('\n').filter((l) => l !== '').map((l) => (JSON.parse(l) as { payload: { agent_id?: string } }).payload.agent_id ?? null);
  assert.deepEqual(lines(asks), [AGENT, null]);
  asks = settled(asks, AGENT, T0 + 300, { kind: 'call', key: 'a' });
  assert.deepEqual(lines(asks), [null]);
  // The main thread's asks end by its own call or request (`null`).
  asks = settled(asks, null, T0 + 400, { kind: 'request' });
  assert.deepEqual(lines(asks), []);
  // Control: an agent's request does not end the main thread's.
  const kept = settled(withAsk(NO_ASKS, null, T0 + 1, 'Bash', 'm'), AGENT, T0 + 2, { kind: 'request' });
  assert.deepEqual(lines(kept), [null]);
});

test('an answer in the ask\'s own millisecond is dated one on, so the fold pairs it and the ⏸ ends', () => {
  const asks = settled(withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', 'k'), AGENT, T0 + 200, { kind: 'request' });
  const facts = foldAll(NO_FACTS, [...agentEvents(), ...askEvents(asks, SID)]).instances.get(AGENT);
  assert.ok(facts !== undefined);
  assert.notEqual(derive(facts, T0 + 1000).signal, 'blocked');
});

test('run #48 F4: a rewrite that keeps the inode and grows, with its start changed, restarts the follower\'s read', () => {
  const s = session();
  writeFileSync(s.r3, s.line(T0 + 300, AGENT));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  ingest.poll();
  assert.deepEqual(ingest.mainThread.blocks, []);
  // In place (same inode): an earlier ask put first, the file longer. An append-only reader reads shifted bytes.
  writeFileSync(s.r3, s.line(T0 + 100) + s.line(T0 + 300, AGENT));
  const read = ingest.poll();
  assert.deepEqual(ingest.mainThread.blocks, [T0 + 100]);
  assert.ok(read.records.some((r) => 'event' in r && r.event === 'PermissionRequest' && (r.payload as { agent_id?: string }).agent_id === undefined));
});

test('run #60: a tool name longer than either writer keeps is still one tool: one prompt, and a Yes clears it', () => {
  const tool = `mcp__${'server'.repeat(12)}__${'t'.repeat(54)}`;
  assert.ok(tool.length > 128, 'past both cuts: the plugin keeps 120, a settings hook 128');
  for (const name of [tool, tool.slice(0, 124)]) {
    const payload = (kept: string) => ({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: kept });
    const plugin = withAsk(NO_ASKS, null, T0 + 100, name, 'key').main[0]?.tool as string;
    for (const spools of ['both', 'hooks', 'plugin']) {
      const s = session();
      if (spools !== 'plugin') writeFileSync(s.hooks, spoolRecord(payload(name), T0 + 108) as string);
      if (spools !== 'hooks') writeFileSync(s.r3, spoolRecord(payload(plugin), T0 + 100) as string);
      const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
      ingest.poll();
      assert.equal(ingest.mainThread.blocks.length, 1, `${spools}: one prompt`);
      assert.notEqual(mainBlock(ingest.mainThread), null, `${spools}: it stands`);
      appendFileSync(s.binding.transcript, `${JSON.stringify({ type: 'call-started', sessionId: SID, timestamp: new Date(T0 + 5_000).toISOString(), toolUseId: 'toolu_1', name, input: {} })}\n`);
      ingest.poll();
      assert.equal(mainBlock(ingest.mainThread), null, `${spools}: the start closes it`);
    }
  }
});

test('run #65: a second question, raised after the first was answered with no read between, is read', () => {
  const s = session();
  writeFileSync(s.r3, s.line(T0 + 100));
  const ingest = new Ingest(s.binding, spoolPaths(s.panes, SID));
  ingest.poll();
  assert.deepEqual(ingest.mainThread.blocks, [T0 + 100]);
  writeFileSync(s.r3, s.line(T0 + 9900)); // Answered and asked again: the same length, and far enough apart to be two.
  ingest.poll();
  assert.deepEqual(ingest.mainThread.blocks, [T0 + 9900]);
});
