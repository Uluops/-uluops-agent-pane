// R3-1 (main spec §11.1): `scripts/build-plugin.mjs` copies the core the in-session pane runs, and refuses a
// core that could not run in a Claude Code hooks module (no Node, no DOM, no import()). The copy is derived
// by walking imports, so these tests hold the walk to what it must find and the refusals to what they must
// catch. Controls: each planted defect is put into a module of the closure (`words.js`) of a copy of the real
// build, which passes unplanted; a planted Node import in a module OUTSIDE the closure must not refuse, since
// the dashboard's own modules (`tail`, `spool`) use Node by design.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const script = new URL('../../scripts/build-plugin.mjs', import.meta.url).pathname;
const dist = new URL('../../dist', import.meta.url).pathname;
const THEME = new URL('../../node_modules/@uluops/agent-pane-theme', import.meta.url).pathname;

/** A copy of the real build and of the installed theme package (D337), with `line` appended to `module` (a theme
 *  module as `agent-pane-theme/<file>`), and where the core would be copied to. */
function planted(module: string | null, line: string): { dist: string; theme: string; out: string } {
  const root = tempDir('ap-plugin-');
  const copy = join(root, 'dist');
  const theme = join(root, 'node_modules', '@uluops', 'agent-pane-theme');
  cpSync(dist, copy, { recursive: true });
  cpSync(THEME, theme, { recursive: true });
  if (module !== null) {
    const inTheme = module.startsWith('agent-pane-theme/');
    appendFileSync(inTheme ? join(theme, 'dist', module.slice('agent-pane-theme/'.length)) : join(copy, module), `\n${line}\n`);
  }
  return { dist: copy, theme, out: join(root, 'core') };
}

function build(at: { dist: string; theme: string; out: string }) {
  const r = spawnSync(process.execPath, [script, '--dist', at.dist, '--out', at.out, '--theme', at.theme], { encoding: 'utf8' });
  const files = existsSync(at.out) ? readdirSync(at.out, { recursive: true }).map(String).filter((f) => f.includes('.')).sort() : null;
  return { status: r.status, stderr: r.stderr, files };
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

test('D337: the theme package is copied into agent-pane-theme/, byte for byte, and the pane files name it by relative path', () => {
  const at = planted(null, '');
  const r = build(at);
  assert.equal(r.status, 0, r.stderr);
  const files = r.files ?? [];
  const theme = files.filter((f) => f.startsWith('agent-pane-theme/'));
  // The modules the core imports of it, with their own imports (width -> hidden): not its validator.
  assert.deepEqual(theme.filter((f) => f.endsWith('.js')), ['agent-pane-theme/colour.js', 'agent-pane-theme/hidden.js', 'agent-pane-theme/width.js', 'agent-pane-theme/words.js']);
  for (const f of theme) assert.ok(readFileSync(join(at.out, f)).equals(readFileSync(join(at.theme, 'dist', f.slice('agent-pane-theme/'.length)))), `${f} as published`);
  // No copied file still names the package: every form the walk reads was rewritten.
  for (const f of files) assert.doesNotMatch(readFileSync(join(at.out, f), 'utf8'), /['"]@uluops\/agent-pane-theme/, f);
  assert.match(readFileSync(join(at.out, 'cells.js'), 'utf8'), /from '\.\/agent-pane-theme\/width\.js'/);
  assert.match(readFileSync(join(at.out, 'style.d.ts'), 'utf8'), /from '\.\/agent-pane-theme\/colour\.js'/);
});

test('D337: the theme copy is held to the same rules: a Node import or a global in it refuses the copy', () => {
  const node = build(planted('agent-pane-theme/words.js', "import { readFileSync } from 'node:fs'; void readFileSync;"));
  assert.equal(node.status, 1);
  assert.match(node.stderr, /agent-pane-theme\/words\.js: imports 'node:fs'/);
  assert.equal(node.files, null);
  const global = build(planted('agent-pane-theme/colour.js', 'export const planted = () => process;'));
  assert.equal(global.status, 1);
  assert.match(global.stderr, /agent-pane-theme\/colour\.js:\d+: Cannot find name 'process'/);
});

test('D337: only the theme package by its exported specifiers: another package, an unexported subpath, a path out of the folder', () => {
  const other = build(planted('words.js', "import '@uluops/sprites';"));
  assert.equal(other.status, 1);
  assert.match(other.stderr, /words\.js: imports '@uluops\/sprites'/);
  const deep = build(planted('words.js', "import '@uluops/agent-pane-theme/dist/colour.js';"));
  assert.equal(deep.status, 1);
  assert.match(deep.stderr, /words\.js: imports '@uluops\/agent-pane-theme\/dist\/colour\.js', which @uluops\/agent-pane-theme does not export/);
  const out = build(planted('agent-pane-theme/words.js', "import '../frame.js';"));
  assert.equal(out.status, 1);
  assert.match(out.stderr, /agent-pane-theme\/words\.js: imports '\.\.\/frame\.js'/);
  // The control: the package by an exported subpath is copied, not refused.
  assert.equal(build(planted('words.js', "import '@uluops/agent-pane-theme/hidden';")).status, 0);
});

test('D337: a missing theme package refuses the copy, naming the install', () => {
  const at = planted(null, '');
  const r = build({ ...at, theme: join(at.theme, 'absent') });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /@uluops\/agent-pane-theme: not installed at /);
  assert.equal(r.files, null);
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
