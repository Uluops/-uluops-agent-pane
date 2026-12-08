// The dashboard's rows (dashboard spec §3, §5.1). This part holds what a row reads off its pipeline once caught
// up: its needs, counts, spend and door facts, taken at the dashboard's clock as values with times, so a row
// that gives its pipeline up keeps them as its last known state (§0) and its ages keep advancing.
import { readdirSync, readSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { spawnOrder } from './arrange.js';
import { agentCounts, asking, atEnd, derive, finished, needsOf, stalled, stoppedAt, type MainFacts, type Needs, type Signal } from './derive.js';
import type { AgentFacts, Facts } from './fold.js';
import type { TurnFacts } from './ingest.js';
import { project, type FindingsState, type ViewHealth } from './project.js';
import { resolve, type Candidate, type Theme } from './resolve.js';
import { isDoc, lineTime } from './gate.js';
import { closeQuietly, safeOpen, statOf } from './safe_open.js';
import { AGENT_FILE, SESSION_ID, SLUG, sessionsIn, type Session } from './sessions.js';
import { spoolPath } from './spool.js';
import { READ_BUDGET } from './tail.js';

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

// --- Discovery (dashboard §5.1: which sessions, the spool screen, at discovery) -----------------------------

/** Main-file silence discovery tolerates while subagents write (C-3 max 62.6 min). */
export const DISCOVERY_SLACK_MS = 2 * 3_600_000;
/** Bound on the discovery read for `entrypoint` and the first timestamped line (C-5 max 178,538 B). */
export const ENTRYPOINT_READ = 256 * 1024;
/** How long a standing prompt keeps its session listed past the window, from its own time (DB-26, DB-50). */
export const BLOCKED_HOLD_MS = 24 * 3_600_000;
/** The spool screen reads back from the tail in pieces this size; a spool line is small (`spool.ts`). */
const SCREEN_CHUNK = 64 * 1024;

/** A `PermissionRequest` the spool screen found: its time, and the agent that asked (null: the main thread). */
export interface Prompt {
  readonly t: number;
  readonly agent: string | null;
}

/** What discovery knows of a session, before or without a pipeline (§0's shallow values). */
export interface Found {
  readonly id: string;
  readonly slug: string;
  readonly transcript: string;
  /** The newest mtime among the main file, the subagent files and the spool (§0). */
  readonly recency: number;
  readonly inWindow: boolean;
  /** Agent files in `subagents/`: the counts cell's `n agents` before the row has settled facts. */
  readonly agents: number;
  /** The transcript's `entrypoint`, null when not found within `ENTRYPOINT_READ`; undefined while not yet read. */
  readonly entrypoint: string | null | undefined;
  readonly headless: boolean;
  /** The first timestamped line's time, the main file's birthtime when none is found in the read, or null. */
  readonly firstLineAt: number | null;
  /** Prompts within `BLOCKED_HOLD_MS`, no `SessionEnd` after, not dismissed, newer than their asker's file:
   *  a session with any is a hold candidate, and they are what its hold runs on (DB-43, DB-50). */
  readonly prompts: readonly Prompt[];
}

interface Shallow {
  entrypoint: string | null | undefined;
  firstLineAt: number | null;
  /** The size read last time, so a short file not yet holding the fields is read again only once it grows. */
  readSize: number;
}

interface Screened {
  readonly size: number;
  readonly mtimeMs: number;
  readonly prompts: readonly Prompt[];
}

const key = (p: Prompt) => `${p.t}:${p.agent ?? ''}`;

/**
 * Discovery (§5.1), run every `DEEP_MS`. It stats every session's main transcript, and the subagent files and
 * spool of sessions whose main file changed within the window plus `DISCOVERY_SLACK_MS`; it screens spools
 * changed within `BLOCKED_HOLD_MS`, prompt by prompt; and it reads each listed session's shallow values once.
 * What it caches is the screen's prompts and the shallow values, never a verdict: each pass judges the prompts
 * again against the clock and their askers' files. Dismissals are kept per prompt, in memory.
 */
export class Discovery {
  private readonly shallow = new Map<string, Shallow>();
  private readonly screened = new Map<string, Screened>();
  private readonly dismissed = new Map<string, Set<string>>();

  constructor(
    private readonly projects: string,
    private readonly panes: string,
  ) {}

  /** The sessions the window lists, and those outside it with a prompt that may still stand. */
  run(now: number, windowMs: number): Found[] {
    const found: Found[] = [];
    for (const slugEntry of entries(this.projects)) {
      if (!slugEntry.isDirectory() || !SLUG.test(slugEntry.name)) continue;
      for (const session of sessionsIn({ projects: this.projects }, slugEntry.name)) {
        const one = this.discover(session, now, windowMs);
        if (one !== undefined) found.push(one);
      }
    }
    return found.sort((a, b) => b.recency - a.recency || a.id.localeCompare(b.id));
  }

  /** A candidate pipeline found no BLOCKED, or a hold ran out: these prompts are not candidates again (DB-49). */
  dismiss(id: string, prompts: readonly Prompt[]): void {
    const kept = this.dismissed.get(id) ?? new Set<string>();
    for (const p of prompts) kept.add(key(p));
    this.dismissed.set(id, kept);
  }

  private discover(session: Session, now: number, windowMs: number): Found | undefined {
    const { id, slug, transcript, mtimeMs: main } = session;
    const folder = transcript.slice(0, -'.jsonl'.length);
    const spool = spoolPath(this.panes, id);
    const spoolStat = spool === undefined ? undefined : statOf(spool);
    let recency = main;
    let agents = 0;
    if (now - main < windowMs + DISCOVERY_SLACK_MS) {
      for (const entry of entries(join(folder, 'subagents'))) {
        if (!entry.isFile() || !AGENT_FILE.test(entry.name)) continue;
        agents += 1;
        const stat = statOf(join(folder, 'subagents', entry.name));
        if (stat !== undefined && stat.mtimeMs > recency) recency = stat.mtimeMs;
      }
      if (spoolStat !== undefined && spoolStat.mtimeMs > recency) recency = spoolStat.mtimeMs;
    }
    const inWindow = now - recency < windowMs;
    const prompts =
      spool !== undefined && spoolStat !== undefined && now - spoolStat.mtimeMs < BLOCKED_HOLD_MS ? this.standing(id, spool, spoolStat, transcript, folder, now) : [];
    if (!inWindow && prompts.length === 0) return undefined;
    const shallow = this.shallowOf(id, transcript);
    return {
      id,
      slug,
      transcript,
      recency,
      inWindow,
      agents,
      entrypoint: shallow.entrypoint,
      headless: typeof shallow.entrypoint === 'string' && shallow.entrypoint.startsWith('sdk-'),
      firstLineAt: shallow.firstLineAt,
      prompts,
    };
  }

  /** The screen's prompts judged now: within the hold, not dismissed, and newer than their asker's file (D149). */
  private standing(id: string, spool: string, stat: { size: number; mtimeMs: number }, transcript: string, folder: string, now: number): Prompt[] {
    let cached = this.screened.get(id);
    if (cached === undefined || cached.size !== stat.size || cached.mtimeMs !== stat.mtimeMs) {
      cached = { size: stat.size, mtimeMs: stat.mtimeMs, prompts: screen(spool, now) };
      this.screened.set(id, cached);
    }
    const dismissed = this.dismissed.get(id);
    return cached.prompts.filter((p) => {
      if (now - p.t >= BLOCKED_HOLD_MS || dismissed?.has(key(p))) return false;
      const asker = statOf(p.agent === null ? transcript : join(folder, 'subagents', `agent-${p.agent}.jsonl`));
      return asker !== undefined && p.t > asker.mtimeMs;
    });
  }

  private shallowOf(id: string, transcript: string): Shallow {
    const known = this.shallow.get(id);
    if (known !== undefined && known.entrypoint !== undefined) return known;
    const stat = statOf(transcript);
    if (known !== undefined && (stat === undefined || stat.size <= known.readSize)) return known;
    const next = readShallow(transcript);
    this.shallow.set(id, next);
    return next;
  }
}

function entries(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * The transcript's first `ENTRYPOINT_READ` bytes, read once, for `entrypoint` and the first line carrying a
 * `timestamp`. Only whole lines are parsed. Not found in a shorter file, it is read again once the file grows;
 * not found in the whole read, the session is interactive and its first-line time is the file's birthtime.
 */
function readShallow(path: string): Shallow {
  const opened = safeOpen(path);
  if (!opened.ok) return { entrypoint: undefined, firstLineAt: null, readSize: 0 };
  const { fd, stat } = opened;
  let text: string;
  try {
    const buffer = Buffer.alloc(Math.min(stat.size, ENTRYPOINT_READ));
    const read = readSync(fd, buffer, 0, buffer.length, 0);
    text = buffer.subarray(0, read).toString('utf8');
  } catch {
    return { entrypoint: undefined, firstLineAt: null, readSize: 0 };
  } finally {
    closeQuietly(fd);
  }
  const whole = text.slice(0, text.lastIndexOf('\n') + 1);
  let entrypoint: string | undefined;
  let firstLineAt: number | null = null;
  for (const line of whole.split('\n')) {
    if (entrypoint !== undefined && firstLineAt !== null) break;
    if (line === '' || (!line.includes('"entrypoint"') && (firstLineAt !== null || !line.includes('"timestamp"')))) continue;
    let doc: unknown;
    try {
      doc = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isDoc(doc)) continue;
    if (entrypoint === undefined && typeof doc['entrypoint'] === 'string') entrypoint = doc['entrypoint'];
    const t = lineTime(doc);
    if (firstLineAt === null && Number.isFinite(t)) firstLineAt = t;
  }
  if (entrypoint !== undefined) return { entrypoint, firstLineAt, readSize: stat.size };
  if (stat.size >= ENTRYPOINT_READ) return { entrypoint: null, firstLineAt: firstLineAt ?? stat.birthtimeMs, readSize: stat.size };
  return { entrypoint: undefined, firstLineAt, readSize: stat.size };
}

/**
 * The spool read back from its tail (§5.1): every `PermissionRequest` after the last `SessionEnd`, stopping
 * there or at the first prompt older than `BLOCKED_HOLD_MS`, whichever comes first. Oldest first.
 */
function screen(path: string, now: number): Prompt[] {
  const opened = safeOpen(path);
  if (!opened.ok) return [];
  const { fd, stat } = opened;
  const prompts: Prompt[] = [];
  try {
    let end = stat.size;
    let carry = '';
    while (end > 0) {
      const start = Math.max(0, end - SCREEN_CHUNK);
      const buffer = Buffer.alloc(end - start);
      readSync(fd, buffer, 0, buffer.length, start);
      const lines = (buffer.toString('utf8') + carry).split('\n');
      // The first piece may be the tail of a line the next read (further back) completes.
      carry = start > 0 ? (lines.shift() as string) : '';
      for (const line of lines.reverse()) {
        if (line === '') continue;
        let doc: unknown;
        try {
          doc = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isDoc(doc) || typeof doc['t_recv'] !== 'number' || !Number.isFinite(doc['t_recv'])) continue;
        const t = doc['t_recv'] * 1000;
        if (doc['event'] === 'SessionEnd') return prompts.reverse();
        if (doc['event'] !== 'PermissionRequest') continue;
        if (now - t >= BLOCKED_HOLD_MS) return prompts.reverse();
        const payload = isDoc(doc['payload']) ? doc['payload'] : {};
        const agent = typeof payload['agent_id'] === 'string' && SESSION_ID.test(payload['agent_id']) ? payload['agent_id'] : null;
        prompts.push({ t, agent });
      }
      end = start;
    }
  } catch {
    // A spool that cannot be read holds no prompt this pass; its size and mtime are cached, so it is not read again until it changes.
  } finally {
    closeQuietly(fd);
  }
  return prompts.reverse();
}

// --- Rows (dashboard §3.1, §5.1: pipelines, slot order, release, the deep pass) ----------------------------

/** Pipelines held at once; an entered session without a slot holds one more (DB-15, DB-38, DB-47, DB-55). */
export const DEEP_ROWS = 50;
/** Transcript bytes a caught-up row may read in one deep pass (DB-31). */
export const WARM_STEP = 256 * 1024;
/** Recency within this reads live (§5.1): `STALLED_MS`'s value, its own constant. */
export const LIVE_MS = 10 * 60_000;
/** The deep pass's cadence once every row has caught up, and discovery's always (DB-2). */
export const DEEP_MS = 2000;
/** The deep pass's cadence while a pipeline is not caught up or its last step returned `more` (DB-42). */
export const POLL_MS = 250;

/** What a row's pipeline must give: `Pipeline` has it. */
export interface RowPipeline extends Readable {
  readonly caughtUp: boolean;
  step(budget: number): { readonly more: boolean; readonly changed: boolean; readonly bytes: number };
}

/** What the rows need from outside: building a pipeline, its health, the themes, and discovery. */
export interface RowsOptions {
  readonly discovery: Pick<Discovery, 'run' | 'dismiss'>;
  readonly open: (found: Found) => RowPipeline;
  readonly health: (pipeline: RowPipeline) => ViewHealth;
  readonly titles: Titles;
  /** The window, in ms (`parseSince`). */
  readonly windowMs: number;
  /** Bytes a session's files hold now, for the grown rule (DB-56). Defaults to the main file, the spool and the agent files. */
  readonly sizeOf?: (found: Found) => number;
}

/** One listed session (§3): its shallow values, its pipeline or none, and its last known state. */
export class Row {
  pipeline: RowPipeline | undefined;
  /** What its pipeline last showed, caught up, when the row gave it up (§0). */
  last: Settled | undefined;
  /** Its files' bytes when it gave its pipeline up; grown past them, it ranks once as never read (DB-56). */
  releasedSize: number | undefined;
  grown = false;
  /** The last step returned `more`: read at `POLL_MS` until one returns none (DB-42). */
  more = false;
  /** A step has read to the end since the last discovery: a candidate is judged only then (DB-43). */
  readToEnd = false;

  constructor(public found: Found) {}

  get caughtUp(): boolean {
    return this.pipeline?.caughtUp === true;
  }
}

/** A row's slot group (§5.1), best first: 0 needs you (interactive before headless within it), 1 hold candidate,
 *  2 live or open interactive, 3 live or open headless, 4 ended. Then a time, smaller first. */
type Rank = readonly [group: number, sub: number, time: number];

/**
 * The listed rows and their pipelines (§3.1, §5.1). `pass` runs discovery every `DEEP_MS` and a deep pass when
 * one is due; the dashboard drives it with its own clock. A row's settled facts are its pipeline's once caught
 * up, otherwise its last known state (§0); every predicate is judged at the clock `pass` is given.
 */
export class Rows {
  private readonly byId = new Map<string, Row>();
  private discoveredAt = -Infinity;
  private deepAt = -Infinity;

  constructor(private readonly options: RowsOptions) {}

  /** The listed rows, best first by the slot order. */
  rows(now: number): Row[] {
    return [...this.byId.values()].sort((a, b) => compare(this.rank(a, now), this.rank(b, now)) || a.found.id.localeCompare(b.found.id));
  }

  /** A row's settled facts at `now`: its pipeline's once caught up, as they stand even mid-backlog, else its last known state. */
  settled(row: Row, now: number): Settled | undefined {
    const { pipeline } = row;
    if (pipeline !== undefined && pipeline.caughtUp) return settle(pipeline, this.options.health(pipeline), this.options.titles, now, row.found.firstLineAt);
    return row.last;
  }

  /** One tick: discovery every `DEEP_MS`, and a deep pass every `POLL_MS` while any pipeline is behind, else every `DEEP_MS`. */
  pass(now: number): { readonly changed: boolean } {
    let changed = false;
    if (now - this.discoveredAt >= DEEP_MS) {
      changed = this.discover(now) || changed;
      this.discoveredAt = now;
    }
    const behind = [...this.byId.values()].some((row) => row.pipeline !== undefined && (!row.caughtUp || row.more));
    if (now - this.deepAt >= (behind ? POLL_MS : DEEP_MS)) {
      changed = this.deep(now) || changed;
      this.deepAt = now;
    }
    return { changed };
  }

  /** Lists what discovery finds, drops what it no longer does, marks grown rows and fills the slots. */
  private discover(now: number): boolean {
    const found = this.options.discovery.run(now, this.options.windowMs);
    const seen = new Set(found.map((f) => f.id));
    let changed = false;
    for (const id of this.byId.keys()) {
      if (!seen.has(id)) {
        this.byId.delete(id);
        changed = true;
      }
    }
    for (const one of found) {
      let row = this.byId.get(one.id);
      if (row === undefined) {
        row = new Row(one);
        this.byId.set(one.id, row);
        changed = true;
      }
      row.found = one;
      row.readToEnd = false;
      if (row.pipeline === undefined && row.releasedSize !== undefined && this.sizeOf(one) > row.releasedSize) row.grown = true;
    }
    this.fill(now);
    return changed;
  }

  private sizeOf(found: Found): number {
    if (this.options.sizeOf !== undefined) return this.options.sizeOf(found);
    const folder = found.transcript.slice(0, -'.jsonl'.length);
    let total = statOf(found.transcript)?.size ?? 0;
    for (const entry of entries(join(folder, 'subagents'))) if (AGENT_FILE.test(entry.name)) total += statOf(join(folder, 'subagents', entry.name))?.size ?? 0;
    return total;
  }

  /**
   * Slots by one order, the last first (§5.1, DB-38, DB-51): a row takes a slot when one is free, or when it ranks
   * above the lowest holder, which gives it up; a holder not yet caught up gives it up only to a higher group.
   */
  private fill(now: number): void {
    const order = this.rows(now);
    for (const row of order) {
      if (row.pipeline !== undefined) continue;
      const holders = order.filter((r) => r.pipeline !== undefined);
      if (holders.length >= DEEP_ROWS) {
        const lowest = holders[holders.length - 1] as Row;
        const mine = this.rank(row, now);
        const theirs = this.rank(lowest, now);
        if (compare(mine, theirs) >= 0) break; // Rows come best first: none after this one ranks higher.
        if (!lowest.caughtUp && mine[0] >= theirs[0]) break;
        this.release(lowest, now);
      }
      row.pipeline = this.options.open(row.found);
      row.more = false;
    }
  }

  /** A row gives its pipeline up, keeping its last known state: the pipeline's when caught up, else the one before (DB-29, DB-45). */
  private release(row: Row, now: number): void {
    if (row.pipeline?.caughtUp === true) row.last = this.settled(row, now);
    row.pipeline = undefined;
    row.more = false;
    row.releasedSize = this.sizeOf(row.found);
    row.grown = false;
  }

  /**
   * One deep pass (§3.1, DB-31, DB-54): at most `READ_BUDGET`, in two halves. Rows not yet caught up read first, in
   * slot order, up to half; caught-up rows read up to `WARM_STEP` each, in the same order, from what is left; then
   * rows not yet caught up read on from any remainder. Then each candidate read to the end is judged.
   */
  private deep(now: number): boolean {
    const order = this.rows(now).filter((row) => row.pipeline !== undefined);
    const cold = order.filter((row) => !row.caughtUp);
    const warm = order.filter((row) => row.caughtUp);
    let left = READ_BUDGET;
    let changed = false;
    const step = (row: Row, budget: number) => {
      if (budget <= 0 || row.pipeline === undefined) return;
      const result = row.pipeline.step(budget);
      left -= result.bytes;
      row.more = result.more;
      if (!result.more) row.readToEnd = true;
      if (row.pipeline.caughtUp) row.grown = false;
      changed ||= result.changed;
    };
    let coldLeft = READ_BUDGET / 2;
    for (const row of cold) {
      const before = left;
      step(row, Math.min(left, coldLeft));
      coldLeft -= before - left;
    }
    for (const row of warm) step(row, Math.min(WARM_STEP, left));
    for (const row of cold) if (!row.caughtUp) step(row, left);
    for (const row of order) this.judge(row, now);
    return changed;
  }

  /** A hold candidate, once its pipeline has read to the end after the screen, is confirmed or dismissed (DB-43, DB-49). */
  private judge(row: Row, now: number): void {
    if (row.found.prompts.length === 0 || !row.caughtUp || !row.readToEnd) return;
    const settled = this.settled(row, now);
    if (settled !== undefined && asking(settled.needs)) return; // Confirmed: held while its prompts stand.
    this.options.discovery.dismiss(row.found.id, row.found.prompts);
    row.found = { ...row.found, prompts: [] };
  }

  /** A row's place in the slot order (§5.1): by its settled facts; a row never read, or grown since release, by recency. */
  private rank(row: Row, now: number): Rank {
    const { found } = row;
    const headless = found.headless ? 1 : 0;
    const facts = row.grown ? undefined : this.settled(row, now);
    if (facts !== undefined && (asking(facts.needs) || stalled(facts.needs))) return [0, headless, -found.recency];
    const judged = row.caughtUp && row.readToEnd;
    if (found.prompts.length > 0 && !judged) return [1, 0, -found.recency];
    if (facts !== undefined && facts.needs.ended !== null) return [4, 0, -facts.needs.ended.t];
    return [2 + headless, 0, -found.recency];
  }
}

function compare(a: Rank, b: Rank): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
