// DA-3 part 3 (dashboard spec §3.1, §5.1, §7): rows, the slot order, release and last known state, the grown
// rank, the candidate verdict, and the deep pass. Fakes stand for discovery and pipelines so the slot table can
// run at 50 and more rows; each test names its control, and those that need a code change are mutants.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEEP_MS, DEEP_ROWS, MIN_HOLD_MS, POLL_MS, Row, Rows, WARM_STEP, type Found, type Prompt, type RowPipeline } from '../src/dashboard_rows.js';
import { BG_TASK_HOLD_MS, asking, yourTurn } from '../src/derive.js';
import { NO_FACTS, type Facts } from '../src/fold.js';
import type { TurnFacts } from '../src/ingest.js';
import type { ViewHealth } from '../src/project.js';
import { READ_BUDGET } from '../src/tail.js';

const MIN = 60_000;
const NOW = Date.parse('2026-12-07T12:00:00.000Z');
const HEALTHY: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const QUIET = { blocks: [] as number[], calls: [], results: [], interrupts: [], ticks: [] as number[], ended: null };
const NO_TURN: TurnFacts = { endedAt: null, agentsPending: false, tasks: new Map(), promptAt: null };

type State = 'open' | 'asking' | 'ended' | 'turn';

/** A pipeline with a byte backlog and a scripted state. Caught up once its backlog has been read. */
class FakePipe implements RowPipeline {
  caughtUp = false;
  readonly reads: number[] = [];
  facts: Facts = NO_FACTS;
  mainThread = QUIET;
  turn: TurnFacts = NO_TURN;
  readonly title = undefined;
  constructor(
    public backlog: number,
    state: State,
    readonly log: string[],
    readonly id: string,
  ) {
    this.set(state);
  }
  set(state: State, at = NOW - 5 * MIN, tasks: ReadonlyMap<string, number> = new Map()): void {
    this.facts = state === 'ended' ? { ...NO_FACTS, ends: [{ t: at, reason: 'exit' }] } : NO_FACTS;
    this.mainThread = state === 'asking' ? { ...QUIET, blocks: [at] } : state === 'turn' ? { ...QUIET, ticks: [at - 1000] } : QUIET;
    this.turn = state === 'turn' ? { ...NO_TURN, endedAt: at, tasks } : NO_TURN;
  }
  /** Called inside a step, as a write landing during the read would be. */
  during: (() => void) | undefined;
  step(budget: number) {
    this.during?.();
    const bytes = Math.min(this.backlog, budget);
    this.backlog -= bytes;
    this.reads.push(budget);
    this.log.push(this.id);
    if (this.backlog === 0) this.caughtUp = true;
    return { more: this.backlog > 0, changed: bytes > 0, bytes };
  }
}

const found = (id: string, recency: number, over: Partial<Found> = {}): Found => ({
  id,
  slug: '-w',
  transcript: `/x/${id}.jsonl`,
  recency,
  inWindow: true,
  agents: 0,
  entrypoint: 'cli',
  headless: false,
  firstLineAt: recency - 60 * MIN,
  prompts: [],
  spool: undefined,
  ...over,
  // A fixture's prompts are candidates unless it says otherwise: its asker has written nothing since.
  candidates: over.candidates ?? over.prompts ?? [],
});

/** A store of fake sessions: what discovery lists, what each pipeline starts as, sizes for the grown rule. */
function world() {
  const list = new Map<string, Found>();
  const states = new Map<string, { backlog: number; state: State }>();
  const sizes = new Map<string, number>();
  const pipes = new Map<string, FakePipe>();
  const opened: string[] = [];
  const log: string[] = [];
  const dismissed: { id: string; prompts: readonly Prompt[] }[] = [];
  const rows = new Rows({
    discovery: {
      failed: new Set<string>(),
      unknown: new Set<string>(),
      run: () => [...list.values()],
      // Discovery keeps a dismissed session's other facts and drops the dismissed prompts; whether it stays
      // listed is `Rows`'s call (in the window, a candidate, or held).
      dismiss: (id, prompts) => {
        dismissed.push({ id, prompts });
        const f = list.get(id);
        if (f !== undefined) list.set(id, { ...f, prompts: [], candidates: [] });
      },
    },
    open: (f) => {
      opened.push(f.id);
      const { backlog, state } = states.get(f.id) ?? { backlog: 0, state: 'open' };
      const pipe = new FakePipe(backlog, state, log, f.id);
      pipes.set(f.id, pipe);
      return pipe;
    },
    health: () => HEALTHY,
    titles: { themes: [], archetypes: new Map([['default', { theme_id: 'archetype/default' }]]) },
    windowMs: 60 * MIN,
    sizeOf: (f) => sizes.get(f.id) ?? 0,
  });
  return {
    rows,
    add: (f: Found, state: State = 'open', backlog = 0) => {
      list.set(f.id, f);
      states.set(f.id, { backlog, state });
    },
    list,
    sizes,
    pipes,
    opened,
    log,
    dismissed,
    /** `n` discovery passes from `t`, each `DEEP_MS` apart; returns the time after the last. */
    run: (from: number, n: number) => {
      let t = from;
      for (let k = 0; k < n; k += 1, t += DEEP_MS) rows.pass(t);
      return t;
    },
    row: (id: string, t: number) => rows.rows(t).find((r) => r.found.id === id) as Row,
  };
}

const id = (n: number) => `s${String(n).padStart(3, '0')}`;
const held = (w: ReturnType<typeof world>, t: number) => w.rows.rows(t).filter((r) => r.pipeline !== undefined).length;

// --- slots, release, last known state -------------------------------------------------------------

test('DA-3: a released ended row ranks by its last known state, so it and the lowest holder do not swap', () => {
  // Control (mutant "a released row ranks as never read"): by recency it is the newest, takes a slot back each pass.
  const w = world();
  w.add(found('ended', NOW - MIN), 'ended');
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 2 * MIN - n * 1000));
  let t = w.run(NOW, 3);
  const ended = w.row('ended', t);
  assert.equal(ended.pipeline, undefined, 'released for the open rows');
  assert.equal(ended.last?.needs.ended?.t, NOW - 5 * MIN, 'it reads ended meanwhile, from its last known state');
  const before = w.opened.length;
  t = w.run(t + MIN_HOLD_MS, 5); // Past MIN_HOLD_MS, so only the rank keeps the holders (DB-118).
  assert.equal(w.opened.length, before, 'no pipeline built again: no swap');
  assert.equal(held(w, t), DEEP_ROWS);
});

test('DA-3: a holder not yet caught up gives its slot only to a higher group', () => {
  // Control (mutant "a holder not yet caught up gives its slot to any row ranked above it"): a late write would
  // release an unread row into the open group, half-read.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 10 * MIN - n * 1000), 'open', 64 * READ_BUDGET);
  let t = w.run(NOW, 1);
  assert.equal(held(w, t), DEEP_ROWS);
  w.add(found('late', NOW - MIN));
  t = w.run(t, 1);
  assert.equal(w.row('late', t).pipeline, undefined, 'same group: the unread holder keeps its slot');
  assert.notEqual(w.row(id(DEEP_ROWS - 1), t).pipeline, undefined);
  w.add(found('cand', NOW - 30 * MIN, { prompts: [{ t: NOW - 30 * MIN, agent: null }] }), 'asking');
  t = w.run(t, 1);
  assert.notEqual(w.row('cand', t).pipeline, undefined, 'a hold candidate is a higher group');
  assert.equal(held(w, t), DEEP_ROWS);
});

test('DA-3: a pipeline given up before it caught up leaves the previous last known state, or none', () => {
  // Control (mutant "a half-read pipeline's facts are kept"): its half-read state would show as a need.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 10 * MIN - n * 1000), 'asking', 64 * READ_BUDGET);
  let t = w.run(NOW, 1);
  const lowest = id(DEEP_ROWS - 1);
  assert.equal(w.row(lowest, t).caughtUp, false);
  w.add(found('cand', NOW - 30 * MIN, { prompts: [{ t: NOW - 30 * MIN, agent: null }] }), 'asking');
  t = w.run(t, 1);
  const released = w.row(lowest, t);
  assert.equal(released.pipeline, undefined);
  assert.equal(released.last, undefined, 'nothing half-read is kept');
});

test('DA-3: a released ended row whose files grow is re-read once and, resumed, reads live', () => {
  // Control (mutant "a released row never counts as grown", DB-56): with more than 50 listed it stays ended.
  const w = world();
  w.add(found('ended', NOW - MIN), 'ended');
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - 2 * MIN - n * 1000));
  let t = w.run(NOW, 3);
  assert.equal(w.row('ended', t).pipeline, undefined);
  // Resumed: its files grow and its recency is the newest; the new pipeline reads it open. The lowest holder is in
  // the same group, so it gives its slot up once it has held it MIN_HOLD_MS (DB-118).
  w.sizes.set('ended', 1000);
  t += MIN_HOLD_MS;
  w.add(found('ended', t), 'open');
  t = w.run(t, 3);
  const row = w.row('ended', t);
  assert.notEqual(row.pipeline, undefined, 're-read');
  assert.equal(w.rows.settled(row, t)?.needs.ended, null, 'reads live');
});

test('DA-3: a released your-turn row reads `›` from its last known state, turns `›` as its task ages, by the dashboard’s clock', () => {
  // Control (in the test): without the turn facts in its last known state it would read open; the yourTurn calls fail.
  const w = world();
  w.add(found('turn', NOW), 'turn');
  for (let n = 0; n < DEEP_ROWS - 1; n += 1) w.add(found(id(n), NOW - MIN - n * 1000));
  let t = w.run(NOW, 1);
  const pipe = w.pipes.get('turn');
  assert.ok(pipe !== undefined && pipe.caughtUp);
  pipe.set('turn', NOW - 5 * MIN, new Map([['bg1', NOW - 6 * MIN]]));
  // Nothing writes while a turn waits, so its recency falls behind; a newer session takes the lowest slot once the
  // turn has held it MIN_HOLD_MS (DB-118).
  t += MIN_HOLD_MS;
  w.add(found('turn', NOW - 30 * MIN), 'turn');
  w.add(found('newer', t));
  t = w.run(t, 3);
  const row = w.row('turn', t);
  assert.equal(row.pipeline, undefined, 'released');
  const last = row.last;
  assert.ok(last !== undefined);
  assert.equal(yourTurn(last.needs, NOW - 6 * MIN + BG_TASK_HOLD_MS - 1), false, 'held by the young task');
  assert.equal(yourTurn(last.needs, NOW - 6 * MIN + BG_TASK_HOLD_MS), true, 'and `›` once it ages, with no new line');
  // Its new pipeline, catching up, does not decide: the last known state and the dashboard's clock do.
  w.add(found('turn', t), 'open', 64 * READ_BUDGET);
  w.sizes.set('turn', 10);
  t = w.run(t, 1);
  const again = w.row('turn', t);
  assert.ok(again.pipeline !== undefined && !again.caughtUp);
  assert.equal(w.rows.settled(again, t), last, 'its last known state while it catches up');
});

// --- the candidate verdict ------------------------------------------------------------------------

test('DA-3: a candidate whose pipeline finds no BLOCKED is dismissed; one that asks is held; the window keeps a dismissed row', () => {
  // Controls (mutants "a candidate is never dismissed", "a candidate is judged before it reads to the end").
  const w = world();
  const prompt: Prompt = { t: NOW - 3 * 60 * MIN, agent: null };
  w.add(found('gone', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [prompt] }), 'open', 3 * READ_BUDGET);
  w.add(found('asks', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [prompt] }), 'asking');
  w.add(found('kept', NOW - MIN, { prompts: [prompt] }), 'open');
  let t = w.run(NOW, 1);
  assert.deepEqual(w.dismissed.map((d) => d.id).sort(), ['kept'], 'gone has not read to its end yet');
  t = w.run(t, 4);
  assert.deepEqual(w.dismissed.map((d) => d.id).sort(), ['gone', 'kept']);
  const listed = w.rows.rows(t).map((r) => r.found.id).sort();
  assert.deepEqual(listed, ['asks', 'kept'], 'the asking candidate is held; the window keeps a dismissed in-window row');
  assert.equal(asking(w.rows.settled(w.row('asks', t), t)?.needs ?? (undefined as never)), true);
});

// --- the deep pass --------------------------------------------------------------------------------

test('DA-3: with 40 caught-up rows each holding 256 KB and one cold candidate, the candidate reads in the first pass', () => {
  // Control (mutant "caught-up rows read first"): 40 × 256 KB is more than the budget, so the candidate starves.
  const w = world();
  for (let n = 0; n < 40; n += 1) w.add(found(id(n), NOW - MIN - n * 1000));
  let t = w.run(NOW, 2);
  for (let n = 0; n < 40; n += 1) (w.pipes.get(id(n)) as FakePipe).backlog = WARM_STEP;
  w.add(found('cand', NOW - 30 * MIN, { prompts: [{ t: NOW - 30 * MIN, agent: null }] }), 'asking', READ_BUDGET);
  w.log.length = 0;
  t = w.run(t, 1);
  const cand = w.pipes.get('cand');
  assert.ok(cand !== undefined);
  assert.equal(w.log[0], 'cand', 'the cold row reads first');
  assert.equal(cand.reads[0], READ_BUDGET / 2, 'up to half the budget');
  assert.equal((w.pipes.get(id(0)) as FakePipe).reads.at(-1), WARM_STEP, 'a caught-up row reads WARM_STEP');
});

test('DA-3: cold rows read in slot order, a candidate before an ended row; a caught-up candidate reads at its rank', () => {
  // Control (mutant "rows read in recency order"): the ended row is the newest.
  const w = world();
  w.add(found('ended', NOW - MIN), 'ended', 10);
  w.add(found('cand', NOW - 30 * MIN, { prompts: [{ t: NOW - 30 * MIN, agent: null }] }), 'asking', 10);
  w.add(found('open', NOW - 2 * MIN), 'open', 10);
  w.run(NOW, 1);
  assert.deepEqual(w.log.slice(0, 3), ['cand', 'ended', 'open'], 'before any is read, a candidate leads, then by recency');
  w.log.length = 0;
  for (const name of ['ended', 'cand', 'open']) (w.pipes.get(name) as FakePipe).backlog = 10;
  w.run(NOW + DEEP_MS, 1);
  assert.deepEqual(w.log.slice(0, 3), ['cand', 'open', 'ended'], 'caught up: needs you first, the ended row last');
});

test('DA-3: a recency-only fill would starve an interactive candidate in a 111-headless window; the order does not', () => {
  // Control (mutant "the slot order is recency alone").
  const w = world();
  for (let n = 0; n < 111; n += 1) w.add(found(id(n), NOW - n * 1000, { headless: true, entrypoint: 'sdk-cli' }));
  w.add(found('blocked', NOW - 40 * MIN, { prompts: [{ t: NOW - 40 * MIN, agent: null }] }), 'asking');
  const t = w.run(NOW, 1);
  assert.notEqual(w.row('blocked', t).pipeline, undefined);
  assert.equal(held(w, t), DEEP_ROWS);
  assert.equal(asking(w.rows.settled(w.row('blocked', t), t)?.needs ?? (undefined as never)), true);
});

test('DA-3: a row whose last step returned `more` reads its needs as they stand', () => {
  const w = world();
  w.add(found('busy', NOW - MIN), 'open', 10);
  let t = w.run(NOW, 1);
  const pipe = w.pipes.get('busy') as FakePipe;
  pipe.backlog = 64 * READ_BUDGET;
  pipe.set('asking');
  t = w.run(t, 1);
  const row = w.row('busy', t);
  assert.equal(row.more, true);
  assert.equal(asking(w.rows.settled(row, t)?.needs ?? (undefined as never)), true);
});

test('DA-3: the deep pass runs every POLL_MS while a row is behind and every DEEP_MS once all have caught up', () => {
  // Controls (mutants "the deep pass keeps DEEP_MS while behind", "the deep pass runs at POLL_MS always").
  // A cold row reads twice a pass (the cold half, then what is left), so passes are counted by reads made.
  const w = world();
  w.add(found('cold', NOW - MIN), 'open', 3 * READ_BUDGET);
  const reads = () => (w.pipes.get('cold') as FakePipe).reads.length;
  w.rows.pass(NOW);
  const first = reads();
  assert.ok(first > 0);
  w.rows.pass(NOW + POLL_MS);
  assert.ok(reads() > first, 'behind: again at POLL_MS');
  w.rows.pass(NOW + 2 * POLL_MS);
  assert.equal((w.pipes.get('cold') as FakePipe).caughtUp, true);
  const caught = reads();
  w.rows.pass(NOW + 3 * POLL_MS);
  assert.equal(reads(), caught, 'caught up and idle: not at POLL_MS');
  w.rows.pass(NOW + 2 * POLL_MS + DEEP_MS);
  assert.equal(reads(), caught + 1, 'at DEEP_MS');
});

test('DA-3: a row that needs you ranks first by its need, with no prompt in its spool', () => {
  // Control (mutant "a need ranks as its state"): by recency the open and ended rows come first.
  const w = world();
  w.add(found('open', NOW - MIN), 'open');
  w.add(found('asks', NOW - 50 * MIN), 'asking');
  const t = w.run(NOW, 2);
  assert.deepEqual(w.rows.rows(t).map((r) => r.found.id), ['asks', 'open']);
});

// --- run #71's fixes and rulings ------------------------------------------------------------------

test('DA-3: a confirmed asking row past the window stays listed while its prompt stands, though no longer a candidate', () => {
  // Control (mutant "a held row is listed by candidacy alone"): the main file written during the prompt (a
  // background report) would drop it one window after its last write (run #71, F1).
  const w = world();
  const prompt: Prompt = { t: NOW - 3 * 60 * MIN, agent: null };
  w.add(found('held', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [prompt] }), 'asking');
  let t = w.run(NOW, 2);
  assert.ok(w.row('held', t).caughtUp);
  w.add(found('held', NOW - 2 * 60 * MIN, { inWindow: false, prompts: [prompt], candidates: [] }), 'asking');
  t = w.run(t, 2);
  assert.notEqual(w.rows.rows(t).find((r) => r.found.id === 'held'), undefined, 'held by its verdict and its standing prompt');
  (w.pipes.get('held') as FakePipe).set('open');
  t = w.run(t, 2);
  assert.equal(w.rows.rows(t).find((r) => r.found.id === 'held'), undefined, 'answered: no longer held');
});

test('DA-3: a clock that steps back makes discovery and the deep pass due at once', () => {
  // Control (mutant "a clock step back waits out the step"): discovery would not run for the hour.
  const w = world();
  let runs = 0;
  const run = w.rows['options'].discovery.run;
  (w.rows['options'] as { discovery: { run: typeof run } }).discovery.run = (now, windowMs) => {
    runs += 1;
    return run(now, windowMs);
  };
  w.add(found('a', NOW - MIN));
  w.rows.pass(NOW);
  w.rows.pass(NOW - 60 * MIN);
  assert.equal(runs, 2);
});

test('DA-3: a row is kept as it was while its folder cannot be listed', () => {
  // Control (mutant "a listing failure drops its rows"): every row under it would go, pipelines and all.
  const w = world();
  w.add(found('a', NOW - MIN));
  let t = w.run(NOW, 1);
  const pipe = w.pipes.get('a');
  w.list.delete('a');
  (w.rows['options'].discovery as { failed: ReadonlySet<string> }).failed = new Set(['-w']);
  t = w.run(t, 1);
  assert.equal(w.row('a', t)?.pipeline, pipe, 'kept, same pipeline');
  (w.rows['options'].discovery as { failed: ReadonlySet<string> }).failed = new Set();
  t = w.run(t, 1);
  assert.equal(w.rows.rows(t).find((r) => r.found.id === 'a'), undefined, 'listed and absent: gone');
});

test('DA-3: settled facts are taken once per clock, however often a sort compares them', () => {
  // Control (mutant "settled facts are taken at every comparison"): health is read per comparison.
  let reads = 0;
  const w = world();
  const health = w.rows['options'].health;
  (w.rows['options'] as { health: typeof health }).health = (p) => {
    reads += 1;
    return health(p);
  };
  for (let n = 0; n < 30; n += 1) w.add(found(id(n), NOW - n * 1000));
  const t = w.run(NOW, 1);
  reads = 0;
  w.rows.rows(t + 1);
  w.rows.rows(t + 1);
  assert.ok(reads <= 30, `${reads} reads for 30 rows sorted twice at one clock`);
});

test('DA-3: a row released with bytes it had not read stays grown and is read again', () => {
  // Controls (mutants "a release counts the files' size as read", "a backlog left at release is not growth").
  const w = world();
  w.add(found('late', NOW), 'ended');
  for (let n = 0; n < DEEP_ROWS - 1; n += 1) w.add(found(id(n), NOW - MIN - n * 1000));
  let t = w.run(NOW, 1);
  assert.ok(w.row('late', t).caughtUp);
  // A resume lands after its last read, before it gives its slot up to a newer row.
  w.sizes.set('late', 500);
  w.add(found('newer', t));
  t = w.run(t, 1);
  const late = w.row('late', t);
  assert.equal(late.pipeline, undefined);
  assert.equal(late.grown, true, 'the unread resume counts as growth');
  t = w.run(t + MIN_HOLD_MS, 2);
  assert.equal(w.opened.filter((o) => o === 'late').length, 2, 'read again (and, ended still, it gives the slot up again)');
});

test('DA-3: a row given up before it caught up keeps its grown mark; one given up with a backlog is grown', () => {
  // Controls (mutants "a release clears grown", "a backlog left at release is not growth").
  const w = world();
  w.add(found('a', NOW - MIN), 'open', 64 * READ_BUDGET);
  const t = w.run(NOW, 1);
  const row = w.row('a', t);
  assert.ok(row.pipeline !== undefined && !row.caughtUp);
  row.grown = true;
  (w.rows as unknown as { release(r: Row, now: number): void }).release(row, t);
  assert.equal(row.grown, true, 'half-read: still grown');
  const v = world();
  v.add(found('b', NOW - MIN), 'open', 10);
  const u = v.run(NOW, 1);
  const b = v.row('b', u);
  const pipe = v.pipes.get('b') as FakePipe;
  assert.ok(pipe.caughtUp);
  pipe.backlog = 64 * READ_BUDGET;
  v.run(u, 1);
  assert.equal(b.more, true);
  (v.rows as unknown as { release(r: Row, now: number): void }).release(b, u + DEEP_MS);
  assert.equal(b.grown, true, 'released with a backlog it had not read');
});

test('DA-3: within a group a row that needs a read takes a slot, but not from a holder of under MIN_HOLD_MS', () => {
  // Controls (mutants "a row that needs a read waits its turn by recency", "a new holder gives its slot up at once").
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - n * 1000));
  let t = w.run(NOW, 1);
  w.add(found('cold', NOW - 2 * 60 * MIN));
  t = w.run(t, 1);
  assert.equal(w.row('cold', t).pipeline, undefined, 'the holders took their slots under MIN_HOLD_MS ago');
  t = w.run(NOW + MIN_HOLD_MS, 1);
  assert.notEqual(w.row('cold', t).pipeline, undefined, 'never read: it outranks the read rows of its group');
});

test('DA-3: on a cold wide window every row is read once', () => {
  // Control (the run #71 simulation): ranked by recency alone, the 70 rows below the first 50 are never read.
  const w = world();
  for (let n = 0; n < 120; n += 1) w.add(found(id(n), NOW - 10 * MIN - n * 1000));
  const t = w.run(NOW, 40);
  const unread = w.rows.rows(t).filter((r) => w.rows.settled(r, t) === undefined).map((r) => r.found.id);
  assert.deepEqual(unread, []);
});

test('DA-3: a headless burst builds pipelines at most once per slot per MIN_HOLD_MS', () => {
  // Control (mutant "a new holder gives its slot up at once"): 111 live writers churned 841 builds in 60 s.
  const w = world();
  for (let n = 0; n < 111; n += 1) w.add(found(id(n), NOW - n * 1000, { headless: true, entrypoint: 'sdk-cli' }));
  let t = w.run(NOW, 1);
  const first = w.opened.length;
  for (let k = 0; k < 30; k += 1) {
    for (let n = 0; n < 111; n += 1) {
      w.sizes.set(id(n), (w.sizes.get(id(n)) ?? 0) + 1);
      w.add(found(id(n), t - ((n * 7 + k) % 111) * 10, { headless: true, entrypoint: 'sdk-cli' }));
    }
    t = w.run(t, 1);
  }
  const built = w.opened.length - first;
  assert.ok(built <= DEEP_ROWS * 2 + 61, `${built} builds in 60 s`);
});

test('DA-3: a caught-up candidate with a backlog is judged only once it reads to the end', () => {
  // Control (mutant "a candidate is judged while its step returns more"): it would be dismissed on a half read.
  const w = world();
  const prompt: Prompt = { t: NOW - 3 * 60 * MIN, agent: null };
  w.add(found('cand', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [prompt] }), 'asking', 10);
  let t = w.run(NOW, 1);
  const pipe = w.pipes.get('cand') as FakePipe;
  assert.ok(pipe.caughtUp);
  assert.equal(w.dismissed.length, 0, 'confirmed: it asks');
  // Answered, with a backlog its step cannot finish: what it shows mid-read is not a verdict.
  pipe.set('open');
  pipe.backlog = 64 * READ_BUDGET;
  t = w.run(t, 1);
  assert.equal(w.dismissed.length, 0, 'mid-backlog: not judged');
  pipe.backlog = 0;
  t = w.run(t, 1);
  assert.deepEqual(w.dismissed.map((d) => d.id), ['cand']);
});

test('DA-3: among rows that need you, interactive comes before headless', () => {
  // Control (mutant "needs you ignores headless").
  const w = world();
  w.add(found('cli', NOW - 40 * MIN), 'asking');
  w.add(found('sdk', NOW - MIN, { headless: true, entrypoint: 'sdk-cli' }), 'asking');
  const t = w.run(NOW, 2);
  assert.deepEqual(w.rows.rows(t).map((r) => r.found.id), ['cli', 'sdk']);
});

test('DA-3: pass reports a change when a candidate is dismissed and when discovery moves a row', () => {
  // Controls (mutants "a dismissal is no change", "a moved row is no change").
  const w = world();
  w.add(found('a', NOW - MIN, { prompts: [{ t: NOW - MIN, agent: null }] }), 'asking');
  let t = w.run(NOW, 1);
  (w.pipes.get('a') as FakePipe).set('open');
  assert.equal(w.rows.pass(t).changed, true, 'answered: the candidate is dismissed, with no byte read');
  t += DEEP_MS;
  w.add(found('a', t), 'open');
  assert.equal(w.rows.pass(t).changed, true, 'its recency moved');
});

// --- run #72's fixes ------------------------------------------------------------------------------

test('DA-3: after a clock step back, a slot held from the old clock is protected at most MIN_HOLD_MS', () => {
  // Control (mutant "heldSince is not re-based on a step back"): the protection would last the whole step.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - n * 1000));
  w.run(NOW, 1);
  const back = NOW - 60 * MIN;
  w.add(found('cold', back - 2 * 60 * MIN));
  w.run(back, 1);
  assert.equal(w.row('cold', back).pipeline, undefined, 'just after the step: within MIN_HOLD_MS of it');
  const t = w.run(back + MIN_HOLD_MS, 1);
  assert.notEqual(w.row('cold', t).pipeline, undefined, 'MIN_HOLD_MS after the step, not an hour');
});

test('DA-3: a clock step back makes the deep pass due at once', () => {
  // Control (mutant "the deep pass waits out a clock step back").
  const w = world();
  w.add(found('cold', NOW - MIN), 'open', 64 * READ_BUDGET);
  w.rows.pass(NOW);
  const pipe = w.pipes.get('cold') as FakePipe;
  const reads = pipe.reads.length;
  w.rows.pass(NOW - 60 * MIN);
  assert.ok(pipe.reads.length > reads);
});

test('DA-3: a row released in a fill is not re-opened in the same fill', () => {
  // Control (mutant "a row released in a fill can take a slot back in it"): two builds where one would do.
  const w = world();
  for (let n = 0; n < DEEP_ROWS; n += 1) w.add(found(id(n), NOW - n * 1000));
  let t = w.run(NOW, 1);
  t += MIN_HOLD_MS;
  for (let n = 0; n < DEEP_ROWS; n += 1) w.sizes.set(id(n), 1);
  const before = w.opened.length;
  w.add(found('new', t - 50 * 60 * 1000));
  w.run(t, 1);
  assert.equal(w.opened.length - before, 1);
});

test('DA-3: a hold candidate never read comes before a read one in its group', () => {
  // Control (mutant "candidates ignore the read key").
  const w = world();
  w.add(found('open', NOW - MIN));
  const t = w.run(NOW, 1);
  const known = w.rows.settled(w.row('open', t), t);
  assert.ok(known !== undefined);
  const prompt: Prompt = { t: NOW - 3 * 60 * MIN, agent: null };
  const read = new Row(found('read', NOW - 3 * 60 * MIN, { inWindow: false, prompts: [prompt] }));
  read.last = known; // released, read, its prompt still a candidate by the asker test
  const cold = new Row(found('cold', NOW - 4 * 60 * MIN, { inWindow: false, prompts: [prompt] }));
  const rank = (r: Row) => (w.rows as unknown as { rank(r: Row, now: number): readonly number[] }).rank(r, t);
  assert.deepEqual([rank(cold)[0], rank(read)[0]], [1, 1], 'both hold candidates');
  assert.ok((rank(cold)[2] as number) < (rank(read)[2] as number), 'never read first');
});

test('DA-3: a row under a folder that stays unreadable goes once older than the window and the hold', () => {
  // Control (mutant "an unread row is kept forever").
  const w = world();
  w.add(found('a', NOW - MIN));
  let t = w.run(NOW, 1);
  w.list.delete('a');
  (w.rows['options'].discovery as { failed: ReadonlySet<string> }).failed = new Set(['-w']);
  t = w.run(t, 1);
  assert.notEqual(w.rows.rows(t).find((r) => r.found.id === 'a'), undefined, 'kept while young');
  t = w.run(NOW + 60 * MIN + 24 * 60 * MIN, 1);
  assert.equal(w.rows.rows(t).find((r) => r.found.id === 'a'), undefined, 'gone past the window and the hold');
});

test('DA-3: a session discovery could not read is kept as it was', () => {
  // Control (mutant "an unknown session is dropped").
  const w = world();
  w.add(found('a', NOW - MIN));
  let t = w.run(NOW, 1);
  const pipe = w.pipes.get('a');
  w.list.delete('a');
  (w.rows['options'].discovery as { unknown: ReadonlySet<string> }).unknown = new Set(['a']);
  t = w.run(t, 1);
  assert.equal(w.row('a', t)?.pipeline, pipe);
});

test('DA-3: bytes written during a read count as unread for the grown rule', () => {
  // Control (mutant "the read size is taken after the step").
  const w = world();
  w.add(found('a', NOW - MIN), 'open', 10);
  w.sizes.set('a', 100);
  const t = w.run(NOW, 1);
  const pipe = w.pipes.get('a') as FakePipe;
  pipe.backlog = 10;
  pipe.during = () => w.sizes.set('a', 200);
  w.run(t, 1);
  assert.equal(w.row('a', t).readSize, 100);
});
