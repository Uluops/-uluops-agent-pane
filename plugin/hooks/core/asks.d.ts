import type { PaneEvent } from './normalize.js';
/** One person-asked prompt: when, about which tool, the digest of the call it asked about, and when it ended. */
export interface Ask {
    readonly id: string;
    readonly t: number;
    readonly tool: string;
    readonly key: string;
    readonly cleared: number | null;
}
/** Every subagent's asks of the session, by agent id. */
export interface Asks {
    readonly agents: Readonly<Record<string, readonly Ask[]>>;
    /** Asks past `ASKS_CAP`, not held. */
    readonly dropped: number;
}
export declare const NO_ASKS: Asks;
/** The most asks a session holds: they are one value, written whole on every ask. */
export declare const ASKS_CAP = 4096;
/** JSON with each object's keys sorted, so two spellings of one input give one digest. */
export declare function stable(value: unknown, depth?: number): string;
/** The digest a call is joined by: its tool and its input, as `PermissionRequest` and `tool.call` both carry. */
export declare function askKey(tool: string, input: unknown): Promise<string>;
/** `asks` with one more, for an agent (`who`). At the cap the ended ones are let go, and
 *  with none ended it is counted, not held. What else the caller keeps beside the asks rides through. */
export declare function withAsk<A extends Asks>(held: A, who: string, t: number, tool: string, key: string): A;
/** What ended an agent's ask: its own call (by digest), or any new request. */
export type Settle = {
    readonly kind: 'call';
    readonly key: string;
} | {
    readonly kind: 'request';
};
/**
 * `asks` with `who`'s open asks ended at `t` by `how`: a call ends the oldest open ask it matches, asked no later
 * than `t`; a request ends every open ask asked no later than `t`. The same object back when nothing ended, so
 * the caller writes nothing.
 */
export declare function settled<A extends Asks>(asks: A, who: string, t: number, how: Settle): A;
/** `asks` with every open one ended at `t`: the plugin is going, and nothing will be there to end them. */
export declare function allSettled<A extends Asks>(asks: A, t: number): A;
/** Whether `who` has an ask open: the hooks read this before an `update`, so an agent with none costs no write. */
export declare function hasOpen(asks: Asks, who: string): boolean;
/** The events the view folds for the held asks: a `blocked` at each, an answered call end at each one ended. */
export declare function askEvents(asks: Asks, session: string): PaneEvent[];
