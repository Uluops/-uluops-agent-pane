// DA-6 (dashboard spec §5.5): the dashboard's spool retention. It sweeps once its first discovery has listed sessions,
// then hourly, keeping every listed session, so a `--since` past `RETENTION_MS` never takes a listed session's spool.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, lstatSync, mkdirSync, renameSync, readdirSync, rmSync, realpathSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { Dashboard, errorCode, SWEEP_MS } from '../src/dashboard.js';
import { DEEP_MS, Discovery, type Found } from '../src/dashboard_rows.js';
import { Pipeline } from '../src/pipeline.js';
import { parseSince } from '../src/sessions.js';
import { keepFresh, RETENTION_MS, retainSpools, sweepSpools } from '../src/spool.js';
import { found, HEALTHY, MIN, NOW, world } from './rows-fixture.js';

const DAY = 24 * 60 * MIN;

/** A dashboard over the fake store whose sweeps are recorded, its clock in the test's hands. */
function swept(w: ReturnType<typeof world>, sweep?: (now: number, keep: ReadonlySet<string>) => void) {
  let t = NOW;
  const sweeps: { at: number; keep: string[] }[] = [];
  const d = new Dashboard({
    clock: () => t,
    since: '1h',
    rows: w.options,
    health: () => HEALTHY,
    // A view that reads nothing: these tests enter a row only to hold it.
    enter: () => ({ replaying: false, closable: false, selection: {}, said: [], step: () => ({ more: false, changed: false }), draw: () => ['inside'], press: () => {} }),
    sweep:
      sweep ??
      ((now, keep) => {
        sweeps.push({ at: now, keep: [...keep].sort() });
      }),
  });
  return {
    d,
    sweeps,
    at(ms: number) {
      t = ms;
    },
    step() {
      d.step();
    },
  };
}

test('DA-6: the first sweep runs in the first tick, after discovery, keeping every listed session', () => {
  // Control (mutant "the dashboard sweeps before discovery"): the first sweep would keep nothing.
  const w = world();
  for (const n of ['a', 'b', 'c']) w.add(found(n, NOW - 2 * MIN));
  const s = swept(w);
  s.step();
  assert.deepEqual(s.sweeps, [{ at: NOW, keep: ['a', 'b', 'c'] }]);
});

test('DA-6: then hourly, by the dashboard’s clock, and at once after the clock steps back', () => {
  // Control (mutant "the dashboard sweeps every tick"): a sweep every DEEP_MS would walk the data root 1,800 times an hour.
  const w = world();
  w.add(found('a', NOW - 2 * MIN));
  const s = swept(w);
  s.step();
  s.at(NOW + DEEP_MS);
  s.step();
  s.at(NOW + SWEEP_MS - 1);
  s.step();
  assert.equal(s.sweeps.length, 1, 'not before the hour');
  s.at(NOW + SWEEP_MS);
  s.step();
  assert.equal(s.sweeps.length, 2, 'on the hour');
  s.at(NOW);
  s.step();
  assert.equal(s.sweeps.length, 3, 'a clock stepped back makes it due');
  assert.equal(SWEEP_MS, 60 * MIN, 'hourly (§5.5)');
});

test('DA-6: the entered session is kept though it has left the list', () => {
  // Control (mutant "retention keeps only the listed rows"): the session you are in loses its spool.
  const w = world();
  w.add(found('a', NOW - 2 * MIN));
  const s = swept(w);
  s.step();
  s.d.draw({ cols: 120, rows: 30 }, NOW);
  s.d.press('open');
  assert.equal(s.d.inside, 'a');
  w.list.delete('a');
  s.at(NOW + SWEEP_MS);
  s.step();
  assert.equal(s.d.rows.row('a'), undefined, 'off the list');
  assert.deepEqual(s.sweeps.at(-1)?.keep, ['a']);
});

test('DA-6: no sweep while discovery could not list a folder: the listed set is not known', () => {
  // Control (mutant "retention sweeps while a folder is unread"): the sessions in that folder lose their spools.
  const w = world();
  w.add(found('a', NOW - 2 * MIN));
  w.options.discovery.failed.add('-w');
  const s = swept(w);
  s.step();
  assert.deepEqual(s.sweeps, []);
  w.options.discovery.failed.clear();
  s.at(NOW + DEEP_MS);
  s.step();
  assert.equal(s.sweeps.length, 1, 'the next pass that lists everything sweeps');
});

test('DA-6: a sweep that throws leaves the dashboard running, and is tried again in an hour', () => {
  // Control (mutant "a failed sweep stops the dashboard"): the throw reaches `run`'s stop(1).
  const w = world();
  w.add(found('a', NOW - 2 * MIN));
  let calls = 0;
  const s = swept(w, () => {
    calls += 1;
    throw new Error('EACCES');
  });
  assert.doesNotThrow(() => s.step());
  s.at(NOW + DEEP_MS);
  s.step();
  assert.equal(calls, 1);
  s.at(NOW + SWEEP_MS);
  s.step();
  assert.equal(calls, 2);
});

test('DA-6, review run #76: a failed sweep is kept as its code for the line on quit, and a later good sweep clears it', () => {
  // Controls: mutants "a failed sweep is not recorded" and "a good sweep keeps the failure".
  const w = world();
  w.add(found('a', NOW - 2 * MIN));
  let fail: Error | undefined = Object.assign(new Error('EACCES: permission denied, rmdir \'/Users/someone/.uluops/panes/data/x\''), { code: 'EACCES' });
  const s = swept(w, () => {
    if (fail !== undefined) throw fail;
  });
  assert.equal(s.d.sweepFailed, null, 'none before the first sweep');
  s.step();
  assert.equal(s.d.sweepFailed, 'EACCES', 'the code, never the message with its path');
  fail = undefined;
  s.at(NOW + SWEEP_MS);
  s.step();
  assert.equal(s.d.sweepFailed, null, 'cleared: the records did get cleared');
  fail = new Error('no code');
  s.at(NOW + 2 * SWEEP_MS);
  s.step();
  assert.equal(s.d.sweepFailed, 'error');
});

test('DA-6, review run #76: errorCode gives a system error code or `error`, never text a path could hide in', () => {
  assert.equal(errorCode(Object.assign(new Error('x'), { code: 'ENOTEMPTY' })), 'ENOTEMPTY');
  assert.equal(errorCode(Object.assign(new Error('x'), { code: '/etc/passwd' })), 'error');
  assert.equal(errorCode(Object.assign(new Error('x'), { code: 13 })), 'error');
  assert.equal(errorCode('EACCES'), 'error');
  assert.equal(errorCode(null), 'error');
});

test('DA-6: sweepSpools keeps every session in the set it is given', () => {
  const panes = realpathSync(tempDir('agent-pane-retention-'));
  const ids = ['cccccccc-0000-4000-8000-00000000000a', 'cccccccc-0000-4000-8000-00000000000b', 'cccccccc-0000-4000-8000-00000000000c'];
  const old = (Date.now() - 2 * RETENTION_MS) / 1000;
  for (const sid of ids) {
    const dir = join(panes, 'data', sid);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'spool.jsonl'), '');
    utimesSync(join(dir, 'spool.jsonl'), old, old);
    utimesSync(dir, old, old);
  }
  assert.equal(sweepSpools(panes, Date.now(), undefined, new Set(ids.slice(0, 2))), 1);
  assert.deepEqual(ids.map((sid) => existsSync(join(panes, 'data', sid))), [true, true, false]);
});

test('run #77: retainSpools reports what it could not clear, after sweeping the rest; gone and foreign contents are not failures (control: every error swallowed, as before, never throws)', () => {
  const panes = realpathSync(tempDir('agent-pane-retention-'));
  const old = (Date.now() - 2 * RETENTION_MS) / 1000;
  const make = (sid: string, extra?: string) => {
    const dir = join(panes, 'data', sid);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'spool.jsonl'), '');
    if (extra !== undefined) writeFileSync(join(dir, extra), '');
    for (const name of ['spool.jsonl', ...(extra === undefined ? [] : [extra])]) utimesSync(join(dir, name), old, old);
    utimesSync(dir, old, old);
    return dir;
  };
  const locked = make('dddddddd-0000-4000-8000-00000000000a');
  const foreign = make('dddddddd-0000-4000-8000-00000000000b', 'notes.txt');
  const plain = make('dddddddd-0000-4000-8000-00000000000c');
  chmodSync(locked, 0o500); // its spool cannot be unlinked: EACCES
  utimesSync(locked, old, old);
  try {
    assert.throws(
      () => retainSpools(panes, Date.now(), new Set()),
      (error: unknown) => errorCode(error) === 'EACCES' && errorCode((error as Error).cause) === 'EACCES',
    );
    assert.equal(existsSync(plain), false, 'the rest was swept before it threw');
    assert.equal(existsSync(join(foreign, 'notes.txt')), true, 'what is not ours is left');
  } finally {
    chmodSync(locked, 0o700);
  }
  // Nothing left that is due and ours: the foreign folder (ENOTEMPTY) is no failure, and neither is a clean pass.
  rmSync(locked, { recursive: true });
  // The first sweep removed the foreign folder's spool, which made the folder new: age it again, so this sweep tries it.
  utimesSync(join(foreign, 'notes.txt'), old, old);
  utimesSync(foreign, old, old);
  assert.doesNotThrow(() => retainSpools(panes, Date.now(), new Set()));
  assert.equal(existsSync(join(foreign, 'notes.txt')), true);
  // Uninstall's sweep counts and never throws.
  assert.equal(typeof sweepSpools(panes, Date.now(), 'all'), 'number');
});

// --- against a real store: Discovery, Pipeline and sweepSpools together ------------------------------------------

const LISTED = 'cccccccc-0000-4000-8000-000000000101';
const UNLISTED = 'cccccccc-0000-4000-8000-000000000102';

/** Two sessions eight and twenty days old, each with a spool as old as it is, under a temp home. */
function oldStore() {
  const root = realpathSync(tempDir('agent-pane-retention-store-'));
  const projects = join(root, 'projects');
  const panes = join(root, 'panes');
  const now = Math.floor(Date.now() / 1000) * 1000;
  const spools = new Map<string, string>();
  for (const [sid, age] of [
    [LISTED, 8 * DAY],
    [UNLISTED, 20 * DAY],
  ] as const) {
    const at = now - age;
    const stamp = new Date(at).toISOString();
    mkdirSync(join(projects, '-w'), { recursive: true });
    const main = join(projects, '-w', `${sid}.jsonl`);
    writeFileSync(main, `${JSON.stringify({ type: 'user', uuid: 'u1', timestamp: stamp, entrypoint: 'cli', message: { content: 'go' } })}\n`);
    utimesSync(main, at / 1000, at / 1000);
    const dir = join(panes, 'data', sid);
    mkdirSync(dir, { recursive: true });
    const spool = join(dir, 'spool.jsonl');
    writeFileSync(spool, '');
    utimesSync(spool, at / 1000, at / 1000);
    utimesSync(dir, at / 1000, at / 1000);
    spools.set(sid, spool);
  }
  return { projects, panes, now, spools };
}

test('DA-6: with --since past RETENTION_MS, a listed session older than it keeps its spool; an unlisted one loses it', () => {
  // Control (mutant "the dashboard sweeps before discovery"): the first sweep keeps nothing, and the listed spool goes.
  const s = oldStore();
  const windowMs = parseSince('10d') as number;
  assert.ok(8 * DAY > RETENTION_MS && 8 * DAY < windowMs, 'the listed session is older than retention, inside the window');
  const d = new Dashboard({
    clock: () => s.now,
    since: '10d',
    rows: {
      discovery: new Discovery(s.projects, s.panes),
      open: (f: Found) => new Pipeline({ source: 'flag', sessionId: f.id, label: f.slug, transcript: f.transcript, present: true }, f.spool),
      windowMs,
    },
    health: () => HEALTHY,
    sweep: (now, keep) => retainSpools(s.panes, now, keep),
  });
  d.step();
  assert.deepEqual(d.rows.rows(s.now).map((r) => r.found.id), [LISTED]);
  assert.equal(existsSync(s.spools.get(LISTED) as string), true, 'kept: listed');
  assert.equal(existsSync(s.spools.get(UNLISTED) as string), false, 'swept: the sweep ran');
  // Kept fresh for every other process (review run #76): a follow starting elsewhere, keeping only its own session.
  assert.equal(sweepSpools(s.panes, s.now, undefined, new Set()), 0);
  assert.equal(existsSync(s.spools.get(LISTED) as string), true, 'another process’s sweep keeps it');
  // Only the folder was set: discovery still dates the session by its files, eight days back.
  d.step();
  assert.equal(d.rows.row(LISTED)?.found.recency, s.now - 8 * DAY, 'recency unmoved');
  assert.equal(statSync(s.spools.get(LISTED) as string).mtimeMs, s.now - 8 * DAY, 'the spool file untouched');
});

test('DA-6, review run #76: a reader’s retention keeps an old session’s spool from another process’s sweep', () => {
  // Control: the sweep alone (before the ruling) keeps the folder from its own process's sweep only.
  for (const fresh of [true, false]) {
    const s = oldStore();
    const keep = new Set([LISTED]);
    if (fresh) retainSpools(s.panes, s.now, keep);
    else sweepSpools(s.panes, s.now, undefined, keep);
    assert.equal(existsSync(s.spools.get(LISTED) as string), true, 'its own sweep keeps it either way');
    sweepSpools(s.panes, s.now + DAY, undefined, new Set());
    assert.equal(existsSync(s.spools.get(LISTED) as string), fresh, fresh ? 'kept fresh' : 'the other process takes it');
  }
});

test('DA-6, review run #76: keepFresh sets real session folders only, creates nothing and follows no link', () => {
  const s = oldStore();
  const folder = join(s.panes, 'data', LISTED);
  const linked = 'cccccccc-0000-4000-8000-000000000103';
  const target = join(s.panes, 'elsewhere');
  mkdirSync(target);
  const old = (s.now - 30 * DAY) / 1000;
  utimesSync(target, old, old);
  symlinkSync(target, join(s.panes, 'data', linked));
  const missing = 'cccccccc-0000-4000-8000-000000000104';
  keepFresh(s.panes, new Set([LISTED, linked, missing, '../x']), s.now);
  assert.equal(lstatSync(folder).mtimeMs, s.now, 'the folder is now');
  assert.equal(statSync(s.spools.get(LISTED) as string).mtimeMs, s.now - 8 * DAY, 'its spool file is not');
  assert.equal(statSync(target).mtimeMs, s.now - 30 * DAY, 'a linked folder is not followed');
  assert.equal(existsSync(join(s.panes, 'data', missing)), false, 'nothing is created');
  // An id that is no session's names a folder outside the root: it is never touched (ship run #70: `../x` named nothing,
  // so the guard could go and this still passed).
  const outside = join(s.panes, 'x');
  mkdirSync(outside);
  utimesSync(outside, old, old);
  keepFresh(s.panes, new Set(['../x']), s.now);
  assert.equal(statSync(outside).mtimeMs, s.now - 30 * DAY, 'the id guard');
});

test('ship run #70: keepFresh does nothing when the data root itself is a link', () => {
  const s = oldStore();
  const real = join(s.panes, 'moved');
  renameSync(join(s.panes, 'data'), real);
  symlinkSync(real, join(s.panes, 'data'));
  const before = statSync(join(real, LISTED)).mtimeMs;
  keepFresh(s.panes, new Set([LISTED]), s.now);
  assert.notEqual(before, s.now, 'control');
  assert.equal(statSync(join(real, LISTED)).mtimeMs, before);
});

test('DA-6: the same store swept before any discovery loses the listed session’s spool', () => {
  // The control the spec names, run here as the failing order: nothing is listed yet, so nothing is kept.
  const s = oldStore();
  sweepSpools(s.panes, s.now, undefined, new Set());
  assert.equal(existsSync(s.spools.get(LISTED) as string), false);
});

test('ship run #58: a session that could not be kept fresh is reported, since another reader can then sweep it (control: swallowed, as before)', () => {
  const panes = realpathSync(tempDir('agent-pane-retention-'));
  const sid = 'dddddddd-0000-4000-8000-00000000000d';
  const dir = join(panes, 'data', sid);
  mkdirSync(dir, { recursive: true });
  const root = join(panes, 'data');
  chmodSync(root, 0o600); // the folder can be seen, not reached, so it can't be marked: EACCES
  try {
    assert.throws(() => retainSpools(panes, Date.now(), new Set([sid])), (error: unknown) => errorCode(error) === 'EACCES');
  } finally {
    chmodSync(root, 0o700);
  }
  assert.doesNotThrow(() => retainSpools(panes, Date.now(), new Set([sid])));
  // A session with no record gets no folder.
  retainSpools(panes, Date.now(), new Set(['eeeeeeee-0000-4000-8000-00000000000e']));
  assert.deepEqual(readdirSync(root), [sid]);
});
