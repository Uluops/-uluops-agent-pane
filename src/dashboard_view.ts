// The dashboard's list, header and list key (dashboard spec §5.1, §5.2, §5.3), a pure stage: rows in, lines and
// their spans out. Every value comes in settled: states, times and ages already taken at the dashboard's clock
// (DA-4 "given precomputed ages and clock forms"), so this reads no clock. A time here only orders; an age is
// drawn as given. Every string a row carries passes `clean` before it is measured.
import { cells } from '@uluops/agent-pane-theme/width';
import { fit, fitNotice, fitTail } from './cells.js';
import type { FindingsState } from './project.js';
import { clean } from './sanitize.js';
import type { HeaderMark, HeaderSpan } from './style.js';
import { INFO, LABEL_CELLS, LABEL_FLOOR, noticeRank, type ViewNotice } from './view_line.js';
import { COUNT_WORDS, CUT, LIST_WORDS as W } from '@uluops/agent-pane-theme/words';
import { LIST_MARKS } from './words.js';

/** Rows the list shows before `+n older`: `sessions`' `SESSIONS_SHOWN` (`sessions.ts`), which a stage cannot import (DB-71). */
export const LIST_SHOWN = 20;
/** The fleet strip's glyphs before `+n` (DB-86). */
export const STRIP_MAX = 20;
/** Rows of the second zone the height rule keeps when it decides whether door lines show (DB-83). */
export const REST_MIN = 3;
/** The terminal width from which door lines take their long words (DB-101): the tier is the width, not what fits. */
export const WIDE = 120;
/** The title column: the cursor (2), the mark and a space (2), the id and a space (9). Door lines indent to it. */
export const INDENT = 13;
/** The cursor's stops that are not sessions. A session id never holds `:` (`SESSION_ID`). */
export const HEADLESS_STOP = ':headless';
export const FOLD_STOP = ':fold';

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
 * The door line's facts as values (DB-80, DB-87, DB-101, DB-105, DB-106): this stage words them. An asking row's
 * hold no totals: `back` and `last` are null whenever the row asks.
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

/** The six groups, top to bottom (DB-67): the first two are the waiting zone (DB-76). */
export type ListState = 'asking' | 'your-turn' | 'stalled' | 'live' | 'open' | 'ended';
export const GROUPS: readonly ListState[] = ['asking', 'your-turn', 'stalled', 'live', 'open', 'ended'];
const WAITING: readonly ListState[] = ['asking', 'your-turn'];

/** One listed session, as the list draws it. `state` is decided by its settled facts at the dashboard's clock, or by
 *  recency when it has none (§5.1); the ages are formatted at that clock. */
export interface ListRow {
  readonly id: string;
  /** The pipeline's `aiTitle`, cleaned and capped (DB-11), or null: then the slug names it. */
  readonly title: string | null;
  readonly slug: string;
  readonly headless: boolean;
  readonly state: ListState;
  /** It has settled facts; without them it reads `counting` (§0). */
  readonly settled: boolean;
  /** It runs where Claude Code writes no turn-end line (the desktop app, VS Code, Remote Control) and has shown none,
   *  so it can't read `›`. The terminal's own sessions, `cli`, write one after every turn. */
  readonly turnUnseen: boolean;
  /** Its settled facts are a released row's last known state: a sum over it reads `~` (DB-58). */
  readonly stale: boolean;
  /** Its pipeline threw: `⚠ failed to read` (§5.6). */
  readonly failed: boolean;
  /** A session hook fault saying a BLOCKED may be lost, as its notice text (DB-34), or null. */
  readonly hookFault: string | null;
  /** The entered grid threw drawing or on a key while its read was sound (Alex 2026-12-09): the row keeps its facts
   *  and its place, so the header vouches for it, and `⚠ view failed` is drawn beside whatever leads its attention. */
  readonly viewFailed: boolean;
  /** Times, for order only: recency, the first line, the standing end, the newest standing prompt. */
  readonly recency: number;
  readonly firstLineAt: number | null;
  readonly endedAt: number | null;
  readonly promptAt: number | null;
  /** Ages, formatted: since recency (`sessions`' form), since the end, the oldest main and agent prompts, the oldest
   *  stall, since the turn-end line, and the newest standing prompt (the header's, D147's form). */
  readonly ages: {
    readonly row: string;
    readonly ended: string | null;
    readonly mainBlocked: string | null;
    readonly agentBlocked: string | null;
    readonly stalled: string | null;
    readonly turn: string | null;
    readonly prompt: string | null;
  };
  /** Agents whose active signals include `stalled`. */
  readonly stalls: number;
  /** Some agent's active signals include `error` (DB-119). */
  readonly error: boolean;
  readonly counts: { readonly running: number; readonly finished: number } | null;
  /** Agent files found at discovery: `n agents` while counting. */
  readonly agents: number;
  readonly spend: Spend | null;
  readonly door: DoorFacts | null;
}

/** What the dashboard knows when it has no row to list. */
export interface EmptyList {
  /** A session exists outside the window. */
  readonly older: boolean;
  /** The window, in ms. */
  readonly windowMs: number;
  /** `h` would install the hooks: the header drops its offer on a narrow terminal, the list doesn't. */
  readonly offer: boolean;
  /** `CLAUDE_CONFIG_DIR` names a folder that is not there, which is why there are none. */
  readonly configGone?: boolean;
}

const DAY_MS = 86_400_000;

/** An empty waiting zone where a waiting prompt would not show: the verdict `nothing waiting` is not the list's to give. */
export const PROMPTS_UNSEEN = "can't see who is asking: hooks are off";

/** The same where the hooks may run or may not: changed since install, or settings that can't be read (ship run #74). */
export const PROMPTS_UNSURE = 'nobody seen asking · the hooks may be missing some';

/** The same where a session listed has not moved since the settings last changed: a question it asked before the hooks went
 *  in was never recorded (ship run #75). */
export const PROMPTS_EARLIER = 'nobody seen asking · one from before the hooks went in would not show';

/** The same with project folders whose sessions are not read: refused, or behind a link (ship run #79). */
export const foldersUnread = (n: number): string => `nobody seen asking · ${n} project folder${n === 1 ? '' : 's'} not read: agent-pane sessions`;

/** The same over `n` sessions the header counts `unknown`: not read yet, failed, or a hook fault (ship run #75). */
export const promptsUnknown = (n: number): string => `nobody seen asking · ${n} session${n === 1 ? '' : 's'} unknown`;

/** The same where a session listed can't show `›`: it runs somewhere that writes no turn-end line (ship run #70), or the line is gone. */
export const TURNS_UNSEEN = "nobody asking · some sessions here can't show your turn";

/** An empty list's offer of `h`: drawn when a narrow header drops its own. `h` acts on either (`Surround.drew`). */
export const LIST_HOOKS_OFFER = 'h installs the hooks that show a session asking you';

/** An empty list's lines: what is so, then what to do about it. */
export function emptyLines(since: string, empty: EmptyList | undefined): string[] {
  const none = `no sessions in the last ${clean(since)}`;
  if (empty === undefined) return [none];
  // No offer with it: there is no folder to install hooks into.
  if (empty.configGone === true) return ['CLAUDE_CONFIG_DIR names a folder that does not exist', 'check it, or start claude with it set'];
  const said = empty.older
    ? [none, empty.windowMs < DAY_MS ? 'agent-pane --since 1d looks further back' : 'a longer --since looks further back']
    : ['no Claude Code sessions yet', 'start claude in another terminal and it shows here'];
  return empty.offer ? [...said, LIST_HOOKS_OFFER] : said;
}

/** What the list draws besides its rows. */
export interface ListView {
  readonly rows: readonly ListRow[];
  /** The window as typed, `1h` (D308). */
  readonly since: string;
  /** No hook can record a prompt, so an empty waiting zone says that, not `nothing waiting` (review run #57, A2). */
  readonly promptsUnseen?: boolean;
  /** A hook may be missing prompts, so an empty waiting zone says so. */
  readonly promptsUnsure?: boolean;
  /** Project folders discovery did not read. */
  readonly foldersUnread?: number;
  /** A session listed, not ended, that last moved before the hooks went in. */
  readonly promptsEarlier?: boolean;
  /** A session listed, not ended, that can't show `›` (`ListRow.turnUnseen`). */
  readonly turnsUnseen?: boolean;
  /** What an empty list says next (PC-5). Absent, only that nothing is in the window. */
  readonly empty?: EmptyList;
  /** The machine-wide hook notices, with the view line's kinds (DB-34). */
  readonly notices: readonly ViewNotice[];
  /** Which notice the slot shows, as the view line's `turn`. */
  readonly turn?: number;
  /** The clock's forms, widest first (`2026-12-07 08:54`, `08:54`). */
  readonly clock?: readonly string[];
  /** A session id, `HEADLESS_STOP` or `FOLD_STOP`; null or a stop not drawn puts no `▸`. */
  readonly cursor: string | null;
  readonly headlessOpen: boolean;
  readonly foldOpen: boolean;
  /** The `?` key is open: the list's key replaces the rows. */
  readonly key: boolean;
  /** The first body line shown; the stage keeps the cursor in view and returns what it used. */
  readonly scroll: number;
}

/** Lines are the cells' text with no cut: at very narrow widths a row can run past `cols`, and `composeList` cuts it
 *  there, with its spans (§5.1 Narrowing: "a line still too long is cut at the width"). */
export interface ListFrame {
  readonly lines: readonly string[];
  readonly spans: readonly (readonly HeaderSpan[])[];
  /** The cursor's stops in display order: session rows, the headless row and the fold, never a rule or a door line. */
  readonly stops: readonly string[];
  readonly scroll: number;
  /** Listed sessions drawn as no row of their own, by the stop that holds them: `FOLD_STOP` behind the shut fold,
   *  `HEADLESS_STOP` inside the shut headless row. DA-5 lands a cursor or an entered session there (DB-98); an id in
   *  neither `stops` nor here was cut by the cap or has left the list. */
  readonly holders: ReadonlyMap<string, string>;
  /** The notices drawn whole: the header's, and the empty list's offer. What `h` may act on (`Surround.drew`). */
  readonly said: readonly string[];
}

// --- Units: what takes a place in the list -------------------------------------------------------------

type Unit =
  | { readonly kind: 'row'; readonly row: ListRow; readonly expanded: boolean }
  | { readonly kind: 'headless'; readonly rows: readonly ListRow[] }
  | { readonly kind: 'fold'; readonly rows: readonly ListRow[]; readonly tucked: readonly ListRow[] };

const BOLD: HeaderMark = { emphasis: 'bold' };
const MUTED: HeaderMark = { emphasis: 'muted' };
const ATTENTION: HeaderMark = { state: 'attention' };
const rank = (state: ListState) => GROUPS.indexOf(state);
const worst = (rows: readonly ListRow[]): ListState => GROUPS[Math.min(...rows.map((r) => rank(r.state)))] as ListState;
const faulty = (row: ListRow) => row.failed || row.hookFault !== null;
/** The header counts it `unknown`. */
const unvouched = (row: ListRow) => !row.settled || faulty(row);
const newest = (rows: readonly ListRow[]) => Math.max(...rows.map((r) => r.firstLineAt ?? -Infinity));

function stateOf(unit: Unit): ListState {
  return unit.kind === 'row' ? unit.row.state : unit.kind === 'headless' ? worst(unit.rows) : 'ended';
}

function stopOf(unit: Unit): string {
  return unit.kind === 'row' ? unit.row.id : unit.kind === 'headless' ? HEADLESS_STOP : FOLD_STOP;
}

/**
 * Every unit in display order (§5.1): the six groups; within one, newest first-line time first. The headless row sits
 * in the group of its worst state, by its newest session (DB-97); expanded headless rows sit by their own (DB-107).
 * Ended interactive rows fold, fault rows apart and just above the fold line (DB-85, DB-98). The fold holds interactive
 * sessions only: its line, count and sums are theirs. An expanded ended headless session is drawn inside the open fold
 * and hidden behind a shut one (DB-113), never counted in it (run #73); with no interactive row ended there is no fold,
 * and it sits in the ended group as any expanded row does (DB-107).
 */
function units(view: ListView): Unit[] {
  const headless = view.rows.filter((r) => r.headless);
  const loose: Unit[] = [];
  const folded: ListRow[] = [];
  const tucked: ListRow[] = [];
  const consider = (row: ListRow, expanded: boolean) => {
    if (row.state === 'ended' && !faulty(row)) (expanded ? tucked : folded).push(row);
    else loose.push({ kind: 'row', row, expanded });
  };
  for (const row of view.rows) if (!row.headless) consider(row, false);
  if (headless.length > 0) {
    loose.push({ kind: 'headless', rows: headless });
    if (view.headlessOpen) for (const row of headless) consider(row, true);
  }
  if (folded.length === 0) for (const row of tucked) loose.push({ kind: 'row', row, expanded: true });
  const time = (u: Unit) => (u.kind === 'row' ? (u.row.firstLineAt ?? -Infinity) : u.kind === 'headless' ? newest(u.rows) : -Infinity);
  loose.sort((a, b) => rank(stateOf(a)) - rank(stateOf(b)) || time(b) - time(a) || stopOf(a).localeCompare(stopOf(b)));
  if (folded.length === 0) return loose;
  const order = (a: ListRow, b: ListRow) => (b.firstLineAt ?? -Infinity) - (a.firstLineAt ?? -Infinity) || a.id.localeCompare(b.id);
  const inside = [...folded].sort(order);
  const under = [...tucked].sort(order);
  const open = view.foldOpen ? [...inside.map((row): Unit => ({ kind: 'row', row, expanded: false })), ...under.map((row): Unit => ({ kind: 'row', row, expanded: true }))] : [];
  return [...loose, { kind: 'fold', rows: inside, tucked: under }, ...open];
}

/** The cap's protection (DB-71, DB-113): asking, then your turn, then stalled, then failed and hook-fault rows, ended
 *  ones included, since they stay outside the fold so `n unknown` points at rows you can see (DB-69, DB-98); an expanded
 *  headless row, the fold and the fold's rows are not protected. */
function protection(unit: Unit): number {
  if (unit.kind === 'fold' || (unit.kind === 'row' && (unit.expanded || (unit.row.state === 'ended' && !faulty(unit.row))))) return 4;
  const rows = unit.kind === 'row' ? [unit.row] : unit.rows;
  const at = ['asking', 'your-turn', 'stalled'].indexOf(worst(rows));
  return at >= 0 ? at : rows.some(faulty) ? 3 : 4;
}

/** Sessions a unit left out stands for: a shut fold or a folded headless row hides its sessions in one line. */
function sessions(unit: Unit, view: ListView): number {
  if (unit.kind === 'row') return 1;
  if (unit.kind === 'headless') return view.headlessOpen ? 0 : unit.rows.length;
  return view.foldOpen ? 0 : unit.rows.length + unit.tucked.length;
}

/** The units the cap keeps, in display order, and the sessions left out (§5.1 Cap). */
function capped(all: readonly Unit[], view: ListView): { readonly shown: readonly Unit[]; readonly older: number } {
  const chosen = new Set(
    all
      .map((unit, at) => ({ unit, at }))
      .sort((a, b) => protection(a.unit) - protection(b.unit) || a.at - b.at)
      .slice(0, LIST_SHOWN)
      .map(({ unit }) => unit),
  );
  const older = all.filter((u) => !chosen.has(u)).reduce((sum, u) => sum + sessions(u, view), 0);
  return { shown: all.filter((u) => chosen.has(u)), older };
}

// --- A row's cells ---------------------------------------------------------------------------------------

interface Cell {
  readonly text: string;
  readonly spans: readonly HeaderSpan[];
}

const plain = (text: string): Cell => ({ text, spans: [] });
const marked = (text: string, mark: HeaderMark): Cell => ({ text, spans: text === '' ? [] : [{ at: 0, cells: cells(text), mark }] });

function markOf(state: ListState): string {
  return state === 'asking' ? LIST_MARKS.asking : state === 'stalled' ? LIST_MARKS.stalled : state === 'your-turn' ? LIST_MARKS.yourTurn : state === 'live' ? LIST_MARKS.live : ' ';
}

/** The attention cell (DB-21, DB-78, DB-79): the worst need, your turn, a hook fault, a muted error, or at work; a
 *  grid that threw is marked beside it, need or not (Alex 2026-12-09, run #75). */
function attention(row: ListRow): Cell {
  const lead = leadOf(row);
  if (!row.viewFailed) return lead;
  const mark = `⚠ ${W.viewFailed}`;
  return lead.text === '' ? plain(mark) : { text: `${lead.text} · ${mark}`, spans: lead.spans };
}

function leadOf(row: ListRow): Cell {
  const { ages } = row;
  if (row.failed) return plain(`⚠ ${W.failed}`);
  if (!row.settled) return plain(W.counting);
  if (row.state === 'asking' && ages.mainBlocked !== null) {
    const cell = `${LIST_MARKS.asking} BLOCKED ${ages.mainBlocked}`;
    return { text: `main ${cell}`, spans: [{ at: 5, cells: cells(cell), mark: ATTENTION }] };
  }
  if (row.state === 'asking' && ages.agentBlocked !== null) return marked(`${LIST_MARKS.asking} BLOCKED ${ages.agentBlocked}`, ATTENTION);
  if (row.state === 'stalled') return plain(`${LIST_MARKS.stalled} ${row.stalls} ${W.stalled}${ages.stalled === null ? '' : ` ${ages.stalled}`}`);
  if (row.state === 'your-turn') return plain(`${LIST_MARKS.yourTurn} ${W.yourTurn}${ages.turn === null ? '' : ` ${ages.turn}`}`);
  if (row.hookFault !== null) return plain(`⚠ ${clean(row.hookFault)}`);
  if (row.error) return marked(`✖ ${W.error}`, MUTED);
  const working = row.door?.working.count ?? 0;
  if (row.state !== 'live' || working === 0) return plain('');
  const title = row.door?.newest ?? null;
  if (title === null) return plain(`${working} ${W.working}`);
  return plain(`${clean(title)}${working > 1 ? ` +${working - 1}` : ''} ${W.working}`);
}

/** Tokens as the list draws them (§5.1, DB-1): `88k`, `412k`, `1.5M`. Whole thousands, since the row is a glance and the
 *  grid's meter (`apply_layout.ts` `count`) carries the decimal. 999,500 and up would round to `1000k`: it is `1.0M`. */
export function tokens(value: number): string {
  if (value < 1000) return String(value);
  if (value < 999_500) return `${Math.round(value / 1000)}k`;
  return `${(value / 1_000_000).toFixed(1)}M`;
}

/** A sum is short when some of its sessions have no settled facts or show a last known state (DB-58): its counts and
 *  spend read `~`. A row's own spend reads `~` only for an estimated meter (§5.1 Spend), as do a sum's. */
const short = (rows: readonly ListRow[]) => rows.some((r) => !r.settled || r.stale);
const estimated = (rows: readonly ListRow[]) => rows.some((r) => r.spend?.estimated === true);

/** @param unit The headless row or the fold, whatever its size: a one-session sum is still a sum (run #73). */
function spendOf(rows: readonly ListRow[], unit: boolean): string {
  const known = rows.filter((r) => r.settled && r.spend !== null);
  if (known.length === 0) return W.counting;
  const spends = known.map((r) => r.spend as Spend);
  if (!spends.some((s) => s.available)) return `— ${W.agentTok}`;
  const total = spends.reduce((sum, s) => sum + (s.available ? s.total : 0), 0);
  return `${estimated(rows) || (unit && short(rows)) ? '~' : ''}${tokens(total)} ${W.agentTok}`;
}

interface Counts {
  readonly running: string;
  readonly finished: string | null;
}

function countsOf(rows: readonly ListRow[], unit: boolean): Counts {
  const known = rows.filter((r) => r.settled && r.counts !== null);
  if (known.length === 0) return { running: `${rows.reduce((sum, r) => sum + r.agents, 0)} ${W.agents}`, finished: null };
  const mark = unit && short(rows) ? '~' : '';
  const sum = (key: 'running' | 'finished') => known.reduce((s, r) => s + (r.counts as NonNullable<ListRow['counts']>)[key], 0);
  return { running: `${mark}${sum('running')}`, finished: `${mark}${sum('finished')}` };
}

/** The identity text (DB-11): a title cut from its end; a slug cut keeping its tail within the view line's label room,
 *  gone below its floor (D294, D310). */
function identity(row: ListRow, cols: number): { readonly text: string; readonly tail: boolean } {
  if (row.title !== null && row.title !== '') return { text: clean(row.title), tail: false };
  const slug = clean(row.slug);
  const room = Math.min(LABEL_CELLS, Math.floor(cols / 4));
  return { text: cells(slug) <= room ? slug : room < LABEL_FLOOR ? '' : fitTail(slug, room), tail: true };
}

interface Drawn {
  readonly unit: Unit;
  readonly mark: string;
  readonly id: string;
  readonly name: { readonly text: string; readonly tail: boolean };
  readonly attention: Cell;
  readonly counts: Counts;
  readonly spend: string;
  /** Blank on a waiting row (DB-90). */
  readonly age: string;
  readonly muted: boolean;
}

function drawn(unit: Unit, view: ListView, cols: number): Drawn {
  if (unit.kind === 'row') {
    const { row } = unit;
    return {
      unit,
      mark: markOf(row.state),
      id: row.id.slice(0, 8),
      name: identity(row, cols),
      attention: attention(row),
      counts: countsOf([row], false),
      spend: spendOf([row], false),
      age: WAITING.includes(row.state) ? '' : row.ages.row,
      muted: row.state === 'ended',
    };
  }
  const { rows } = unit;
  if (unit.kind === 'headless') {
    const state = worst(rows);
    const needy = state === 'asking' || state === 'stalled' ? rows.find((r) => r.state === state && !r.failed) : undefined;
    const lead = needy ?? rows.find((r) => r.failed);
    const age = [...rows].sort((a, b) => b.recency - a.recency)[0] as ListRow;
    return {
      unit,
      mark: markOf(state),
      id: '',
      name: { text: `${rows.length} ${W.headless}`, tail: false },
      attention: lead === undefined ? plain('') : attention(lead),
      counts: countsOf(rows, true),
      spend: spendOf(rows, true),
      age: WAITING.includes(state) ? '' : age.ages.row,
      muted: state === 'ended',
    };
  }
  const last = [...rows].sort((a, b) => (b.endedAt ?? -Infinity) - (a.endedAt ?? -Infinity))[0] as ListRow;
  return {
    unit,
    mark: ' ',
    id: '',
    name: { text: `${view.foldOpen ? LIST_MARKS.foldOpen : LIST_MARKS.foldShut} ${rows.length} ${W.ended}`, tail: false },
    attention: plain(''),
    counts: countsOf(rows, true),
    spend: spendOf(rows, true),
    age: last.ages.ended ?? last.ages.row,
    muted: true,
  };
}

interface Columns {
  readonly title: number;
  readonly attention: number;
  /** The numbers' widths, so `n running · n finished` aligns; `finished` 0 once the finished count has given way. */
  readonly running: number;
  readonly finished: number;
  /** The counts cell, `n agents` included. */
  readonly counts: number;
  readonly spend: number;
  readonly age: number;
}

const pad = (text: string, width: number) => text + ' '.repeat(Math.max(0, width - cells(text)));

/**
 * The columns and what the width keeps (§5.1 Narrowing): spend gives way first, then the finished count, then the
 * title down to the label floor, then the age. The mark, the id and the attention cell go last: a line still too
 * long is cut at the width.
 */
function columns(rows: readonly Drawn[], cols: number): Columns {
  const widest = (f: (d: Drawn) => string) => Math.max(0, ...rows.map((d) => cells(f(d))));
  const numeric = rows.filter((d) => d.counts.finished !== null);
  const want = {
    title: widest((d) => d.name.text),
    attention: widest((d) => d.attention.text),
    running: Math.max(0, ...numeric.map((d) => cells(d.counts.running))),
    finished: Math.max(0, ...numeric.map((d) => cells(d.counts.finished ?? ''))),
    spend: widest((d) => d.spend),
    age: widest((d) => d.age),
  };
  const agents = Math.max(0, ...rows.filter((d) => d.counts.finished === null).map((d) => cells(d.counts.running)));
  // `n running` is 8 cells past its number, ` · n finished` 12 past its own.
  const countsWidth = (finished: boolean) => Math.max(agents, numeric.length === 0 ? 0 : want.running + 8 + (finished ? 12 + want.finished : 0));
  const steps = [
    { spend: true, finished: true, age: true },
    { spend: false, finished: true, age: true },
    { spend: false, finished: false, age: true },
    { spend: false, finished: false, age: false },
  ];
  for (const [at, step] of steps.entries()) {
    const rest = INDENT + 2 + want.attention + 2 + countsWidth(step.finished) + (step.spend ? 3 + want.spend : 0) + (step.age && want.age > 0 ? 3 + want.age : 0);
    const title = at < 2 ? want.title : Math.min(want.title, Math.max(LABEL_FLOOR, cols - rest));
    if (rest + title <= cols || at === steps.length - 1) {
      return { ...want, title, finished: step.finished ? want.finished : 0, counts: countsWidth(step.finished), spend: step.spend ? want.spend : 0, age: step.age ? want.age : 0 };
    }
  }
  throw new Error('unreachable: the last narrowing step always returns');
}

function lineOf(d: Drawn, c: Columns, cursor: boolean): Cell {
  const name = cells(d.name.text) <= c.title ? d.name.text : d.name.tail ? fitTail(d.name.text, c.title) : fit(d.name.text, c.title);
  const head = `${cursor ? '▸' : ' '} ${d.mark} ${pad(d.id, 8)} ${pad(name, c.title)}  `;
  const at = cells(head);
  const finished = d.counts.finished;
  const count =
    finished === null
      ? d.counts.running
      : `${d.counts.running.padStart(c.running)} running${c.finished > 0 ? ` · ${finished.padStart(c.finished)} finished` : ''}`;
  let text = head + pad(d.attention.text, c.attention) + '  ' + pad(count, c.counts);
  if (c.spend > 0) text += '   ' + pad(d.spend, c.spend);
  if (c.age > 0) text += '   ' + d.age.padStart(c.age);
  text = text.trimEnd();
  const spans: HeaderSpan[] = d.muted ? [{ at: 2, cells: cells(text) - 2, mark: MUTED }] : [];
  // A muted row's own state marks stay muted; an unmuted row's attention spans sit where its cell starts.
  if (!d.muted) for (const span of d.attention.spans) spans.push({ ...span, at: span.at + at });
  return { text, spans };
}

// --- The door line (§5.1, DB-101) --------------------------------------------------------------------------

/** Who asks, long and short (§5.1's table). */
function asker(asks: DoorFacts['asks'], long: boolean): string {
  const one = asks.agent === null ? `1 agent` : clean(asks.agent);
  const main = long ? W.mainThread : 'main';
  if (asks.main && asks.agents === 0) return `${main} ${W.asks}`;
  if (asks.main) return `${main} ${long ? 'and' : '+'} ${asks.agents === 1 ? one : `${asks.agents} agents`} ${W.ask}`;
  return asks.agents === 1 ? `${one} ${W.asks}` : `${asks.agents} agents ${W.ask}`;
}

/** Who is working: every kept title (long), or the first and `+n` (short, and DB-84's second cut). */
function workers(working: DoorFacts['working'], all: boolean): string {
  const titles = working.titles.map((t) => clean(t));
  if (working.count === 0) return W.nothingWorking;
  if (titles.length === 0) return `${working.count} ${W.working}`;
  if (all) return `${W.working}: ${titles.join(', ')}${working.count > titles.length ? ` +${working.count - titles.length}` : ''}`;
  return `${titles[0] as string}${working.count > 1 ? ` +${working.count - 1}` : ''} ${W.working}`;
}

/** The findings of what came back (DB-92, DB-106, DB-112): a sum that leaves an agent out, or holds a cut count, is a
 *  floor; none counted reads `not counted`, or `pending` when every uncounted agent is pending. */
function sum(back: Back): string {
  if (back.known === 0) return back.unavailable === 0 ? COUNT_WORDS.pending : COUNT_WORDS.uncounted;
  return `${back.reported}${back.pending + back.unavailable > 0 || back.cut ? '+' : ''} ${COUNT_WORDS.reported}`;
}

/** The last agent's own word, the grid's; null while pending, or when the sum already says it (DB-106, DB-112). */
function word(back: Back, findings: Findings): string | null {
  if (findings.state === 'pending' || back.count === 1 || back.known === 0) return null;
  if (findings.state === 'unavailable') return COUNT_WORDS.uncounted;
  return `${findings.count}${findings.cut ? '+' : ''} ${COUNT_WORDS.reported}`;
}

/** A line cut at its end with `…`, never between a `+` and its number (DB-84), and never on a `+` standing alone,
 *  which reads as a cut count (`main +…`, run #73). */
function cutLine(text: string, room: number): string {
  if (cells(text) <= room) return text;
  const shown = fit(text, room);
  let kept = shown.slice(0, -CUT.length);
  const next = text.slice(kept.length);
  const start = kept.lastIndexOf(' ') + 1;
  const token = kept.slice(start) + next.slice(0, Math.max(0, next.search(/\s|$/)));
  if (!next.startsWith(' ') && token.includes('+')) kept = kept.slice(0, start);
  kept = kept.trimEnd();
  if (kept.endsWith('+')) kept = kept.slice(0, kept.lastIndexOf(' ') + 1).trimEnd();
  return `${kept}${CUT}`;
}

/** A caller's index as a whole number: NaN, an infinity or a negative reads as 0, so a bad value draws, never blanks. */
const whole = (n: number | undefined) => (n !== undefined && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * A waiting row's door line (§5.1, DB-101): its parts in priority order, long words at `WIDE` columns and up, short
 * below; then, longer than its room, cut by DB-84's order: the last agent's word, the working titles beyond the
 * first, the findings, then the line from its end. Null when the row draws none (DB-96).
 */
export function doorLine(row: ListRow, cols: number): string | null {
  if (!WAITING.includes(row.state)) return null;
  if (!row.settled || row.door === null) return W.counting;
  const long = cols >= WIDE;
  const room = cols - INDENT;
  const { door } = row;
  const tries: string[] = [];
  if (row.state === 'asking') {
    for (const all of long ? [true, false] : [false]) tries.push(`${asker(door.asks, long)} · ${workers(door.working, all)}`);
  } else {
    const { back, last } = door;
    if (back === null || back.count === 0) return null;
    const lead = `${long ? `${W.turnOver} · ` : ''}${back.count} ${W.back}${long ? ` ${W.sincePrompt}` : ''}`;
    const title = last === null || last.title === null ? null : clean(last.title);
    const own = last === null ? null : word(back, last.findings);
    const tail = (withWord: boolean) => (title === null ? '' : ` · ${W.last}: ${title}${withWord && own !== null ? `, ${own}` : ''}`);
    tries.push(`${lead}, ${sum(back)}${tail(true)}`, `${lead}, ${sum(back)}${tail(false)}`, `${lead}${tail(false)}`);
  }
  return tries.find((t) => cells(t) <= room) ?? cutLine(tries[tries.length - 1] as string, room);
}

// --- The header (§5.2) -------------------------------------------------------------------------------------

/** The keys, long then short (DB-28, DB-103). */
const LIST_KEYS = ['   ↑↓ ⏎ ? key  q quit', '   ⏎ ? q'];
const CLOCK_GAP = 3;
/** Below this an information notice that would be cut is left out: a few of its words say nothing. */
const INFO_FLOOR = 16;

/** A strip glyph (DB-86, DB-95, DB-107): asking first, since the header counts it; then a fault, since a failed row never
 *  asks (§5.6) and `n unknown` counts it; then the row's state, the headless row's worst. */
function glyph(rows: readonly ListRow[]): { readonly text: string; readonly mark: HeaderMark | null } {
  if (rows.some((r) => r.state === 'asking' && !r.failed)) return { text: LIST_MARKS.asking, mark: ATTENTION };
  if (rows.some(faulty)) return { text: LIST_MARKS.fault, mark: null };
  const state = worst(rows);
  if (state === 'stalled') return { text: LIST_MARKS.stalled, mark: null };
  if (state === 'your-turn') return { text: LIST_MARKS.yourTurn, mark: null };
  if (state === 'live') return { text: LIST_MARKS.live, mark: null };
  return { text: LIST_MARKS.open, mark: MUTED };
}

interface Piece {
  readonly text: string;
  readonly mark: HeaderMark | null;
}

/**
 * The header row (§5.2): title, window and `n unknown`, the asking count and the newest prompt's age, `n your turn`,
 * the hook notice, the fleet strip, the keys and the clock. Narrowing (DB-103, DB-117): the keys shorten, then the
 * window, then the clock loses its date, then the strip shortens to `+n` and goes, then `n your turn`, then the title,
 * then the time; the asking part and the faults go last. With a notice, the clock and the keys go before `n your turn` and
 * the title, and an information notice is cut, then left out, before either: at 80 columns a long one had left the header
 * no name and no count (ship run #84). Until PC-5 information went with the title (DB-117), so one of over 40 cells never showed.
 */
/** The header, and its notice when it is drawn whole: known by where it was put, never by its words. */
function header(view: ListView, all: readonly Unit[], cols: number): Cell & { readonly said: string | null } {
  const listed = view.rows;
  const askingRows = listed.filter((r) => r.state === 'asking' && !r.failed);
  const newestPrompt = [...askingRows].sort((a, b) => (b.promptAt ?? -Infinity) - (a.promptAt ?? -Infinity))[0];
  const turns = listed.filter((r) => r.state === 'your-turn' && !r.failed).length;
  const unknown = listed.filter(unvouched).length;
  const strip = all
    .filter((u) => !(u.kind === 'row' && u.expanded) && u.kind !== 'fold' && stateOf(u) !== 'ended')
    .map((u) => glyph(u.kind === 'row' ? [u.row] : u.rows));
  const notes = view.notices.map((n) => ({ ...n, text: clean(n.text) })).sort((a, b) => noticeRank(a) - noticeRank(b));
  const faults = notes.filter((n) => n.kind === undefined || !INFO.includes(n.kind));
  const turning = faults.length > 0 ? faults : notes;
  const at = turning.length === 0 ? 0 : whole(view.turn) % turning.length;
  const shown = turning[at];
  const notice = shown === undefined ? null : `${faults.length > 0 ? '⚠ ' : ''}${shown.text}${turning.length > 1 ? ` (${at + 1}/${turning.length})` : ''}`;
  const given = (view.clock ?? []).filter((c) => c !== '');
  // The forms by meaning, not by index: the widest, then the narrowest (the time alone), then none (DB-103).
  const clocks = [given[0], given[given.length - 1]];

  /** One narrowing step: the keys' form, the long window, the clock's form, the strip's glyphs, `n your turn`, the title, and the most
   *  cells an information notice may take, 0 for none. */
  interface Step {
    readonly keys: number;
    readonly window: boolean;
    readonly form: number;
    readonly strip: number;
    readonly turn: boolean;
    readonly title: boolean;
    readonly info: number;
    /** The most cells a fault may take, cut by `fitNotice`; a fault is otherwise whole (ship run #85, anxiety F1). */
    readonly cut?: number;
  }
  const build = (o: Step): Cell & { readonly said: string | null } => {
    const pieces: Piece[][] = [];
    if (o.title) pieces.push([{ text: 'AGENT PANE', mark: BOLD }]);
    pieces.push([{ text: `${o.window ? 'sessions, ' : ''}last ${clean(view.since)}${unknown > 0 ? ` · ${unknown} ${W.unknown}` : ''}`, mark: null }]);
    if (askingRows.length > 0) {
      const age = newestPrompt?.ages.prompt ?? null;
      pieces.push([{ text: `⚠ ${askingRows.length} ${W.asking}${age === null ? '' : ` · ${age}`}`, mark: ATTENTION }]);
    }
    if (o.turn && turns > 0) pieces.push([{ text: `${turns} ${W.yourTurn}`, mark: null }]);
    let noticeAt = -1;
    const whole = faults.length > 0 || (notice !== null && cells(notice) <= o.info);
    const cut = whole && o.cut !== undefined && notice !== null && cells(notice) > o.cut;
    const drawn = notice === null ? '' : cut ? fitNotice(notice, o.cut as number) : whole ? notice : cutLine(notice, o.info);
    if (notice !== null && (whole || o.info > 0)) noticeAt = pieces.push([{ text: drawn, mark: null }]) - 1;
    let text = ' ';
    const spans: HeaderSpan[] = [];
    const add = (p: Piece) => {
      if (p.mark !== null && p.text !== '') spans.push({ at: cells(text), cells: cells(p.text), mark: p.mark });
      text += p.text;
    };
    let said: string | null = null;
    pieces.forEach((group, i) => {
      if (i > 0) text += ' · ';
      group.forEach(add);
      // Whole when it ends by the edge: a step with more after it is taken only when all of it fits.
      if (i === noticeAt && whole && !cut && shown !== undefined && cells(text) <= cols) said = shown.text;
    });
    if (o.strip > 0 && strip.length > 0) {
      text += '  ';
      const kept = strip.slice(0, Math.min(o.strip, STRIP_MAX));
      kept.forEach((g) => add(g));
      if (strip.length > kept.length) add({ text: `+${strip.length - kept.length}`, mark: null });
    }
    const keys = LIST_KEYS[o.keys] ?? '';
    const clock = clocks[o.form];
    if (clock !== undefined && cells(text + keys) + CLOCK_GAP + cells(clock) <= cols) {
      return { text: text + keys + ' '.repeat(cols - cells(text + keys) - cells(clock)) + clock, spans, said };
    }
    return { text: text + keys, spans, said };
  };
  const full = Math.min(strip.length, STRIP_MAX);
  const steps: Step[] = [];
  const base: Step = { keys: 0, window: true, form: 0, strip: full, turn: true, title: true, info: Infinity };
  steps.push(base, { ...base, keys: 1 }, { ...base, keys: 1, window: false }, { ...base, keys: 1, window: false, form: 1 });
  const narrow: Step = { ...base, keys: 1, window: false, form: 1 };
  for (let n = full - 1; n >= 1; n -= 1) steps.push({ ...narrow, strip: n });
  const flat: Step = { ...narrow, strip: 0 };
  steps.push(flat);
  if (notice !== null) {
    const plain: Step = { ...flat, form: 2, keys: 2 };
    steps.push({ ...flat, form: 2 }, plain);
    const room = cols - cells(build({ ...plain, info: 0 }).text) - cells(' · ');
    if (faults.length > 0) steps.push({ ...plain, turn: false }, { ...plain, turn: false, title: false });
    else if (room >= INFO_FLOOR) steps.push({ ...plain, info: room });
  }
  const quiet: Step = { ...flat, info: 0 };
  const bare: Step = { ...quiet, turn: false, title: false };
  steps.push(quiet, { ...quiet, turn: false }, bare, { ...bare, form: 2 }, { ...bare, form: 2, keys: 2 });
  if (faults.length > 0 && notice !== null) {
    // Last, a fault cut to what the rest leaves it, so that it keeps its command and its counter: whole, it ran past the
    // edge, where the terminal cut both (ship run #85, anxiety F1).
    // Under INFO_FLOOR cells it would be a stub; the whole one then stays last, its start at least on the line.
    const least: Step = { ...bare, form: 2, keys: 2 };
    const room = cols - cells(build({ ...least, cut: 0 }).text);
    if (room >= INFO_FLOOR) steps.push({ ...least, cut: room });
  }
  for (const step of steps) {
    const cell = build(step);
    // A step fits when the clock it asked for is drawn, or it asked for none, and the line is within the width.
    const wantsClock = clocks[step.form] !== undefined;
    if (cells(cell.text) <= cols && (!wantsClock || cell.text.endsWith(clocks[step.form] as string))) return cell;
  }
  return build(steps[steps.length - 1] as Step);
}

// --- The key (§5.3) ----------------------------------------------------------------------------------------

/** The list's key, behind `?` (§5.3): the marks, the count, the words a row and a door line use. */
export const LIST_KEY: readonly string[] = [
  ` ${LIST_MARKS.asking} ${W.asking}: a permission or question for you; ⚠ n ${W.asking} counts these alone`,
  ` ${LIST_MARKS.yourTurn} ${W.yourTurn}: the turn has ended and waits for your next message`,
  ` ${LIST_MARKS.stalled} ${W.stalled}: an agent quiet 10 min; marked, not counted`,
  ` ${LIST_MARKS.live} at work: written in the last 10 min`,
  ` strip: a glyph per row not ended; ${LIST_MARKS.open} open, ${LIST_MARKS.fault} failed or hook fault`,
  ` ${W.counting}: not read yet · ${W.agents}: files found before a read`,
  ` catching up: the entered session is still being read`,
  ` ${W.agentTok}: the agents' tokens, not the main thread's`,
  ` ~ on spend: a meter estimated; on a sum: some sessions unread or not current`,
  ` n ${W.headless}: headless sessions in one row · ⏎ opens it`,
  ` ${LIST_MARKS.foldShut} n ${W.ended}: ended sessions in one line · ⏎ opens it`,
  ` n ${W.unknown}: rows the header cannot vouch for: counting, failed, hook fault`,
  ` ⚠ ${W.viewFailed}: the grid failed to draw; its facts still count · ⏎ retries`,
  ` second lines: ${W.asks}, ${W.working}, ${W.nothingWorking}, ${W.turnOver},`,
  `   ${W.back} ${W.sincePrompt}, ${W.last}`,
  ` findings: 31 ${COUNT_WORDS.reported}, 31+ a floor, ${COUNT_WORDS.pending}, ${COUNT_WORDS.uncounted}`,
  ` ${W.noRoom}: second lines left out; a taller pane shows them`,
];

// --- The frame -----------------------------------------------------------------------------------------------

/** A rule (DB-76, DB-94, DB-109): its words, then `─` to the width. */
function rule(words: string, cols: number, mark: HeaderMark): Cell {
  const head = ` ${words} `;
  const text = head + '─'.repeat(Math.max(0, cols - cells(head)));
  return { text, spans: [{ at: 0, cells: cells(text), mark }] };
}

/** What an empty waiting zone says: `nothing waiting` only where every row that could wait is one the list can vouch for,
 *  and only of its window, since a session quiet for longer may wait too and is no row (ship run #83). */
function quietWords(view: ListView): string {
  const unknown = view.rows.filter((row) => row.state !== 'ended' && unvouched(row)).length;
  if (view.promptsUnseen === true) return PROMPTS_UNSEEN;
  if (view.promptsUnsure === true) return PROMPTS_UNSURE;
  if (unknown > 0) return promptsUnknown(unknown);
  if (view.foldersUnread !== undefined && view.foldersUnread > 0) return foldersUnread(view.foldersUnread);
  if (view.promptsEarlier === true) return PROMPTS_EARLIER;
  return view.turnsUnseen === true ? TURNS_UNSEEN : `${W.nothingWaiting} in the last ${clean(view.since)}`;
}

/**
 * The list screen (§5.1, §5.2): the header on row 0, then the two zones, or the key while `?` is open. Door lines
 * show all, your turn's only, or none, by what fits the height (DB-83, DB-114); the cursor's row is kept in view.
 */
export function listFrame(view: ListView, cols: number, height: number): ListFrame {
  const all = units(view);
  const top = header(view, all, cols);
  const { shown, older } = capped(all, view);
  const stops = shown.map(stopOf);
  const holders = new Map<string, string>();
  for (const u of all) {
    if (u.kind === 'headless' && !view.headlessOpen) for (const r of u.rows) holders.set(r.id, HEADLESS_STOP);
    if (u.kind === 'fold' && !view.foldOpen) for (const r of [...u.rows, ...u.tucked]) holders.set(r.id, FOLD_STOP);
  }
  const body: Cell[] = [];
  // Where the cursor's row sits in the body, recorded as it is pushed (run #73: sniffing text took the fold line for a
  // door line). Its door line needs no keeping: door lines draw only when every waiting row and its door line fit in
  // body lines 1 to height − 3 (the height rule above), so with the cursor's row in view its door line is too.
  let cursorAt = -1;
  const quiet = plain(`${' '.repeat(INDENT)}${quietWords(view)}`);
  if (view.key) {
    body.push(...LIST_KEY.map(plain));
  } else if (view.rows.length === 0) {
    // The rules stay even with nothing listed, so the zones never move (DB-77).
    body.push(rule(W.waiting, cols, MUTED), quiet, rule(W.rest, cols, MUTED));
    body.push(...emptyLines(view.since, view.empty).map((line) => plain(`${' '.repeat(INDENT)}${line}`)));
  } else {
    const waiting = shown.filter((u) => WAITING.includes(stateOf(u)));
    const rest = shown.filter((u) => !WAITING.includes(stateOf(u)));
    const doors = new Map<Unit, string | null>(waiting.flatMap((u) => (u.kind === 'row' ? [[u, doorLine(u.row, cols)] as const] : [])));
    const asks = [...doors].filter(([u, d]) => d !== null && stateOf(u) === 'asking').length;
    const turnsDoor = [...doors].filter(([u, d]) => d !== null && stateOf(u) === 'your-turn').length;
    const base = 1 + 2 + waiting.length + Math.min(REST_MIN, rest.length) + (older > 0 ? 1 : 0);
    const show = base + asks + turnsDoor <= height ? 'all' : base + turnsDoor <= height ? 'your-turn' : 'none';
    const dropped = (show !== 'all' && asks > 0) || (show === 'none' && turnsDoor > 0);
    const cells_ = shown.map((u) => drawn(u, view, cols));
    const cols_ = columns(cells_, cols);
    const words = `${W.waiting}${dropped ? ` · ${W.noRoom}` : ''}`;
    body.push(rule(words, cols, waiting.length > 0 ? BOLD : MUTED));
    if (waiting.length === 0) body.push(quiet);
    for (const d of cells_) {
      if (d.unit === rest[0]) body.push(rule(W.rest, cols, MUTED));
      const mine = stopOf(d.unit) === view.cursor;
      if (mine) cursorAt = body.length;
      body.push(lineOf(d, cols_, mine));
      const door = doors.get(d.unit) ?? null;
      const kind = stateOf(d.unit);
      if (door !== null && (show === 'all' || (show === 'your-turn' && kind === 'your-turn'))) {
        body.push({ text: `${' '.repeat(INDENT)}${door}`, spans: [{ at: INDENT, cells: cells(door), mark: MUTED }] });
      }
    }
    if (rest.length === 0) body.push(rule(W.rest, cols, MUTED));
    if (older > 0) body.push(plain(`${' '.repeat(INDENT)}+${older} ${W.older}`));
  }
  // The cursor's row, and its door line when it draws one, stay in view.
  const room = Math.max(0, height - 1);
  const at = cursorAt;
  let scroll = Math.min(whole(view.scroll), Math.max(0, body.length - room));
  if (at >= 0 && at < scroll) scroll = at;
  if (at >= 0 && at + 1 > scroll + room) scroll = Math.max(0, at + 1 - room);
  const visible = body.slice(scroll, scroll + room);
  const offered = view.rows.length === 0 && !view.key && visible.some((l) => l.text === `${' '.repeat(INDENT)}${LIST_HOOKS_OFFER}` && cells(l.text) <= cols);
  const said = [...(top.said === null || height < 1 ? [] : [top.said]), ...(offered ? [LIST_HOOKS_OFFER] : [])];
  return { lines: [top.text, ...visible.map((l) => l.text)], spans: [top.spans, ...visible.map((l) => l.spans)], stops, scroll, holders, said };
}
