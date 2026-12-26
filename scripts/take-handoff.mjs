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
// file in the hand-off the manifest does not list, a listed path outside `bodies/` or `themes/`, and an entry
// the studio has not published or whose gates did not pass (review run #51, SG-1): a body needs `published`,
// every gate `pass` and `verdict: pass`; a theme `published`, the validator's `accepts`, `loads`, and a host
// verdict of `pass` or `warn` (D326 ships the low accents, D243 drops them). The hashes prove the bytes are the
// studio's; these fields are the studio's word that it meant to ship them. A take replaces `archetypes/` and
// `themes/` whole, so a body or theme the studio dropped leaves the package too. It copies into staging folders
// first and swaps them in, so a failure part way leaves the old files in place.
//
// Usage: node scripts/take-handoff.mjs <handoff folder>
// Then, in the same change (D326, X-1): `npm run gen:shipped` (src/shipped.ts); the acknowledged manifest hash
// this prints, in `test/shipped.test.ts` and in spec D326; and a bump of `@uluops/sprites` to the release that
// carries the same manifest, whose test is the cross-repo equality this package relies on.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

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

const passed = (gates) => gates !== null && typeof gates === 'object' && Object.values(gates).length > 0 && Object.values(gates).every((v) => v === 'pass');

/** Every listed entry the studio has not published, or whose gates or verdicts did not pass, as `kind/file: why`. */
export function unpassed(manifest) {
  const out = [];
  for (const [name, e] of Object.entries(manifest?.bodies ?? {})) {
    if (e?.published !== true) out.push(`bodies/${name}: not published`);
    else if (!passed(e.gates) || e.verdict !== 'pass') out.push(`bodies/${name}: a gate or the verdict did not pass`);
  }
  for (const [name, e] of Object.entries(manifest?.themes ?? {})) {
    if (e?.published !== true) out.push(`themes/${name}: not published`);
    else if (e.validator?.verdict !== 'accepts' || e.agent_pane_validate !== 'loads' || !['pass', 'warn'].includes(e.host?.verdict)) out.push(`themes/${name}: a gate did not pass`);
  }
  return out;
}

function take(from) {
  const manifestPath = join(from, 'manifest.json');
  const manifest = readJson(manifestPath);
  const entries = entriesOf(manifest);
  const problems = unpassed(manifest);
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
  // Copy, then swap: the old folders are moved aside only once every new file is in place.
  const staged = Object.entries(FOLDERS).map(([kind, folder]) => {
    const stage = join(ROOT, `${folder}.take`);
    rmSync(stage, { recursive: true, force: true });
    mkdirSync(stage);
    for (const { name } of entries.filter((e) => e.kind === kind)) copyFileSync(join(from, kind, name), join(stage, name));
    return { stage, to: join(ROOT, folder), old: join(ROOT, `${folder}.old`) };
  });
  copyFileSync(manifestPath, join(ROOT, `${MANIFEST}.take`));
  for (const { stage, to, old } of staged) {
    rmSync(old, { recursive: true, force: true });
    if (existsSync(to)) renameSync(to, old);
    renameSync(stage, to);
  }
  renameSync(join(ROOT, `${MANIFEST}.take`), join(ROOT, MANIFEST));
  for (const { old } of staged) rmSync(old, { recursive: true, force: true });
  const counts = Object.keys(FOLDERS).map((k) => `${entries.filter((e) => e.kind === k).length} ${k}`).join(', ');
  console.log(`take-handoff: ${counts}, manifest ${sha(manifestPath)}; now npm run gen:shipped, pin this hash (test/shipped.test.ts, D326), bump @uluops/sprites`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = process.argv[2];
  if (from === undefined) {
    console.error('usage: node scripts/take-handoff.mjs <handoff folder>');
    process.exit(2);
  }
  take(resolve(from));
}
