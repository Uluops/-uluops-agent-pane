// Stage 9: the view line and the painted panes in, one frame of text out (layout spec §5.2). The view
// line takes the top row, and placements count from the row below it, so no pane can cover it. The
// frame is a grid of terminal cells, not of characters: a wide character takes two, and whatever
// overwrites half of one blanks the other half, so text can't shift a neighbour. Every character on
// screen passes `clean` here, whichever path it took.
import type { Placement } from './arrange.js';
import { cells, fit } from './cells.js';
import { clean } from './sanitize.js';

export interface PaintedPane extends Placement {
  readonly lines: readonly string[];
}

export interface Viewport {
  readonly cols: number;
  readonly rows: number;
}

/** What a pane has inside its border, for `paint`. A strip gives two cells to the cursor mark. */
export function inner({ w, h }: Placement): { readonly width: number; readonly rows: number } {
  return h === 1 ? { width: w - 2, rows: 1 } : { width: w - 2, rows: h - 2 };
}

/** One row of cells. `''` is the right half of the wide character to its left. */
type Row = string[];

function set(row: Row, at: number, value: string): void {
  if (row[at] === '' && at > 0) row[at - 1] = ' ';
  if (at + 1 < row.length && row[at + 1] === '' && cells(row[at] as string) === 2) row[at + 1] = ' ';
  row[at] = value;
}

function put(canvas: readonly Row[], x: number, y: number, text: string): void {
  const row = canvas[y];
  if (row === undefined) return;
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
      if (at >= 0 && at < row.length) set(row, at, ' ');
      break;
    }
    if (at >= 0) {
      set(row, at, char);
      if (size === 2) set(row, at + 1, '');
    }
    at += size;
  }
}

export function compose(placed: readonly PaintedPane[], line: string, viewport: Viewport, cursor?: string | null): string[] {
  const { cols, rows } = viewport;
  const canvas: Row[] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
  put(canvas, 0, 0, fit(line, cols));
  for (const pane of placed) {
    const { x, w, h } = pane;
    const y = pane.y + 1;
    const space = inner(pane);
    if (h === 1) {
      put(canvas, x, y, `${pane.id === cursor ? '▸ ' : '  '}${fit(pane.lines[0] ?? '', space.width)}`);
      continue;
    }
    const edge = (pane.id === cursor ? '━' : '─').repeat(Math.max(0, w - 2));
    put(canvas, x, y, `┌${edge}┐`);
    put(canvas, x, y + h - 1, `└${edge}┘`);
    const shown = pane.lines.slice(Math.min(pane.scroll ?? 0, Math.max(0, pane.lines.length - 1)));
    for (let k = 1; k < h - 1; k += 1) {
      // Content first and clipped to the inside, then the sides, so no line can run over the border.
      put(canvas, x + 1, y + k, fit(shown[k - 1] ?? '', space.width));
      put(canvas, x, y + k, '│');
      put(canvas, x + w - 1, y + k, '│');
    }
  }
  return canvas.map((row) => row.join('').trimEnd());
}
