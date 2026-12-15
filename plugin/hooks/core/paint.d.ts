import type { PaneTree } from './apply_layout.js';
import { type Look, type PaintedLines, type RowColumns, type Surface } from './regions.js';
import type { StyledLine } from './style.js';
export type { Captioned, Look, PaintedLines, ReportView, RowColumns, Surface } from './regions.js';
export declare const PLAIN_LOOK: Look;
export declare const NAME_CAP = 32;
export declare const HEADING: {
    readonly name: "agent";
    readonly status: "status";
    readonly total: "tokens";
    readonly cache: "cache";
    readonly findings: "findings";
};
/** Each column as wide as its widest cell or its heading, the name no wider than `NAME_CAP`. */
export declare function rowColumns(trees: readonly PaneTree[]): RowColumns;
/** The heading over a table of rows, its words over their columns, muted as a label row: D253's one
 *  named exception (recorder spec §7.5). */
export declare function rowHeading(c: RowColumns, width: number): StyledLine;
export declare function paint(tree: PaneTree, surface: Surface, look?: Look): string[];
/** `paint`, with each line's spans: where its state cell is, and the roles its painters marked (D246). */
export declare function paintStyled(tree: PaneTree, surface: Surface, look?: Look): StyledLine[];
export declare function paintPane(tree: PaneTree, surface: Surface, look?: Look): PaintedLines;
