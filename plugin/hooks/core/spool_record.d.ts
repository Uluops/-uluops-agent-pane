/** The two hooks (D63). Anything else a payload names is not ours to keep. */
export declare const HOOK_EVENTS: readonly string[];
/** Names cut here, which is what keeps a spool line short enough for `O_APPEND` to keep whole (D79). */
export declare const NAME_CELLS = 128;
/** And here, in UTF-8: zero-cell characters (combining marks) cost bytes but no cells. */
export declare const NAME_BYTES = 512;
/**
 * The allow-list (§5.3): the hook's name, the ids, `tool_name`, `agent_type`, `SessionEnd`'s `reason`,
 * and the time it arrived. No content, no paths, no prompts. Undefined for a payload that isn't one
 * of the two hooks or names no valid session, so nothing is written for it.
 */
export declare function spoolRecord(payload: unknown, tRecvMs: number): string | undefined;
