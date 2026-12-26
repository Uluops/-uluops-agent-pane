import { type Layout } from './apply_layout.js';
import { type Plan } from './arrange.js';
import { type Canvas, type Viewport } from './compose.js';
import type { Facts } from './fold.js';
import type { Ui } from './interact.js';
import { type Look, type ReportView } from './paint.js';
import { type ViewHealth } from './project.js';
import { type KeyPart, type Scale } from './recorder.js';
import { type Candidate, type Theme } from './resolve.js';
import { type ViewNotice } from './view_line.js';
export interface Status {
    readonly session: string;
    readonly label: string;
    readonly replaying: boolean;
    readonly notices: readonly ViewNotice[];
    /** The notice slot's turn (D131). */
    readonly turn?: number;
    /** The main thread's open prompt, by age (D147). */
    readonly mainBlocked?: string | null;
    /** When the main thread last acted, in ms (`mainActivityAt`: a request, a call or a spool prompt, DB-39): a session end it works after no longer stands (spec 6.2). */
    readonly mainActive?: number | null;
    /** An agent ran and none of its files is there (`Ingest.agentsUnfound`): an empty grid says so, not `no subagents yet` (PC-7). */
    readonly agentsUnfound?: boolean;
    /** False where no key works, as in `preview`'s printed frame (D170). */
    readonly keys?: boolean;
    /** The view line's clock, its forms widest first, formatted by the shell from `now` (`clockForms`). Absent, none. */
    readonly clock?: readonly string[];
    /** Other listed sessions asking, on a dashboard (dashboard §3, §5.4): handed to `ViewState.elsewhere`. */
    readonly elsewhere?: number;
    /** The session's title, on a dashboard (§5.1 Identity): handed to `ViewState.title`. */
    readonly title?: string | null;
    /** A dashboard row's last known counts (§0): while replaying, the view line reads them, not a half-read fold's. */
    readonly known?: {
        readonly running: number;
        readonly finished: number;
    } | null;
}
export interface Looks {
    readonly layout: Layout;
    readonly themes: readonly Candidate[];
    readonly archetypes: ReadonlyMap<unknown, Theme>;
}
export interface Frame {
    readonly plan: Plan;
    /** The frame as plain text, which is what reaches a terminal without colour. */
    readonly rows: readonly string[];
    /** The same frame as cells and their marks, for the painter to colour (U13b). */
    readonly canvas: Canvas;
    /** Each placed pane's line count, which `interact` clamps scroll by (D82). */
    readonly painted: ReadonlyMap<string, number>;
    /** The cursor as drawn: the asked-for pane if it is drawn, else the first, else none (D82). */
    readonly cursor: string | null;
    /** Every agent in the order a list reads, which an open pane walks (D173). */
    readonly order: readonly string[];
    /** The view line's notice when it was drawn whole, else null: what `h` may act on (`Surround.drew`). */
    readonly said: string | null;
}
/** A theme's captions and closing line, for `paint` (D156). A loaded theme passed the validator, so the
 *  shape is checked here only against a hand-built one: anything else reads as plain. `paint` uses them
 *  only where the tier carries voice, so `--plain` keeps the pane's own words (colour is not words, D251). */
export declare function lookOf(theme: Theme): Look;
/** What a session with no subagents says, by whether it has ended; the short form where the long one would be cut. */
export declare const NO_AGENTS: {
    readonly live: readonly ["no subagents yet · each gets a pane here when the session starts one", "no subagents yet"];
    readonly unfound: readonly ["subagents ran, but their files can't be found", "subagent files not found"];
    readonly ended: readonly ["no subagents: this session started none", "no subagents"];
};
/** The strips' key parts merged by glyph, so each glyph appears once whichever panes drew it (D214); a
 *  part with no glyph merges by its text. The spend scale's value is the frame's. */
export declare function gridKey(keyed: readonly (readonly KeyPart[])[], scale: Scale | undefined): KeyPart[];
export declare function frame(facts: Facts, health: ViewHealth, now: number, viewport: Viewport, ui: Ui, status: Status, looks: Looks, 
/** Bodies the shell read, by agent: only ever the open pane's (spec §7.1). */
bodies?: ReadonlyMap<string, ReportView>): Frame;
