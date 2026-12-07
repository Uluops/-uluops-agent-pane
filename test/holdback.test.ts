// P-f1, h4 (recorder spec §3.9, D279): a read ends on a message. While an agent's file has more than a
// read took, `ingest` holds back the lines from the first line of the last message onward, so a replay
// read one chunk at a time draws what one read of the whole file draws. Each case asserts the state it
// is about first, so a fixture that drifts cannot pass by no longer reaching it.
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { foldAll, NO_FACTS, type Facts } from '../src/fold.js';
import { Ingest, type LineRecord, type SourceRecord } from '../src/ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from '../src/normalize.js';
import { READ_BUDGET } from '../src/tail.js';

const SID = 'aaaaaaaa-0000-4000-8000-0000000000f4';
const AGENT = 'a00000000000000f4';
const CHUNK = 1024 * 1024;
const T0 = Date.parse('2026-11-29T19:26:35.343Z');
const at = (seconds: number) => new Date(T0 + Math.round(seconds * 1000)).toISOString();

const usage = (output: number) => ({ input_tokens: 3, cache_creation_input_tokens: 2000, cache_read_input_tokens: 9000, output_tokens: output });
const user = (uuid: string, s: number, content: unknown = 'go') => ({ type: 'user', uuid, timestamp: at(s), version: '2.1.316', message: { content } });
const assistant = (uuid: string, s: number, id: string, output: number, content: unknown[]) => ({
  type: 'assistant',
  uuid,
  timestamp: at(s),
  version: '2.1.316',
  message: { id, usage: usage(output), content },
});
const read = (id: string) => ({ type: 'tool_use', id, name: 'Read', input: { file_path: `/w/${id}.ts` } });
const result = (id: string, content = '') => ({ type: 'tool_result', tool_use_id: id, content });

/**
 * `log-parallel-read.txt` (probe evidence 2026-11-29, Claude Code 2.1.316), synthesised: the evidence
 * keeps stamps, types and ids, not the transcript. One sentence, then four parallel `Read` calls, three
 * results stamped between the message's own call lines, then a report. `results` sizes each result.
 */
function parallelRead(prompt: string, results: readonly number[] = [0, 0, 0, 0]): object[] {
  const M1 = 'msg_011ChXmZqYD3YmLfwregt5Cq';
  const M2 = 'msg_011ChXmaAt3CmodnuJ1wb8XH';
  const big = (k: number) => 'y'.repeat(results[k] ?? 0);
  return [
    user('prompt', 0, prompt),
    user('prompt-2', 0.086),
    assistant('m1-text', 3.088, M1, 326, [{ type: 'text', text: 'Reading four files.' }]),
    assistant('m1-r1', 3.514, M1, 326, [read('r1')]),
    user('res-r1', 3.536, [result('r1', big(0))]),
    assistant('m1-r2', 3.812, M1, 326, [read('r2')]),
    user('res-r2', 3.831, [result('r2', big(1))]),
    assistant('m1-r3', 4.265, M1, 326, [read('r3')]),
    user('res-r3', 4.481, [result('r3', big(2))]),
    assistant('m1-r4', 4.738, M1, 326, [read('r4')]),
    user('res-r4', 4.763, [result('r4', big(3))]),
    assistant('m2-think', 17.438, M2, 307, [{ type: 'thinking', thinking: '' }]),
    assistant('m2-hand', 17.84, M2, 307, [{ type: 'tool_use', id: 'h', name: 'SubagentHandback', input: {} }]),
    user('res-h', 18.165, [result('h')]),
  ];
}
const M1_FIRST = 'm1-text';
const M1_LAST = 'm1-r4';
const text = (docs: readonly object[]) => docs.map((d) => `${JSON.stringify(d)}\n`).join('');
const bytes = (docs: readonly object[]) => Buffer.byteLength(text(docs));
const indexOfUuid = (docs: readonly object[], uuid: string) => docs.findIndex((d) => (d as { uuid: string }).uuid === uuid);

/**
 * The fixture with its prompt padded so the first 1 MiB chunk ends after M1's first line and before its
 * last, sized from the fixture's own line lengths: halfway between the two, or, where a big result sits
 * inside M1, 40 bytes past the first line's end (its next line is longer).
 */
function padded(results?: readonly number[]): object[] {
  const bare = parallelRead('', results);
  const after = bare.slice(1);
  const firstEnd = bytes(after.slice(0, indexOfUuid(after, M1_FIRST) + 1));
  const lastStart = bytes(after.slice(0, indexOfUuid(after, M1_LAST)));
  const boundary = results === undefined ? Math.floor((firstEnd + lastStart) / 2) : firstEnd + 40;
  return parallelRead('x'.repeat(CHUNK - boundary - bytes(bare.slice(0, 1))), results);
}

function session() {
  const dir = realpathSync(tempDir('agent-pane-hold-'));
  const transcript = join(dir, `${SID}.jsonl`);
  const folder = join(dir, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: false };
  const file = join(folder, `agent-${AGENT}.jsonl`);
  return { dir, binding, transcript, file, write: (docs: readonly object[]) => appendFileSync(file, text(docs)) };
}

/** Records through the stages, as a follower folds them. */
function factsOf(records: readonly SourceRecord[]): Facts {
  let carry: Carry = EMPTY_CARRY;
  const events: PaneEvent[] = [];
  for (const record of records) {
    const next = normalize(record, carry);
    carry = next.carry;
    events.push(...next.events);
  }
  return foldAll(NO_FACTS, events);
}

/** Polls at `budget` until caught up, keeping each poll's records apart. */
function drain(ingest: Ingest, budget?: number): { polls: SourceRecord[][]; more: boolean[] } {
  const polls: SourceRecord[][] = [];
  const more: boolean[] = [];
  for (let k = 0; k < 64; k += 1) {
    const got = ingest.poll(budget);
    polls.push(got.records);
    more.push(got.more);
    if (!got.more) return { polls, more };
  }
  throw new Error('no end in 64 polls');
}
const isLine = (r: SourceRecord): r is LineRecord => r.event === 'line' && 'line' in r;
const uuids = (records: readonly SourceRecord[]) => records.flatMap((r) => (isLine(r) ? [String(r.line['uuid'])] : []));
const lineOf = (records: readonly SourceRecord[], uuid: string) =>
  records.filter(isLine).find((r) => r.line['uuid'] === uuid);
const m1Delta = (records: readonly SourceRecord[]) => {
  let carry: Carry = EMPTY_CARRY;
  for (const record of records) {
    const next = normalize(record, carry);
    carry = next.carry;
    const found = next.events.find((e) => e.type === 'token_delta' && e.event_id.endsWith(`tok:${M1_FIRST}`));
    if (found !== undefined) return found;
  }
  return undefined;
};

test('h4: one chunk a read draws what one whole read draws, and M1 ends at its last line in both', () => {
  const docs = padded();
  const s = session();
  s.write(docs);
  const chunked = new Ingest(s.binding);
  // The precondition: the first read passes the prompt, holds M1's first line, and has not reached its last.
  const first = chunked.poll(CHUNK);
  assert.equal(first.more, true);
  assert.ok(uuids(first.records).includes('prompt'), 'the padding line is passed on');
  assert.ok(!uuids(first.records).includes(M1_FIRST), 'M1 is held');
  const consumed = chunked.consumed(AGENT) as number;
  assert.ok(consumed >= bytes(docs.slice(0, indexOfUuid(docs, M1_FIRST) + 1)), 'the read took M1\'s first line');
  assert.ok(consumed < bytes(docs.slice(0, indexOfUuid(docs, M1_LAST) + 1)), 'and not its last');
  const rest = drain(chunked, CHUNK);
  const chunkedRecords = [...first.records, ...rest.polls.flat()];
  const whole = drain(new Ingest(s.binding)).polls.flat();
  assert.equal(drain(new Ingest(s.binding)).polls.length, 1, 'one read at READ_BUDGET takes the file');
  assert.deepEqual(factsOf(chunkedRecords), factsOf(whole));
  for (const records of [chunkedRecords, whole]) {
    const delta = m1Delta(records);
    assert.deepEqual([delta?.data['from_ms'], delta?.data['to_ms']], [T0 + 86, Date.parse(at(4.738))]);
  }
  // Every M1 line carries its message's last stamp; a user line carries none.
  for (const uuid of ['m1-text', 'm1-r2', 'm1-r4']) assert.equal(lineOf(chunkedRecords, uuid)?.message_last_ms, Date.parse(at(4.738)));
  assert.equal(lineOf(chunkedRecords, 'res-r1')?.message_last_ms, undefined);
  assert.equal(lineOf(chunkedRecords, 'm2-think')?.message_last_ms, Date.parse(at(17.84)));
});

test('h4: a message spanning three chunks is held across two reads and passed on whole', () => {
  // r1's result is 1.2 MiB, so M1 runs from the first chunk through the third.
  const docs = padded([1.2 * CHUNK, 0, 0, 0]);
  const s = session();
  s.write(docs);
  const ingest = new Ingest(s.binding);
  const { polls, more } = drain(ingest, CHUNK);
  const firstAt = polls.findIndex((records) => uuids(records).includes(M1_FIRST));
  assert.ok(firstAt >= 2, `M1 waits two reads (passed at read ${firstAt})`);
  assert.ok(uuids(polls[firstAt] ?? []).includes(M1_LAST), 'and is passed on whole');
  assert.equal(more[0], true);
  assert.deepEqual(factsOf(polls.flat()), factsOf(drain(new Ingest(s.binding)).polls.flat()));
});

test('h4: a read the main transcript left no budget for keeps what is held', () => {
  const docs = padded();
  const s = session();
  s.write(docs);
  writeFileSync(s.transcript, '');
  const ingest = new Ingest(s.binding);
  const first = ingest.poll(CHUNK);
  assert.ok(!uuids(first.records).includes(M1_FIRST), 'M1 is held');
  // The main transcript grows past a chunk, so the next poll spends its budget there first.
  appendFileSync(s.transcript, text([user('main', 0, 'z'.repeat(1.5 * CHUNK))]));
  const before = ingest.consumed(AGENT);
  const starved = ingest.poll(CHUNK);
  assert.equal(ingest.consumed(AGENT), before, 'the agent read got no bytes');
  assert.equal(starved.more, true);
  assert.deepEqual(uuids(starved.records), [], 'nothing held is passed on');
  const rest = drain(ingest, CHUNK).polls.flat();
  assert.deepEqual(factsOf([...first.records, ...rest]), factsOf(drain(new Ingest(s.binding)).polls.flat()));
});

test('h4: a refused file keeps what is held until a read of it succeeds', (t) => {
  const docs = padded();
  const s = session();
  s.write(docs);
  const ingest = new Ingest(s.binding);
  const first = ingest.poll(CHUNK);
  assert.ok(!uuids(first.records).includes(M1_FIRST), 'M1 is held');
  chmodSync(s.file, 0o000);
  t.after(() => chmodSync(s.file, 0o644));
  const refused = ingest.poll(CHUNK);
  assert.equal(ingest.refused, 1, 'the file is refused');
  assert.deepEqual(uuids(refused.records), [], 'nothing held is passed on');
  chmodSync(s.file, 0o644);
  const rest = drain(ingest, CHUNK).polls.flat();
  assert.deepEqual(factsOf([...first.records, ...rest]), factsOf(drain(new Ingest(s.binding)).polls.flat()));
});

test('h4: a restart while lines are held drops them, and the re-read equals a fresh replay', () => {
  const docs = padded();
  const s = session();
  s.write(docs);
  const ingest = new Ingest(s.binding);
  const first = ingest.poll(CHUNK);
  assert.ok(!uuids(first.records).includes(M1_FIRST), 'M1 is held');
  // The file is replaced by a shorter one: the prompt, then a different message, M3.
  const replacement = [...docs.slice(0, 2), assistant('m3', 5, 'msg_M3', 40, [read('r9')]), user('res-r9', 6, [result('r9')])];
  const next = join(s.dir, 'next.jsonl');
  writeFileSync(next, text(replacement));
  renameSync(next, s.file);
  const rest = drain(ingest, CHUNK).polls.flat();
  assert.ok(!uuids(rest).includes(M1_FIRST), 'the held M1 is gone with the file');
  const fresh = drain(new Ingest(s.binding)).polls.flat();
  assert.deepEqual(factsOf([...first.records, ...rest]), factsOf(fresh));
});

test('h4: held lines over READ_BUDGET are passed on whole, before the next message is read', () => {
  // Four 3 MiB results inside M1's extent: held, it passes the 8 MiB cap at the third.
  const big = 3 * CHUNK;
  const docs = padded([big, big, big, big]);
  assert.ok(bytes(docs.slice(indexOfUuid(docs, M1_FIRST), indexOfUuid(docs, 'm2-think'))) > READ_BUDGET, 'M1 outgrows the cap');
  const s = session();
  s.write(docs);
  const { polls, more } = drain(new Ingest(s.binding), CHUNK);
  const firstAt = polls.findIndex((records) => uuids(records).includes(M1_FIRST));
  assert.ok(firstAt >= 0 && more[firstAt] === true, `M1's first line is passed while the file has more (read ${firstAt})`);
  assert.ok(!polls.slice(0, firstAt + 1).some((records) => uuids(records).includes('m2-think')), 'before the next message was read');
  // Passed whole: every held line goes at once, marked with the last M1 stamp among them (a stated limit).
  const passed = polls[firstAt] ?? [];
  assert.deepEqual(uuids(passed).slice(0, 2), [M1_FIRST, 'm1-r1']);
  const lastSoFar = passed.filter(isLine).reverse().find((r) => String(r.line['uuid']).startsWith('m1-'));
  assert.equal(lineOf(passed, M1_FIRST)?.message_last_ms, Date.parse(String(lastSoFar?.line['timestamp'])));
});
