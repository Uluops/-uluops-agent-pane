// Every hand mutant's anchor occurs exactly once in its file (spec D96; scripts/mutants.mjs refuses any other count
// as ANCHOR). Held here, in `verify`, because the mutant run is too slow for every change: 29 anchors had drifted
// unseen by 2026-12-17 (tracker 30ea4e5b), each a guarantee the suite no longer tested, because the filtered runs
// at review points never chose them. This reads files only and runs no mutant.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MUTANTS } from './mutants.js';

const root = new URL('../../', import.meta.url);

test('every mutant anchor occurs exactly once in its file', () => {
  const sources = new Map<string, string>();
  const bad: string[] = [];
  for (const { file, name, from } of MUTANTS) {
    const source = sources.get(file) ?? readFileSync(new URL(file, root), 'utf8');
    sources.set(file, source);
    const found = source.split(from).length - 1;
    if (found !== 1) bad.push(`${name} (${file}): found ${found} times`);
  }
  assert.ok(MUTANTS.length > 2000, `${MUTANTS.length} mutants read`);
  assert.deepEqual(bad, []);
});

test('every script the mutant copy holds brings the scripts it imports (ship run #73)', () => {
  const root = new URL('../../', import.meta.url);
  const list = /const COPIED = \[([\s\S]*?)\];/.exec(readFileSync(new URL('scripts/mutants.mjs', root), 'utf8'))?.[1] ?? '';
  const copied = new Set([...list.matchAll(/'([^']+)'/g)].map((m) => m[1] as string));
  const scripts = [...copied].filter((name) => name.startsWith('scripts/'));
  assert.ok(scripts.length > 3, 'the list was read');
  const missing = scripts.flatMap((name) => [...readFileSync(new URL(name, root), 'utf8').matchAll(/^import [^\n]*from '\.\/([^']+\.mjs)'/gm)].map((m) => `scripts/${m[1] as string}`).filter((needed) => !copied.has(needed)));
  assert.deepEqual(missing, []);
});
