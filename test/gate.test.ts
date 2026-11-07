import assert from 'node:assert/strict';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Binding } from '../src/binding.js';
import { viewNow } from '../src/clock.js';
import { faultsOf, ShapeGate } from '../src/gate.js';
import { Ingest, type LineRecord } from '../src/ingest.js';

const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT = 'a16c5fbf1e4addb06';
const T0 = Date.parse('2026-11-06T00:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();

const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 };
const user = (uuid: string, ms = 0, extra = {}) => ({
  type: 'user',
  uuid,
  timestamp: at(ms),
  version: '2.1.316',
  message: { content: 'go' },
  ...extra,
});
const assistant = (uuid: string, message: object = { id: 'm1', usage, content: [] }, ms = 0) => ({
  type: 'assistant',
  uuid,
  timestamp: at(ms),
  version: '2.1.316',
  message,
});
const without = (doc: object, key: string) => Object.fromEntries(Object.entries(doc).filter(([k]) => k !== key));
const faults = (doc: object) => [...faultsOf(doc as Record<string, unknown>)];

test('a healthy line has no fault, and each needed field stops its own source', () => {
  assert.deepEqual(faults(user('u')), []);
  assert.deepEqual(faults(assistant('a')), []);
  assert.deepEqual(faults(without(user('u'), 'timestamp')), ['lines']);
  assert.deepEqual(faults(user('u', 0, { timestamp: 'not a time' })), ['lines']);
  assert.deepEqual(faults(without(user('u'), 'uuid')), ['lines']);
  assert.deepEqual(faults(assistant('a', { usage, content: [] })), ['tokens']);
  assert.deepEqual(faults(assistant('a', { id: 'm', content: [] })), ['tokens']);
  for (const key of Object.keys(usage)) {
    assert.deepEqual(faults(assistant('a', { id: 'm', usage: without(usage, key) })), ['tokens'], key);
  }
  const tools = (block: object) => faults(user('u', 0, { message: { content: [block] } }));
  assert.deepEqual(tools({ type: 'tool_use', name: 'Read' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_use', id: 't' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_use', id: 't', name: 'Read' }), []);
  assert.deepEqual(tools({ type: 'tool_result' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_result', tool_use_id: 't' }), []);
});

test('the gate holds back a line no event could come from, and passes the rest', () => {
  const gate = new ShapeGate();
  assert.equal(gate.admit(user('u')), true);
  assert.equal(gate.admit({ type: 'api-request-blob' }), false, 'normalize reads no other type');
  assert.equal(gate.admit(assistant('a', { content: [] })), true, 'its tool calls still count');
  assert.deepEqual([...gate.stopped], ['tokens']);
  assert.equal(gate.admit(without(user('u'), 'timestamp')), false);
  assert.equal(gate.admit(undefined), false);
  assert.deepEqual(gate.version, '2.1.316');
  assert.equal(gate.lost, false);
});

test('a version that fails its pattern is never kept', () => {
  const gate = new ShapeGate();
  gate.admit(user('u', 0, { version: '\u001b[31m9.9.9' }));
  assert.equal(gate.version, 'unknown');
  gate.admit(user('u', 0, { version: '2.1.316' }));
  gate.admit(user('u', 0, { version: '2.1.316 evil' }));
  assert.equal(gate.version, '2.1.316');
});

test('now follows the wall clock live and the capped source time in replay (D111)', () => {
  const input = { wallMs: 9000, newestLineMs: 5000, newestFileMs: 4000 };
  assert.equal(viewNow({ ...input, caughtUp: true }), 9000);
  assert.equal(viewNow({ ...input, caughtUp: false }), 4000, 'a future line is capped by the mtime');
  assert.equal(viewNow({ ...input, newestFileMs: 6000, caughtUp: false }), 5000);
});

function session() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'agent-pane-gate-')));
  const transcript = join(root, `${SID}.jsonl`);
  const folder = join(root, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: true };
  const file = join(folder, `agent-${AGENT}.jsonl`);
  const write = (path: string, docs: unknown[]) =>
    appendFileSync(path, docs.map((d) => `${typeof d === 'string' ? d : JSON.stringify(d)}\n`).join(''));
  return {
    root,
    folder,
    binding,
    file,
    agent: (...docs: unknown[]) => write(file, docs),
    main: (...docs: unknown[]) => write(transcript, docs),
    meta: (doc: object, seconds = T0 / 1000) => {
      const path = join(folder, `agent-${AGENT}.meta.json`);
      writeFileSync(path, JSON.stringify(doc));
      utimesSync(path, seconds, seconds);
    },
    ingest: () => new Ingest(binding),
  };
}

const said = (ingest: Ingest, now = T0) => ingest.notices(now).map((n) => `${n.kind}: ${n.text}`);
const call = (id: string) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Agent' }] } });
const answer = (id: string, is_error = false) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] },
});

test('a healthy session says nothing', () => {
  const s = session();
  s.main(user('m'), call('c1'), answer('c1'));
  s.agent(user('u'), assistant('a'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
  assert.deepEqual(ingest.health, { tokens: true, skipped: new Map() });
});

test('usage renamed stops the meter and names the version, and the lines still pass', () => {
  const s = session();
  s.agent(user('u'), assistant('a', { id: 'm1', usageX: usage, content: [] }));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 2);
  assert.deepEqual(said(ingest), ['source: token meter unavailable for Claude Code 2.1.316']);
  assert.equal(ingest.health.tokens, false);
});

test('every line renamed reads as a stopped source, not a skip count', () => {
  const s = session();
  s.agent(...Array.from({ length: 3 }, (_, i) => ({ kind: 'user', uuid: `u${i}`, version: '2.1.316' })));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: transcript lines unavailable for Claude Code 2.1.316']);
  assert.deepEqual(ingest.health, { tokens: false, skipped: new Map() });
});

test('every timestamp renamed holds every line back and stops the source', () => {
  const s = session();
  s.agent(without(user('u1'), 'timestamp'), without(user('u2'), 'timestamp'));
  const ingest = s.ingest();
  assert.deepEqual(ingest.poll().records, []);
  assert.deepEqual(said(ingest), [
    'source: transcript lines unavailable for Claude Code 2.1.316',
    'skipped: 2 records skipped',
  ]);
  assert.equal(ingest.health.tokens, false);
});

test('tool fields renamed stop tool calls alone', () => {
  const s = session();
  s.agent(user('u'), assistant('a', { id: 'm', usage, content: [{ type: 'tool_use', id: 't' }] }));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: tool calls unavailable for Claude Code 2.1.316']);
  assert.equal(ingest.health.tokens, true);
});

test('a skipped line raises health.skipped and a count, and a refused file its own', () => {
  const s = session();
  s.agent('{broken', user('u'));
  writeFileSync(join(s.folder, 'agent-bad.name!.jsonl'), '');
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(ingest.health, { tokens: true, skipped: new Map([[AGENT, 1]]) });
  assert.deepEqual(said(ingest), ['skipped: 1 records skipped', 'file: 1 files refused']);
});

test('lines that are all garbage are a lost source too', () => {
  const s = session();
  s.agent('{broken', '{also');
  const ingest = s.ingest();
  ingest.poll();
  assert.ok(said(ingest).includes('source: transcript lines unavailable for Claude Code unknown'));
});

test('a successful Agent call with no agent file is a lost source; renamed subagents/ raises it', () => {
  const s = session();
  s.main(user('m'), call('c1'), answer('c1'));
  s.agent(user('u'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
  renameSync(s.folder, `${s.folder}-moved`);
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: agent files unavailable for Claude Code 2.1.316']);
});

test('a failed Agent call promises no file, and neither does one with no result yet', () => {
  const failed = session();
  failed.main(user('m'), call('c1'), answer('c1', true));
  const a = failed.ingest();
  a.poll();
  assert.deepEqual(said(a), []);

  const pending = session();
  pending.main(user('m'), call('c1'));
  const b = pending.ingest();
  b.poll();
  assert.deepEqual(said(b), []);
});

test('a result for some other tool is not an Agent call', () => {
  const s = session();
  s.main(user('m'), { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c1', name: 'Read' }] } }, answer('c1'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

const handbackAt = (uuid: string, ms: number) =>
  assistant(uuid, { id: uuid, usage, content: [{ type: 'tool_use', id: `h${uuid}`, name: 'SubagentHandback' }] }, ms);

test('a handback with no finished flag says so only after the wait, and a flag clears it', () => {
  const s = session();
  s.agent(user('u'), handback('a', 1000));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 6000), []);
  assert.deepEqual(said(ingest, T0 + 6001), ['source: finished flag unavailable for Claude Code 2.1.316']);
  s.meta({ agentType: 'x', finished: true });
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 60_000), []);
  s.meta({ agentType: 'x' }, T0 / 1000 + 1);
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 60_000), [], 'a wake clears the flag, and the version still writes it');
});

test('no handback, no flag notice: a running agent says nothing', () => {
  const s = session();
  s.agent(user('u'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 3_600_000), []);
});

test('replay `now` tracks source time, a future line can\'t pass the mtime, and live is the wall clock', () => {
  const s = session();
  s.agent(user('u1', 0), user('u2', 1000), `{"pad":"${'x'.repeat(2_000_000)}"}`);
  const seconds = T0 / 1000 + 500;
  utimesSync(s.file, seconds, seconds);
  const ingest = s.ingest();
  const wall = T0 + 9_000_000;
  assert.equal(ingest.now(wall), 0, 'nothing read yet');
  ingest.poll(1);
  assert.equal(ingest.now(wall), T0 + 1000);

  const future = session();
  future.agent(user('u1', 0), user('forged', 3_600_000), `{"pad":"${'x'.repeat(2_000_000)}"}`);
  utimesSync(future.file, seconds, seconds);
  const replay = future.ingest();
  assert.equal(replay.poll(1).more, true);
  assert.equal(replay.now(wall), T0 + 500_000, 'capped by the file, not the forged line');
  assert.equal(replay.poll(Infinity).more, false);
  assert.equal(replay.now(wall), wall, 'every file read to its end: live');
  assert.ok(replay.poll().records.every((r) => (r as LineRecord).agent === AGENT));
});

test('one line missing its time among good ones still stops the source', () => {
  const s = session();
  s.agent(user('u1'), without(user('u2'), 'timestamp'), user('u3'));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 2);
  assert.deepEqual(said(ingest), [
    'source: transcript lines unavailable for Claude Code 2.1.316',
    'skipped: 1 records skipped',
  ]);
  assert.equal(ingest.health.tokens, false);
  assert.equal(ingest.health.skipped.get(AGENT), 1, 'the tally is short, so it must not print exact');
});

test('a session that never had an agent file says so, with the version from the main transcript', () => {
  const s = session();
  s.main({ ...call('c1'), version: '2.1.316' }, answer('c1'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: agent files unavailable for Claude Code 2.1.316']);
});

test('a badly named file is not an agent file', () => {
  const s = session();
  s.main({ ...call('c1'), version: '2.1.316' }, answer('c1'));
  writeFileSync(join(s.folder, 'agent-bad.name!.jsonl'), '');
  const ingest = s.ingest();
  ingest.poll();
  assert.ok(said(ingest).includes('source: agent files unavailable for Claude Code 2.1.316'));
});

test('the wait for a flag runs from the latest handback', () => {
  const s = session();
  s.agent(user('u'), handback('a', 1000), handback('b', 9000));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 9000), []);
  assert.equal(said(ingest, T0 + 14_001).length, 1);
});

const pad = `{"pad":"${'x'.repeat(2_000_000)}"}`;

test('the mtime cap counts every source file: main transcript and meta.json too', () => {
  const seconds = T0 / 1000;
  const viaMain = session();
  viaMain.agent(user('u', 5000), pad);
  viaMain.main(user('m'));
  utimesSync(viaMain.file, seconds, seconds);
  utimesSync(viaMain.binding.transcript, seconds + 10, seconds + 10);
  const a = viaMain.ingest();
  a.poll(1_000_000);
  assert.equal(a.now(0), T0 + 5000);

  const viaMeta = session();
  viaMeta.agent(user('u', 5000), pad);
  utimesSync(viaMeta.file, seconds, seconds);
  viaMeta.meta({ agentType: 'x' }, seconds + 10);
  const b = viaMeta.ingest();
  b.poll(1);
  assert.equal(b.now(0), T0 + 5000);
});

test('the main transcript spends the same budget, and holds replay open', () => {
  const s = session();
  s.main(pad);
  s.agent(user('u'));
  const ingest = s.ingest();
  const first = ingest.poll(1);
  assert.deepEqual([first.more, first.records], [true, []]);
  assert.notEqual(ingest.now(123), 123, 'still replaying');
  while (ingest.poll(1).more);
  assert.equal(ingest.now(123), 123);
});

test('a main transcript still being read holds replay open with no agent at all', () => {
  const s = session();
  s.main(pad);
  assert.equal(s.ingest().poll(1).more, true);
});

test('once caught up, a burst of new lines does not reopen replay', () => {
  const s = session();
  s.agent(user('u'));
  const ingest = s.ingest();
  ingest.poll();
  s.agent(pad);
  assert.equal(ingest.poll(1).more, true);
  assert.equal(ingest.now(123), 123);
});

test('source time keeps the newest line, whatever order lines come in or what has no time', () => {
  const s = session();
  s.agent(user('late', 5000), user('early', 1000), { type: 'api-request-blob' }, pad);
  const seconds = T0 / 1000 + 100;
  utimesSync(s.file, seconds, seconds);
  const ingest = s.ingest();
  ingest.poll(1);
  assert.equal(ingest.now(0), T0 + 5000);
});

test('a held-back line sets no time', () => {
  const s = session();
  s.agent(user('u1', 1000), without(user('u2', 5000), 'uuid'), `{"pad":"${'x'.repeat(2_000_000)}"}`);
  const seconds = T0 / 1000 + 9000;
  utimesSync(s.file, seconds, seconds);
  const ingest = s.ingest();
  ingest.poll(1);
  assert.equal(ingest.now(0), T0 + 1000);
});

test('a counter that is not a count stops the meter, and an empty uuid stops the lines', () => {
  for (const bad of [-1, 1.5, Infinity, '7']) {
    const line = assistant('a', { id: 'm', usage: { ...usage, output_tokens: bad }, content: [] });
    assert.deepEqual(faults(line), ['tokens'], String(bad));
  }
  assert.deepEqual(faults(user('')), ['lines']);
  assert.deepEqual(faults(assistant('a', { id: 'm', usage: { ...usage, output_tokens: 0 }, content: [] })), []);
});

test('`assistant` renamed alone stops the meter, though user lines still make events', () => {
  const s = session();
  s.agent(user('u'), { ...assistant('a'), type: 'model' });
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  assert.deepEqual(said(ingest), ['source: token meter unavailable for Claude Code 2.1.316']);
  assert.equal(ingest.health.tokens, false);
});

test('a line of another type with no usage stops nothing and makes no record', () => {
  const s = session();
  s.agent(user('u'), { type: 'api-request-blob', blob: 'x' }, { type: 'attachment', message: { content: [] } });
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  assert.deepEqual(said(ingest), []);
  assert.deepEqual(ingest.health, { tokens: true, skipped: new Map() });
});

test('meta.json without its agent name says so, and stops only the names', () => {
  const s = session();
  s.agent(user('u'));
  s.meta({ agent_type: 'x', description: 'y' });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: agent names unavailable for Claude Code 2.1.316']);
  assert.equal(ingest.health.tokens, true);
});

test('a healthy meta.json stops nothing, with or without `finished`', () => {
  const s = session();
  s.agent(user('u'));
  s.meta({ agentType: 'x', description: 'y' });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

const handback = (uuid: string, ms: number) =>
  assistant(uuid, { id: uuid, usage, content: [{ type: 'tool_use', id: uuid, name: 'SubagentHandback' }] }, ms);

test('a wake clears the wait for a flag, so a follower started mid-wake says nothing false', () => {
  const s = session();
  s.agent(user('u1', 0), handbackAt('h', 1000), user('u2', 2000));
  s.meta({ agentType: 'x', description: 'y' });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 60_000), []);
});

test('a timeless line of another type cannot blank the wait for a flag', () => {
  const s = session();
  s.agent(user('u1', 0), handbackAt('h', 1000), {
    type: 'progress',
    message: { content: [{ type: 'tool_use', id: 'p', name: 'SubagentHandback' }] },
  });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest, T0 + 60_000), ['source: finished flag unavailable for Claude Code 2.1.316']);
});

test('a linked main transcript is refused and counted, and clears once it is a file', () => {
  const s = session();
  writeFileSync(join(s.root, 'elsewhere'), '');
  symlinkSync(join(s.root, 'elsewhere'), s.binding.transcript);
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['file: 1 files refused']);
  rmSync(s.binding.transcript);
  writeFileSync(s.binding.transcript, '');
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

test('a session that moves away reads "no session found"; one not begun yet does not', () => {
  const s = session();
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), [], 'a pending bind has written nothing yet');
  s.main(user('m'));
  ingest.poll();
  renameSync(s.binding.transcript, `${s.binding.transcript}.moved`);
  ingest.poll();
  assert.deepEqual(said(ingest), ['session: no session found']);
  renameSync(`${s.binding.transcript}.moved`, s.binding.transcript);
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

test('an agent id that names an Object method reads as no skips', () => {
  const s = session();
  writeFileSync(join(s.folder, 'agent-constructor.jsonl'), `${JSON.stringify(user('u'))}\n`);
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(ingest.health.skipped.get('constructor'), undefined);
});
