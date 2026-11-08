import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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

test('-V, -h and --help answer like their long forms', () => {
  assert.equal(run('-V').stdout, `${manifest.version}\n`);
  assert.match(run('-h').stdout, /^Usage: agent-pane/);
  assert.match(run('--help').stdout, /^Usage: agent-pane/);
});

test('`sessions` takes no argument', () => {
  assert.equal(run('sessions', 'extra').status, 2);
});

test('a pipe closed early is not a failure', async () => {
  const child = spawn('sh', ['-c', `"${process.execPath}" "${cli}" --help | true`], { stdio: 'pipe' });
  let stderr = '';
  child.stderr.on('data', (data: Buffer) => (stderr += data.toString()));
  await new Promise((done) => child.on('close', done));
  assert.ok(!stderr.includes('EPIPE'), stderr);
});

test('a damaged manifest prints unknown, not a stack or undefined', () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-pane-cli-'));
  mkdirSync(join(root, 'dist'));
  for (const name of readdirSync(dirname(cli))) copyFileSync(join(dirname(cli), name), join(root, 'dist', name));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', type: 'module' }));
  const r = spawnSync(process.execPath, [join(root, 'dist', 'cli.js'), '--version'], { encoding: 'utf8' });
  assert.deepEqual([r.status, r.stdout], [0, 'unknown\n']);
});

test('follow --help and -h print usage and exit 0', () => {
  for (const flag of ['--help', '-h']) {
    const r = run('follow', flag);
    assert.equal(r.status, 0, flag);
    assert.match(r.stdout, /^Usage: agent-pane follow/);
  }
});

test('a flag where a value belongs is a usage error, not a value', () => {
  for (const args of [['--label', '--plain'], ['--session', '--plain']]) {
    const r = run('follow', ...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /unknown arguments/);
  }
});
