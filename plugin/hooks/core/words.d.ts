import type { Source } from './agent-pane-theme/words.js';
/** The report's sources, in the order the pane reads them (spec §5.2.5). */
export declare const SOURCES: readonly Source[];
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
