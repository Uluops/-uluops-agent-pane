import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { agentCount, formatSessions, listSessions, resolveRoots } from '../src/sessions.js';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const cli = new URL('../../dist/cli.js', import.meta.url).pathname;

function fixture() {
  const claude = realpathSync(mkdtempSync(join(tmpdir(), 'agent-pane-sessions-')));
  const roots = resolveRoots({ CLAUDE_CONFIG_DIR: claude }, '/nonexistent');
  mkdirSync(join(roots.projects, '-one', A, 'subagents'), { recursive: true });
  mkdirSync(join(roots.projects, '-two'));
  writeFileSync(join(roots.projects, '-one', `${A}.jsonl`), '');
  writeFileSync(join(roots.projects, '-two', `${B}.jsonl`), '');
  writeFileSync(join(roots.projects, '-one', A, 'subagents', 'agent-a16c5fbf.jsonl'), '');
  writeFileSync(join(roots.projects, '-one', A, 'subagents', 'agent-a16c5fbf.meta.json'), '');
  writeFileSync(join(roots.projects, '-one', A, 'subagents', 'agent-x.jsonl'), ''); // A name `ingest` refuses.
  utimesSync(join(roots.projects, '-one', `${A}.jsonl`), 100, 100);
  utimesSync(join(roots.projects, '-two', `${B}.jsonl`), 200, 200);
  return { claude, roots };
}

test('CLAUDE_CONFIG_DIR moves the root, and sessions list newest first', () => {
  const { claude, roots } = fixture();
  assert.equal(roots.projects, join(claude, 'projects'));
  assert.deepEqual(listSessions(roots).map((s) => s.id), [B, A]);
});

test('a name failing its pattern is never listed, nor is a linked transcript', () => {
  const { roots } = fixture();
  writeFileSync(join(roots.projects, '-one', 'bad name!.jsonl'), '');
  writeFileSync(join(roots.projects, '-one', 'notes.txt'), '');
  symlinkSync(join(roots.projects, '-two', `${B}.jsonl`), join(roots.projects, '-one', 'linked-00.jsonl'));
  mkdirSync(join(roots.projects, 'bad.slug'));
  writeFileSync(join(roots.projects, 'bad.slug', 'cccccccc-0.jsonl'), '');
  assert.deepEqual(listSessions(roots).map((s) => s.id), [B, A]);
});

test('agents are counted from subagents/agent-*.jsonl alone', () => {
  const { roots } = fixture();
  const [b, a] = listSessions(roots);
  assert.ok(a && b);
  assert.deepEqual([agentCount(a), agentCount(b)], [1, 0]);
});

test('a line carries the prefix, age, agents and folder', () => {
  const { roots } = fixture();
  const [b, a] = listSessions(roots);
  assert.ok(a && b);
  const now = 200_000 + 90 * 60_000;
  assert.equal(formatSessions([b], now), `bbbbbbbb    1h     0  -two\n`);
  assert.equal(formatSessions([a], 100_000 + 3 * 86_400_000), `aaaaaaaa    3d     1  -one\n`);
  assert.equal(formatSessions([a], 100_000 + 5 * 60_000), `aaaaaaaa    5m     1  -one\n`);
});

test('`agent-pane sessions` prints the store and survives a missing one', () => {
  const { claude } = fixture();
  const env = { ...process.env, CLAUDE_CONFIG_DIR: claude };
  const listed = spawnSync(process.execPath, [cli, 'sessions'], { encoding: 'utf8', env });
  assert.equal(listed.status, 0);
  assert.deepEqual(listed.stdout.trim().split('\n').map((line) => line.slice(0, 8)), ['bbbbbbbb', 'aaaaaaaa']);

  const missing = { ...process.env, CLAUDE_CONFIG_DIR: join(claude, 'absent') };
  const empty = spawnSync(process.execPath, [cli, 'sessions'], { encoding: 'utf8', env: missing });
  assert.deepEqual([empty.status, empty.stdout], [0, '']);
});

test('age changes unit exactly at the hour and at two days, and a future file reads 0m', () => {
  const { roots } = fixture();
  const [b] = listSessions(roots);
  assert.ok(b);
  const age = (minutes: number) => formatSessions([b], 200_000 + minutes * 60_000).slice(9, 15).trim();
  assert.deepEqual([59, 60, 47 * 60 + 59, 48 * 60].map(age), ['59m', '1h', '47h', '2d']);
  assert.equal(age(-5), '0m');
});

test('equal times list by id, whichever the folders give first', () => {
  const { roots } = fixture();
  utimesSync(join(roots.projects, '-two', `${B}.jsonl`), 100, 100);
  assert.deepEqual(listSessions(roots).map((s) => s.id), [A, B]);
});

test('an empty CLAUDE_CONFIG_DIR means the default, not the current folder', () => {
  assert.equal(resolveRoots({ CLAUDE_CONFIG_DIR: '' }, '/nonexistent').projects, '/nonexistent/.claude/projects');
});

test('a folder that lists but cannot be read into does not stop the listing', (t) => {
  const { roots } = fixture();
  const folder = join(roots.projects, '-one');
  chmodSync(folder, 0o400);
  t.after(() => chmodSync(folder, 0o755));
  assert.deepEqual(listSessions(roots).map((s) => s.id), [B]);
});
