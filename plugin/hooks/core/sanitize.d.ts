/** Cuts to `limit` code points, not UTF-16 units, so a cut can't split a pair. Hidden characters go
 *  first, so a mark that is also hidden (a variation selector) can't hold a stack together. */
export declare function clean(text: string, limit?: number): string;
/** event-0.3's cap on a block's subject, and the most of a tool name any comparison reads. */
export declare const SUBJECT_CAP = 120;
/**
 * A tool's name as it is compared. The pane's own spool holds it cut at `SUBJECT_CAP`, a settings hook's at
 * `NAME_CELLS` (`spool_record.ts`), and a transcript whole, so two of them are the same tool when these are equal, never the names
 * themselves: a name of 121 characters or more read as two tools, and `BLOCKED` stood after a Yes (run #60).
 */
export declare const toolKey: (tool: string) => string;
/** For plain JSON. Keys pass as they are, and a Map or class instance would come back flattened. */
export declare function cleanAll<T>(value: T): T;
/** A report body's display cap (§7.4): past it, a visible line says so. */
export declare const BODY_CAP: number;
/** The line a body cut at `cap` of `total` bytes ends with. */
export declare function truncatedNote(cap: number, total: number): string;
/**
 * A report body as lines for the screen (§7.4). Newlines split it and tabs become spaces, the two
 * layout characters it keeps; every other character passes only if it is printable, and then `clean`.
 * Past `cap` bytes the body is cut, and a last line says how much was.
 */
export declare function cleanBody(text: string, cap?: number): string[];
