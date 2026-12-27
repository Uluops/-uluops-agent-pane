// The session dashboard (dashboard spec §3): a list of sessions to move between, one of them entered at a time.
// It owns the rows (`Rows`, one pipeline per listed session up to the 50) and the one tick that reads the hook
// state; entering a row builds a `Follower` over that row's own pipeline, so the list and the grid read one fold
// and entering is instant (DB-14, DB-55). It is read-only, like the rest of the pane: entering changes what the
// pane shows, never what the session does. It imports `tty.ts` for `Follower` and `View`; nothing imports back.
import { clockForms } from './clock.js';
import { composeList, type Viewport } from './compose.js';
import { listRowOf, Rows, type Row, type RowFaults, type RowPipeline, type RowsOptions } from './dashboard_rows.js';
import { FOLD_STOP, HEADLESS_STOP, listFrame, type ListFrame, LIST_HOOKS_OFFER } from './dashboard_view.js';
import { asking } from './derive.js';
import type { Action, Ui } from './interact.js';
import { Pipeline } from './pipeline.js';
import { screenRows } from './style.js';
import type { ViewHealth } from './project.js';
import { clean } from './sanitize.js';
import type { HookFailures } from './spool.js';
import { ARCHETYPES, Follower, healthOf, machineNotices, Surround, TURN_MS, type EnteredContext, type FollowerSeed, type FollowOptions, type View } from './tty.js';

/** A failure's error code alone: a message can carry a path, and the line on quit names the folder itself. */
export const errorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(code) ? code : 'error';
};

/** What a grid throw was, kept for diagnosis. */
const causeText = (error: unknown) => clean(error instanceof Error ? `${error.name}: ${error.message}` : String(error), 200);

/** What an entered session's view must give besides `View`: whether `esc` has a pane or key to close (§5.3), and the
 *  cursor to keep for the row when it is left. `Follower` is one. */
export interface EnteredView extends View {
  readonly closable: boolean;
  readonly selection: Ui;
  /** The notices its last frame drew whole (`Surround.drew`). */
  readonly said: readonly string[];
}

export interface DashboardOptions extends FollowOptions {
  /** The wall clock: every row predicate is judged by it (§0 The clock), and `step` reads it. */
  readonly clock: () => number;
  /** `CLAUDE_CONFIG_DIR` names nothing (`configDirGone`), asked at each draw of an empty list. Absent, no. */
  readonly configGone?: () => boolean;
  /** The window as typed (`1h`, D308), for the header and the empty list. */
  readonly since: string;
  /** Which sessions there are, and how a row's pipeline is built; the window in ms (`parseSince`). */
  readonly rows: Pick<RowsOptions, 'discovery' | 'open' | 'windowMs' | 'sizeOf'>;
  /** The view over an entered row's pipeline. Absent, a `Follower` with this dashboard's looks. */
  readonly enter?: (pipeline: RowPipeline, seed: FollowerSeed) => EnteredView;
  /** A row's read health. Absent, `healthOf` over the session's own `Pipeline`. */
  readonly health?: (pipeline: RowPipeline, surround: Surround) => ViewHealth;
  /** Spool retention (§5.5): keeps the sessions named fresh, then sweeps what is older than `RETENTION_MS`, keeping
   *  them (`retainSpools`). Absent, none. */
  readonly sweep?: (now: number, keep: ReadonlySet<string>) => void;
}

/** How often the dashboard sweeps the spools after its first (§5.5): hourly. */
export const SWEEP_MS = 3_600_000;

/** A session hook fault (DB-34): what a row's attention cell says when a BLOCKED may be lost. */
const HOOKS_SILENT = 'hooks silent';
const HOOKS_FAILED = 'hooks failed to record';

export class Dashboard implements View {
  readonly rows: Rows;
  private readonly clock: () => number;
  private readonly surround: Surround;
  private readonly enterView: (pipeline: RowPipeline, seed: FollowerSeed) => EnteredView;
  private entered: { readonly row: Row; readonly view: EnteredView } | null = null;
  /** A session id, `HEADLESS_STOP` or `FOLD_STOP`: the list's cursor follows it, not a place (§5.3). */
  private cursor: string | null = null;
  /** The cursor's place among the last frame's stops: where it goes when its session leaves the list. */
  private place = 0;
  private headlessOpen = false;
  private foldOpen = false;
  private key = false;
  private scroll = 0;
  /** The list frame last drawn, which a key is read against (§5.3). */
  private last: ListFrame | null = null;
  /** Each row's grid cursor, kept while you are out (§3). */
  private readonly cursors = new Map<string, Ui>();
  /** Rows whose grid threw, by session id, with the cause: marked on the list, cleared by the next good draw inside. */
  private readonly viewFailed = new Map<string, string>();
  /** What the entered view's line is told, taken once a tick at the tick's clock (§0 The clock, run #74). */
  private told: EnteredContext | null = null;
  /** Hook failure markers, read once a tick per session (§3), not once a draw. */
  private markers = new Map<string, HookFailures | undefined>();
  /** When the spools were last swept; none until the first discovery has listed sessions (§5.5). */
  private sweptAt: number | null = null;
  /** Why the last sweep failed, as its error code; null when it succeeded or none has run. */
  private sweepFault: string | null = null;

  constructor(private readonly options: DashboardOptions) {
    this.clock = options.clock;
    // The entered view's start is the dashboard's (§3): a machine-wide marker older than it is not shown.
    this.surround = new Surround(options.hooks, options.versions, this.clock(), options.hookOffer);
    const surround = this.surround;
    this.rows = new Rows({
      ...options.rows,
      health: (pipeline) => (options.health === undefined ? healthOf(pipeline as Pipeline, surround) : options.health(pipeline, surround)),
      titles: { themes: options.themes ?? [], archetypes: ARCHETYPES },
    });
    this.enterView =
      options.enter ??
      ((pipeline, seed) => {
        if (!(pipeline instanceof Pipeline)) throw new Error('an entered row has no session pipeline');
        return new Follower(pipeline, [], options, seed);
      });
  }

  /** The last `h`'s refusal, for the CLI to print once the terminal is back (D314). */
  get installRefused(): string | null {
    return this.surround.installRefused;
  }

  /** The last sweep's failure, as an error code (`EACCES`), or null: said once on quit (§5.5, review run #76). */
  get sweepFailed(): string | null {
    return this.sweepFault;
  }

  /** The session entered, if any. */
  get inside(): string | null {
    return this.entered?.row.found.id ?? null;
  }

  /** The list's cursor: a session id, `HEADLESS_STOP` or `FOLD_STOP`, as last drawn or moved. */
  get cursorAt(): string | null {
    return this.cursor;
  }

  /** On the list, nothing is replayed; inside, the entered pipeline says (§3.1). */
  get replaying(): boolean {
    return this.entered?.view.replaying ?? false;
  }

  /**
   * One tick (§3.1): the hook state once, the entered pipeline with its own budget, then discovery and a deep pass
   * when due. `more` is the entered pipeline's alone, so a deep pass never asks for a 0 ms re-poll.
   */
  step(): { readonly more: boolean; readonly changed: boolean } {
    const now = this.clock();
    this.surround.tick();
    this.markers = new Map();
    let more = false;
    let changed = false;
    const inside = this.entered;
    if (inside !== null) {
      try {
        ({ more, changed } = inside.view.step());
      } catch (error) {
        this.readFault(now, error);
        more = false;
        changed = true;
      }
    }
    changed = this.rows.pass(now).changed || changed;
    this.retain(now);
    // What the line is told is taken first: it settles the entered row at this clock, and can fail it (run #75).
    this.told = this.entered === null ? null : this.context(this.entered.row, now);
    // The pass, or that count, can fail the entered row (its facts would not settle): its view's pipeline is gone.
    if (this.dropped(now)) {
      more = false;
      changed = true;
    }
    return { more, changed };
  }

  /**
   * Spool retention (§5.5): once the first discovery has listed sessions, then hourly, keeping every listed session. A
   * sweep before it would keep nothing listed, and a `--since` past `RETENTION_MS` lists sessions whose spools it
   * would delete. Each pass runs discovery first when due, and the first pass always does, so this runs after it. A
   * clock stepped back makes it due at once. While discovery could not list a folder, the sweep waits for a pass that
   * could: the listed set is not known. A sweep that throws is tried again in an hour: retention is housekeeping, and
   * no reason to stop the dashboard. Its error code is kept for the line printed on quit, not drawn: a failed sweep
   * changes nothing on screen (Alex 2026-12-10, review run #76). A later sweep that succeeds clears it.
   */
  private retain(now: number): void {
    const { sweep } = this.options;
    if (sweep === undefined) return;
    if (this.sweptAt !== null && now >= this.sweptAt && now - this.sweptAt < SWEEP_MS) return;
    const keep = this.rows.ids();
    if (keep === undefined) return;
    this.sweptAt = now;
    try {
      sweep(now, keep);
      this.sweepFault = null;
    } catch (error) {
      this.sweepFault = errorCode(error);
    }
  }

  /** The entered row failed outside its view (§5.6): back to the list, the row marked. */
  private dropped(now: number): boolean {
    const inside = this.entered;
    if (inside === null || (inside.row.failed === undefined && inside.row.pipeline !== undefined)) return false;
    this.leave(now);
    return true;
  }

  draw(viewport: Viewport, wallMs: number): readonly string[] {
    const rows = this.drawNow(viewport, wallMs);
    this.surround.drew(this.entered === null ? (this.last?.said ?? []) : this.entered.view.said, LIST_HOOKS_OFFER); // The list or the session entered, whichever is on screen: `h` does only what it said.
    return rows;
  }

  private drawNow(viewport: Viewport, wallMs: number): readonly string[] {
    this.dropped(wallMs);
    const inside = this.entered;
    if (inside !== null) {
      try {
        const rows = inside.view.draw(viewport, wallMs);
        this.viewFailed.delete(inside.row.found.id);
        return rows;
      } catch (error) {
        // The entered grid threw: back to the list with the row marked (§5.6); its facts stay (Alex 2026-12-09).
        this.viewFault(wallMs, error);
      }
    }
    return this.drawList(viewport, wallMs);
  }

  press(action: Action): void {
    // `h` is the machine's, from the list or a session alike (D314); the entered view shares this surround.
    if (action === 'hooks') {
      this.surround.installHooks();
      return;
    }
    const inside = this.entered;
    if (inside !== null) {
      try {
        // `esc` closes an open pane or the grid's key first; with neither, it goes back to the list (§5.3).
        if (action === 'close' && !inside.view.closable) {
          this.leave(this.clock());
          return;
        }
        inside.view.press(action);
      } catch (error) {
        this.viewFault(this.clock(), error);
      }
      return;
    }
    if (action === 'key') {
      this.key = !this.key;
      return;
    }
    // The list's key covers the rows: any other key but `h` (handled above) puts it away and does nothing else, so no
    // key acts on rows unseen.
    if (this.key) {
      this.key = false;
      return;
    }
    const frame = this.last;
    if (frame === null || frame.stops.length === 0) return;
    const at = this.stopIndex(frame);
    switch (action) {
      case 'up':
      case 'down': {
        // ↑↓ walk the stops: session rows, the headless row and the fold, never a rule or a door line (§5.3, DB-76).
        const to = Math.min(frame.stops.length - 1, Math.max(0, at + (action === 'down' ? 1 : -1)));
        this.cursor = frame.stops[to] as string;
        this.place = to;
        return;
      }
      case 'open': {
        const stop = frame.stops[at] as string;
        this.cursor = stop;
        this.place = at;
        if (stop === HEADLESS_STOP) this.headlessOpen = !this.headlessOpen;
        else if (stop === FOLD_STOP) this.foldOpen = !this.foldOpen;
        else this.enter(stop, this.clock());
        return;
      }
      default:
        return;
    }
  }

  /** Where the cursor stands among a frame's stops: its own, or the stop at its last place. */
  private stopIndex(frame: ListFrame): number {
    const own = this.cursor === null ? -1 : frame.stops.indexOf(this.cursor);
    return own >= 0 ? own : Math.min(this.place, frame.stops.length - 1);
  }

  /** Enters a session (§5.1 Entering): its row's own pipeline, built at once if it had none or failed. */
  private enter(id: string, now: number): void {
    const pipeline = this.rows.enter(id, now);
    const row = this.rows.row(id);
    if (pipeline === undefined || row === undefined) return;
    // The view's line is told what the last tick took (§0 The clock): a draw never sorts or settles the other rows.
    const seed: FollowerSeed = { ui: this.cursors.get(id) ?? {}, surround: this.surround, context: () => this.told ?? this.context(row, now) };
    try {
      this.entered = { row, view: this.enterView(pipeline, seed) };
      this.told = this.context(row, now);
    } catch (error) {
      this.entered = null;
      this.rows.fail(row, now, error);
      this.rows.leave(now);
    }
  }

  /** Back to the list, the cursor on the session left: a session that ended there lands on the fold (DB-124). */
  private leave(now: number): void {
    const inside = this.entered;
    if (inside === null) return;
    // What survives a leave is the grid's cursor: `esc` closed any pane before it (§3). A view that cannot say where
    // its cursor is keeps the one it was entered with.
    let cursor: string | null | undefined;
    try {
      cursor = inside.view.selection.cursor;
    } catch {
      cursor = this.cursors.get(inside.row.found.id)?.cursor;
    }
    this.cursors.set(inside.row.found.id, cursor === undefined ? {} : { cursor });
    this.entered = null;
    this.told = null;
    this.rows.leave(now);
    this.cursor = inside.row.found.id;
  }

  /**
   * The entered pipeline threw (§5.6): the row is failed first, so leaving neither counts nor settles the pipeline
   * that threw, and no other holder gives its slot up for it (run #74).
   */
  private readFault(now: number, error: unknown): void {
    const inside = this.entered;
    if (inside === null) return;
    this.rows.fail(inside.row, now, error);
    this.leave(now);
  }

  /**
   * The entered grid threw drawing or on a key (Alex 2026-12-09, runs #74, #75): the pipeline read fine, so the row
   * keeps it and its settled facts, and still asks, counts and sorts; `⚠ view failed` is drawn beside its attention
   * lead, need or not, and it is not in `n unknown`, since the header vouches for its facts. Entering tries the grid
   * again, and a good draw clears the mark.
   */
  private viewFault(now: number, error: unknown): void {
    const inside = this.entered;
    if (inside === null) return;
    this.viewFailed.set(inside.row.found.id, causeText(error));
    this.leave(now);
  }

  /** What the entered view's line needs that its pipeline cannot say (§3, §5.4), at the dashboard's clock. */
  private context(row: Row, wallMs: number): EnteredContext {
    // By session id: the entered session is never an other, whatever Row object stands for it (run #74).
    const elsewhere = this.rows.rows(wallMs).filter((other) => {
      if (other.found.id === row.found.id || other.failed !== undefined) return false;
      const settled = this.rows.settled(other, wallMs);
      return settled !== undefined && asking(settled.needs);
    }).length;
    const title = this.rows.settled(row, wallMs)?.title ?? row.pipeline?.title ?? null;
    const known = row.caughtUp || row.last === undefined ? null : { running: row.last.running, finished: row.last.finished };
    return { elsewhere, title, known };
  }

  /** A row's faults (§5.6, DB-34): its pipeline threw, or a session hook fault says a BLOCKED may be lost. */
  private faults(row: Row, now: number): RowFaults {
    return { failed: row.failed !== undefined, hookFault: this.hookFault(row, now), viewFailed: this.viewFailed.has(row.found.id) };
  }

  private hookFault(row: Row, now: number): string | null {
    const id = row.found.id;
    if (!this.markers.has(id)) this.markers.set(id, this.surround.failures(id));
    if (this.markers.get(id)?.session !== undefined) return HOOKS_FAILED;
    const { pipeline } = row;
    if (this.surround.hooksNow === 'ok' && pipeline !== undefined && pipeline.caughtUp && pipeline.silent?.(now, this.surround.installedAt()) === true) return HOOKS_SILENT;
    return null;
  }

  /**
   * The list (§5.1, §5.2), at the dashboard's clock. The cursor follows its session: behind a shut fold or inside the
   * shut headless row it lands on that line (DB-98, DB-124); a session gone from the list gives the cursor to the stop
   * now at its place.
   */
  private drawList(viewport: Viewport, now: number): readonly string[] {
    const listed = this.rows.rows(now);
    const rows = listed.map((row) => listRowOf(row, this.rows.settled(row, now), now, this.faults(row, now)));
    // A session that has ended asks nothing.
    const unseen = rows.length === 0 || rows.some((row) => row.state !== 'ended');
    const promptsUnseen = this.surround.promptsUnseen && unseen;
    const promptsUnsure = this.surround.promptsUnsure && unseen;
    const since = this.surround.hooksNow === 'ok' ? this.surround.installedAt() : undefined;
    const promptsEarlier = since !== undefined && rows.some((row) => row.state !== 'ended' && row.recency < since);
    const turnsUnseen = rows.some((row) => row.turnUnseen && row.state !== 'ended');
    // A theme that didn't load is the machine's fault, as a hook's is, so the header says it too (PC-7, amending DB-34).
    // Faults only: what a loaded theme dropped or overrode is `follow`'s and `validate`'s to say.
    const notices = [...machineNotices(this.surround, now), ...(this.options.themeNotices ?? []).filter(({ kind }) => kind === 'theme')];
    const { discovery, windowMs } = this.options.rows;
    const empty = { older: discovery.any ?? true, windowMs, offer: this.surround.offered, configGone: this.options.configGone?.() ?? false };
    const frameAt = (cursor: string | null) =>
      listFrame(
        { rows, since: this.options.since, empty, promptsUnseen, promptsUnsure, foldersUnread: discovery.failed.size + (discovery.linked?.length ?? 0), promptsEarlier, turnsUnseen, notices, turn: Math.floor(now / TURN_MS), clock: clockForms(now), cursor, headlessOpen: this.headlessOpen, foldOpen: this.foldOpen, key: this.key, scroll: this.scroll },
        viewport.cols,
        viewport.rows,
      );
    let frame = frameAt(this.cursor);
    const cursor = this.landing(frame);
    if (cursor !== this.cursor) {
      this.cursor = cursor;
      frame = frameAt(cursor);
    }
    // A frame with no stops keeps the place: rows that come back put the cursor where it was (run #74).
    const at = cursor === null ? -1 : frame.stops.indexOf(cursor);
    if (at >= 0) this.place = at;
    this.scroll = frame.scroll;
    this.last = frame;
    return screenRows(composeList(frame.lines, frame.spans, viewport), this.options.depth ?? 'none');
  }

  /** Where the cursor lands in a frame: its own stop, the line that holds its session, or the stop at its place. */
  private landing(frame: ListFrame): string | null {
    const { cursor } = this;
    if (cursor !== null && frame.stops.includes(cursor)) return cursor;
    const holder = cursor === null ? undefined : frame.holders.get(cursor);
    if (holder !== undefined && frame.stops.includes(holder)) return holder;
    if (frame.stops.length === 0) return cursor;
    return frame.stops[Math.min(this.place, frame.stops.length - 1)] as string;
  }
}
