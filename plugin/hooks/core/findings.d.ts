import { type Doc } from './gate.js';
import type { PaneEvent } from './normalize.js';
/** Findings kept per report (D79): the largest real report lists 33. Past it, `items_cut` (D142). */
export declare const FINDINGS_CAP = 500;
/** Fences searched for the JSON block, counted from the end of the report. The most any real report had was 22
 *  (census 2026-12-22); the title hook (`uluops-scripts`, finding-titles) holds the same number. It bounds the
 *  search: at most 496 parses, whatever the body holds. */
export declare const FENCE_CAP = 32;
/**
 * The last fenced span of a body that parses as a JSON object, or undefined (decided 2026-12-22,
 * uluops-scripts-remediation decision 7). Openers are tried from the last fence back and, for each, closers from
 * the nearest on. Pairing fences is not enough: a sample tagged with another language, or an indented one, leaves
 * the fences unpaired, and prose and code don't parse as an object where the JSON does. A broken last block
 * therefore falls back to an earlier one that parses, which can be an example and not the report's result.
 *
 * The body is agent-written, so the work is bounded (security review run #48, F11): the last `FENCE_CAP` fences,
 * and no parse of a span that doesn't open with `{`, which also means what parses is an object.
 */
export declare function lastJsonBlock(body: string): Doc | undefined;
/** What a block lists: the first shape it carries, in the order categories, issues, records (D288), at the
 *  top and then under `result`. A longest-of rule let a second list inflate `n`: records won 139 of 264
 *  two-shape reports by 1,124 items. A present list, even an empty one, is the answer. `categories: []`, or
 *  categories none of which carries a `findings` list, is no shape, so the next shape is read (Alex,
 *  2026-12-02). Null means no recognised key, which is not an empty list: only an empty list can print a
 *  zero (§5.2.4). */
export declare function findingsOf(block: unknown): Doc[] | null;
/** The body's JSON block, or undefined when it has none. */
export declare function blockOf(body: string): Doc | undefined;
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
