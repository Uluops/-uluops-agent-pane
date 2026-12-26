// The follower's reader, `Tail`, for a file that grows.
// Its `read` never throws (ship run #58): a read that fails, on a failing disk or a network home, is a refusal, and
// what was read before it still comes back. `node:fs` is swapped for one call at a time, as the disk would fail.
import assert from 'node:assert/strict';
import fs, { appendFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { Tail } from '../src/tail.js';
import { tempDir } from './tmp.js';

/** Runs `act` with the `n`th `readSync` from now failing EIO, and says how many were made. */
function failing<T>(n: number, act: () => T): { readonly got: T; readonly reads: number } {
  const real = fs.readSync;
  let reads = 0;
  fs.readSync = ((...args: Parameters<typeof real>) => {
    reads += 1;
    if (reads === n) throw Object.assign(new Error('EIO: i/o error, read'), { code: 'EIO' });
    return real(...args);
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    return { got: act(), reads };
  } finally {
    fs.readSync = real;
    syncBuiltinESMExports();
  }
}

test('a Tail whose read fails partway gives back the lines it had, and goes on', () => {
  const path = join(realpathSync(tempDir('agent-pane-tail-')), 'spool.jsonl');
  writeFileSync(path, `one\n${'x'.repeat(1024 * 1024)}\n`);
  const tail = new Tail(path);
  const first = failing(2, () => tail.read());
  assert.deepEqual([first.got.lines, first.got.refusal, first.got.more], [['one'], 'unreadable', true]);
  assert.deepEqual([tail.read().lines.length, tail.read().lines.length], [1, 0]);
});
