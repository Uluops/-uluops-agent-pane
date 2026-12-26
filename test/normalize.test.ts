import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { Ingest, type Joined, type LineRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, relative, type Carry, type PaneEvent, type StageRecord } from '../src/normalize.js';
import { clean, cleanAll } from '../src/sanitize.js';

const SID = 'ssssssssssss';
const at = (second: number) => `2026-11-04T00:00:${String(second).padStart(2, '0')}.000Z`;
const ms = (second: number) => Date.parse(at(second));

function lineOf(uuid: string, second: number, content: unknown, kind = 'assistant', message: object = {}): LineRecord {
  return {
    event: 'line',
    agent: 'a',
    session_id: SID,
    line: { type: kind, uuid, timestamp: at(second), cwd: '/w', message: { content, ...message } },
  };
}
const userLine = (uuid: string, second: number, content: unknown) => lineOf(uuid, second, content, 'user');
const tool = (id: string, name: string, input: object = {}) => ({ type: 'tool_use', id, name, input });
const result = (id: string) => ({ type: 'tool_result', tool_use_id: id });
const usage = (output: number, input = 10) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  output_tokens_details: { thinking_tokens: Math.floor(output / 2) },
});
const said = (uuid: string, second: number, id: string, output: number) =>
  lineOf(uuid, second, [], 'assistant', { id, usage: usage(output) });

function feed(records: readonly StageRecord[], from: Carry = EMPTY_CARRY) {
  let carry = from;
  const events: PaneEvent[] = [];
  for (const record of records) {
    const next = normalize(record, carry);
    carry = next.carry;
    events.push(...next.events);
  }
  return { carry, events };
}
const eventsOf = (...records: StageRecord[]) => feed(records).events;
const ofType = (events: readonly PaneEvent[], type: string) => events.filter((e) => e.type === type);

test('a file tool touches its path, and only a file tool does', () => {
  const events = eventsOf(
    lineOf('u1', 1, [tool('t1', 'Read', { file_path: '/w/src/a.ts' })]),
    lineOf('u2', 2, [tool('t2', 'Bash', { command: 'cat /w/secret.txt > /w/out.txt' })]),
    lineOf('u3', 3, [tool('t3', 'mcp__x__write', { path: '/w/z' })]),
    lineOf('u4', 4, [tool('t4', 'NotebookEdit', { notebook_path: '/w/n.ipynb' })]),
    lineOf('u5', 5, [tool('t5', 'Grep', { path: '/w/lib' })]),
    lineOf('u6', 6, [tool('t6', 'Write', { file_path: '/w/o.ts' }), tool('t7', 'Edit', { file_path: '/w/e.ts' })]),
  );
  assert.deepEqual(
    ofType(events, 'file_touched').map((e) => e.data),
    [
      { path: 'src/a.ts', op: 'read' },
      { path: 'n.ipynb', op: 'edit' },
      { path: 'lib', op: 'search' },
      { path: 'o.ts', op: 'write' },
      { path: 'e.ts', op: 'edit' },
    ],
  );
  const text = JSON.stringify(events);
  assert.equal(text.includes('secret'), false, 'a command never reaches an event');
  assert.equal(text.includes('command'), false);
});

test('Glob names its directory in path, and a Glob without one touches nothing', () => {
  const events = eventsOf(
    lineOf('g', 6, [tool('g1', 'Glob', { path: '/w/src', pattern: '**/*.ts' }), tool('g2', 'Glob', { pattern: '**/*.md' })]),
  );
  assert.deepEqual(ofType(events, 'file_touched').map((e) => e.data), [{ path: 'src', op: 'glob' }]);
});

test('outside the cwd a path keeps two segments, so two index.ts stay apart', () => {
  const events = eventsOf(lineOf('u', 1, [tool('t', 'Read', { file_path: '/other/pkg/lib/index.ts' })]));
  assert.equal(ofType(events, 'file_touched')[0]?.data['path'], 'lib/index.ts');
  const sibling = eventsOf(lineOf('v', 1, [tool('s', 'Read', { file_path: '/w2/a.ts' })]));
  assert.equal(ofType(sibling, 'file_touched')[0]?.data['path'], 'w2/a.ts', 'a folder that only starts like the cwd is outside it');
});

test('a tool named after an object key is still only a call', () => {
  const events = eventsOf(lineOf('u', 1, [tool('t', 'constructor', { file_path: '/w/a' })]));
  assert.deepEqual(events.map((e) => e.type), ['tool_call']);
});

test('a tool_result ends its call', () => {
  const [end] = eventsOf(userLine('u', 5, [result('t1')]));
  assert.deepEqual([end?.type, end?.data, end?.t_ms], ['tool_call', { call_id: 't1', phase: 'end' }, ms(5)]);
});

test('only a person answering marks a call answered: a closed set', () => {
  const answered = (decision: unknown) => {
    const record = userLine('u', 5, [result('t')]);
    const line = { ...record.line, permissionDecision: decision };
    return eventsOf({ ...record, line })[0]?.data['answered'];
  };
  assert.equal(answered({ source: 'user_temporary' }), true);
  assert.equal(answered({ source: 'user_reject' }), true);
  assert.equal(answered({ source: 'user_permanent' }), undefined);
  assert.equal(answered({}), undefined);
  assert.equal(answered('yes'), undefined);
});

test('lines of another type are ignored, whatever they carry, and the carry stands', () => {
  const carry = feed([said('v', 1, 'm', 1)]).carry;
  for (const type of ['api-request-blob', 'system', 'attachment']) {
    const record: LineRecord = {
      event: 'line',
      agent: 'a',
      session_id: SID,
      line: { type, uuid: 'b', isApiErrorMessage: true, error: 'server_error', message: { content: [] } },
    };
    const next = normalize(record, carry);
    assert.equal(next.carry, carry);
    assert.deepEqual(next.events, []);
  }
});

test('repeated lines of one message sum to its running maximum', () => {
  const deltas = ofType(
    eventsOf(said('v1', 1, 'm', 4), said('v2', 1, 'm', 9), said('v3', 1, 'm', 9), said('v4', 1, 'm', 6), said('v5', 1, 'm', 9)),
    'token_delta',
  );
  const sum = (key: string) => deltas.reduce((total, e) => total + (e.data[key] as number), 0);
  assert.deepEqual([sum('output'), sum('input'), sum('thinking')], [9, 10, 4]);
  assert.equal(deltas.length, 2, 'a line that adds nothing makes nothing');
});

test('each counter goes to its own component', () => {
  const [delta] = eventsOf(
    lineOf('v', 1, [], 'assistant', {
      id: 'm',
      usage: {
        input_tokens: 1,
        cache_creation_input_tokens: 2,
        cache_read_input_tokens: 3,
        output_tokens: 6,
        output_tokens_details: { thinking_tokens: 5 },
      },
    }),
  );
  assert.deepEqual(delta?.data, { input: 1, cache_creation: 2, cache_read: 3, output: 6, thinking: 5, accuracy: 'exact' });
  assert.ok(delta?.event_id.endsWith(':a:tok:v'));
});

test('ship run #74: thinking is never more than the output it is part of, and only a whole number counts', () => {
  const thinking = (value: unknown) => eventsOf(lineOf('v', 1, [], 'assistant', { id: 'm', usage: { ...usage(4, 1), output_tokens_details: { thinking_tokens: value } } }))[0]?.data['thinking'];
  assert.deepEqual([3, 4, 5, Infinity, -1, 1.5, '3', undefined].map(thinking), [3, 4, 4, 0, 0, 0, 0, 0]);
});

test('a lower line takes nothing back, and a higher one after it adds only the rest', () => {
  const deltas = ofType(eventsOf(said('v1', 1, 'm', 9), said('v2', 1, 'm', 2), said('v3', 1, 'm', 12)), 'token_delta');
  assert.deepEqual(deltas.map((e) => e.data['output']), [9, 3]);
});

test('one component falling while another rises takes nothing back from the one that fell', () => {
  const line = (uuid: string, output: number, input: number) =>
    lineOf(uuid, 1, [], 'assistant', { id: 'm', usage: usage(output, input) });
  const deltas = ofType(eventsOf(line('a', 9, 10), line('b', 2, 11), line('c', 12, 5), line('d', 12, 11)), 'token_delta');
  assert.deepEqual(deltas.map((e) => [e.data['output'], e.data['input']]), [[9, 10], [0, 1], [3, 0]]);
});

test('a usage line makes a token_delta and nothing else', () => {
  const events = eventsOf(said('v', 1, 'm', 4));
  assert.deepEqual(events.map((e) => e.type), ['token_delta']);
  assert.equal(JSON.stringify(events).includes('context'), false);
});

test('a line the gate took usage off still makes its tool calls', () => {
  const events = eventsOf(lineOf('v', 1, [tool('t', 'Read', { file_path: '/w/a' })], 'assistant', { id: 'm' }));
  assert.deepEqual(events.map((e) => e.type), ['tool_call', 'file_touched']);
});

test('the canary: a run that only rises turns estimated at five messages, not before', () => {
  const rising = [1, 2, 3, 4, 5, 6].map((n) => said(`w${n}`, 1, `m${n}`, n));
  assert.deepEqual(
    ofType(eventsOf(...rising), 'token_delta').map((e) => e.data['accuracy']),
    ['exact', 'exact', 'exact', 'exact', 'estimated', 'estimated'],
  );
});

test('the canary: a fall ends it for good, and flat output still counts as rising', () => {
  const fell = [1, 2, 3, 4, 5, 2, 9, 10, 11, 12].map((n, i) => said(`w${i}`, 1, `m${i}`, n));
  assert.equal(ofType(eventsOf(...fell), 'token_delta').at(-1)?.data['accuracy'], 'exact');
  const flat = [3, 3, 3, 3, 3].map((n, i) => said(`w${i}`, 1, `m${i}`, n));
  assert.equal(ofType(eventsOf(...flat), 'token_delta').at(-1)?.data['accuracy'], 'estimated');
});

test('the canary reads a message once: repeats of it are not a rising run', () => {
  const repeats = [1, 2, 3, 4, 5, 6].map((n) => said(`w${n}`, 1, 'm', n));
  assert.deepEqual([...new Set(ofType(eventsOf(...repeats), 'token_delta').map((e) => e.data['accuracy']))], ['exact']);
});

test('a handback is stopped by its result line, keyed on the call, and is not inferred', () => {
  const { carry, events } = feed([lineOf('h', 4, [tool('c1', 'SubagentHandback')])]);
  assert.deepEqual(ofType(events, 'agent_done'), []);
  const stop = feed([userLine('r', 5, [result('c1')]), userLine('x', 6, [result('other')])], carry).events;
  const [done, ...more] = ofType(stop, 'agent_done');
  assert.deepEqual(more, []);
  assert.ok(done?.event_id.endsWith(':a:stop:c1'));
  assert.equal(done?.t_ms, ms(5));
  assert.equal('source' in (done ?? {}), false);
});

test('another tool\'s result stops nothing', () => {
  const events = eventsOf(lineOf('w', 1, [tool('t', 'Read')]), userLine('r', 2, [result('t')]));
  assert.deepEqual(ofType(events, 'agent_done'), []);
});

test('one agent\'s handback stops only that agent: the carry is per transcript', () => {
  const other = (record: LineRecord): LineRecord => ({ ...record, agent: 'b' });
  const events = eventsOf(lineOf('h', 4, [tool('c1', 'SubagentHandback')]), other(userLine('r', 5, [result('c1')])));
  assert.deepEqual(ofType(events, 'agent_done'), []);
});

test('the same message id on two agents counts for each', () => {
  const b: LineRecord = { ...said('v2', 1, 'm', 4), agent: 'b' };
  assert.equal(ofType(eventsOf(said('v1', 1, 'm', 4), b), 'token_delta').length, 2);
});

test('an interrupt on a plain user line is a direct stop, as a text block (D110)', () => {
  const marker = '[Request interrupted by user]';
  const forms: unknown[] = [[{ type: 'text', text: marker }], [{ type: 'text', text: '[Request interrupted by user for tool use]' }]];
  for (const content of forms) {
    const events = eventsOf(userLine('i', 4, content));
    assert.deepEqual(events.map((e) => e.type), ['agent_done']);
    assert.ok(events[0]?.event_id.endsWith(':a:stop:i'));
    assert.equal('source' in (events[0] ?? {}), false);
    assert.deepEqual(events[0]?.data, { interrupted: true }, 'a pane says what ended it (D127)');
  }
});

test('a marker can run to 80 characters and no further', () => {
  const marker = (length: number) => `[Request interrupted${'x'.repeat(length - 21)}]`;
  assert.equal(marker(80).length, 80);
  assert.deepEqual(eventsOf(userLine('i', 4, [{ type: 'text', text: marker(80) }])).map((e) => e.type), ['agent_done']);
  assert.deepEqual(eventsOf(userLine('i', 4, [{ type: 'text', text: marker(81) }])).map((e) => e.type), ['agent_spawned']);
});

test('a hook time rounds to the nearest millisecond', () => {
  const at = (t_recv: number) => eventsOf({ event: 'SessionEnd', t_recv, payload: { session_id: SID, reason: 'exit' } })[0]?.t_ms;
  assert.deepEqual([at(1.0004), at(1.0006)], [1000, 1001]);
});

test('a prompt of the exact marker is a start with its name, not a stop (D120)', () => {
  const marker = '[Request interrupted by user]';
  const events = eventsOf({ ...userLine('p', 4, marker), ...joined({ name: 'scout' }) });
  assert.deepEqual(events.map((e) => e.type), ['agent_spawned']);
  assert.equal((events[0]?.data['agent'] as { name: string }).name, 'scout');
});

test('a tool_result that mentions the marker only ends its call: real ones are tool output (D127)', () => {
  const block = { ...result('t'), content: '[Request interrupted by user for tool use]' };
  const events = eventsOf(userLine('i', 4, [block, { type: 'text', text: '[Request interrupted by user]' }]));
  assert.deepEqual(events.map((e) => e.type), ['tool_call']);
});

test('a prompt that mentions the marker is a start, not a stop', () => {
  const texts = [
    '[Request interrupted] and more [x]',
    `[Request interrupted ${'x'.repeat(100)}]`,
    'Request interrupted by user',
    '[Request interrupted by user',
    'see the note]',
  ];
  for (const text of texts) {
    assert.deepEqual(eventsOf(userLine('i', 4, [{ type: 'text', text }])).map((e) => e.type), ['agent_spawned'], text);
    assert.deepEqual(eventsOf(userLine('i', 4, text)).map((e) => e.type), ['agent_spawned'], text);
  }
});

test('an assistant line carrying the marker stops nothing', () => {
  const events = eventsOf(lineOf('a', 4, [{ type: 'text', text: '[Request interrupted by user]' }]));
  assert.deepEqual(ofType(events, 'agent_done'), []);
});

test('each plain user line is a start of its own; the same one replayed keeps its id', () => {
  const ids = (...records: LineRecord[]) => new Set(eventsOf(...records).map((e) => e.event_id));
  assert.equal(ids(userLine('p1', 0, 'go'), userLine('p2', 6, 'go')).size, 2);
  assert.equal(ids(userLine('p1', 0, 'go'), userLine('p1', 0, 'go')).size, 1);
});

test('an assistant line with only text makes nothing', () => {
  assert.deepEqual(eventsOf(lineOf('a', 1, [{ type: 'text', text: 'hi' }, { type: 'thinking' }])), []);
});

test('only a user line with no tool_result starts an agent', () => {
  const events = eventsOf(userLine('p', 0, 'go'), lineOf('a', 1, [{ type: 'text' }]), userLine('t', 2, [result('z')]));
  assert.equal(ofType(events, 'agent_spawned').length, 1);
});

const joined = (agent: object, more: object = {}) => ({ joined: { agent, ...more } as unknown as Joined });
const start = (extra: object = {}): LineRecord => ({ ...userLine('p', 0, 'go'), ...extra });

test('a start carries what ingest joined, without a version, and never the prompt', () => {
  const [event] = eventsOf(start(joined({ name: 'x', version: '1.0.0', profile: 'socrates' }, { task_summary: 'do it' })));
  assert.deepEqual(event?.data, { agent: { name: 'x', profile: 'socrates' }, task_summary: 'do it' });
  assert.equal(JSON.stringify(eventsOf(userLine('p', 0, 'SECRET PROMPT'))).includes('SECRET'), false);
});

test('a start with no name reads unknown, and a long name or summary keeps to its cap', () => {
  assert.equal((eventsOf(start())[0]?.data['agent'] as { name: string }).name, 'unknown');
  assert.equal((eventsOf(start(joined({ name: '' })))[0]?.data['agent'] as { name: string }).name, 'unknown');
  const [long] = eventsOf(start(joined({ name: 'n'.repeat(300) }, { task_summary: 's'.repeat(300) })));
  assert.equal((long?.data['agent'] as { name: string }).name.length, 128);
  assert.equal((long?.data['task_summary'] as string).length, 200);
  assert.equal('task_summary' in (eventsOf(start(joined({ name: 'x' }, { task_summary: '' })))[0]?.data ?? {}), false);
});

test('d13(c): a name and a task with runs of spaces, tabs, newlines and NBSP come out single-spaced (D230)', () => {
  const [event] = eventsOf(start(joined({ name: 'code  \t validator\u00a0\u00a0x' }, { task_summary: 'look\n\n  at\u00a0 this\tnow' })));
  assert.equal((event?.data['agent'] as { name: string }).name, 'code validator x');
  assert.equal(event?.data['task_summary'], 'look at this now');
  // Before `clean`: a tab or a newline would otherwise be drawn `�`; a braille blank is not whitespace, and stays.
  const [kept] = eventsOf(start(joined({ name: 'a\u2800\u2800b' })));
  assert.equal((kept?.data['agent'] as { name: string }).name, 'a\u2800\u2800b');
  // Before the cap: a padded name keeps its words.
  const [padded] = eventsOf(start(joined({ name: `${' '.repeat(200)}end` })));
  assert.equal((padded?.data['agent'] as { name: string }).name, ' end');
});

test('a start sent again late has its own id, or fold would drop the name as a repeat', () => {
  const late = start(joined({ name: 'x' }, { late: true }));
  assert.ok(eventsOf(late)[0]?.event_id.endsWith(':a:start:p:named'));
  assert.ok(eventsOf(start())[0]?.event_id.endsWith(':a:start:p'));
});

const finished = (second: number, agent: string | undefined = 'a'): StageRecord => ({
  event: 'Finished',
  t_recv: ms(second) / 1000,
  payload: { session_id: SID, agent_id: agent },
});

test('a finished flag is an inferred stop, timed by the file, with a stable id', () => {
  const [event] = eventsOf(finished(5));
  assert.deepEqual([event?.type, event?.t_ms, event?.source], ['agent_done', ms(5), { inferred: true }]);
  assert.equal(eventsOf(finished(5))[0]?.event_id, event?.event_id);
  assert.ok(event?.event_id.endsWith(`:a:fin:${ms(5)}`));
  assert.deepEqual(eventsOf({ event: 'Finished', t_recv: 1, payload: { session_id: SID } }), []);
});

test('a permission request blocks, and says only what it needs to', () => {
  const [event] = eventsOf({ event: 'PermissionRequest', t_recv: ms(2) / 1000, payload: { session_id: SID, agent_id: 'a', tool_name: 'Bash' } });
  const block = `perm:${ms(2)}`;
  assert.deepEqual([event?.type, event?.data], ['blocked', { block_id: block, subject: 'Bash' }]);
  assert.deepEqual(eventsOf({ event: 'PermissionRequest', t_recv: 1, payload: { session_id: SID } }), []);
  const [long] = eventsOf({ event: 'PermissionRequest', t_recv: 1, payload: { session_id: SID, agent_id: 'a', tool_name: 'x'.repeat(200) } });
  assert.equal((long?.data['subject'] as string).length, 120);
});

test('the session\'s end is one fact, its reason capped and never empty', () => {
  const end = (reason?: string) =>
    eventsOf({ event: 'SessionEnd', t_recv: 3, payload: { session_id: SID, ...(reason === undefined ? {} : { reason }) } })[0];
  assert.deepEqual([end('exit')?.type, end('exit')?.agent_instance_id, end('exit')?.data], ['session_ended', 'session', { reason: 'exit' }]);
  assert.equal((end('r'.repeat(200))?.data['reason'] as string).length, 60);
  assert.equal(end()?.data['reason'], 'unknown');
});

test('the old start and stop hooks say nothing: transcripts do', () => {
  for (const event of ['SubagentStart', 'SubagentStop']) {
    assert.deepEqual(eventsOf({ event, t_recv: 1, payload: { session_id: SID, agent_id: 'c' } }), []);
  }
});

test('an API error line is an agent_error keyed on the line, cleaned; a tool error is not one', () => {
  const flagged = (extra: object) => {
    const record = lineOf('e', 4, [{ type: 'text', text: 'API Error' }]);
    return { ...record, line: { ...record.line, ...extra } };
  };
  const [event] = ofType(eventsOf(flagged({ isApiErrorMessage: true, error: 'server_\u001b[2Jerror' })), 'agent_error');
  assert.deepEqual(event?.data, { kind: 'server_�[2Jerror' });
  assert.ok(event?.event_id.endsWith(':a:err:e'));
  const [long] = ofType(eventsOf(flagged({ isApiErrorMessage: true, error: 'e'.repeat(100) })), 'agent_error');
  assert.equal((long?.data['kind'] as string).length, 64);
  const failedTool = userLine('f', 4, [{ ...result('f'), is_error: true }]);
  const quiet = eventsOf(
    userLine('t', 4, [{ ...result('t'), is_error: true }]),
    { ...failedTool, line: { ...failedTool.line, error: 'tool failed' } },
    flagged({ error: 'server_error' }),
    flagged({ isApiErrorMessage: true, error: { x: 1 } }),
    flagged({ isApiErrorMessage: 'true', error: 'server_error' }),
  );
  assert.deepEqual(ofType(quiet, 'agent_error'), []);
});

test('an event names its session, instance and time, and its id its source', () => {
  const [event] = eventsOf(lineOf('u', 1, [tool('t', 'Bash')]));
  assert.deepEqual(event, {
    spec: 'agent-pane-event/0.3',
    event_id: 'ssssssss:a:t:start',
    t_ms: ms(1),
    session_id: SID,
    agent_instance_id: 'a',
    type: 'tool_call',
    data: { call_id: 't', tool: 'Bash', phase: 'start' },
  });
});

test('nothing an agent wrote reaches an event uncleaned, ids included', () => {
  const record: LineRecord = { ...lineOf('u\u001b', 1, [tool('t\u001b', 'Read', { file_path: '/w/x\u001b[2Jy\u202e.ts' })]), agent: 'a\u001b]0;x' };
  const text = JSON.stringify(eventsOf(record));
  assert.equal(/\\u001b|\u001b|\u202e/.test(text), false);
});

const snapshot = (carry: Carry) =>
  JSON.stringify([...carry], (_key, value: unknown) =>
    value instanceof Map || value instanceof Set ? [...value] : value,
  );

test('the carry it is given never changes', () => {
  const records = [
    said('v1', 1, 'm', 4),
    said('v2', 1, 'm', 9),
    lineOf('h', 2, [tool('c1', 'SubagentHandback')]),
    userLine('r', 3, [result('c1')]),
  ];
  let carry = EMPTY_CARRY;
  for (const record of records) {
    const before = snapshot(carry);
    const next = normalize(record, carry);
    assert.equal(snapshot(carry), before);
    carry = next.carry;
  }
  assert.equal(snapshot(EMPTY_CARRY), '[]');
});

test('the same record on the same carry gives the same events, so a restart gives the same ids', () => {
  const records = [userLine('p', 0, 'go'), said('v', 1, 'm', 4), lineOf('t', 2, [tool('c', 'Read', { file_path: '/w/a' })]), finished(5)];
  assert.deepEqual(feed(records).events, feed(records).events);
  const ids = feed(records).events.map((e) => e.event_id);
  assert.equal(new Set(ids).size, ids.length);
  const resumed = feed(records.slice(2)).events.map((e) => e.event_id);
  assert.deepEqual(resumed, ids.slice(-resumed.length));
});

test('the stages stay pure: no clock, no process, no I/O', () => {
  for (const file of ['append', 'normalize', 'sanitize']) {
    const source = readFileSync(new URL(`../../src/${file}.ts`, import.meta.url), 'utf8');
    const built = readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');
    assert.equal(/\b(Date\.now|new Date|performance|process\.|Math\.random|setTimeout)\b/.test(source), false, file);
    const imports = [...built.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    // D339: the theme package's hidden-character table is the one package import (D340).
    assert.deepEqual(imports.filter((name) => !['./append.js', './gate.js', './sanitize.js', '@uluops/agent-pane-theme/hidden'].includes(name ?? '')), [], file);
  }
  const gate = readFileSync(new URL('../src/gate.js', import.meta.url), 'utf8');
  assert.equal(/^import /m.test(gate), false, 'gate is the one module a stage shares with the shell');
});

test('every event from a real-shaped session passes the schema', () => {
  const root = realpathSync(tempDir('pane-normalize-'));
  const id = 'aaaaaaaa-0000-4000-8000-000000000001';
  const folder = join(root, id, 'subagents');
  mkdirSync(folder, { recursive: true });
  const agent = 'a16c5fbf1e4addb06';
  const lines = [
    { type: 'user', uuid: 'u', timestamp: at(0), message: { role: 'user', content: 'go' } },
    {
      type: 'assistant',
      uuid: 'a',
      timestamp: at(1),
      cwd: '/w',
      message: { id: 'm', usage: usage(4), content: [tool('t', 'Read', { file_path: '/w/a' }), tool('h', 'SubagentHandback')] },
    },
    { type: 'user', uuid: 'r', timestamp: at(2), message: { content: [result('t'), result('h')] } },
  ];
  writeFileSync(join(folder, `agent-${agent}.jsonl`), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  writeFileSync(join(folder, `agent-${agent}.meta.json`), '{"agentType":"x","description":"y","finished":true}');
  const transcript = join(root, `${id}.jsonl`);
  const { records } = new Ingest({ source: 'flag', sessionId: id, label: '-x', transcript, present: false }).poll();
  const { events } = feed(records);
  const schema = JSON.parse(readFileSync(new URL('../../schemas/event-0.3.schema.json', import.meta.url), 'utf8')) as object;
  const validate = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
  assert.deepEqual(
    [...new Set(events.map((e) => e.type))].sort(),
    ['agent_done', 'agent_spawned', 'file_touched', 'token_delta', 'tool_call'],
  );
  for (const event of events) assert.equal(validate(event), true, JSON.stringify(validate.errors));
});

test('clean replaces every format, surrogate and default-ignorable code point, and every control', () => {
  const hidden = /[\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\p{Cc}]/u;
  const missed: string[] = [];
  for (let code = 0; code <= 0x10ffff; code += 1) {
    const char = String.fromCodePoint(code);
    if (hidden.test(char) && clean(char) !== '�') missed.push(code.toString(16));
  }
  assert.deepEqual(missed, [], 'a Unicode release added one: extend HIDDEN');
});

test('clean leaves ordinary text alone', () => {
  for (const text of ['plain', 'naïve café', '日本語', '🙂', 'a/b.ts', 'tab space']) assert.equal(clean(text), text);
});

test('clean cuts by code point, so a cut cannot split a pair', () => {
  assert.equal(clean('🙂🙂🙂', 2), '🙂🙂');
  assert.equal(clean('abcd', 2), 'ab');
  assert.equal(clean('a'.repeat(600)).length, 512);
  assert.equal(clean('\ud83d'), '�', 'a lone surrogate');
});

test('cleanAll walks objects and arrays, and leaves numbers and keys', () => {
  assert.deepEqual(cleanAll({ a: ['x\u001b', { b: 1 }], c: true, d: null }), { a: ['x�', { b: 1 }], c: true, d: null });
  assert.deepEqual(Object.keys(cleanAll({ 'k\u001b': 1 })), ['k\u001b'], 'a key is the closed schema\'s job, not this one\'s');
});

test('ship run #70: the folder itself, spelled with its slash, is `.` and never an empty path', () => {
  assert.equal(relative('/w/', '/w'), '.');
  assert.equal(relative('/w/a.ts', '/w'), 'a.ts', 'control');
});
