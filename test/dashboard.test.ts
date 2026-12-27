// DA-5 (dashboard spec §3, §5.1 Entering, §5.3, §5.4, §5.6, §7): the `Dashboard` view: entering and leaving a row's
// own pipeline, the extra pipeline beyond the 50, per-row failure, the list's keys and cursor, and what the entered
// view line says of the rest. Fakes stand for discovery, pipelines and the entered view (`rows-fixture.ts`); each test
// names its control, and those that need a code change are mutants.
import assert from 'node:assert/strict';
import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Dashboard, type EnteredView } from '../src/dashboard.js';
import { DEEP_MS, DEEP_ROWS, MIN_HOLD_MS, RETRY_MS, type Found, type RowPipeline } from '../src/dashboard_rows.js';
import { FOLD_STOP, HEADLESS_STOP } from '../src/dashboard_view.js';
import { frame } from '../src/frame.js';
import { NO_FACTS } from '../src/fold.js';
import type { Action, Ui } from '../src/interact.js';
import { Pipeline } from '../src/pipeline.js';
import { READ_BUDGET } from '../src/tail.js';
import { ARCHETYPES, Follower, type EnteredContext, type FollowerSeed, type HookOffer, type HookWatch } from '../src/tty.js';
import { viewLine } from '../src/view_line.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { crowdOut, found, HEALTHY, held, id, MIN, NOW, world, type FakePipe } from './rows-fixture.js';
import { tempDir } from './tmp.js';

const VIEW = { cols: 120, rows: 40 };

/** The entered view, stood in for: it steps its pipeline as `Follower` does, and records what it is asked. */
class FakeView implements EnteredView {
  closable = false;
  selection: Ui;
  readonly presses: Action[] = [];
  throws: 'step' | 'draw' | 'press' | undefined;
  /** What `draw` returns. */
  says = 'inside';
  /** The notice it drew whole, as `Follower` says it: what is on its rows is not enough (ship run #70). */
  get said(): readonly string[] {
    return this.says === 'inside' ? [] : [this.says];
  }
  constructor(
    readonly pipeline: RowPipeline,
    readonly seed: FollowerSeed,
  ) {
    this.selection = seed.ui ?? {};
  }
  get replaying(): boolean {
    return !this.pipeline.caughtUp;
  }
  step() {
    if (this.throws === 'step') throw new Error('step');
    const { more, changed } = this.pipeline.step(READ_BUDGET);
    return { more, changed };
  }
  draw(): readonly string[] {
    if (this.throws === 'draw') throw new Error('draw');
    return [this.says];
  }
  press(action: Action): void {
    if (this.throws === 'press') throw new Error('press');
    this.presses.push(action);
  }
  context(wallMs: number): EnteredContext {
    return (this.seed.context as (w: number) => EnteredContext)(wallMs);
  }
}

/** A dashboard over the fake store, its clock in the test's hands. */
function dash(w: ReturnType<typeof world>, hooks?: HookWatch, hookOffer?: HookOffer, themeNotices?: readonly { kind: string; text: string }[], configGone?: () => boolean) {
  let t = NOW;
  const views: FakeView[] = [];
  const d = new Dashboard({
    clock: () => t,
    since: '1h',
    rows: w.options,
    health: () => HEALTHY,
    ...(hooks === undefined ? {} : { hooks }),
    ...(hookOffer === undefined ? {} : { hookOffer }),
    ...(themeNotices === undefined ? {} : { themeNotices }),
    ...(configGone === undefined ? {} : { configGone }),
    enter: (pipeline, seed) => {
      const view = new FakeView(pipeline, seed);
      views.push(view);
      return view;
    },
  });
  return {
    d,
    views,
    get t() {
      return t;
    },
    /** `n` ticks, each `DEEP_MS` on, and a draw after the last. */
    tick(n = 1) {
      for (let k = 0; k < n; k += 1) {
        t += DEEP_MS;
        d.step();
      }
      return d.draw(VIEW, t);
    },
    at(ms: number) {
      t = ms;
    },
    keys(...actions: Action[]) {
      for (const a of actions) d.press(a);
    },
    /** The rows that hold a pipeline, the entered one's beyond the 50 included. */
    held: () => d.rows.rows(t).filter((r) => r.pipeline !== undefined).length,
  };
}

/** Moves the cursor to a stop: ↑ to the top, then ↓ until there. */
function cursorTo(s: ReturnType<typeof dash>, stop: string): void {
  for (let k = 0; k < 60; k += 1) s.d.press('up');
  for (let k = 0; k < 60 && s.d.cursorAt !== stop; k += 1) s.d.press('down');
  assert.equal(s.d.cursorAt, stop, `the cursor reaches ${stop}`);
}

// --- entering, the extra pipeline, leaving (§5.1 Entering, DB-47, DB-55, DB-120) ---------------------------------

test('DA-5: entering is instant: the view reads the row’s own pipeline, and a row holding a slot keeps it', () => {
  // Control (mutant "entering frees the slot"): a fresh pipeline is built, a cold read of a session already read.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 2 * MIN - n * 1000));
  const s = dash(w);
  s.tick(3);
  const own = w.pipes.get(id(10));
  const opened = w.opened.length;
  cursorTo(s, id(10));
  s.keys('open');
  assert.equal(s.d.inside, id(10));
  assert.equal(s.views[0]?.pipeline, own, 'the same instance');
  s.tick(3);
  assert.equal(w.opened.length, opened, 'no pipeline built anywhere');
  assert.equal(s.held(), DEEP_ROWS, 'it kept its slot: none beyond the 50');
});

test('DA-5: a row with no pipeline holds one beyond the 50; leaving gives the lowest slot up, past DB-51, the row left included', () => {
  // Controls: leaving with no release keeps 51 (mutant "leaving releases nothing"); DB-51's protection applied on
  // leaving keeps 51 when the lowest is not caught up (mutant "leaving spares a holder not caught up").
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 2 * MIN - n * 1000), 'open', 64 * READ_BUDGET);
  // Live but lowest by recency (the slot order), newest by first line (the list's order), so the cap of 20 shows it.
  w.add(found('x', NOW - 3 * MIN, { firstLineAt: NOW }), 'open', 64 * READ_BUDGET);
  const s = dash(w);
  s.tick(2);
  assert.equal(w.row('x', s.t), undefined, 'the fake store’s own rows are not the dashboard’s');
  const x = s.d.rows.row('x');
  assert.equal(x?.pipeline, undefined, 'the 50 unread holders keep their slots (DB-51)');
  cursorTo(s, 'x');
  s.keys('open');
  assert.equal(s.d.inside, 'x');
  assert.notEqual(x?.pipeline, undefined, 'built at once');
  assert.equal(s.held(), DEEP_ROWS + 1, 'beyond the 50');
  s.tick(2);
  assert.equal(s.held(), DEEP_ROWS + 1, 'held beyond while inside');
  s.keys('close');
  assert.equal(s.d.inside, null);
  assert.equal(s.held(), DEEP_ROWS, 'the table returns to 50');
  assert.equal(x?.pipeline, undefined, 'the lowest by plain order was the row left, not yet caught up');
});

test('DA-5: an entered slotted row that is the lowest holder keeps its pipeline as the one beyond the 50', () => {
  // Control (mutant "the order releases the entered row"): the view would read a pipeline nothing steps or owns.
  const w = world();
  // The lowest by recency is the newest by first line, so the cap of 20 shows it.
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 2 * MIN - n * 1000, n === DEEP_ROWS - 1 ? { firstLineAt: NOW } : {}));
  const s = dash(w);
  s.tick(3);
  s.at(s.t + MIN_HOLD_MS);
  const lowest = id(DEEP_ROWS - 1);
  const own = w.pipes.get(lowest);
  cursorTo(s, lowest);
  s.keys('open');
  w.add(found('cand', NOW - 30 * MIN, { prompts: [{ t: NOW - 30 * MIN, agent: null }] }), 'asking');
  s.tick(2);
  assert.notEqual(s.d.rows.row('cand')?.pipeline, undefined, 'the candidate took the slot');
  assert.equal(s.d.rows.row(lowest)?.pipeline, own, 'the entered row kept its pipeline');
  assert.equal(s.held(), DEEP_ROWS + 1, 'as the one beyond the 50');
  assert.equal(held(w, s.t), 0, 'the store’s own rows are untouched');
  s.keys('close');
  assert.equal(s.held(), DEEP_ROWS);
});

test('DA-5: the deep pass skips the entered row; the dashboard steps it every tick with its own budget', () => {
  // Control (mutant "the deep pass reads the entered row"): it is read twice a tick, the second at WARM_STEP.
  const w = world();
  w.add(found('a', NOW - MIN), 'open', 16 * READ_BUDGET);
  w.add(found('b', NOW - 2 * MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  assert.equal(s.d.inside, 'a');
  const pipe = w.pipes.get('a') as FakePipe;
  const before = pipe.reads.length;
  s.tick(4);
  assert.deepEqual(pipe.reads.slice(before), [READ_BUDGET, READ_BUDGET, READ_BUDGET, READ_BUDGET], 'once a tick, READ_BUDGET each');
});

// --- failure (§5.6, DB-55, DB-120) -----------------------------------------------------------------------------

test('DA-5: a throwing row is marked and the pass reads on; it is rebuilt only past its failing size, at most once a minute', () => {
  // Controls: an unguarded step throws out of the pass (mutant "a step's throw escapes the pass"); a rebuild by time
  // alone re-reads a file that has not changed (mutant "a failed row is rebuilt without growing"); a rebuild by size
  // alone retries a session writing every second (mutant "a failed row is rebuilt at once on growth").
  const w = world();
  w.add(found('a', NOW - MIN));
  w.add(found('b', NOW - 2 * MIN), 'open', 4096);
  w.sizes.set('a', 100);
  const s = dash(w);
  s.tick(1);
  const a = w.pipes.get('a') as FakePipe;
  a.backlog = 10;
  a.throws = new Error('bad line');
  w.log.length = 0;
  assert.doesNotThrow(() => s.tick(1));
  const row = s.d.rows.row('a');
  assert.notEqual(row?.failed, undefined, 'marked');
  assert.equal(row?.pipeline, undefined, 'its pipeline dropped');
  const opened = w.opened.length;
  s.tick(Math.ceil((2 * RETRY_MS) / DEEP_MS));
  assert.equal(w.opened.length, opened, 'not rebuilt while its files hold what they held');
  assert.notEqual(row?.failed, undefined);
  // Fails again, then grows, but too soon after: wait the minute out.
  s.d.rows.fail(row as never, s.t);
  w.add(found('a', NOW - MIN), 'open', 0);
  w.sizes.set('a', 200);
  s.tick(1);
  assert.equal(w.opened.length, opened, 'within a minute of the throw: not yet');
  s.at(s.t + RETRY_MS);
  s.tick(1);
  assert.equal(w.opened.length, opened + 1, 'grown and a minute on: rebuilt by the order');
  assert.equal(row?.failed, undefined);
});

test('DA-5: entering a failed row rebuilds it at once', () => {
  // Control (mutant "entering keeps the failed mark"): the rebuilt row would still read `⚠ failed to read`.
  const w = world();
  w.add(found('a', NOW - MIN));
  w.sizes.set('a', 100);
  const s = dash(w);
  s.tick(1);
  (w.pipes.get('a') as FakePipe).throws = new Error('bad');
  (w.pipes.get('a') as FakePipe).backlog = 1;
  s.tick(1);
  assert.notEqual(s.d.rows.row('a')?.failed, undefined);
  const opened = w.opened.length;
  s.keys('open');
  assert.equal(s.d.inside, 'a');
  assert.equal(w.opened.length, opened + 1, 'rebuilt at once, not after a minute');
  assert.equal(s.d.rows.row('a')?.failed, undefined);
});

test('DA-5: the entered pipeline throwing leaves to the list with the row failed', () => {
  // Control (mutant "an entered step's throw is not caught"): it would reach `run`'s guard and stop the dashboard.
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  (s.views[0] as FakeView).throws = 'step';
  assert.doesNotThrow(() => s.tick(1));
  assert.equal(s.d.inside, null, 'back on the list');
  assert.notEqual(s.d.rows.row('a')?.failed, undefined, 'the row failed');
  assert.match(s.d.rows.row('a')?.failed?.cause ?? '', /Error: step/, 'its cause kept');
  assert.equal(s.d.cursorAt, 'a', 'the cursor on it');
});

test('DA-5: the entered grid throwing keeps the row’s facts: it still asks, marked view failed beside its need, until a good draw (Alex 2026-12-09)', () => {
  // Controls: a grid throw failing the row (mutant "a grid throw fails the row") drops it out of `⚠ n asking`; no
  // mark (mutant "a grid throw leaves no mark"); a mark that a good draw keeps (mutant "a good draw keeps the mark");
  // the mark only where no need leads (mutant "view failed hides behind a need"); counted in `n unknown` (mutant
  // "view failed counts as unknown").
  for (const where of ['draw', 'press'] as const) {
    const w = world();
    w.add(found('a', NOW - MIN), 'asking');
    const s = dash(w);
    s.tick(1);
    s.keys('open');
    const own = w.pipes.get('a');
    const view = s.views[0] as FakeView;
    view.throws = where;
    let lines: readonly string[] = [];
    assert.doesNotThrow(() => {
      if (where === 'press') s.keys('next');
      lines = s.tick(1);
    }, where);
    assert.equal(s.d.inside, null, `${where}: back on the list`);
    const row = s.d.rows.row('a');
    assert.equal(row?.failed, undefined, `${where}: not failed`);
    assert.equal(row?.pipeline, own, `${where}: its pipeline kept`);
    assert.match(lines[0] ?? '', /⚠ 1 asking/, `${where}: still counted`);
    assert.doesNotMatch(lines[0] ?? '', /unknown/, `${where}: the header vouches for its facts (run #75)`);
    assert.match(lines.join('\n'), /main ⏸ BLOCKED \S+ · ⚠ view failed/, `${where}: marked beside its need`);
    (w.pipes.get('a') as FakePipe).set('open');
    assert.match(s.tick(1).join('\n'), /⚠ view failed/, `${where}: with no need, the mark alone`);
    s.keys('open');
    assert.notEqual(s.views[1], undefined, 'entered again');
    s.tick(1);
    s.keys('close');
    const after = s.tick(1).join('\n');
    assert.doesNotMatch(after, /view failed/, `${where}: a good draw cleared the mark`);
    assert.doesNotMatch(after.split('\n')[0] ?? '', /unknown/, `${where}: and the header vouches again`);
  }
});

test('DA-5: a session whose facts will not settle fails that row, never the dashboard, nor the session you are in', () => {
  // Control (mutant "settle is not contained"): the throw reaches `run`'s guard from the sort, the draw or the entered
  // view's count, and stops the dashboard.
  const w = world();
  w.add(found('a', NOW - MIN));
  w.add(found('b', NOW - 2 * MIN));
  const s = dash(w);
  s.tick(2);
  cursorTo(s, 'a');
  s.keys('open');
  Object.defineProperty(w.pipes.get('b') as FakePipe, 'facts', { get: () => { throw new Error('bad facts in b'); } });
  assert.doesNotThrow(() => {
    s.tick(1);
    s.d.draw(VIEW, s.t + 7);
  });
  assert.equal(s.d.inside, 'a', 'the session you are in is untouched');
  assert.equal(s.d.rows.row('a')?.failed, undefined);
  assert.match(s.d.rows.row('b')?.failed?.cause ?? '', /bad facts in b/, 'the row whose facts threw');
  s.keys('close');
  assert.doesNotThrow(() => s.tick(1), 'the list draws it');
});

test('DA-5: the entered session’s own facts not settling leaves to the list with it failed', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  Object.defineProperty(w.pipes.get('a') as FakePipe, 'facts', { get: () => { throw new Error('bad facts in a'); } });
  assert.doesNotThrow(() => s.tick(1));
  assert.equal(s.d.inside, null);
  assert.notEqual(s.d.rows.row('a')?.failed, undefined);
});

test('DA-5: a read fault in an entered row beyond the 50 releases no other holder', () => {
  // Control (mutant "a fault leaves before it fails"): leaving first counts the pipeline that threw as the 51st and
  // releases the lowest healthy holder, which is then read again from nothing.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 3 * MIN - n * 1000), 'open', 64 * READ_BUDGET);
  // Slotless at the first fill, then newer than every holder: the lowest holder by plain order is another row.
  w.add(found('x', NOW - 9 * MIN, { firstLineAt: NOW }), 'open', 64 * READ_BUDGET);
  const s = dash(w);
  s.tick(2);
  w.add(found('x', NOW - 2 * MIN, { firstLineAt: NOW }), 'open', 64 * READ_BUDGET);
  s.tick(1);
  cursorTo(s, 'x');
  s.keys('open');
  assert.equal(s.held(), DEEP_ROWS + 1);
  const lowest = s.d.rows.row(id(DEEP_ROWS - 1))?.pipeline;
  const opened = w.opened.length;
  (s.views[0] as FakeView).throws = 'step';
  s.tick(1);
  assert.equal(s.d.inside, null);
  assert.equal(s.held(), DEEP_ROWS, 'back to 50: the 50 holders kept theirs');
  assert.equal(w.opened.length, opened, 'no holder released and read again');
  assert.equal(s.d.rows.row(id(DEEP_ROWS - 1))?.pipeline, lowest, 'the lowest holder kept its own');
});

test('DA-5: leaving releases the lowest holder by plain order, which need not be the row left', () => {
  // Control (mutant "leaving releases the row left"): the row left would lose its pipeline though another ranks lower.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 3 * MIN - n * 1000), 'open', 64 * READ_BUDGET);
  // Oldest at the first fill, so it gets no slot; then newer than every holder, so above the lowest, while DB-51 keeps
  // the unread holders in theirs (same group).
  w.add(found('x', NOW - 9 * MIN, { firstLineAt: NOW }), 'open', 64 * READ_BUDGET);
  const s = dash(w);
  s.tick(2);
  w.add(found('x', NOW - 2 * MIN, { firstLineAt: NOW }), 'open', 64 * READ_BUDGET);
  s.tick(1);
  assert.equal(s.d.rows.row('x')?.pipeline, undefined);
  cursorTo(s, 'x');
  s.keys('open');
  s.keys('close');
  assert.equal(s.held(), DEEP_ROWS);
  assert.notEqual(s.d.rows.row('x')?.pipeline, undefined, 'the row left keeps its pipeline');
  assert.equal(s.d.rows.row(id(DEEP_ROWS - 1))?.pipeline, undefined, 'the lowest gave its slot up');
});

test('DA-5: an entered session past the window that discovery still finds stays listed, with one pipeline', () => {
  // Control (mutant "the entered row is not kept listed"): dropped, it would come back as a fresh row the order
  // gives a second pipeline. Discovery finds a session past the window only by a standing prompt of the screen's list;
  // this one is not a candidate (its asker wrote since) and does not ask, so `listed` alone would drop it.
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  const row = s.d.rows.row('a');
  w.add(found('a', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [{ t: NOW - 4 * 60 * MIN, agent: null }], candidates: [] }));
  s.tick(2);
  assert.equal(s.d.rows.row('a'), row, 'still listed, the same row');
});

test('DA-5: an entered row that drops off the list holds no slot: the table returns to 50 when it is left', () => {
  // Control (mutant "a dropped entered row keeps its slot"): found again it counts as slotted, and 51 pipelines stay.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 3 * MIN - n * 1000, n === 0 ? { firstLineAt: NOW } : {}));
  w.add(found('x', NOW - 9 * MIN));
  const s = dash(w);
  s.tick(3);
  cursorTo(s, id(0));
  s.keys('open');
  assert.equal(s.held(), DEEP_ROWS, 'entered with its own slot');
  w.list.delete(id(0));
  s.at(s.t + MIN_HOLD_MS);
  s.tick(2);
  assert.notEqual(s.d.rows.row('x')?.pipeline, undefined, 'its slot went to the next row');
  w.list.set(id(0), found(id(0), s.t, { firstLineAt: NOW }));
  s.tick(2);
  s.keys('close');
  s.tick(2);
  assert.equal(s.held(), DEEP_ROWS, 'back to 50');
});

test('DA-5: a failed candidate’s prompts are never dismissed on facts that would not settle, and it stays listed', () => {
  // Controls: judging a failed row (mutant "judge dismisses a failed row") dismisses a standing BLOCKED for good;
  // dropping a failed past-window row (mutant "listed drops a failed row") takes it off the list.
  const w = world();
  const prompts = [{ t: NOW - 3 * 60 * MIN, agent: null }];
  w.add(found('c', NOW - 3 * 60 * MIN, { inWindow: false, prompts }), 'asking', 4096);
  const s = dash(w);
  s.tick(1);
  const pipe = w.pipes.get('c') as FakePipe;
  // The facts break during the read, so the verdict's own settle is the first to meet them.
  pipe.during = () => Object.defineProperty(pipe, 'facts', { get: () => { throw new Error('bad facts'); }, configurable: true });
  s.tick(3);
  assert.notEqual(s.d.rows.row('c')?.failed, undefined, 'failed');
  assert.deepEqual(w.dismissed, [], 'nothing dismissed');
  assert.deepEqual(s.d.rows.row('c')?.found.prompts, prompts, 'its prompts stand');
  s.at(s.t + 2 * RETRY_MS);
  s.tick(2);
  assert.notEqual(s.d.rows.row('c'), undefined, 'still listed');
});

test('DA-5: a failed row past the window stays listed while a prompt of its list stands, whatever it last showed', () => {
  // Control (mutant "listed drops a failed row"): its last known state does not ask and its prompt is no candidate
  // (its asker wrote since), so `listed` would drop it, and with it the `n unknown` that says it cannot be vouched for.
  const w = world();
  w.add(found('r', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  const row = s.d.rows.row('r');
  crowdOut(w, () => s.tick(1));
  assert.equal(row?.pipeline, undefined, 'given up');
  assert.notEqual(row?.last, undefined, 'a last known state that does not ask');
  w.add(found('r', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [{ t: NOW - 4 * 60 * MIN, agent: null }], candidates: [] }));
  s.d.rows.fail(row as never, s.t);
  s.tick(2);
  assert.equal(s.d.rows.row('r'), row, 'still listed');
});

test('DA-5: leaving does not count bytes written after the view’s last read as read', () => {
  // Control (mutant "leave sizes the files at leaving"): released before the next deep step, the row would not read
  // as grown, and a line written just before esc would never be read.
  const w = world();
  w.add(found('a', NOW - MIN));
  w.sizes.set('a', 100);
  const s = dash(w);
  s.tick(1);
  const row = s.d.rows.row('a');
  const before = row?.readSize;
  s.keys('open');
  s.tick(1);
  w.sizes.set('a', 160);
  s.keys('close');
  assert.equal(row?.readSize, before, 'what it had read is left to the next deep step');
  crowdOut(w, () => s.tick(1));
  assert.equal(row?.pipeline, undefined, 'given up');
  assert.equal(row?.grown, true, 'released, it reads as grown');
});

test('DA-5: an entered session whose files vanish leaves the list; found again, it comes back as itself', () => {
  // Control (mutant "a dropped entered row comes back as a new row"): a second Row builds a second pipeline.
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  const row = s.d.rows.row('a');
  const opened = w.opened.length;
  w.list.delete('a');
  s.tick(1);
  assert.equal(s.d.rows.row('a'), undefined, 'gone from the list (§5.6)');
  assert.equal(s.d.inside, 'a', 'the view keeps what it folded');
  w.list.set('a', found('a', s.t));
  s.tick(1);
  assert.equal(s.d.rows.row('a'), row, 'the same row');
  assert.equal(w.opened.length, opened, 'no second pipeline');
});

test('DA-5: entering the row already entered changes nothing; the pipeline beyond the 50 stays beyond', () => {
  // Control (mutant "re-entry resets the extra pipeline"): it would count as slotted, and the table never returns to 50.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 3 * MIN - n * 1000), 'open', 64 * READ_BUDGET);
  w.add(found('x', NOW - 9 * MIN), 'open', 64 * READ_BUDGET);
  const s = dash(w);
  s.tick(2);
  assert.equal(s.d.rows.row('x')?.pipeline, undefined, 'slotless, so its pipeline is the one beyond the 50');
  s.d.rows.enter('x', s.t);
  const pipe = s.d.rows.row('x')?.pipeline;
  assert.equal(s.d.rows.enter('x', s.t), pipe, 'the same pipeline');
  s.d.rows.leave(s.t);
  assert.equal(s.held(), DEEP_ROWS);
});

test('DA-5: a row read while entered leaves as read: caught up, it is not ranked as grown', () => {
  // Control (mutant "leaving keeps the entered row's bookkeeping"): a grown mark from before would rank it by recency.
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  const row = s.d.rows.row('a');
  crowdOut(w, () => s.tick(1));
  assert.equal(row?.pipeline, undefined, 'given up');
  // Its files grew by more than one pass reads, so it is entered grown, and only the view reads it to the end.
  w.sizes.set('a', 100);
  w.add(found('a', NOW - MIN), 'open', 8 * READ_BUDGET);
  s.tick(1);
  s.keys('open');
  for (let k = 0; k < 10 && row?.caughtUp !== true; k += 1) s.tick(1);
  assert.deepEqual([s.d.inside, row?.caughtUp, row?.grown], ['a', true, true], 'the precondition: read, its mark standing');
  s.keys('close');
  assert.equal(row?.grown, false);
});

test('DA-5: a dismissal that cannot be stored does not fail the row', () => {
  // Control (mutant "a dismiss throw escapes the pass"): the store's throw would stop the dashboard; before run #74 it
  // failed the row instead, as if the session's own read had.
  const w = world();
  w.add(found('c', NOW - 30 * MIN, { prompts: [{ t: NOW - 30 * MIN, agent: null }] }), 'open');
  const options = { ...w.options, discovery: { ...w.options.discovery, dismiss: () => { throw new Error('store'); } } };
  let t = NOW;
  const d = new Dashboard({ clock: () => t, since: '1h', rows: options, health: () => HEALTHY, enter: (p, seed) => new FakeView(p, seed) });
  for (let k = 0; k < 4; k += 1, t += DEEP_MS) d.step();
  assert.equal(d.rows.row('c')?.failed, undefined);
});

test('DA-5: hook markers are read once a tick, not once a draw; a silent session marks its row', () => {
  // Controls: reading the markers per draw (mutant "hook markers are read per draw"); never asking the pipeline
  // whether hooks were silent (mutant "hooks silent is never asked").
  const w = world();
  w.add(found('a', NOW - MIN));
  w.add(found('b', NOW - 2 * MIN));
  const reads = new Map<string | undefined, number>();
  const failures = (sid?: string) => {
    reads.set(sid, (reads.get(sid) ?? 0) + 1);
    return { session: undefined, machine: undefined };
  };
  const s = dash(w, { state: () => 'ok', failures });
  s.tick(1);
  (w.pipes.get('b') as FakePipe).isSilent = true;
  reads.clear();
  s.tick(1);
  s.d.draw(VIEW, s.t + 1);
  const lines = s.d.draw(VIEW, s.t + 2).join('\n');
  assert.equal(reads.get('a'), 1, 'one read of a’s markers across three draws');
  assert.match(lines, /⚠ hooks silent/);
});

// --- keys and the cursor (§5.3, DB-76, DB-85, DB-98, DB-113, DB-124) ---------------------------------------------

test('DA-5: esc closes a pane or the key before leaving, and leaves at once when nothing is open', () => {
  // Control (mutant "esc always leaves"): an open pane's esc would leave the session.
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  const view = s.views[0] as FakeView;
  view.closable = true;
  s.keys('close');
  assert.equal(s.d.inside, 'a', 'the pane closed, still inside');
  assert.deepEqual(view.presses, ['close']);
  view.closable = false;
  s.keys('close');
  assert.equal(s.d.inside, null, 'nothing open: back to the list');
});

test('DA-5: a lone agent’s pane, opened by itself, is not something esc closes; a chosen pane or the key is', () => {
  // Control (mutant "closable without the agent"): a selection of an agent that is not there would hold esc once.
  const dir = realpathSync(tempDir('agent-pane-dash-'));
  const transcript = join(dir, 'cccccccc-0000-4000-8000-000000000009.jsonl');
  writeFileSync(transcript, '');
  const pipeline = new Pipeline({ source: 'flag', sessionId: 'cccccccc-0000-4000-8000-000000000009', label: '-w', transcript, present: true });
  const of = (ui: Ui) => new Follower(pipeline, [], {}, { ui }).closable;
  assert.equal(of({}), false);
  assert.equal(of({ selected: null }), false);
  assert.equal(of({ selected: 'agent-gone' }), false, 'no such agent');
  assert.equal(of({ key: true }), true, 'the grid’s key');
  // A pane the person chose, of an agent that is there.
  const chosen = { binding: { label: '-w', sessionId: 'cccccccc-0000-4000-8000-000000000009' }, facts: { instances: new Map([['agent-1', {}]]) } } as unknown as Pipeline;
  assert.equal(new Follower(chosen, [], {}, { ui: { selected: 'agent-1' } }).closable, true, 'a chosen pane');
});

test('DA-5: a Follower tells the view line what the dashboard says: elsewhere, the title, and last known counts while catching up', () => {
  // Control (mutant "Follower.draw ignores the context"): the dashboard's word would never reach the line.
  const dir = realpathSync(tempDir('agent-pane-dash-'));
  const sid = 'cccccccc-0000-4000-8000-00000000000a';
  const transcript = join(dir, `${sid}.jsonl`);
  writeFileSync(transcript, '');
  const pipeline = new Pipeline({ source: 'flag', sessionId: sid, label: '-w', transcript, present: true });
  const context = (): EnteredContext => ({ elsewhere: 2, title: 'Fix the build', known: { running: 3, finished: 5 } });
  const view = new Follower(pipeline, [], {}, { context });
  const before = view.draw(VIEW, NOW)[0] ?? '';
  assert.match(before, /^cccccccc Fix the build · ⚠ 2 asking elsewhere/);
  assert.match(before, /catching up · 3 running · 5 finished/, 'replaying: the row’s last known counts');
  view.step();
  assert.match(view.draw(VIEW, NOW)[0] ?? '', /0 running · 0 finished/, 'caught up: its own');
});

test('DA-5: re-entering a session restores its grid cursor', () => {
  // Control (mutant "leaving keeps no cursor"): the grid would start from its first pane each time.
  const w = world();
  w.add(found('a', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  s.keys('open');
  (s.views[0] as FakeView).selection = { cursor: 'agent-7', selected: 'agent-7', scroll: 3 };
  s.keys('close');
  s.tick(1);
  s.keys('open');
  assert.deepEqual(s.views[1]?.seed.ui, { cursor: 'agent-7' }, 'the cursor, not the open pane or its scroll');
});

test('DA-5: the cursor follows its session across a re-sort', () => {
  // Control (mutant "the cursor follows its place"): when `a` comes to ask it moves above, and ⏎ would enter it.
  const w = world();
  w.add(found('a', NOW - 3 * MIN));
  w.add(found('b', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  cursorTo(s, 'a');
  (w.pipes.get('a') as FakePipe).set('asking', s.t - MIN);
  s.tick(1);
  assert.equal(s.d.cursorAt, 'a');
  s.keys('open');
  assert.equal(s.d.inside, 'a');
});

test('DA-5: ↓ from the last waiting row lands on the first row of the second zone', () => {
  // Control: a cursor walking drawn lines would stop on the EVERYTHING ELSE rule (stops are DA-4's; this pins their use).
  const w = world();
  w.add(found('ask', NOW - 3 * MIN), 'asking');
  w.add(found('live', NOW - MIN));
  const s = dash(w);
  s.tick(1);
  cursorTo(s, 'ask');
  s.keys('down');
  assert.equal(s.d.cursorAt, 'live');
  s.keys('down');
  assert.equal(s.d.cursorAt, 'live', 'the last stop holds');
});

test('DA-5: ⏎ on the headless row or the fold opens and shuts it; the list’s key shows on ? and any key puts it away', () => {
  const w = world();
  w.add(found('h1', NOW - MIN, { headless: true, entrypoint: 'sdk-cli' }));
  w.add(found('i1', NOW - 2 * MIN));
  w.add(found('e1', NOW - 3 * MIN), 'ended');
  const s = dash(w);
  let lines = s.tick(2).join('\n');
  assert.match(lines, /\+ 1 ended/);
  cursorTo(s, HEADLESS_STOP);
  s.keys('open');
  lines = s.tick(1).join('\n');
  assert.equal(s.d.inside, null, '⏎ on the headless row enters nothing');
  cursorTo(s, 'h1');
  cursorTo(s, FOLD_STOP);
  s.keys('open');
  lines = s.tick(1).join('\n');
  assert.match(lines, /− 1 ended/);
  s.keys('key');
  lines = s.tick(1).join('\n');
  assert.doesNotMatch(lines, /EVERYTHING ELSE/, 'the key covers the rows');
  s.keys('down');
  lines = s.tick(1).join('\n');
  assert.match(lines, /EVERYTHING ELSE/, 'any key puts it away');
  assert.equal(s.d.cursorAt, FOLD_STOP, 'and does nothing else');
});

test('DA-5: an entered session that ends returns with the cursor on the shut fold, which stays shut', () => {
  // Control (mutant "landing ignores the holders"): the cursor would take whatever row is at its old place.
  const w = world();
  w.add(found('a', NOW - MIN));
  w.add(found('b', NOW - 2 * MIN));
  w.add(found('old', NOW - 9 * MIN), 'ended');
  const s = dash(w);
  s.tick(2);
  cursorTo(s, 'a');
  s.keys('open');
  (w.pipes.get('a') as FakePipe).set('ended', s.t);
  s.tick(1);
  s.keys('close');
  const lines = s.tick(1).join('\n');
  assert.equal(s.d.cursorAt, FOLD_STOP);
  assert.match(lines, /\+ 2 ended/, 'still shut');
});

test('DA-5: a session that ends under the cursor goes to the fold line behind a shut fold, an expanded headless one included', () => {
  // Control (mutant "landing ignores the holders"): the cursor would take another session at its old place.
  for (const headless of [false, true]) {
    const w = world();
    w.add(found('a', NOW - MIN, headless ? { headless: true, entrypoint: 'sdk-cli' } : {}));
    w.add(found('b', NOW - 2 * MIN));
    w.add(found('old', NOW - 9 * MIN), 'ended');
    const s = dash(w);
    s.tick(2);
    if (headless) {
      cursorTo(s, HEADLESS_STOP);
      s.keys('open');
      s.tick(1);
    }
    cursorTo(s, 'a');
    (w.pipes.get('a') as FakePipe).set('ended', s.t);
    s.tick(1);
    assert.equal(s.d.cursorAt, FOLD_STOP, headless ? 'expanded headless' : 'interactive');
  }
});

test('DA-5: with the fold open, or as a fault row above it, a session that ends keeps the cursor', () => {
  // Control (mutant "any fold takes the cursor"): sending it to the fold line whenever a fold is drawn fails both.
  const failures = (sid: string) => ({ session: sid === 'a' ? NOW - MIN : undefined, machine: undefined });
  for (const kind of ['open fold', 'fault row'] as const) {
    const w = world();
    w.add(found('a', NOW - MIN));
    w.add(found('b', NOW - 2 * MIN));
    w.add(found('old', NOW - 9 * MIN), 'ended');
    const s = dash(w, kind === 'fault row' ? { state: () => 'ok', failures } : undefined);
    s.tick(2);
    if (kind === 'open fold') {
      cursorTo(s, FOLD_STOP);
      s.keys('open');
      s.tick(1);
    }
    cursorTo(s, 'a');
    (w.pipes.get('a') as FakePipe).set('ended', s.t);
    s.tick(1);
    assert.equal(s.d.cursorAt, 'a', kind);
  }
});

// --- the entered view's line (§5.1 Identity, §5.4, DB-24) --------------------------------------------------------

test('DA-5: the entered view counts other sessions asking, leaving itself and failed rows out', () => {
  // Controls: counting the entered row (mutant "elsewhere counts the session you are in"), counting a failed row
  // (mutant "elsewhere counts a failed row"), counting a your-turn row (the count is asking only, DB-59).
  const w = world();
  w.add(found('in', NOW - MIN), 'asking');
  w.add(found('x', NOW - 2 * MIN), 'asking');
  w.add(found('y', NOW - 3 * MIN), 'asking');
  w.add(found('z', NOW - 4 * MIN), 'asking');
  w.add(found('t', NOW - 5 * MIN), 'turn');
  w.sizes.set('z', 1);
  const s = dash(w);
  s.tick(1);
  // `z` asks by its last known state, then fails: a failed row needs you never (§5.6), whatever it last showed.
  const z = s.d.rows.row('z');
  assert.ok(z !== undefined);
  z.last = s.d.rows.settled(z, s.t);
  assert.equal(z.last?.needs.mainPrompts.length, 1, 'last known: asking');
  s.d.rows.fail(z as never, s.t);
  s.tick(1);
  assert.notEqual(z?.failed, undefined);
  cursorTo(s, 'in');
  s.keys('open');
  assert.equal(s.d.inside, 'in');
  assert.equal((s.views[0] as FakeView).context(s.t).elsewhere, 2);
});

test('DA-5: ⚠ n elsewhere is a fixed part: after main ⏸ BLOCKED, ahead of the notice, and shown beside session ended', () => {
  // Control (mutant "elsewhere is a notice"): ranked as one, `session ended` would take the slot and hide it.
  const line = viewLine(
    { session: 'cccccccc-0000', label: '-w', running: 1, finished: 2, hidden: 0, replaying: false, notices: [{ kind: 'ended', text: 'session ended: exit' }], mainBlocked: '20s', elsewhere: 2, keys: false },
    160,
  );
  assert.match(line, /main ⏸ BLOCKED 20s · ⚠ 2 asking elsewhere · ⚠ session ended: exit/);
  const none = viewLine({ session: 'cccccccc-0000', label: '-w', running: 1, finished: 2, hidden: 0, replaying: false, notices: [], elsewhere: 0, keys: false }, 160);
  assert.doesNotMatch(none, /elsewhere/, 'shown only while it holds');
});

test('DA-5: inside a session the view line shows its title cut from its end, the slug keeping its tail', () => {
  // Control (mutant "a title keeps its tail"): the title's start, what tells it apart, would be cut.
  const base = { session: 'cccccccc-0000', label: '-Users-me-work-project', running: 0, finished: 0, hidden: 0, replaying: false, notices: [], keys: false };
  const titled = viewLine({ ...base, title: 'Refactor the payment webhook retries and backoff' }, 80);
  assert.match(titled, /^cccccccc Refactor the paymen… · /);
  const slug = viewLine(base, 80);
  assert.match(slug, /^cccccccc …/, 'a slug keeps its tail');
  const empty = viewLine({ ...base, title: '' }, 80);
  assert.equal(empty, slug, 'no title: the label stands');
});

test('DA-5: an entered pipeline catching up reads the row’s last known counts on the view line', () => {
  // Control (mutant "the view line ignores the last known counts"): a half-read fold's `0 running · 0 finished`.
  const facts = NO_FACTS;
  const health = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const status = { session: 'cccccccc-0000', label: '-w', replaying: true, notices: [], keys: false, known: { running: 3, finished: 5 } };
  const looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: ARCHETYPES };
  const f = frame(facts, health, NOW, VIEW, {}, status, looks, new Map());
  const line = f.rows[0] ?? '';
  assert.match(line, /catching up · 3 running · 5 finished/);
  const live = frame(facts, health, NOW, VIEW, {}, { ...status, replaying: false }, looks, new Map());
  assert.match(live.rows[0] ?? '', /0 running · 0 finished/, 'caught up, the fold’s own counts');
});

test('DA-5: the entered view is handed the row’s last known counts while its pipeline catches up, then none', () => {
  // Control (mutant "no last known counts"): the dashboard would hand none, and the line read a half-read fold.
  const w = world();
  w.add(found('a', NOW - MIN), 'open', 0);
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 2 * MIN - n * 1000));
  const s = dash(w);
  s.tick(2);
  const row = s.d.rows.row('a');
  assert.notEqual(row?.pipeline, undefined);
  // Given up with a last known state, then read again from the start, and entered while it is.
  crowdOut(w, () => s.tick(1));
  assert.equal(row?.pipeline, undefined, 'given up');
  assert.notEqual(row?.last, undefined);
  w.add(found('a', NOW - MIN), 'open', 8 * READ_BUDGET);
  s.tick(1);
  assert.equal(row?.caughtUp, false, 'the precondition: a slot again, not yet read');
  cursorTo(s, 'a');
  s.keys('open');
  if (row?.last !== undefined) row.last = { ...row.last, running: 2, finished: 5 };
  s.d.step(); // the line is told what a tick took
  const view = s.views[0] as FakeView;
  assert.deepEqual(view.context(s.t).known, { running: 2, finished: 5 });
  for (let k = 0; k < 10 && view.replaying; k += 1) s.tick(1);
  assert.equal(view.replaying, false);
  assert.equal(view.context(s.t).known, null, 'caught up: its own');
});

test('DA-5: the header shows machine-wide hook notices; a session’s own failure marks its row, not the header', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  w.add(found('b', NOW - 2 * MIN));
  // After the dashboard started, so a machine-wide marker this new would show: only its kind keeps it off the header.
  // Hooks otherwise sound, so no other notice holds the header's one slot.
  const failures = (sid: string) => ({ session: sid === 'a' ? NOW + 1000 : undefined, machine: undefined });
  const s = dash(w, { state: () => 'ok', failures });
  const lines = s.tick(1);
  assert.doesNotMatch(lines[0] ?? '', /failed to record/, 'not the header');
  assert.match(lines.join('\n'), /⚠ hooks failed to record/, 'on its row');
  const drift = dash(w, { state: () => 'drift', failures });
  assert.match(drift.tick(1)[0] ?? '', /hooks changed · if that was you/, 'a machine-wide notice is the header’s');
  const unreadable = dash(w, { state: () => 'unreadable', failures });
  assert.match(unreadable.tick(1)[0] ?? '', /⚠ hooks unknown: can't read Claude Code's settings\.json/, 'PC-7: and so is settings it cannot read');
  // Ship run #74: under either, the list does not say that nothing waits, nor over one session's fault (run #75).
  for (const d of [drift, unreadable]) assert.match(d.tick(1).join('\n'), /nobody seen asking · the hooks may be missing some/);
  assert.match(lines.join('\n'), /nobody seen asking · 1 session unknown/);
  assert.match(dash(w, { state: () => 'ok' }).tick(1).join('\n'), /nothing waiting/, 'control: sound hooks, no fault');
});

test('PC-7: the header shows a theme that did not load, as follow does; what a loaded theme lost stays with follow', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  const themes = (...themeNotices: { kind: string; text: string }[]) => dash(w, { state: () => 'ok' }, undefined, themeNotices).tick(1)[0] ?? '';
  assert.match(themes({ kind: 'theme', text: 'theme not used: a.theme.json (not JSON)' }), /⚠ theme not used: a\.theme\.json \(not JSON\)/);
  const lost = themes({ kind: 'dropped', text: 'theme field dropped: b' }, { kind: 'overridden', text: '2 themes overridden' });
  assert.doesNotMatch(lost, /dropped|overridden/);
});

test('DA-5: the dashboard’s step returns the entered pipeline’s more alone', () => {
  // Control: a deep pass's backlog would ask `run` for a 0 ms re-poll on the list.
  const w = world();
  w.add(found('a', NOW - MIN), 'open', 64 * READ_BUDGET);
  const s = dash(w);
  s.tick(1);
  assert.equal(s.d.step().more, false, 'on the list');
  s.keys('open');
  assert.equal(s.d.step().more, true, 'inside, its own backlog');
});

test('DA-5: Status.elsewhere reaches the view line through frame', () => {
  const health = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: ARCHETYPES };
  const f = frame(NO_FACTS, health, NOW, VIEW, {}, { session: 'cccccccc-0000', label: '-w', replaying: false, notices: [], keys: false, elsewhere: 3, title: 'Fix the build' }, looks, new Map());
  const line = f.rows[0] ?? '';
  assert.match(line, /^cccccccc Fix the build · ⚠ 3 asking elsewhere/);
});

test('D314: the header offers h with no hooks; h installs from the list, under its key, and inside a row, never reaching the row', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  let state: 'none' | 'ok' = 'none';
  let installs = 0;
  const offer: HookOffer = { kind: 'ready', install: () => ((installs += 1), (state = 'ok'), { ok: true }) };
  const s = dash(w, { state: () => state }, offer);
  assert.match(s.tick(1)[0] ?? '', /hooks: off · h installs them/);
  s.keys('hooks');
  assert.equal(installs, 1);
  assert.doesNotMatch(s.tick(1)[0] ?? '', /hooks: off|no hooks/, 'the header turns');
  // With the list's key up, h still installs (the key is put away by other keys, not this one's job).
  state = 'none';
  s.tick(1);
  s.keys('key');
  s.tick(1);
  s.keys('hooks');
  assert.equal(installs, 2);
  s.keys('key'); // Put the key away, or the next key only does that.
  // Inside a row: the machine's, so the entered view never sees it.
  state = 'none';
  s.tick(1);
  cursorTo(s, 'a');
  s.keys('open');
  const inside = s.views.at(-1) as FakeView;
  s.tick(1);
  s.keys('hooks');
  assert.equal(installs, 2, 'run #55: the session drawn does not offer it');
  inside.says = 'hooks: off · h installs them';
  s.tick(1);
  s.keys('hooks');
  assert.equal(installs, 3);
  assert.deepEqual(inside.presses, []);
  assert.equal(s.d.installRefused, null);
  // Refused: kept for after the view, in the install's own words.
  const r = dash(w, { state: () => 'none' }, { kind: 'ready', install: () => ({ ok: false, text: 'settings.json is not valid JSON; nothing was changed' }) });
  r.tick(1);
  r.keys('hooks');
  assert.equal(r.d.installRefused, 'settings.json is not valid JSON; nothing was changed');
  assert.match(r.tick(1)[0] ?? '', /hooks not installed: the reason prints when you quit/);
});

test('PC-8: the empty dashboard asks for CLAUDE_CONFIG_DIR at each draw', () => {
  const w = world();
  let gone = true;
  const s = dash(w, { state: () => 'none' }, undefined, undefined, () => gone);
  const has = (n: number) => s.tick(n).some((l) => l.includes('CLAUDE_CONFIG_DIR names a folder that does not exist'));
  assert.equal(has(1), true);
  gone = false; // claude ran with it set, and made the folder
  assert.equal(has(2), false);
});

test('PC-5: the empty dashboard tells no sessions yet from none in the window, and offers h', () => {
  const lines = (any: boolean | undefined, offer?: HookOffer) => {
    const w = world();
    const s = dash({ ...w, options: { ...w.options, discovery: Object.assign(Object.create(w.options.discovery) as typeof w.options.discovery, any === undefined ? {} : { any }) } }, { state: () => 'none' }, offer);
    return s.tick(1).map((l) => l.replace(/\u001b\[[0-9;]*m/g, '').trim());
  };
  assert.ok(lines(false).includes('no Claude Code sessions yet'));
  assert.ok(lines(true).includes('agent-pane --since 1d looks further back'));
  assert.ok(lines(undefined).includes('no sessions in the last 1h'), 'a discovery that does not say is not taken as none');
  const alerts = 'h installs the hooks that show a session asking you';
  assert.ok(lines(false, { kind: 'ready', install: () => ({ ok: true }) }).includes(alerts));
  assert.ok(!lines(false, { kind: 'global' }).includes(alerts));
});

test('run #57, A2: with no hook to record a prompt the waiting zone says so; an ended session is no reason to', () => {
  const zone = (state: 'none' | 'ok', ...extra: Partial<Found>[]) => {
    const w = world();
    extra.forEach((e, at) => w.add({ ...found(`s${at}`, NOW - MIN), ...e }));
    return dash(w, { state: () => state }).tick(2).map((l) => l.replace(/\u001b\[[0-9;]*m/g, '').trim());
  };
  const unseen = "can't see who is asking: hooks are off";
  const off = zone('none', {});
  assert.ok(off.includes(unseen) && !off.includes('nothing waiting in the last 1h'), off.join('\n'));
  const on = zone('ok', {});
  assert.ok(on.includes('nothing waiting in the last 1h') && !on.includes(unseen), 'control: hooks on');
  assert.ok(zone('none').includes(unseen), 'an empty list');
  const w = world();
  w.add(found('e', NOW - MIN), 'ended');
  const over = dash(w, { state: () => 'none' }).tick(2).join('\n');
  assert.ok(over.includes('nothing waiting in the last 1h') && !over.includes(unseen), 'every session listed has ended');
});

test('ship run #75: a session quiet since before the hooks went in is not vouched for', () => {
  const zone = (installed: number, state: 'open' | 'ended' = 'open', hooks: 'ok' | 'none' = 'ok') => {
    const w = world();
    w.add(found('a', NOW - MIN), state);
    return dash(w, { state: () => hooks, installedAt: () => installed }).tick(2).join('\n');
  };
  const early = /nobody seen asking · one from before the hooks went in would not show/;
  assert.match(zone(NOW - MIN + 1), early);
  assert.match(zone(NOW - MIN), /nothing waiting/, 'control: it has written since');
  assert.match(zone(NOW, 'ended'), /nothing waiting/);
  assert.match(zone(NOW, 'open', 'none'), /can't see who is asking: hooks are off/);
});

test('ship run #75: with no `enter` given, a session opens in the real view over its own pipeline', () => {
  // Control: the dashboard's own factory replaced with a throw left the suite green.
  const dir = realpathSync(tempDir('agent-pane-dash-'));
  const sid = 'cccccccc-0000-4000-8000-00000000000b';
  const transcript = join(dir, `${sid}.jsonl`);
  writeFileSync(transcript, '');
  const w = world();
  w.add({ ...found(sid, NOW - MIN), transcript });
  let t = NOW;
  const open = (f: Found) => new Pipeline({ source: 'flag', sessionId: f.id, label: f.slug, transcript: f.transcript, present: true });
  const d = new Dashboard({ clock: () => t, since: '1h', rows: { ...w.options, open } });
  const tick = () => {
    t += DEEP_MS;
    d.step();
    return d.draw(VIEW, t).join('\n');
  };
  assert.match(tick(), /EVERYTHING ELSE/, 'the list');
  d.press('open');
  assert.equal(d.inside, sid);
  const inside = tick();
  assert.match(inside, /cccccccc.*0 running · 0 finished/);
  assert.doesNotMatch(inside, /EVERYTHING ELSE/);
  assert.equal(d.replaying, false);
  d.press('close');
  assert.equal(d.inside, null);
});

test('ship run #75: a view that cannot be built fails its row and gives the pipeline back', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  let t = NOW;
  let broken = true;
  const enter: ConstructorParameters<typeof Dashboard>[0]['enter'] = (pipeline, seed) => {
    if (broken) throw new Error('no view');
    return Object.defineProperty(new FakeView(pipeline, seed), 'replaying', { value: true });
  };
  const d = new Dashboard({ clock: () => t, since: '1h', rows: w.options, health: () => HEALTHY, enter });
  t += DEEP_MS;
  d.step();
  d.draw(VIEW, t);
  d.press('open');
  assert.equal(d.inside, null);
  assert.equal(d.rows.rows(t).find((r) => r.found.id === 'a')?.pipeline, undefined, 'not kept for a view that is not there');
  assert.match(d.draw(VIEW, t).join('\n'), /failed to read/);
  assert.equal(d.replaying, false, 'the list replays nothing');
  broken = false;
  d.press('open');
  assert.equal(d.inside, 'a');
  assert.equal(d.replaying, true, 'the entered view\'s own word');
});

test('run #55: with a fault in the header\'s slot, an empty list still offers h, and h works there', () => {
  const w = world();
  let installs = 0;
  const s = dash(w, { state: () => 'none' }, { kind: 'ready', install: () => ((installs += 1), { ok: false, text: 'x' }) }, [{ kind: 'theme', text: 'theme not used: a.theme.json (not JSON)' }]);
  const rows = s.tick(1);
  assert.doesNotMatch(rows[0] ?? '', /h installs them/);
  assert.ok(rows.some((r) => r.includes('h installs the hooks')));
  s.d.press('hooks');
  assert.equal(installs, 1);
});

test('ship run #70: a session named with the offer\'s words does not make h install', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  let installs = 0;
  const offer: HookOffer = { kind: 'ready', install: () => ((installs += 1), { ok: false, text: 'x' }) };
  // A fault holds the header's slot, so the offer itself is not drawn; the row still spells it.
  const s = dash(w, { state: () => 'none' }, offer, [{ kind: 'theme', text: 'theme not used: a.theme.json (not JSON)' }]);
  s.tick(1);
  (w.pipes.get('a') as { title: string | undefined }).title = 'hooks: off · h installs them';
  const rows = s.tick(2).map((l) => l.replace(/\u001b\[[0-9;]*m/g, ''));
  assert.doesNotMatch(rows[0] ?? '', /h installs them/);
  assert.ok(rows.some((r) => r.includes('hooks: off · h installs them')), 'control: the words are on the screen');
  s.keys('hooks');
  assert.equal(installs, 0);
  // Control: with the slot free the header offers it, and h acts.
  const free = dash(w, { state: () => 'none' }, offer);
  free.tick(1);
  free.keys('hooks');
  assert.equal(installs, 1);
});

test('ship run #70: the list does not claim nothing waiting over a session that cannot show your turn', () => {
  const zone = (entrypoint: string, state: 'open' | 'ended' = 'open') => {
    const w = world();
    w.add({ ...found('a', NOW - MIN), entrypoint }, state);
    return dash(w, { state: () => 'ok' }).tick(2).map((l) => l.replace(/\u001b\[[0-9;]*m/g, '').trim());
  };
  const unseen = "nobody asking · some sessions here can't show your turn";
  for (const kind of ['claude-desktop', 'claude-vscode', 'remote-control']) {
    const lines = zone(kind);
    assert.ok(lines.includes(unseen) && !lines.includes('nothing waiting in the last 1h'), kind);
  }
  assert.ok(zone('cli').includes('nothing waiting in the last 1h'), 'control: a terminal session writes its turn ends');
  assert.ok(zone('claude-desktop', 'ended').includes('nothing waiting in the last 1h'), 'an ended session has no turn to show');
});

test('ship run #79: the list counts the folders discovery refused and the linked ones', () => {
  const w = world();
  w.add(found('a', NOW - MIN));
  const options = { ...w.options, discovery: { ...w.options.discovery, failed: new Set(['-p']), linked: ['-q', '-r'] } };
  const d = new Dashboard({ clock: () => NOW, since: '1h', rows: options, health: () => HEALTHY, enter: (p, seed) => new FakeView(p, seed) });
  d.step();
  assert.match(d.draw(VIEW, NOW).join('\n'), /3 project folders not read/);
});
