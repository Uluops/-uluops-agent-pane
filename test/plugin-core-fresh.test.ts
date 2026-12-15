// Review run #48, F22: `plugin/hooks/core` is build output (`npm run build:plugin` copies it from `dist/`), ignored by
// git, and nothing checked that it was the current build. `claude plugin test` ran against whatever copy was there, so
// a change to `src/` could pass the plugin's tests on the old core. This holds every copied file equal to the build
// `npm test` just made. With no copy (a fresh clone, the mutant runner's tree) there is nothing to be stale.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const core = new URL('plugin/hooks/core/', root);
const dist = new URL('dist/', root);

test('the plugin\'s core copy is the current build: rerun `npm run build:plugin` when this fails', (t) => {
  if (!existsSync(core)) {
    t.skip('no plugin/hooks/core: build:plugin has not run here');
    return;
  }
  const copied = readdirSync(core).filter((name) => name.endsWith('.js') || name.endsWith('.d.ts'));
  assert.ok(copied.length > 0);
  const stale = copied.filter((name) => !existsSync(new URL(name, dist)) || !readFileSync(new URL(name, core)).equals(readFileSync(new URL(name, dist))));
  assert.deepEqual(stale, []);
});
