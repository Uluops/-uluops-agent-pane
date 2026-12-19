/** The report's sources, in the order the pane reads them (spec §5.2.5). */
export const SOURCES = ['handback', 'final_text', 'transcript_tail'];
/** The list's marks (dashboard §5.1, §5.2): the grid's own where they mean the same (DB-108, DB-115), and the
 *  provisional strip and fold glyphs, chosen at the live-frame read (DB-9, DB-95). */
export const LIST_MARKS = { asking: '⏸', stalled: '◌', yourTurn: '›', live: '●', open: '–', fault: '◇', foldShut: '+', foldOpen: '−' };
