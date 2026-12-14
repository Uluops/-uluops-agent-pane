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
import { catchUp, TRANSCRIPT_CAP } from '../src/catch_up.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { Ingest, type SourceRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac';
const AGENT = 'aceb2bcc760cccf99';
const META = { agentType: 'code-optimizer', description: 'Optimize the fold', finished: true };
const META_MTIME = 1_765_000_000_000;
const FIXTURE = readFileSync(new URL('test/fixtures/code-optimizer-5ce5fcb2.jsonl', root), 'utf8');

/** What the follower makes of the same agent file and meta.json, read to its end. */
function followed(text: string, meta: unknown = META): PaneEvent[] {
  const dir = realpathSync(tempDir('agent-pane-catch-up-'));
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `agent-${AGENT}.jsonl`), text);
  const metaPath = join(folder, `agent-${AGENT}.meta.json`);
  writeFileSync(metaPath, JSON.stringify(meta));
  utimesSync(metaPath, META_MTIME / 1000, META_MTIME / 1000);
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

const caught = (text: string, meta: unknown = META) => catchUp({ session: SID, agent: AGENT, text, meta, metaMtimeMs: META_MTIME });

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

test('without meta.json the agent is unnamed and not finished, as the follower has it', () => {
  const got = catchUp({ session: SID, agent: AGENT, text: FIXTURE });
  assert.equal(got.name, null);
  assert.ok(!got.events.some((e) => e.type === 'agent_spawned' && e.data['agent'] !== undefined && (e.data['agent'] as { name?: string }).name === 'code-optimizer'));
  const facts = foldAll(NO_FACTS, got.events).instances.get(AGENT);
  assert.ok(facts !== undefined && facts.tokens.output > 0);
});

test('the cap is what $.fs.read takes: 4 MiB', () => {
  assert.equal(TRANSCRIPT_CAP, 4 * 1024 * 1024);
});
