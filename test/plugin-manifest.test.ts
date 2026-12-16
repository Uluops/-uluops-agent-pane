// R3-6 (main spec §11.1): the plugin ships from this repository's marketplace, so three files must agree that
// nothing else checks: the marketplace lists the plugin by the name its manifest gives and at the folder that
// holds it, and the plugin's version is the package's, so the two front ends (npm and the marketplace) built
// from one commit say one version (review run #48, F18: they still update apart; the version says which ran).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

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

test('R3-6: the plugin\'s version is the package\'s', () => {
  assert.equal(json('plugin/.claude-plugin/plugin.json').version, json('package.json').version);
});
