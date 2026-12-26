// The follower's two readers: `Tail` for a file that grows, `Whole` for one replaced whole (run #67).
// Neither `read` throws (ship run #58): a read that fails, on a failing disk or a network home, is a refusal, and
// what was read before it still comes back. `node:fs` is swapped for one call at a time, as the disk would fail.
import assert from 'node:assert/strict';
import fs, { appendFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { SPOOL_R3_CAP } from '../src/asks.js';
import { Tail } from '../src/tail.js';
import { Whole } from '../src/whole.js';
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

const spool = () => join(realpathSync(tempDir('agent-pane-tail-')), 'spool-r3.jsonl');

test('a Tail whose read fails partway gives back the lines it had, and goes on', () => {
  const path = join(realpathSync(tempDir('agent-pane-tail-')), 'spool.jsonl');
  writeFileSync(path, `one\n${'x'.repeat(1024 * 1024)}\n`);
  const tail = new Tail(path);
  const first = failing(2, () => tail.read());
  assert.deepEqual([first.got.lines, first.got.refusal, first.got.more], [['one'], 'unreadable', true]);
  assert.deepEqual([tail.read().lines.length, tail.read().lines.length], [1, 0]);
});

test('Whole: lines added come alone; a rewrite, at any length, comes whole with `restarted`', () => {
  const path = spool();
  const whole = new Whole(path);
  const look = (text?: string) => {
    if (text !== undefined) writeFileSync(path, text);
    const { lines, restarted, refusal } = whole.read();
    return [lines, restarted, refusal];
  };
  assert.deepEqual(look(), [[], false, 'missing']);
  assert.deepEqual(look('one\n'), [['one'], false, undefined]);
  assert.deepEqual(look(), [[], false, undefined], 'nothing new');
  assert.deepEqual(look('one\ntwo\nthr'), [['two'], false, undefined], 'half a line waits');
  assert.deepEqual(look('one\ntwo\nthree\n'), [['three'], false, undefined]);
  // Equal length, differing at the start only (run #65).
  assert.deepEqual(look('ONE\ntwo\nthree\n'), [['ONE', 'two', 'three'], true, undefined]);
  assert.deepEqual(look('two\n'), [['two'], true, undefined], 'shorter');
  assert.deepEqual(look(''), [[], true, undefined], 'the last ask answered');
  assert.deepEqual(look('two\n'), [['two'], false, undefined]);
});

test('Whole, run #67: a rewrite landing during a look is seen by the next (control: Tail kept the new bytes as read)', () => {
  const path = spool();
  writeFileSync(path, 'ask 1\n');
  const whole = new Whole(path);
  const real = fs.readSync;
  let reads = 0;
  // The writer lands after each read the look makes, whichever it is.
  fs.readSync = ((...args: Parameters<typeof real>) => {
    const count = real(...args);
    reads += 1;
    if (reads === 1) writeFileSync(path, 'ask 2\n');
    return count;
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    assert.deepEqual(whole.read().lines, ['ask 1']);
  } finally {
    fs.readSync = real;
    syncBuiltinESMExports();
  }
  const next = whole.read();
  assert.deepEqual([next.restarted, next.lines], [true, ['ask 2']]);
});

test('Whole: a look that fails, or a file past the cap, is refused and changes nothing; a link is refused', () => {
  const path = spool();
  writeFileSync(path, 'one\n');
  const whole = new Whole(path);
  assert.deepEqual(whole.read().lines, ['one']);
  appendFileSync(path, 'two\n');
  const failed = failing(1, () => whole.read()).got;
  assert.deepEqual([failed.lines, failed.refusal, failed.restarted], [[], 'unreadable', false]);
  assert.deepEqual(whole.read().lines, ['two']);
  const line = (length: number) => `${'x'.repeat(length - 1)}\n`;
  writeFileSync(path, line(SPOOL_R3_CAP + 1));
  assert.deepEqual([whole.read().refusal, whole.read().lines], ['unreadable', []]);
  writeFileSync(path, line(SPOOL_R3_CAP));
  const full = whole.read();
  assert.deepEqual([full.refusal, full.lines.length, full.restarted], [undefined, 1, true]);
  const link = spool();
  symlinkSync(path, link);
  assert.equal(new Whole(link).read().refusal, 'symlink');
});
