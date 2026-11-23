// The fixed words the pane draws, held in one module that imports nothing (recorder spec §6.5, §6.10).
// P-c2a3 adds the rest of the fence's vocabulary here. P-c2a2 moved the report's provenance first, ahead
// of that part: `ReportFact` keeps a `Source` (§6.6), and `fold` is a stage, which may not import
// `report.ts`, a shell module, where the type was declared.

/** Where a report's text sits in the transcript (spec §5.2.5): a handback's message, the final text, or
 *  the tail. It names where the text was found, not that the text is true (D232). */
export type Source = 'handback' | 'final_text' | 'transcript_tail';

export const SOURCES: readonly Source[] = ['handback', 'final_text', 'transcript_tail'];

/** Each source as the pane writes it: the verdict's prefix and the body's label (moved from `tty.ts`). */
export const SOURCE_WORDS: Readonly<Record<Source, string>> = { handback: 'handback', final_text: 'final text', transcript_tail: 'transcript tail' };

/** The prefix a verdict carries when its fact names no source, or one that is not ours: never nothing, so
 *  a handback can't be claimed by omission (§6.6, run #34 circumvention A3). */
export const SOURCE_UNKNOWN = 'source unknown';
