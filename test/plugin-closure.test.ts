// R3-1 (main spec §11.1): `scripts/build-plugin.mjs` copies the core the in-session pane runs, and refuses a
// core that could not run in a Claude Code hooks module (no Node, no DOM, no import()). The copy is derived
// by walking imports, so these tests hold the walk to what it must find and the refusals to what they must
// catch. Controls: each planted defect is put into a module of the closure (`words.js`) of a copy of the real
// build, which passes unplanted; a planted Node import in a module OUTSIDE the closure must not refuse, since
// the dashboard's own modules (`tail`, `spool`) use Node by design.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const script = new URL('../../scripts/build-plugin.mjs', import.meta.url).pathname;
const dist = new URL('../../dist', import.meta.url).pathname;

/** A copy of the real build with `line` appended to `module`, and where the core would be copied to. */
function planted(module: string | null, line: string): { dist: string; out: string } {
  const root = tempDir('ap-plugin-');
  const copy = join(root, 'dist');
  cpSync(dist, copy, { recursive: true });
  if (module !== null) appendFileSync(join(copy, module), `\n${line}\n`);
  return { dist: copy, out: join(root, 'core') };
}

function build(at: { dist: string; out: string }) {
  const r = spawnSync(process.execPath, [script, '--dist', at.dist, '--out', at.out], { encoding: 'utf8' });
  return { status: r.status, stderr: r.stderr, files: existsSync(at.out) ? readdirSync(at.out).sort() : null };
}

test('R3-1: the real build copies the closure of frame.js, adapter_a.js (R3-2) and catch_up.js (R3-3), and nothing the core does not run', () => {
  const r = build(planted(null, ''));
  assert.equal(r.status, 0, r.stderr);
  const files = r.files ?? [];
  const js = files.filter((f) => f.endsWith('.js'));
  // Not inert: the walk reached past frame.js's own imports (sanitize.js is two hops away, via paint.js).
  for (const f of ['frame.js', 'cells.js', 'compose.js', 'paint.js', 'sanitize.js', 'adapter_a.js', 'catch_up.js', 'gate.js']) assert.ok(js.includes(f), `${f} copied`);
  // The Node side of the package stays out (main spec §11.1 census, 2026-12-12).
  for (const f of ['tail.js', 'ingest.js', 'spool.js', 'safe_open.js', 'binding.js', 'report.js', 'themes.js', 'install.js', 'cli.js']) {
    assert.ok(!js.includes(f), `${f} not copied`);
  }
  // Every module that runs is typed, so the plugin can import it (cells.js is imported by register.tsx).
  for (const f of js) assert.ok(files.includes(f.replace(/\.js$/, '.d.ts')), `${f} has its declarations`);
});

test('R3-1: a Node import in the closure is refused, and nothing is written', () => {
  const r = build(planted('words.js', "import { readFileSync } from 'node:fs'; void readFileSync;"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /words\.js: imports 'node:fs'/);
  assert.equal(r.files, null);
});

test('R3-1: a bare package import in the closure is refused', () => {
  const r = build(planted('words.js', "import 'ajv';"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /words\.js: imports 'ajv'/);
});

test('R3-1: Buffer, process, console and setTimeout in the closure are refused (none is in the hooks runtime)', () => {
  for (const name of ['Buffer', 'process', 'console', 'setTimeout']) {
    const r = build(planted('words.js', `export const planted = () => ${name};`));
    assert.equal(r.status, 1, `${name} refused`);
    assert.match(r.stderr, new RegExp(`words\\.js:\\d+: Cannot find name '${name}'`));
    assert.equal(r.files, null);
  }
});

test('R3-1: a dynamic import() in the closure is refused (a module holding one does not load)', () => {
  const r = build(planted('words.js', "export const later = () => import('./cells.js');"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /words\.js: dynamic import\(\.\/cells\.js\)/);
});

test('R3-1: a runtime global the hooks module has (TextEncoder) is not refused', () => {
  const r = build(planted('words.js', 'export const bytes = (s) => new TextEncoder().encode(s);'));
  assert.equal(r.status, 0, r.stderr);
});

test('R3-1: Node in a module outside the closure does not refuse the copy', () => {
  // tail.js already imports node:fs; plant Buffer as well, to show the check reads only what is copied.
  const r = build(planted('tail.js', "export const planted = () => Buffer.from('x');"));
  assert.equal(r.status, 0, r.stderr);
});

test('R3-1: stated limit: a global read through globalThis is not caught', () => {
  // build-plugin.mjs's header says so; this pins it, so a change in the checker shows here.
  const r = build(planted('words.js', 'export const planted = () => globalThis.process;'));
  assert.equal(r.status, 0);
});
