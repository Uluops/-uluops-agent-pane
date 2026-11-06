import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const cli = new URL('../../dist/cli.js', import.meta.url).pathname;
const manifest = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}

test('--version prints the manifest version and exits 0', () => {
  const r = run('--version');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, `${manifest.version}\n`);
});

test('no arguments prints usage and exits 0', () => {
  const r = run();
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^Usage: agent-pane/);
});

test('an unknown argument exits 2 and is not echoed', () => {
  const r = run('\u001b[31mplanted');
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.ok(!r.stderr.includes('planted'));
});
