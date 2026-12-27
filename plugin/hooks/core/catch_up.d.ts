import { type HeldBody } from './body.js';
import { type PaneEvent } from './normalize.js';
/** One `$.fs.read` takes at most 4 MiB. 2.1.354 can read a larger file by ranges; this reads none, so a larger transcript is
 *  not caught up. */
export declare const TRANSCRIPT_CAP: number;
/** What one agent file and its meta.json came to. */
export interface CaughtUp {
    readonly events: PaneEvent[];
    /** The agent's name from meta.json, or null when it gave none. */
    readonly name: string | null;
    /** Lines that made nothing and should have: unparsed, refused by the gate, or a usage line of another type. */
    readonly skipped: number;
    /** Blocks the gate took off a line, by kind. */
    readonly lostBlocks: Readonly<Record<string, number>>;
    /** The source the gate stopped, and the field that stopped it, if one did. */
    readonly stopped: Readonly<Record<string, string>>;
    /** Characters after the last newline: a line still being written, left for the next read. */
    readonly unfinished: number;
    /** The body by §5.2.5's order (`bodyOf`), cut to `BODY_CAP`, or null when nothing reads as text (R3-5). */
    readonly body: HeldBody | null;
    /** The whole body's text, uncut, for `report_ready`'s measure; null with no body. */
    readonly bodyText: string | null;
    /** Whether the agent has stopped, and when its report is timed: the body's last line, else its stop. */
    readonly done: boolean;
    readonly reportAt: number;
}
/** The input: the agent's file as text, and its meta.json as parsed: undefined when absent, null when it could not be read. */
export interface CatchUpInput {
    readonly session: string;
    readonly agent: string;
    readonly text: string;
    readonly meta?: unknown;
    /** meta.json's mtime, which times a `finished` flip, as `Ingest.readMeta` does. */
    readonly metaMtimeMs?: number;
}
/**
 * The agent's name from meta.json, as it may be drawn: collapsed, cleaned (§7.4) and capped as `normalize` caps
 * `agent_spawned`'s name, or null when meta.json gives none (run #47: the raw name was kept in `$.state`).
 */
export declare function nameOf(meta: unknown): string | null;
/**
 * One agent's transcript, read whole, to event-0.3 events. A line counts only at its newline, as `Tail`
 * reads it, so a half-written last line waits. Never throws: what cannot be read is counted.
 */
export declare function catchUp(input: CatchUpInput): CaughtUp;
