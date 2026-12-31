// The dashboard's rows (dashboard spec §3, §5.1). This part holds what a row reads off its pipeline once caught
// up: its needs, counts, spend and door facts, taken at the dashboard's clock as values with times, so a row
// that gives its pipeline up keeps them as its last known state (§0) and its ages keep advancing.
import { readdirSync, readSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { spawnOrder } from './arrange.js';
import { agentCounts, asking, atEnd, derive, finished, needsOf, newestPrompt, stalled, stoppedAt, yourTurn, type MainFacts, type Needs, type Signal } from './derive.js';
import { age } from './apply_layout.js';
import type { AgentFacts, Facts } from './fold.js';
import { TURN_LINE_GRACE_MS, type TurnFacts } from './ingest.js';
import { project, type ViewHealth } from './project.js';
import type { Back, DoorFacts, Findings, ListRow, ListState, Spend } from './dashboard_view.js';
import { resolve, type Candidate, type Theme } from './resolve.js';
import { isDoc, lineTime } from './gate.js';
import { closeQuietly, safeOpen, statOf } from './safe_open.js';
import { clean } from './sanitize.js';
import { AGENT_FILE, linkedFolders, newestCopies, SESSION_ID, SLUG, sessionAge, type Session } from './sessions.js';
import { spoolPath } from './spool.js';
import { LINE_CAP, READ_BUDGET } from './tail.js';

/** The door facts' value types live with the stage that words them (`dashboard_view.ts`), since a stage imports only stages. */
export type { Back, DoorFacts, Findings, Spend } from './dashboard_view.js';

/** Working titles a row keeps for its door line (DB-87). */
export const DOOR_TITLES = 4;

/** The harness's names for an agent it knows only from a hook: no title to give (`apply_layout.ts`'s `NAMELESS`). */
const NAMELESS: readonly unknown[] = ['?', 'unknown'];

/** The themes a title is read through: the grid's, so the list names an agent as its pane does (D121). */
export interface Titles {
  readonly themes: readonly Candidate[];
  readonly archetypes: ReadonlyMap<unknown, Theme>;
}

/** Everything a row draws from its settled facts. Kept whole as the last known state when the row gives its pipeline up. */
export interface Settled {
  readonly needs: Needs;
  readonly running: number;
  readonly finished: number;
  readonly spend: Spend;
  readonly title: string | undefined;
  readonly door: DoorFacts;
  /** Some agent's active signals include `error`: the attention cell's muted `✖ error` when nothing else applies
   *  (DB-78). Kept with the rest of the last known state, so a released row's line does not change (DB-119). */
  readonly error: boolean;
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
  let error = false;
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
    if (active.includes('error')) error = true;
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
  return { needs, running, finished: done, spend, title: pipeline.title, door, error };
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
  /** Its time for age and the asker test: `t_recv`, clamped to the spool's mtime when a clock set back since put it later. */
  readonly t: number;
  readonly agent: string | null;
  /** Its `t_recv` as written: its identity, which a dismissal is kept by (§5.1), so a later spool write that moves the
   *  clamp cannot make a dismissed prompt new again (run #72). Absent, `t`. */
  readonly recv?: number;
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
  /** The screen's per-prompt list (§5.1): prompts within `BLOCKED_HOLD_MS` with no `SessionEnd` after, not
   *  dismissed. A session whose settled facts ask is held past the window while any stands (DB-26, DB-50). */
  readonly prompts: readonly Prompt[];
  /** Those of `prompts` newer than their asker's file: a session with any is a hold candidate (DB-36, DB-43).
   *  Candidacy only: the hold itself rests on the pipeline's verdict, since the main file can be written while
   *  its prompt stands (a background report, run #71). */
  readonly candidates: readonly Prompt[];
  /** The session's spool, whose bytes count toward the grown rule (DB-56). It may not exist. */
  readonly spool: string | undefined;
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

const key = (p: Prompt) => `${p.recv ?? p.t}:${p.agent ?? ''}`;

/**
 * Discovery (§5.1), run every `DEEP_MS`. It stats every session's main transcript, and the subagent files and
 * spool of sessions whose main file changed within the window plus `DISCOVERY_SLACK_MS`; it screens spools
 * changed within `BLOCKED_HOLD_MS`, prompt by prompt; and it reads each listed session's shallow values once.
 * What it caches is the screen's prompts and the shallow values, never a verdict: each pass judges the prompts
 * again against the clock and their askers' files. Dismissals are kept per prompt, in memory.
 */
export class Discovery {
  /** By transcript, not id: a session's two copies can differ in their first lines (ship run #79). */
  private readonly shallow = new Map<string, Shallow>();
  private readonly screened = new Map<string, Screened>();
  private readonly dismissed = new Map<string, Set<string>>();
  private unknownNow = new Set<string>();
  /** Slugs whose folder could not be listed in the last run, for a reason other than its absence; `''` when the
   *  projects root itself could not be. Their sessions are unknown this run, not gone (run #71). */
  failed: ReadonlySet<string> = new Set();
  /** Linked project folders, whose sessions are never read (D113). Not `failed`: a link is there every run, and spools
   *  would then never be swept. */
  linked: readonly string[] = [];
  /** Sessions whose spool or `subagents/` could not be read in the last run: unknown, not gone (run #72). */
  unknown: ReadonlySet<string> = new Set();

  /** The last run met a session, listed or not, or could not list a folder that may hold one (PC-5): only when this
   *  is false may the list say there are none yet. */
  any = true;

  constructor(
    private readonly projects: string,
    private readonly panes: string,
  ) {}

  /** The sessions the window lists, and those outside it with a prompt that may still stand. */
  run(now: number, windowMs: number): Found[] {
    const met: Session[] = [];
    const failed = new Set<string>();
    this.unknownNow = new Set();
    const slugs = listing(this.projects);
    if (slugs === undefined) failed.add('');
    for (const slugEntry of slugs ?? []) {
      if (!slugEntry.isDirectory() || !SLUG.test(slugEntry.name)) continue;
      const slug = slugEntry.name;
      const names = listing(join(this.projects, slug));
      if (names === undefined) {
        failed.add(slug);
        continue;
      }
      for (const entry of names) {
        const id = entry.name.slice(0, -'.jsonl'.length);
        if (!entry.isFile() || !entry.name.endsWith('.jsonl') || !SESSION_ID.test(id)) continue;
        const transcript = join(this.projects, slug, entry.name);
        const stat = statOf(transcript); // A live store: it can vanish.
        if (stat === undefined) continue;
        met.push({ id, slug, transcript, mtimeMs: stat.mtimeMs });
      }
    }
    const found = newestCopies(met)
      .map((session) => this.discover(session, now, windowMs))
      .filter((one) => one !== undefined);
    this.failed = failed;
    this.linked = linkedFolders(this.projects, slugs ?? []);
    this.any = met.length > 0 || failed.size > 0 || this.linked.length > 0;
    this.unknown = this.unknownNow;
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
    const stat = spool === undefined ? undefined : statOf(spool);
    const prompts = spool === undefined || stat === undefined ? [] : this.standing(id, spool, stat, now);
    let recency = main;
    let agents = 0;
    // A held session past the slack is listed too, so its agents and spool count for it as for any (run #71).
    if (now - main < windowMs + DISCOVERY_SLACK_MS || prompts.length > 0) {
      const listed = listing(join(folder, 'subagents'));
      if (listed === undefined) this.unknownNow.add(id);
      for (const entry of listed ?? []) {
        if (!entry.isFile() || !AGENT_FILE.test(entry.name)) continue;
        agents += 1;
        const stat = statOf(join(folder, 'subagents', entry.name));
        if (stat !== undefined && stat.mtimeMs > recency) recency = stat.mtimeMs;
      }
      if (stat !== undefined && stat.mtimeMs > recency) recency = stat.mtimeMs;
    }
    const inWindow = now - recency < windowMs;
    if (!inWindow && prompts.length === 0) return undefined;
    // A prompt stands as a candidate while its asker has written nothing since (D149).
    const candidates = prompts.filter((p) => {
      const asker = statOf(p.agent === null ? transcript : join(folder, 'subagents', `agent-${p.agent}.jsonl`));
      return asker !== undefined && p.t > asker.mtimeMs;
    });
    const shallow = this.shallowOf(transcript);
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
      candidates,
      spool,
    };
  }

  /** The screen's prompts judged now: within the hold, with no `SessionEnd` after, and not dismissed. A spool untouched
   *  for the hold is not screened. A screen that failed is not cached. */
  private standing(id: string, spool: string, stat: { readonly size: number; readonly mtimeMs: number }, now: number): Prompt[] {
    if (now - stat.mtimeMs >= BLOCKED_HOLD_MS) return [];
    let cached = this.screened.get(id);
    if (cached === undefined || cached.size !== stat.size || cached.mtimeMs !== stat.mtimeMs) {
      const read = screen(spool, now);
      if (read === undefined) {
        // Not cached, so the next run screens it again; meanwhile what was known stands, and with nothing known the
        // session is unknown this run, not gone (run #72).
        if (cached === undefined) this.unknownNow.add(id);
      } else {
        cached = { size: stat.size, mtimeMs: stat.mtimeMs, prompts: read };
        this.screened.set(id, cached);
      }
    }
    const dismissed = this.dismissed.get(id);
    return (cached?.prompts ?? []).filter((p) => now - p.t < BLOCKED_HOLD_MS && !dismissed?.has(key(p)));
  }

  private shallowOf(transcript: string): Shallow {
    const known = this.shallow.get(transcript);
    if (known !== undefined && known.entrypoint !== undefined && known.firstLineAt !== null) return known;
    const stat = statOf(transcript);
    if (known !== undefined && (stat === undefined || stat.size <= known.readSize)) return known;
    const next = readShallow(transcript);
    this.shallow.set(transcript, next);
    return next;
  }
}

function entries(dir: string): Dirent[] {
  return listing(dir) ?? [];
}

/** A folder's entries; empty when it does not exist, undefined when it exists and could not be listed. */
function listing(dir: string): Dirent[] | undefined {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return code === 'ENOENT' || code === 'ENOTDIR' ? [] : undefined;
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
  if (entrypoint !== undefined) return { entrypoint, firstLineAt: firstLineAt ?? (stat.size >= ENTRYPOINT_READ ? stat.birthtimeMs : null), readSize: stat.size };
  if (stat.size >= ENTRYPOINT_READ) return { entrypoint: null, firstLineAt: firstLineAt ?? stat.birthtimeMs, readSize: stat.size };
  return { entrypoint: undefined, firstLineAt, readSize: stat.size };
}

/**
 * The spool read back from its tail (§5.1): every `PermissionRequest` after the last `SessionEnd`, stopping
 * there or at the first prompt older than `BLOCKED_HOLD_MS`, whichever comes first. Oldest first.
 */
function screen(path: string, now: number): Prompt[] | undefined {
  const opened = safeOpen(path);
  if (!opened.ok) return opened.refusal === 'missing' ? [] : undefined;
  const { fd, stat } = opened;
  const prompts: Prompt[] = [];
  try {
    let end = stat.size;
    let carry = '';
    // Inside a line over `LINE_CAP`, read back to its start: what is read of it is dropped, never held or split again
    // (ship run #87, I-2: a 64 MiB newline-free spool held all of it and re-split it at each chunk, 2.9 s).
    let skipping = false;
    while (end > 0) {
      const start = Math.max(0, end - SCREEN_CHUNK);
      const buffer = Buffer.alloc(end - start);
      // A read may take fewer bytes than asked; a file cut since the stat never gives them, and what it held is unknown.
      for (let at = 0; at < buffer.length; ) {
        const took = readSync(fd, buffer, at, buffer.length - at, start + at);
        if (took === 0) return undefined;
        at += took;
      }
      // Each read starts on a character: the bytes that end one cut by the read's start are left to the read before,
      // which then ends with it whole. Decoded in halves, a character became two replacement characters, and the line
      // weighed more bytes than its file holds (ship run #89, I-5). Every byte is still read once.
      let lead = 0;
      if (start > 0) while (lead < 3 && lead < buffer.length - 1 && ((buffer[lead] ?? 0) & 0xc0) === 0x80) lead += 1;
      const lines = buffer.subarray(lead).toString('utf8').split('\n');
      // The last piece runs on into what the later read carried; inside a line over the cap it is more of that line.
      const last = lines.length - 1;
      lines[last] = skipping ? '' : (lines[last] as string) + carry;
      if (last > 0) skipping = false; // A newline in this read is where the long line began.
      // The first piece may be the tail of a line the next read (further back) completes.
      carry = start > 0 ? (lines.shift() as string) : '';
      // The carry is weighed in characters, which is cheap and never more than its bytes, so only a line over the cap
      // is dropped here; each whole line is then weighed in bytes, as `Tail` weighs it (ship run #89, I-5).
      if (carry.length > LINE_CAP) {
        carry = '';
        skipping = true;
      }
      for (const line of lines.reverse()) {
        if (line === '' || line.length > LINE_CAP || Buffer.byteLength(line, 'utf8') > LINE_CAP) continue;
        let doc: unknown;
        try {
          doc = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isDoc(doc) || typeof doc['t_recv'] !== 'number' || !Number.isFinite(doc['t_recv'])) continue;
        // No hook line is later than its file: a time ahead of the spool's mtime (a clock set back since) is clamped.
        const t = Math.min(doc['t_recv'] * 1000, stat.mtimeMs);
        if (doc['event'] === 'SessionEnd') return prompts.reverse();
        if (doc['event'] !== 'PermissionRequest') continue;
        if (now - t >= BLOCKED_HOLD_MS) return prompts.reverse();
        const payload = isDoc(doc['payload']) ? doc['payload'] : {};
        const agent = typeof payload['agent_id'] === 'string' && SESSION_ID.test(payload['agent_id']) ? payload['agent_id'] : null;
        prompts.push({ t, agent, recv: doc['t_recv'] * 1000 });
      }
      end = start + lead;
    }
  } catch {
    return undefined; // Not cached: the next run screens it again.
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
/** A caught-up holder that has held its slot less than this gives it up only to a higher group (DB-118). */
export const MIN_HOLD_MS = 30_000;
/** A row whose pipeline threw is rebuilt at most this often, once its files have grown past their size at the throw (§5.6). */
export const RETRY_MS = 60_000;

/** What a row's pipeline must give: `Pipeline` has it. */
export interface RowPipeline extends Readable {
  readonly caughtUp: boolean;
  /** Its last step could not read the spool, so having no prompt is no answer (ship run #70). */
  readonly spoolRefused: boolean;
  step(budget: number): { readonly more: boolean; readonly changed: boolean; readonly bytes: number };
  /** D151's witness, where the pipeline has one: a person answered a prompt the spool holds none for (DB-34). */
  silent?(nowMs: number, since?: number): boolean;
}

/** What the rows need from outside: building a pipeline, its health, the themes, and discovery. */
export interface RowsOptions {
  readonly discovery: Pick<Discovery, 'run' | 'dismiss' | 'failed' | 'unknown'> & Partial<Pick<Discovery, 'any' | 'linked'>>;
  readonly open: (found: Found) => RowPipeline;
  readonly health: (pipeline: RowPipeline) => ViewHealth;
  readonly titles: Titles;
  /** The window, in ms (`parseSince`). */
  readonly windowMs: number;
  /** Bytes a session's files hold now, for the grown rule (DB-56). Defaults to the main file, the agent files and the spool. */
  readonly sizeOf?: (found: Found) => number;
}

/** One listed session (§3): its shallow values, its pipeline or none, and its last known state. */
export class Row {
  pipeline: RowPipeline | undefined;
  /** When it took its slot. */
  heldSince = 0;
  /** What its pipeline last showed, caught up, when the row gave it up (§0). */
  last: Settled | undefined;
  /** Its files' bytes at its pipeline's last read to the end. */
  readSize: number | undefined;
  /** What it had read when it gave its pipeline up; grown past it, it ranks as needing a read (DB-56). */
  releasedSize: number | undefined;
  grown = false;
  /** The last step returned `more`: read at `POLL_MS` until one returns none (DB-42). */
  more = false;
  /** A step has read to the end since the last discovery: a candidate is judged only then (DB-43). */
  readToEnd = false;
  /** Settled facts taken at one clock, so a sort or a pass reads them once (run #71). */
  memo: { readonly now: number; readonly settled: Settled | undefined } | undefined;
  /** Its pipeline threw (§5.6): its files' bytes then, and when. Rebuilt once they have grown, at most every
   *  `RETRY_MS`, or at once when entered (DB-55). Meanwhile it shows its last known state, marked. */
  failed: { readonly size: number; readonly at: number; readonly cause: string } | undefined;

  constructor(public found: Found) {}

  get caughtUp(): boolean {
    return this.pipeline?.caughtUp === true;
  }

  /** Never read, or grown since it gave its pipeline up: what it shows is not what its files say (DB-56, DB-118). */
  get needsRead(): boolean {
    return this.grown || (this.last === undefined && !this.caughtUp);
  }
}

/**
 * A row's slot group (§5.1), best first: 0 needs you (interactive before headless within it), 1 hold candidate,
 * 2 live or open interactive, 3 live or open headless, 4 ended. Then, within a group, a row that needs a read
 * before one that does not (DB-118). Then a time, smaller first.
 */
type Rank = readonly [group: number, sub: number, read: number, time: number];

/**
 * The listed rows and their pipelines (§3.1, §5.1). `pass` runs discovery every `DEEP_MS` and a deep pass when
 * one is due; the dashboard drives it with its own clock. A row's settled facts are its pipeline's once caught
 * up, otherwise its last known state (§0); every predicate is judged at the clock `pass` is given.
 */
export class Rows {
  private readonly byId = new Map<string, Row>();
  private discoveredAt = -Infinity;
  private deepAt = -Infinity;
  /** The row a view has entered (DB-47, DB-55): never released, never stepped by the deep pass. */
  private inside: Row | undefined;
  /** The entered row's pipeline is the one beyond the 50: it held no slot, or the order took its slot. */
  private extra = false;

  constructor(private readonly options: RowsOptions) {}

  /** A listed row by its session id. */
  row(id: string): Row | undefined {
    return this.byId.get(id);
  }

  /** The row a view has entered, while it is listed or not. */
  get entered(): Row | undefined {
    return this.inside;
  }

  /**
   * Every session listed, and the entered one listed or not: the spools retention keeps (§5.5). Undefined while the
   * last discovery could not list a folder: its sessions are unknown, not gone, and a sweep could take their spools.
   */
  ids(): ReadonlySet<string> | undefined {
    if (this.options.discovery.failed.size > 0) return undefined;
    const ids = new Set(this.byId.keys());
    if (this.inside !== undefined) ids.add(this.inside.found.id);
    return ids;
  }

  /**
   * A view enters a row (§5.1 Entering, DB-47, DB-55): a slot it holds is kept, and a row without one holds a pipeline
   * beyond the 50. A failed row is rebuilt at once. Gives the pipeline, or undefined when building it threw (the row is
   * marked failed again).
   */
  enter(id: string, now: number): RowPipeline | undefined {
    const row = this.byId.get(id);
    if (row === undefined) return undefined;
    // Entered already: nothing changes, and the pipeline beyond the 50 stays the one beyond (run #74).
    if (this.inside === row && row.pipeline !== undefined) return row.pipeline;
    if (this.inside !== undefined && this.inside !== row) this.leave(now);
    if (row.failed !== undefined) {
      row.failed = undefined;
      row.pipeline = undefined;
    }
    this.extra = row.pipeline === undefined;
    if (row.pipeline === undefined && !this.open(row, now)) {
      this.extra = false;
      return undefined;
    }
    this.inside = row;
    return row.pipeline;
  }

  /**
   * The view leaves (§5.1 Entering, DB-55): a pipeline held beyond the 50 joins the order, and the lowest holder by
   * plain order gives a slot up, which may be the row just left, past DB-51's protection, so the table returns to 50.
   */
  leave(now: number): void {
    const row = this.inside;
    const extra = this.extra;
    this.inside = undefined;
    this.extra = false;
    if (row === undefined) return;
    // The deep pass skipped it while entered (run #74): caught up, its pipeline has read its files, so it ranks by its
    // settled facts, not as grown. What it has read is left to the next deep step's before-read size, so a write
    // between the view's last step and leaving still counts as unread if it is released first (run #75).
    if (row.pipeline !== undefined && row.pipeline.caughtUp) {
      row.grown = false;
      row.memo = undefined;
    }
    if (!extra || row.pipeline === undefined) return;
    const held = this.rows(now).filter((r) => r.pipeline !== undefined);
    if (held.length > DEEP_ROWS) this.release(held[held.length - 1] as Row, now);
  }

  /**
   * A row's pipeline threw (§5.6): it is dropped, and the row shows its last known state marked failed, in its state
   * group, until its files grow past what they hold now. A pipeline given up before it caught up leaves no state of
   * its own (DB-29). The entered row is the view's to leave.
   */
  fail(row: Row, now: number, cause: unknown = undefined): void {
    row.failed = { size: this.sizeOf(row.found), at: now, cause: causeOf(cause) };
    row.pipeline = undefined;
    row.more = false;
    row.readToEnd = false;
    row.memo = undefined;
    if (row === this.inside) this.extra = false;
  }

  /** Builds a row's pipeline; a build that throws marks it failed (§5.6). */
  private open(row: Row, now: number): boolean {
    try {
      row.pipeline = this.options.open(row.found);
    } catch (error) {
      this.fail(row, now, error);
      return false;
    }
    row.heldSince = now;
    row.more = false;
    row.memo = undefined;
    return true;
  }

  /** The listed rows, best first by the slot order. Each row's rank is taken once per call. */
  rows(now: number): Row[] {
    const ranks = new Map([...this.byId.values()].map((row) => [row, this.rank(row, now)] as const));
    return [...ranks.keys()].sort((a, b) => compare(ranks.get(a) as Rank, ranks.get(b) as Rank) || a.found.id.localeCompare(b.found.id));
  }

  /** A row's settled facts at `now`: its pipeline's once caught up, as they stand even mid-backlog, else its last
   *  known state. Taken once per clock: a step or a release clears it. */
  settled(row: Row, now: number): Settled | undefined {
    if (row.memo !== undefined && row.memo.now === now) return row.memo.settled;
    const { pipeline } = row;
    let settled: Settled | undefined;
    try {
      settled = pipeline !== undefined && pipeline.caughtUp ? settle(pipeline, this.options.health(pipeline), this.options.titles, now, row.found.firstLineAt) : row.last;
    } catch (error) {
      // One session's facts that will not settle fail that row, never the dashboard (§5.6, DB-120, run #74): a sort, a
      // draw or another view's count reaches this for every row. It shows its last known state, marked.
      this.fail(row, now, error);
      settled = row.last;
    }
    row.memo = { now, settled };
    return settled;
  }

  /** One tick: discovery every `DEEP_MS`, and a deep pass every `POLL_MS` while any pipeline is behind, else every
   *  `DEEP_MS`. A clock that stepped back makes both due at once, never late by the step (run #71). */
  pass(now: number): { readonly changed: boolean } {
    let changed = false;
    // A slot held from a time the clock has stepped back past counts from now, so MIN_HOLD_MS protects it for at most
    // its own length after the step, not the step's (run #72).
    if (now < this.discoveredAt || now < this.deepAt) for (const row of this.byId.values()) row.heldSince = Math.min(row.heldSince, now);
    if (now < this.discoveredAt || now - this.discoveredAt >= DEEP_MS) {
      changed = this.discover(now) || changed;
      this.discoveredAt = now;
    }
    const behind = [...this.byId.values()].some((row) => row !== this.inside && row.pipeline !== undefined && (!row.caughtUp || row.more));
    if (now < this.deepAt || now - this.deepAt >= (behind ? POLL_MS : DEEP_MS)) {
      changed = this.deep(now) || changed;
      this.deepAt = now;
    }
    return { changed };
  }

  /**
   * Lists what discovery finds and the rows it vouches for, drops the rest, marks grown rows and fills the slots.
   * A row past the window stays while it is a hold candidate not yet judged, or while its settled facts ask and a
   * prompt of the screen's list stands (§5.1). A row under a folder that could not be listed is kept as it was.
   */
  private discover(now: number): boolean {
    const found = this.options.discovery.run(now, this.options.windowMs);
    const { failed, unknown } = this.options.discovery;
    const seen = new Map(found.map((f) => [f.id, f]));
    let changed = false;
    for (const one of found) {
      // The entered row is never listed twice: dropped while entered, it comes back as itself (run #74).
      const held = this.byId.get(one.id) ?? (this.inside?.found.id === one.id ? this.inside : undefined);
      if (held !== undefined && held.found.transcript !== one.transcript) {
        // Another copy of the session is the newest now (ship run #79). The row you are in, and one whose folder could not
        // be read this run, keep the copy they have; any other starts over, since its pipeline reads the old file.
        if (held === this.inside || failed.has(held.found.slug)) continue;
        this.byId.delete(one.id);
      }
      let row = held?.found.transcript === one.transcript ? held : undefined;
      if (row !== undefined && !this.byId.has(one.id)) {
        this.byId.set(one.id, row);
        changed = true;
      } else if (row === undefined) {
        row = new Row(one);
        this.byId.set(one.id, row);
        changed = true;
      } else if (row.found.recency !== one.recency || row.found.inWindow !== one.inWindow || row.found.prompts.length !== one.prompts.length || row.found.candidates.length !== one.candidates.length) {
        changed = true;
      }
      row.found = one;
      row.readToEnd = false;
      if (row.pipeline === undefined && row.releasedSize !== undefined && this.sizeOf(one) > row.releasedSize) row.grown = true;
      // A failed row is rebuilt once its files grow past their size at the throw, at most every RETRY_MS (§5.6).
      if (row.failed !== undefined && (now < row.failed.at || now - row.failed.at >= RETRY_MS) && this.sizeOf(one) > row.failed.size) row.failed = undefined;
    }
    for (const [id, row] of this.byId) {
      // Unread this run: kept as it was, but not forever: a folder that stays unreadable lets its rows go once they are
      // older than the window and the hold together (run #72).
      const unread = (failed.has('') || failed.has(row.found.slug) || unknown.has(id)) && now - row.found.recency < this.options.windowMs + BLOCKED_HOLD_MS;
      // The entered row stays listed while discovery still finds it, window or not: a second Row would build a second
      // pipeline for the session you are in (run #74). Files that vanish take it off the list (§5.6).
      if (unread || (seen.has(id) && (row === this.inside || this.listed(row, now)))) continue;
      // Off the list, the entered row holds no slot: its pipeline is the one beyond the 50 until it leaves (run #75).
      if (row === this.inside) this.extra = true;
      this.byId.delete(id);
      changed = true;
    }
    this.fill(now);
    return changed;
  }

  /**
   * A hold candidate: a prompt newer than its asker's file, or, for a row with no settled facts, any prompt of the
   * screen's list (DB-123): its asker's file can be written while the prompt stands, and only a read can tell.
   */
  private candidate(row: Row): boolean {
    const { found } = row;
    return found.candidates.length > 0 || (found.prompts.length > 0 && row.last === undefined && !row.caughtUp);
  }

  /** In the window, a hold candidate, or held: settled facts that ask, with a prompt of the screen's list standing. */
  private listed(row: Row, now: number): boolean {
    const { found } = row;
    if (found.inWindow || this.candidate(row)) return true;
    if (found.prompts.length === 0) return false;
    // A failed row cannot confirm or dismiss its prompts: held while they stand, counted in `n unknown` (§5.6, run #75).
    if (row.failed !== undefined) return true;
    const settled = this.settled(row, now);
    if (row.failed !== undefined) return true;
    return settled !== undefined && asking(settled.needs);
  }

  private sizeOf(found: Found): number {
    if (this.options.sizeOf !== undefined) return this.options.sizeOf(found);
    const folder = found.transcript.slice(0, -'.jsonl'.length);
    let total = statOf(found.transcript)?.size ?? 0;
    for (const entry of entries(join(folder, 'subagents'))) if (AGENT_FILE.test(entry.name)) total += statOf(join(folder, 'subagents', entry.name))?.size ?? 0;
    if (found.spool !== undefined) total += statOf(found.spool)?.size ?? 0;
    return total;
  }

  /**
   * Slots by one order, the last first (§5.1, DB-38, DB-51, DB-118): a row takes a slot when one is free, or when it
   * ranks above the lowest holder, which gives it up. A holder not yet caught up, or one that has held its slot for
   * less than `MIN_HOLD_MS`, gives it up only to a higher group.
   */
  private fill(now: number): void {
    const order = this.rows(now);
    // The entered row's pipeline beyond the 50 holds no slot (DB-55).
    const slotted = (r: Row) => r.pipeline !== undefined && !(r === this.inside && this.extra);
    let holders = order.filter(slotted).length;
    // The order is taken once; a row released here ranks as needing a read at once, and would otherwise take the next
    // holder's slot in the same fill (run #72).
    const released = new Set<Row>();
    for (const row of order) {
      if (row.pipeline !== undefined || released.has(row) || row.failed !== undefined) continue;
      if (holders >= DEEP_ROWS) {
        const held = order.filter(slotted);
        const lowest = held[held.length - 1] as Row;
        const mine = this.rank(row, now);
        const theirs = this.rank(lowest, now);
        if (compare(mine, theirs) >= 0) break; // Rows come best first: none after this one ranks higher.
        const settledIn = lowest.caughtUp && now - lowest.heldSince >= MIN_HOLD_MS;
        if (!settledIn && mine[0] >= theirs[0]) break;
        // The entered row is never released: the slot the order takes from it, its pipeline becomes the one beyond.
        if (lowest === this.inside) this.extra = true;
        else {
          this.release(lowest, now);
          released.add(lowest);
        }
        holders -= 1;
      }
      if (this.open(row, now)) holders += 1;
    }
  }

  /**
   * A row gives its pipeline up, keeping its last known state: the pipeline's when caught up, else the one before
   * (DB-29, DB-45). What it had read is what its files held at its last read to the end, so bytes written since,
   * or a backlog it had not read, leave it grown (run #71); one given up before it caught up keeps its grown mark.
   */
  private release(row: Row, now: number): void {
    if (row.caughtUp) {
      row.last = this.settled(row, now);
      row.releasedSize = row.readSize ?? this.sizeOf(row.found);
      row.grown = row.more || this.sizeOf(row.found) > row.releasedSize;
    }
    row.pipeline = undefined;
    row.more = false;
    row.memo = undefined;
  }

  /**
   * One deep pass (§3.1, DB-31, DB-54): at most `READ_BUDGET`, in two halves. Rows not yet caught up read first, in
   * slot order, up to half; caught-up rows read up to `WARM_STEP` each, in the same order, from what is left; then
   * rows not yet caught up read on from any remainder. Then each candidate read to the end is judged.
   */
  private deep(now: number): boolean {
    const order = this.rows(now).filter((row) => row.pipeline !== undefined && row !== this.inside);
    const cold = order.filter((row) => !row.caughtUp);
    const warm = order.filter((row) => row.caughtUp);
    let left = READ_BUDGET;
    let changed = false;
    const step = (row: Row, budget: number) => {
      if (budget <= 0 || row.pipeline === undefined) return;
      // Sized before the read: a write landing during it counts as unread, so the error falls toward one more read (run #72).
      const before = this.sizeOf(row.found);
      let result: ReturnType<RowPipeline['step']>;
      try {
        result = row.pipeline.step(budget);
      } catch (error) {
        // A throwing step must not escape the pass (DB-120): the row is marked, and the others read on.
        this.fail(row, now, error);
        changed = true;
        return;
      }
      left -= result.bytes;
      row.more = result.more;
      row.memo = undefined;
      if (!result.more) {
        // A spool that could not be read shows no prompt, which would read as one answered (ship run #70).
        row.readToEnd = !row.pipeline.spoolRefused;
        row.readSize = before;
      }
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
    for (const row of order) changed = this.judge(row, now) || changed;
    return changed;
  }

  /**
   * A row with prompts on the screen's list, once its pipeline has read to the end after the screen, is confirmed or
   * its prompts dismissed (DB-43, DB-49): a session whose facts do not ask has none standing.
   */
  private judge(row: Row, now: number): boolean {
    if (row.found.prompts.length === 0 || !row.caughtUp || !row.readToEnd) return false;
    const settled = this.settled(row, now);
    // Facts that would not settle are no verdict: a failed row's prompts are never dismissed on them (run #75).
    if (row.failed !== undefined) return false;
    if (settled !== undefined && asking(settled.needs)) return false; // Confirmed: held while a prompt of its list stands.
    // A dismissal that cannot be stored is no fault of the session's read (run #74): its prompts stay, judged again.
    try {
      this.options.discovery.dismiss(row.found.id, row.found.prompts);
    } catch {
      return false;
    }
    row.found = { ...row.found, prompts: [], candidates: [] };
    return true;
  }

  /** A row's place in the slot order (§5.1): by its settled facts; a row never read, or grown since release, by recency. */
  private rank(row: Row, now: number): Rank {
    const { found } = row;
    const headless = found.headless ? 1 : 0;
    const read = row.needsRead ? 0 : 1;
    const facts = row.grown ? undefined : this.settled(row, now);
    if (facts !== undefined && (asking(facts.needs) || stalled(facts.needs))) return [0, headless, 0, -found.recency];
    const judged = row.caughtUp && row.readToEnd;
    if (this.candidate(row) && !judged) return [1, 0, read, -found.recency];
    if (facts !== undefined && facts.needs.ended !== null) return [4, 0, read, -facts.needs.ended.t];
    return [2 + headless, 0, read, -found.recency];
  }
}

/** What a throw was, kept on the failed row so `⚠ failed to read` can be diagnosed (run #74). */
const CAUSE_CAP = 200;
function causeOf(error: unknown): string {
  return clean(error instanceof Error ? `${error.name}: ${error.message}` : String(error), CAUSE_CAP);
}

function compare(a: Rank, b: Rank): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3];
}

// --- The list's rows (dashboard §5.1): a row's settled facts as the list stage draws them ------------------------

/** What a row's pipeline cannot say of itself: it threw (§5.6), or a session hook fault says a BLOCKED may be lost (DB-34). */
export interface RowFaults {
  readonly failed: boolean;
  readonly hookFault: string | null;
  /** The entered grid threw while the read was sound (Alex 2026-12-09): marked beside the lead, facts kept. */
  readonly viewFailed?: boolean;
}

/** A turn's end still waiting for its turn-end line past `TURN_LINE_GRACE_MS`. */
export const turnLineOverdue = (endDueAt: number | null, now: number): boolean => endDueAt !== null && now - endDueAt > TURN_LINE_GRACE_MS;
const blockAge = (now: number, t: number) => age(Math.max(0, Math.floor((now - t) / 1000))) as string;
const oldest = (times: readonly number[]) => times.reduce<number | null>((least, t) => (least === null || t < least ? t : least), null);

/**
 * A row as the list draws it, at `now`, the dashboard's clock (§0): its state by its settled facts, or by recency
 * when it has none, so a counting row is never asking, your turn or stalled (DB-29, DB-52); a failed row needs you
 * never (§5.6). Ages are formatted here, so the list stage reads no clock: the row's in `sessions`' form, a prompt's,
 * a stall's and a turn's in D147's.
 */
export function listRowOf(row: Row, settled: Settled | undefined, now: number, faults: RowFaults): ListRow {
  const { found } = row;
  const needs = settled?.needs;
  const byRecency: ListState = now - found.recency < LIVE_MS ? 'live' : 'open';
  let state: ListState = byRecency;
  if (needs !== undefined && needs.ended !== null) state = 'ended';
  else if (needs !== undefined && !faults.failed) {
    if (asking(needs)) state = 'asking';
    else if (stalled(needs)) state = 'stalled';
    else if (yourTurn(needs, now)) state = 'your-turn';
  }
  const ago = (t: number | null) => (t === null ? null : blockAge(now, t));
  const prompt = needs === undefined ? null : newestPrompt(needs);
  return {
    id: found.id,
    title: settled?.title ?? null,
    slug: found.slug,
    headless: found.headless,
    state,
    settled: settled !== undefined,
    // Somewhere that writes no turn-end line, a Claude Code that stopped writing it (ship run #74), or a reply stopped with `esc` (ship run #83).
    // And a turn's end whose turn-end line is long overdue: the line renamed, said while the session waits (lens run #90).
    turnUnseen: !found.headless && ((typeof found.entrypoint === 'string' && found.entrypoint !== 'cli' && (needs?.turn.endedAt ?? null) === null) || needs?.turn.endLost === true || needs?.turn.interrupted === true || turnLineOverdue(needs?.turn.endDueAt ?? null, now)),
    stale: settled !== undefined && !row.caughtUp,
    failed: faults.failed,
    hookFault: faults.hookFault,
    viewFailed: faults.viewFailed === true,
    recency: found.recency,
    firstLineAt: found.firstLineAt,
    endedAt: needs?.ended?.t ?? null,
    promptAt: prompt,
    ages: {
      row: sessionAge(now - found.recency),
      ended: needs?.ended === null || needs === undefined ? null : sessionAge(now - needs.ended.t),
      mainBlocked: ago(oldest(needs?.mainPrompts ?? [])),
      agentBlocked: ago(oldest(needs?.agentPrompts.flat() ?? [])),
      stalled: ago(oldest(needs?.stalls ?? [])),
      turn: ago(needs?.turn.endedAt ?? null),
      prompt: ago(prompt),
    },
    stalls: needs?.stalls.length ?? 0,
    error: settled?.error ?? false,
    counts: settled === undefined ? null : { running: settled.running, finished: settled.finished },
    agents: found.agents,
    spend: settled?.spend ?? null,
    door: settled?.door ?? null,
  };
}
