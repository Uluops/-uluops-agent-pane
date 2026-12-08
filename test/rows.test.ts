// DA-3 part 3 (dashboard spec §3.1, §5.1, §7): rows, the slot order, release and last known state, the grown
// rank, the candidate verdict, and the deep pass. Fakes stand for discovery and pipelines so the slot table can
// run at 50 and more rows; each test names its control, and those that need a code change are mutants.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEEP_MS, DEEP_ROWS, POLL_MS, Rows, WARM_STEP, type Found, type Prompt, type Row, type RowPipeline } from '../src/dashboard_rows.js';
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
  step(budget: number) {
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
  ...over,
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
      run: () => [...list.values()],
      dismiss: (id, prompts) => {
        dismissed.push({ id, prompts });
        const f = list.get(id);
        if (f !== undefined) {
          if (f.inWindow) list.set(id, { ...f, prompts: [] });
          else list.delete(id);
        }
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
  t = w.run(t, 5);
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
  // Resumed: its files grow and its recency is the newest; the new pipeline reads it open.
  w.sizes.set('ended', 1000);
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
  // Nothing writes while a turn waits, so its recency falls behind; a newer session takes the lowest slot.
  w.add(found('turn', NOW - 30 * MIN), 'turn');
  w.add(found('newer', NOW));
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
