// R3-6 (main spec §11.1): the plugin ships from this repository's marketplace, so three files must agree that
// nothing else checks: the marketplace lists the plugin by the name its manifest gives and at the folder that
// holds it, and the plugin's version is the package's, so the two front ends (npm and the marketplace) built
// from one commit share a version prefix (review run #48, F18: they still update apart).
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const root = new URL('../../', import.meta.url);
const json = (path: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as Record<string, unknown>;

test('R3-6: the marketplace lists the plugin by its manifest\'s name, at its folder', () => {
  const marketplace = json('.claude-plugin/marketplace.json');
  const manifest = json('plugin/.claude-plugin/plugin.json');
  const plugins = marketplace.plugins as Array<{ name: string; source: string }>;
  assert.equal(plugins.length, 1);
  assert.equal(plugins[0]?.name, manifest.name);
  assert.equal(plugins[0]?.source, './plugin');
});

// Since review run #49: `claude plugin update` compares the manifest's version, so it is derived from the plugin's
// contents (scripts/plugin-version.mjs) and written by `build:plugin`.
type PluginVersion = { pluginVersion(plugin?: string, packageVersion?: string): string };
const loadVersion = async (): Promise<PluginVersion> => (await import(new URL('scripts/plugin-version.mjs', root).href)) as PluginVersion;

test('the plugin\'s version is the package\'s, suffixed with its contents\' hash: run `npm run build:plugin` when this fails', async (t) => {
  if (!existsSync(new URL('plugin/hooks/core', root))) {
    t.skip('no plugin/hooks/core: the hash covers it (the mutant runner\'s tree)');
    return;
  }
  const { pluginVersion } = await loadVersion();
  const version = json('plugin/.claude-plugin/plugin.json').version as string;
  assert.ok(version.startsWith(`${json('package.json').version as string}-`), version);
  assert.equal(version, pluginVersion());
});

test('the derived version moves when a shipped file changes, and not when a test or the manifest does (control)', async () => {
  const { pluginVersion } = await loadVersion();
  const dir = tempDir('ap-version-');
  cpSync(new URL('plugin', root).pathname, dir, { recursive: true });
  const before = pluginVersion(dir, '0.0.0');
  assert.match(before, /^0\.0\.0-[0-9a-f]{8}$/);
  writeFileSync(join(dir, 'tests', 'extra.test.tsx'), '// not shipped to the runtime\n');
  writeFileSync(join(dir, '.claude-plugin', 'plugin.json'), '{}\n');
  assert.equal(pluginVersion(dir, '0.0.0'), before);
  appendFileSync(join(dir, 'hooks', 'register.tsx'), '// changed\n');
  assert.notEqual(pluginVersion(dir, '0.0.0'), before);
});
