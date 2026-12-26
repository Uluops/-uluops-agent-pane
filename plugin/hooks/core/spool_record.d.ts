/** The two hooks (D63). Anything else a payload names is not ours to keep. */
export declare const HOOK_EVENTS: readonly string[];
/** Names cut here, which is what keeps a spool line short enough for `O_APPEND` to keep whole (D79). */
export declare const NAME_CELLS = 128;
/** And here, in UTF-8: zero-cell characters (combining marks) cost bytes but no cells. */
export declare const NAME_BYTES = 512;
/** event-0.3's cap on a block's subject, and the most of a tool name any comparison reads. */
export declare const SUBJECT_CAP = 120;
/**
 * A tool's name as it is compared. The pane's own spool holds it cut at `SUBJECT_CAP`, a settings hook's at
 * `NAME_CELLS`, and a transcript whole, so two of them are the same tool when these are equal, never the names
 * themselves: a name of 121 characters or more read as two tools, and `BLOCKED` stood after a Yes (run #60).
 */
export declare const toolKey: (tool: string) => string;
/**
 * The allow-list (§5.3): the hook's name, the ids, `tool_name`, `agent_type`, `SessionEnd`'s `reason`,
 * and the time it arrived. No content, no paths, no prompts. Undefined for a payload that isn't one
 * of the two hooks or names no valid session, so nothing is written for it.
 */
export declare function spoolRecord(payload: unknown, tRecvMs: number): string | undefined;
