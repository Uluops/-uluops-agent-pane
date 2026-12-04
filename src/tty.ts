// The shell for a terminal (pipeline §1.1): the one module that reads the clock, the keyboard and the
// screen. `Follower` holds what a view knows and touches no terminal; `run` drives one. Each key is
// read whole and folded by `interact` against the frame last drawn (U14, D82). Colour is drawn at the depth the CLI read from the environment
// (recorder spec §7.3), and `--plain` does not change it (D251); `none` draws plain text.
import { age } from './apply_layout.js';
import type { Binding, Notice } from './binding.js';
import { clockForms } from './clock.js';
import type { Viewport } from './compose.js';
import { DEFAULT_LAYOUT } from './default_layout.js';
import { atEnd, derive, finished, mainActiveAt, mainBlock, stoppedAt } from './derive.js';
import { blockOf, reportEvents } from './findings.js';
import { foldAll, NO_FACTS, type Facts } from './fold.js';
import { frame, type Frame, type Looks } from './frame.js';
import { Ingest } from './ingest.js';
import type { HookState } from './install.js';
import type { HookFailures } from './spool.js';
import { interact, keys, type Action, type Ui } from './interact.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from './normalize.js';
import type { ReportView } from './paint.js';
import type { ViewHealth } from './project.js';
import { locatorPath, measure, readBody, type BodyRead } from './report.js';
import { BODY_HEADS, SOURCE_WORDS, type Source } from './words.js';
import type { Candidate, Theme } from './resolve.js';
import { statOf } from './safe_open.js';
import { clean, cleanBody } from './sanitize.js';
import { screenRows, type Depth } from './style.js';
import type { ViewNotice } from './view_line.js';

/** Live, a poll a quarter-second apart; replaying, at once while there is more to read. */
export const POLL_MS = 250;
/** The screen draws at most this often while replaying, and at least this often live (§5.3). */
export const DRAW_MS = 1000;

/** A label is cleaned and capped like an agent's name (§8.4.6, D114). */
const LABEL_CAP = 128;

/** The archetype every unthemed agent binds to until the shipped set lands (U20). */
export const ARCHETYPES: ReadonlyMap<unknown, Theme> = new Map([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]);
/** Short, so the counts and `+n off screen` still fit beside it at 80 columns (D132). */
const NO_HOOKS: ViewNotice = { kind: 'hooks', text: 'no hooks' };
/** D112: the bytes a hook runs are not the ones install checked. A fault: it runs outside the sandbox. */
const HOOK_DRIFT: ViewNotice = { kind: 'drift', text: 'hooks changed since install' };
/** D150, D151: the package's pin no longer matches, so the entry doesn't run. A fault: `BLOCKED` is lost. */
const HOOK_REFUSED: ViewNotice = { kind: 'drift', text: 'hooks refused: code changed since install' };
/** D151: a person answered a prompt and the spool holds none for it. A fault, like refused: a `BLOCKED` can be lost. */
const HOOK_SILENT: ViewNotice = { kind: 'drift', text: "hooks silent: a prompt wasn't recorded" };
/** A hook could not record a payload: this session's at any time, or one naming no session since this view
 *  started. A lost `SessionEnd` has no other witness (D216), so the text names the end as well as `BLOCKED`.
 *  It says how long ago the latest was, so a later loss shows as a fresh one, not as the old notice. */
const hookFailed = (ago: string): ViewNotice => ({ kind: 'drift', text: `hooks failed to record ${ago} ago: a BLOCKED or the end may be missing` });
/** D154: an entry in the old format. Information, like `no hooks`: it still runs. */
const HOOK_OUTDATED: ViewNotice = { kind: 'hooks', text: 'hooks outdated: run agent-pane hooks install' };
/** How long the notice slot holds one notice before it turns to the next (D131). */
export const TURN_MS = 4000;

export interface FollowOptions {
  /** The wall clock, read once for the view's start (a parameter for tests). */
  readonly clock?: () => number;
  /** `--label`: the view line's name for the session (D114). Cleaned and capped like a name. */
  readonly label?: string;
  /** `--plain`: voice off, so plain words everywhere (layout spec §6). */
  readonly plain?: boolean;
  /** How many colours to draw with, from `depthOf`. Absent, none. */
  readonly depth?: Depth;
  /** The session's spool (U17). Absent, no hook record is read. */
  readonly spool?: string;
  /** What the install looks like now: read from the signature in settings, never from an empty spool (§5.3). */
  readonly hooks?: { state(): HookState; installedAt?(): number | undefined };
  /** Themes loaded at start (§8.4.2), user ones first in `resolve`'s order. Absent, every agent takes its archetype. */
  readonly themes?: readonly Candidate[];
  /** What loading skipped, already worded (§7.5). */
  readonly themeNotices?: readonly ViewNotice[];
  /** The version label's source (D74). Absent, no pane prints a version. */
  readonly versions?: { poll(): void; versionOf(id: string): string | null };
}

function add(into: Map<string, number>, from: ReadonlyMap<string, number>): void {
  for (const [id, n] of from) into.set(id, (into.get(id) ?? 0) + n);
}

const UNREAD: Readonly<Record<Exclude<BodyRead, { ok: true }>['reason'], string>> = {
  gone: 'transcript gone',
  changed_shape: 'transcript changed shape',
  'source not found': 'source not found',
};

/** The body's label for a source: a tail says it isn't a report (§5.2.5). */
const sourceLabel = (source: Source) => (source === 'transcript_tail' ? `${BODY_HEADS.none}: ${SOURCE_WORDS.transcript_tail}` : SOURCE_WORDS[source]);

/** What a read gives the view (§5.2.5, §7.1): a tail says it isn't a report, and a read with no stop
 *  says so; a read that failed says why, never a blank pane. With a fact (`asked`), the label is the
 *  fact's source, so it says what the verdict's prefix says (recorder spec §6.6); with none, the label
 *  says what was read, and a stopped agent's handback or final text needs none. */
export function viewOf(read: BodyRead, stopped: boolean, asked?: Source): ReportView {
  if (!read.ok) return { label: `${BODY_HEADS.unavailable}: ${UNREAD[read.reason]}`, lines: [] };
  const { source, text } = read.body;
  const label =
    asked !== undefined ? sourceLabel(asked) : !stopped ? `${BODY_HEADS.unstopped}: ${SOURCE_WORDS[source]}` : source === 'transcript_tail' ? sourceLabel(source) : null;
  return { label, lines: cleanBody(text) };
}

export class Follower {
  private readonly ingest: Ingest;
  private carry: Carry = EMPTY_CARRY;
  private facts: Facts = NO_FACTS;
  /** Records `normalize` threw on, per agent: skipped and counted, never fatal (D81). */
  private readonly failed = new Map<string, number>();
  private readonly looks: Looks;
  private readonly label: string;
  private readonly depth: Depth;
  private ui: Ui = {};
  /** The session's own folder: every report resolves under it (§7.1, D101). */
  private readonly folder: string;
  /** How far each agent's file had been read when its report was: read again when it grows (§5.2.5). */
  private readonly readAt = new Map<string, number>();
  /** The open pane's body, kept while its file is unchanged, so a draw a second doesn't reread it. */
  private shown: { readonly id: string; readonly key: string; readonly view: ReportView } | null = null;
  /** The frame last drawn, which a key is read against: what it drew is what the person saw. */
  private last: Frame | null = null;
  private readonly hookWatch: { state(): HookState; installedAt?(): number | undefined; failures?(sessionId: string): HookFailures } | undefined;
  /** Wall time this view started: a machine-wide marker older than it may be another session's, or another day's. */
  private readonly openedAt: number;
  private hookState: HookState = 'none';
  private readonly themeNotices: readonly ViewNotice[];
  private readonly versions: FollowOptions['versions'];

  constructor(
    private readonly binding: Binding,
    private readonly bindNotices: readonly Notice[],
    options: FollowOptions = {},
  ) {
    this.openedAt = (options.clock ?? Date.now)();
    this.ingest = new Ingest(binding, options.spool);
    this.hookWatch = options.hooks;
    this.label = options.label === undefined ? binding.label : clean(options.label, LABEL_CAP);
    this.depth = options.depth ?? 'none';
    this.folder = binding.transcript.slice(0, -'.jsonl'.length);
    this.looks = { layout: options.plain === true ? { ...DEFAULT_LAYOUT, voice: false } : DEFAULT_LAYOUT, themes: options.themes ?? [], archetypes: ARCHETYPES };
    this.themeNotices = options.themeNotices ?? [];
    this.versions = options.versions;
  }

  get replaying(): boolean {
    return this.ingest.replaying;
  }

  /** One poll. `more` says to poll again at once; `changed`, that something arrived. */
  step(): { readonly more: boolean; readonly changed: boolean } {
    if (this.hookWatch !== undefined) this.hookState = this.hookWatch.state();
    this.versions?.poll();
    const { records, more } = this.ingest.poll();
    const events: PaneEvent[] = [];
    for (const record of records) {
      try {
        const next = normalize(record, this.carry);
        this.carry = next.carry;
        events.push(...next.events);
      } catch {
        // The record is what failed, so nothing in it can be trusted to name its agent.
        const named: unknown = 'agent' in record ? record.agent : (record.payload as { agent_id?: unknown } | null)?.agent_id;
        const agent = typeof named === 'string' ? named : 'unknown';
        this.failed.set(agent, (this.failed.get(agent) ?? 0) + 1);
      }
    }
    if (events.length > 0) this.facts = foldAll(this.facts, events);
    // Reports are read once the poll has caught up, so a replay reads each once, not per chunk.
    if (!more) this.readReports();
    return { more, changed: records.length > 0 };
  }

  /** A report is read after a stop has landed, and again if the file grows after it, or if the last read
   *  was refused (D93, §5.2.5). A running agent's text is never read as one. */
  private readReports(): void {
    const sessionId = this.binding.sessionId;
    const events: PaneEvent[] = [];
    for (const [id, raw] of this.facts.instances) {
      if (!finished(atEnd(raw, this.facts.ends).life)) continue;
      const consumed = this.ingest.consumed(id);
      if (consumed === undefined || this.readAt.get(id) === consumed) continue;
      // A report is agent-written: one that breaks its read is counted against its agent, and the
      // others are still read. Unguarded, one bad report ended `follow` on every replay of the session.
      try {
        const locator = `${sessionId}/${id}`;
        const path = locatorPath(this.folder, sessionId, locator);
        const read = path === undefined ? undefined : readBody(path);
        // Marked read once the read reached a verdict about the file. A refused one ('gone') is not a verdict
        // about its content: the next idle poll tries again, where a changed shape is read once per size.
        if (read === undefined || read.ok || read.reason !== 'gone') this.readAt.set(id, consumed);
        // Nothing readable makes no report: findings stay pending, and opening the pane says why.
        if (read === undefined || !read.ok) continue;
        const { source, text, lastMs } = read.body;
        const { bytes, sha256 } = measure(text);
        const t = lastMs ?? stoppedAt(atEnd(raw, this.facts.ends).life) ?? 0;
        const report = { t_ms: t, session_id: sessionId, agent: id, report_id: `${id}-${sha256.slice(0, 12)}`, bytes, sha256, locator, source };
        events.push(...reportEvents(report, blockOf(text)));
      } catch {
        // A throwing report counts once per file size, not once per poll.
        this.readAt.set(id, consumed);
        this.failed.set(id, (this.failed.get(id) ?? 0) + 1);
      }
    }
    if (events.length > 0) this.facts = foldAll(this.facts, events);
  }

  /** The pane that is open: the selected one, or a lone agent, which `arrange` opens by itself. */
  private openId(): string | undefined {
    const selected = this.ui.selected;
    if (selected !== undefined && selected !== null && this.facts.instances.has(selected)) return selected;
    return this.facts.instances.size === 1 ? [...this.facts.instances.keys()][0] : undefined;
  }

  /** The open pane's body: its report once it has stopped, or, for a `stalled` agent with no stop,
   *  its final text or tail, labelled as read with no stop (D100). That is a view, not a fact: it
   *  makes no `report_ready`. A running agent's pane reads nothing. */
  private bodies(now: number): ReadonlyMap<string, ReportView> {
    const id = this.openId();
    const raw = id === undefined ? undefined : this.facts.instances.get(id);
    if (id === undefined || raw === undefined) return new Map();
    const agent = atEnd(raw, this.facts.ends);
    const stopped = finished(agent.life);
    if (!stopped && derive(agent, now).signal !== 'stalled') return new Map();
    const sessionId = this.binding.sessionId;
    const path = locatorPath(this.folder, sessionId, `${sessionId}/${id}`);
    if (path === undefined) return new Map([[id, { label: `${BODY_HEADS.unavailable}: ${UNREAD.gone}`, lines: [] }]]);
    const stat = statOf(path);
    // A stopped agent's fact names the source its verdict came from, and the body is that source's text
    // or says it is gone, never another's (recorder spec §6.6). A fact with no source, and a read with no
    // stop, take the read's own choice and say what it was.
    const asked = stopped ? (agent.report?.source ?? undefined) : undefined;
    const key = `${stopped}:${asked}:${stat?.ino}:${stat?.size}:${stat?.mtimeMs}`;
    if (this.shown?.id !== id || this.shown.key !== key) this.shown = { id, key, view: viewOf(readBody(path, asked), stopped, asked) };
    return new Map([[id, this.shown.view]]);
  }

  health(): ViewHealth {
    const { tokens, skipped, lostBlocks } = this.ingest.health;
    const all = new Map<string, number>();
    for (const part of [skipped, this.facts.skipped, this.failed]) add(all, part);
    // A drifted hook still runs, so its records still say waits; so does one in the old format. A dead one is the same as none.
    const hooks = this.hookState === 'ok' || this.hookState === 'drift' || this.hookState === 'outdated';
    const versions = new Map<string, string>();
    for (const id of this.facts.instances.keys()) {
      const version = this.versions?.versionOf(id) ?? null;
      if (version !== null) versions.set(id, version);
    }
    return { tokens, hooks, skipped: all, lostBlocks, versions };
  }

  /**
   * The latest hook failure this view reports, in wall ms (Q4, Alex 2026-11-20): this session's own,
   * whenever it happened, since the replay draws the history it may have cut short and nobody may have
   * been watching; a machine-wide one only when newer than this view, since it may be another session's.
   */
  private hookFailedAt(): number | undefined {
    const failures = this.hookWatch?.failures?.(this.binding.sessionId);
    if (failures === undefined) return undefined;
    const machine = failures.machine !== undefined && failures.machine >= this.openedAt ? failures.machine : undefined;
    const times = [failures.session, machine].filter((t): t is number => t !== undefined);
    return times.length === 0 ? undefined : Math.max(...times);
  }

  /**
   * `now` is the view's clock (transcript time while replaying); `wallMs` dates a hook's marker. Both are
   * required: a default of `now` aged a marker on transcript time during a replay (ship run #26).
   */
  notices(now: number, wallMs: number): ViewNotice[] {
    const failedAt = this.hookFailedAt();
    const failed = [...this.failed.values()].reduce((sum, n) => sum + n, 0);
    return [
      ...this.bindNotices,
      ...this.themeNotices,
      ...this.ingest.notices(now),
      ...(failed > 0 ? [{ kind: 'skipped', text: `${failed} records failed to read` }] : []),
      // Information, not a fault. Shown whenever no signature is installed, with or without an agent
      // (D151): the hooks speak for the main thread too, since D147.
      ...(this.hookState === 'drift' ? [HOOK_DRIFT] : []),
      ...(this.hookState === 'refused' ? [HOOK_REFUSED] : []),
      ...(this.hookState === 'outdated' ? [HOOK_OUTDATED] : []),
      // A signature proves an install, not a running hook: the person's own answers are the witness (D151).
      ...(this.hookState === 'ok' && this.ingest.silent(now, this.hookWatch?.installedAt?.()) ? [HOOK_SILENT] : []),
      ...(failedAt === undefined ? [] : [hookFailed(age(Math.max(0, Math.floor((wallMs - failedAt) / 1000))) ?? '0s')]),
      ...(this.hookState === 'none' || this.hookState === 'dead' ? [NO_HOOKS] : []),
    ];
  }

  draw(viewport: Viewport, wallMs: number): readonly string[] {
    const now = this.ingest.now(wallMs);
    const since = mainBlock(this.ingest.mainThread);
    const mainBlocked = since === null ? null : age(Math.max(0, Math.floor((now - since) / 1000)));
    const status = { session: this.binding.sessionId, label: this.label, replaying: this.replaying, notices: this.notices(now, wallMs), turn: Math.floor(wallMs / TURN_MS), mainBlocked, mainActive: mainActiveAt(this.ingest.mainThread), clock: clockForms(now) };
    this.last = frame(this.facts, this.health(), now, viewport, this.ui, status, this.looks, this.bodies(now));
    return screenRows(this.last.canvas, this.depth);
  }

  /** A key against the last frame. The grid's cursor walks the panes drawn; an open pane walks every
   *  agent, off-screen ones too, in the list's order, so `→` goes to the row below it (D82, D173), and
   *  scrolls no further than `paint` drew. Before any frame, a key has nothing to act on. */
  press(action: Action): void {
    const last = this.last;
    if (last === null) return;
    const selected = this.ui.selected;
    const opened = selected !== undefined && selected !== null && this.facts.instances.has(selected);
    const drawn = last.plan.placements.map((p) => p.id);
    const ids = opened ? last.order : drawn;
    // Only the open pane, or a lone agent, scrolls: `arrange` gives that placement a scroll.
    const open = last.plan.placements.find((p) => p.scroll !== undefined);
    const lines = open === undefined ? 0 : (last.painted.get(open.id) ?? 0);
    const page = open === undefined ? 1 : Math.max(1, open.h - 2);
    const view = open === undefined ? {} : { lines, page };
    // Lines can shrink under a scroll between frames: start from what is drawn (D143).
    const scroll = Math.min(this.ui.scroll ?? 0, Math.max(0, lines - page));
    // The frame's cursor stands in only for one it didn't draw: keys in one chunk come between draws,
    // and each must start from where the one before it left the cursor.
    const cursor = this.ui.cursor !== undefined && this.ui.cursor !== null && drawn.includes(this.ui.cursor) ? this.ui.cursor : last.cursor;
    this.ui = interact({ ...this.ui, cursor, scroll }, action, ids, view);
  }

  /** What the view has selected and where its cursor is, for tests and the shell. */
  get selection(): Ui {
    return this.ui;
  }
}

export interface Screen {
  readonly isTTY: boolean;
  readonly columns: number;
  readonly rows: number;
  write(text: string): unknown;
  /** A screen that can be left holding part of a frame says so: this writes what it holds, and says
   *  whether all of it is out, some of it went, or the terminal took nothing. A screen without it writes
   *  everything at once. */
  flush?(): Flushed;
  on(event: 'resize', listener: () => void): unknown;
  off(event: 'resize', listener: () => void): unknown;
}

/** What a flush did: all out; some written, more held; nothing written. */
export type Flushed = 'done' | 'moved' | 'stuck';

export interface Keyboard {
  readonly isTTY: boolean;
  setRawMode(raw: boolean): unknown;
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  on(event: 'end' | 'error', listener: () => void): unknown;
  off(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  off(event: 'end' | 'error', listener: () => void): unknown;
  resume(): unknown;
  pause(): unknown;
}

export interface Io {
  readonly screen: Screen;
  readonly keyboard: Keyboard;
  readonly now: () => number;
  readonly later: (run: () => void, ms: number) => { readonly cancel: () => void };
  /** Mouse reporting on, for the wheel (D177). `follow` turns it on unless `--no-mouse`. */
  readonly mouse?: boolean;
}

/** A write error that means the terminal is gone, not that something failed: the view ends as SIGHUP's. */
const GONE = new Set(['EIO', 'ENXIO', 'EBADF']);
export const terminalGone = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && GONE.has((error as { code?: unknown }).code as string);

/**
 * The view's screen, writing through a non-blocking descriptor on the terminal. Measured 2026-11-10 on
 * macOS: once a terminal hangs up (its tmux server killed, its pty closed), the next write to a TTY
 * `process.stdout`, which Node makes synchronous, blocks for good. The event loop stops, so the SIGHUP
 * that does arrive never runs its handler, and the follower outlives its terminal (four were found
 * under launchd holding dead ttys). Through a non-blocking descriptor the same write fails at once
 * with EIO, and the SIGHUP handler runs.
 *
 * A write the terminal can't take yet (EAGAIN) keeps the rest, and `flush` writes it; `run` calls it again
 * a few milliseconds on until it is out. Measured 2026-11-12 in a real terminal: a 2.5 KB frame met
 * EAGAIN in 20 of 20 writes, about 1 KB taken per write, and the terminal drained the rest in under a
 * millisecond. Before, the rest waited for the next draw, a key or the once-a-second tick, and the frame
 * that draw made was dropped: a frame took two or three seconds to finish, and keys showed late, line by
 * line (Alex 2026-11-12). A frame is a whole repaint, so one is never cut mid-sequence: the newest that
 * arrives while one is unfinished waits whole and goes next, and any older one waiting is dropped.
 *
 * The retry waits longer only when a try wrote nothing. Backing off whenever a frame was still held,
 * the first version made a terminal that drains steadily but slower than one frame per try wait 250 ms a
 * chunk while keys came, and fall further behind the longer they came (Alex 2026-11-12, iTerm at 190×40):
 * in a pty read at 1 KB every 5 ms, output ran on 14 s after the last of 300 keys.
 */
export function descriptorScreen(source: Omit<Screen, 'write' | 'flush'>, fd: number, put: (fd: number, bytes: Buffer, at: number) => number): Screen {
  let rest: Buffer | undefined;
  let next: Buffer | undefined;
  const flush = (): Flushed => {
    let moved = false;
    for (;;) {
      while (rest !== undefined && rest.length > 0) {
        let wrote: number;
        try {
          wrote = put(fd, rest, 0);
        } catch (error) {
          if ((error as { code?: unknown }).code === 'EAGAIN') return moved ? 'moved' : 'stuck';
          throw error;
        }
        // A write that took nothing is a terminal that took nothing: said so, rather than tried forever here.
        if (wrote <= 0) return moved ? 'moved' : 'stuck';
        moved = true;
        rest = rest.subarray(wrote);
      }
      rest = next;
      next = undefined;
      if (rest === undefined) return 'done';
    }
  };
  return {
    get isTTY() {
      return source.isTTY;
    },
    get columns() {
      return source.columns;
    },
    get rows() {
      return source.rows;
    },
    on: (event, listener) => source.on(event, listener),
    off: (event, listener) => source.off(event, listener),
    write(text: string) {
      const bytes = Buffer.from(text, 'utf8');
      // The last frame isn't out yet: this one waits whole behind it, in place of any older one waiting.
      if (rest !== undefined && rest.length > 0) next = bytes;
      else rest = bytes;
      return flush() === 'done';
    },
    flush,
  };
}

/** A frame the terminal couldn't take whole is written again this soon. A try that wrote nothing waits
 *  twice as long next time, up to a poll's wait, so a terminal that has stopped reading costs a few wakes
 *  a second; a try that wrote anything starts again from here. */
export const FLUSH_MS = 2;
/** At the end, the terminal is given back even behind a frame it hasn't taken: tried this many times. */
const LEAVE_TRIES = 10_000;

const ENTER = '\u001b[?1049h\u001b[?25l';
const LEAVE = '\u001b[?25h\u001b[?1049l';
/** Mouse reporting, its SGR form (spec D177), so a wheel or trackpad scrolls the open pane. Probed
 *  2026-11-13 in iTerm2 and in tmux with its mouse off and on: this reached the view in all three.
 *  Alternate scroll (`?1007`, the wheel sent as arrow keys) reached it in iTerm2 only; tmux drops it.
 *  Turned off before the main screen comes back, so the shell isn't sent reports after the view. */
const MOUSE_ON = '\u001b[?1000h\u001b[?1006h';
const MOUSE_OFF = '\u001b[?1006l\u001b[?1000l';

/** Begin and end a synchronized update (DEC mode 2026): the terminal holds the frame and shows it whole. */
const SYNC_ON = '\u001b[?2026h';
const SYNC_OFF = '\u001b[?2026l';

/**
 * Draws a frame over the last: home, each row erased and then drawn, and everything from the last row
 * down erased before that row is drawn. Nothing is erased after a row is drawn. A row fills the screen's
 * width (the canvas is `rows x cols`), and after a character lands in the last column the cursor stays
 * on that column until the next one wraps it. An erase sent then (`ESC[K`, `ESC[J`) starts at the cursor
 * in xterm, iTerm2 and Ghostty, so it took the last cell of every row: each pane's right border and
 * corners, and the view line's clock's last digit (Alex 2026-11-30). Terminal.app puts the cursor past
 * the end there, which is why it did not show.
 *
 * The frame goes inside a synchronized update (`ESC[?2026h` to `ESC[?2026l`), which the terminal holds
 * and then shows whole. Without it a terminal can paint between a row's erase and its text: iTerm2 3.7.7
 * showed that blank on a random row, a different one each frame (Alex 2026-12-02). A terminal without
 * the mode ignores both sequences, and a frame cut short by the end of the view is let go by the
 * terminal's own timeout.
 */
export function paintScreen(rows: readonly string[]): string {
  const above = rows.slice(0, -1).map((row) => `\u001b[2K${row}\r\n`).join('');
  return `${SYNC_ON}\u001b[H${above}\u001b[J${rows.at(-1) ?? ''}${SYNC_OFF}`;
}

export interface Running {
  /** Settles with the exit code once the view ends, whatever ended it. */
  readonly done: Promise<number>;
  /** Ends the view: a signal, or a test. The terminal is restored first. */
  readonly stop: (code: number) => void;
  /** What ended it with code 1, for the CLI to print once the screen is back. */
  readonly failure: () => unknown;
}

export function run(io: Io, follower: Follower): Running {
  const { screen, keyboard } = io;
  let lastDraw = Number.NEGATIVE_INFINITY;
  let wasReplaying = true;
  let pending: { cancel: () => void } | undefined;
  let flushing: { cancel: () => void } | undefined;
  let finish: (code: number) => void = () => undefined;
  const done = new Promise<number>((settle) => {
    finish = settle;
  });
  let over = false;
  let failure: unknown;

  /** What the terminal couldn't take is written again shortly, so a frame is out in milliseconds, not at
   *  the next draw (see `descriptorScreen`). Guarded like every draw: a hang-up here ends the view too. */
  const settle = (wait: number) => () => {
    flushing = undefined;
    const did = screen.flush?.();
    if (did === 'moved') flushing = io.later(guarded(settle(FLUSH_MS * 2)), FLUSH_MS);
    if (did === 'stuck') flushing = io.later(guarded(settle(Math.min(wait * 2, POLL_MS))), wait);
  };
  const draw = () => {
    lastDraw = io.now();
    screen.write(paintScreen(follower.draw({ cols: screen.columns, rows: screen.rows }, lastDraw)));
    if (flushing === undefined && screen.flush !== undefined && screen.flush() !== 'done') flushing = io.later(guarded(settle(FLUSH_MS * 2)), FLUSH_MS);
  };
  /** Giving the terminal back must finish whatever throws: each step is tried on its own. */
  const attempt = (step: () => unknown) => {
    try {
      step();
    } catch {
      // A dead terminal can refuse any of these; the rest still run, and `done` still settles.
    }
  };
  /** Every event that can draw runs here, so a throw ends the view with the terminal given back. */
  const guarded = <A extends unknown[]>(step: (...args: A) => void) => (...args: A) => {
    if (over) return;
    try {
      step(...args);
    } catch (error) {
      if (terminalGone(error)) {
        stop(129); // The terminal hung up: nothing failed, and there is nowhere to say so.
        return;
      }
      failure = error;
      stop(1);
    }
  };
  // Key by key, in order: keys before a quit still act, and nothing after it does.
  const onKey = guarded((chunk: Buffer | string) => {
    let moved = false;
    for (const press of keys(String(chunk))) {
      if (press === 'quit') {
        stop(0);
        return;
      }
      follower.press(press);
      moved = true;
    }
    if (moved) draw();
  });
  const onResize = guarded(draw);
  /**
   * The terminal went away: its input ended or failed. Measured 2026-11-10: a follower whose tmux
   * server was killed, or whose pty was closed, got no SIGHUP it acted on, kept polling, and outlived
   * its terminal (four were found orphaned under launchd, holding dead ttys). A read from a hung-up
   * terminal ends, so that ends the view, with SIGHUP's code.
   */
  const onGone = () => stop(129);

  function stop(code: number): void {
    if (over) return;
    over = true;
    attempt(() => pending?.cancel());
    attempt(() => flushing?.cancel());
    attempt(() => keyboard.off('data', onKey));
    attempt(() => keyboard.off('end', onGone));
    attempt(() => keyboard.off('error', onGone));
    attempt(() => screen.off('resize', onResize));
    if (keyboard.isTTY) attempt(() => keyboard.setRawMode(false));
    attempt(() => keyboard.pause());
    // Behind a frame the terminal hasn't taken, the way back would wait for a draw that never comes, and
    // leave the terminal on the alternate screen with no cursor: finish the frame, then leave, here.
    attempt(() => {
      screen.write(io.mouse === true ? MOUSE_OFF + LEAVE : LEAVE);
      for (let n = 0; n < LEAVE_TRIES && screen.flush !== undefined && screen.flush() !== 'done'; n++);
    });
    finish(code);
  }

  const tick = guarded(() => {
    const { more, changed } = follower.step();
    const replaying = follower.replaying;
    const due = io.now() - lastDraw >= DRAW_MS;
    // Replay draws throughout, at most once a second. Live, on an arrival once the backlog is read, and
    // once a second so ages move: a live backlog can't draw a frame per poll.
    if ((replaying && due) || (!replaying && ((changed && !more) || due || wasReplaying))) draw();
    wasReplaying = replaying;
    pending = io.later(tick, more ? 0 : POLL_MS);
  });

  guarded(() => {
    screen.write(io.mouse === true ? ENTER + MOUSE_ON : ENTER);
    if (keyboard.isTTY) keyboard.setRawMode(true);
    keyboard.on('data', onKey);
    keyboard.on('end', onGone);
    keyboard.on('error', onGone);
    keyboard.resume();
    screen.on('resize', onResize);
  })();
  tick();
  return { done, stop, failure: () => failure };
}
