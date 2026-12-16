#!/usr/bin/env node
// Takes a sprite studio hand-off into the package (main spec D326, U20a-1).
//
// The hand-off is the studio's P1e output (`sprite-studio-0.1/handoff/` on uluops-specifications'
// `draft/sprite-studio`): `bodies/*.body.json`, `themes/*.theme.json` and `manifest.json`, which records a
// sha256 for every file. This copies it in verbatim: bodies to `archetypes/`, themes to `themes/`, the
// manifest to `handoff-manifest.json`. Nothing here is edited by hand: a change is made in the studio and
// taken again, so the studio, `@uluops/sprites` and this package compare the same bytes by the same hashes.
//
// Refused, with nothing written: a file the manifest lists that is missing or does not match its hash, a
// file in the hand-off the manifest does not list, a listed path outside `bodies/` or `themes/`. A take
// replaces `archetypes/` and `themes/` whole, so a body or theme the studio dropped leaves the package too.
//
// Usage: node scripts/take-handoff.mjs <handoff folder>
// Then: `npm run gen:shipped` (src/shipped.ts) and commit all four.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The studio's folder name and the package's, per kind. The test that holds the files to the manifest uses it. */
export const FOLDERS = { bodies: 'archetypes', themes: 'themes' };
export const MANIFEST = 'handoff-manifest.json';

const sha = (path) => 'sha256:' + createHash('sha256').update(readFileSync(path)).digest('hex');

/** Every `{kind, name, sha256}` the manifest lists, or throws naming what is wrong with it. */
export function entriesOf(manifest) {
  const out = [];
  for (const kind of Object.keys(FOLDERS)) {
    const listed = manifest?.[kind];
    if (listed === null || typeof listed !== 'object') throw new Error(`manifest has no ${kind}`);
    for (const entry of Object.values(listed)) {
      const file = String(entry?.file ?? '');
      const m = /^([a-z]+)\/([a-z0-9][a-z0-9_-]*\.(?:body|theme)\.json)$/.exec(file);
      if (m === null || m[1] !== kind) throw new Error(`manifest lists '${file}' under ${kind}`);
      if (!/^sha256:[0-9a-f]{64}$/.test(String(entry.sha256))) throw new Error(`manifest gives ${file} no sha256`);
      out.push({ kind, name: m[2], sha256: entry.sha256 });
    }
  }
  return out;
}

function take(from) {
  const manifestPath = join(from, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const entries = entriesOf(manifest);
  const problems = [];
  for (const { kind, name, sha256 } of entries) {
    const path = join(from, kind, name);
    if (!existsSync(path)) problems.push(`${kind}/${name}: missing`);
    else if (sha(path) !== sha256) problems.push(`${kind}/${name}: does not match the manifest`);
  }
  for (const kind of Object.keys(FOLDERS)) {
    const listed = new Set(entries.filter((e) => e.kind === kind).map((e) => e.name));
    for (const name of readdirSync(join(from, kind))) if (!listed.has(name)) problems.push(`${kind}/${name}: not in the manifest`);
  }
  if (problems.length > 0) {
    console.error(`take-handoff: refused, nothing written\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  for (const [kind, folder] of Object.entries(FOLDERS)) {
    const to = join(ROOT, folder);
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to);
    for (const { name } of entries.filter((e) => e.kind === kind)) copyFileSync(join(from, kind, name), join(to, name));
  }
  copyFileSync(manifestPath, join(ROOT, MANIFEST));
  const counts = Object.keys(FOLDERS).map((k) => `${entries.filter((e) => e.kind === k).length} ${k}`).join(', ');
  console.log(`take-handoff: ${counts}, manifest ${sha(manifestPath)}; now npm run gen:shipped`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = process.argv[2];
  if (from === undefined) {
    console.error('usage: node scripts/take-handoff.mjs <handoff folder>');
    process.exit(2);
  }
  take(resolve(from));
}
