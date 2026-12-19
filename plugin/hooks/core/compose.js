import { cells } from './agent-pane-theme/width.js';
import { fit } from './cells.js';
import { clean } from './sanitize.js';
/** What a pane has inside its border, for `paint`. A strip gives two cells to the cursor mark. */
export function inner({ w, h }) {
    return h === 1 ? { width: w - 2, rows: 1 } : { width: w - 2, rows: h - 2 };
}
/** A blanked half takes no mark: it is a space nobody painted. */
function set(row, marks, at, value, mark) {
    if (row[at] === '' && at > 0) {
        row[at - 1] = ' ';
        marks[at - 1] = null;
    }
    if (at + 1 < row.length && row[at + 1] === '' && cells(row[at]) === 2) {
        row[at + 1] = ' ';
        marks[at + 1] = null;
    }
    row[at] = value;
    marks[at] = mark;
}
/** Cut to the width, with the spans cut alike: a cut line's `…` is never marked. */
function fitted(text, width, spans = []) {
    const shown = fit(text, width);
    if (shown === text)
        return [text, spans];
    const end = cells(shown) - 1;
    return [shown, spans.flatMap((span) => (span.at < end ? [{ ...span, cells: Math.min(span.cells, end - span.at) }] : []))];
}
/** The mark a span puts on the cell `offset` cells into a line, if any. The state wins over a role laid
 *  on the same cell, whatever order the spans were pushed in (D241). */
function markAt(spans, offset) {
    let found = null;
    for (const span of spans) {
        if (offset < span.at || offset >= span.at + span.cells)
            continue;
        if ('state' in span.mark)
            return span.mark;
        found ??= span.mark;
    }
    return found;
}
/** A border's line characters (D252). Anything else drawn in a border is text, and takes ink. */
const LINES = new Set(['─', '━', '│', '┌', '┐', '└', '┘']);
const UNTHEMED = { palette: null, grounded: false };
/**
 * The pass over one pane's rectangle, after its text (recorder spec §7.3). A state mark stays; a span's
 * role takes the pane's paint; every other cell takes its position's role: a line character on the
 * border is the border's (`cursor` on the cursor pane, `muted` elsewhere), a row's first column is
 * `cursor` on the cursor's row, where `▸` is drawn (D250, found by position, never by character), and
 * the rest, blanks and border text included, is `ink`. One mark per role per pane, at most four.
 */
function settle(canvas, marking, pane, top, cursor) {
    const paint = pane.paint ?? UNTHEMED;
    const made = new Map();
    const markOf = (role) => {
        const known = made.get(role);
        if (known !== undefined)
            return known;
        const mark = { role, paint };
        made.set(role, mark);
        return mark;
    };
    // A sprite cell keeps its halves and takes the pane's paint, one mark per pair of halves (U20a-2).
    const sprites = new Map();
    const spriteOf = (halves) => {
        const key = `${halves.top}|${halves.bottom}|${halves.emblem ?? ''}`;
        const known = sprites.get(key);
        if (known !== undefined)
            return known;
        const mark = { halves, paint };
        sprites.set(key, mark);
        return mark;
    };
    const selected = pane.id === cursor;
    const edge = selected ? 'cursor' : 'muted';
    const bottom = top + pane.h - 1;
    const right = pane.x + pane.w - 1;
    for (let y = Math.max(0, top); y <= bottom; y += 1) {
        const row = canvas[y];
        const marks = marking[y];
        if (row === undefined || marks === undefined)
            break;
        for (let x = Math.max(0, pane.x); x <= right && x < row.length; x += 1) {
            const mark = marks[x] ?? null;
            if (mark !== null && 'state' in mark)
                continue;
            if (mark !== null && 'halves' in mark) {
                if (!('paint' in mark) || mark.paint === undefined)
                    marks[x] = spriteOf(mark.halves);
                continue;
            }
            let role;
            if (mark !== null && 'role' in mark && !('paint' in mark))
                role = mark.role;
            else if (pane.h === 1)
                role = selected && x === pane.x ? 'cursor' : 'ink';
            else if ((y === top || y === bottom || x === pane.x || x === right) && LINES.has(row[x] ?? ''))
                role = edge;
            else
                role = 'ink';
            marks[x] = markOf(role);
        }
    }
}
function put(canvas, marking, x, y, text, spans = [], shift = 0) {
    const row = canvas[y];
    const marks = marking[y];
    if (row === undefined || marks === undefined)
        return;
    let at = x;
    for (const char of clean(text, row.length)) {
        const size = cells(char);
        if (size === 0) {
            // A combining mark joins the cell it follows.
            let lead = at - 1;
            while (lead > x && row[lead] === '')
                lead -= 1;
            if (lead >= x && lead >= 0)
                row[lead] += char;
            continue;
        }
        if (at + size > row.length) {
            if (at >= 0 && at < row.length)
                set(row, marks, at, ' ', null);
            break;
        }
        if (at >= 0) {
            const mark = markAt(spans, at - x - shift);
            set(row, marks, at, char, mark);
            if (size === 2)
                set(row, marks, at + 1, '', mark);
        }
        at += size;
    }
}
/** A canvas as plain text: what a terminal without colour shows. */
export function textOf(canvas) {
    return canvas.chars.map((row) => row.join('').trimEnd());
}
export function compose(placed, line, viewport, cursor) {
    return textOf(composeCanvas(placed, line, viewport, cursor));
}
/** The bottom edge, carrying how many lines are below the box when any are (D82): `↓ 12 more`, or `↓`
 *  alone where the count won't fit, always with an edge cell either side so it reads as part of it. */
function below(more, width, line, axis) {
    // Lines lost below outrank the axis: the count is the louder fact (recorder spec §5.2).
    if (more <= 0 && axis !== undefined) {
        const shown = fit(axis, Math.max(0, width));
        return shown.replaceAll(' ', line) + line.repeat(Math.max(0, width - cells(shown)));
    }
    if (more <= 0)
        return line.repeat(Math.max(0, width));
    const mark = [` ↓ ${more} more `, ' ↓ '].find((text) => cells(text) + 2 <= width);
    if (mark === undefined)
        return line.repeat(Math.max(0, width));
    return `${line.repeat(width - cells(mark) - 1)}${mark}${line}`;
}
/**
 * @param header Spans on row 0, the view line or the dashboard's header (DA-0): emphasis for the title and
 *   the state for the count of sessions that need you (DB-48). Absent, row 0 draws plain, as it always has.
 */
export function composeCanvas(placed, line, viewport, cursor, header) {
    const { cols, rows } = viewport;
    const canvas = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
    const marks = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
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
    return { chars: canvas, marks: marks };
}
/**
 * The dashboard's list (DB-104): its header and rows, each line cut to the width with its spans cut alike, as
 * row 0 is above. No pane is drawn here, so a list span never meets a pane's cell, and a span carries the state
 * or emphasis, never a role.
 */
export function composeList(lines, spans, viewport) {
    const { cols, rows } = viewport;
    const canvas = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ' '));
    const marks = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
    for (let y = 0; y < Math.min(rows, lines.length); y += 1) {
        const [text, cut] = fitted(lines[y], cols, spans[y]);
        put(canvas, marks, 0, y, text, cut);
    }
    return { chars: canvas, marks: marks };
}
