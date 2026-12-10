// DA-6 (dashboard spec §5.5): the dashboard's spool retention. It sweeps once its first discovery has listed sessions,
// then hourly, keeping every listed session, so a `--since` past `RETENTION_MS` never takes a listed session's spool.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { Dashboard, SWEEP_MS } from '../src/dashboard.js';
import { DEEP_MS, Discovery, type Found } from '../src/dashboard_rows.js';
import { Pipeline } from '../src/pipeline.js';
import { parseSince } from '../src/sessions.js';
import { RETENTION_MS, sweepSpools } from '../src/spool.js';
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
    enter: () => ({ replaying: false, closable: false, selection: {}, step: () => ({ more: false, changed: false }), draw: () => ['inside'], press: () => {} }),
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
    sweep: (now, keep) => sweepSpools(s.panes, now, undefined, keep),
  });
  d.step();
  assert.deepEqual(d.rows.rows(s.now).map((r) => r.found.id), [LISTED]);
  assert.equal(existsSync(s.spools.get(LISTED) as string), true, 'kept: listed');
  assert.equal(existsSync(s.spools.get(UNLISTED) as string), false, 'swept: the sweep ran');
});

test('DA-6: the same store swept before any discovery loses the listed session’s spool', () => {
  // The control the spec names, run here as the failing order: nothing is listed yet, so nothing is kept.
  const s = oldStore();
  sweepSpools(s.panes, s.now, undefined, new Set());
  assert.equal(existsSync(s.spools.get(LISTED) as string), false);
});
