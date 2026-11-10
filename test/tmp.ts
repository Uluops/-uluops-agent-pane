import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';

/**
 * Every temp directory a test makes comes from here, and is removed when its file finishes.
 *
 * Why one helper: until 2026-11-08 about fifteen test files called `mkdtempSync(tmpdir())` and
 * only five removed anything. One `npm test` left ~170 directories behind, which nobody saw;
 * the mutant runner repeats the suite once per mutant, and the same leak filled the disk
 * (~2.85M directories, ~1.5 TB). `scripts/run-tests.mjs` now fails a run that leaves anything
 * in its private TMPDIR, so a new `mkdtempSync` that bypasses this helper is caught there.
 *
 * `node --test` runs each file in its own process, so this module (and its `after`) is per file.
 * Returns the path as `mkdtempSync` gives it; callers that need the real path still wrap it.
 */
const made: string[] = [];
after(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}
