// The two word tables the pane draws and the theme fence does not read (D336): the report's sources in order,
// and the list's marks. Every other fixed word and mark lives in `@uluops/agent-pane-theme/words`, since the
// validator's fence refuses them in theme text and a drawn word and a fenced word must be one value; a new pane
// word or mark is therefore a release of that package before it is a pane change.
import type { Source } from '@uluops/agent-pane-theme/words';

/** The report's sources, in the order the pane reads them (spec §5.2.5). */
export const SOURCES: readonly Source[] = ['handback', 'final_text', 'transcript_tail'];

/** The list's marks (dashboard §5.1, §5.2): the grid's own where they mean the same (DB-108, DB-115), and the
 *  provisional strip and fold glyphs, chosen at the live-frame read (DB-9, DB-95). */
export const LIST_MARKS = { asking: '⏸', stalled: '◌', yourTurn: '›', live: '●', open: '–', fault: '◇', foldShut: '+', foldOpen: '−' } as const;
