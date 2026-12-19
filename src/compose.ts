// Stage 9: the view line and the painted panes in, one frame of text out (layout spec §5.2). The view
// line takes the top row, and placements count from the row below it, so no pane can cover it. The
// frame is a grid of terminal cells, not of characters: a wide character takes two, and whatever
// overwrites half of one blanks the other half, so text can't shift a neighbour. Every character on
// screen passes `clean` here, whichever path it took. Colour isn't text: each cell carries a mark beside
// its character (U13b), so no escape code rides in a string. A cell under a span takes the span's mark as
// it is written; then one pass over each pane's rectangle settles every cell that is not the state's into
// that pane's role and paint (recorder spec §7.3), so every rule about a pane's cells lives in one loop.
import type { Placement, Viewport } from './arrange.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { fit } from './cells.js';
import { clean } from './sanitize.js';
import type { CellMark, CellRole, Halves, HeaderMark, HeaderSpan, Mark, PaneMark, PanePaint, Span, SpriteMark } from './style.js';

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
export function inner({ w, h }: Placement): { readonly width: number; readonly rows: number } {
  return h === 1 ? { width: w - 2, rows: 1 } : { width: w - 2, rows: h - 2 };
}

/** One row of cells. `''` is the right half of the wide character to its left. */
type Row = string[];

/** While a frame is composed, a cell can still hold a span's role, which the pass settles. */
type Marks = (Mark | HeaderMark | CellMark | null)[];

/** A pane's span or a header span: `fitted`, `markAt` and `put` treat both alike. */
type AnySpan = Span | HeaderSpan;

/** A blanked half takes no mark: it is a space nobody painted. */
function set(row: Row, marks: Marks, at: number, value: string, mark: Mark | HeaderMark | null): void {
  if (row[at] === '' && at > 0) {
    row[at - 1] = ' ';
    marks[at - 1] = null;
  }
  if (at + 1 < row.length && row[at + 1] === '' && cells(row[at] as string) === 2) {
    row[at + 1] = ' ';
    marks[at + 1] = null;
  }
  row[at] = value;
  marks[at] = mark;
}

/** Cut to the width, with the spans cut alike: a cut line's `…` is never marked. */
function fitted<S extends AnySpan>(text: string, width: number, spans: readonly S[] = []): [string, readonly S[]] {
  const shown = fit(text, width);
  if (shown === text) return [text, spans];
  const end = cells(shown) - 1;
  return [shown, spans.flatMap((span) => (span.at < end ? [{ ...span, cells: Math.min(span.cells, end - span.at) }] : []))];
}

/** The mark a span puts on the cell `offset` cells into a line, if any. The state wins over a role laid
 *  on the same cell, whatever order the spans were pushed in (D241). */
function markAt(spans: readonly AnySpan[], offset: number): Mark | HeaderMark | null {
  let found: Mark | HeaderMark | null = null;
  for (const span of spans) {
    if (offset < span.at || offset >= span.at + span.cells) continue;
    if ('state' in span.mark) return span.mark;
    found ??= span.mark;
  }
  return found;
}

/** A border's line characters (D252). Anything else drawn in a border is text, and takes ink. */
const LINES = new Set(['─', '━', '│', '┌', '┐', '└', '┘']);
const UNTHEMED: PanePaint = { palette: null, grounded: false };

/**
 * The pass over one pane's rectangle, after its text (recorder spec §7.3). A state mark stays; a span's
 * role takes the pane's paint; every other cell takes its position's role: a line character on the
 * border is the border's (`cursor` on the cursor pane, `muted` elsewhere), a row's first column is
 * `cursor` on the cursor's row, where `▸` is drawn (D250, found by position, never by character), and
 * the rest, blanks and border text included, is `ink`. One mark per role per pane, at most four.
 */
function settle(canvas: readonly Row[], marking: readonly Marks[], pane: PaintedPane, top: number, cursor: string | null | undefined): void {
  const paint = pane.paint ?? UNTHEMED;
  const made = new Map<CellRole, PaneMark>();
  const markOf = (role: CellRole): PaneMark => {
    const known = made.get(role);
    if (known !== undefined) return known;
    const mark = { role, paint };
    made.set(role, mark);
    return mark;
  };
  // A sprite cell keeps its halves and takes the pane's paint, one mark per pair of halves (U20a-2).
  const sprites = new Map<string, SpriteMark>();
  const spriteOf = (halves: Halves): SpriteMark => {
    const key = `${halves.top}|${halves.bottom}|${halves.emblem ?? ''}`;
    const known = sprites.get(key);
    if (known !== undefined) return known;
    const mark = { halves, paint };
    sprites.set(key, mark);
    return mark;
  };
  const selected = pane.id === cursor;
  const edge: CellRole = selected ? 'cursor' : 'muted';
  const bottom = top + pane.h - 1;
  const right = pane.x + pane.w - 1;
  for (let y = Math.max(0, top); y <= bottom; y += 1) {
    const row = canvas[y];
    const marks = marking[y];
    if (row === undefined || marks === undefined) break;
    for (let x = Math.max(0, pane.x); x <= right && x < row.length; x += 1) {
      const mark = marks[x] ?? null;
      if (mark !== null && 'state' in mark) continue;
      if (mark !== null && 'halves' in mark) {
        if (!('paint' in mark) || mark.paint === undefined) marks[x] = spriteOf(mark.halves);
        continue;
      }
      let role: CellRole;
      if (mark !== null && 'role' in mark && !('paint' in mark)) role = mark.role;
      else if (pane.h === 1) role = selected && x === pane.x ? 'cursor' : 'ink';
      else if ((y === top || y === bottom || x === pane.x || x === right) && LINES.has(row[x] ?? '')) role = edge;
      else role = 'ink';
      marks[x] = markOf(role);
    }
  }
}

function put(canvas: readonly Row[], marking: readonly Marks[], x: number, y: number, text: string, spans: readonly AnySpan[] = [], shift = 0): void {
  const row = canvas[y];
  const marks = marking[y];
  if (row === undefined || marks === undefined) return;
  let at = x;
  for (const char of clean(text, row.length)) {
    const size = cells(char);
    if (size === 0) {
      // A combining mark joins the cell it follows.
      let lead = at - 1;
      while (lead > x && row[lead] === '') lead -= 1;
      if (lead >= x && lead >= 0) row[lead] += char;
      continue;
    }
    if (at + size > row.length) {
      if (at >= 0 && at < row.length) set(row, marks, at, ' ', null);
      break;
    }
    if (at >= 0) {
      const mark = markAt(spans, at - x - shift);
      set(row, marks, at, char, mark);
      if (size === 2) set(row, marks, at + 1, '', mark);
    }
    at += size;
  }
}

/** A canvas as plain text: what a terminal without colour shows. */
export function textOf(canvas: Canvas): string[] {
  return canvas.chars.map((row) => row.join('').trimEnd());
}

export function compose(placed: readonly PaintedPane[], line: string, viewport: Viewport, cursor?: string | null): string[] {
  return textOf(composeCanvas(placed, line, viewport, cursor));
}

/** The bottom edge, carrying how many lines are below the box when any are (D82): `↓ 12 more`, or `↓`
 *  alone where the count won't fit, always with an edge cell either side so it reads as part of it. */
function below(more: number, width: number, line: string, axis?: string): string {
  // Lines lost below outrank the axis: the count is the louder fact (recorder spec §5.2).
  if (more <= 0 && axis !== undefined) {
    const shown = fit(axis, Math.max(0, width));
    return shown.replaceAll(' ', line) + line.repeat(Math.max(0, width - cells(shown)));
  }
  if (more <= 0) return line.repeat(Math.max(0, width));
  const mark = [` ↓ ${more} more `, ' ↓ '].find((text) => cells(text) + 2 <= width);
  if (mark === undefined) return line.repeat(Math.max(0, width));
  return `${line.repeat(width - cells(mark) - 1)}${mark}${line}`;
}

/**
 * @param header Spans on row 0, the view line or the dashboard's header (DA-0): emphasis for the title and
 *   the state for the count of sessions that need you (DB-48). Absent, row 0 draws plain, as it always has.
 */
export function composeCanvas(placed: readonly PaintedPane[], line: string, viewport: Viewport, cursor?: string | null, header?: readonly HeaderSpan[]): Canvas {
  const { cols, rows } = viewport;
  const canvas: Row[] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
  const marks: Marks[] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
  const [top, topSpans] = fitted(line, cols, header);
  put(canvas, marks, 0, 0, top, topSpans);
  for (const pane of placed) {
    const { x, w, h } = pane;
    const y = pane.y + 1;
    const space = inner(pane);
    if (h === 1) {
      const [text, spans] = fitted(pane.lines[0] ?? '', space.width, pane.spans?.[0]);
      put(canvas, marks, x, y, `${pane.id === cursor ? '▸ ' : '  '}${text}`, spans, 2);
      settle(canvas, marks, pane, y, cursor);
      continue;
    }
    const line = pane.id === cursor ? '━' : '─';
    const edge = line.repeat(Math.max(0, w - 2));
    // A scroll left past the end, by a resize or a shorter pane, shows the last full page (D143).
    const from = Math.min(pane.scroll ?? 0, Math.max(0, pane.lines.length - (h - 2)));
    put(canvas, marks, x, y, `┌${edge}┐`);
    put(canvas, marks, x, y + h - 1, `└${below(pane.lines.length - from - (h - 2), w - 2, line, pane.bottom)}┘`);
    const shown = pane.lines.slice(from);
    for (let k = 1; k < h - 1; k += 1) {
      // Content first and clipped to the inside, then the sides, so no line can run over the border.
      const [text, spans] = fitted(shown[k - 1] ?? '', space.width, pane.spans?.[from + k - 1]);
      put(canvas, marks, x + 1, y + k, text, spans);
      put(canvas, marks, x, y + k, '│');
      put(canvas, marks, x + w - 1, y + k, '│');
    }
    settle(canvas, marks, pane, y, cursor);
  }
  // Only row 0 and the space between panes are outside every rectangle. No pane's span reaches them, and a
  // header span carries the state or emphasis, never a role, so no role is left unsettled.
  return { chars: canvas, marks: marks as (CellMark | null)[][] };
}

/**
 * The dashboard's list (DB-104): its header and rows, each line cut to the width with its spans cut alike, as
 * row 0 is above. No pane is drawn here, so a list span never meets a pane's cell, and a span carries the state
 * or emphasis, never a role.
 */
export function composeList(lines: readonly string[], spans: readonly (readonly HeaderSpan[])[], viewport: Viewport): Canvas {
  const { cols, rows } = viewport;
  const canvas: Row[] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
  const marks: Marks[] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
  for (let y = 0; y < Math.min(rows, lines.length); y += 1) {
    const [text, cut] = fitted(lines[y] as string, cols, spans[y]);
    put(canvas, marks, 0, y, text, cut);
  }
  return { chars: canvas, marks: marks as (CellMark | null)[][] };
}
