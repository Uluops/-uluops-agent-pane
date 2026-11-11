// The version label (D74, U18 exit): printed only when the spawn record, joined by agent id, names a file
// that really resolves under ~/.claude/agents. Every other case prints nothing and fails nothing.
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { agentsRoot, spawnsPath, SpawnVersions } from '../src/versions.js';

/** A home with an agents folder, a repo agent named like a shipped one, and an empty spawn record. */
function home() {
  const dir = realpathSync(tempDir('agent-pane-versions-'));
  const agents = agentsRoot(dir);
  mkdirSync(agents, { recursive: true });
  writeFileSync(join(agents, 'reviewer.md'), 'version: 1.2.0');
  const repo = join(dir, 'repo', '.claude', 'agents');
  mkdirSync(repo, { recursive: true });
  writeFileSync(join(repo, 'reviewer.md'), 'version: 9.9.9');
  mkdirSync(join(dir, '.claude', 'agents-old'));
  writeFileSync(join(dir, '.claude', 'agents-old', 'reviewer.md'), 'x');
  return { dir, agents, repo, spawns: spawnsPath(dir) };
}

const record = (agent_id: string, path: string | null, version = '1.2.0') => ({
  agent_id,
  agent_type: 'reviewer',
  spawned_at_ms: 1,
  definition: path === null ? null : { name: 'reviewer', version, sha256: 'x', path, mtimeMs: 1 },
  unresolved: path === null,
});
const append = (path: string, ...lines: (object | string)[]) =>
  appendFileSync(path, lines.map((l) => `${typeof l === 'string' ? l : JSON.stringify(l)}\n`).join(''));
const versions = (h: ReturnType<typeof home>) => {
  const v = new SpawnVersions(h.spawns, h.agents);
  v.poll();
  return v;
};

test('a definition under ~/.claude/agents prints its version, joined by agent id', () => {
  const h = home();
  append(h.spawns, record('a1', join(h.agents, 'reviewer.md')));
  assert.equal(versions(h).versionOf('a1'), '1.2.0');
});

test("a repo agent named like a shipped one prints nothing, though the real one ran earlier and has a record", () => {
  const h = home();
  append(h.spawns, record('a1', join(h.agents, 'reviewer.md')), record('a2', join(h.repo, 'reviewer.md'), '9.9.9'));
  const v = versions(h);
  assert.equal(v.versionOf('a1'), '1.2.0');
  assert.equal(v.versionOf('a2'), null);
});

test('~/.claude/agents-old does not pass for ~/.claude/agents', () => {
  const h = home();
  append(h.spawns, record('a1', join(h.dir, '.claude', 'agents-old', 'reviewer.md')));
  assert.equal(versions(h).versionOf('a1'), null);
});

test('a link under the agents folder that leads out of it prints nothing; one that leads in does', () => {
  const h = home();
  symlinkSync(join(h.repo, 'reviewer.md'), join(h.agents, 'out.md'));
  symlinkSync(join(h.agents, 'reviewer.md'), join(h.dir, 'in.md'));
  append(h.spawns, record('a1', join(h.agents, 'out.md')), record('a2', join(h.dir, 'in.md')));
  const v = versions(h);
  assert.equal(v.versionOf('a1'), null);
  assert.equal(v.versionOf('a2'), '1.2.0');
});

test('an agents folder that is itself a link works: the root resolves once (D91)', () => {
  const h = home();
  const real = join(h.dir, 'dotfiles-agents');
  mkdirSync(real);
  writeFileSync(join(real, 'reviewer.md'), 'x');
  rmSync(h.agents, { recursive: true });
  symlinkSync(real, h.agents);
  append(h.spawns, record('a1', join(h.agents, 'reviewer.md')));
  assert.equal(versions(h).versionOf('a1'), '1.2.0');
});

test('no record, a null definition, a gone file, a relative path or garbage print nothing and throw nothing', () => {
  const h = home();
  assert.equal(versions(h).versionOf('a1'), null); // no record file at all
  append(h.spawns, 'not json', '[]', '{"agent_id":5}', record('a1', null), record('a2', join(h.agents, 'gone.md')), record('a3', relative(process.cwd(), join(h.agents, 'reviewer.md'))));
  const v = versions(h);
  for (const id of ['a1', 'a2', 'a3', 'a4']) assert.equal(v.versionOf(id), null, id);
});

test('two records for one id that disagree print nothing; an agreeing repeat is fine', () => {
  const h = home();
  const good = record('a1', join(h.agents, 'reviewer.md'));
  append(h.spawns, good, good, record('a2', join(h.agents, 'reviewer.md')));
  const v = versions(h);
  assert.equal(v.versionOf('a1'), '1.2.0');
  assert.equal(v.versionOf('a2'), '1.2.0');
  append(h.spawns, record('a2', join(h.agents, 'reviewer.md'), '2.0.0'));
  v.poll();
  assert.equal(v.versionOf('a2'), null, 'a later disagreeing record withdraws the label');
});

test('a record that lands after the agent is first asked about is still read', () => {
  const h = home();
  const v = versions(h);
  assert.equal(v.versionOf('a1'), null);
  append(h.spawns, record('a1', join(h.agents, 'reviewer.md')));
  v.poll();
  assert.equal(v.versionOf('a1'), '1.2.0');
});

test('a version is cleaned and cut', () => {
  const h = home();
  append(h.spawns, record('a1', join(h.agents, 'reviewer.md'), '1.0\u001b[31m\u202e'), record('a2', join(h.agents, 'reviewer.md'), 'x'.repeat(100)), record('a3', join(h.agents, 'reviewer.md'), '  '));
  const v = versions(h);
  assert.ok(!/[\u001b\u202e]/u.test(v.versionOf('a1') ?? ''), v.versionOf('a1') ?? '');
  assert.equal(v.versionOf('a2')?.length, 24);
  assert.equal(v.versionOf('a3'), null);
});

test('a spawn record behind a link is refused, like every file the follower opens', () => {
  const h = home();
  const elsewhere = join(h.dir, 'elsewhere.jsonl');
  append(elsewhere, record('a1', join(h.agents, 'reviewer.md')));
  symlinkSync(elsewhere, h.spawns);
  assert.equal(versions(h).versionOf('a1'), null);
});
