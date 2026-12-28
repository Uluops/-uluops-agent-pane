// The publish check (ship run #84): the plugin installs from GitHub's `main`, so a release from any other commit has
// no plugin. Run against a real clone, since what it asks is git's.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const script = new URL('../../scripts/check-pushed.mjs', import.meta.url).pathname;

test('a publish is refused unless HEAD is what origin has as main, with nothing uncommitted', () => {
  const dir = tempDir('pushed-');
  const work = join(dir, 'work');
  mkdirSync(work);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: work, env, stdio: 'pipe' });
  const check = () => {
    const r = spawnSync(process.execPath, [script], { cwd: work, env, encoding: 'utf8' });
    return [r.status, r.stderr] as const;
  };
  const commit = (text: string) => {
    writeFileSync(join(work, 'a'), text);
    git('add', '.');
    git('commit', '-m', text);
  };
  execFileSync('git', ['init', '--bare', join(dir, 'origin')], { env, stdio: 'pipe' });
  git('init', '-b', 'main');
  commit('one');
  assert.match(check()[1], /git could not say/, 'no origin');
  git('remote', 'add', 'origin', join(dir, 'origin'));
  assert.match(check()[1], /origin has no main/);
  git('push', 'origin', 'main');
  assert.deepEqual(check(), [0, '']);
  writeFileSync(join(work, 'b'), 'x');
  assert.match(check()[1], /not committed/);
  commit('two');
  assert.equal(check()[0], 1);
  assert.match(check()[1], /push main/);
  git('push', 'origin', 'main:other');
  assert.equal(check()[0], 1, 'on another branch is not on main');
  git('push', 'origin', 'main');
  assert.deepEqual(check(), [0, '']);
});
