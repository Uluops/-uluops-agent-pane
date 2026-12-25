// R3-6 (main spec §11.1; D313; review run #48, F20): the plugin is type-checked against engine declarations
// pinned in the repository, and `scripts/engine-types.mjs` checks it against a newer build's. These tests
// hold the pin readable and whole, the lookup to the build asked for, and the check to its one job: a
// change in the engine's API that the plugin relies on fails the check, shown here by removing `$.fs` from
// a copy of the pinned declarations (the control), against which the unchanged copy passes.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

type EngineTypes = {
  versionOf(files: string[]): string;
  typesFor(version: string, at?: { laid?: string; tmpRoots?: string[] }): { source: string; files: string[]; layout: 'laid' | 'bundled' } | null;
  typecheckAgainst(files: string[]): { ok: boolean; output: string };
};

const root = new URL('../../', import.meta.url).pathname;
const pin = join(root, 'engine-types');
const load = async (): Promise<EngineTypes> => (await import(new URL('scripts/engine-types.mjs', new URL('../../', import.meta.url)).href)) as EngineTypes;
const pinned = (): string[] => readdirSync(pin, { recursive: true }).map(String).filter((f) => f.endsWith('.d.ts')).map((f) => join(pin, f));

test('R3-6: the pin names one build on every file, read from the files themselves', async () => {
  const { versionOf } = await load();
  const files = pinned();
  assert.ok(files.length > 0, 'engine-types/ holds no declarations');
  assert.match(versionOf(files), /^\d+\.\d+\.\d+$/);
});

test('R3-6: files that disagree on their build, or name none, are refused', async () => {
  const { versionOf } = await load();
  const dir = tempDir('ap-engine-');
  writeFileSync(join(dir, 'a.d.ts'), '// Written by Claude Code 2.1.316.\n');
  writeFileSync(join(dir, 'b.d.ts'), '// Written by Claude Code 2.1.317.\n');
  writeFileSync(join(dir, 'c.d.ts'), 'declare const x: 1;\n');
  assert.throws(() => versionOf([join(dir, 'a.d.ts'), join(dir, 'b.d.ts')]), /disagree/);
  assert.throws(() => versionOf([join(dir, 'c.d.ts')]), /does not say/);
});

test('R3-6: a newer build\'s types are found in a loaded plugin\'s folder first, then the skill\'s copy, and only for that build', async () => {
  const { typesFor } = await load();
  const dir = tempDir('ap-engine-');
  const laid = join(dir, 'laid');
  mkdirSync(join(laid, 'claude-code'), { recursive: true });
  mkdirSync(join(laid, 'claude-code-mcp'), { recursive: true });
  mkdirSync(join(laid, 'claude-code-tools'), { recursive: true });
  writeFileSync(join(laid, 'claude-code', 'index.d.ts'), '// Written by Claude Code 9.0.0.\n');
  writeFileSync(join(laid, 'claude-code-mcp', 'index.d.ts'), 'this machine\'s servers, never read\n');
  // As the engine writes it: no build on its first line. Read as API, it made the whole folder unusable.
  writeFileSync(join(laid, 'claude-code-tools', 'index.d.ts'), '// The inputs of the built-in tools this build has\n');
  const skill = join(dir, 'tmp', 'bundled-skills', '9.0.1', 'abc', 'plugin-authoring', 'types');
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, 'claude-code.d.ts'), '// Written by Claude Code 9.0.1.\n');

  const fromLaid = typesFor('9.0.0', { laid, tmpRoots: [join(dir, 'tmp')] });
  assert.equal(fromLaid?.layout, 'laid');
  assert.deepEqual(fromLaid?.files, [join(laid, 'claude-code', 'index.d.ts')]);
  assert.equal(typesFor('9.0.1', { laid, tmpRoots: [join(dir, 'tmp')] })?.layout, 'bundled');
  assert.equal(typesFor('9.0.2', { laid, tmpRoots: [join(dir, 'tmp')] }), null);
});

test('R3-6: the plugin type-checks against the pin, and fails when the engine drops a noun it uses (control)', async (t) => {
  if (!existsSync(join(root, 'plugin', 'hooks', 'core'))) {
    t.skip('no plugin/hooks/core to type-check (the mutant runner\'s tree)');
    return;
  }
  const { typecheckAgainst } = await load();
  const files = pinned();
  const passing = typecheckAgainst(files);
  assert.equal(passing.ok, true, passing.output);

  const dir = tempDir('ap-engine-');
  const changed = files.map((file, i) => {
    const copy = join(dir, `${i}.d.ts`);
    cpSync(file, copy);
    return copy;
  });
  const api = changed.find((f) => /^ {6}fs: \{$/m.test(readFileSync(f, 'utf8')));
  assert.ok(api, 'no `fs:` noun in the pinned declarations to remove');
  writeFileSync(api, readFileSync(api, 'utf8').replace(/^ {6}fs: \{$/m, '      fsRenamedInANewBuild: {'));
  const failing = typecheckAgainst(changed);
  assert.equal(failing.ok, false);
  assert.match(failing.output, /Property 'fs' does not exist/);
});
