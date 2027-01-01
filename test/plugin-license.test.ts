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

test('both manifests name the license LICENSE holds, and the package is public', () => {
  const json = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as { license?: unknown; publishConfig?: { access?: unknown } };
  assert.match(readFileSync(new URL('LICENSE', root), 'utf8'), /^MIT License\n/);
  assert.equal(json('package.json').license, 'MIT');
  assert.equal(json('plugin/.claude-plugin/plugin.json').license, 'MIT');
  assert.equal(json('package.json').publishConfig?.access, 'public'); // Public from 0.1.1 (Alex 2027-01-01; restricted by his 2026-12-25 ruling until then).
});
