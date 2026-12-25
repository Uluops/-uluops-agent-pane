import { type Doc } from './gate.js';
import type { LineRecord } from './ingest.js';
/** The message id of an assistant line, or undefined. */
export declare function messageOf(line: Doc): string | undefined;
/** A plain user line: no tool_result in it. `normalize` decides what it means; this only joins. */
export declare function isStart(line: Doc): boolean;
/** Each assistant line marked with its message's last stamp among `records` (recorder spec D279), in order. */
export declare function marked(records: readonly LineRecord[]): LineRecord[];
/** Where a transcript's reading stands on a fork's inherited lines (D298, D355). Kept per file, reset when it restarts. */
export type ForkRead = 'unread' | 'inherited' | 'own';
/**
 * A fork's transcript opens with copies of its parent's lines, already counted on the parent, so they make no
 * event of any kind (D298). One line in; the line to read out, or none, and where the reading now stands.
 *
 * A fork of the main thread says so in its first line (`fork-context-ref`). A subagent's fork opens like any
 * other agent, so `meta.json`'s `isFork` says it (D355). The inherited lines end at the fork's own prompt: that
 * line also carries the result of the parent's call that made the fork, which is the parent's, so it is
 * taken off and what is left is the fork's start. Should the prompt's opening change, the first reply
 * attributed to the fork ends them too, so an unknown shape loses the start and not the agent.
 *
 * Limits: with no meta.json at the first line, a subagent's fork is read whole, as before. The marks are
 * undocumented: re-run `probe/census/fork_census.py` per Claude Code version.
 */
export declare function forkStep(state: ForkRead, line: Doc, isFork: boolean): {
    readonly state: ForkRead;
    readonly line: Doc | undefined;
};
