// DA-2 (dashboard spec §7): `Tail.read` stops at its budget; D311's transcript end (a `cost-state` line, dated
// by what follows it or by the file's mtime); a spool prompt after an end as activity (DB-39); the title; and
// your turn's facts (DB-59, DB-66, DB-68, DB-72). Each test names the control the spec gives it; the controls
// that need a code change are mutants in `test/mutants.ts` under the same words.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, realpathSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { endOf, finished, mainActivityAt, mainBlock, standingEnd, stoppedAt } from '../src/derive.js';
import { Ingest, reportedTasks, TITLE_CAP, type SourceRecord } from '../src/ingest.js';
import { Pipeline } from '../src/pipeline.js';
import { Tail } from '../src/tail.js';

const SID = 'aaaaaaaa-0000-4000-8000-000000000002';
const AGENT = 'a16c5fbf1e4addb07';
const T0 = Date.parse('2026-12-07T00:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 };
const KB = 1024;

/** The real key set (C-6, and 228 of 228 in a 2026-12-07 census): twelve keys, no `timestamp`. */
const COST_STATE = {
  type: 'cost-state',
  sessionId: SID,
  startTime: '2026-12-07T00:00:00.000Z',
  totalCostUSD: 0.5,
  totalAPIDuration: 1000,
  totalAPIDurationWithoutRetries: 900,
  totalDuration: 5000,
  totalToolDuration: 100,
  totalLinesAdded: 1,
  totalLinesRemoved: 0,
  hasUnknownModelCost: false,
  modelUsage: {},
};
const reply = (ms: number, id: string, content: object[] = []) => ({ type: 'assistant', uuid: `a-${id}`, timestamp: at(ms), message: { id, usage, content } });
const typed = (ms: number) => ({ type: 'user', uuid: `u-${ms}`, timestamp: at(ms), message: { content: 'go on' } });
const snapshot = (ms: number) => ({ type: 'file-history-snapshot', messageId: 'x', snapshot: { timestamp: at(ms) } });
const turnEnd = (ms: number, extra: object = {}) => ({ type: 'system', subtype: 'turn_duration', durationMs: 10, timestamp: at(ms), ...extra });
const bash = (ms: number, id: string, input: object = { command: 'npm run dev', run_in_background: true }) =>
  reply(ms, `m-${id}`, [{ type: 'tool_use', id, name: 'Bash', input }]);
const readCall = (ms: number, id: string) => reply(ms, `m-${id}`, [{ type: 'tool_use', id, name: 'Read', input: { file_path: '/w/c11.py' } }]);
const result = (ms: number, id: string, text: string, toolUseResult?: object) => ({
  type: 'user',
  uuid: `r-${id}`,
  timestamp: at(ms),
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] },
  ...(toolUseResult === undefined ? {} : { toolUseResult }),
});
const report = (id: string) => `<task-notification><task-id>${id}</task-id><status>completed</status><summary>done</summary></task-notification>`;
const queued = (ms: number, id: string) => ({ type: 'queue-operation', operation: 'enqueue', timestamp: at(ms), content: report(id) });
const userReport = (ms: number, id: string) => ({ type: 'user', uuid: `n-${id}`, timestamp: at(ms), message: { content: report(id) } });
const attached = (ms: number, id: string) => ({ type: 'attachment', uuid: `t-${id}`, timestamp: at(ms), attachment: { type: 'queued_command', prompt: report(id) } });

const jsonl = (lines: readonly (object | string)[]) => lines.map((l) => `${typeof l === 'string' ? l : JSON.stringify(l)}\n`).join('');
const pad = (bytes: number) => JSON.stringify({ type: 'progress', pad: 'x'.repeat(bytes - 30) });

/** One session laid out as Claude Code writes it: main transcript, a subagents folder, and a spool beside. */
function session() {
  const dir = realpathSync(tempDir('agent-pane-end-'));
  const transcript = join(dir, `${SID}.jsonl`);
  mkdirSync(join(dir, SID, 'subagents'), { recursive: true });
  const agent = join(dir, SID, 'subagents', `agent-${AGENT}.jsonl`);
  const spool = join(dir, 'spool.jsonl');
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: true };
  return {
    dir,
    binding,
    transcript,
    spool,
    main: (...lines: (object | string)[]) => appendFileSync(transcript, jsonl(lines)),
    agent: (...lines: object[]) => appendFileSync(agent, jsonl(lines)),
    prompt: (ms: number, agentId?: string) =>
      appendFileSync(spool, jsonl([{ event: 'PermissionRequest', t_recv: (T0 + ms) / 1000, payload: { session_id: SID, tool_name: 'Bash', ...(agentId === undefined ? {} : { agent_id: agentId }) } }])),
    mtime: (ms: number) => utimesSync(transcript, (T0 + ms) / 1000, (T0 + ms) / 1000),
    /** Replaces the main transcript with a new file (a new inode): `Tail` reads it as a restart. */
    replace: (...lines: (object | string)[]) => {
      const next = join(dir, 'next.jsonl');
      writeFileSync(next, jsonl(lines));
      renameSync(next, transcript);
    },
  };
}

const ends = (records: readonly SourceRecord[]) => records.filter((r) => r.event === 'SessionEnd').map((r) => Math.round((r as { t_recv: number }).t_recv * 1000) - T0);

/** Polls until caught up, keeping every record. */
function drain(ingest: Ingest, budget?: number): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (let k = 0; k < 256; k += 1) {
    const got = ingest.poll(budget);
    records.push(...got.records);
    if (!got.more) return records;
  }
  throw new Error('no end in 256 polls');
}

function settled(pipeline: Pipeline): void {
  for (let k = 0; k < 256 && pipeline.step().more; k += 1);
}

// --- Tail.read stops at its budget (DB-31) -------------------------------------------------------

test('DA-2: Tail.read(256 KB) reads at most 256 KB, cutting a chunk, and holds the line it cut', () => {
  const s = session();
  const lines = Array.from({ length: 40 }, (_, i) => `${String(i).padStart(2, '0')}${'y'.repeat(50 * KB)}`);
  writeFileSync(s.transcript, jsonl(lines));
  const tail = new Tail(s.transcript);
  const first = tail.read(256 * KB);
  assert.equal(first.bytes, 256 * KB, 'a whole 1 MiB chunk is the old read');
  assert.equal(first.more, true);
  const got = [...first.lines];
  for (let read = tail.read(256 * KB); ; read = tail.read(256 * KB)) {
    assert.ok(read.bytes <= 256 * KB, `${read.bytes}`);
    got.push(...read.lines);
    if (!read.more) break;
  }
  assert.deepEqual(got, lines, 'no line lost or repeated across the cuts');
});

test('DA-2: with 2 MiB of main backlog holding a prompt’s answer, a 256 KB poll never shows main BLOCKED', () => {
  // Control (mutant "the spool is read with the whole budget, before the transcript has been read"): the
  // prompt is read while its answer is still in the unread backlog, and BLOCKED shows.
  const s = session();
  s.main(bash(1000, 'b1', { command: 'make' }), ...Array.from({ length: 20 }, () => pad(100 * KB)), result(3000, 'b1', 'ok'));
  s.prompt(2000);
  const ingest = new Ingest(s.binding, s.spool);
  let polls = 0;
  for (let more = true; more; polls += 1) {
    more = ingest.poll(256 * KB).more;
    assert.equal(mainBlock(ingest.mainThread), null, `poll ${polls}`);
  }
  assert.ok(polls >= 8, `the backlog took ${polls} polls`);
  assert.deepEqual(ingest.mainThread.blocks, [T0 + 2000], 'the prompt was read, and closed by its answer');
});

// --- D311: the transcript end --------------------------------------------------------------------

test('DA-2: a cost-state last in its file is dated by the mtime, so an earlier subagent line does not outrank it', () => {
  // Fails on bc7f159: no transcript end exists.
  const s = session();
  s.main(typed(0), reply(1000, 'm1'), COST_STATE);
  s.agent({ type: 'user', uuid: 'g0', timestamp: at(5000), message: { content: 'look' } });
  s.mtime(10_000);
  const pipeline = new Pipeline(s.binding, s.spool);
  settled(pipeline);
  assert.equal(pipeline.mainThread.ended, T0 + 10_000);
  const end = standingEnd(pipeline.facts, mainActivityAt(pipeline.mainThread));
  assert.deepEqual(end, { t: T0 + 10_000, reason: 'exit' });
});

test('DA-2: a cost-state with no timestamped line on either side is dated by the mtime', () => {
  // Control (mutant "a cost-state needs a request before it"): requiring a line before it makes no end.
  const s = session();
  s.main(COST_STATE);
  s.mtime(7000);
  assert.deepEqual(ends(drain(new Ingest(s.binding))), [7000]);
});

test('DA-2: a resumed end is dated 1 ms before the reply that follows, live and cold, after every line before the close', () => {
  // Control (mutant "an end is dated by the request before it"): the cold replay dates it before the
  // subagent's line, which then outranks it.
  const s = session();
  s.main(typed(0), reply(1000, 'm1'), COST_STATE);
  s.agent({ type: 'user', uuid: 'g0', timestamp: at(2000), message: { content: 'look' } });
  s.mtime(30_000);
  const live = new Ingest(s.binding);
  const first = drain(live);
  s.main(typed(50_000), reply(60_000, 'm2'));
  const second = drain(live);
  assert.deepEqual([ends(first), ends(second)], [[30_000], []], 'live: dated at the close, once');
  const cold = new Pipeline(s.binding);
  settled(cold);
  assert.deepEqual(cold.facts.ends, [{ t: T0 + 59_999, reason: 'exit' }], 'cold: 1 ms before the resume’s reply');
  assert.equal(standingEnd(cold.facts, mainActivityAt(cold.mainThread)), null, 'the reply outranks it');
  const agent = cold.facts.instances.get(AGENT);
  assert.ok(agent !== undefined);
  assert.deepEqual(endOf(agent.life, cold.facts.ends), { t: T0 + 59_999, reason: 'exit' }, 'the subagent line stays before the end');
});

test('DA-2: a cost-state with the file unread makes no end until it ends; a snapshot or a bad timestamp does not follow', () => {
  // Control (mutant "a following line's time need not be finite"): `"timestamp":"x"` dates an end NaN.
  const s = session();
  s.main(reply(1000, 'm1'), COST_STATE, pad(600 * KB), snapshot(20_000), { ...reply(0, 'm2'), timestamp: 'x' });
  s.mtime(40_000);
  const ingest = new Ingest(s.binding);
  const first = ingest.poll(256 * KB);
  assert.equal(first.more, true);
  assert.deepEqual(ends(first.records), [], 'pending while the file is unread');
  assert.equal(ingest.mainThread.ended, null);
  assert.deepEqual(ends(drain(ingest, 256 * KB)), [40_000], 'dated by the mtime when the file ends');
  assert.equal(ingest.mainThread.ended, T0 + 40_000);
});

test('DA-2: two cost-states, the second with nothing after it, are each dated and fold to their own ends', () => {
  const s = session();
  s.main(reply(1000, 'm1'), COST_STATE, reply(60_000, 'm2'), COST_STATE);
  s.mtime(120_000);
  const pipeline = new Pipeline(s.binding);
  settled(pipeline);
  assert.deepEqual(pipeline.facts.ends, [
    { t: T0 + 59_999, reason: 'exit' },
    { t: T0 + 120_000, reason: 'exit' },
  ]);
  assert.deepEqual(standingEnd(pipeline.facts, mainActivityAt(pipeline.mainThread)), { t: T0 + 120_000, reason: 'exit' });
});

test('DA-2: a restart of the main file re-reads the end; one with no cost-state leaves none', () => {
  // Controls (mutants "a restarted main transcript keeps its end", "... keeps a pending end").
  const s = session();
  s.main(reply(1000, 'm1'), COST_STATE);
  s.mtime(9000);
  const ingest = new Ingest(s.binding);
  assert.deepEqual(ends(drain(ingest)), [9000]);
  s.replace(reply(1000, 'm1'), COST_STATE, reply(60_000, 'm2'));
  assert.deepEqual(ends(drain(ingest)), [59_999], 'the stated restart exception: dated by what is read now');
  assert.equal(ingest.mainThread.ended, T0 + 59_999);
  s.replace(reply(1000, 'm1'));
  assert.deepEqual(ends(drain(ingest)), []);
  assert.equal(ingest.mainThread.ended, null, 'a file with no cost-state has no transcript end');
  s.replace(reply(1000, 'm1'), COST_STATE, pad(300 * KB));
  const pending = new Ingest(s.binding);
  const cut = pending.poll(Buffer.byteLength(jsonl([reply(1000, 'm1'), COST_STATE])) + 10);
  assert.deepEqual([cut.more, ends(cut.records)], [true, []], 'the cost-state is pending at the cut');
  s.replace(reply(1000, 'm1'));
  assert.deepEqual(ends(drain(pending)), [], 'no end survives into a file that has none');
  assert.equal(pending.mainThread.ended, null);
});

test('DA-2: a queue-operation or user <task-notification> written after a cost-state does not follow it (DB-65)', () => {
  // Controls (mutants "any line the prefilter passes follows a cost-state", "a user or assistant line follows
  // whatever it holds"): the report dates the end.
  for (const late of [queued(20_000, 'bgx'), { ...userReport(20_000, 'bgy'), message: { content: `${report('bgy')} tool_use` } }]) {
    const s = session();
    s.main(reply(1000, 'm1'), COST_STATE, late);
    s.mtime(30_000);
    assert.deepEqual(ends(drain(new Ingest(s.binding))), [30_000], late.type);
  }
});

test('DA-2: the spool end and the transcript end are kept apart, and the latest closes the main prompt', () => {
  // Control (mutant "a spool restart drops the transcript end"): each is cleared only by its own file.
  const s = session();
  s.main(reply(1000, 'm1'), COST_STATE);
  s.mtime(9000);
  appendFileSync(s.spool, jsonl([{ event: 'SessionEnd', t_recv: (T0 + 8000) / 1000, payload: { session_id: SID, reason: 'other' } }]));
  const ingest = new Ingest(s.binding, s.spool);
  drain(ingest);
  assert.equal(ingest.mainThread.ended, T0 + 9000, 'the latest of the two');
  writeFileSync(s.spool, '');
  drain(ingest);
  assert.equal(ingest.mainThread.ended, T0 + 9000, 'a spool restart leaves the transcript end');
});

// --- DB-39: a spool prompt after an end is activity ----------------------------------------------

test('DA-2: a spool prompt after an end makes the session not ended; a spool restart leaves the end', () => {
  // Fails on bc7f159; controls (mutants "a main spool prompt is no activity", "an agent's spool prompt is no activity").
  const s = session();
  s.main(reply(1000, 'm1'), COST_STATE);
  s.agent({ type: 'user', uuid: 'g0', timestamp: at(2000), message: { content: 'look' } });
  s.mtime(10_000);
  const standing = (p: Pipeline) => standingEnd(p.facts, mainActivityAt(p.mainThread));
  const main = new Pipeline(s.binding, s.spool);
  settled(main);
  assert.deepEqual(standing(main), { t: T0 + 10_000, reason: 'exit' }, 'ended before the prompt');
  s.prompt(20_000);
  settled(main);
  assert.equal(standing(main), null, 'a main prompt after the end: a running session');
  writeFileSync(s.spool, '');
  settled(main);
  assert.deepEqual(standing(main), { t: T0 + 10_000, reason: 'exit' }, 'the spool restarted: its prompt went, the end stands');

  const s2 = session();
  s2.main(reply(1000, 'm1'), COST_STATE);
  s2.agent({ type: 'user', uuid: 'g0', timestamp: at(2000), message: { content: 'look' } });
  s2.mtime(10_000);
  s2.prompt(20_000, AGENT);
  const agent = new Pipeline(s2.binding, s2.spool);
  settled(agent);
  assert.equal(standing(agent), null, 'an agent prompt after the end: a running session');
  assert.equal(mainActivityAt(agent.mainThread), T0 + 1000, 'and the main thread did not act');
});

test('DA-2: a spool prompt before an end, or the main thread acting before it, leaves the end standing', () => {
  const s = session();
  s.main(reply(1000, 'm1'), COST_STATE);
  s.mtime(10_000);
  s.prompt(5000);
  const p = new Pipeline(s.binding, s.spool);
  settled(p);
  assert.deepEqual(standingEnd(p.facts, mainActivityAt(p.mainThread)), { t: T0 + 10_000, reason: 'exit' });
});

// --- The title -----------------------------------------------------------------------------------

test('DA-2: the latest aiTitle wins, cleaned and capped; a main restart drops it', () => {
  // Controls (mutants "the first title wins", "a title is not cleaned", "a title has no cap").
  const s = session();
  const long = `  \u001b[31mFix the ${'very '.repeat(30)}long title  `;
  s.main({ type: 'ai-title', sessionId: SID, aiTitle: 'First' }, reply(1000, 'm1'), { type: 'ai-title', sessionId: SID, aiTitle: long });
  const p = new Pipeline(s.binding);
  settled(p);
  const title = p.title ?? '';
  assert.equal(Array.from(title).length, TITLE_CAP);
  assert.ok(title.startsWith('�[31mFix the very'), title);
  assert.ok(!title.includes('\u001b'));
  s.replace(reply(1000, 'm1'));
  settled(p);
  assert.equal(p.title, undefined);
});

// --- Your turn's facts (DB-59, DB-66, DB-68, DB-72) ----------------------------------------------

test('ship run #74: a finished turn and then a prompt with no turn-end line between says the line is gone', () => {
  const ended = (ms: number, id: string, stop = 'end_turn') => ({ ...reply(ms, id), message: { id, usage, content: [], stop_reason: stop } });
  const lost = (...lines: object[]) => {
    const s = session();
    s.main(...lines);
    const p = new Pipeline(s.binding);
    settled(p);
    return p.turn.endLost;
  };
  assert.equal(lost(typed(500), ended(1000, 'm1'), typed(2000)), true);
  assert.equal(lost(typed(500), ended(1000, 'm1'), { ...turnEnd(1100), subtype: 'turn_finished' }, typed(2000)), true, 'renamed');
  assert.equal(lost(ended(1000, 'm1'), typed(2000), ended(3000, 'm2'), turnEnd(3100)), false, 'and one seen again takes it back');
  // Controls: the line is there; the turn had not finished; nothing was typed after it.
  assert.equal(lost(ended(1000, 'm1'), turnEnd(1100), typed(2000)), false);
  assert.equal(lost(ended(1000, 'm1', 'tool_use'), typed(2000)), false);
  assert.equal(lost(ended(1000, 'm1')), false);
});

test('lens run #90: the session lines are read when JSON spaces a key from its value', () => {
  // Control (old code): the title, the turn end, the prompt and the end were all lost with no notice.
  const spaced = (line: object) => JSON.stringify(line).replace(/":/g, '": ').replace(/,"/g, ', "');
  const ended = { ...reply(1000, 'm1'), message: { id: 'm1', usage, content: [], stop_reason: 'end_turn' } };
  const lines = [{ type: 'ai-title', sessionId: SID, aiTitle: 'Spaced' }, typed(500), ended, turnEnd(1100), COST_STATE];
  const read = (write: (l: object) => object | string) => {
    const s = session();
    s.main(...lines.map(write));
    s.mtime(10_000);
    const p = new Pipeline(s.binding);
    settled(p);
    return [p.title, p.turn.endedAt, p.turn.promptAt, standingEnd(p.facts, mainActivityAt(p.mainThread))];
  };
  const compact = read((l) => l);
  assert.deepEqual(compact, ['Spaced', T0 + 1100, T0 + 500, { t: T0 + 10_000, reason: 'exit' }]);
  assert.ok(spaced(COST_STATE).includes('"type": "cost-state"'), 'the fixture is spaced');
  assert.deepEqual(read(spaced), compact);
});

test('lens run #90: a finished turn is due its turn-end line until the line comes', () => {
  const ended = (ms: number, id: string, stop = 'end_turn') => ({ ...reply(ms, id), message: { id, usage, content: [], stop_reason: stop } });
  const due = (...lines: object[]) => {
    const s = session();
    s.main(...lines);
    const p = new Pipeline(s.binding);
    settled(p);
    return p.turn.endDueAt;
  };
  assert.equal(due(typed(500), ended(1000, 'm1')), T0 + 1000);
  assert.equal(due(ended(1000, 'm1'), { ...turnEnd(1100), subtype: 'turn_finished' }), T0 + 1000, 'renamed: still due');
  // Controls: the line came; the reply went on to a tool; a later reply that is not an end takes it back.
  assert.equal(due(ended(1000, 'm1'), turnEnd(1100)), null);
  assert.equal(due(ended(1000, 'm1', 'tool_use')), null);
  assert.equal(due(ended(1000, 'm1'), ended(2000, 'm2', 'tool_use')), null);
  const s = session();
  s.main(ended(1000, 'm1'));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.equal(p.turn.endDueAt, T0 + 1000);
  s.replace(typed(500));
  settled(p);
  assert.equal(p.turn.endDueAt, null, 'a main restart drops it');
});

test('DA-2: the newest turn-end line is kept with its pending agents; one with a bad timestamp is ignored', () => {
  // Controls (mutants "the turn-end line never passes the filter", "the pending count is never read",
  // "a turn-end line's time need not parse").
  const s = session();
  s.main(reply(1000, 'm1'), turnEnd(2000, { pendingBackgroundAgentCount: 2 }));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.deepEqual([p.turn.endedAt, p.turn.agentsPending], [T0 + 2000, true]);
  s.main(reply(3000, 'm2'), turnEnd(4000));
  settled(p);
  assert.deepEqual([p.turn.endedAt, p.turn.agentsPending], [T0 + 4000, false], 'the key absent: none pending (DB-75)');
  s.main({ ...turnEnd(0), timestamp: 'x' });
  settled(p);
  assert.equal(p.turn.endedAt, T0 + 4000);
  const first = session();
  first.main(reply(1000, 'm1'), { ...turnEnd(0), timestamp: 'x' });
  const q = new Pipeline(first.binding);
  settled(q);
  assert.equal(q.turn.endedAt, null, 'nor as the first turn end');
});

test('DA-2: a task opens on a Bash result’s backgroundTaskId, never on the acknowledgement in another tool’s result', () => {
  // Control (mutant "the acknowledgement phrase in any tool result opens a task"): a Read of a file holding it opens one.
  const s = session();
  s.main(
    bash(1000, 'b1'),
    result(1500, 'b1', 'Command running in background with ID: bg1', { backgroundTaskId: 'bg1' }),
    readCall(2000, 'r1'),
    result(2500, 'r1', 'BG_ACK = "Command running in background with ID: fake1"', { type: 'text', file: { filePath: '/w/c11.py' } }),
  );
  const p = new Pipeline(s.binding);
  settled(p);
  assert.deepEqual([...p.turn.tasks], [['bg1', T0 + 1500]], 'its start is the result line’s time');
});

test('run #68: a report pairs a task id with the final status after it, in one pass over the line', () => {
  const id = (n: string) => `<task-id>${n}</task-id>`;
  const done = '<status>completed</status>';
  assert.deepEqual(reportedTasks(`${id('a')} x ${done}${id('b')}<status>failed</status>`), ['a', 'b']);
  assert.deepEqual(reportedTasks(`${id('a')}<status>running</status>${id('b')}${done}`), ['a'], 'the first id since the last final status');
  assert.deepEqual(reportedTasks(`${done}${id('a')}`), [], 'a status before any id is no report');
  // Ids with no status: the pattern for the pair searched to the end from each, 15 s for these 1.3 MB.
  const from = performance.now();
  assert.deepEqual(reportedTasks(id('a').repeat(60_000)), []);
  const took = performance.now() - from;
  assert.ok(took < 2000, `${took.toFixed(0)} ms`);
});

test('DA-2: a command moved to the background at its timeout opens a task too (DB-72)', () => {
  // Control (mutant "a task opens only on run_in_background"): the timed-out command stays untracked.
  const s = session();
  s.main(bash(1000, 'b2', { command: 'npm test', timeout: 120_000 }), result(121_000, 'b2', 'moved to background', { backgroundTaskId: 'to1', timedOutAfterMs: 120_000 }));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.deepEqual([...p.turn.tasks], [['to1', T0 + 121_000]]);
});

test('DA-2: a task closes on its report, on a queue-operation, a user or an attachment line, each admitted with no tool block', () => {
  // Controls (mutants "only a queue-operation line reports a task", "the prefilter admits only queue-operation reports").
  const s = session();
  const opened = (id: string, ms: number) => [bash(ms, `c-${id}`), result(ms + 10, `c-${id}`, 'started', { backgroundTaskId: id })];
  s.main(...opened('bq', 1000), ...opened('bu', 2000), ...opened('ba', 3000), ...opened('bk', 4000));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.deepEqual([...p.turn.tasks.keys()], ['bq', 'bu', 'ba', 'bk']);
  s.main(queued(5000, 'bq'), userReport(6000, 'bu'), attached(7000, 'ba'), { type: 'progress', timestamp: at(8000), data: report('bk') });
  settled(p);
  assert.deepEqual([...p.turn.tasks.keys()], ['bk'], 'a report on another line type closes nothing');
});

test('DA-2: a main restart clears your turn’s facts', () => {
  // Controls (mutants "a restarted main transcript keeps its turn end", "... keeps its tasks").
  const s = session();
  s.main(bash(1000, 'b1'), result(1500, 'b1', 'started', { backgroundTaskId: 'bg1' }), turnEnd(2000));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.deepEqual([p.turn.endedAt, p.turn.tasks.size], [T0 + 2000, 1]);
  s.replace(reply(1000, 'm1'));
  settled(p);
  assert.deepEqual([p.turn.endedAt, p.turn.tasks.size], [null, 0]);
});

// --- The last typed prompt (DB-102, DB-110) ------------------------------------------------------

const AGENT_B = 'a26c5fbf1e4addb08';
const said = (ms: number, content: unknown, extra: object = {}) => ({ type: 'user', uuid: `s-${ms}`, timestamp: at(ms), message: { content }, ...extra });
const queuedPrompt = (ms: number, prompt: unknown, origin: object = { kind: 'human' }) => ({
  type: 'attachment',
  uuid: `q-${ms}`,
  timestamp: at(ms),
  attachment: { type: 'queued_command', commandMode: 'prompt', origin, prompt, timestamp: at(ms) },
});
const IMAGE = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } };

test('DA-2: a typed prompt between two agents’ returns starts the span: the one back after it is this turn', () => {
  // Control (DB-102's rejected rule, in the test itself): the last turn end with no agent pending counts both.
  const s = session();
  const meta = (id: string, ms: number) => {
    const path = join(s.dir, SID, 'subagents', `agent-${id}.meta.json`);
    writeFileSync(path, JSON.stringify({ agentType: 'docs-validator', description: 'read', finished: true }));
    utimesSync(path, (T0 + ms) / 1000, (T0 + ms) / 1000);
  };
  s.main(typed(0), reply(500, 'm1'), turnEnd(600));
  s.agent({ type: 'user', uuid: 'g0', timestamp: at(1000), message: { content: 'look' } });
  meta(AGENT, 2000);
  s.main(typed(3000), reply(3100, 'm2'));
  appendFileSync(join(s.dir, SID, 'subagents', `agent-${AGENT_B}.jsonl`), jsonl([{ type: 'user', uuid: 'h0', timestamp: at(3500), message: { content: 'look' } }]));
  meta(AGENT_B, 4000);
  const p = new Pipeline(s.binding);
  settled(p);
  const back = (since: number | null) =>
    [...p.facts.instances]
      .filter(([, { life }]) => finished(life) && since !== null && (stoppedAt(life) ?? -Infinity) > since)
      .map(([id]) => id)
      .sort();
  assert.equal(p.turn.promptAt, T0 + 3000);
  assert.deepEqual(back(p.turn.promptAt), [AGENT_B]);
  assert.deepEqual(back(p.turn.endedAt), [AGENT, AGENT_B], 'DB-91’s start counts both');
});

test('DA-2: a typed prompt is a person’s words, a slash command or a paste; the harness’s lines are not', () => {
  // Controls (mutants "any user line is typed", "an isMeta line is typed", "a compact summary is typed",
  // "a tool result is typed", "a line with a toolUseResult is typed", "an interrupt is typed", "a slash command is
  // not typed", "a paste is not typed", "a typed prompt's time need not parse", "the prefilter admits no typed user line").
  const s = session();
  s.main(said(1000, 'look at the spec'));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 1000);
  s.main(
    said(2000, report('bg1')),
    bash(2100, 'b1'),
    said(2200, [{ type: 'tool_result', tool_use_id: 'b1', content: 'done' }, { type: 'text', text: 'and a note' }]),
    said(2250, 'stdout of a command', { toolUseResult: { stdout: 'x' } }),
    said(2300, 'Caveat: the messages below were generated by the user while running local commands.', { isMeta: true }),
    said(2400, '<local-command-stdout>ok</local-command-stdout>'),
    said(2500, [{ type: 'text', text: '<system-reminder>x</system-reminder>' }]),
    said(2600, 'This session is being continued from a previous conversation.', { isCompactSummary: true }),
    said(2700, [{ type: 'text', text: '[Request interrupted by user]' }]),
    said(2800, '[Request interrupted by user for tool use]'),
    { ...said(0, 'typed, with a bad time'), timestamp: 'x' },
  );
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 1000, 'none of them is typed');
  s.main(said(3000, '<command-name>/clear</command-name>\n<command-message>clear</command-message>'));
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 3000, 'a slash command is typed');
  s.main(said(4000, [{ type: 'text', text: '<pasted_content id="1">x</pasted_content>' }]));
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 4000, 'a paste is typed');
  const first = session();
  first.main({ ...said(0, 'typed, with a bad time'), timestamp: 'x' }, reply(1000, 'm1'));
  const q = new Pipeline(first.binding);
  settled(q);
  assert.equal(q.turn.promptAt, null, 'nor as the first prompt');
});

test('DA-2: a queued prompt from a person and a <command-message> line are typed; another origin or an image alone is not', () => {
  // Controls (mutants "a queued prompt is never typed", "a queued prompt of any origin is typed",
  // "a <command-message> line is not typed", "an image-only prompt is typed", "the prefilter admits no queued prompt").
  const s = session();
  s.main(said(1000, 'go'), queuedPrompt(2000, 'and then the README'));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 2000, 'queued while the main thread was busy');
  s.main(said(3000, '<command-message>wrap-up</command-message>\n<command-name>/wrap-up</command-name>'));
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 3000);
  s.main(
    queuedPrompt(4000, report('bg2'), { kind: 'task-notification', producer: 'session-task' }),
    queuedPrompt(4100, 'from a peer', { kind: 'peer', from: 'a0cba95f53b4dcf99' }),
    queuedPrompt(4200, [IMAGE]),
    said(4300, [IMAGE]),
  );
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 3000, 'another origin, or an image with no words, is not typed');
  s.main(queuedPrompt(5000, [IMAGE, { type: 'text', text: 'this one' }]), said(5100, [IMAGE, { type: 'text', text: 'and this' }]));
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 5100, 'an image with words is');
});

test('DA-2: a typed prompt after a cost-state does not date its end; the mtime does (D311)', () => {
  // Controls (mutants "a typed prompt follows an end": the end is dated 1 ms before the prompt; "the first
  // typed prompt read is kept").
  const s = session();
  s.main(typed(0), reply(1000, 'm1'), COST_STATE, said(5000, 'are you there'), queuedPrompt(6000, 'hello'));
  s.mtime(9000);
  const ingest = new Ingest(s.binding);
  assert.deepEqual(ends(drain(ingest)), [9000]);
  assert.equal(ingest.turn.promptAt, T0 + 6000);
});

test('DA-2: a main restart clears the last typed prompt', () => {
  // Control (mutant "a restarted main transcript keeps its last prompt").
  const s = session();
  s.main(said(1000, 'go'), reply(2000, 'm1'));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.equal(p.turn.promptAt, T0 + 1000);
  s.replace(reply(1000, 'm1'));
  settled(p);
  assert.equal(p.turn.promptAt, null);
});

test('ship run #83: a reply stopped with esc is known until the next prompt, reply or turn-end line', () => {
  const stopped = (ms: number, content: unknown) => ({ type: 'user', uuid: `i-${ms}`, timestamp: at(ms), message: { content } });
  const text = (words: string) => [{ type: 'text', text: words }];
  const interrupted = (...lines: object[]) => {
    const s = session();
    s.main(...lines);
    const p = new Pipeline(s.binding);
    settled(p);
    return p.turn.interrupted;
  };
  const begun = [typed(500), reply(1000, 'm1')];
  assert.equal(interrupted(...begun, stopped(1500, text('[Request interrupted by user]\n'))), true, 'as Claude Code writes it');
  assert.equal(interrupted(...begun, stopped(1500, text('[Request interrupted by user for tool use]'))), true);
  assert.equal(interrupted(...begun, stopped(1500, '[Request interrupted by user]')), true);
  assert.equal(interrupted(...begun), false, 'control: nothing stopped it');
  assert.equal(interrupted(...begun, stopped(1500, text('why [Request interrupted by user]?'))), false, 'a prompt that quotes it');
  for (const next of [typed(2000), reply(2000, 'm2'), turnEnd(2000)]) {
    assert.equal(interrupted(...begun, stopped(1500, text('[Request interrupted by user]')), next), false, next.type);
  }
});

test('ship run #84: a transcript that starts over forgets that a person stopped the reply before', () => {
  const s = session();
  s.main(said(1000, 'go'), reply(2000, 'm1'), said(3000, [{ type: 'text', text: '[Request interrupted by user]' }]));
  const p = new Pipeline(s.binding);
  settled(p);
  assert.equal(p.turn.interrupted, true, 'control: it was stopped');
  writeFileSync(s.binding.transcript, '');
  settled(p);
  assert.equal(p.turn.interrupted, false);
});
