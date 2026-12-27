// The in-session pane's view (main spec §11.1, R3-4): what the plugin holds in `$.state`, to one `frame()`, to
// runs of text the pane draws with `Box`/`Text`. Pure, with no Node in it, so `build:plugin` copies it into the
// plugin and the terminal's tests hold it to R1's own frame, cell by cell.
//
// What R3 draws differently from R1, and why:
//   - Keys (D321). A Claude Code pane never sees a raw key: ↑ ↓ and the page keys arrive as `ui.scroll`, Tab
//     and Enter walk and press its Buttons, a Button's hotkey is one letter or digit, and Escape returns the
//     focus to the prompt. Next, prev, open, close and the grid's key are Buttons on a row under the frame
//     (`buttonsFor`), each folded by `pressOn` against the frame it was drawn with, as R1 folds a key against
//     its last frame. A scroll is folded by `interact` too (`scrollUi`), clamped by what `paint` drew (D82):
//     a render hook cannot write `$.state` and no event tells a handler the body's width, so the clamp
//     travels in the tree itself. While a pane scrolls, the tree is padded below the window by exactly its
//     scroll room (`scrollRoom`), and `ui.scroll` hands back `contentRows − bodyRows`, which is that room.
//   - State marks (D320). `⏸`, `⚠` and `~` are drawn only in the state cell. In an agent's name and task, which
//     the model or meta.json wrote, they are replaced by `NEUTRAL` before the frame is made, and an agent read
//     from its transcript says so in its task, so no agent's text can read as the pane's own mark.
//   - Colour. A cell's style is `styleOf` at `truecolor`, passed as hex: the host reduces hex to its own depth
//     (R3-0) and a named colour would be the host theme's, so §8.8's state table survives as written.
import { append } from './append.js';
import { ARCHETYPES } from './archetypes.js';
import { SHIPPED_THEMES } from './shipped.js';
import { askEvents, type Asks } from './asks.js';
import { heldView, type HeldBody } from './body.js';
import { cells } from '@uluops/agent-pane-theme/width';
import type { Viewport } from './compose.js';
import { DEFAULT_LAYOUT } from './default_layout.js';
import { atEnd, derive, finished } from './derive.js';
import { foldAll, NO_FACTS, type Facts } from './fold.js';
import type { ReportView } from './regions.js';
import { frame, type Frame } from './frame.js';
import { interact, type Action, type Ui } from './interact.js';
import { STOPPED_SOURCES } from './gate.js';
import type { PaneEvent } from './normalize.js';
import type { ViewHealth } from './project.js';
import { clean } from './sanitize.js';
import { cellChar, styleOf, type CellMark } from './style.js';
import { BODY_HEADS } from '@uluops/agent-pane-theme/words';
import type { ViewNotice } from './view_line.js';

/** What stands in for a state glyph in agent text (D320): the mark `clean` already draws for a character it
 *  replaced, so it reads as replaced, never as a state. */
export const NEUTRAL = '�';

/** The pane's state glyphs (§7.5): drawn by the pane alone, in the state cell. */
const STATE_GLYPHS = /[⏸⚠~]/gu;

/** D320: text the model or meta.json wrote, with every state glyph replaced. */
export function neutral(text: string): string {
  return text.replace(STATE_GLYPHS, NEUTRAL);
}

/** The words an agent read from its transcript carries ahead of its task (D316, D320). */
export const CAUGHT_UP = 'from transcript: ';
/** The task of an agent whose transcript was over 4 MiB and not read. */
export const OVER_CAP_TASK = 'over 4 MiB, not read';

/** One agent's kept events (the plugin's `AgentLog`, less its carry, which the view never reads). */
export interface HeldLog {
  readonly carry: unknown;
  readonly events: readonly PaneEvent[];
}

/** One agent read from its transcript (the plugin's `Caught`). */
export interface HeldCaught {
  readonly name: string | null;
  readonly mtimeMs: number;
  readonly over: boolean;
  /** Lines and tool blocks its read left out, and the sources the shape gate stopped, by name. */
  readonly skipped: number;
  readonly lost: number;
  readonly stopped: Readonly<Record<string, string>>;
}

/** What the plugin holds in `$.state`, as the view reads it. A value that could not be read is null. */
export interface Held {
  readonly roster: { readonly ids: readonly string[]; readonly faults: number } | null;
  /** By agent id, and `session` for the session's own events. */
  readonly logs: ReadonlyMap<string, HeldLog>;
  /** The members of `logs` that could not be read, so what they hold is missing from the frame. */
  readonly unread?: readonly string[];
  readonly transcripts: { readonly agents: Readonly<Record<string, HeldCaught>>; readonly refused: number; readonly unread: number } | null;
  /** The bodies held, by agent: only ever the open pane's is read (R3-5). Absent, none was read. Null: not readable. */
  readonly bodies?: ReadonlyMap<string, HeldBody & { /** The report the body is, by id; null or absent, not known. */ readonly report?: string | null }> | null;
  /** The person-asked prompts (R3-5, D319), and how many could not be held. Null: not readable. */
  readonly asks?: (Asks & { readonly lost?: number }) | null;
}

/** Where and when the pane draws. */
export interface Seat {
  readonly session: string;
  readonly label: string;
  readonly now: number;
  /** The body's columns and the rows the frame may take (the body's rows less the button row). */
  readonly viewport: Viewport;
  readonly ui: Ui;
}

/** The view line's label: the launch cwd as Claude Code files the session (`slugOf` in `sessions.ts`, which
 *  has Node in it; a test holds the two equal), as R1's binding labels it. */
export function labelOf(cwd: string): string {
  return clean(cwd.replace(/[^A-Za-z0-9]/g, '-'), 128);
}

/** The rows a pane draws: the canvas's runs less its trailing blank rows, so an inline pane fits its tree. The
 *  canvas is not cut: a blank row under the frame is the room it was given. */
export function shownRows(runs: readonly (readonly Run[])[]): readonly (readonly Run[])[] {
  let end = runs.length;
  while (end > 1 && (runs[end - 1] as readonly Run[]).every((run) => run.text.trim() === '' && run.backgroundColor === undefined)) end -= 1;
  return runs.slice(0, end);
}

/** The member that holds the session's own events (as `adapt` names it). */
export const SESSION_MEMBER = 'session';

/** An `agent_spawned` with D320 applied to its name and task, and the caught-up words added to its task. */
function spawnShown(event: PaneEvent, caught: boolean): PaneEvent {
  if (event.type !== 'agent_spawned') return event;
  const data = event.data;
  const agent = data['agent'];
  const shownAgent =
    agent !== null && typeof agent === 'object' && !Array.isArray(agent)
      ? Object.fromEntries(Object.entries(agent as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? neutral(v) : v]))
      : agent;
  const task = typeof data['task_summary'] === 'string' ? neutral(data['task_summary']) : '';
  return { ...event, data: { ...data, agent: shownAgent, task_summary: caught ? `${CAUGHT_UP}${task}` : task } };
}

/** Every event the view folds, in time order: Adapter A's agents, the caught-up agents, an over-cap agent as a
 *  spawn alone (so it is drawn, `~`), and the session's own. Ties keep the order held (a stable sort). */
export function heldEvents(held: Held): PaneEvent[] {
  const listed = new Set(held.roster?.ids ?? []);
  const caught = held.transcripts?.agents ?? {};
  const ids = [...listed, ...Object.keys(caught).filter((id) => !listed.has(id))];
  const out: PaneEvent[] = [];
  for (const id of ids) {
    const isCaught = !listed.has(id);
    const events = held.logs.get(id)?.events ?? [];
    const over = isCaught && caught[id]?.over === true;
    if (over && events.length === 0) {
      const record = caught[id] as HeldCaught;
      out.push({
        spec: 'agent-pane-event/0.3',
        event_id: `r3-over-${id}`,
        t_ms: record.mtimeMs,
        session_id: '',
        agent_instance_id: id,
        type: 'agent_spawned',
        data: { agent: { name: neutral(record.name ?? 'agent') }, task_summary: `${CAUGHT_UP}${OVER_CAP_TASK}` },
        source: { inferred: true },
      });
      continue;
    }
    for (const event of events) out.push(spawnShown(event, isCaught));
  }
  // Each drawn agent's asks, folded as R1 folds a settings hook's (`asks.ts`): never for an agent not drawn,
  // since an ask alone would make one (`fold` takes a `blocked` for any id).
  const drawn = new Set(ids);
  const asks = held.asks;
  if (asks !== undefined && asks !== null) {
    const shown = Object.fromEntries(Object.entries(asks.agents).filter(([id]) => drawn.has(id)));
    out.push(...askEvents({ ...asks, agents: shown }, ''));
  }
  append(out, held.logs.get(SESSION_MEMBER)?.events ?? []);
  return out.map((event, at) => ({ event, at })).sort((a, b) => a.event.t_ms - b.event.t_ms || a.at - b.at).map(({ event }) => event);
}

/** What the view line says that the frame cannot: counted and not shown. */
export function heldNotices(held: Held): ViewNotice[] {
  if (held.roster === null || held.transcripts === null) return [{ kind: 'source', text: 'agents could not be read' }];
  const t = held.transcripts;
  const over = Object.values(t.agents).filter((c) => c.over).length;
  const unread = (held.unread ?? []).filter((id) => id !== SESSION_MEMBER).length;
  // The terminal's own words, from the same read (ship run #75: the pane said nothing, and drew short totals as exact).
  const read = Object.values(t.agents);
  const stopped = STOPPED_SOURCES.filter(([source]) => read.some((c) => Object.hasOwn(c.stopped, source)));
  const skipped = read.reduce((sum, c) => sum + c.skipped, 0);
  const lost = read.reduce((sum, c) => sum + c.lost, 0);
  return [
    ...(unread > 0 ? [{ kind: 'source', text: `${unread} agent${unread === 1 ? '' : 's'} could not be read` }] : []),
    ...(held.unread?.includes(SESSION_MEMBER) === true ? [{ kind: 'source', text: "the session's end could not be read" }] : []),
    ...(over > 0 ? [{ kind: 'source', text: `${over} over 4 MiB: agent-pane in a shell reads them` }] : []),
    ...stopped.map(([, what]) => ({ kind: 'source' as const, text: `can't ${what} · agent-pane may need an update` })),
    ...(skipped > 0 ? [{ kind: 'skipped', text: `${skipped} transcript line${skipped === 1 ? '' : 's'} skipped` }] : []),
    ...(lost > 0 ? [{ kind: 'skipped', text: `${lost} tool block${lost === 1 ? '' : 's'} lost` }] : []),
    ...(t.refused > 0 ? [{ kind: 'source', text: `${t.refused} transcript file${t.refused === 1 ? '' : 's'} refused` }] : []),
    ...(held.roster.faults > 0 ? [{ kind: 'drift', text: `${held.roster.faults} event${held.roster.faults === 1 ? '' : 's'} not recorded` }] : []),
    ...(t.unread > 0 ? [{ kind: 'skipped', text: `${t.unread} transcript${t.unread === 1 ? '' : 's'} not read yet` }] : []),
    ...askNotices(held),
  ];
}

/** What the asks cannot show. A lost ask, the fault D319 ranks worst, is said in its own words (`N asks lost`),
 *  never folded into `events not recorded` (run #48, P4). A value that could not be read says so. */
function askNotices(held: Held): ViewNotice[] {
  const asks = held.asks;
  if (asks === undefined) return [];
  if (asks === null) return [{ kind: 'source', text: 'asks could not be read' }];
  const lost = (asks.lost ?? 0) + asks.dropped;
  return lost > 0 ? [{ kind: 'source', text: `${lost} ask${lost === 1 ? '' : 's'} lost` }] : [];
}

/** The shell's word on its sources. `hooks` true (R3-5): a person-asked prompt is recorded by the pane's own
 *  `PermissionRequest` hook, so `waited` is a measure it can vouch for (D124). An over-cap agent's tokens are
 *  short, so it prints `~`, and so does one whose read left something out. */
export function heldHealth(held: Held): ViewHealth {
  const short = Object.entries(held.transcripts?.agents ?? {}).filter(
    ([id, c]) => (c.over && (held.logs.get(id)?.events.length ?? 0) === 0) || c.skipped + c.lost > 0 || ['lines', 'tokens', 'tools'].some((source) => Object.hasOwn(c.stopped, source)),
  );
  return { tokens: true, hooks: true, skipped: new Map(short.map(([id]) => [id, 1])), lostBlocks: new Map(), versions: new Map() };
}

/** The open pane's body when nothing is held for it: a live agent's turn ended with no text. */
export const NO_TEXT = 'no report text';
/** The open pane's body when the value holding it could not be read: never `no report text`, which is a claim. */
export const UNREAD_BODY = 'the report could not be read';
/** The open pane's body when its transcript is over the cap: R1 reads it, R3 cannot (`$.fs.read`, 4 MiB). */
export const OVER_CAP_BODY = 'transcript over 4 MiB: agent-pane in a shell reads it';

/**
 * The open pane's body (R3-5), by R1's rule (`tty.ts`'s `bodies`): its report once it has stopped, or for a
 * `stalled` agent with no stop its final text or tail, labelled as read with no stop (D100). A running agent's
 * pane shows none. The body is the one held: a live agent's `turn.complete` text, a caught-up agent's
 * transcript read over `$.fs`; an over-cap transcript says so and names the shell that can read it.
 */
export function heldBodies(held: Held, facts: Facts, open: string | null | undefined, now: number): ReadonlyMap<string, ReportView> {
  const raw = open === undefined || open === null ? undefined : facts.instances.get(open);
  if (open === undefined || open === null || raw === undefined) return new Map();
  const agent = atEnd(raw, facts.ends);
  const stopped = finished(agent.life);
  if (!stopped && derive(agent, now).signal !== 'stalled') return new Map();
  const listed = held.roster?.ids.includes(open) ?? false;
  const caught = held.transcripts?.agents[open];
  if (!listed && caught?.over === true) return new Map([[open, { label: `${BODY_HEADS.unavailable}: ${OVER_CAP_BODY}`, lines: [] }]]);
  if (held.bodies === null) return new Map([[open, { label: `${BODY_HEADS.unavailable}: ${UNREAD_BODY}`, lines: [] }]]);
  const body = held.bodies?.get(open);
  // The body names the report it is: another's, or none where a report was told of, means this one could not be kept.
  const told = agent.report?.ref;
  if (told !== undefined && (body === undefined || (typeof body.report === 'string' && body.report !== told))) {
    return new Map([[open, { label: `${BODY_HEADS.unavailable}: ${UNREAD_BODY}`, lines: [] }]]);
  }
  if (body === undefined) return new Map([[open, { label: `${BODY_HEADS.unavailable}: ${NO_TEXT}`, lines: [] }]]);
  // A stopped agent's fact names its verdict's source, and the body is that source's or says it is not held.
  const asked = stopped ? (agent.report?.source ?? undefined) : undefined;
  return new Map([[open, heldView(body, stopped, asked)]]);
}

/** D327: the package's themes, as R1 loads them from `themes/`. The person's own folder is a later row. */
const SHIPPED_CANDIDATES = SHIPPED_THEMES.map((theme) => ({ source: 'shipped' as const, theme }));

/** The pane's one frame: R1's `frame()` over the held facts, with the terminal's layout and archetypes. */
export function paneFrame(held: Held, seat: Seat): Frame {
  const facts = foldAll(NO_FACTS, heldEvents(held));
  // `keys: false`: the view line's key hints are the terminal's; the pane's keys are its Buttons (D321).
  const status = { session: seat.session, label: seat.label, replaying: false, notices: heldNotices(held), keys: false };
  const looks = { layout: DEFAULT_LAYOUT, themes: SHIPPED_CANDIDATES, archetypes: ARCHETYPES };
  return frame(facts, heldHealth(held), seat.now, seat.viewport, seat.ui, status, looks, heldBodies(held, facts, seat.ui.selected, seat.now));
}

/** One run of text in one style: what a `Text` takes. Colours are hex, never a theme key. */
export interface Run {
  readonly text: string;
  readonly color?: string;
  readonly backgroundColor?: string;
  readonly bold?: true;
}

function styleKey(mark: CellMark | null): string {
  if (mark === null) return '';
  const style = styleOf(mark, 'truecolor');
  return `${style.fg?.truecolor ?? ''}|${style.bg?.truecolor ?? ''}|${style.bold === true ? 'b' : ''}`;
}

function runOf(text: string, mark: CellMark | null): Run {
  // §7.4: every string the pane draws passes `clean`, here at the last step, whatever path it took.
  const shown = clean(text, Number.MAX_SAFE_INTEGER);
  if (mark === null) return { text: shown };
  const style = styleOf(mark, 'truecolor');
  return {
    text: shown,
    ...(style.fg === undefined ? {} : { color: style.fg.truecolor }),
    ...(style.bg === undefined ? {} : { backgroundColor: style.bg.truecolor }),
    ...(style.bold === true ? { bold: true as const } : {}),
  };
}

/** The canvas as rows of runs: neighbouring cells of one style join, and a wide character's right half (`''`)
 *  is its left half's, so a row's runs take exactly the canvas's cells. */
export function runsOf(canvas: Frame['canvas']): Run[][] {
  return canvas.chars.map((chars, y) => {
    const marks = canvas.marks[y] ?? [];
    const runs: Run[] = [];
    let text = '';
    let key: string | null = null;
    let mark: CellMark | null = null;
    for (let x = 0; x < chars.length; x += 1) {
      if (chars[x] === '') continue;
      const here = marks[x] ?? null;
      // A sprite cell's character is read at the depth its colours are (D330's cut-out).
      const char = cellChar(chars[x] as string, here, 'truecolor');
      const hereKey = styleKey(here);
      if (key !== null && hereKey !== key) {
        runs.push(runOf(text, mark));
        text = '';
      }
      if (key === null || hereKey !== key) {
        key = hereKey;
        mark = here;
      }
      text += char;
    }
    if (key !== null) runs.push(runOf(text, mark));
    return runs;
  });
}

/** The cells a row of runs takes. */
export function runCells(runs: readonly Run[]): number {
  return runs.reduce((sum, run) => sum + cells(run.text), 0);
}

/** At most this many moves from one `ui.scroll`: a crowded wheel sums its ticks, and a jump to an end (`by`
 *  of `contentRows`) is a page key's work, not a thousand rows'. */
const MOST_MOVES = 64;

/** A `ui.scroll` as `interact` actions (D321): a move of a page or more is page keys, a smaller one a row each. */
export function scrollActions(by: number, bodyRows: number): Action[] {
  if (!Number.isFinite(by) || by === 0) return [];
  const page = Math.max(2, Math.floor(bodyRows));
  const down = by > 0;
  const size = Math.abs(Math.trunc(by)) || 1;
  if (size >= page) return Array.from({ length: Math.min(MOST_MOVES, Math.floor(size / page)) }, () => (down ? 'page_down' : 'page_up'));
  return Array.from({ length: Math.min(MOST_MOVES, size) }, () => (down ? 'down' : 'up'));
}

/** The open pane's page, as `pressOn` takes it: its height less its two borders, 1 when no pane is open. The
 *  height is set by the rows and the agents alone, never the width (`arrange`, the open branch), so a frame
 *  rebuilt at the body's rows and any width gives the page the person sees. */
export function pageOf(last: Frame): number {
  const open = last.plan.placements.find((p) => p.scroll !== undefined);
  return open === undefined ? 1 : Math.max(1, open.h - 2);
}

/** Lines of the open pane past its page: how far it scrolls (`pressOn`'s last scroll), 0 when none does. */
export function scrollRoom(last: Frame): number {
  const open = last.plan.placements.find((p) => p.scroll !== undefined);
  if (open === undefined) return 0;
  return Math.max(0, (last.painted.get(open.id) ?? 0) - pageOf(last));
}

/** A `ui.scroll` folded by `interact` (D321): its moves (`scrollActions`), with `room` the scroll room the tree's
 *  padding carried back (`contentRows − bodyRows`) and `page` the open pane's. The scroll starts from what can be
 *  drawn, as `pressOn` starts it (D143). */
export function scrollUi(ui: Ui, by: number, bodyRows: number, room: number, page: number): Ui {
  const last = Math.max(0, Math.floor(room));
  const view = { lines: last + Math.max(1, page), page: Math.max(1, page) };
  const start: Ui = { ...ui, scroll: Math.min(ui.scroll ?? 0, last) };
  return scrollActions(by, bodyRows).reduce((at, action) => interact(at, action, [], view), start);
}

/** A Button of the pane's key row: its hotkey, label and what it does. */
export interface KeyButton {
  readonly action: Action;
  readonly hotkey: string;
  readonly label: string;
}

/** Every Button the row can carry, in the order drawn. `n`/`p` for the arrows R1 reads, `o` for Enter, `c` for
 *  Escape (which a pane never sees), `k` for `?` (a hotkey is a letter or a digit). */
const ALL_BUTTONS: readonly KeyButton[] = [
  { action: 'next', hotkey: 'n', label: 'next' },
  { action: 'prev', hotkey: 'p', label: 'prev' },
  { action: 'open', hotkey: 'o', label: 'open' },
  { action: 'close', hotkey: 'c', label: 'close' },
  { action: 'key', hotkey: 'k', label: 'key' },
];

/** The cells a plain Button takes: `n: next`. */
function buttonCells(button: KeyButton): number {
  return cells(`${button.hotkey}: ${button.label}`);
}

/**
 * The Buttons that fit `cols`, one cell apart: open or close, whichever applies, before next and prev (only
 * among two or more agents); the
 * grid's key only when the frame drew strips (it hides a row, D214). Dropped from the end when they do not fit,
 * so the narrowest body (28, VS Code) keeps the three that move and open.
 */
export function buttonsFor(last: Frame, ui: Ui, cols: number, has: (id: string) => boolean): KeyButton[] {
  const opened = ui.selected !== undefined && ui.selected !== null && has(ui.selected);
  const strips = last.plan.heading !== undefined;
  // Next and prev move only among two or more agents: with one or none they would do nothing.
  const moves = last.order.length > 1;
  const wanted = ALL_BUTTONS.filter((b) => (b.action === 'open' ? !opened && last.plan.placements.length > 0 : b.action === 'close' ? opened : b.action === 'key' ? strips : moves));
  const order = [...wanted.filter((b) => b.action === 'open' || b.action === 'close'), ...wanted.filter((b) => b.action !== 'open' && b.action !== 'close')];
  const out: KeyButton[] = [];
  let used = 0;
  for (const button of order) {
    const need = buttonCells(button) + (out.length === 0 ? 0 : 1);
    if (used + need > cols) break;
    out.push(button);
    used += need;
  }
  return out;
}
