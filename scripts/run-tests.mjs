// Runs the built suite under a private TMPDIR and fails if the suite leaves anything in it.
//
// Why (2026-11-08): the tests made temp directories and mostly never removed them, ~170 per
// run. Invisible at one run; the mutant runner repeats the suite once per mutant, and the
// data volume filled (~2.85M directories, ~1.5 TB in the shared $TMPDIR). Tests now take
// their directories from test/tmp.ts, which removes them. This script is the check that
// can fail: a test that bypasses the helper, or a CLI under test that writes to TMPDIR and
// does not clean up, leaves an entry here and the run exits 1 naming it. The private
// directory is removed either way, so even a failing run does not leak into $TMPDIR.
//
// The prefix is short on purpose: a unix socket path is capped at 104 bytes on macOS, and
// follower-io's socket test nests two temp directories below this one.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tests = readdirSync('dist-test/test')
  .filter((name) => name.endsWith('.test.js'))
  .map((name) => join('dist-test/test', name));
if (tests.length === 0) {
  // `node --test` exits 0 on an empty glob; a build that emitted nothing is not a pass.
  console.error('run-tests: no dist-test/test/*.test.js — did the test build run?');
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), 'agent-pane-t-'));
let status;
let left;
try {
  const run = spawnSync(process.execPath, ['--test', ...tests], {
    stdio: 'inherit',
    env: { ...process.env, TMPDIR: tmp },
  });
  status = run.status ?? 1;
  left = readdirSync(tmp);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (left.length > 0) {
  console.error(`\nrun-tests: the suite left ${left.length} entr${left.length === 1 ? 'y' : 'ies'} in TMPDIR:`);
  for (const name of left.slice(0, 20)) console.error(`  ${name}`);
  if (left.length > 20) console.error(`  … and ${left.length - 20} more`);
  console.error('Take temp directories from test/tmp.ts (tempDir), which removes them.');
  process.exit(status || 1);
}
process.exit(status);
