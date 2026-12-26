// DA-3 against a real store (run #71, anxiety-reader F3): the real `Discovery`, `Pipeline` and `Rows` together, so
// the seam between the spool screen and a pipeline's verdict is under test, not encoded in a fake.
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, realpathSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { Discovery, Rows, type Found } from '../src/dashboard_rows.js';
import { asking } from '../src/derive.js';
import { Ingest } from '../src/ingest.js';
import { Pipeline } from '../src/pipeline.js';
import type { ViewHealth } from '../src/project.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = Math.floor(Date.now() / 1000) * 1000;
const SID = 'cccccccc-0000-4000-8000-000000000001';
const HEALTHY: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const jsonl = (...docs: object[]) => docs.map((d) => `${JSON.stringify(d)}\n`).join('');

function store(opened: (spool: string) => void = () => {}) {
  const root = realpathSync(tempDir('agent-pane-store-'));
  const projects = join(root, 'projects');
  const panes = join(root, 'panes');
  mkdirSync(join(projects, '-w', SID, 'subagents'), { recursive: true });
  mkdirSync(join(panes, 'data', SID), { recursive: true });
  const main = join(projects, '-w', `${SID}.jsonl`);
  const spool = join(panes, 'data', SID, 'spool.jsonl');
  const touch = (path: string, at: number) => utimesSync(path, at / 1000, at / 1000);
  const discovery = new Discovery(projects, panes);
  const rows = new Rows({
    discovery,
    open: (found: Found) => {
      opened(spool);
      return new Pipeline({ source: 'flag', sessionId: found.id, label: found.slug, transcript: found.transcript, present: true }, found.spool);
    },
    health: () => HEALTHY,
    titles: { themes: [], archetypes: new Map([['default', { theme_id: 'archetype/default' }]]) },
    windowMs: HOUR,
  });
  return { main, spool, touch, discovery, rows };
}

test('DA-3: a main prompt held past the window survives the main file being written while it stands', () => {
  // Control (mutant "a held row is listed by candidacy alone"): the background report written to the main file
  // makes the prompt older than its asker's file, so by candidacy alone the session would leave the list.
  const s = store();
  const old = NOW - 3 * HOUR;
  const at = (ms: number) => new Date(ms).toISOString();
  writeFileSync(s.main, jsonl(
    { type: 'user', uuid: 'u1', timestamp: at(old - 2 * MIN), message: { content: 'go' } },
    { type: 'assistant', uuid: 'a1', timestamp: at(old - MIN), message: { id: 'm1', usage, content: [] } },
  ));
  s.touch(s.main, old - MIN);
  writeFileSync(s.spool, jsonl({ event: 'PermissionRequest', t_recv: old / 1000, payload: { session_id: SID, tool_name: 'AskUserQuestion' } }));
  s.touch(s.spool, old);
  // Three discoveries, DEEP_MS (2 s) apart: found and opened, read to its end, judged.
  let t = NOW;
  for (let k = 0; k < 3; k += 1, t += 2000) s.rows.pass(t);
  const [row] = s.rows.rows(t);
  assert.equal(row?.found.id, SID, 'a candidate, read and confirmed');
  assert.equal(asking(s.rows.settled(row as never, t)?.needs ?? (undefined as never)), true);
  // A background task reports on the main thread while the prompt stands.
  appendFileSync(s.main, jsonl({ type: 'queue-operation', operation: 'enqueue', timestamp: at(old + 5 * MIN), content: '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>' }));
  s.touch(s.main, old + 5 * MIN);
  for (let k = 0; k < 3; k += 1, t += 2000) s.rows.pass(t);
  const after = s.rows.rows(t);
  assert.deepEqual(after.map((r) => r.found.id), [SID], 'held: its pipeline still says it asks');
  assert.deepEqual(after[0]?.found.candidates, [], 'though no longer a candidate');
});

test('DA-3: the grown rule counts the spool’s bytes with the transcripts’', () => {
  // Control (mutant "the grown rule leaves the spool out"): a new prompt alone would not count as growth.
  const s = store();
  writeFileSync(s.main, jsonl({ type: 'user', uuid: 'u1', timestamp: new Date(NOW - MIN).toISOString(), message: { content: 'go' } }));
  writeFileSync(join(s.main, '..', SID, 'subagents', 'agent-a1111111111111111.jsonl'), '{}\n');
  writeFileSync(s.spool, jsonl({ event: 'PermissionRequest', t_recv: (NOW - MIN) / 1000, payload: { session_id: SID } }));
  s.rows.pass(NOW);
  const size = s.rows.rows(NOW)[0]?.readSize;
  const files = [s.main, join(s.main, '..', SID, 'subagents', 'agent-a1111111111111111.jsonl'), s.spool];
  assert.equal(size, files.reduce((sum, f) => sum + statSync(f).size, 0));
});

test('DA-3: a poll and a step report the bytes they read, the spool’s included', () => {
  // Controls (mutants "the spool's bytes are not counted", "a step reports no bytes").
  const s = store();
  writeFileSync(s.main, jsonl({ type: 'assistant', uuid: 'a1', timestamp: new Date(NOW - MIN).toISOString(), message: { id: 'm1', usage, content: [] } }));
  writeFileSync(s.spool, jsonl({ event: 'PermissionRequest', t_recv: (NOW - MIN) / 1000, payload: { session_id: SID } }));
  const binding = { source: 'flag' as const, sessionId: SID, label: '-w', transcript: s.main, present: true };
  const total = statSync(s.main).size + statSync(s.spool).size;
  assert.equal(new Ingest(binding, s.spool).poll().bytes, total);
  assert.equal(new Pipeline(binding, s.spool).step().bytes, total);
});

test('ship run #71: a spool that is not there yet is no refusal; one that is a link is', () => {
  // Control (mutant "a missing spool is a refused one"): a session no hook has written for would never be judged read.
  const s = store();
  writeFileSync(s.main, jsonl({ type: 'user', uuid: 'u1', timestamp: new Date(NOW - MIN).toISOString(), message: { content: 'go' } }));
  const pipeline = new Pipeline({ source: 'flag', sessionId: SID, label: '-w', transcript: s.main, present: true }, s.spool);
  pipeline.step();
  assert.equal(pipeline.spoolRefused, false);
  symlinkSync(s.main, s.spool);
  pipeline.step();
  assert.equal(pipeline.spoolRefused, true, 'control: a link is refused');
});

test('DA-3: after a restart, a session never read is a candidate on any standing screened prompt (DB-123)', () => {
  // Control (mutant "a never-read row is a candidate only by the asker test"): the main file written during the
  // prompt (a background report) would keep it off the list after a restart.
  const s = store();
  const old = NOW - 3 * HOUR;
  const at = (ms: number) => new Date(ms).toISOString();
  writeFileSync(s.main, jsonl(
    { type: 'user', uuid: 'u1', timestamp: at(old - 2 * MIN), message: { content: 'go' } },
    { type: 'assistant', uuid: 'a1', timestamp: at(old - MIN), message: { id: 'm1', usage, content: [] } },
    { type: 'queue-operation', operation: 'enqueue', timestamp: at(old + 5 * MIN), content: '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>' },
  ));
  s.touch(s.main, old + 5 * MIN);
  writeFileSync(s.spool, jsonl({ event: 'PermissionRequest', t_recv: old / 1000, payload: { session_id: SID, tool_name: 'AskUserQuestion' } }));
  s.touch(s.spool, old);
  let t = NOW;
  for (let k = 0; k < 3; k += 1, t += 2000) s.rows.pass(t);
  const listed = s.rows.rows(t);
  assert.deepEqual(listed.map((r) => r.found.id), [SID], 'read once, and held: it asks');
  assert.deepEqual(listed[0]?.found.candidates, [], 'never a candidate by the asker test');
});

test('ship run #70: a spool its pipeline cannot read for one tick does not dismiss the prompt in it', { skip: process.getuid?.() === 0 ? 'root reads a file of mode 000' : false }, () => {
  // Discovery screens the spool, then the pipeline's first read of it is refused: it shows no prompt, which is not
  // an answered one. Dismissed, the session left the list with its question open.
  const s = store((spool) => chmodSync(spool, 0o000));
  const old = NOW - 3 * HOUR;
  writeFileSync(s.main, jsonl({ type: 'user', uuid: 'u1', timestamp: new Date(old - MIN).toISOString(), message: { content: 'go' } }));
  s.touch(s.main, old - MIN);
  writeFileSync(s.spool, jsonl({ event: 'PermissionRequest', t_recv: old / 1000, payload: { session_id: SID, tool_name: 'AskUserQuestion' } }));
  s.touch(s.spool, old);
  s.rows.pass(NOW);
  assert.equal(statSync(s.spool).mode & 0o777, 0, 'control: the first read was refused');
  assert.deepEqual(s.rows.rows(NOW).map((r) => r.found.id), [SID], 'kept while its spool cannot be read');
  chmodSync(s.spool, 0o600);
  let t = NOW + 2000;
  for (let k = 0; k < 3; k += 1, t += 2000) s.rows.pass(t);
  const [row] = s.rows.rows(t);
  assert.equal(asking(s.rows.settled(row as never, t)?.needs ?? (undefined as never)), true, 'read, it asks');
});
