// R3-3 (main spec §11.1, D316): catch-up from a transcript for an agent the in-session pane did not see spawn.
// The core half of the exit: the events `catchUp` makes from a file read whole are the events the follower
// (`Ingest` -> `normalize`) makes from the same bytes, every one passes the event schema, and a line still
// being written waits. The `$.fs` half (the 4 MiB cap, links, FIFOs, one source per agent, a session from
// before the load) is the plugin's own test (`plugin/tests/catch-up.test.tsx`), since only the hooks runtime
// has `$.fs`.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { catchUp, nameOf, TRANSCRIPT_CAP } from '../src/catch_up.js';
import { Pipeline } from '../src/pipeline.js';
import { Ingest, type SourceRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac';
const AGENT = 'aceb2bcc760cccf99';
const META = { agentType: 'code-optimizer', description: 'Optimize the fold', finished: true };
const META_MTIME = 1_765_000_000_000;
const FIXTURE = readFileSync(new URL('test/fixtures/code-optimizer-5ce5fcb2.jsonl', root), 'utf8');

/** What the follower makes of the same agent file and meta.json, read to its end. */
/** No meta.json at all: a sentinel, since `undefined` would take a parameter's default. */
const NO_META = Symbol('no meta.json');

function followed(text: string, given: unknown = META, raw?: string): PaneEvent[] {
  const meta = given === NO_META ? undefined : given;
  const dir = realpathSync(tempDir('agent-pane-catch-up-'));
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `agent-${AGENT}.jsonl`), text);
  const metaPath = join(folder, `agent-${AGENT}.meta.json`);
  if (meta !== undefined || raw !== undefined) {
    writeFileSync(metaPath, raw ?? JSON.stringify(meta));
    utimesSync(metaPath, META_MTIME / 1000, META_MTIME / 1000);
  }
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript: join(dir, `${SID}.jsonl`), present: false };
  const ingest = new Ingest(binding);
  const records: SourceRecord[] = [];
  for (let read = ingest.poll(); ; read = ingest.poll()) {
    records.push(...read.records);
    if (!read.more) break;
  }
  let carry: Carry = EMPTY_CARRY;
  return records.flatMap((record) => {
    const next = normalize(record, carry);
    carry = next.carry;
    return next.events;
  });
}

const caught = (text: string, meta: unknown = META) =>
  catchUp({ session: SID, agent: AGENT, text, ...(meta === NO_META ? {} : { meta, metaMtimeMs: META_MTIME }) });

test('R3-3: a transcript read whole makes the events the follower makes from the same bytes', () => {
  const want = followed(FIXTURE);
  const got = caught(FIXTURE);
  // Not inert: the agent was named, spent, called tools and finished.
  const types = new Set(want.map((e) => e.type));
  for (const type of ['agent_spawned', 'token_delta', 'tool_call', 'agent_done']) assert.ok(types.has(type), `${type} in the follower's events`);
  assert.deepEqual(got.events, want);
  assert.equal(got.name, 'code-optimizer');
  assert.deepEqual([got.skipped, got.unfinished, got.stopped], [0, 0, {}]);
});

test('R3-3 control: a changed line changes the events, so the equality above can fail', () => {
  const want = followed(FIXTURE);
  const changed = FIXTURE.replace('"output_tokens":', '"output_tokens":1');
  assert.notEqual(changed, FIXTURE);
  assert.notDeepEqual(caught(changed).events, want);
});

test('every caught-up event passes the closed event schema', () => {
  const schema = JSON.parse(readFileSync(new URL('schemas/event-0.3.schema.json', root), 'utf8')) as object;
  const validate = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
  const { events } = caught(FIXTURE);
  assert.ok(events.length > 10);
  for (const event of events) assert.ok(validate(event), `${event.type}: ${JSON.stringify(validate.errors)}`);
});

test('a line still being written waits: it counts only at its newline, as the follower reads it', () => {
  const lines = FIXTURE.split('\n').filter((l) => l !== '');
  const last = lines.at(-1) as string;
  const cut = `${lines.slice(0, -1).join('\n')}\n${last.slice(0, 40)}`;
  const got = caught(cut);
  assert.equal(got.unfinished, 40);
  assert.equal(got.skipped, 0);
  const whole = `${lines.slice(0, -1).join('\n')}\n`;
  assert.deepEqual(got.events, caught(whole).events);
  // And the same line, finished, makes something more.
  assert.ok(caught(FIXTURE).events.length > got.events.length);
});

test('a line that does not parse is counted, never thrown', () => {
  const got = caught(`not json\n${FIXTURE}`);
  assert.equal(got.skipped, 1);
  assert.deepEqual(got.events, caught(FIXTURE).events);
});

test('the equality holds for every meta.json shape and line form the follower meets (run #47)', () => {
  const lines = FIXTURE.split('\n').filter((l) => l !== '');
  const blank = `${lines[0]}\n\n${lines.slice(1).join('\n')}\n`;
  const cases: { name: string; text: string; meta: unknown }[] = [
    { name: 'finished', text: FIXTURE, meta: META },
    { name: 'not finished', text: FIXTURE, meta: { agentType: 'code-optimizer', description: 'Optimize the fold', finished: false } },
    { name: 'finished as a string', text: FIXTURE, meta: { agentType: 'code-optimizer', finished: 'yes' } },
    { name: 'no description', text: FIXTURE, meta: { agentType: 'code-optimizer' } },
    { name: 'no agentType', text: FIXTURE, meta: { description: 'Optimize the fold' } },
    { name: 'an array', text: FIXTURE, meta: [1, 2] },
    { name: 'no meta.json', text: FIXTURE, meta: NO_META },
    { name: 'a blank line', text: blank, meta: META },
    { name: 'empty text', text: '', meta: META },
  ];
  for (const { name, text, meta } of cases) assert.deepEqual(caught(text, meta).events, followed(text, meta), name);
  // Not inert: the cases differ from one another where the follower does.
  assert.notDeepEqual(followed(FIXTURE, META), followed(FIXTURE, NO_META));
  assert.notDeepEqual(followed(FIXTURE, META), followed(FIXTURE, { agentType: 'code-optimizer', finished: false }));
});

test('without meta.json the agent is unnamed and its stop is not inferred', () => {
  const got = caught(FIXTURE, NO_META);
  assert.equal(got.name, null);
  const spawned = got.events.filter((e) => e.type === 'agent_spawned');
  assert.ok(spawned.length > 0);
  for (const e of spawned) assert.equal((e.data['agent'] as { name: string }).name, 'unknown');
  assert.ok(!got.events.some((e) => e.type === 'agent_done' && e.source?.inferred === true));
  assert.ok(caught(FIXTURE).events.some((e) => e.type === 'agent_done' && e.source?.inferred === true));
});

test('what a line loses is counted: a usage line of another type, a bad block, a stopped source, bad meta', () => {
  const lines = FIXTURE.split('\n').filter((l) => l !== '');
  const usageElsewhere = JSON.stringify({ type: 'system', timestamp: '2026-11-08T17:27:12.700Z', message: { usage: { output_tokens: 3 } } });
  const assistant = JSON.parse(lines[2] as string) as { message: { content: unknown[] } };
  assistant.message.content.push({ type: 'tool_use', id: '', name: 'Bash', input: {} });
  const text = [lines[0], usageElsewhere, lines[1], JSON.stringify(assistant), ...lines.slice(3)].join('\n').concat('\n');
  const got = caught(text, { agentType: 7 });
  assert.equal(got.skipped, 1);
  assert.ok(Object.values(got.lostBlocks).reduce((a, b) => a + b, 0) >= 1, JSON.stringify(got.lostBlocks));
  assert.ok(Object.keys(got.stopped).length >= 1, JSON.stringify(got.stopped));
  assert.equal(got.stopped['names'], 'agentType');
});

test('ship run #76: lines read as nothing stop the transcript, as they do in the terminal', () => {
  assert.ok(FIXTURE.includes('"type":"user"'), 'the fixture has user lines to rename');
  const renamed = caught(FIXTURE.replaceAll('"type":"user"', '"type":"user_v2"'));
  assert.equal(renamed.stopped['lines'], 'no user line');
  assert.equal(renamed.skipped, 0, 'nothing else tells of it');
});

test('the name is cleaned and capped before anyone keeps it (run #47)', () => {
  assert.equal(nameOf({ agentType: 'code\u001b[31m-optimizer' })?.includes('\u001b'), false);
  assert.equal(nameOf({ agentType: 'a\n\tb' }), 'a b');
  assert.equal([...(nameOf({ agentType: 'x'.repeat(500) }) ?? '')].length <= 128, true);
  // `normalize`'s rule for `agent_spawned`: only an empty name is 'unknown'; spaces collapse to one.
  assert.equal(nameOf({ agentType: '' }), 'unknown');
  assert.equal(nameOf({ agentType: '   ' }), ' ');
  assert.equal(nameOf({ description: 'no type' }), null);
  assert.equal(nameOf(undefined), null);
  // The name `catchUp` reports is that one.
  assert.equal(caught(FIXTURE, { agentType: 'a\u202eb' }).name, nameOf({ agentType: 'a\u202eb' }));
});

test('the cap is what $.fs.read takes: 4 MiB', () => {
  assert.equal(TRANSCRIPT_CAP, 4 * 1024 * 1024);
});

// --- a fork's inherited lines (D298, D355) ---------------------------------------------------------

const at = (s: number) => new Date(1_765_000_000_000 + s * 1000).toISOString();
const reply = (s: number, id: string, block: object, by?: string) => ({
  type: 'assistant', uuid: `u${s}`, timestamp: at(s), sessionId: SID, version: '2.1.354', cwd: '/w', ...(by === undefined ? {} : { attributionAgent: by }),
  message: { id, model: 'claude-x', content: [block], usage: { input_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 7 } },
});
const said = (s: number, content: unknown) => ({ type: 'user', uuid: `u${s}`, timestamp: at(s), sessionId: SID, version: '2.1.354', cwd: '/w', message: { role: 'user', content } });
const call = (id: string, name = 'Read') => ({ type: 'tool_use', id, name, input: { file_path: '/w/parent.txt' } });
const done = (id: string) => ({ type: 'tool_result', tool_use_id: id, content: 'ok' });
const BOUNDARY = said(5, [done('p2'), { type: 'text', text: '<fork-boilerplate>\nYou are a fork.' }]);
const OWN = [reply(6, 'own', { type: 'text', text: 'mine' }, 'fork')];
/** A subagent's fork: the parent's prompt, a call and its result, then the call that made the fork. */
const FROM_AGENT = [said(1, 'the parent\'s task'), reply(2, 'm1', call('p1'), 'general-purpose'), said(3, [done('p1')]), reply(4, 'm2', call('p2', 'Agent'), 'general-purpose'), BOUNDARY, ...OWN];
const FROM_MAIN = [{ type: 'fork-context-ref', agentId: AGENT, contextLength: 9 }, reply(4, 'm2', call('p2', 'Agent')), BOUNDARY, ...OWN];
const FORK = { agentType: 'fork', isFork: true };
const lines = (all: readonly object[]) => all.map((l) => `${JSON.stringify(l)}\n`).join('');
const seen = (events: readonly PaneEvent[]) => events.map((e) => [e.type, e.t_ms - 1_765_000_000_000]);
const ALONE = [['agent_spawned', 5000], ['token_delta', 6000]];

test('a fork\'s inherited lines make no event of any kind, and its own prompt is its start (D298, D355)', () => {
  for (const [name, all, meta] of [['a subagent\'s', FROM_AGENT, FORK], ['the main thread\'s', FROM_MAIN, FORK], ['the main thread\'s, no meta.json', FROM_MAIN, NO_META]] as const) {
    const got = caught(lines(all), meta);
    assert.deepEqual(seen(got.events), ALONE, name);
    assert.deepEqual(got.events, followed(lines(all), meta), `${name}: the follower agrees`);
    assert.deepEqual([got.skipped, got.stopped], [0, {}], name);
  }
});

test('control: the same lines are all read for an agent that is not a fork', () => {
  const { isFork: _, ...plain } = FORK;
  const types = seen(caught(lines(FROM_AGENT), plain).events).map(([type]) => type);
  assert.deepEqual([types.filter((t) => t === 'token_delta').length, types.filter((t) => t === 'tool_call').length, types.filter((t) => t === 'file_touched').length], [3, 4, 1]);
  assert.deepEqual(caught(lines(FROM_AGENT), plain).events, followed(lines(FROM_AGENT), plain));
});

test('a fork whose prompt is not recognized is read from its first own reply, not lost', () => {
  const odd = FROM_AGENT.map((l) => (l === BOUNDARY ? said(5, [done('p2'), { type: 'text', text: '<renamed>' }]) : l));
  assert.deepEqual(seen(caught(lines(odd), FORK).events), [['token_delta', 6000]]);
});

test('a prompt that only mentions the mark ends nothing', () => {
  const quoted = [said(1, [{ type: 'text', text: 'about <fork-boilerplate>' }]), ...FROM_AGENT.slice(1)];
  assert.deepEqual(seen(caught(lines(quoted), FORK).events), ALONE);
});

test('a fork with no reply yet shows none of its parent\'s words as its report', () => {
  const parent = reply(2, 'm1', { type: 'text', text: 'the parent said this' }, 'general-purpose');
  assert.equal(caught(lines([said(1, 'task'), parent]), FORK).body, null);
  assert.equal(caught(lines([said(1, 'task'), parent]), { agentType: 'x' }).bodyText, 'the parent said this', 'control');
});

test('a fork\'s file that starts over is read as a fork again', () => {
  const dir = realpathSync(tempDir('agent-pane-fork-'));
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `agent-${AGENT}.jsonl`);
  writeFileSync(join(folder, `agent-${AGENT}.meta.json`), JSON.stringify(FORK));
  writeFileSync(file, lines(FROM_AGENT));
  const ingest = new Ingest({ source: 'flag', sessionId: SID, label: '-x', transcript: join(dir, `${SID}.jsonl`), present: false });
  assert.equal(ingest.poll().records.length, 2);
  writeFileSync(file, lines(FROM_AGENT.slice(0, 4)));
  assert.equal(ingest.poll().records.length, 0, 'shorter, so read again from the top: the parent\'s lines alone');
});

/** A session whose one agent is `FROM_AGENT`'s fork, and a pipeline over it with a spool. */
function forkSession(text: string) {
  const dir = realpathSync(tempDir('agent-pane-late-fork-'));
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const spool = join(dir, 'spool.jsonl');
  writeFileSync(spool, `${JSON.stringify({ event: 'PermissionRequest', t_recv: 1_765_000_001, payload: { session_id: SID, tool_name: 'Bash' } })}\n`);
  writeFileSync(join(folder, `agent-${AGENT}.jsonl`), text);
  const transcript = join(dir, `${SID}.jsonl`);
  writeFileSync(transcript, '');
  const pipeline = new Pipeline({ source: 'flag', sessionId: SID, label: '-x', transcript, present: true }, spool);
  const settle = () => { for (let n = 0; n < 6; n += 1) pipeline.step(); };
  const told = () => { const a = pipeline.facts.instances.get(AGENT); return [a?.tokens.output, a?.tools.count]; };
  return { pipeline, settle, told, meta: join(folder, `agent-${AGENT}.meta.json`), file: join(folder, `agent-${AGENT}.jsonl`) };
}

test('ship run #77: a fork whose meta.json comes late, or half-written, is not left with its parent\'s tokens', () => {
  // Its own prompt not written yet, so only the late meta.json can tell.
  for (const [name, early] of [['absent', undefined], ['half-written', JSON.stringify(FORK).slice(0, 12)]] as const) {
    const s = forkSession(lines(FROM_AGENT.slice(0, 4)));
    if (early !== undefined) writeFileSync(s.meta, early);
    s.settle();
    assert.deepEqual(s.told(), [14, 2], `${name}: control, the parent's lines were counted`);
    writeFileSync(s.meta, JSON.stringify({ ...FORK, finished: true }));
    writeFileSync(s.file, lines(FROM_AGENT));
    assert.equal(s.pipeline.step().more, true, `${name}: read again at once`);
    s.settle();
    assert.deepEqual(s.told(), [7, 0], name);
    assert.equal(s.pipeline.caughtUp, true);
    assert.equal(s.pipeline.mainThread.blocks.length, 1, `${name}: the hooks' records are read again too`);
    assert.ok(s.pipeline.facts.instances.get(AGENT)?.report, `${name}: and its report`);
  }
});

test('ship run #77: a fork told of after its report was read keeps its report, with not one byte more in its file', () => {
  const s = forkSession(lines(FROM_AGENT));
  writeFileSync(s.meta, JSON.stringify({ agentType: 'x', finished: true }));
  s.settle();
  assert.deepEqual(s.told(), [21, 2], 'control: read as no fork');
  assert.ok(s.pipeline.facts.instances.get(AGENT)?.report, 'control: its report was read');
  writeFileSync(s.meta, JSON.stringify({ ...FORK, finished: true }));
  s.settle();
  assert.deepEqual(s.told(), [7, 0]);
  assert.ok(s.pipeline.facts.instances.get(AGENT)?.report, 'read again, at the same size');
});

test('ship run #77: a fork with no meta.json is known by its own prompt; a meta.json that says otherwise is believed', () => {
  const s = forkSession(lines(FROM_AGENT));
  s.settle();
  assert.deepEqual(s.told(), [7, 0]);
  assert.deepEqual(seen(caught(lines(FROM_AGENT), NO_META).events), ALONE, 'catch-up agrees');
  assert.deepEqual(seen(caught(lines(FROM_AGENT), null).events), ALONE, 'and with one it could not read');
  assert.equal(caught(lines(FROM_AGENT), null).stopped['names'], 'meta.json shape');
  const plain = forkSession(lines(FROM_AGENT));
  writeFileSync(plain.meta, JSON.stringify({ agentType: 'x' }));
  plain.settle();
  assert.deepEqual(plain.told(), [21, 2]);
});
