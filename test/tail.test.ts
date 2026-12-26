// `Tail.read` never throws (ship run #58): a read that fails, on a failing disk or a network home, is a refusal, and
// what was read before it still comes back. `node:fs` is swapped for one call at a time, as the disk would fail.
import assert from 'node:assert/strict';
import fs, { appendFileSync, realpathSync, writeFileSync } from 'node:fs';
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

test('a rewrites Tail whose witness cannot be read refuses, loses nothing and goes on (control: it threw, which ended follow)', () => {
  const path = join(realpathSync(tempDir('agent-pane-tail-')), 'spool.jsonl');
  writeFileSync(path, 'one\n');
  const after = new Tail(path, { rewrites: true });
  // The first read: one chunk, then the witness, which fails.
  const first = failing(2, () => after.read());
  assert.equal(first.reads, 2);
  assert.deepEqual([first.got.lines, first.got.refusal], [['one'], 'unreadable']);

  const tail = new Tail(path, { rewrites: true });
  assert.deepEqual(tail.read().lines, ['one']);
  appendFileSync(path, 'two\n');
  // The next read checks the witness before anything else.
  const next = failing(1, () => tail.read());
  assert.deepEqual([next.got.lines, next.got.refusal, next.got.restarted], [[], 'unreadable', false]);
  const again = tail.read();
  assert.deepEqual([again.lines, again.refusal, again.restarted], [['two'], undefined, false]);
});

test('run #65: a rewrite of equal length is seen wherever it differs (control: only the last 64 bytes were kept)', () => {
  const path = join(realpathSync(tempDir('agent-pane-tail-')), 'spool.jsonl');
  const line = (t: number) => `{"t":${t},"rest":"${'x'.repeat(200)}"}\n`;
  writeFileSync(path, line(1));
  const tail = new Tail(path, { rewrites: true });
  assert.equal(tail.read().lines.length, 1);
  writeFileSync(path, ''); // Never read empty: the next line is there by the next read.
  writeFileSync(path, line(2));
  const again = tail.read();
  assert.deepEqual([again.restarted, again.lines], [true, [line(2).trim()]]);
  const still = tail.read();
  assert.deepEqual([still.restarted, still.lines], [false, []]);
});
