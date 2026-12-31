// R3-5 (main spec §11.1): `⏸` in the in-session pane (D319). The held asks fold to the facts R1 makes from a settings
// hook's line; an ask ends at its own call or the agent's next request, never another call's end. And the follower's
// reading of the hooks' own spool. The hooks-runtime half is `plugin/tests/asks.test.tsx`.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { allSettled, askEvents, askKey, ASKS_CAP, hasOpen, NO_ASKS, settled, stable, withAsk, type Asks } from '../src/asks.js';
import type { Binding } from '../src/binding.js';
import { blockState, derive } from '../src/derive.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { mainBlock } from '../src/derive.js';
import { Ingest } from '../src/ingest.js';
import type { Held } from '../src/pane_r3.js';
import { EMPTY_CARRY, normalize, type PaneEvent } from '../src/normalize.js';
import { spoolPath, spoolRecord } from '../src/spool.js';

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
  // An agent with no asks is untouched.
  assert.equal(settled(asks, 'nobody', T0 + 999, { kind: 'request' }), asks);
  assert.equal(stable({ b: [1, { d: 1, c: undefined }], a: 'x' }), '{"a":"x","b":[1,{"d":1}]}');
});

test('past the cap an ask is counted, not held', () => {
  let asks: Asks = NO_ASKS;
  for (let n = 0; n < ASKS_CAP; n += 1) asks = withAsk(asks, 'other', T0 + n, 'Bash', 'k');
  const over = withAsk(asks, AGENT, T0, 'Bash', 'k');
  assert.equal(over.dropped, 1);
  assert.equal(over.agents[AGENT], undefined);
  // Ended ones make room (run #65): the prompt that stands is held, and nothing is counted lost.
  const ended = settled(asks, 'other', T0 + 2, { kind: 'request' });
  const held = withAsk(ended, AGENT, T0 + ASKS_CAP, 'Bash', 'k');
  assert.deepEqual([held.dropped, held.agents[AGENT]?.length, held.agents['other']?.length], [0, 1, ASKS_CAP - 3]);
});

test('run #69: turning the plugin off ends every open ask, none before it was asked, and moves no ask already ended', () => {
  let asks: Asks = settled(withAsk(NO_ASKS, AGENT, T0 + 100, 'Bash', 'k'), AGENT, T0 + 200, { kind: 'request' });
  asks = withAsk(withAsk(asks, AGENT, T0 + 300, 'Bash', 'k'), 'other', T0 + 900, 'Bash', 'k');
  const off = allSettled(asks, T0 + 500);
  assert.deepEqual([AGENT, 'other'].map((id) => off.agents[id]?.map((a) => a.cleared)), [[T0 + 200, T0 + 500], [T0 + 900]]);
  assert.deepEqual([hasOpen(asks, AGENT), hasOpen(off, AGENT), hasOpen(off, 'other')], [true, false, false]);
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

/** One session's files: its transcript, and its spool under a panes root. */
function session() {
  const dir = realpathSync(tempDir('agent-pane-asks-'));
  const transcript = join(dir, 'p', `${SID}.jsonl`);
  mkdirSync(join(dir, 'p', SID, 'subagents'), { recursive: true });
  writeFileSync(transcript, '');
  const panes = join(dir, 'panes');
  mkdirSync(join(panes, 'data', SID), { recursive: true });
  const hooks = spoolPath(panes, SID) as string;
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: true };
  const line = (t: number, agent?: string) => spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: 'Bash', ...(agent === undefined ? {} : { agent_id: agent }) }, t) as string;
  return { binding, hooks, line };
}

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

test('lens run #90: a call-started line with JSON spaced from its key still closes the prompt it answers', () => {
  // Control (old code): matched on the compact spelling, the Yes was never read and the prompt stood.
  const s = session();
  appendFileSync(s.hooks, s.line(T0 + 100));
  const line = JSON.stringify({ type: 'call-started', sessionId: SID, timestamp: new Date(T0 + 5_000).toISOString(), toolUseId: 'toolu_1', name: 'Bash', input: {} });
  const spaced = line.replace(/":/g, '": ').replace(/,"/g, ', "');
  assert.ok(spaced.includes('"type": "call-started"'));
  const ingest = new Ingest(s.binding, s.hooks);
  ingest.poll();
  assert.equal(mainBlock(ingest.mainThread), T0 + 100, 'standing');
  appendFileSync(s.binding.transcript, `${spaced}\n`);
  ingest.poll();
  assert.equal(mainBlock(ingest.mainThread), null, 'the Yes');
});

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

test('D319: a caught-up agent\'s ask is folded with its transcript\'s events; an ask for an agent not drawn makes no agent', async () => {
  const { heldEvents } = await import('../src/pane_r3.js');
  let asks: Asks = withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', 'k');
  asks = withAsk(asks, 'a9999999999999999', T0 + 200, 'Bash', 'k');
  const held = {
    roster: { ids: [], faults: 0 },
    logs: new Map([[AGENT, { carry: null, events: agentEvents() }]]),
    transcripts: { agents: { [AGENT]: { name: 'code-auditor', mtimeMs: T0, over: false, skipped: 0, lost: 0, stopped: {} } }, refused: 0, unread: 0 },
    asks,
  };
  const facts = foldAll(NO_FACTS, heldEvents(held));
  assert.deepEqual([...facts.instances.keys()], [AGENT]);
  assert.equal(derive(facts.instances.get(AGENT) as never, T0 + 1000).signal, 'blocked');
  // Control: without the asks, the same agent is not blocked.
  assert.notEqual(derive(foldAll(NO_FACTS, heldEvents({ ...held, asks: null })).instances.get(AGENT) as never, T0 + 1000).signal, 'blocked');
});

test('the view line says how many asks were lost, past the cap or not held, never as `not recorded` (run #48, P4)', async () => {
  const { heldNotices } = await import('../src/pane_r3.js');
  const base = { roster: { ids: [], faults: 0 }, logs: new Map(), transcripts: { agents: {}, refused: 0, unread: 0 } };
  const said = (asks: Held['asks']) => heldNotices({ ...base, ...(asks === undefined ? {} : { asks }) }).map((n) => n.text);
  assert.deepEqual(said(NO_ASKS), []);
  assert.deepEqual(said({ ...NO_ASKS, lost: 1 }), ['1 ask lost']);
  assert.deepEqual(said({ ...NO_ASKS, dropped: 2, lost: 1 }), ['3 asks lost']);
  assert.deepEqual(said(null), ['asks could not be read']);
});

test('run #48 F9: an agent id that names a member of Object.prototype is an agent like any other', () => {
  for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    let asks: Asks = withAsk(NO_ASKS, id, T0 + 1, 'Bash', 'k');
    assert.ok(hasOpen(asks, id), id);
    asks = settled(asks, id, T0 + 2, { kind: 'request' });
    assert.equal(hasOpen(asks, id), false, id);
  }
});

test('an answer in the ask\'s own millisecond is dated one on, so the fold pairs it and the ⏸ ends', () => {
  const asks = settled(withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', 'k'), AGENT, T0 + 200, { kind: 'request' });
  const facts = foldAll(NO_FACTS, [...agentEvents(), ...askEvents(asks, SID)]).instances.get(AGENT);
  assert.ok(facts !== undefined);
  assert.notEqual(derive(facts, T0 + 1000).signal, 'blocked');
});

test('run #60: a tool name longer than the hook keeps is still one tool: a Yes clears its prompt', () => {
  const name = `mcp__${'server'.repeat(12)}__${'t'.repeat(54)}`;
  assert.ok(name.length > 128, 'past the hook\'s cut');
  const s = session();
  writeFileSync(s.hooks, spoolRecord({ hook_event_name: 'PermissionRequest', session_id: SID, tool_name: name }, T0 + 108) as string);
  const ingest = new Ingest(s.binding, s.hooks);
  ingest.poll();
  assert.equal(mainBlock(ingest.mainThread), T0 + 108, 'it stands');
  appendFileSync(s.binding.transcript, `${JSON.stringify({ type: 'call-started', sessionId: SID, timestamp: new Date(T0 + 5_000).toISOString(), toolUseId: 'toolu_1', name, input: {} })}\n`);
  ingest.poll();
  assert.equal(mainBlock(ingest.mainThread), null, 'the start closes it');
});

test('ship run #70: a call ends its ask though the clock stepped back between them; a request does not', () => {
  const asks: Asks = withAsk(NO_ASKS, AGENT, T0 + 200, 'Bash', 'k');
  const done = settled(asks, AGENT, T0 + 100, { kind: 'call', key: 'k' });
  assert.deepEqual((done.agents[AGENT] ?? []).map((a) => a.cleared), [T0 + 200], 'never ended before it was asked');
  assert.equal(settled(asks, AGENT, T0 + 100, { kind: 'request' }), asks);
});
