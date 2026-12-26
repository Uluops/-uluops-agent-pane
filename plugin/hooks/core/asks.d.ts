import type { PaneEvent } from './normalize.js';
/** One person-asked prompt: when, about which tool, the digest of the call it asked about, and when it ended. */
export interface Ask {
    readonly id: string;
    readonly t: number;
    readonly tool: string;
    readonly key: string;
    readonly cleared: number | null;
}
/** Every ask of the session: by agent id, and the main thread's apart (written to the spool, not drawn). */
export interface Asks {
    readonly agents: Readonly<Record<string, readonly Ask[]>>;
    readonly main: readonly Ask[];
    /** Asks past `ASKS_CAP`, not held. */
    readonly dropped: number;
}
export declare const NO_ASKS: Asks;
/** The most the pane's spool may hold: past it the pane writes nothing more and says so, and the follower refuses it. */
export declare const SPOOL_R3_CAP: number;
/** How the last write of the pane's spool went. `no-data`: there is no data root to write into, and the pane makes no
 *  folder. `failed`: every try was refused by the file system or beaten by another write. */
export type SpoolOutcome = 'written' | 'refused' | 'over' | 'no-home' | 'no-data' | 'failed';
/** The reason on the spool's `SessionEnd` when the plugin alone was turned off: the session goes on, so the reader
 *  ends nothing by it, and takes it that the pane records this session no longer (run #68). */
export declare const PANE_OFF = "unload";
/** The most asks a session holds, main thread included: each is a spool line, rewritten whole on every ask. */
export declare const ASKS_CAP = 4096;
/** JSON with each object's keys sorted, so two spellings of one input give one digest. */
export declare function stable(value: unknown, depth?: number): string;
/** The digest a call is joined by: its tool and its input, as `PermissionRequest` and `tool.call` both carry. */
export declare function askKey(tool: string, input: unknown): Promise<string>;
/** `asks` with one more, for an agent (`who`) or the main thread (null). At the cap the ended ones are let go, and
 *  with none ended it is counted, not held. What else the caller keeps beside the asks rides through. */
export declare function withAsk<A extends Asks>(held: A, who: string | null, t: number, tool: string, key: string): A;
/** What ended an agent's ask: its own call (by digest), or any new request. */
export type Settle = {
    readonly kind: 'call';
    readonly key: string;
} | {
    readonly kind: 'request';
};
/**
 * `asks` with `who`'s open asks (null: the main thread's) ended at `t` by `how`: a call ends the oldest open ask it matches, asked no later
 * than `t`; a request ends every open ask asked no later than `t`. The same object back when nothing ended, so
 * the caller writes nothing.
 */
export declare function settled<A extends Asks>(asks: A, who: string | null, t: number, how: Settle): A;
/** `asks` with every open one ended at `t`: the plugin is going, and nothing will be there to end them. */
export declare function allSettled<A extends Asks>(asks: A, t: number): A;
/** Whether `who` has an ask open: the hooks read this before an `update`, so an agent with none costs no write. */
export declare function hasOpen(asks: Asks, who: string | null): boolean;
/** The events the view folds for the held asks: a `blocked` at each, an answered call end at each one ended. */
export declare function askEvents(asks: Asks, session: string): PaneEvent[];
/** The session's end as R3 holds it (`session_ended`), for the spool's `SessionEnd`. */
export interface Ended {
    readonly t: number;
    readonly reason: string;
}
/**
 * `spool-r3.jsonl`'s whole text, rebuilt from what is held (D317: one writer, so no lost lines): a
 * `PermissionRequest` per ask, the main thread's included, and the `SessionEnd`, in time order. Each line is made
 * by `spoolRecord`, the settings hook's own allow-list, from the held values as if R3 had not written them (D318):
 * a value it refuses is left out and counted. `agentTypes` names each agent's type where it is known.
 */
export declare function spoolText(asks: Asks, ended: Ended | null, session: string, agentTypes: ReadonlyMap<string, string>): {
    readonly text: string;
    readonly refused: number;
};
