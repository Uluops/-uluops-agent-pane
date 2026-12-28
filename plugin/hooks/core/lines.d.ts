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
/** The harness's own opening of a fork's prompt: the line that ends the inherited lines (T-6: 21 of 21 forks, 0 of 5,038 others). */
export declare const FORK_PROMPT = "<fork-boilerplate>";
/** Whether a line is a fork's own prompt. */
export declare const opensFork: (line: Doc) => boolean;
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
 * With no meta.json at the first line a subagent's fork is read whole. What finds that out, the late meta.json or the
 * fork's own prompt (`opensFork`), has it read again as a fork (`Ingest.misread`; ship run #77). The marks are
 * undocumented: re-run `probe/census/fork_census.py` per Claude Code version (in the spec's folder: DEVELOP.md, Reading the comments).
 */
export declare function forkStep(state: ForkRead, line: Doc, isFork: boolean): {
    readonly state: ForkRead;
    readonly line: Doc | undefined;
};
