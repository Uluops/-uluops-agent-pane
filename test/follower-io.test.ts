import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs, {
  appendFileSync,
  chmodSync,
  closeSync,
  cpSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import type { Binding } from '../src/binding.js';
import { Ingest, type LineRecord, type SourceRecord } from '../src/ingest.js';
import { safeOpen } from '../src/safe_open.js';
import { resolveRoots } from '../src/sessions.js';
import { LINE_CAP, Tail } from '../src/tail.js';

const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT = 'a16c5fbf1e4addb06';
const OTHER = 'abc47b6ca006226cb';

const dir = () => realpathSync(tempDir('agent-pane-io-'));

function fifo(path: string) {
  execFileSync('mkfifo', [path]);
}

test('safeOpen takes a regular file and refuses everything else, without hanging', () => {
  const root = dir();
  const file = join(root, 'file');
  writeFileSync(file, 'x');
  const opened = safeOpen(file);
  assert.ok(opened.ok);
  assert.equal(opened.stat.size, 1);
  closeSync(opened.fd);

  symlinkSync(file, join(root, 'link'));
  fifo(join(root, 'fifo'));
  const refusal = (name: string) => {
    const result = safeOpen(join(root, name));
    return result.ok ? 'opened' : result.refusal;
  };
  assert.equal(refusal('link'), 'symlink');
  assert.equal(refusal('fifo'), 'not_regular');
  assert.equal(refusal('.'), 'not_regular');
  assert.equal(refusal('absent'), 'missing');
  assert.equal(refusal('file/below'), 'missing');
});

test('a line ends only at a newline byte: U+2028, U+2029 and a bare CR stay inside it', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'one\u2028two\u2029three\rfour\nnext\n');
  assert.deepEqual(new Tail(path).read().lines, ['one\u2028two\u2029three\rfour', 'next']);
});

test('a half-written line waits for its newline and arrives once, even split inside a character', () => {
  const path = join(dir(), 'f');
  const euro = Buffer.from('€');
  writeFileSync(path, Buffer.concat([Buffer.from('first\nhal'), euro.subarray(0, 1)]));
  const tail = new Tail(path);
  assert.deepEqual(tail.read().lines, ['first']);
  assert.deepEqual(tail.read().lines, []);
  appendFileSync(path, Buffer.concat([euro.subarray(1), Buffer.from('f\n')]));
  assert.deepEqual(tail.read().lines, ['hal€f']);
  assert.deepEqual(tail.read().lines, []);
});

test('a line at the cap is read, one byte over is skipped and counted, and the next still arrives', () => {
  assert.equal(LINE_CAP, 4 * 1024 * 1024, 'D79');
  const path = join(dir(), 'f');
  writeFileSync(path, `${'x'.repeat(LINE_CAP)}\n${'y'.repeat(LINE_CAP + 1)}\nafter\n`);
  const read = new Tail(path).read(Infinity);
  assert.equal(read.skipped, 1);
  assert.deepEqual(read.lines.map((l) => l.length), [LINE_CAP, 'after'.length]);
});

test('an oversized line with no newline yet holds nothing and counts once when it ends', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'z'.repeat(LINE_CAP + 10));
  const tail = new Tail(path);
  assert.deepEqual([tail.read(Infinity).skipped, tail.read(Infinity).skipped], [0, 0]);
  appendFileSync(path, 'zzz');
  assert.equal(tail.read(Infinity).skipped, 0);
  appendFileSync(path, 'zzz\nafter\n');
  const read = tail.read(Infinity);
  assert.deepEqual([read.skipped, read.lines], [1, ['after']]);
});

test('a budget splits a read without losing or repeating a line', () => {
  const path = join(dir(), 'f');
  const want = Array.from({ length: 5 }, (_, i) => `${i}`.repeat(1_500_000));
  writeFileSync(path, want.map((l) => `${l}\n`).join(''));
  const tail = new Tail(path);
  const got: string[] = [];
  let reads = 0;
  // A budget that is no multiple of a chunk, so reads stop mid-chunk and mid-line (DA-2: a read stops at its budget).
  for (let read = tail.read(700_000); ; read = tail.read(700_000)) {
    got.push(...read.lines);
    reads += 1;
    if (!read.more) break;
  }
  assert.ok(reads > 1);
  assert.deepEqual(got, want);
});

test('a shrunk or replaced file is read again from the top, and says so', () => {
  const root = dir();
  const path = join(root, 'f');
  writeFileSync(path, 'one\ntwo\npart');
  const tail = new Tail(path);
  tail.read();
  truncateSync(path, 4);
  const shrunk = tail.read();
  assert.deepEqual([shrunk.restarted, shrunk.lines], [true, ['one']]);

  writeFileSync(join(root, 'new'), 'other\n');
  renameSync(join(root, 'new'), path);
  const replaced = tail.read();
  assert.deepEqual([replaced.restarted, replaced.lines], [true, ['other']]);
  assert.equal(tail.read().restarted, false);
});

test('a restart forgets a line that was over the cap', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'x'.repeat(LINE_CAP + 1));
  const tail = new Tail(path);
  tail.read(Infinity);
  writeFileSync(path, 'fresh\n');
  const read = tail.read();
  assert.deepEqual([read.restarted, read.skipped, read.lines], [true, 0, ['fresh']]);
});

test('a file that appears later is read, and one swapped for a link is refused', () => {
  const root = dir();
  const path = join(root, 'f');
  const tail = new Tail(path);
  assert.equal(tail.read().refusal, 'missing');
  writeFileSync(path, 'one\n');
  assert.deepEqual(tail.read().lines, ['one']);
  rmSync(path);
  writeFileSync(join(root, 'target'), 'one\ntwo\n');
  symlinkSync(join(root, 'target'), path);
  const read = tail.read();
  assert.deepEqual([read.refusal, read.lines], ['symlink', []]);
});

function session() {
  const root = dir();
  const transcript = join(root, `${SID}.jsonl`);
  const folder = join(root, SID, 'subagents');
  mkdirSync(folder, { recursive: true });
  const binding: Binding = { source: 'flag', sessionId: SID, label: '-x', transcript, present: false };
  const file = (id: string) => join(folder, `agent-${id}.jsonl`);
  const meta = (id: string, doc: unknown, seconds = 1000) => {
    const path = join(folder, `agent-${id}.meta.json`);
    writeFileSync(path, typeof doc === 'string' ? doc : JSON.stringify(doc));
    utimesSync(path, seconds, seconds);
  };
  const lines = (id: string, ...docs: unknown[]) =>
    appendFileSync(file(id), docs.map((d) => `${typeof d === 'string' ? d : JSON.stringify(d)}\n`).join(''));
  return { root, folder, binding, transcript, file, meta, lines };
}

const plain = (uuid: string, prompt = 'SECRET PROMPT') => ({
  type: 'user',
  uuid,
  timestamp: '2026-11-06T00:00:00.000Z',
  message: { content: prompt },
});
const result = (uuid: string) => ({
  type: 'user',
  uuid,
  timestamp: '2026-11-06T00:00:01.000Z',
  message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] },
});
const named = { agentType: 'socrates-analyst', description: 'read the spec' };
const joinedOf = (records: SourceRecord[]) => records.map((r) => ('joined' in r ? r.joined : undefined));

test('agents and their lines reach ingest, and the main transcript makes no record', () => {
  const s = session();
  writeFileSync(s.transcript, `${JSON.stringify(plain('main'))}\n`);
  s.meta(AGENT, named);
  s.lines(AGENT, plain('p1'));
  const ingest = new Ingest(s.binding);
  const [first] = ingest.poll().records as LineRecord[];
  assert.deepEqual(first, {
    event: 'line',
    session_id: SID,
    agent: AGENT,
    line: plain('p1'),
    joined: { agent: { name: 'socrates-analyst' }, task_summary: 'read the spec' },
  });
  s.lines(OTHER, plain('p2'));
  assert.deepEqual((ingest.poll().records as LineRecord[]).map((r) => [r.agent, r.line['uuid']]), [[OTHER, 'p2']]);
});

test('only a start carries the join', () => {
  const s = session();
  s.meta(AGENT, named);
  s.lines(AGENT, plain('p1'), result('r1'), { type: 'assistant', uuid: 'a1', timestamp: plain('a1').timestamp, message: { content: [] } });
  const [start, ...rest] = joinedOf(new Ingest(s.binding).poll().records);
  assert.ok(start);
  assert.deepEqual(rest, [undefined, undefined]);
});

test('a start before meta.json goes out unnamed, then again marked late, without the prompt', () => {
  const s = session();
  s.lines(AGENT, plain('p1'), plain('p2'));
  const ingest = new Ingest(s.binding);
  assert.deepEqual(joinedOf(ingest.poll().records), [undefined, undefined]);
  s.meta(AGENT, named);
  const records = ingest.poll().records as LineRecord[];
  assert.equal(records.length, 1);
  assert.deepEqual(records[0], {
    event: 'line',
    session_id: SID,
    agent: AGENT,
    line: { type: 'user', uuid: 'p1', timestamp: plain('p1').timestamp, message: { content: [] } },
    joined: { agent: { name: 'socrates-analyst' }, task_summary: 'read the spec', late: true },
  });
  assert.deepEqual(ingest.poll().records, []);
});

test('a finished flip makes one record timed by the mtime, and a wake re-arms it', () => {
  const s = session();
  s.lines(AGENT, plain('p1'));
  s.meta(AGENT, { ...named, finished: false }, 1000);
  const ingest = new Ingest(s.binding);
  const finishes = () => ingest.poll().records.filter((r) => r.event === 'Finished');
  assert.deepEqual(finishes(), []);
  s.meta(AGENT, { ...named, finished: true }, 2000);
  assert.deepEqual(finishes(), [
    { event: 'Finished', t_recv: 2000, payload: { session_id: SID, agent_id: AGENT } },
  ]);
  s.meta(AGENT, { ...named, finished: true }, 2500);
  assert.deepEqual(finishes(), [], 'still finished is not a flip');
  s.meta(AGENT, { ...named, finished: false }, 3000);
  assert.deepEqual(finishes(), []);
  s.meta(AGENT, { ...named, finished: true }, 4000);
  assert.equal(finishes().length, 1);
});

test('a half-written meta.json is tried again, not lost', () => {
  const s = session();
  s.lines(AGENT, plain('p1'));
  s.meta(AGENT, '{"agentType": "soc');
  const ingest = new Ingest(s.binding);
  assert.deepEqual(joinedOf(ingest.poll().records), [undefined]);
  assert.equal(ingest.health.skipped.size, 0);
  s.meta(AGENT, named);
  assert.equal((ingest.poll().records[0] as LineRecord).joined?.late, true);
});

test('meta.json is re-read only when its time or size moves', () => {
  const s = session();
  s.lines(AGENT, plain('p1'));
  s.meta(AGENT, '{"finished":false}', 1000);
  const ingest = new Ingest(s.binding);
  ingest.poll();
  s.meta(AGENT, '{"finished":true }', 1000);
  assert.deepEqual(ingest.poll().records, []);
  s.meta(AGENT, '{"finished":true }', 2000);
  assert.equal(ingest.poll().records.length, 1);
});

test('a bad line is skipped and counted for its agent, and the next still arrives', () => {
  const s = session();
  s.lines(AGENT, '{not json', '[1,2]', 'null', plain('p1'));
  const ingest = new Ingest(s.binding);
  assert.deepEqual((ingest.poll().records as LineRecord[]).map((r) => r.line['uuid']), ['p1']);
  assert.deepEqual([...ingest.health.skipped], [[AGENT, 3]]);
});

test('a line over the cap counts against its agent too', () => {
  const s = session();
  s.lines(AGENT, 'x'.repeat(LINE_CAP + 1), plain('p1'));
  const ingest = new Ingest(s.binding);
  assert.equal(ingest.poll(Infinity).records.length, 1);
  assert.deepEqual([...ingest.health.skipped], [[AGENT, 1]]);
});

test('a link, a FIFO, a folder and a bad name are refused and counted, and nothing hangs', () => {
  const s = session();
  s.lines(AGENT, plain('p1'));
  symlinkSync(s.file(AGENT), s.file('linkedlink1'));
  fifo(s.file('fifofifo1'));
  mkdirSync(s.file('folderfolder'));
  writeFileSync(join(s.folder, 'agent-bad.name!.jsonl'), '{}\n');
  writeFileSync(join(s.folder, `agent-${AGENT}.forked-skill.json`), '{}');
  const ingest = new Ingest(s.binding);
  assert.deepEqual((ingest.poll().records as LineRecord[]).map((r) => r.agent), [AGENT]);
  assert.equal(ingest.refused, 4);
});

test('a linked meta.json is never read, and an agent file swapped for a link is refused', () => {
  const s = session();
  s.lines(AGENT, plain('p1'));
  const outside = join(s.root, 'elsewhere.json');
  writeFileSync(outside, JSON.stringify(named));
  symlinkSync(outside, join(s.folder, `agent-${AGENT}.meta.json`));
  const ingest = new Ingest(s.binding);
  assert.deepEqual(joinedOf(ingest.poll().records), [undefined]);
  assert.equal(ingest.refused, 1);
  rmSync(s.file(AGENT));
  symlinkSync(outside, s.file(AGENT));
  ingest.poll();
  assert.equal(ingest.refused, 2);
});

test('an agent file that disappears is not a refusal', () => {
  const s = session();
  s.lines(AGENT, plain('p1'));
  const ingest = new Ingest(s.binding);
  ingest.poll();
  rmSync(s.file(AGENT));
  ingest.poll();
  assert.equal(ingest.refused, 0);
});

test('a session with no folder yet polls empty, then reads once files appear (MS-2)', () => {
  const root = dir();
  const binding: Binding = {
    source: 'engine',
    sessionId: SID,
    label: '-x',
    transcript: join(root, `${SID}.jsonl`),
    present: false,
  };
  const ingest = new Ingest(binding);
  assert.deepEqual(ingest.poll(), { records: [], more: false, bytes: 0 });
  mkdirSync(join(root, SID, 'subagents'), { recursive: true });
  writeFileSync(join(root, SID, 'subagents', `agent-${AGENT}.jsonl`), `${JSON.stringify(plain('p1'))}\n`);
  assert.equal(ingest.poll().records.length, 1);
});

test('a budget spreads a read over polls, and a restart reads the same records', () => {
  const s = session();
  s.meta(AGENT, { ...named, finished: true });
  s.meta(OTHER, named);
  const pad = 'x'.repeat(2_000_000);
  s.lines(AGENT, plain('p1'), plain('p2', pad), result('r1'));
  s.lines(OTHER, plain('q1'), plain('q2', pad));

  const drain = (budget: number) => {
    const ingest = new Ingest(s.binding);
    const records: SourceRecord[] = [];
    let polls = 0;
    for (let read = ingest.poll(budget); ; read = ingest.poll(budget)) {
      records.push(...read.records);
      polls += 1;
      if (!read.more) return { records, polls };
    }
  };
  const whole = drain(Infinity);
  const sliced = drain(1024);
  assert.equal(whole.polls, 1);
  assert.ok(sliced.polls > 1);
  assert.deepEqual(sliced.records, whole.records);
  assert.deepEqual(drain(Infinity).records, whole.records);
});

test('a blank line is neither a line nor a skip', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, '\n\none\n\n');
  const read = new Tail(path).read();
  assert.deepEqual([read.lines, read.skipped], [['one'], 0]);
});

test('a line split by a read is not mistaken for a blank one', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'par');
  const tail = new Tail(path);
  tail.read();
  appendFileSync(path, '\nnext\n');
  assert.deepEqual(tail.read().lines, ['par', 'next']);
});

test('a file that leaves and returns on the same inode is read again, and says so', () => {
  const root = dir();
  const path = join(root, 'f');
  writeFileSync(path, 'one\n');
  const tail = new Tail(path);
  tail.read();
  renameSync(path, join(root, 'aside'));
  assert.equal(tail.read().refusal, 'missing');
  renameSync(join(root, 'aside'), path);
  const back = tail.read();
  assert.deepEqual([back.restarted, back.lines], [true, ['one']]);
});

test('a read that fails partway keeps what it read and loses no line', (t) => {
  const path = join(dir(), 'f');
  const want = Array.from({ length: 300 }, (_, i) => `${i}`.padEnd(10_000, 'x'));
  writeFileSync(path, want.map((l) => `${l}\n`).join(''));
  const real = fs.readSync;
  let calls = 0;
  const failing = t.mock.method(fs, 'readSync', (...args: Parameters<typeof real>) => {
    calls += 1;
    if (calls === 2) throw Object.assign(new Error('EIO'), { code: 'EIO' });
    return real(...args);
  });
  syncBuiltinESMExports();
  const tail = new Tail(path);
  const failed = tail.read();
  failing.mock.restore();
  syncBuiltinESMExports();
  assert.equal(failed.refusal, 'unreadable');
  assert.equal(failed.more, true, 'bytes are left, and this read made progress');
  assert.ok(failed.lines.length > 0);
  assert.deepEqual([...failed.lines, ...tail.read().lines], want);
});

test('a read that fails with no progress does not ask to be polled again', (t) => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'a\n');
  t.mock.method(fs, 'readSync', () => {
    throw Object.assign(new Error('EIO'), { code: 'EIO' });
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const read = new Tail(path).read();
  assert.deepEqual([read.refusal, read.more, read.bytes], ['unreadable', false, 0]);
});

test('a failed fstat is refused and closes its descriptor', (t) => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'a\n');
  const closed: number[] = [];
  const realClose = fs.closeSync;
  t.mock.method(fs, 'fstatSync', () => {
    throw Object.assign(new Error('ESTALE'), { code: 'ESTALE' });
  });
  t.mock.method(fs, 'closeSync', (fd: number) => {
    closed.push(fd);
    realClose(fd);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  assert.deepEqual(safeOpen(path), { ok: false, refusal: 'unreadable' });
  assert.equal(closed.length, 1);
});

test('a failed close keeps the lines it read', (t) => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'a\n');
  const realClose = fs.closeSync;
  t.mock.method(fs, 'closeSync', (fd: number) => {
    realClose(fd);
    throw Object.assign(new Error('EIO'), { code: 'EIO' });
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  assert.deepEqual(new Tail(path).read().lines, ['a']);
});

test('a file that a link stood in for restarts, even back on its own inode', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'a\nb\n');
  const tail = new Tail(path);
  assert.deepEqual(tail.read().lines, ['a', 'b']);
  renameSync(path, `${path}.aside`);
  symlinkSync(`${path}.aside`, path);
  assert.equal(tail.read().refusal, 'symlink');
  rmSync(path);
  renameSync(`${path}.aside`, path);
  const read = tail.read();
  assert.deepEqual([read.restarted, read.lines], [true, ['a', 'b']]);
});

test('an unreadable file is the same file, and picks up where it was', () => {
  const path = join(dir(), 'f');
  writeFileSync(path, 'a\n');
  const tail = new Tail(path);
  tail.read();
  chmodSync(path, 0o000);
  assert.equal(tail.read().refusal, 'unreadable');
  chmodSync(path, 0o644);
  appendFileSync(path, 'b\n');
  const read = tail.read();
  assert.deepEqual([read.restarted, read.lines], [false, ['b']]);
});

test('safeOpen refuses a socket', async (t) => {
  const path = join(dir(), 's');
  const server = createServer();
  await new Promise<void>((done) => server.listen(path, done));
  t.after(() => server.close());
  assert.equal(safeOpen(path).ok, false);
});

test('a folder gone unreadable never throws out of poll, and a real session reads on after', (t) => {
  const s = session();
  s.lines(AGENT, plain('u1'));
  const ingest = new Ingest(s.binding);
  ingest.poll();
  chmodSync(s.folder, 0o000);
  t.after(() => chmodSync(s.folder, 0o755));
  assert.deepEqual(ingest.poll().records, []);
  assert.equal(ingest.refused, 2, 'the folder, and the agent file it can no longer open');
  chmodSync(s.folder, 0o755);
  s.lines(AGENT, plain('u2'));
  assert.equal(ingest.poll().records.length, 1);
  assert.equal(ingest.refused, 0);
});

test('subagents/ replaced by a file never throws out of poll', () => {
  const s = session();
  s.lines(AGENT, plain('u1'));
  const ingest = new Ingest(s.binding);
  ingest.poll();
  rmSync(s.folder, { recursive: true });
  writeFileSync(s.folder, '');
  assert.deepEqual(ingest.poll().records, []);
});

test('a transient failure to read meta.json is tried again, and its flip still arrives', (t) => {
  const s = session();
  s.lines(AGENT, plain('u1'));
  s.meta(AGENT, { ...named, finished: true });
  const metaPath = join(s.folder, `agent-${AGENT}.meta.json`);
  chmodSync(metaPath, 0o000);
  t.after(() => chmodSync(metaPath, 0o644));
  const ingest = new Ingest(s.binding);
  const first = ingest.poll().records;
  assert.equal(first.filter((r) => r.event === 'Finished').length, 0);
  assert.equal(ingest.refused, 1);
  chmodSync(metaPath, 0o644);
  const second = ingest.poll().records;
  assert.equal(second.filter((r) => r.event === 'Finished').length, 1);
  assert.equal(ingest.refused, 0);
  assert.deepEqual(ingest.poll().records, [], 'once read, it is not read again');
});

test('a meta.json over the cap is refused and counted, not silently dropped', () => {
  const s = session();
  s.lines(AGENT, plain('u1'));
  s.meta(AGENT, { ...named, pad: 'x'.repeat(LINE_CAP) });
  const ingest = new Ingest(s.binding);
  assert.deepEqual(joinedOf(ingest.poll().records), [undefined], 'and not parsed');
  assert.equal(ingest.refused, 1);
});

test('a replaced file counts its skips once, not once per read', () => {
  const s = session();
  s.lines(AGENT, '{broken', plain('u1'));
  const ingest = new Ingest(s.binding);
  ingest.poll();
  assert.equal(ingest.health.skipped.get(AGENT), 1);
  const next = `${s.file(AGENT)}.next`;
  writeFileSync(next, `{broken\n${JSON.stringify(plain('u1'))}\n`);
  renameSync(next, s.file(AGENT));
  ingest.poll();
  assert.equal(ingest.health.skipped.get(AGENT), 1);
});

test('a linked subagents/ or session folder is refused, with nothing read through it', () => {
  for (const linked of ['subagents', 'session'] as const) {
    const s = session();
    const elsewhere = join(dir(), 'real');
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, `agent-${AGENT}.jsonl`), `${JSON.stringify(plain('u1'))}\n`);
    if (linked === 'subagents') {
      rmSync(s.folder, { recursive: true });
      symlinkSync(elsewhere, s.folder);
    } else {
      const at = s.folder.slice(0, -'/subagents'.length);
      rmSync(at, { recursive: true });
      mkdirSync(join(dirname(elsewhere), 'above'));
      renameSync(elsewhere, join(dirname(elsewhere), 'above', 'subagents'));
      symlinkSync(join(dirname(elsewhere), 'above'), at);
    }
    const ingest = new Ingest(s.binding);
    assert.deepEqual(ingest.poll().records, [], linked);
    assert.equal(ingest.refused, 1, linked);
  }
});

test('a transient failure to list keeps the agents already known', (t) => {
  const s = session();
  const call = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c', name: 'Agent' }] } };
  const answer = { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'c' }] } };
  writeFileSync(s.transcript, `${JSON.stringify(call)}\n${JSON.stringify(answer)}\n`);
  s.lines(AGENT, plain('u1'));
  const ingest = new Ingest(s.binding);
  ingest.poll();
  chmodSync(s.folder, 0o000);
  t.after(() => chmodSync(s.folder, 0o755));
  ingest.poll();
  const notices = ingest.notices().map((n) => n.text);
  assert.ok(!notices.some((text) => text.includes('agent files')), notices.join());
});

test('a link taken away clears its refusal, and the real folder reads', () => {
  const s = session();
  const elsewhere = join(dir(), 'real');
  mkdirSync(elsewhere);
  rmSync(s.folder, { recursive: true });
  symlinkSync(elsewhere, s.folder);
  const ingest = new Ingest(s.binding);
  ingest.poll();
  assert.equal(ingest.refused, 1);
  rmSync(s.folder);
  mkdirSync(s.folder);
  s.lines(AGENT, plain('u1'));
  assert.equal(ingest.poll().records.length, 1);
  assert.equal(ingest.refused, 0);
});

test('a meta.json read that fails is refused, then tried again', (t) => {
  const s = session();
  s.lines(AGENT, plain('u1'));
  s.meta(AGENT, { ...named, finished: true });
  const real = fs.readSync;
  let failing = true;
  const reads = t.mock.method(fs, 'readSync', (...args: Parameters<typeof real>) => {
    // The transcript reads through its shared 1 MiB chunk; only meta.json sizes a buffer to itself.
    if (failing && (args[1] as Buffer).length < 1024) throw Object.assign(new Error('EIO'), { code: 'EIO' });
    return real(...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    reads.mock.restore();
    syncBuiltinESMExports();
  });
  const ingest = new Ingest(s.binding);
  ingest.poll();
  assert.equal(ingest.refused, 1);
  failing = false;
  assert.equal(ingest.poll().records.filter((r) => r.event === 'Finished').length, 1);
  assert.equal(ingest.refused, 0);
});

// Ship run #85, F-4: a folder above the leaf swapped for a link during the open, and back before anything else looks.
// The open is the only call that sees the link, so nothing before it could have caught it.
test('a folder swapped for a link during the open, and back, is refused as changed', (t) => {
  const root = dir();
  mkdirSync(join(root, 'd'));
  mkdirSync(join(root, 'e'));
  writeFileSync(join(root, 'd', 'f'), 'mine\n');
  writeFileSync(join(root, 'e', 'f'), 'planted\n');
  const path = join(root, 'd', 'f');
  const realOpen = fs.openSync;
  const closed: number[] = [];
  const realClose = fs.closeSync;
  t.mock.method(fs, 'openSync', (p: string, flags: number) => {
    renameSync(join(root, 'd'), join(root, 'd.kept'));
    symlinkSync(join(root, 'e'), join(root, 'd'));
    try {
      return realOpen(p, flags);
    } finally {
      rmSync(join(root, 'd'));
      renameSync(join(root, 'd.kept'), join(root, 'd'));
    }
  });
  t.mock.method(fs, 'closeSync', (fd: number) => {
    closed.push(fd);
    realClose(fd);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  assert.deepEqual(safeOpen(path), { ok: false, refusal: 'changed' });
  assert.deepEqual(safeOpen(path, { canonical: root }), { ok: false, refusal: 'changed' });
  assert.equal(closed.length, 2);
});

test('ship run #87: a file gone between the open and the look again is refused as changed', (t) => {
  // Control (mutant "#87: a file gone after the open passes"): the look again throws, and the catch must refuse.
  const root = dir();
  const path = join(root, 'f');
  writeFileSync(path, 'x');
  const real = fs.statSync;
  t.mock.method(fs, 'statSync', (...args: Parameters<typeof real>) => {
    if (args[0] === path) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return real(...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  assert.deepEqual(safeOpen(path), { ok: false, refusal: 'changed' });
  assert.deepEqual(safeOpen(path, { canonical: root }), { ok: false, refusal: 'changed' });
});

test('a link left below a canonical root is refused as changed; without canonical it is read', () => {
  const root = dir();
  mkdirSync(join(root, 'real'));
  writeFileSync(join(root, 'real', 'f'), 'x\n');
  symlinkSync(join(root, 'real'), join(root, 'via'));
  const path = join(root, 'via', 'f');
  assert.deepEqual(safeOpen(path, { canonical: root }), { ok: false, refusal: 'changed' });
  const plain = safeOpen(path);
  assert.ok(plain.ok);
  closeSync(plain.fd);
  const own = safeOpen(join(root, 'real', 'f'), { canonical: root });
  assert.ok(own.ok, 'its own spelling still opens');
  closeSync(own.fd);
  // A path that is not under the root it names is not under it, even where the two resolve alike (names of one length).
  symlinkSync(join(root, 'real'), join(root, 'link'));
  assert.deepEqual(safeOpen(join(root, 'real', 'f'), { canonical: join(root, 'link') }), { ok: false, refusal: 'changed' });
  // A tail of a transcript reads through the same check.
  assert.equal(new Tail(path, { canonical: root }).read().refusal, 'changed');
});

test('ship run #87, I-1: a canonical root reached through a link, or made after start, still reads; a link below it does not', () => {
  const base = dir();
  mkdirSync(join(base, 'home'));
  symlinkSync(join(base, 'home'), join(base, 'linked')); // A config folder reached through a link (D91).
  const root = join(base, 'linked', 'projects'); // Spelled as resolveRoots leaves it when projects/ is not there yet.
  mkdirSync(join(base, 'home', 'projects', '-p'), { recursive: true });
  writeFileSync(join(root, '-p', 'f'), 'x\n');
  const opened = safeOpen(join(root, '-p', 'f'), { canonical: root });
  assert.ok(opened.ok, 'the root itself may be reached through a link');
  closeSync(opened.fd);
  mkdirSync(join(base, 'home', 'elsewhere'));
  writeFileSync(join(base, 'home', 'elsewhere', 'f'), 'planted\n');
  symlinkSync(join(base, 'home', 'elsewhere'), join(root, '-q'));
  assert.deepEqual(safeOpen(join(root, '-q', 'f'), { canonical: root }), { ok: false, refusal: 'changed' });
});

test('ship run #87, I-3: an agent file or meta.json reached through a link put in after the folder check is refused', (t) => {
  for (const which of ['lines', 'meta'] as const) {
    const s = session();
    writeFileSync(s.transcript, `${JSON.stringify(plain('main'))}\n`);
    s.meta(AGENT, named);
    s.lines(AGENT, plain('p1'));
    const target = which === 'lines' ? s.file(AGENT) : join(s.folder, `agent-${AGENT}.meta.json`);
    const planted = join(s.root, 'planted');
    cpSync(join(s.root, SID), planted, { recursive: true }); // The same names, so only the spelling can tell.
    const real = join(s.root, SID);
    const realOpen = fs.openSync;
    const realReal = fs.realpathSync;
    let state: 'before' | 'linked' | 'back' = 'before';
    // The link goes in after `isLinked` looked and before the open, and stays through the look again; it is gone after.
    t.mock.method(fs, 'openSync', (p: string, flags: number) => {
      if (state === 'before' && p === target) {
        renameSync(real, join(s.root, 'kept'));
        symlinkSync(planted, real);
        state = 'linked';
      }
      return realOpen(p, flags);
    });
    t.mock.method(fs, 'realpathSync', (p: string) => {
      const answer = realReal(p);
      if (state === 'linked' && p === target) {
        rmSync(real);
        renameSync(join(s.root, 'kept'), real);
        state = 'back';
      }
      return answer;
    });
    syncBuiltinESMExports();
    const ingest = new Ingest(s.binding);
    try {
      ingest.poll();
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
    assert.equal(state, 'back', which);
    assert.equal(ingest.refused, 1, which);
  }
});

test('ship run #87, I-1: a session under a projects folder made after start, in a linked config folder, is read', () => {
  const base = dir();
  mkdirSync(join(base, 'home'));
  symlinkSync(join(base, 'home'), join(base, 'config'));
  const roots = resolveRoots({ CLAUDE_CONFIG_DIR: join(base, 'config') }, base); // No projects/ yet: left unresolved.
  assert.equal(roots.projects, join(base, 'config', 'projects'));
  mkdirSync(join(base, 'home', 'projects', '-p', SID, 'subagents'), { recursive: true });
  writeFileSync(join(roots.projects, '-p', `${SID}.jsonl`), `${JSON.stringify(plain('main'))}\n`);
  const ingest = new Ingest({ source: 'flag', sessionId: SID, label: '-p', transcript: join(roots.projects, '-p', `${SID}.jsonl`), present: true });
  ingest.poll();
  assert.equal(ingest.refused, 0);
});

test('ship run #85, F-4: a main transcript reached through a link is refused and counted; at its own spelling it is read', () => {
  const root = dir();
  mkdirSync(join(root, 'real'));
  writeFileSync(join(root, 'real', `${SID}.jsonl`), `${JSON.stringify(plain('main'))}\n`);
  symlinkSync(join(root, 'real'), join(root, 'via'));
  const at = (folder: string): Binding => ({ source: 'flag', sessionId: SID, label: '-x', transcript: join(root, folder, `${SID}.jsonl`), present: true });
  const linked = new Ingest(at('via'));
  linked.poll();
  assert.equal(linked.refused, 1);
  const own = new Ingest(at('real'));
  own.poll();
  assert.equal(own.refused, 0);
});
