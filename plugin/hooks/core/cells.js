// Fitting and wrapping to terminal cells, not code points (spec §7.4), so a wide title can't push status off
// the line. The count itself, `cells` and one character's `width`, lives in `@uluops/agent-pane-theme/width`
// (D336), with its vendored East Asian Wide table, so the validator measures a theme's words as the pane draws
// them. `clean` replaces what a terminal would not draw, and `compose` cleans every string it puts, so a hidden
// character is measured as the one-cell `�` it is drawn as (recorder spec d13(b)).
import { append } from './append.js';
import { cells, width } from './agent-pane-theme/width.js';
import { CUT } from './agent-pane-theme/words.js';
/** Cuts to `limit` cells from the left, marking the cut with `…`, which never overruns the limit. */
export function fit(text, limit) {
    if (cells(text) <= limit)
        return text;
    if (limit < 1)
        return '';
    let used = 1;
    let kept = '';
    for (const char of text) {
        used += width(char);
        if (used > limit)
            break;
        kept += char;
    }
    return `${kept}${CUT}`;
}
/** The same from the right, for a name whose end is the part that tells it apart. */
export function fitTail(text, limit) {
    if (cells(text) <= limit)
        return text;
    if (limit < 1)
        return '';
    let used = 1;
    let kept = '';
    for (const char of Array.from(text).reverse()) {
        used += width(char);
        if (used > limit)
            break;
        kept = char + kept;
    }
    return `${CUT}${kept}`;
}
/** The least a cut notice keeps of its head, `⚠` and a word or two: what went wrong. */
const HEAD_FLOOR = 16;
/** The least of its command worth keeping: less is a stub that names nothing to run. */
const COMMAND_FLOOR = 12;
/**
 * A notice cut to `limit` cells so that what to do survives it (ship run #85, anxiety F1): its counter, `(2/3)`, stays
 * whole, its command, the part after its last ` · `, keeps its end, where the command itself is, and its head keeps its
 * start, at least `HEAD_FLOOR` cells. With no room for both, it is cut from the right, and the counter still stays.
 */
export function fitNotice(text, limit) {
    if (cells(text) <= limit)
        return text;
    const counter = / \(\d+\/\d+\)$/.exec(text)?.[0] ?? '';
    const body = text.slice(0, text.length - counter.length);
    const keep = limit - cells(counter);
    if (keep < 1)
        return fit(text, limit);
    const at = body.lastIndexOf(' · ');
    if (at < 0)
        return `${fit(body, keep)}${counter}`;
    const head = body.slice(0, at);
    const command = body.slice(at + ' · '.length);
    const headRoom = Math.min(cells(head), Math.max(HEAD_FLOOR, keep - cells(' · ') - cells(command)));
    const commandRoom = keep - headRoom - cells(' · ');
    if (commandRoom < COMMAND_FLOOR)
        return `${fit(body, keep)}${counter}`;
    return `${wordsOf(head, headRoom)} · ${fitTail(command, commandRoom).replace(`${CUT} `, CUT)}${counter}`;
}
/** The longest piece of a word a cut drops to end on a whole one: a stub. A longer one, a file's name say, is kept. */
const STUB = 6;
/** `fit`, cut back to the last whole word when what that drops is a stub: `⚠ hooks refused…`, not `⚠ hooks refu…`. */
function wordsOf(text, limit) {
    const shown = fit(text, limit);
    if (shown === text)
        return text;
    const kept = shown.slice(0, -CUT.length);
    if (!/[\p{L}\p{N}]/u.test(text[kept.length] ?? ''))
        return `${kept.trimEnd()}${CUT}`; // It ends a word.
    const space = kept.lastIndexOf(' ');
    return space > kept.indexOf(' ') && cells(kept.slice(space + 1)) < STUB ? `${kept.slice(0, space).trimEnd()}${CUT}` : shown;
}
/** A word longer than `width`, in pieces of at most `width` cells. A character wider than the whole
 *  line can't be drawn in it, so it shows as `fit`'s cut mark. */
function pieces(word, width) {
    const out = [];
    let piece = '';
    let used = 0;
    for (const raw of word) {
        const char = cells(raw) > width ? fit(raw, width) : raw;
        const size = cells(char);
        if (piece !== '' && used + size > width) {
            out.push(piece);
            piece = '';
            used = 0;
        }
        piece += char;
        used += size;
    }
    return piece === '' ? out : [...out, piece];
}
/**
 * One line of prose in lines of at most `width` cells, broken at spaces (layout §7.1: a report reads
 * as prose). A line's leading spaces indent each line it wraps to, so a list item stays one item, up
 * to half the width; a word longer than the room is split. An empty line stays one empty line.
 */
export function wrap(text, width) {
    if (width < 1)
        return [];
    const lead = /^ */.exec(text)?.[0] ?? '';
    const indent = lead.length * 2 <= width ? lead : '';
    const room = width - indent.length;
    const words = text.slice(lead.length).split(' ').filter((word) => word !== '');
    if (words.length === 0)
        return [''];
    const out = [];
    let line = '';
    // The line's width, carried rather than measured again per word: measuring it each time made a wrap quadratic in
    // its line's length, and the open pane wraps its whole report on every draw (a scroll included).
    let used = 0;
    for (const word of words) {
        const size = cells(word);
        if (size > room) {
            // Too long for any line: it starts where it stands, in what this line has left, so a list
            // item's mark doesn't sit alone above its path.
            const left = line === '' ? room : room - used - 1;
            // Whole characters only: one too wide for what is left moves down with the rest.
            const chars = Array.from(word);
            let taken = 0;
            let firstCells = 0;
            while (taken < chars.length && firstCells + cells(chars[taken]) <= left) {
                firstCells += cells(chars[taken]);
                taken += 1;
            }
            const first = chars.slice(0, taken).join('');
            const head = first === '' ? line : line === '' ? first : `${line} ${first}`;
            const tail = pieces(chars.slice(taken).join(''), room);
            if (head !== '')
                out.push(indent + head);
            append(out, tail.slice(0, -1).map((piece) => indent + piece));
            line = tail.at(-1) ?? '';
            used = cells(line);
        }
        else if (line !== '' && used + 1 + size > room) {
            out.push(indent + line);
            line = word;
            used = size;
        }
        else {
            used = line === '' ? size : used + 1 + size;
            line = line === '' ? word : `${line} ${word}`;
        }
    }
    return line === '' && out.length > 0 ? out : [...out, indent + line];
}
/** The longest a duration draws: `998d 23h`. Row 1 reserves it (recorder spec §6.5). */
export const DURATION_CELLS = 8;
const pad2 = (n) => String(n).padStart(2, '0');
/**
 * How long a span ran, from milliseconds, for the open pane's elapsed time (recorder spec §6.4): `41s`,
 * `1m 00s`, `1h 00m`, `1d 00h`, and `999d+` from 999 days, the `+` meaning "at least" as on a findings
 * count (D79), so a forged year-0001 start cannot widen row 1. Never more than `DURATION_CELLS`. `age()`
 * cannot serve: it rounds to minutes, and a live header ticks seconds. A span that is not finite, or ends
 * before it starts, is `—`.
 */
export function duration(ms) {
    if (!Number.isFinite(ms) || ms < 0)
        return '—';
    const s = Math.floor(ms / 1000);
    if (s < 60)
        return `${s}s`;
    if (s < 3600)
        return `${Math.floor(s / 60)}m ${pad2(s % 60)}s`;
    if (s < 86400)
        return `${Math.floor(s / 3600)}h ${pad2(Math.floor(s / 60) % 60)}m`;
    const days = Math.floor(s / 86400);
    return days >= 999 ? '999d+' : `${days}d ${pad2(Math.floor(s / 3600) % 24)}h`;
}
