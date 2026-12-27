#!/usr/bin/env node
// Writes `dist/build-stamp.js`: the build's id, which `hooks install` pins beside `package.json`'s version
// (main spec D219, Alex 2026-12-06, option A). Every pre-release build is `0.0.0`, so the version alone
// could not tell a new build from code changed in place, and re-pinning a new build meant `hooks uninstall`,
// which deletes every spool. With the stamp, a new build is a new version to D150: `hooks install` re-pins
// it and keeps the spools. Code changed in place keeps the old stamp, so install still refuses it.
//
// The id is the digest of what was built (every other `.js` under `dist`, then the theme package's
// `package.json` and `dist/*.js` (D338), framed as `pinOf` frames them),
// so two builds differ exactly when their code does, git or no git (the mutant runner builds in a temp copy
// with none). The commit, `.dirty` when the tree has changes, goes in front only for a person reading
// `ver=` in settings.json: it decides nothing. Runs after `tsc` in `npm run build`; `dist` is cleaned first.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const STAMP = 'build-stamp.js';
// D338: the theme package the hook also runs, at the one path the pin reads, so a new theme build is a new stamp.
const THEME = join('node_modules', '@uluops', 'agent-pane-theme');

const hash = createHash('sha256');
const add = (name, path) => {
  const bytes = readFileSync(path);
  hash.update(`${name}\0${bytes.length}\0`);
  hash.update(bytes);
};
for (const name of readdirSync(DIST).sort()) {
  if (!name.endsWith('.js') || name === STAMP) continue;
  add(`dist/${name}`, join(DIST, name));
}
add(`${THEME}/package.json`, join(THEME, 'package.json'));
for (const name of readdirSync(join(THEME, 'dist')).sort()) if (name.endsWith('.js')) add(`${THEME}/dist/${name}`, join(THEME, 'dist', name));
const digest = hash.digest('hex').slice(0, 12);

let commit = '';
try {
  const git = (...args) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  const sha = git('rev-parse', '--short=7', 'HEAD');
  if (/^[0-9a-f]{7,40}$/.test(sha)) commit = `${sha}${git('status', '--porcelain') === '' ? '' : '.dirty'}.`;
  // AUDIT-OK(no_empty_catch): Not a git checkout: the digest alone.
} catch {}

writeFileSync(
  join(DIST, STAMP),
  `// Written by scripts/stamp.mjs at build (D219): what \`hooks install\` pins beside the version. Not imported.\nexport const BUILD = '${commit}${digest}';\n`,
);
console.log(`build stamp: ${commit}${digest}`);
