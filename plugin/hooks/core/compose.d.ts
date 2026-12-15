import type { Placement, Viewport } from './arrange.js';
import type { CellMark, HeaderSpan, PanePaint, Span } from './style.js';
export interface PaintedPane extends Placement {
    readonly lines: readonly string[];
    /** Per line, the spans `paintStyled` marked. Absent, the pane draws plain. */
    readonly spans?: readonly (readonly Span[])[];
    /** The axis its bottom border carries (recorder spec §5.5), `w − 2` cells; blanks take the edge. */
    readonly bottom?: string;
    /** Its theme's palette and whether it stands on that ground (D247). Absent, it draws unthemed: the
     *  failed pane, the row heading and the grid's key. */
    readonly paint?: PanePaint;
}
/** The frame as cells: a character per cell, and the mark it is drawn with. */
export interface Canvas {
    readonly chars: readonly (readonly string[])[];
    readonly marks: readonly (readonly (CellMark | null)[])[];
}
export type { Viewport };
/** What a pane has inside its border, for `paint`. A strip gives two cells to the cursor mark. */
export declare function inner({ w, h }: Placement): {
    readonly width: number;
    readonly rows: number;
};
/** A canvas as plain text: what a terminal without colour shows. */
export declare function textOf(canvas: Canvas): string[];
export declare function compose(placed: readonly PaintedPane[], line: string, viewport: Viewport, cursor?: string | null): string[];
/**
 * @param header Spans on row 0, the view line or the dashboard's header (DA-0): emphasis for the title and
 *   the state for the count of sessions that need you (DB-48). Absent, row 0 draws plain, as it always has.
 */
export declare function composeCanvas(placed: readonly PaintedPane[], line: string, viewport: Viewport, cursor?: string | null, header?: readonly HeaderSpan[]): Canvas;
/**
 * The dashboard's list (DB-104): its header and rows, each line cut to the width with its spans cut alike, as
 * row 0 is above. No pane is drawn here, so a list span never meets a pane's cell, and a span carries the state
 * or emphasis, never a role.
 */
export declare function composeList(lines: readonly string[], spans: readonly (readonly HeaderSpan[])[], viewport: Viewport): Canvas;
