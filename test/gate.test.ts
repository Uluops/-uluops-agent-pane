import assert from 'node:assert/strict';
import fs, {
  appendFileSync,
  chmodSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { clockForms, clockText, viewNow } from '../src/clock.js';
import { faultsOf, ShapeGate } from '../src/gate.js';
import { Ingest, type LineRecord } from '../src/ingest.js';

const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT = 'a16c5fbf1e4addb06';
const T0 = Date.parse('2026-11-06T00:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();

/** One whole chunk of `Tail`: a read at this budget takes the small lines before a 2 MB pad, and not the pad (DA-2: a read now stops at its budget). */
const CHUNK = 1024 * 1024;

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
const faults = (doc: object) => [...faultsOf(doc as Record<string, unknown>).keys()];

test('a tool_use with an empty name is a fault: the event schema has no empty tool', () => {
  const content = [{ type: 'tool_use', id: 't', name: '' }];
  assert.deepEqual(faults(assistant('a', { id: 'm', usage, content })), ['tools']);
});

test('a healthy line has no fault, and each needed field stops its own source', () => {
  assert.deepEqual(faults(user('u')), []);
  assert.deepEqual(faults(assistant('a')), []);
  assert.deepEqual(faults(without(user('u'), 'timestamp')), ['lines']);
  assert.deepEqual(faults(user('u', 0, { timestamp: 'not a time' })), ['lines']);
  assert.deepEqual(faults(without(user('u'), 'uuid')), ['lines']);
  assert.deepEqual(faults(assistant('a', { usage, content: [] })), ['tokens']);
  assert.deepEqual(faults(assistant('a', { id: 'm', content: [] })), ['tokens']);
  for (const key of Object.keys(usage)) {
    assert.deepEqual(faults(assistant('a', { id: 'm', usage: without(usage, key), content: [] })), ['tokens'], key);
  }
  const tools = (block: object) => faults(user('u', 0, { message: { content: [block] } }));
  assert.deepEqual(tools({ type: 'tool_use', name: 'Read' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_use', id: 't' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_use', id: 't', name: 'Read' }), []);
  assert.deepEqual(tools({ type: 'tool_result' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_result', tool_use_id: 't' }), []);
  assert.deepEqual(tools({ type: 'tool_use', id: '', name: 'Read' }), ['tools']);
  assert.deepEqual(tools({ type: 'tool_result', tool_use_id: '' }), ['tools']);
  assert.deepEqual(faults(assistant('a', { id: '', usage, content: [] })), ['tokens']);
});

test('a line goes on without its bad tool block, its tokens and other blocks intact', () => {
  const s = session();
  const text = { type: 'text', text: 'hi' };
  const good = { type: 'tool_use', id: 't1', name: 'Write' };
  s.agent(user('u'), assistant('a', { id: 'm', usage, content: [text, { type: 'tool_use', name: 'Read' }, good] }));
  const ingest = s.ingest();
  const records = ingest.poll().records as LineRecord[];
  const message = records[1]?.line['message'] as Record<string, unknown>;
  assert.deepEqual(message['content'], [text, good]);
  assert.deepEqual(message['usage'], usage);
  assert.deepEqual(said(ingest), [
    'source: can\'t read tool calls · agent-pane may need an update (2.1.316 tool_use.id)',
    'skipped: 1 tool blocks lost: 1 Read',
  ]);
  assert.deepEqual([...(ingest.health.lostBlocks.get(AGENT) ?? [])], [['Read', 1]]);
  assert.equal(ingest.health.tokens, true);
  assert.equal(ingest.health.skipped.size, 0, 'a line was not lost, so it is not a skipped line');
  assert.deepEqual([...ingest.health.stopped], ['tools']);
});

test('three kinds of lost block are all named, with no "more kinds" (ship run #74)', () => {
  const s = session();
  const call = (name: string) => ({ type: 'tool_use', name });
  s.agent(user('u'), assistant('a', { id: 'm', usage, content: [call('Read'), call('Agent'), call('Bash')] }));
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(said(ingest)[1], 'skipped: 3 tool blocks lost: 1 Agent, 1 Bash, 1 Read');
});

test('lost blocks say what they were, most first, and a name that could carry anything does not print', () => {
  const s = session();
  const call = (name?: string) => ({ type: 'tool_use', ...(name === undefined ? {} : { name }) });
  s.agent(
    user('u'),
    assistant('a', {
      id: 'm',
      usage,
      content: [call('Read'), call('Read'), call('Agent'), call('Write'), call('Bash'), call(), call('\u001b[31mx')],
    }),
  );
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual([...(ingest.health.lostBlocks.get(AGENT) ?? [])].sort(), [
    ['Agent', 1],
    ['Bash', 1],
    ['Read', 2],
    ['Write', 1],
    ['unnamed tool', 2],
  ]);
  assert.equal(said(ingest)[1], 'skipped: 7 tool blocks lost: 2 Read, 2 unnamed tool, 1 Agent, 2 more kinds');
});

test('a user line left with no result is held back: it would read as a wake', () => {
  const s = session();
  s.agent(user('u'), user('r', 0, { message: { content: [{ type: 'tool_result' }] } }));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  assert.deepEqual([...(ingest.health.lostBlocks.get(AGENT) ?? [])], [['tool result', 1]]);
  assert.equal(ingest.health.skipped.size, 0, 'the block is the count, once');
});

test('a user line keeps its sound results', () => {
  const s = session();
  const good = { type: 'tool_result', tool_use_id: 't' };
  s.agent(user('u'), user('r', 0, { message: { content: [{ type: 'tool_result' }, good] } }));
  const ingest = s.ingest();
  const records = ingest.poll().records as LineRecord[];
  assert.deepEqual((records[1]?.line['message'] as Record<string, unknown>)['content'], [good]);
});

test('a bad usage leaves the line and its tool calls, without the counters', () => {
  const s = session();
  const call = { type: 'tool_use', id: 't', name: 'Read' };
  s.agent(user('u'), assistant('a', { id: 'm', usage: without(usage, 'output_tokens'), content: [call] }));
  const ingest = s.ingest();
  const records = ingest.poll().records as LineRecord[];
  const message = records[1]?.line['message'] as Record<string, unknown>;
  assert.deepEqual(message['content'], [call]);
  assert.equal('usage' in message, false);
  assert.deepEqual(said(ingest), ['source: can\'t read token counts · agent-pane may need an update (2.1.316 usage.output_tokens)']);
});

test('a line with no content is held back and counted: a user one would read as a wake', () => {
  const s = session();
  s.agent(user('u'), user('r', 0, { message: { text: 'go' } }));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  assert.equal(ingest.health.skipped.get(AGENT), 1);
});

test('a notice names the field that stopped the source first, and keeps it', () => {
  const s = session();
  s.agent(user('u'), assistant('a', { usage, content: [] }), assistant('b', { id: 'm', content: [] }));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: can\'t read token counts · agent-pane may need an update (2.1.316 message.id)']);
});

test('of two bad fields on a line, the first is the one named', () => {
  const line = without(without(user('u'), 'timestamp'), 'uuid');
  assert.equal(faultsOf(line as Record<string, unknown>).get('lines'), 'timestamp');
});

test('an agent whose every line has no content is lost, with nothing left to read', () => {
  const s = session();
  s.agent(user('u', 0, { message: { text: 'go' } }));
  const ingest = s.ingest();
  ingest.poll();
  assert.ok(said(ingest).includes('source: can\'t read transcript lines · agent-pane may need an update (2.1.316 no line recognised)'));
  assert.equal(ingest.health.tokens, false);
});

test('health.lostBlocks is a snapshot: a held count does not move', () => {
  const s = session();
  const bad = (id: string) => assistant(id, { id, usage, content: [{ type: 'tool_use', name: 'Read' }] });
  s.agent(user('u'), bad('a'));
  const ingest = s.ingest();
  ingest.poll();
  const held = ingest.health.lostBlocks;
  s.agent(bad('b'));
  ingest.poll();
  assert.equal(held.get(AGENT)?.get('Read'), 1);
  assert.equal(ingest.health.lostBlocks.get(AGENT)?.get('Read'), 2);
});

test('a replaced file counts its lost blocks once', () => {
  const s = session();
  s.agent(user('u'), assistant('a', { id: 'm', usage, content: [{ type: 'tool_use', name: 'Read' }] }));
  const ingest = s.ingest();
  ingest.poll();
  rmSync(s.file);
  ingest.poll();
  s.agent(user('u'), assistant('a', { id: 'm', usage, content: [{ type: 'tool_use', name: 'Read' }] }));
  ingest.poll();
  assert.deepEqual([...(ingest.health.lostBlocks.get(AGENT) ?? [])], [['Read', 1]]);
});

test('one agent on a changed format reads as lost, though another is healthy', () => {
  const s = session();
  s.agent(user('u'), assistant('a'));
  const other = join(s.folder, 'agent-bbbbbbbbbbbb.jsonl');
  writeFileSync(other, `${JSON.stringify({ ...user('v'), timestamp: undefined })}\n`);
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(said(ingest).some((n) => n.includes("can't read transcript lines")), true);

  const t = session();
  t.agent(user('u'), assistant('a'));
  writeFileSync(join(t.folder, 'agent-bbbbbbbbbbbb.jsonl'), `${JSON.stringify(assistant('b'))}\n`);
  const second = t.ingest();
  second.poll();
  assert.deepEqual(said(second), ['source: can\'t read transcript lines · agent-pane may need an update (2.1.316 no user line)']);
  assert.equal(second.health.stopped.has('lines'), true);
  assert.equal(second.health.tokens, false);
});

test('content renamed stops tool calls: no blocks must not read as no calls', () => {
  assert.deepEqual(faults(assistant('a', { id: 'm', usage, text: [] })), ['tools']);
  assert.deepEqual(faults(user('u', 0, { message: { text: 'go' } })), ['tools']);
  assert.deepEqual(faults(user('u', 0, { message: 'go' })), ['tools']);
  assert.deepEqual(faults(user('u', 0, { message: { content: [] } })), [], 'a list and a string are both real');
});

test('the gate holds back a line no event could come from, and passes the rest', () => {
  const gate = new ShapeGate();
  assert.ok(gate.admit('a', user('u')));
  assert.equal(gate.admit('a', { type: 'api-request-blob' }), undefined, 'normalize reads no other type');
  assert.ok(gate.admit('a', assistant('a', { content: [] })), 'its tool calls still count');
  assert.deepEqual([...gate.stopped.keys()], ['tokens']);
  assert.equal(gate.admit('a', without(user('u'), 'timestamp')), undefined);
  assert.equal(gate.admit('a', undefined), undefined);
  assert.deepEqual(gate.version, '2.1.316');
  assert.equal(gate.lost, undefined);
});

test('a version that fails its pattern is never kept', () => {
  const gate = new ShapeGate();
  gate.admit('a', user('u', 0, { version: '\u001b[31m9.9.9' }));
  assert.equal(gate.version, 'unknown');
  gate.admit('a', user('u', 0, { version: '2.1.316' }));
  gate.admit('a', user('u', 0, { version: '2.1.316 evil' }));
  assert.equal(gate.version, '2.1.316');
});

test('the clock reads local date and minutes, padded, in the shell\'s time zone (Alex 2026-11-20)', () => {
  const before = process.env['TZ'];
  try {
    const at = Date.UTC(2026, 10, 20, 16, 42, 59);
    process.env['TZ'] = 'UTC';
    assert.equal(clockText(at), '2026-11-20 16:42', 'minutes, not seconds: 59 s is still :42');
    assert.equal(clockText(Date.UTC(2026, 0, 5, 3, 7)), '2026-01-05 03:07', 'every field padded');
    process.env['TZ'] = 'Pacific/Honolulu'; // UTC-10, no daylight saving.
    assert.equal(clockText(at), '2026-11-20 06:42', 'local time, not UTC');
    assert.equal(clockText(Date.UTC(2026, 10, 21, 5, 0)), '2026-11-20 19:00', 'and the local date with it');
    assert.equal(clockText(Number.NaN), '', 'no time, no clock');
    assert.deepEqual(clockForms(at), ['2026-11-20 06:42', '06:42'], 'widest first, then the time alone');
    assert.deepEqual(clockForms(Number.NaN), []);
  } finally {
    if (before === undefined) delete process.env['TZ'];
    else process.env['TZ'] = before;
  }
});

test('now follows the wall clock live and the capped source time in replay (D111)', () => {
  const input = { wallMs: 9000, newestLineMs: 5000, newestFileMs: 4000 };
  assert.equal(viewNow({ ...input, caughtUp: true }), 9000);
  assert.equal(viewNow({ ...input, caughtUp: false }), 4000, 'a future line is capped by the mtime');
  assert.equal(viewNow({ ...input, newestFileMs: 6000, caughtUp: false }), 5000);
});

function session() {
  const root = realpathSync(tempDir('agent-pane-gate-'));
  const transcript = join(root, `${SID}.jsonl`);
  const folder = join(root, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: false };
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
  assert.deepEqual(ingest.health, { tokens: true, skipped: new Map(), lostBlocks: new Map(), stopped: new Set() });
});

test('usage renamed stops the meter and names the version, and the lines still pass', () => {
  const s = session();
  s.agent(user('u'), assistant('a', { id: 'm1', usageX: usage, content: [] }));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 2);
  assert.deepEqual(said(ingest), ['source: can\'t read token counts · agent-pane may need an update (2.1.316 usage.input_tokens)']);
  assert.equal(ingest.health.tokens, false);
});

test('every line renamed reads as a stopped source, not a skip count', () => {
  const s = session();
  s.agent(...Array.from({ length: 3 }, (_, i) => ({ kind: 'user', uuid: `u${i}`, version: '2.1.316' })));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: can\'t read transcript lines · agent-pane may need an update (2.1.316 no line recognised)']);
  assert.deepEqual(ingest.health, { tokens: false, skipped: new Map(), lostBlocks: new Map(), stopped: new Set(['lines']) });
});

test('every timestamp renamed holds every line back and stops the source', () => {
  const s = session();
  s.agent(without(user('u1'), 'timestamp'), without(user('u2'), 'timestamp'));
  const ingest = s.ingest();
  assert.deepEqual(ingest.poll().records, []);
  assert.deepEqual(said(ingest), [
    'source: can\'t read transcript lines · agent-pane may need an update (2.1.316 timestamp)',
    'skipped: 2 transcript lines skipped',
  ]);
  assert.equal(ingest.health.tokens, false);
});

test('tool fields renamed stop tool calls alone', () => {
  const s = session();
  s.agent(user('u'), assistant('a', { id: 'm', usage, content: [{ type: 'tool_use', id: 't' }] }));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), [
    'source: can\'t read tool calls · agent-pane may need an update (2.1.316 tool_use.name)',
    'skipped: 1 tool blocks lost: 1 unnamed tool',
  ]);
  assert.equal(ingest.health.tokens, true);
});

test('a skipped line raises health.skipped and a count, and a refused file its own', () => {
  const s = session();
  s.agent('{broken', user('u'));
  writeFileSync(join(s.folder, 'agent-bad.name!.jsonl'), '');
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(ingest.health, { tokens: true, skipped: new Map([[AGENT, 1]]), lostBlocks: new Map(), stopped: new Set() });
  assert.deepEqual(said(ingest), ['skipped: 1 transcript line skipped', 'file: 1 file can\'t be read']);
});

test('lines that are all garbage are a lost source too', () => {
  const s = session();
  s.agent('{broken', '{also');
  const ingest = s.ingest();
  ingest.poll();
  assert.ok(said(ingest).includes('source: can\'t read transcript lines · agent-pane may need an update (version unknown no line recognised)'));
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
  assert.deepEqual(said(ingest), ['source: can\'t find subagent files · agent-pane may need an update (2.1.316)']);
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

test('replay `now` tracks source time, a future line can\'t pass the mtime, and live is the wall clock', () => {
  const s = session();
  s.agent(user('u1', 0), user('u2', 1000), `{"pad":"${'x'.repeat(2_000_000)}"}`);
  const seconds = T0 / 1000 + 500;
  utimesSync(s.file, seconds, seconds);
  const ingest = s.ingest();
  const wall = T0 + 9_000_000;
  assert.equal(ingest.now(wall), 0, 'nothing read yet');
  ingest.poll(CHUNK);
  assert.equal(ingest.now(wall), T0 + 1000);

  const future = session();
  future.agent(user('u1', 0), user('forged', 3_600_000), `{"pad":"${'x'.repeat(2_000_000)}"}`);
  utimesSync(future.file, seconds, seconds);
  const replay = future.ingest();
  assert.equal(replay.poll(CHUNK).more, true);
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
    'source: can\'t read transcript lines · agent-pane may need an update (2.1.316 timestamp)',
    'skipped: 1 transcript line skipped',
  ]);
  assert.equal(ingest.health.tokens, false);
  assert.equal(ingest.health.skipped.get(AGENT), 1, 'the tally is short, so it must not print exact');
});

test('a session that never had an agent file says so, with the version from the main transcript', () => {
  const s = session();
  s.main({ ...call('c1'), version: '2.1.316' }, answer('c1'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: can\'t find subagent files · agent-pane may need an update (2.1.316)']);
});

test('a badly named file is not an agent file', () => {
  const s = session();
  s.main({ ...call('c1'), version: '2.1.316' }, answer('c1'));
  writeFileSync(join(s.folder, 'agent-bad.name!.jsonl'), '');
  const ingest = s.ingest();
  ingest.poll();
  assert.ok(said(ingest).includes('source: can\'t find subagent files · agent-pane may need an update (2.1.316)'));
});

const pad = `{"pad":"${'x'.repeat(2_000_000)}"}`;

test('the mtime cap is the agent files: a newer main transcript or meta.json cannot loosen it', () => {
  const seconds = T0 / 1000;
  const viaMain = session();
  viaMain.agent(user('u', 5000), pad);
  viaMain.main(user('m'));
  utimesSync(viaMain.file, seconds, seconds);
  utimesSync(viaMain.binding.transcript, seconds + 10, seconds + 10);
  const a = viaMain.ingest();
  a.poll(1_000_000);
  assert.equal(a.now(0), T0);

  const viaMeta = session();
  viaMeta.agent(user('u', 5000), pad);
  utimesSync(viaMeta.file, seconds, seconds);
  viaMeta.meta({ agentType: 'x' }, seconds + 10);
  const b = viaMeta.ingest();
  b.poll(1_000_000);
  assert.equal(b.now(0), T0);
});

test('the main transcript spends the same budget, and holds replay open', () => {
  const s = session();
  s.main(pad);
  s.agent(user('u'));
  const ingest = s.ingest();
  const first = ingest.poll(CHUNK);
  assert.deepEqual([first.more, first.records], [true, []]);
  assert.notEqual(ingest.now(123), 123, 'still replaying');
  while (ingest.poll(CHUNK).more);
  assert.equal(ingest.now(123), 123);
});

test('once caught up, a burst of new lines does not reopen replay', () => {
  const s = session();
  s.agent(user('u'));
  const ingest = s.ingest();
  ingest.poll();
  s.agent(pad);
  assert.equal(ingest.poll(CHUNK).more, true);
  assert.equal(ingest.now(123), 123);
});

test('source time keeps the newest line, whatever order lines come in or what has no time', () => {
  const s = session();
  s.agent(user('late', 5000), user('early', 1000), { type: 'api-request-blob' }, pad);
  const seconds = T0 / 1000 + 100;
  utimesSync(s.file, seconds, seconds);
  const ingest = s.ingest();
  ingest.poll(CHUNK);
  assert.equal(ingest.now(0), T0 + 5000);
});

test('a held-back line sets no time', () => {
  const s = session();
  s.agent(user('u1', 1000), without(user('u2', 5000), 'uuid'), `{"pad":"${'x'.repeat(2_000_000)}"}`);
  const seconds = T0 / 1000 + 9000;
  utimesSync(s.file, seconds, seconds);
  const ingest = s.ingest();
  ingest.poll(CHUNK);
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
  assert.deepEqual(said(ingest), [
    'source: can\'t read token counts · agent-pane may need an update (2.1.316 usage on another line type)',
    'skipped: 1 transcript line skipped',
  ]);
  assert.equal(ingest.health.tokens, false);
  assert.equal(ingest.health.skipped.get(AGENT), 1, 'its tool calls are gone too, so the tally is short');
});

test('`user` renamed alone reads as a lost source, though assistant lines still make events', () => {
  const s = session();
  s.agent({ ...user('u'), type: 'human' }, assistant('a'));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  assert.deepEqual(said(ingest), ['source: can\'t read transcript lines · agent-pane may need an update (2.1.316 no user line)']);
  assert.equal(ingest.health.tokens, false);
});

test('an agent still on its opening user line is not lost', () => {
  const s = session();
  s.agent(user('u'));
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

test('a message with no usage on another type stops nothing: every real api-request-blob has one', () => {
  const s = session();
  s.agent(user('u'), assistant('a'), { type: 'api-request-blob', message: { role: 'user', content: 'x' } });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
  assert.equal(ingest.health.skipped.size, 0);
});

test('health.skipped is a snapshot: a held value does not move', () => {
  const s = session();
  s.agent('{broken', user('u'));
  const ingest = s.ingest();
  ingest.poll();
  const held = ingest.health.skipped;
  s.agent('{broken');
  ingest.poll();
  assert.equal(held.get(AGENT), 1);
  assert.equal(ingest.health.skipped.get(AGENT), 2);
});

test('a main line the gate cannot trust stops tool calls: it could hide the call the file check needs', () => {
  const bad = [
    { type: 'user', message: { content: [{ type: 'tool_result' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Agent' }] } },
    '{"tool_use" broken',
  ];
  for (const line of bad) {
    const s = session();
    s.main(line);
    const ingest = s.ingest();
    ingest.poll();
    assert.equal(said(ingest).length, 1, String(line));
    assert.match(said(ingest)[0] ?? '', /^source: can't read tool calls · agent-pane may need an update \(version unknown .+\)$/);
  }
  const over = session();
  over.main(`{"pad":"${'x'.repeat(5 * 1024 * 1024)}"}`);
  const ingest = over.ingest();
  while (ingest.poll().more);
  assert.deepEqual(said(ingest), ['source: can\'t read tool calls · agent-pane may need an update (version unknown main transcript line)']);
});

test('a main line with no tool in it is not the gate\'s business', () => {
  const s = session();
  s.main('{broken but says nothing of tools');
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

test('a session moved after an Agent call says only that the transcript is gone', () => {
  const s = session();
  s.main(call('c1'), answer('c1'));
  s.agent(user('u'));
  const ingest = s.ingest();
  ingest.poll();
  renameSync(s.root, `${s.root}.moved`);
  ingest.poll();
  assert.deepEqual(said(ingest), ['session: transcript gone · showing what was read']);
  renameSync(`${s.root}.moved`, s.root);
});

test('a session bound present and gone before the first poll says the transcript is gone', () => {
  const s = session();
  const ingest = new Ingest({ ...s.binding, present: true });
  ingest.poll();
  assert.deepEqual(said(ingest), ['session: transcript gone · showing what was read']);
});

test('a main transcript refused and then removed says the transcript is gone', () => {
  const s = session();
  symlinkSync(join(s.root, 'nowhere'), s.binding.transcript);
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(ingest.refused, 1);
  rmSync(s.binding.transcript);
  ingest.poll();
  assert.deepEqual(said(ingest), ['session: transcript gone · showing what was read']);
});

const metaPath = (s: ReturnType<typeof session>) => join(s.folder, `agent-${AGENT}.meta.json`);

test('a refused folder is not read through: known agents stop with it', () => {
  const s = session();
  s.agent(user('u1'));
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  const outside = tempDir('pane-outside-');
  writeFileSync(join(outside, `agent-${AGENT}.jsonl`), `${JSON.stringify(user('outside'))}\n`);
  writeFileSync(join(outside, `agent-${AGENT}.meta.json`), '{"agentType":"outside","finished":true}');
  renameSync(s.folder, `${s.folder}.aside`);
  symlinkSync(outside, s.folder);
  assert.deepEqual(ingest.poll().records, []);
  assert.equal(ingest.refused, 1);
  rmSync(s.folder);
  renameSync(`${s.folder}.aside`, s.folder);
  s.agent(user('u2'));
  assert.equal(ingest.poll().records.length, 1);
  assert.equal(ingest.refused, 0);
});

test('a listing that fails counts as refused, then clears', (t) => {
  const s = session();
  s.agent(user('u1'));
  const ingest = s.ingest();
  ingest.poll();
  chmodSync(s.folder, 0o311);
  t.after(() => chmodSync(s.folder, 0o755));
  ingest.poll();
  assert.equal(ingest.refused, 1);
  chmodSync(s.folder, 0o755);
  ingest.poll();
  assert.equal(ingest.refused, 0);
});

test('a refusal goes when the file does: a meta link, a bad name, an over-cap meta', () => {
  const s = session();
  s.agent(user('u'));
  symlinkSync(join(s.root, 'nowhere'), metaPath(s));
  writeFileSync(join(s.folder, 'agent-x.jsonl'), '');
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(ingest.refused, 2);
  rmSync(metaPath(s));
  rmSync(join(s.folder, 'agent-x.jsonl'));
  ingest.poll();
  assert.equal(ingest.refused, 0);

  writeFileSync(metaPath(s), 'x'.repeat(5 * 1024 * 1024));
  ingest.poll();
  assert.equal(ingest.refused, 1);
  rmSync(metaPath(s));
  ingest.poll();
  assert.equal(ingest.refused, 0);
});

test('a meta swapped for a link and back on the same key clears', () => {
  const s = session();
  s.agent(user('u'));
  s.meta({ agentType: 'x' });
  const ingest = s.ingest();
  ingest.poll();
  renameSync(metaPath(s), `${metaPath(s)}.aside`);
  symlinkSync(join(s.root, 'nowhere'), metaPath(s));
  ingest.poll();
  assert.equal(ingest.refused, 1);
  rmSync(metaPath(s));
  renameSync(`${metaPath(s)}.aside`, metaPath(s));
  ingest.poll();
  assert.equal(ingest.refused, 0);
});

test('bad names stay a count, not a growing set', () => {
  const s = session();
  s.agent(user('u'));
  const ingest = s.ingest();
  for (let i = 0; i < 5; i += 1) {
    const path = join(s.folder, `agent-${i}.jsonl`);
    writeFileSync(path, '');
    ingest.poll();
    assert.equal(ingest.refused, 1);
    rmSync(path);
  }
});

test('bad names go with their folder, whether it leaves or turns into a link', () => {
  const s = session();
  s.agent(user('u'));
  writeFileSync(join(s.folder, 'agent-x.jsonl'), '');
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(ingest.refused, 1);
  renameSync(s.folder, `${s.folder}.aside`);
  ingest.poll();
  assert.equal(ingest.refused, 0, 'folder gone');
  renameSync(`${s.folder}.aside`, s.folder);
  ingest.poll();
  assert.equal(ingest.refused, 1);
  renameSync(s.folder, `${s.folder}.aside`);
  symlinkSync(`${s.folder}.aside`, s.folder);
  ingest.poll();
  assert.equal(ingest.refused, 1, 'the link alone');
});

test('a meta.json that stays broken counts as refused; a half-written one gets a poll to move', () => {
  const s = session();
  s.agent(user('u'));
  writeFileSync(metaPath(s), '{"agentType":"x"');
  const ingest = s.ingest();
  ingest.poll();
  assert.equal(ingest.refused, 0, 'it may be half-written');
  ingest.poll();
  assert.equal(ingest.refused, 1, 'unchanged across a poll, it is not');
  writeFileSync(metaPath(s), '{"agentType":"x"}');
  const records = ingest.poll().records as LineRecord[];
  assert.equal(ingest.refused, 0);
  assert.equal(records[0]?.joined?.late, true, 'and the name still joins');
});

test('a whole meta.json that is not an object stops the names', () => {
  for (const body of ['[]', 'null', '"x"', '1']) {
    const s = session();
    s.agent(user('u'));
    writeFileSync(metaPath(s), body);
    const ingest = s.ingest();
    ingest.poll();
    assert.deepEqual(said(ingest), ['source: can\'t read agent names · agent-pane may need an update (2.1.316 meta.json shape)'], body);
  }
});

test('a broken or over-cap meta.json is not read again until it moves', (t) => {
  const s = session();
  s.agent(user('u'));
  const reads = { count: 0 };
  const real = fs.readSync;
  const counting = (...args: Parameters<typeof real>) => {
    reads.count += 1; // Nothing else reads here: the transcripts don't change after the first poll.
    return real(...args);
  };
  t.mock.method(fs, 'readSync', counting);
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  writeFileSync(metaPath(s), '{broken');
  const ingest = s.ingest();
  ingest.poll();
  const first = reads.count;
  ingest.poll();
  ingest.poll();
  assert.equal(reads.count, first, 'broken: not read again');
  writeFileSync(metaPath(s), 'x'.repeat(5 * 1024 * 1024));
  ingest.poll();
  ingest.poll();
  assert.equal(reads.count, first, 'over the cap: never read');
});

test('a read that fails during replay keeps replay open while it makes progress', (t) => {
  const s = session();
  s.agent(user('u', 5000), `{"pad":"${'x'.repeat(3 * 1024 * 1024)}"}`, user('v', 6000));
  const ingest = s.ingest();
  const real = fs.readSync;
  let calls = 0;
  t.mock.method(fs, 'readSync', (...args: Parameters<typeof real>) => {
    calls += 1;
    if (calls === 2) throw Object.assign(new Error('EIO'), { code: 'EIO' });
    return real(...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  assert.equal(ingest.poll().more, true);
  assert.notEqual(ingest.now(123), 123, 'still replaying');
});

test('a session folder not there yet, behind a linked root, is no refusal when it arrives', () => {
  const real = realpathSync(tempDir('pane-real-'));
  const link = join(tempDir('agent-pane-link-'), 'root');
  symlinkSync(real, link);
  const transcript = join(link, `${SID}.jsonl`);
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: false };
  const ingest = new Ingest(binding);
  ingest.poll();
  assert.equal(ingest.refused, 0);
  mkdirSync(join(real, SID, 'subagents'), { recursive: true });
  ingest.poll();
  assert.equal(ingest.refused, 0);
});

test('a line of another type with no usage stops nothing and makes no record', () => {
  const s = session();
  s.agent(user('u'), { type: 'api-request-blob', blob: 'x' }, { type: 'attachment', message: { content: [] } });
  const ingest = s.ingest();
  assert.equal(ingest.poll().records.length, 1);
  assert.deepEqual(said(ingest), []);
  assert.deepEqual(ingest.health, { tokens: true, skipped: new Map(), lostBlocks: new Map(), stopped: new Set() });
});

test('meta.json without its agent name says so, and stops only the names', () => {
  const s = session();
  s.agent(user('u'));
  s.meta({ agent_type: 'x', description: 'y' });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['source: can\'t read agent names · agent-pane may need an update (2.1.316 agentType)']);
  assert.equal(ingest.health.tokens, true);
});

test('a healthy meta.json stops nothing, with or without `finished`', () => {
  const s = session();
  s.agent(user('u'));
  s.meta({ agentType: 'x', description: 'y' });
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), []);
  s.meta({ agentType: 'x', description: 'y', finished: true }, T0 / 1000 + 1);
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

test('a linked main transcript is refused and counted, and clears once it is a file', () => {
  const s = session();
  writeFileSync(join(s.root, 'elsewhere'), '');
  symlinkSync(join(s.root, 'elsewhere'), s.binding.transcript);
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), ['file: 1 file can\'t be read']);
  rmSync(s.binding.transcript);
  writeFileSync(s.binding.transcript, '');
  ingest.poll();
  assert.deepEqual(said(ingest), []);
});

test('a session that moves away says the transcript is gone; one not begun yet does not', () => {
  const s = session();
  const ingest = s.ingest();
  ingest.poll();
  assert.deepEqual(said(ingest), [], 'a pending bind has written nothing yet');
  s.main(user('m'));
  ingest.poll();
  renameSync(s.binding.transcript, `${s.binding.transcript}.moved`);
  ingest.poll();
  assert.deepEqual(said(ingest), ['session: transcript gone · showing what was read']);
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
