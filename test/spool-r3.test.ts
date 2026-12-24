// Review run #48 on R3-5, the R1 side of the in-session pane's spool (main spec §11.1; D317). F2: the pane makes no
// folder, so its file sits in a data root `ensureDataRoot` made at 0700 whatever the umask, and the settings hooks'
// appends go on. F3: retention and uninstall clear the pane's file, in the data root and where 7397c83 put it.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readdirSync, realpathSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { appendSpool, dataRoot, ensureDataRoot, retainSpools, RETENTION_MS, SPOOL_R3_FILE, spoolR3Path, spoolRecord, sweepSpools } from '../src/spool.js';

const SID = 'bbbbbbbb-0000-4000-8000-0000000000aa';
const OLD = 'bbbbbbbb-0000-4000-8000-0000000000bb';
const NOW = Date.now();

function panes(): string {
  return join(realpathSync(tempDir('agent-pane-r3spool-')), 'panes');
}
const age = (path: string, ms: number) => utimesSync(path, (NOW - ms) / 1000, (NOW - ms) / 1000);
const line = (sid: string) => spoolRecord({ hook_event_name: 'PermissionRequest', session_id: sid, tool_name: 'Bash' }, NOW) as string;

test('F2: ensureDataRoot makes the data root 0700 under umask 002, and the settings hooks still append', () => {
  const p = panes();
  const before = process.umask(0o002);
  try {
    assert.ok(ensureDataRoot(p));
    assert.equal(statSync(dataRoot(p)).mode & 0o777, 0o700);
    // The pane's file goes into it as a file, and no folder is made for it.
    writeFileSync(spoolR3Path(p, SID) as string, line(SID));
    assert.ok(appendSpool(p, SID, line(SID)));
  } finally {
    process.umask(before);
  }
  // Control: a data root another writer left group-writable is refused, by `ensureDataRoot` as by the hooks.
  const q = panes();
  mkdirSync(dataRoot(q), { recursive: true });
  chmodSync(dataRoot(q), 0o775);
  assert.equal(ensureDataRoot(q), false);
  assert.equal(appendSpool(q, SID, line(SID)), false);
});

test('F3: uninstall removes the pane\'s file in the data root, and in a session folder as 7397c83 wrote it', () => {
  const p = panes();
  assert.ok(ensureDataRoot(p));
  writeFileSync(spoolR3Path(p, SID) as string, line(SID));
  mkdirSync(join(dataRoot(p), OLD));
  writeFileSync(join(dataRoot(p), OLD, SPOOL_R3_FILE), line(OLD));
  const removed = sweepSpools(p, NOW, 'all');
  assert.deepEqual(readdirSync(dataRoot(p)), []);
  assert.equal(removed, 2);
});

test('F3: retention ages the pane\'s file with its session: old goes, fresh stays, a kept session stays', () => {
  const p = panes();
  assert.ok(ensureDataRoot(p));
  const fresh = spoolR3Path(p, SID) as string;
  const old = spoolR3Path(p, OLD) as string;
  writeFileSync(fresh, line(SID));
  writeFileSync(old, line(OLD));
  age(old, RETENTION_MS + 60_000);
  sweepSpools(p, NOW);
  assert.deepEqual(readdirSync(dataRoot(p)), [`${SID}.${SPOOL_R3_FILE}`]);
  // A session being read stays, however old.
  age(fresh, RETENTION_MS + 60_000);
  sweepSpools(p, NOW, RETENTION_MS, new Set([SID]));
  assert.deepEqual(readdirSync(dataRoot(p)), [`${SID}.${SPOOL_R3_FILE}`]);
  // A session's folder that is fresh keeps its old file: the session's spools go together.
  mkdirSync(join(dataRoot(p), SID));
  sweepSpools(p, NOW);
  assert.deepEqual(readdirSync(dataRoot(p)).sort(), [SID, `${SID}.${SPOOL_R3_FILE}`]);
});

test('a name the pattern refuses is never touched by the sweep', () => {
  const p = panes();
  assert.ok(ensureDataRoot(p));
  writeFileSync(join(dataRoot(p), `../x.${SPOOL_R3_FILE}`.replace('../', 'bad..')), 'x');
  writeFileSync(join(dataRoot(p), `short.${SPOOL_R3_FILE}`), 'x');
  sweepSpools(p, NOW, 'all');
  assert.equal(readdirSync(dataRoot(p)).length, 2);
});

test('F2: a reader\'s start (retainSpools: follow, the dashboard) makes the data root the pane needs, 0700', () => {
  const p = panes();
  const before = process.umask(0o002);
  try {
    retainSpools(p, NOW, new Set());
  } finally {
    process.umask(before);
  }
  assert.equal(statSync(dataRoot(p)).mode & 0o777, 0o700);
});

test('run #55: a reader keeps a session whose only record is the pane\'s file from every other reader\'s sweep', () => {
  const p = panes();
  assert.ok(ensureDataRoot(p));
  const file = spoolR3Path(p, SID) as string;
  writeFileSync(file, line(SID));
  age(file, RETENTION_MS + 60_000);
  const written = statSync(file).mtimeMs;
  retainSpools(p, NOW, new Set([SID])); // The view that has it open.
  sweepSpools(p, NOW + 60_000); // Another reader, which does not list it.
  assert.ok(readdirSync(dataRoot(p)).includes(`${SID}.${SPOOL_R3_FILE}`), 'kept');
  assert.equal(statSync(file).mtimeMs, written, 'the file is not touched: discovery dates the session by it');
  assert.equal(statSync(join(dataRoot(p), SID)).mode & 0o777, 0o700);
  assert.ok(appendSpool(p, SID, line(SID)), 'and the settings hooks can still write there');
  // Control: a session with no record gets no folder, and one nobody reads any more goes.
  const q = panes();
  retainSpools(q, NOW, new Set([OLD]));
  assert.deepEqual(readdirSync(dataRoot(q)), []);
  writeFileSync(spoolR3Path(q, SID) as string, line(SID));
  age(spoolR3Path(q, SID) as string, RETENTION_MS + 60_000);
  retainSpools(q, NOW, new Set([SID]));
  sweepSpools(q, NOW + RETENTION_MS + 60_000);
  assert.deepEqual(readdirSync(dataRoot(q)), []);
});
