/** Where a report's text sits in the transcript (spec §5.2.5): a handback's message, the final text, or
 *  the tail. It names where the text was found, not that the text is true (D232). */
export type Source = 'handback' | 'final_text' | 'transcript_tail';
export declare const SOURCES: readonly Source[];
/** Each source as the pane writes it: the verdict's prefix and the body's label (moved from `tty.ts`). */
export declare const SOURCE_WORDS: Readonly<Record<Source, string>>;
/** The prefix a verdict carries when its fact names no source, or one that is not ours: never nothing, so
 *  a handback can't be claimed by omission (§6.6, run #34 circumvention A3). */
export declare const SOURCE_UNKNOWN = "source unknown";
/** The heads of the report body's labels (`tty.ts`): `no report: transcript tail`, `read with no stop: …`,
 *  `report unavailable: …`. */
export declare const BODY_HEADS: {
    readonly none: "no report";
    readonly unstopped: "read with no stop";
    readonly unavailable: "report unavailable";
};
/** The state cell's glyph per signal (`derive`'s `Signal`), spec-owned (D38). */
export declare const STATE_MARKS: {
    readonly working: "●";
    readonly long_tool: "◷";
    readonly done: "■";
    readonly blocked: "⏸";
    readonly stalled: "◌";
    readonly error: "✖";
};
/** The state cell's word per signal. Null draws the signal's own name, `working` or `done` (§6.5): those
 *  two are words the cell draws too. */
export declare const STATE_WORDS: {
    readonly working: null;
    readonly long_tool: "in tool";
    readonly done: null;
    readonly blocked: "BLOCKED";
    readonly stalled: "STALLED";
    readonly error: "ERROR";
};
/** How a stop came about, when it wasn't the agent handing back: said at every tier (D137). */
export declare const STOPPED_WORDS: {
    readonly interrupt: "interrupted";
    readonly session: "session ended";
};
/**
 * §8.2, §8.8.4: the states a `working` or `done` word may not spell (the `status word` rule, which skips
 * the theme). The prototype's five, plus the words D136 and D137 made spec-owned since: `in tool` on a
 * long call, `interrupted` and `session ended` on a stop that wasn't a hand-back.
 */
export declare const SPEC_WORDS: readonly string[];
/** The captions a layout's labels and a theme's replace. */
export declare const DEFAULT_LABELS: {
    readonly token_meter: "TOKENS";
    readonly file_ledger: "FILES";
    readonly findings: "FINDINGS";
    readonly counters: "ACTIVITY";
    readonly report: "REPORT";
};
/** The words drawn after a number or as a region's state: `2 reported`, `REPORT ready`, `12 read`, `3 tools`. */
export declare const COUNT_WORDS: {
    readonly reported: "reported";
    readonly pending: "pending";
    readonly ready: "ready";
    readonly uncounted: "not counted";
    readonly read: "read";
    readonly written: "written";
    readonly waited: "waited";
    readonly tools: "tools";
};
/** A finding's glyph by severity, worst first; any other word is `unrated`. */
export declare const SEVERITY_MARKS: {
    readonly critical: "▲";
    readonly high: "▲";
    readonly medium: "●";
    readonly low: "○";
    readonly info: "○";
    readonly unrated: "○";
};
/** A file row's tape: a mark per operation, keyed by the word the files header names it with (D175). */
export declare const TAPE: Readonly<Record<string, string>>;
/** The band's marks (`recorder.ts`): the spend sparkline, an open call, the stop, a held prompt, and a
 *  request still open (D277). `⋯` is U+22EF, neutral width; `CUT`'s `…` ends cut text and never sits on a
 *  band, so the two never share a place. */
export declare const BAND_MARKS: {
    readonly spark: "▁▂▃▄▅▆▇";
    readonly open: "▬";
    readonly stop: "■";
    readonly held: "⏸";
    readonly writing: "⋯";
};
/** The dashboard list's spec-owned words (dashboard §5.1): the door line's parts, the zones and the marks the list
 *  draws. A theme cannot re-word them, since they are constants. Only {@link LIST_FENCED}, the distinctive phrases,
 *  join the fence (DB-125): an agent's title is a fenced slot that the list draws beside them, so a title spelling
 *  `your turn` would read as the list's own word; `back`, `last` and `ask(s)` stay out, since fencing them would
 *  refuse an ordinary label such as `Last call`. */
export declare const LIST_WORDS: {
    readonly mainThread: "main thread";
    readonly asks: "asks";
    readonly ask: "ask";
    readonly working: "working";
    readonly nothingWorking: "nothing working";
    readonly turnOver: "turn over";
    readonly back: "back";
    readonly sincePrompt: "since your prompt";
    readonly last: "last";
    readonly nothingWaiting: "nothing waiting";
    readonly noRoom: "no room for details";
    readonly waiting: "WAITING ON YOU";
    readonly rest: "EVERYTHING ELSE";
    readonly asking: "asking";
    readonly yourTurn: "your turn";
    readonly stalled: "stalled";
    readonly headless: "headless";
    readonly ended: "ended";
    readonly unknown: "unknown";
    readonly counting: "counting";
    readonly agents: "agents";
    readonly agentTok: "agent tok";
    readonly failed: "failed to read";
    readonly viewFailed: "view failed";
    readonly error: "error";
    readonly older: "older";
};
/** The list's phrases the theme fence refuses in a slot (DB-125). */
export declare const LIST_FENCED: readonly string[];
/** The list's marks (dashboard §5.1, §5.2): the grid's own where they mean the same (DB-108, DB-115), and the
 *  provisional strip and fold glyphs, chosen at the live-frame read (DB-9, DB-95). */
export declare const LIST_MARKS: {
    readonly asking: "⏸";
    readonly stalled: "◌";
    readonly yourTurn: "›";
    readonly live: "●";
    readonly open: "–";
    readonly fault: "◇";
    readonly foldShut: "+";
    readonly foldOpen: "−";
};
/** Where a fit cut text (`cells.ts`). */
export declare const CUT = "\u2026";
/** The marks paint draws inline: a separator, unknown, the latest action, estimated, lines below, a cut,
 *  the ordinal, a floor or overflow, and a fault. They stay literal at their sites; this declares them. */
export declare const PAINT_MARKS: readonly string[];
/** Every word the fence refuses in a slot field, lower case, sorted (§6.5). Function words are not in it,
 *  and neither are the band's lane names other than `tools`: they label rows and claim no value. */
export declare const PANE_WORDS: readonly string[];
/** Every mark the fence refuses in a drawn field, one character each, sorted. A glyph is not checked
 *  against it: it has its own rule (D231). The tools lane's letters and `( )` are not marks (§6.5). */
export declare const PANE_MARKS: readonly string[];
