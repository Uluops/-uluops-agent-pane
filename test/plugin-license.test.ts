// Review run #49 (public-interface F5): a marketplace install copies `plugin/` alone, so the repository's `LICENSE`
// did not reach installers. The plugin carries its own copy; this holds it equal to the repository's, so the two
// cannot say different things.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);

test('the plugin carries the repository\'s LICENSE, unchanged', () => {
  assert.equal(readFileSync(new URL('plugin/LICENSE', root), 'utf8'), readFileSync(new URL('LICENSE', root), 'utf8'));
});
