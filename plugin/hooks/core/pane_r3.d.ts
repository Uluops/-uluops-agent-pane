import { type Asks } from './asks.js';
import { type HeldBody } from './body.js';
import type { Viewport } from './compose.js';
import { type Facts } from './fold.js';
import type { ReportView } from './regions.js';
import { type Frame } from './frame.js';
import { type Action, type Ui } from './interact.js';
import type { PaneEvent } from './normalize.js';
import type { ViewHealth } from './project.js';
import type { ViewNotice } from './view_line.js';
/** What stands in for a state glyph in agent text (D320): the mark `clean` already draws for a character it
 *  replaced, so it reads as replaced, never as a state. */
export declare const NEUTRAL = "\uFFFD";
/** D320: text the model or meta.json wrote, with every state glyph replaced. */
export declare function neutral(text: string): string;
/** The words an agent read from its transcript carries ahead of its task (D316, D320). */
export declare const CAUGHT_UP = "from transcript: ";
/** The task of an agent whose transcript was over 4 MiB and not read. */
export declare const OVER_CAP_TASK = "over 4 MiB, not read";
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
    readonly roster: {
        readonly ids: readonly string[];
        readonly faults: number;
    } | null;
    /** By agent id, and `session` for the session's own events. */
    readonly logs: ReadonlyMap<string, HeldLog>;
    /** The members of `logs` that could not be read, so what they hold is missing from the frame. */
    readonly unread?: readonly string[];
    readonly transcripts: {
        readonly agents: Readonly<Record<string, HeldCaught>>;
        readonly refused: number;
        readonly unread: number;
    } | null;
    /** The bodies held, by agent: only ever the open pane's is read (R3-5). Absent, none was read. Null: not readable. */
    readonly bodies?: ReadonlyMap<string, HeldBody & {
        readonly report?: string | null;
    }> | null;
    /** The person-asked prompts (R3-5, D319), and how many could not be held. Null: not readable. */
    readonly asks?: (Asks & {
        readonly lost?: number;
    }) | null;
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
export declare function labelOf(cwd: string): string;
/** The rows a pane draws: the canvas's runs less its trailing blank rows, so an inline pane fits its tree. The
 *  canvas is not cut: a blank row under the frame is the room it was given. */
export declare function shownRows(runs: readonly (readonly Run[])[]): readonly (readonly Run[])[];
/** The member that holds the session's own events (as `adapt` names it). */
export declare const SESSION_MEMBER = "session";
/** Every event the view folds, in time order: Adapter A's agents, the caught-up agents, an over-cap agent as a
 *  spawn alone (so it is drawn, `~`), and the session's own. Ties keep the order held (a stable sort). */
export declare function heldEvents(held: Held): PaneEvent[];
/** What the view line says that the frame cannot: counted and not shown. */
export declare function heldNotices(held: Held): ViewNotice[];
/** The shell's word on its sources. `hooks` true (R3-5): a person-asked prompt is recorded by the pane's own
 *  `PermissionRequest` hook, so `waited` is a measure it can vouch for (D124). An over-cap agent's tokens are
 *  short, so it prints `~`, and so does one whose read left something out. */
export declare function heldHealth(held: Held): ViewHealth;
/** The open pane's body when nothing is held for it: a live agent's turn ended with no text. */
export declare const NO_TEXT = "no report text";
/** The open pane's body when the value holding it could not be read: never `no report text`, which is a claim. */
export declare const UNREAD_BODY = "the report could not be read";
/** The open pane's body when its transcript is over the cap: R1 reads it, R3 cannot (`$.fs.read`, 4 MiB). */
export declare const OVER_CAP_BODY = "transcript over 4 MiB: agent-pane in a shell reads it";
/**
 * The open pane's body (R3-5), by R1's rule (`tty.ts`'s `bodies`): its report once it has stopped, or for a
 * `stalled` agent with no stop its final text or tail, labelled as read with no stop (D100). A running agent's
 * pane shows none. The body is the one held: a live agent's `turn.complete` text, a caught-up agent's
 * transcript read over `$.fs`; an over-cap transcript says so and names the shell that can read it.
 */
export declare function heldBodies(held: Held, facts: Facts, open: string | null | undefined, now: number): ReadonlyMap<string, ReportView>;
/** The pane's one frame: R1's `frame()` over the held facts, with the terminal's layout and archetypes. */
export declare function paneFrame(held: Held, seat: Seat): Frame;
/** One run of text in one style: what a `Text` takes. Colours are hex, never a theme key. */
export interface Run {
    readonly text: string;
    readonly color?: string;
    readonly backgroundColor?: string;
    readonly bold?: true;
}
/** The canvas as rows of runs: neighbouring cells of one style join, and a wide character's right half (`''`)
 *  is its left half's, so a row's runs take exactly the canvas's cells. */
export declare function runsOf(canvas: Frame['canvas']): Run[][];
/** The cells a row of runs takes. */
export declare function runCells(runs: readonly Run[]): number;
/** A `ui.scroll` as `interact` actions (D321): a move of a page or more is page keys, a smaller one a row each. */
export declare function scrollActions(by: number, bodyRows: number): Action[];
/** The open pane's page, as `pressOn` takes it: its height less its two borders, 1 when no pane is open. The
 *  height is set by the rows and the agents alone, never the width (`arrange`, the open branch), so a frame
 *  rebuilt at the body's rows and any width gives the page the person sees. */
export declare function pageOf(last: Frame): number;
/** Lines of the open pane past its page: how far it scrolls (`pressOn`'s last scroll), 0 when none does. */
export declare function scrollRoom(last: Frame): number;
/** A `ui.scroll` folded by `interact` (D321): its moves (`scrollActions`), with `room` the scroll room the tree's
 *  padding carried back (`contentRows − bodyRows`) and `page` the open pane's. The scroll starts from what can be
 *  drawn, as `pressOn` starts it (D143). */
export declare function scrollUi(ui: Ui, by: number, bodyRows: number, room: number, page: number): Ui;
/** A Button of the pane's key row: its hotkey, label and what it does. */
export interface KeyButton {
    readonly action: Action;
    readonly hotkey: string;
    readonly label: string;
}
/**
 * The Buttons that fit `cols`, one cell apart: open or close, whichever applies, before next and prev (only
 * among two or more agents); the
 * grid's key only when the frame drew strips (it hides a row, D214). Dropped from the end when they do not fit,
 * so the narrowest body (28, VS Code) keeps the three that move and open.
 */
export declare function buttonsFor(last: Frame, ui: Ui, cols: number, has: (id: string) => boolean): KeyButton[];
