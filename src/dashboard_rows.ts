// The dashboard's rows (dashboard spec §3, §5.1). This part holds what a row reads off its pipeline once caught
// up: its needs, counts, spend and door facts, taken at the dashboard's clock as values with times, so a row
// that gives its pipeline up keeps them as its last known state (§0) and its ages keep advancing.
import { spawnOrder } from './arrange.js';
import { agentCounts, asking, atEnd, derive, finished, needsOf, stoppedAt, type MainFacts, type Needs, type Signal } from './derive.js';
import type { AgentFacts, Facts } from './fold.js';
import type { TurnFacts } from './ingest.js';
import { project, type FindingsState, type ViewHealth } from './project.js';
import { resolve, type Candidate, type Theme } from './resolve.js';

/** Working titles a row keeps for its door line (DB-87). */
export const DOOR_TITLES = 4;

/** The harness's names for an agent it knows only from a hook: no title to give (`apply_layout.ts`'s `NAMELESS`). */
const NAMELESS: readonly unknown[] = ['?', 'unknown'];

/** The themes a title is read through: the grid's, so the list names an agent as its pane does (D121). */
export interface Titles {
  readonly themes: readonly Candidate[];
  readonly archetypes: ReadonlyMap<unknown, Theme>;
}

/** An agent's findings as the grid reads them (`project.ts`): its state, and while `known` its count and whether it was cut. */
export interface Findings {
  readonly state: FindingsState;
  readonly count: number;
  readonly cut: boolean;
}

/** What came back this turn (§0): the agents back since your last typed prompt and their findings, as counts. */
export interface Back {
  readonly count: number;
  /** Back agents whose findings are `known`, and the sum of their counts. */
  readonly known: number;
  readonly reported: number;
  /** Back agents whose report is not yet read, and those whose findings are `unavailable`: the uncounted. */
  readonly pending: number;
  readonly unavailable: number;
  /** Some known count was cut, so the sum is a floor. */
  readonly cut: boolean;
}

/**
 * The door line's facts as values (DB-80, DB-87, DB-101, DB-105, DB-106): DA-4 words them. An asking row's hold
 * no totals: `back` and `last` are null whenever the row asks.
 */
export interface DoorFacts {
  /** Who asks: the main thread, and the asking agents' count with the title of the one when it is one. */
  readonly asks: { readonly main: boolean; readonly agents: number; readonly agent: string | null };
  /** The working set (§0): `working` or `long_tool` active, neither `blocked` nor `stalled`. Titles newest spawn
   *  first, at most `DOOR_TITLES`, untitled agents left out of the titles and kept in the count. */
  readonly working: { readonly titles: readonly string[]; readonly count: number };
  /** The at-work cell (DB-79): the newest spawn among the working set, null when it has no title. */
  readonly newest: string | null;
  readonly back: Back | null;
  /** The last agent back: the latest `stoppedAt` this turn, with its own findings. */
  readonly last: { readonly title: string | null; readonly findings: Findings } | null;
}

/** A row's spend (DB-1): the agents' summed `total_effective`; `estimated` when any meter is, `available` false when none is. */
export interface Spend {
  readonly total: number;
  readonly estimated: boolean;
  readonly available: boolean;
}

/** Everything a row draws from its settled facts. Kept whole as the last known state when the row gives its pipeline up. */
export interface Settled {
  readonly needs: Needs;
  readonly running: number;
  readonly finished: number;
  readonly spend: Spend;
  readonly title: string | undefined;
  readonly door: DoorFacts;
}

/** The pipeline surface `settle` reads; `Pipeline` has it. */
export interface Readable {
  readonly facts: Facts;
  readonly mainThread: MainFacts;
  readonly turn: TurnFacts;
  readonly title: string | undefined;
}

/** An agent's title as the grid draws it: its theme's `display.title`, else the harness's name; null when nameless. */
export function titleOf(agent: AgentFacts, titles: Titles): string | null {
  // A missing default archetype (a broken load) costs the theme's title, never the row: `frame` draws `pane failed` for it.
  const shown = (resolve(agent.identity, titles.themes, titles.archetypes) as Theme | undefined)?.display?.title;
  if (typeof shown === 'string' && shown !== '') return shown;
  const name = agent.identity['name'];
  return typeof name === 'string' && name !== '' && !NAMELESS.includes(name) ? name : null;
}

const WORKING: readonly Signal[] = ['working', 'long_tool'];
const NOT_WORKING: readonly Signal[] = ['blocked', 'stalled'];

/**
 * A caught-up pipeline's settled values at `now`, the dashboard's clock. `since` is where this turn starts when
 * no prompt was typed: the main transcript's first-line time, or null for no lower bound (§0, DB-102).
 */
export function settle(pipeline: Readable, health: ViewHealth, titles: Titles, now: number, since: number | null): Settled {
  const { facts, mainThread, turn } = pipeline;
  const needs = needsOf(facts, mainThread, turn, now);
  const { running, finished: done } = agentCounts(facts);
  const asks = asking(needs);
  const start = turn.promptAt ?? since;
  const spend = { total: 0, estimated: false, available: false };
  const askers: (string | null)[] = [];
  const working: { title: string | null; born: number }[] = [];
  const back: { title: string | null; findings: Findings; at: number; id: string }[] = [];
  for (const id of spawnOrder(facts.instances)) {
    const agent = atEnd(facts.instances.get(id) as AgentFacts, facts.ends);
    const signals = derive(agent, now);
    const view = project(agent, signals, health);
    if (view.tokens.available) {
      spend.available = true;
      spend.total += view.tokens.total_effective;
      if (view.tokens.accuracy === 'estimated') spend.estimated = true;
    }
    const { active } = signals;
    const title = titleOf(agent, titles);
    if (active.includes('blocked')) askers.push(title);
    if (active.some((s) => WORKING.includes(s)) && !active.some((s) => NOT_WORKING.includes(s))) working.push({ title, born: agent.life.born_t ?? 0 });
    const at = stoppedAt(agent.life);
    // This turn's span is (start, now]: open at the prompt, so an agent back before it is last turn's.
    if (finished(agent.life) && at !== null && at <= now && (start === null || at > start)) {
      const { state, count, cut } = view.findings;
      back.push({ title, findings: { state, count, cut }, at, id });
    }
  }
  working.reverse(); // Newest spawn first: `spawnOrder` is oldest first.
  const titled = working.flatMap(({ title }) => (title === null ? [] : [title]));
  const latest = back.reduce<(typeof back)[number] | null>((l, b) => (l === null || b.at > l.at || (b.at === l.at && b.id > l.id) ? b : l), null);
  const door: DoorFacts = {
    asks: { main: asks && needs.mainPrompts.length > 0, agents: askers.length, agent: askers.length === 1 ? (askers[0] ?? null) : null },
    working: { titles: titled.slice(0, DOOR_TITLES), count: working.length },
    newest: working[0]?.title ?? null,
    back: asks ? null : sumBack(back.map((b) => b.findings)),
    last: asks || latest === null ? null : { title: latest.title, findings: latest.findings },
  };
  return { needs, running, finished: done, spend, title: pipeline.title, door };
}

/** The back agents' findings summed: `known` counts add up, the rest are uncounted, and a cut makes the sum a floor (DB-92). */
function sumBack(all: readonly Findings[]): Back {
  const sum = { count: all.length, known: 0, reported: 0, pending: 0, unavailable: 0, cut: false };
  for (const { state, count, cut } of all) {
    if (state === 'known') {
      sum.known += 1;
      sum.reported += count;
      if (cut) sum.cut = true;
    } else if (state === 'pending') sum.pending += 1;
    else sum.unavailable += 1;
  }
  return sum;
}
