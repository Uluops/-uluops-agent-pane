#!/usr/bin/env node
// The plugin's version, derived from what an installer receives (Alex's ruling 2026-12-15, after review run #49).
//
// Why: `claude plugin update` compares `plugin.json`'s version, not the commit (measured 2026-12-15 on 2.1.316: an
// install from `Uluops/-uluops-agent-pane` at 05c598c stayed there after 20a1476 was pushed, "already at the latest
// version (0.0.0)"). Before the first publish the package version is 0.0.0 for every build, so a plugin pinned to it
// never reached anyone who had installed it, and its version could not say which build ran (run #49, CGC-1).
//
// The version is `<package version>-<first 8 hex of a sha256 over the plugin's files>`: every file under `plugin/`
// in sorted path order, each as its path and its bytes, leaving out `.claude-plugin/plugin.json` (it holds the
// result), `.claude-plugin/types/` (the engine writes it on load) and `tests/` (they change nothing an installer
// runs). So any change to what runs moves the version, nobody bumps it by hand, and two installs with one version
// run the same files. `npm run build:plugin` writes it; `test/plugin-manifest.test.ts` fails when it is stale.
//
// Limit: a hash is not ordered. Claude Code 2.1.354 updates to any version that differs, not only a greater one
// (measured on a local marketplace, 2026-12-27, ship run #84).
//
// Usage: node scripts/plugin-version.mjs [--write]   prints the derived version; --write stores it in plugin.json.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LEFT_OUT = [/^\.claude-plugin\/plugin\.json$/, /^\.claude-plugin\/types\//, /^tests\//];

/** The derived version for the plugin folder `plugin` of a package at `packageVersion`. */
export function pluginVersion(plugin = join(ROOT, 'plugin'), packageVersion = readJson(join(ROOT, 'package.json')).version) {
  const files = readdirSync(plugin, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath ?? entry.path, entry.name).slice(plugin.length + 1).split(sep).join('/'))
    .filter((path) => !LEFT_OUT.some((rule) => rule.test(path)))
    .sort();
  const hash = createHash('sha256');
  for (const path of files) {
    hash.update(`${path}\0`);
    hash.update(readFileSync(join(plugin, path)));
    hash.update('\0');
  }
  return `${packageVersion}-${hash.digest('hex').slice(0, 8)}`;
}

/** Writes the derived version into the plugin's manifest, keeping every other field and its order. */
export function writePluginVersion(plugin = join(ROOT, 'plugin')) {
  const path = join(plugin, '.claude-plugin', 'plugin.json');
  const manifest = readJson(path);
  manifest.version = pluginVersion(plugin);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest.version;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(process.argv.includes('--write') ? writePluginVersion() : pluginVersion());
}
