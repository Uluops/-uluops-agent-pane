// The fake store the rows and dashboard tests share (DA-3, DA-5): discovery and pipelines stood in for, so the slot
// table can run at 50 and more rows. A pipeline has a byte backlog and a scripted state, and can be made to throw.
import { DEEP_MS, DEEP_ROWS, Row, Rows, type Found, type Prompt, type RowPipeline } from '../src/dashboard_rows.js';
import { NO_FACTS, type Facts } from '../src/fold.js';
import type { TurnFacts } from '../src/ingest.js';
import type { ViewHealth } from '../src/project.js';

export const MIN = 60_000;
export const NOW = Date.parse('2026-12-07T12:00:00.000Z');
export const HEALTHY: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
export const QUIET = { blocks: [] as number[], tools: new Map<number, string>(), starts: [], calls: [], results: [], interrupts: [], ticks: [] as number[], ended: null };
export const NO_TURN: TurnFacts = { endedAt: null, endDueAt: null, agentsPending: false, tasks: new Map(), promptAt: null, endLost: false, interrupted: false };

export type State = 'open' | 'asking' | 'ended' | 'turn';

/** A pipeline with a byte backlog and a scripted state. Caught up once its backlog has been read. */
export class FakePipe implements RowPipeline {
  caughtUp = false;
  readonly reads: number[] = [];
  facts: Facts = NO_FACTS;
  mainThread = QUIET;
  turn: TurnFacts = NO_TURN;
  title: string | undefined = undefined;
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
  /** D151's witness, as a session's own `Pipeline` gives it (DB-34). */
  isSilent = false;
  spoolRefused = false;
  silent(): boolean {
    return this.isSilent;
  }
  /** Set, the next step throws it (§5.6). */
  throws: Error | undefined;
  step(budget: number) {
    this.during?.();
    if (this.throws !== undefined) throw this.throws;
    const bytes = Math.min(this.backlog, budget);
    this.backlog -= bytes;
    this.reads.push(budget);
    this.log.push(this.id);
    if (this.backlog === 0) this.caughtUp = true;
    return { more: this.backlog > 0, changed: bytes > 0, bytes };
  }
}

export const found = (id: string, recency: number, over: Partial<Found> = {}): Found => ({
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
export function world() {
  const list = new Map<string, Found>();
  const states = new Map<string, { backlog: number; state: State }>();
  const sizes = new Map<string, number>();
  const pipes = new Map<string, FakePipe>();
  const opened: string[] = [];
  const log: string[] = [];
  const dismissed: { id: string; prompts: readonly Prompt[] }[] = [];
  const options = {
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
    sizeOf: (f: Found) => sizes.get(f.id) ?? 0,
  } satisfies ConstructorParameters<typeof Rows>[0];
  const rows = new Rows(options);
  return {
    rows,
    options,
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

export const id = (n: number) => `s${String(n).padStart(3, '0')}`;
export const held = (w: ReturnType<typeof world>, t: number) => w.rows.rows(t).filter((r) => r.pipeline !== undefined).length;


/**
 * Every row that needs nobody gives its slot up, as on a busy machine: `DEEP_ROWS` sessions with a prompt outrank it at
 * the one discovery `pass` runs, and are gone from the store after it.
 */
export function crowdOut(w: ReturnType<typeof world>, pass: () => void): void {
  const crowd = Array.from({ length: DEEP_ROWS }, (_, n) => `crowd${n}`);
  for (const one of crowd) w.add(found(one, NOW, { prompts: [{ t: NOW - MIN, agent: null }] }), 'asking');
  pass();
  for (const one of crowd) w.list.delete(one);
}
