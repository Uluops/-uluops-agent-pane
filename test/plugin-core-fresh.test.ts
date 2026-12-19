// Review run #48, F22: `plugin/hooks/core` is build output (`npm run build:plugin` copies it from `dist/`), ignored by
// git, and nothing checked that it was the current build. `claude plugin test` ran against whatever copy was there, so
// a change to `src/` could pass the plugin's tests on the old core. This holds every copied file equal to the build
// `npm test` just made. Since R3-6 the copy is committed, since a marketplace install reads the plugin from git, so
// this is also what stops a commit carrying `src/` changes without the core they build. A missing core is skipped
// here: the mutant runner's tree has none (a mutated build would differ from any copy), and in a checkout
// `npm run typecheck:plugin` (in verify) refuses a missing core with the fix.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const root = new URL('../../', import.meta.url);
const core = new URL('plugin/hooks/core/', root);
const dist = new URL('dist/', root);

test('the plugin\'s core copy is the current build: rerun `npm run build:plugin` when this fails', (t) => {
  if (!existsSync(core)) {
    t.skip('no plugin/hooks/core (the mutant runner\'s tree; in a checkout typecheck:plugin refuses this)');
    return;
  }
  // A fresh copy from the build `npm test` just made, compared whole: a file the committed core lacks (a module
  // newly in the closure) or still holds (one that left it) is stale as surely as a changed one.
  const fresh = join(tempDir('ap-core-'), 'core');
  const script = new URL('scripts/build-plugin.mjs', root).pathname;
  const run = spawnSync(process.execPath, [script, '--dist', new URL(dist).pathname, '--out', fresh], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  // Recursive: the theme package's copy is a subfolder of the core (D337).
  const names = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).filter((name) => name.endsWith('.js') || name.endsWith('.d.ts')).sort();
  const committed = names(new URL(core).pathname);
  const built = names(fresh);
  assert.ok(built.length > 0);
  const fix = 'run `npm run build:plugin` and commit plugin/hooks/core/';
  const missing = built.filter((name) => !committed.includes(name));
  const extra = committed.filter((name) => !built.includes(name));
  assert.deepEqual({ missing, extra }, { missing: [], extra: [] }, `plugin/hooks/core lacks ${missing.join(', ') || 'nothing'} and holds ${extra.join(', ') || 'nothing'} the build no longer makes: ${fix}`);
  const stale = built.filter((name) => !readFileSync(new URL(name, core)).equals(readFileSync(join(fresh, name))));
  assert.deepEqual(stale, [], `plugin/hooks/core is stale for ${stale.join(', ')}: ${fix}`);
});
