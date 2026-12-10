// The fixed words and marks the pane draws as a claim about a fact, held in one module that imports
// nothing (recorder spec §6.5, §6.10). The modules that draw them import them from here, and the theme
// validator's fence refuses them in theme text, so a drawn word and a fenced word are one value: a word
// added here is fenced from then on, and the snapshot in `test/words.test.ts` makes that a deliberate edit.
//
// The fence is accident prevention, not a trust boundary (Alex 2026-11-21): it keeps a theme's label from
// reading as a count or a state by accident. Look-alike letters, synonyms and compatibility forms pass it,
// by statement. Words drawn from literals elsewhere are not fenced, and nothing finds them (§6.5).
//
// P-c2a2 moved the report's provenance here first: `ReportFact` keeps a `Source` (§6.6), and `fold` is a
// stage, which may not import `report.ts`, a shell module, where the type was declared.

/** Where a report's text sits in the transcript (spec §5.2.5): a handback's message, the final text, or
 *  the tail. It names where the text was found, not that the text is true (D232). */
export type Source = 'handback' | 'final_text' | 'transcript_tail';

export const SOURCES: readonly Source[] = ['handback', 'final_text', 'transcript_tail'];

/** Each source as the pane writes it: the verdict's prefix and the body's label (moved from `tty.ts`). */
export const SOURCE_WORDS: Readonly<Record<Source, string>> = { handback: 'handback', final_text: 'final text', transcript_tail: 'transcript tail' };

/** The prefix a verdict carries when its fact names no source, or one that is not ours: never nothing, so
 *  a handback can't be claimed by omission (§6.6, run #34 circumvention A3). */
export const SOURCE_UNKNOWN = 'source unknown';

/** The heads of the report body's labels (`tty.ts`): `no report: transcript tail`, `read with no stop: …`,
 *  `report unavailable: …`. */
export const BODY_HEADS = { none: 'no report', unstopped: 'read with no stop', unavailable: 'report unavailable' } as const;

/** The state cell's glyph per signal (`derive`'s `Signal`), spec-owned (D38). */
export const STATE_MARKS = { working: '●', long_tool: '◷', done: '■', blocked: '⏸', stalled: '◌', error: '✖' } as const;

/** The state cell's word per signal. Null draws the signal's own name, `working` or `done` (§6.5): those
 *  two are words the cell draws too. */
export const STATE_WORDS = { working: null, long_tool: 'in tool', done: null, blocked: 'BLOCKED', stalled: 'STALLED', error: 'ERROR' } as const;

/** How a stop came about, when it wasn't the agent handing back: said at every tier (D137). */
export const STOPPED_WORDS = { interrupt: 'interrupted', session: 'session ended' } as const;

/**
 * §8.2, §8.8.4: the states a `working` or `done` word may not spell (the `status word` rule, which skips
 * the theme). The prototype's five, plus the words D136 and D137 made spec-owned since: `in tool` on a
 * long call, `interrupted` and `session ended` on a stop that wasn't a hand-back.
 */
export const SPEC_WORDS: readonly string[] = ['blocked', 'stalled', 'error', 'failed', 'failing', 'interrupted', 'in tool', 'session ended'];

/** The captions a layout's labels and a theme's replace. */
export const DEFAULT_LABELS = { token_meter: 'TOKENS', file_ledger: 'FILES', findings: 'FINDINGS', counters: 'ACTIVITY', report: 'REPORT' } as const;

/** The words drawn after a number or as a region's state: `2 reported`, `REPORT ready`, `12 read`, `3 tools`. */
export const COUNT_WORDS = {
  reported: 'reported',
  pending: 'pending',
  ready: 'ready',
  uncounted: 'not counted',
  read: 'read',
  written: 'written',
  waited: 'waited',
  tools: 'tools',
} as const;

/** A finding's glyph by severity, worst first; any other word is `unrated`. */
export const SEVERITY_MARKS = { critical: '▲', high: '▲', medium: '●', low: '○', info: '○', unrated: '○' } as const;

/** A file row's tape: a mark per operation, keyed by the word the files header names it with (D175). */
export const TAPE: Readonly<Record<string, string>> = { read: '·', search: '∘', glob: '✻', edit: '▪', write: '█' };

/** The band's marks (`recorder.ts`): the spend sparkline, an open call, the stop, a held prompt, and a
 *  request still open (D277). `⋯` is U+22EF, neutral width; `CUT`'s `…` ends cut text and never sits on a
 *  band, so the two never share a place. */
export const BAND_MARKS = { spark: '▁▂▃▄▅▆▇', open: '▬', stop: '■', held: '⏸', writing: '⋯' } as const;

/** The dashboard list's spec-owned words (dashboard §5.1): the door line's parts, the zones and the marks the list
 *  draws. A theme cannot re-word them, since they are constants. Only {@link LIST_FENCED}, the distinctive phrases,
 *  join the fence (DB-125): an agent's title is a fenced slot that the list draws beside them, so a title spelling
 *  `your turn` would read as the list's own word; `back`, `last` and `ask(s)` stay out, since fencing them would
 *  refuse an ordinary label such as `Last call`. */
export const LIST_WORDS = {
  mainThread: 'main thread',
  asks: 'asks',
  ask: 'ask',
  working: 'working',
  nothingWorking: 'nothing working',
  turnOver: 'turn over',
  back: 'back',
  sincePrompt: 'since your prompt',
  last: 'last',
  nothingWaiting: 'nothing waiting',
  noRoom: 'no room for details',
  waiting: 'WAITING ON YOU',
  rest: 'EVERYTHING ELSE',
  asking: 'asking',
  yourTurn: 'your turn',
  stalled: 'stalled',
  headless: 'headless',
  ended: 'ended',
  unknown: 'unknown',
  counting: 'counting',
  agents: 'agents',
  agentTok: 'agent tok',
  failed: 'failed to read',
  viewFailed: 'view failed',
  error: 'error',
  older: 'older',
} as const;

/** The list's phrases the theme fence refuses in a slot (DB-125). */
export const LIST_FENCED: readonly string[] = [
  LIST_WORDS.asking,
  LIST_WORDS.yourTurn,
  LIST_WORDS.mainThread,
  LIST_WORDS.nothingWorking,
  LIST_WORDS.nothingWaiting,
  LIST_WORDS.turnOver,
  LIST_WORDS.sincePrompt,
  LIST_WORDS.noRoom,
];

/** The list's marks (dashboard §5.1, §5.2): the grid's own where they mean the same (DB-108, DB-115), and the
 *  provisional strip and fold glyphs, chosen at the live-frame read (DB-9, DB-95). */
export const LIST_MARKS = { asking: '⏸', stalled: '◌', yourTurn: '›', live: '●', open: '–', fault: '◇', foldShut: '+', foldOpen: '−' } as const;

/** Where a fit cut text (`cells.ts`). */
export const CUT = '…';

/** The marks paint draws inline: a separator, unknown, the latest action, estimated, lines below, a cut,
 *  the ordinal, a floor or overflow, and a fault. They stay literal at their sites; this declares them. */
export const PAINT_MARKS: readonly string[] = ['·', '—', '›', '~', '↓', CUT, '#', '+', '⚠'];

const lower = (word: string): string => word.toLowerCase();

/** Every word the fence refuses in a slot field, lower case, sorted (§6.5). Function words are not in it,
 *  and neither are the band's lane names other than `tools`: they label rows and claim no value. */
export const PANE_WORDS: readonly string[] = [
  ...new Set(
    [
      ...Object.values(STATE_WORDS).filter((word): word is Exclude<typeof word, null> => word !== null),
      'working',
      'done',
      ...Object.values(STOPPED_WORDS),
      ...SPEC_WORDS,
      ...Object.values(DEFAULT_LABELS),
      ...Object.values(SOURCE_WORDS),
      SOURCE_UNKNOWN,
      ...Object.values(BODY_HEADS),
      ...Object.values(COUNT_WORDS),
      ...LIST_FENCED,
    ].map(lower),
  ),
].sort();

/** Every mark the fence refuses in a drawn field, one character each, sorted. A glyph is not checked
 *  against it: it has its own rule (D231). The tools lane's letters and `( )` are not marks (§6.5). */
export const PANE_MARKS: readonly string[] = [
  ...new Set([
    ...Object.values(STATE_MARKS),
    ...Object.values(SEVERITY_MARKS),
    ...Object.values(TAPE),
    ...Array.from(BAND_MARKS.spark),
    BAND_MARKS.open,
    BAND_MARKS.stop,
    BAND_MARKS.held,
    BAND_MARKS.writing,
    ...PAINT_MARKS,
  ]),
].sort();
