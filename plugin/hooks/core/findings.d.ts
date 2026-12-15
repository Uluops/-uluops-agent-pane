import { type Doc } from './gate.js';
import type { PaneEvent } from './normalize.js';
/** Findings kept per report (D79): the largest real report lists 33. Past it, `items_cut` (D142). */
export declare const FINDINGS_CAP = 500;
/** The fence's own regex, kept as the specification `lastFence` is held to (test/findings-fence.test.ts): the last
 *  fenced block, with or without a `json` tag. Never run on a body: each opener's lazy scan runs to the end of the
 *  text, so a body of unclosed openers is quadratic (security review run #48, F11: 256 KB took 1.56 s). */
export declare const FENCE: RegExp;
/**
 * What the last match of `FENCE` captures, found in linear time (n log n at worst), or undefined. The regex's own
 * steps, each kept: an opener is three backticks, then `json` when it follows, then a run of whitespace that must
 * hold a newline; the greedy run tries its last newline first and steps back to earlier ones; the content runs
 * lazily to the first newline-and-three-backticks after it. A match resumes the search after its closer; a failed
 * opener resumes one character on. Where the regex rescans the text for every opener, this finds the closer in a
 * list of every closer's position, made once.
 */
export declare function lastFence(body: string): string | undefined;
/** What a block lists: the first shape it carries, in the order categories, issues, records (D288), at the
 *  top and then under `result`. A longest-of rule let a second list inflate `n`: records won 139 of 264
 *  two-shape reports by 1,124 items. A present list, even an empty one, is the answer. `categories: []`, or
 *  categories none of which carries a `findings` list, is no shape, so the next shape is read (Alex,
 *  2026-12-02). Null means no recognised key, which is not an empty list: only an empty list can print a
 *  zero (§5.2.4). */
export declare function findingsOf(block: unknown): Doc[] | null;
/** The body's last fenced block, parsed. Undefined when there is none or it doesn't parse. */
export declare function blockOf(body: string): unknown;
/** One read's measurements: the shell takes them off the body before it is cleaned or cut. */
export interface ReportRead {
    readonly t_ms: number;
    readonly session_id: string;
    readonly agent: string;
    readonly report_id: string;
    readonly bytes: number;
    readonly sha256: string;
    readonly locator: string;
    readonly source: 'handback' | 'final_text' | 'transcript_tail';
}
/** Report facts for one read: one `report_ready`, carrying what the block lists. */
export declare function reportEvents(m: ReportRead, found: unknown): PaneEvent[];
