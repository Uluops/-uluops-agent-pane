import { type CountersNode, type FilesNode, type FindingsNode, type HeaderNode, type PaneTree, type RecorderNode, type RegionNode, type ReportNode, type TokenNode } from './apply_layout.js';
import { type KeyPart, type Scale, type StripSpan } from './recorder.js';
import type { SpanRole, StyledLine } from './style.js';
export declare const GAP = "  ";
export declare const TITLE_FLOOR = 8;
/** Sharing a line, the action keeps this many cells or the tally waits: the action outranks it (D105),
 *  and `› …` answers nothing (D130). A p90 tally of 29 shares a line from 43 columns. */
export declare const ACTION_FLOOR = 12;
export interface Surface {
    readonly width: number;
    /** A row's columns, measured over every agent in the view (D180). Absent, a row spaces its own cells. */
    readonly columns?: RowColumns;
    /** Lines inside the border. Absent, nothing is spare, so the counters keep to one line. */
    readonly rows?: number;
    /** A report's body, read and sanitized by the shell for the open pane only (spec §7.1). */
    readonly report?: ReportView;
    /** The open pane, as `frame` places it (`placement.scroll`), not a grid `focus` member: only it draws a
     *  theme's icon at 24×24 (§8.7, D331). Absent, a grid pane. */
    readonly open?: boolean;
    /** The band's span, which `frame` passes to the open pane only (recorder spec §4). Absent, no band. */
    readonly span?: StripSpan;
    /** The frame's one spend scale (recorder spec §5.3, D190). Absent, the band scales to its own top. */
    readonly scale?: Scale;
    /** A `focus` pane's own life, built by `frame` (recorder spec §6.4, D222): the header's elapsed time,
     *  and on the open pane the band's span too. Absent, the elapsed time draws `—`. */
    readonly life?: StripSpan;
    /** The widest ordinal in the view, `#N`, in cells: row 1 reserves it, since a late name can change a
     *  pane's own once (recorder spec §6.5). Absent, the pane's own. */
    readonly ordinal?: number;
}
/**
 * D180 (Alex 2026-11-15). The rows under an open pane, or beside a grid, read as a table: each cell
 * starts where the same cell starts on every other row, under a heading line that names the columns.
 * Widths come from every agent in the view, shown or not, so columns hold still as agents finish,
 * move or scroll; the name's is capped and a longer name clips. Under the heading the cells drop the
 * words it already says (`79%`, `pending`); a count keeps `reported`, the mark of whose claim it is.
 */
export interface RowColumns {
    readonly name: number;
    readonly status: number;
    readonly total: number;
    readonly findings: number;
}
/** What the shell read for the open pane: the body's lines, and what to say about them. */
export interface ReportView {
    /** `no report: transcript tail`, `read with no stop: …`, or why nothing could be read. */
    readonly label: string | null;
    readonly lines: readonly string[];
}
/** The theme's words for a view: captions over data regions, and the report's closing line. Only
 *  `paint` reads them, so the tree stays profile-blind (D18). */
export interface Look {
    readonly labels: Readonly<Partial<Record<Captioned, string>>>;
    readonly closing: string | null;
}
/** The regions a theme may caption. Not the meter: it is the region made of numbers, and a persona
 *  caption over it decorates the one place a reader goes to count (D163). Nor the header, which has none. */
export type Captioned = 'file_ledger' | 'findings' | 'counters' | 'report';
export declare const CAPTIONED: ReadonlySet<string>;
/** Where the head's total starts, after the caption. The bar and legend start at the caption's own column,
 *  under it (D182): indented to the total, they left the meter's first 9 cells empty on every pane. */
export declare const METER_INDENT = 9;
/** The bar's least width where the pane has room for it (layout §4.5, D26). */
export declare const BAR_FLOOR = 30;
export declare const INDENT = "  ";
/** Spec layout §4.5: a block per token kind, so the bar reads without colour. */
export declare const BLOCKS: Readonly<Record<string, string>>;
/** What each block is, beside it in the legend (D175). `cache write` is what `▓` adds; the head's share is
 *  `cache read`, so the two can't be read as one. */
export declare const NAMES: Readonly<Record<string, string>>;
/** A part of a line: plain text, which draws ink, or text with its spans (recorder spec §7.2). */
export type Part = string | StyledLine;
/** Text that takes no role: ink. A fresh line each call, since a caller may push spans onto it. */
export declare const plain: (text?: string) => StyledLine;
/**
 * Text that takes one role over all of it (D246).
 *
 * @param text The text.
 * @param role The role its cells take.
 * @returns The text with one span over it, or none when it is empty.
 */
export declare function marked(text: string, role: SpanRole): StyledLine;
/**
 * Parts joined by a gap, each part's spans moved by the cells before it (recorder spec §7.2, P-d2a).
 *
 * @param parts Plain or styled parts, in order.
 * @param gap What goes between two parts. It takes no role.
 * @returns The joined line with every part's spans.
 */
export declare function join(parts: readonly Part[], gap?: string): StyledLine;
/** The state cell: glyph, word and age. Too narrow for the age, it goes whole and the state stays. */
export declare function state({ status }: HeaderNode, upper: boolean, width?: number): string;
/** The ordinal is what tells two of a definition apart, so the title clips before it does. With no
 *  room for both, the ordinal goes; status never does (D128). The glyph, the title and its `#N` take the
 *  accent (D237); a cut's `…` takes nothing (recorder spec §7.2). */
export declare function who({ glyph, title, ordinal }: HeaderNode, limit: number): StyledLine;
/** A line whose state cell starts `at` cells in. */
export declare function stated(text: string, at: number, status: string, header: HeaderNode): StyledLine;
/** A count and the unit word it counts, the word muted (D253): `12 read`, `3 tools`. */
export declare const counted: (count: string, unit: string) => StyledLine;
/** Calls that may touch files and aren't in the counts, so a bare zero can't read as clean. Each kind's
 *  word is a unit word, muted; the counts, `~` and `·` are ink (recorder spec §7.6). */
export declare function tallyText({ reads, writes, bash, mcp, other, estimated }: CountersNode['tally']): StyledLine;
/** What the agent is at, and for how long. A fact beside the status, never a state. The action clips;
 *  its age prints whole or not at all (§3.1). The mark, `›` or `⏸`, takes the accent (D245); what it is
 *  at and its age are ink, and so is the `—` of nothing seen yet. */
export declare function doing({ open_block: open, block_age: blockAge, latest, age }: CountersNode, width: number): StyledLine;
/** A theme's caption where the tier carries voice, else the layout's label. */
export declare function caption(tree: PaneTree, look: Look, region: RegionNode & {
    readonly label: string;
}): string;
/**
 * The parts that fit, in order, each whole: the first is kept if anything is, the rest drop from the end.
 *
 * @param parts Plain or styled parts; a styled part's spans move with it.
 * @param width The cells the line may take.
 * @param gap What goes between two parts.
 * @returns The line, empty when not even the first part fits. A caller that wants text reads `.text`.
 */
export declare function whole(parts: readonly Part[], width: number, gap?: string): StyledLine;
/** The lead row: on `error`, what went wrong, as the fact it is, in ink (D258); else the theme's epigraph,
 *  quoted as the theme's voice (D107), muted. Quotes on an error kind made an observed fact read as a line
 *  a theme wrote (Alex 2026-11-22: no quotes on the error kind, at every tier). */
export declare function leadText(header: HeaderNode): StyledLine | null;
/** The state cell's reserve: the widest spec-owned cell, upper-cased as the header draws it, with a `23h` age.
 *  Row 1 reserves it for every part; `headLines` for the model's (recorder spec §6.5, D285, run #36). */
export declare const STATE_RESERVE: number;
/** The model after the version, `2.5.2 · opus-5.5` (D285): the ` · ` and the model muted together. With no
 *  version the model takes the version's place, after `gap`, which takes no role as the version's does.
 *  Empty with no model: no ` · ` and no gap. */
export declare function modelPart(header: HeaderNode, gap: string): StyledLine;
/** The full header, as text until sprites draw (D139): title and version, the state cell at the right,
 *  the lead, the name and the task. The stop's cause is in the state word (D137). A `focus` pane too
 *  narrow for H draws this, with its elapsed time before the state cell (recorder spec §6.3). The glyph
 *  and title take the accent; the version, the epigraph and the harness's name are muted; the error
 *  kind, the clock and the task are ink (recorder spec §7.6). */
export declare function headLines(header: HeaderNode, width: number, elapsed?: string): StyledLine[];
/** Largest remainder, so the bar is exactly its width and each part is as near its share as cells allow. */
export declare function bar(segments: TokenNode['segments'], width: number): string;
/** The prompt's side of the meter, which a two-line legend puts on its first line and output on its second. */
export declare const PROMPT_SIDE: ReadonlySet<string>;
/** One part of the legend, its glyph and name before its count (D175): `▓ cache write 12.3k`. The open
 *  pane's meter row draws these on one line (recorder spec §6.3). */
export declare function legendPart(s: TokenNode['segments'][number]): StyledLine;
/** Every part named (D175): on one line under the bar, else the prompt's side over the output's. Only where
 *  that can't fit do the names go, all at once, and the parts drop whole from the end, so a glyph is never
 *  named on one part and left bare on the next. Every line starts at the caption's column (D182). */
export declare function legendLines(segments: TokenNode['segments'], width: number): StyledLine[];
/** The cache share under its unit words, `cache read`, muted (D253). */
export declare const cacheRead: (meter: TokenNode) => StyledLine;
export declare function meterLines(meter: TokenNode, cap: string, width: number): StyledLine[];
/**
 * A section's header with its key after it, each part whole and the key dropping from its end first.
 *
 * @param cap The caption, dropped whole when nothing fits with it.
 * @param first The count after the caption.
 * @param key The key's parts.
 * @param width The cells the line may take.
 * @returns The line with its parts' spans, empty when not even the count fits.
 */
export declare function keyed(cap: Part, first: Part, key: readonly Part[], width: number): StyledLine;
/** The count, then each severity's, most severe first, so a narrow pane loses the least severe (D175).
 *  The caption and each finding mark take the accent (D245); a severity's word is a unit word, muted
 *  (D253); the counts, `reported` and a finding's title are ink. */
export declare function findingsLines(found: FindingsNode, cap: string, width: number): StyledLine[];
/** Each path keeps its end, which names the file; its tape of operations prints whole or not at all.
 *  `countedThere`: the count is drawn elsewhere, on the open pane's counts row (recorder spec §6.6), so the
 *  head is the key alone, and nothing when no row uses a mark. */
export declare function ledgerLines(ledger: FilesNode, cap: string, width: number, countedThere?: boolean): Part[];
/** Calls and wait, then the tally on a line of its own, whole or not at all (D128), then the action. The
 *  caption takes the accent; `tools` and `waited` are unit words, muted (D253). */
export declare function countersFull(counters: CountersNode, cap: string, width: number): StyledLine[];
/** The activity's two counts with their unit words: calls (`~` when estimated) and the wait. */
export declare function activityParts(counters: CountersNode): {
    readonly calls: StyledLine;
    readonly waited: StyledLine;
};
/** The body under its label: never a blank pane when something was asked for (§7.1). It fills the pane's
 *  width, so a wider terminal shows more of each line (Alex 2026-11-12; §7.1's 72 cells until then cut a
 *  path in two on any terminal). */
export declare function bodyLines(view: ReportView | undefined, width: number): string[];
/** The verdict with its source before it, always (recorder spec §6.6, Alex 2026-11-21): `(handback) PASS`,
 *  and `(source unknown)` for a fact with none. The prefix names where the text sits, not that it is
 *  true (D232). Null when the report has no verdict. Cut from its end, so the prefix goes last. */
export declare function verdictText(report: ReportNode): string | null;
/** A verdict and its source as `verdictText` draws them, for any node that carries both: the report's, and
 *  the findings node's on the card (D228). One copy, so the two can't disagree on the prefix. */
export declare function sourced(said: unknown, source: ReportNode['source']): string | null;
/** Cut to the width. A span keeps only the cells still drawn, and never the `…` that marks a cut. */
export declare function fitLine(line: Part, width: number): StyledLine;
/** The band's own `try` (recorder spec §4): a throw costs the band one line, never the pane. The cause is
 *  cleaned and capped as the CLI's `follow stopped` is, since an internal error can carry a path. */
export declare function recorderLines(node: RecorderNode, span: StripSpan, width: number, scale: Scale | undefined): {
    lines: string[];
    axis?: string;
    key?: readonly KeyPart[];
};
/** A pane's lines, and the axis its bottom border carries, where it has a `line` strip (recorder spec §5.5). */
export interface PaintedLines {
    readonly lines: readonly StyledLine[];
    readonly bottom?: string;
    /** The key parts of the strip it drew, for the grid's key (§5.4). Absent where no strip shows. */
    readonly key?: readonly KeyPart[];
}
