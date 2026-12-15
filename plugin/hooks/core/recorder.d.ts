import type { RecorderNode } from './apply_layout.js';
import type { FileOp, ToolClass } from './fold.js';
/** The time a band draws, in ms (D190). The open pane's runs from the agent's birth to `now` or its
 *  stop; a grid pane's is its wave's (§5.1). `live`: the span ends at `now`, so the axis says so. `held`:
 *  this agent itself runs to now, so a block it still holds draws `≈` (D208). The open pane's two agree. */
export interface StripSpan {
    readonly start: number;
    readonly end: number;
    readonly live: boolean;
    readonly held: boolean;
}
/** One spend scale for every strip in a frame (§5.3): the largest display-bucket rate (§3.7, D271), in
 *  tokens per second, and whether the pane it came from is estimated, which the key then says. */
export interface Scale {
    readonly top: number;
    readonly estimated: boolean;
}
export interface StripRows {
    /** §3.3's rows in order, each exactly the pane's inside width. None below the `n = 8` floor. */
    readonly lines: readonly string[];
    /** The spend scale used, in tokens per second: the frame's, or the strip's own largest display-bucket
     *  rate (§3.7, D271). The tallest bar may not reach it. */
    readonly top: number;
    /** The `line` form's axis, `width` cells, for the pane's bottom border (§5.5); blanks take the edge. */
    readonly axis?: string;
    /** A strip's key parts, one per glyph drawn, for the grid's key (§5.4, D214). The band keys itself. */
    readonly key?: readonly KeyPart[];
}
/** D206's ranks, 1 dropping last: waits, spend scale, finding and stop, `▬`, classes, files, and `⋯ writing`
 *  (D277), which only the band draws. */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** One glyph the key names (D214): `R read`, `▲ finding`, `▇ 120/s`. `glyph` is what `frame` merges by;
 *  a part with none (`no hooks`) is text alone and merges by text. `rank` is D206's, `order` its place
 *  within the rank. */
export interface KeyPart {
    readonly rank: Rank;
    readonly order: number;
    readonly glyph: string;
    readonly text: string;
}
/** The frame's scale as the key says it (§5.3): its value is the frame's, whichever pane drew it. */
export declare function scalePart({ top, estimated }: Scale): KeyPart;
/** The key's text within `n` cells (D214): the parts grouped by rank, ranks in lane order, the
 *  lowest-ranked dropping whole first (D206). Empty when nothing fits. */
export declare function keyLine(parts: readonly KeyPart[], n: number): string;
/** The drawn length `T`, the time a strip's `n` cells cover, in ms (§3.7, D266-D268). Done: the span,
 *  floored at `n` seconds (a cell is never under 1 s). Live: the least ladder point
 *  `ceil(b × 2^(j / 11))` at or past the span, `b` being `max(n, 16)` seconds, so a live band re-fits only
 *  in steps of about 6.5% and fills more than 93.8% of its width past the base. A function of its inputs
 *  alone: nothing is carried between frames. */
export declare function drawnLength(start: number, end: number, n: number, live: boolean): number;
export interface Cell {
    readonly starts: Record<ToolClass, number>;
    readonly ops: Record<FileOp, number>;
    busy: boolean;
    spend: number;
}
export interface Grid {
    readonly cells: readonly Cell[];
    /** A cell's width, `T / n` ms: not a whole number in general. */
    readonly c: number;
    readonly m: number;
    readonly at: (t: number) => number;
    /** The display width, `1000 × 2^ℓ` ms (D270): the merged buckets' width, never under the trace's own and
     *  at most a cell wide unless the trace is coarser than a cell. */
    readonly w: number;
    /** A cell's spend as a rate, in tokens per second. It sets the cell's glyph, not the top. */
    readonly rates: readonly number[];
    /** The largest display-bucket rate, in tokens per second (D271): a bucket's drawn spend (its share at or
     *  after the strip's start; a point in the strip in full) over the display width `w`, whether the bucket
     *  is cut or not. It does not depend on cell edges, so a re-fit alone does not move it (§3.7). */
    readonly top: number;
}
/** The cells of a strip `n` wide: the shared aggregation of `stripCells` and `peakRate`, so the scale
 *  and the drawing cannot disagree (§5.3). Cells run from the span's start, each `T / n` ms (§3.7).
 *  Exported for tests (f3, f4 read cell rates); not in `package.json#exports`. */
export declare function gridOf(node: RecorderNode, strip: StripSpan, n: number): Grid;
/** The largest display-bucket rate a pane draws, in tokens per second, for the frame's one scale (§5.3,
 *  D271). A tile draws no spend, so it never sets the top. */
export declare function peakRate(node: RecorderNode, strip: StripSpan, width: number): number;
export declare function stripCells(node: RecorderNode, strip: StripSpan, width: number, scale?: Scale): StripRows;
