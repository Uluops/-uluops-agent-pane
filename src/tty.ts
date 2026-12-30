// The shell for a terminal (pipeline §1.1): the one module that reads the clock, the keyboard and the
// screen. `Follower` holds what a view knows and touches no terminal; `run` drives any `View`, and a
// session's read is a `Pipeline` the view is handed (dashboard spec §3). Each key is
// read whole and folded by `interact` against the frame last drawn (U14, D82). Colour is drawn at the depth the CLI read from the environment
// (recorder spec §7.3), and `--plain` does not change it (D251); `none` draws plain text.
import { age } from './apply_layout.js';
import { ARCHETYPES } from './archetypes.js';
import type { Notice } from './binding.js';
import { clockForms } from './clock.js';
import { HOOKS_IO_FAILED } from './command.js';
import type { Viewport } from './compose.js';
import { DEFAULT_LAYOUT } from './default_layout.js';
import { atEnd, derive, finished, mainActivityAt, mainBlock } from './derive.js';
import { frame, type Frame, type Looks } from './frame.js';
import type { HookState } from './install.js';
import type { HookFailures } from './spool.js';
import { keys, type Action, type Ui, unfinishedAt } from './interact.js';
import { pressOn } from './press.js';
import type { ReportView } from './paint.js';
import type { Pipeline } from './pipeline.js';
import type { ViewHealth } from './project.js';
import { UNREAD, viewOf } from './body.js';

export { viewOf } from './body.js';
import { locatorPath, readBody } from './report.js';
import { BODY_HEADS } from '@uluops/agent-pane-theme/words';
import type { Candidate } from './resolve.js';
import { statOf } from './safe_open.js';
import { clean } from './sanitize.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { RESET, screenRows, type Depth } from './style.js';
import type { ViewNotice } from './view_line.js';

/** Live, a poll a quarter-second apart; replaying, at once while there is more to read. */
export const POLL_MS = 250;
/** The screen draws at most this often while replaying, and at least this often live (§5.3). */
export const DRAW_MS = 1000;

/** A label is cleaned and capped like an agent's name (§8.4.6, D114). */
const LABEL_CAP = 128;

/** Kept in `archetypes.ts` so the in-session pane binds agents to the same map (R3-4); re-exported here. */
export { ARCHETYPES } from './archetypes.js';
/** Short, so the counts and `+n off screen` still fit beside it at 80 columns (D132). */
const NO_HOOKS: ViewNotice = { kind: 'hooks', text: 'no hooks' };
/** D112: the bytes a hook runs are not the ones install checked. A fault: it runs outside the sandbox. Running install
 *  vouches for them, so the words ask first whether the change was the person's (review run #57, A3). */
const HOOK_DRIFT: ViewNotice = { kind: 'drift', text: 'hooks changed · if that was you, run agent-pane hooks install' };
/** `settings.json` can't be read, so nothing is known of the hooks (PC-7): it read as drift, on installs that never had any. */
const HOOK_UNREADABLE: ViewNotice = { kind: 'drift', text: "hooks unknown: can't read Claude Code's settings.json" };
/** `disableAllHooks` is set in the person's own settings, so no hook runs, ours or anyone's (review run #56). Information,
 *  like `hooks: off`: they set it. `h` is not offered, since an install would change nothing. */
const HOOKS_DISABLED: ViewNotice = { kind: 'hooks', text: 'hooks off: disableAllHooks is set in settings.json' };
/** D150, D151: the package's pin no longer matches, so the entry doesn't run. A fault: `BLOCKED` is lost. The words
 *  put the condition before the command, as `HOOKS_REPIN`'s do: `hooks install` explains and refuses only when these
 *  entries are this copy's at this version. Over another install's it writes the new pin, so "says more", which
 *  this said, sent a person asking what changed the code to the command that accepts it (run #59). */
const HOOK_REFUSED: ViewNotice = { kind: 'drift', text: 'hooks refused: code changed · if that was you, run agent-pane hooks install' };
/** D151: a person answered a prompt and the spool holds none for it. A fault, like refused: a `BLOCKED` can be lost. */
const HOOK_SILENT: ViewNotice = { kind: 'drift', text: "hooks silent: a question you answered wasn't recorded" };
/** A hook could not record a payload: this session's at any time, or one naming no session since this view
 *  started. The text names the end as well as `BLOCKED` (D216). A closed session's end now has a second
 *  witness, the transcript's `cost-state` (D311; C-6 measured it on `/clear`, an in-session `/resume` and a
 *  terminal close), but no census covers every end reason, so a lost `SessionEnd` may still be an end's only record.
 *  It says how long ago the latest was, so a later loss shows as a fresh one, not as the old notice. */
const hookFailed = (ago: string): ViewNotice => ({ kind: 'drift', text: `hooks failed to record ${ago} ago: a BLOCKED or the end may be missing` });
/** D314 (1): no hooks, and this copy can install them: `h` does what `agent-pane hooks install` does. */
const HOOKS_OFFER: ViewNotice = { kind: 'hooks', text: 'hooks: off · h installs them' };
/** D314 (1): no hooks, and this copy is not a global install (an `npx` copy), which `hooks install` refuses. */
const HOOKS_NEED_GLOBAL: ViewNotice = { kind: 'hooks', text: 'no hooks · needs npm install -g @uluops/agent-pane' };
/** A copy `hooks install` refuses for another reason: the command names it, with what fixes it (PC-5). */
const HOOKS_NEED_FIX: ViewNotice = { kind: 'hooks', text: 'no hooks · agent-pane hooks install says how to fix it' };
/** `h` worked (PC-5). The offer used to vanish and nothing said why; this stands for `HOOKS_ON_MS`, then goes. */
const HOOKS_ON: ViewNotice = { kind: 'hooks', text: 'hooks on · the next question a session asks you shows ⏸' };
export const HOOKS_ON_MS = 8000;
/** D314 (1): `h` was pressed and the install refused or failed; its own words wait until the view has quit. */
const HOOKS_NOT_INSTALLED: ViewNotice = { kind: 'hooks', text: 'hooks not installed: the reason prints when you quit' };
/** D314, re-pin offered (review run #45): the hooks don't run, and the entries are this install's at another
 *  version, so `h` re-pins them. A fault, like `refused`: `BLOCKED` is lost until it is pressed. A forged build
 *  stamp shows this too, which is why it is offered and never done unasked, and why the words put the condition
 *  before the key: they said `version changed · h re-pins hooks`, and pressing it vouches for the code (run #57, A3). */
const HOOKS_REPIN: ViewNotice = { kind: 'drift', text: 'if you just upgraded, h re-pins hooks' };
/** D314: `h` was pressed to re-pin and it was refused; its words wait until the view has quit. */
const HOOKS_NOT_REPINNED: ViewNotice = { kind: 'drift', text: 'hooks not re-pinned: the reason prints when you quit' };
/** D154: an entry in the old format. Information, like `no hooks`: it still runs. */
const HOOK_OUTDATED: ViewNotice = { kind: 'hooks', text: 'hooks outdated: run agent-pane hooks install' };
/** The hook states in which no hook of ours runs. */
const UNSEEN: readonly HookState[] = ['none', 'dead', 'refused', 'disabled'];
/** Those in which one may or may not run: a list with nobody waiting can't say that nobody is (ship run #74). */
const UNSURE: readonly HookState[] = ['drift', 'unreadable'];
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
  /** What the install looks like now: read from the signature in settings, never from an empty spool (§5.3). */
  readonly hooks?: HookWatch;
  /** What `h` can do from this copy (D314). Absent, no offer: `no hooks` as before. */
  readonly hookOffer?: HookOffer;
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

/**
 * What `h` can do from this copy (D314 (1)), decided once at start from provenance (§5.2): `ready`, it runs
 * `hooks install`'s own checks and write; `global`, this copy is not the running node's global install (an
 * `npx` cache), so it is not offered and the line says what is needed. Absent, `no hooks` as before: a
 * copy refused for another reason is `hooks install`'s to explain.
 */
export type HookOffer =
  | {
      readonly kind: 'ready';
      /** `line`, when given, is the view line's own words for the refusal: short, with what to do. */
      readonly install: () => { readonly ok: true } | { readonly ok: false; readonly text: string; readonly line?: string };
      /** The version our entries carry when they are this install's at another version: a re-pin `h` may offer. */
      readonly upgrade?: () => string | undefined;
    }
  | { readonly kind: 'global' }
  /** `hooks install` would refuse this copy: no offer, and `reason` names why (review run #46). */
  | { readonly kind: 'refused'; readonly reason: string };

/** The install as a view reads it: its state now, when it was installed, and the failures its hooks
 *  recorded (D151, D216). */
export interface HookWatch {
  state(): HookState;
  installedAt?(): number | undefined;
  /** Without a session id, the machine-wide marker alone. */
  failures?(sessionId?: string): HookFailures;
}

/**
 * What a view shows beside one session's facts: the hook install's state and failures, the version
 * labels, and when the view started (dashboard spec §3). They are read once a tick by whoever drives the
 * views, and every view reads what that tick read: `follow`'s one `Follower` ticks its own; a dashboard
 * ticks one for all its rows and the view entered from them, so none of those polls them itself.
 */
export class Surround {
  private hookState: HookState = 'none';
  /** What the last `h` was refused with, kept for the CLI to print once the terminal is back. */
  private refusedWith: string | null = null;
  /** The view line's own words for that refusal, when it has some. */
  private refusedLine: string | null = null;
  /** The last `h` worked: `new` until a view first says so, then when it first did, in wall ms. */
  private hooksOnSince: 'new' | number | null = null;
  /** The version our `refused` entries carry when they are this install's at another one: `h` re-pins them. */
  private upgradeFrom: string | undefined;
  /** What the last frame drawn said `h` would do, or null when it said nothing: `h` does that and no more. */
  private keyDrawn: 'install' | 're-pin' | null = null;

  constructor(
    private readonly hooks: HookWatch | undefined,
    private readonly versions: FollowOptions['versions'],
    /** Wall time the view started: a machine-wide marker older than it may be another session's, or another day's. */
    readonly openedAt: number,
    private readonly offer?: HookOffer,
  ) {}

  /**
   * Reads the hook state, and what `h` could do with it. The upgrade check reads settings and package.json,
   * so it runs when the state turns `refused`, not every tick. Hooks of ours that run (`ok`, `drift`,
   * `outdated`) clear a refusal kept from an earlier `h`: the problem it named is gone (review run #45, L5).
   */
  private refresh(): void {
    if (this.hooks === undefined) return;
    const before = this.hookState;
    this.hookState = this.hooks.state();
    if (this.hookState !== 'refused') this.upgradeFrom = undefined;
    else if (before !== 'refused' && this.offer?.kind === 'ready') this.upgradeFrom = this.offer.upgrade?.();
    if (this.hookState === 'ok' || this.hookState === 'drift' || this.hookState === 'outdated') this.refusedWith = null;
  }

  /**
   * `h` (D314): installs the hooks when there are none of ours, or re-pins them when they are this install's at
   * another version, and this copy can. The state is read first, not taken from the last tick, so another
   * process's install since is seen (review run #45, L4), and again after, so the header turns at once. With
   * hooks in any other state it does nothing: drift, a same-version `refused` and outdated each have their own
   * words, and `hooks install` is the deliberate act for those. A throw is caught and kept as the refusal: a key
   * must not end the view. Only what the last frame offered is done (review run #55): the offer can be off screen,
   * behind another notice or cut on a narrow terminal, and a key pressed then writes to `settings.json` unasked.
   */
  installHooks(): void {
    const offer = this.offer;
    if (offer?.kind !== 'ready') return;
    this.refresh();
    // Asked again on the press: entries rewritten while they stayed `refused` are judged as they are now (run #46, A5).
    if (this.hookState === 'refused') this.upgradeFrom = offer.upgrade?.();
    if (this.keyAct === null || this.keyAct !== this.keyDrawn) return;
    let done: ReturnType<typeof offer.install>;
    try {
      done = offer.install();
    } catch {
      done = { ok: false, text: HOOKS_IO_FAILED };
    }
    // Read as a new state, so a re-pin that left the entries `refused` checks its upgrade again. Then the outcome,
    // after the read, which would drop a refusal if the hooks run.
    this.hookState = 'none';
    this.refresh();
    this.refusedWith = done.ok ? null : done.text;
    this.refusedLine = done.ok ? null : (done.line ?? null);
    this.hooksOnSince = done.ok && this.hooksNow === 'ok' ? 'new' : null;
  }

  /** `h` worked, said for a few seconds from the first draw after it, and only while the hooks still run. */
  justOn(wallMs: number): ViewNotice[] {
    if (this.hooksOnSince === null || this.hookState !== 'ok') return [];
    if (this.hooksOnSince === 'new') this.hooksOnSince = wallMs;
    // A clock stepped back would hold it up: outside the window either way, it goes.
    const shown = wallMs - this.hooksOnSince;
    if (shown >= 0 && shown < HOOKS_ON_MS) return [HOOKS_ON];
    this.hooksOnSince = null;
    return [];
  }

  /** What `h` would do now: install when there are no hooks of ours, re-pin after an upgrade, else nothing. */
  private get keyAct(): 'install' | 're-pin' | null {
    if (this.offer?.kind !== 'ready') return null;
    return this.offerable ? 'install' : this.repinnable ? 're-pin' : null;
  }

  /**
   * A frame was drawn, and `said` is the notices it placed whole: whether one is what `h` does. The words are the
   * notice's, the last refusal's included (`press h again`), or `installOffer`, the empty list's own. Never the frame's
   * rows: they carry session titles and report text, which can spell the same words (ship run #70).
   */
  drew(said: readonly string[], installOffer?: string): void {
    const act = this.keyAct;
    const words = act === 'install' ? [...this.noHooks().map((n) => n.text), ...(installOffer === undefined ? [] : [installOffer])] : act === 're-pin' ? this.refusedNotices().map((n) => n.text) : [];
    this.keyDrawn = words.some((text) => said.includes(text)) ? act : null;
  }

  /** No hook of ours can record a prompt now, so a list with nobody waiting is not one where nobody is. Not said of
   *  `unreadable`, where the hooks may well run, or with no hook state to read. */
  get promptsUnseen(): boolean {
    return this.hooks !== undefined && UNSEEN.includes(this.hookState);
  }

  /** A hook of ours may be missing prompts: the header says why, and the list must not say all is quiet under it. */
  get promptsUnsure(): boolean {
    return this.hooks !== undefined && UNSURE.includes(this.hookState);
  }

  /** `h` would install the hooks now: none of ours, and this copy can. */
  get offered(): boolean {
    return this.offerable && this.offer?.kind === 'ready';
  }

  /** No hooks of ours: none at all, or entries whose files are gone, the two states `no hooks` names. */
  private get offerable(): boolean {
    return this.hookState === 'none' || this.hookState === 'dead';
  }

  /** `refused` entries this install wrote at another version: a re-pin `h` may offer. */
  private get repinnable(): boolean {
    return this.hookState === 'refused' && this.upgradeFrom !== undefined;
  }

  /** The words for no hooks: the offer, what it needs, or what the last `h` met. Empty with hooks of ours. */
  noHooks(): ViewNotice[] {
    if (!this.offerable) return [];
    if (this.refusedWith !== null) return [this.refusedLine === null ? HOOKS_NOT_INSTALLED : { kind: 'hooks', text: this.refusedLine }];
    if (this.offer?.kind === 'ready') return [HOOKS_OFFER];
    if (this.offer?.kind === 'global') return [HOOKS_NEED_GLOBAL];
    if (this.offer?.kind === 'refused') return [HOOKS_NEED_FIX];
    return [NO_HOOKS];
  }

  /** The words for `refused`: the re-pin offer when it is an upgrade of this install, D150's alarm otherwise. */
  refusedNotices(): ViewNotice[] {
    if (this.hookState !== 'refused') return [];
    // This copy is one install refuses: that is why the hooks don't run, whatever else changed (run #46, A1).
    if (this.offer?.kind === 'refused') return [{ kind: 'drift', text: `hooks refused: ${this.offer.reason}` }];
    if (!this.repinnable) return [HOOK_REFUSED];
    return [this.refusedWith !== null ? HOOKS_NOT_REPINNED : HOOKS_REPIN];
  }

  /** The last `h`'s refusal, in `hooks install`'s words; null when none, or the hooks have run since. */
  get installRefused(): string | null {
    return this.refusedWith;
  }

  /** Reads the hook state and polls the version labels, once per tick. */
  tick(): void {
    this.refresh();
    this.versions?.poll();
  }

  get hooksNow(): HookState {
    return this.hookState;
  }

  installedAt(): number | undefined {
    return this.hooks?.installedAt?.();
  }

  failures(sessionId?: string): HookFailures | undefined {
    return this.hooks?.failures?.(sessionId);
  }

  versionOf(id: string): string | null {
    return this.versions?.versionOf(id) ?? null;
  }
}

/** A pipeline's health as a view reads it: its skipped and failed counts, whether hooks speak for it, version labels. */
export function healthOf(pipeline: Pipeline, surround: Surround): ViewHealth {
  const { tokens, skipped, lostBlocks } = pipeline.health;
  const all = new Map<string, number>();
  for (const part of [skipped, pipeline.facts.skipped, pipeline.failed]) add(all, part);
  // A drifted hook still runs, so its records still say waits; so does one in the old format. A dead one is the same as none.
  const hookState = surround.hooksNow;
  const hooks = hookState === 'ok' || hookState === 'drift' || hookState === 'outdated';
  const versions = new Map<string, string>();
  for (const id of pipeline.facts.instances.keys()) {
    const version = surround.versionOf(id);
    if (version !== null) versions.set(id, version);
  }
  return { tokens, hooks, skipped: all, lostBlocks, versions };
}

/**
 * The machine-wide hook notices, with the view line's kinds (dashboard §5.2, DB-34): the dashboard header's. A
 * machine-wide failure counts only when newer than the view, as on the view line, since it may be another day's.
 * `hooks silent` and a session's own failure are a row's, not the machine's.
 */
export function machineNotices(surround: Surround, wallMs: number): ViewNotice[] {
  const state = surround.hooksNow;
  const machine = surround.failures()?.machine;
  const failedAt = machine !== undefined && machine >= surround.openedAt ? machine : undefined;
  return [
    ...(state === 'drift' ? [HOOK_DRIFT] : []),
    ...(state === 'unreadable' ? [HOOK_UNREADABLE] : []),
    ...(state === 'disabled' ? [HOOKS_DISABLED] : []),
    ...surround.refusedNotices(),
    ...(state === 'outdated' ? [HOOK_OUTDATED] : []),
    ...(failedAt === undefined ? [] : [hookFailed(age(Math.max(0, Math.floor((wallMs - failedAt) / 1000))) ?? '0s')]),
    ...surround.noHooks(),
    ...surround.justOn(wallMs),
  ];
}

/** What `run` drives: one poll, whether it is replaying, a frame, and a key against the last frame. */
export interface View {
  step(): { readonly more: boolean; readonly changed: boolean };
  readonly replaying: boolean;
  draw(viewport: Viewport, wallMs: number): readonly string[];
  press(action: Action): void;
}

/** What a `Follower` can start from besides its pipeline: the cursor a view left (a dashboard row's), and
 *  a `Surround` someone else ticks. Absent, it starts with no cursor and ticks a `Surround` of its own. */
export interface FollowerSeed {
  readonly ui?: Ui;
  readonly surround?: Surround;
  /** What a dashboard knows of the entered session that its pipeline cannot say, read at each draw (dashboard §3,
   *  §5.4): other sessions asking, the row's title, and its last known counts while the pipeline catches up. */
  readonly context?: (wallMs: number) => EnteredContext;
}

/** A dashboard's word on the session it has entered (dashboard §0, §5.1 Identity, §5.4). */
export interface EnteredContext {
  readonly elsewhere: number;
  readonly title: string | null;
  readonly known: { readonly running: number; readonly finished: number } | null;
}

/** One session's view over a `Pipeline` it is given: the cursor, the open pane's body, and the frame last
 *  drawn. It reads the pipeline and never reads a file of the session itself, except an open pane's body. */
export class Follower implements View {
  private readonly looks: Looks;
  private readonly label: string;
  private readonly depth: Depth;
  private ui: Ui;
  /** The open pane's body, kept while its file is unchanged, so a draw a second doesn't reread it. */
  private shown: { readonly id: string; readonly key: string; readonly view: ReportView } | null = null;
  /** The frame last drawn, which a key is read against: what it drew is what the person saw. */
  private last: Frame | null = null;
  private readonly surround: Surround;
  /** Ticked by this view's own step only when it is this view's own. */
  private readonly ownSurround: boolean;
  private readonly themeNotices: readonly ViewNotice[];
  private readonly context: FollowerSeed['context'];

  constructor(
    readonly pipeline: Pipeline,
    private readonly bindNotices: readonly Notice[],
    options: FollowOptions = {},
    seed: FollowerSeed = {},
  ) {
    const binding = pipeline.binding;
    this.ui = seed.ui ?? {};
    this.ownSurround = seed.surround === undefined;
    this.surround = seed.surround ?? new Surround(options.hooks, options.versions, (options.clock ?? Date.now)(), options.hookOffer);
    this.label = options.label === undefined ? binding.label : clean(options.label, LABEL_CAP);
    this.depth = options.depth ?? 'none';
    this.looks = { layout: options.plain === true ? { ...DEFAULT_LAYOUT, voice: false } : DEFAULT_LAYOUT, themes: options.themes ?? [], archetypes: ARCHETYPES };
    this.themeNotices = options.themeNotices ?? [];
    this.context = seed.context;
  }

  get replaying(): boolean {
    return this.pipeline.replaying;
  }

  /** One poll. `more` says to poll again at once; `changed`, that something arrived. */
  step(): { readonly more: boolean; readonly changed: boolean } {
    if (this.ownSurround) this.surround.tick();
    return this.pipeline.step();
  }

  /** The pane that is open: the selected one, or a lone agent, which `arrange` opens by itself. */
  private openId(): string | undefined {
    const { instances } = this.pipeline.facts;
    const selected = this.ui.selected;
    if (selected !== undefined && selected !== null && instances.has(selected)) return selected;
    return instances.size === 1 ? [...instances.keys()][0] : undefined;
  }

  /** The open pane's body: its report once it has stopped, or, for a `stalled` agent with no stop,
   *  its final text or tail, labelled as read with no stop (D100). That is a view, not a fact: it
   *  makes no `report_ready`. A running agent's pane reads nothing. */
  private bodies(now: number): ReadonlyMap<string, ReportView> {
    const facts = this.pipeline.facts;
    const id = this.openId();
    const raw = id === undefined ? undefined : facts.instances.get(id);
    if (id === undefined || raw === undefined) return new Map();
    const agent = atEnd(raw, facts.ends);
    const stopped = finished(agent.life);
    if (!stopped && derive(agent, now).signal !== 'stalled') return new Map();
    const sessionId = this.pipeline.binding.sessionId;
    const path = locatorPath(this.pipeline.folder, sessionId, `${sessionId}/${id}`);
    if (path === undefined) return new Map([[id, { label: `${BODY_HEADS.unavailable}: ${UNREAD.gone}`, lines: [] }]]);
    const stat = statOf(path);
    // A stopped agent's fact names the source its verdict came from, and the body is that source's text
    // or says it is gone, never another's (recorder spec §6.6). A fact with no source, and a read with no
    // stop, take the read's own choice and say what it was.
    const asked = stopped ? (agent.report?.source ?? undefined) : undefined;
    const key = `${stopped}:${asked}:${stat?.ino}:${stat?.size}:${stat?.mtimeMs}`;
    if (this.shown?.id !== id || this.shown.key !== key) this.shown = { id, key, view: viewOf(readBody(path, asked, this.pipeline.open), stopped, asked) };
    return new Map([[id, this.shown.view]]);
  }

  health(): ViewHealth {
    return healthOf(this.pipeline, this.surround);
  }

  /** `esc` has something to close here: an open pane the person chose, or the grid's key (dashboard §5.3). A lone
   *  agent's pane, which `arrange` opens by itself, is not one: there `esc` leaves at once. */
  get closable(): boolean {
    const { key, selected } = this.ui;
    return key === true || (selected !== undefined && selected !== null && this.pipeline.facts.instances.has(selected));
  }

  /**
   * The latest hook failure this view reports, in wall ms (Q4, Alex 2026-11-20): this session's own,
   * whenever it happened, since the replay draws the history it may have cut short and nobody may have
   * been watching; a machine-wide one only when newer than this view, since it may be another session's.
   */
  private hookFailedAt(): number | undefined {
    const failures = this.surround.failures(this.pipeline.binding.sessionId);
    if (failures === undefined) return undefined;
    const machine = failures.machine !== undefined && failures.machine >= this.surround.openedAt ? failures.machine : undefined;
    const times = [failures.session, machine].filter((t): t is number => t !== undefined);
    return times.length === 0 ? undefined : Math.max(...times);
  }

  /**
   * `now` is the view's clock (transcript time while replaying); `wallMs` dates a hook's marker. Both are
   * required: a default of `now` aged a marker on transcript time during a replay (ship run #26).
   */
  notices(now: number, wallMs: number): ViewNotice[] {
    const hookState = this.surround.hooksNow;
    const failedAt = this.hookFailedAt();
    const failed = [...this.pipeline.failed.values()].reduce((sum, n) => sum + n, 0);
    return [
      ...this.bindNotices,
      ...this.themeNotices,
      ...this.pipeline.notices(),
      ...(failed > 0 ? [{ kind: 'skipped', text: `${failed} records failed to read` }] : []),
      // Information, not a fault. Shown whenever no signature is installed, with or without an agent
      // (D151): the hooks speak for the main thread too, since D147.
      ...(hookState === 'drift' ? [HOOK_DRIFT] : []),
      ...(hookState === 'unreadable' ? [HOOK_UNREADABLE] : []),
      ...(hookState === 'disabled' ? [HOOKS_DISABLED] : []),
      ...this.surround.refusedNotices(),
      ...(hookState === 'outdated' ? [HOOK_OUTDATED] : []),
      // A signature proves an install, not a running hook: the person's own answers are the witness (D151).
      ...(hookState === 'ok' && this.pipeline.silent(now, this.surround.installedAt()) ? [HOOK_SILENT] : []),
      ...(failedAt === undefined ? [] : [hookFailed(age(Math.max(0, Math.floor((wallMs - failedAt) / 1000))) ?? '0s')]),
      ...this.surround.noHooks(),
      ...this.surround.justOn(wallMs),
    ];
  }

  draw(viewport: Viewport, wallMs: number): readonly string[] {
    const { pipeline } = this;
    const now = pipeline.now(wallMs);
    const since = mainBlock(pipeline.mainThread);
    const mainBlocked = since === null ? null : age(Math.max(0, Math.floor((now - since) / 1000)));
    const status = { session: pipeline.binding.sessionId, label: this.label, replaying: this.replaying, notices: this.notices(now, wallMs), turn: Math.floor(wallMs / TURN_MS), mainBlocked, mainActive: mainActivityAt(pipeline.mainThread), agentsUnfound: pipeline.agentsUnfound, clock: clockForms(now) };
    const context = this.context?.(wallMs);
    const told = context === undefined ? status : { ...status, elsewhere: context.elsewhere, title: context.title, known: context.known };
    this.last = frame(pipeline.facts, this.health(), now, viewport, this.ui, told, this.looks, this.bodies(now));
    const rows = screenRows(this.last.canvas, this.depth);
    this.surround.drew(this.said);
    return rows;
  }

  /** A key against the last frame. The grid's cursor walks the panes drawn; an open pane walks every
   *  agent, off-screen ones too, in the list's order, so `→` goes to the row below it (D82, D173), and
   *  scrolls no further than `paint` drew. Before any frame, a key has nothing to act on. */
  press(action: Action): void {
    // What `h` installs is the machine's, not a pane's (D314); the surround knows whether a frame offered it.
    if (action === 'hooks') {
      this.surround.installHooks();
      return;
    }
    const last = this.last;
    if (last === null) return;
    this.ui = pressOn(this.ui, action, last, (id) => this.pipeline.facts.instances.has(id));
  }

  /** The last `h`'s refusal, for the CLI to print after the view (D314). */
  get installRefused(): string | null {
    return this.surround.installRefused;
  }

  /** The notice the last frame drew whole, for `Surround.drew`. */
  get said(): readonly string[] {
    const said = this.last?.said ?? null;
    return said === null ? [] : [said];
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
  /** Waits without letting anything else run, as the view ends; a test's own. */
  readonly block?: (ms: number) => void;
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
/**
 * Keys and the wheel draw at most this often (Alex 2026-12-12, the third scroll lag). A trackpad sends a wheel
 * report every 2 to 8 ms, and each drew a whole frame (about 17 KB at 200x60): measured in a pty, 600 reports
 * over 1.2 s wrote 175 frames, 2.9 MB. `descriptorScreen` drops stale frames only when the terminal stops
 * taking bytes, and iTerm2 takes them as fast as they come and paints them later, so it queued every stale
 * frame and kept scrolling after the wheel stopped. Every key still acts at once; only the frame waits, and
 * the newest state is drawn when the wait ends. 16 ms is one frame of a 60 Hz display: nothing drawn faster
 * is seen.
 */
export const KEY_DRAW_MS = 16;
/** How long a key sequence cut short by its chunk waits for the rest. An `ESC` pressed comes alone and never waits, so
 *  this can be long enough for a slow link. */
export const CUT_KEY_MS = 100;
/** At the end, the terminal is given back even behind a frame it hasn't taken: tried this many times. */
const LEAVE_TRIES = 10_000;
/** Of those, this many that wrote nothing, each followed by a wait: about a second in all. With no wait the tries were
 *  over in 0.1 s, and on Linux a paused terminal kept the alternate screen, no cursor and mouse reports (ship run #77). */
const LEAVE_STUCK = 200;
const LEAVE_WAIT_MS = 5;
/** Blocks the thread: the view is ending, and nothing else may run before the terminal is given back. */
const block = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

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
/** An SGR code, the only escape a row of the frame carries. */
const SGR_CODES = /\u001b\[[0-9;:]*m/gu;

/**
 * Draws a frame over the last: home, then every row written in full, its cells over the old ones, with no
 * erase anywhere. A row is padded with spaces to `cols` cells (`screenRows` drops a row's trailing blanks,
 * so a row can be shorter than the screen), and a frame of fewer rows than `height` is padded with blank
 * rows, so each old cell is overwritten by a new one and no blank state sits between two frames.
 *
 * Why no erase. Each row used to be `ESC[2K` and then its text, inside a synchronized update (DEC 2026).
 * A terminal that doesn't hold the update can paint between the erase and the text, and shows the row
 * blank: iTerm2 3.7.7 did so on a random row (Alex 2026-12-02), and did again on every wheel turn inside
 * tmux 3.6a, whose default `terminal-features` has no `sync`, so tmux eats the mode and the outer terminal
 * never sees it (Alex 2026-12-21). Writing over the old cells leaves nothing blank to paint, held or not.
 *
 * The last column. After a character lands in the last column the cursor stays on that column until the
 * next one wraps it. An erase sent then (`ESC[K`, `ESC[J`) starts at the cursor in xterm, iTerm2 and
 * Ghostty, so it took the last cell of every row: each pane's right border and corners, and the view
 * line's clock's last digit (Alex 2026-11-30). Terminal.app puts the cursor past the end there, which is
 * why it did not show. The final `ESC[J` went with the row erase: the last row is full width now, and
 * the frame is `height` rows, so there is nothing below it to clear and no safe place to clear it.
 *
 * The frame is still inside a synchronized update (`ESC[?2026h` to `ESC[?2026l`) for a terminal that does
 * honour it, so it shows whole; one that doesn't ignores both, and a frame cut short by the end of the view
 * is let go by the terminal's own timeout.
 *
 * Width: a row's cells are counted as the pane draws them (`cells`, a wide character two), with its SGR
 * left out. `compose` never puts a wide character across the last column (it draws a space there), so a
 * row is never over `cols`; one that is (a caller's own) is left as it is.
 */
export function paintScreen(rows: readonly string[], cols: number, height: number = rows.length): string {
  const blank = ' '.repeat(Math.max(0, cols));
  const filled = Array.from({ length: Math.max(rows.length, height) }, (_, n) => {
    const row = rows[n];
    if (row === undefined) return blank;
    const short = cols - cells(row.replace(SGR_CODES, ''));
    if (short <= 0) return row;
    // A row that ends in a style is closed first, so the pad is the default ground, not the row's.
    return `${row.endsWith(RESET) || !row.includes('\u001b') ? row : row + RESET}${' '.repeat(short)}`;
  });
  return `${SYNC_ON}\u001b[H${filled.join('\r\n')}${SYNC_OFF}`;
}

export interface Running {
  /** Settles with the exit code once the view ends, whatever ended it. */
  readonly done: Promise<number>;
  /** Ends the view: a signal, or a test. The terminal is restored first. */
  readonly stop: (code: number) => void;
  /** What ended it with code 1, for the CLI to print once the screen is back. */
  readonly failure: () => unknown;
}

export function run(io: Io, view: View): Running {
  const { screen, keyboard } = io;
  let lastDraw = Number.NEGATIVE_INFINITY;
  let wasReplaying = true;
  let pending: { cancel: () => void } | undefined;
  let flushing: { cancel: () => void } | undefined;
  /** A key draw held back by `KEY_DRAW_MS`, waiting for its turn. */
  let keyDraw: { cancel: () => void } | undefined;
  /** A sequence the last chunk cut short: it waits `CUT_KEY_MS` for the rest, then is read as it stands. */
  let cut = '';
  let cutKey: { readonly cancel: () => void } | undefined;
  /** The rows last handed to the screen: a frame the same as it is not sent again (the wheel past a pane's end). */
  let lastRows: string | undefined;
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
    keyDraw?.cancel();
    keyDraw = undefined;
    lastDraw = io.now();
    const painted = paintScreen(view.draw({ cols: screen.columns, rows: screen.rows }, lastDraw), screen.columns, screen.rows);
    // The last frame handed over is either out or waiting whole in `descriptorScreen`, never dropped (only older
    // waiting frames are), so a frame equal to it would paint nothing new.
    if (painted === lastRows) return;
    lastRows = painted;
    screen.write(painted);
    if (flushing === undefined && screen.flush !== undefined && screen.flush() !== 'done') flushing = io.later(guarded(settle(FLUSH_MS * 2)), FLUSH_MS);
  };
  /** Giving the terminal back must finish whatever throws: each step is tried on its own. */
  const attempt = (step: () => unknown) => {
    try {
      step();
      // AUDIT-OK(no_empty_catch): A dead terminal can refuse any of these; the rest still run, and `done` still settles.
    } catch {}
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
  const pressed = (text: string, alone: boolean) => {
    let moved = false;
    for (const press of keys(text)) {
      if (press === 'hooks' && !alone) continue;
      if (press === 'quit') {
        stop(0);
        return;
      }
      view.press(press);
      moved = true;
    }
    if (moved) drawSoon();
  };
  const onKey = guarded((chunk: Buffer | string) => {
    cutKey?.cancel();
    const text = cut + String(chunk);
    // An `ESC` that came alone is the key, pressed: it never waits.
    const at = text === '\u001b' ? text.length : unfinishedAt(text);
    cut = text.slice(at);
    pressed(text.slice(0, at), text === 'h');
    if (cut === '' || over) return;
    cutKey = io.later(guarded(() => {
      const rest = cut;
      cut = '';
      pressed(rest, false);
    }), CUT_KEY_MS);
  });
  /** A key's frame: now when the last draw is `KEY_DRAW_MS` old, otherwise once it is, with whatever state is newest then. */
  const drawSoon = () => {
    if (keyDraw !== undefined) return;
    const wait = lastDraw + KEY_DRAW_MS - io.now();
    // Longer than the budget: the clock was set back, and waiting for it would leave the screen as it is (ship run #78).
    if (wait <= 0 || wait > KEY_DRAW_MS) draw();
    else keyDraw = io.later(guarded(draw), wait);
  };
  // A resize repaints whole even when the rows read the same: the terminal may have reflowed them.
  const onResize = guarded(() => {
    lastRows = undefined;
    draw();
  });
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
    attempt(() => keyDraw?.cancel());
    attempt(() => cutKey?.cancel());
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
      for (let n = 0, stuck = 0; n < LEAVE_TRIES && stuck < LEAVE_STUCK && screen.flush !== undefined; n++) {
        const flushed = screen.flush();
        if (flushed === 'done') break;
        if (flushed !== 'stuck') continue;
        stuck += 1;
        (io.block ?? block)(LEAVE_WAIT_MS);
      }
    });
    finish(code);
  }

  const tick = guarded(() => {
    const { more, changed } = view.step();
    const replaying = view.replaying;
    const since = io.now() - lastDraw;
    const due = since >= DRAW_MS || since < 0;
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
