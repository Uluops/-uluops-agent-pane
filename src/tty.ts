// The shell for a terminal (pipeline §1.1): the one module that reads the clock, the keyboard and the
// screen. `Follower` holds what a view knows and touches no terminal; `run` drives one. Keys beyond
// quitting are `interact`'s (U14). Colour is drawn at the depth the CLI read from the environment, and
// only the state cell is coloured (D140); `none` draws plain text.
import type { Binding, Notice } from './binding.js';
import type { Viewport } from './compose.js';
import { DEFAULT_LAYOUT } from './default_layout.js';
import { foldAll, NO_FACTS, type Facts } from './fold.js';
import { frame, type Looks } from './frame.js';
import { Ingest } from './ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from './normalize.js';
import type { ViewHealth } from './project.js';
import type { Theme } from './resolve.js';
import { clean } from './sanitize.js';
import { screenRows, type Depth } from './style.js';
import type { ViewNotice } from './view_line.js';

/** Live, a poll a quarter-second apart; replaying, at once while there is more to read. */
export const POLL_MS = 250;
/** The screen draws at most this often while replaying, and at least this often live (§5.3). */
export const DRAW_MS = 1000;

/** A label is cleaned and capped like an agent's name (§8.4.6, D114). */
const LABEL_CAP = 128;

/** The archetype every unthemed agent binds to until the shipped set lands (U20). */
const ARCHETYPES: ReadonlyMap<unknown, Theme> = new Map([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]);
/** Short, so the counts and `+n off screen` still fit beside it at 80 columns (D132). */
const NO_HOOKS: ViewNotice = { kind: 'hooks', text: 'no hooks' };
/** How long the notice slot holds one notice before it turns to the next (D131). */
export const TURN_MS = 4000;

export interface FollowOptions {
  /** `--label`: the view line's name for the session (D114). Cleaned and capped like a name. */
  readonly label?: string;
  /** `--plain`: voice off, so plain words everywhere (layout spec §6). */
  readonly plain?: boolean;
  /** How many colours to draw with, from `depthOf`. Absent, none. */
  readonly depth?: Depth;
}

function add(into: Map<string, number>, from: ReadonlyMap<string, number>): void {
  for (const [id, n] of from) into.set(id, (into.get(id) ?? 0) + n);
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

  constructor(
    private readonly binding: Binding,
    private readonly bindNotices: readonly Notice[],
    options: FollowOptions = {},
  ) {
    this.ingest = new Ingest(binding);
    this.label = options.label === undefined ? binding.label : clean(options.label, LABEL_CAP);
    this.depth = options.depth ?? 'none';
    this.looks = { layout: options.plain === true ? { ...DEFAULT_LAYOUT, voice: false } : DEFAULT_LAYOUT, themes: [], archetypes: ARCHETYPES };
  }

  get replaying(): boolean {
    return this.ingest.replaying;
  }

  /** One poll. `more` says to poll again at once; `changed`, that something arrived. */
  step(): { readonly more: boolean; readonly changed: boolean } {
    const { records, more } = this.ingest.poll();
    const events: PaneEvent[] = [];
    for (const record of records) {
      try {
        const next = normalize(record, this.carry);
        this.carry = next.carry;
        events.push(...next.events);
      } catch {
        // The record is what failed, so nothing in it can be trusted to name its agent.
        const named: unknown = record.event === 'line' ? record.agent : (record.payload as { agent_id?: unknown } | null)?.agent_id;
        const agent = typeof named === 'string' ? named : 'unknown';
        this.failed.set(agent, (this.failed.get(agent) ?? 0) + 1);
      }
    }
    if (events.length > 0) this.facts = foldAll(this.facts, events);
    return { more, changed: records.length > 0 };
  }

  health(): ViewHealth {
    const { tokens, skipped, lostBlocks } = this.ingest.health;
    const all = new Map<string, number>();
    for (const part of [skipped, this.facts.skipped, this.failed]) add(all, part);
    return { tokens, hooks: false, skipped: all, lostBlocks, versions: new Map() };
  }

  notices(now: number): ViewNotice[] {
    const failed = [...this.failed.values()].reduce((sum, n) => sum + n, 0);
    return [
      ...this.bindNotices,
      ...this.ingest.notices(now),
      ...(failed > 0 ? [{ kind: 'skipped', text: `${failed} records failed to read` }] : []),
      // Information, not a fault, and only once there is an agent it would have spoken for (§7.5).
      ...(this.facts.instances.size > 0 ? [NO_HOOKS] : []),
    ];
  }

  draw(viewport: Viewport, wallMs: number): readonly string[] {
    const now = this.ingest.now(wallMs);
    const status = { session: this.binding.sessionId, label: this.label, replaying: this.replaying, notices: this.notices(now), turn: Math.floor(wallMs / TURN_MS) };
    return screenRows(frame(this.facts, this.health(), now, viewport, {}, status, this.looks).canvas, this.depth);
  }
}

export interface Screen {
  readonly isTTY: boolean;
  readonly columns: number;
  readonly rows: number;
  write(text: string): unknown;
  on(event: 'resize', listener: () => void): unknown;
  off(event: 'resize', listener: () => void): unknown;
}

export interface Keyboard {
  readonly isTTY: boolean;
  setRawMode(raw: boolean): unknown;
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  off(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  resume(): unknown;
  pause(): unknown;
}

export interface Io {
  readonly screen: Screen;
  readonly keyboard: Keyboard;
  readonly now: () => number;
  readonly later: (run: () => void, ms: number) => { readonly cancel: () => void };
}

const ENTER = '\u001b[?1049h\u001b[?25l';
const LEAVE = '\u001b[?25h\u001b[?1049l';
const QUIT_KEYS: readonly string[] = ['q', 'Q', '\u0003'];

/** Draws a frame over the last: home, each row cleared to its end, and everything below cleared. */
export function paintScreen(rows: readonly string[]): string {
  return `\u001b[H${rows.map((row) => `${row}\u001b[K`).join('\r\n')}\u001b[J`;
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
  let finish: (code: number) => void = () => undefined;
  const done = new Promise<number>((settle) => {
    finish = settle;
  });
  let over = false;
  let failure: unknown;

  const draw = () => {
    lastDraw = io.now();
    screen.write(paintScreen(follower.draw({ cols: screen.columns, rows: screen.rows }, lastDraw)));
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
  const guarded = (step: () => void) => () => {
    if (over) return;
    try {
      step();
    } catch (error) {
      failure = error;
      stop(1);
    }
  };
  const onKey = (chunk: Buffer | string) => {
    if (QUIT_KEYS.some((key) => String(chunk).includes(key))) stop(0);
  };
  const onResize = guarded(draw);

  function stop(code: number): void {
    if (over) return;
    over = true;
    attempt(() => pending?.cancel());
    attempt(() => keyboard.off('data', onKey));
    attempt(() => screen.off('resize', onResize));
    if (keyboard.isTTY) attempt(() => keyboard.setRawMode(false));
    attempt(() => keyboard.pause());
    attempt(() => screen.write(LEAVE));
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
    screen.write(ENTER);
    if (keyboard.isTTY) keyboard.setRawMode(true);
    keyboard.on('data', onKey);
    keyboard.resume();
    screen.on('resize', onResize);
  })();
  tick();
  return { done, stop, failure: () => failure };
}
