// Terminal cells, not code points (spec §7.4), so a wide title can't push status off the line. The
// table is vendored because the stages import nothing: East Asian Wide and Fullwidth, as of Unicode
// 16.0.0, generated from Python's unicodedata. Ambiguous counts as narrow, which terminals disagree on
// (§14). `clean` replaces what a terminal would not draw, and `compose` cleans every string it puts, so a
// hidden character is measured as the one-cell `�` it is drawn as (recorder spec d13(b)).
import { hasHidden } from './sanitize.js';
import { CUT } from './words.js';
const WIDE = [
    [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec], [0x23f0, 0x23f0],
    [0x23f3, 0x23f3], [0x25fd, 0x25fe], [0x2614, 0x2615], [0x2630, 0x2637], [0x2648, 0x2653],
    [0x267f, 0x267f], [0x268a, 0x268f], [0x2693, 0x2693], [0x26a1, 0x26a1], [0x26aa, 0x26ab],
    [0x26bd, 0x26be], [0x26c4, 0x26c5], [0x26ce, 0x26ce], [0x26d4, 0x26d4], [0x26ea, 0x26ea],
    [0x26f2, 0x26f3], [0x26f5, 0x26f5], [0x26fa, 0x26fa], [0x26fd, 0x26fd], [0x2705, 0x2705],
    [0x270a, 0x270b], [0x2728, 0x2728], [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755],
    [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0], [0x27bf, 0x27bf], [0x2b1b, 0x2b1c],
    [0x2b50, 0x2b50], [0x2b55, 0x2b55], [0x2e80, 0x2e99], [0x2e9b, 0x2ef3], [0x2f00, 0x2fd5],
    [0x2ff0, 0x3029], [0x302e, 0x303e], [0x3041, 0x3096], [0x309b, 0x30ff], [0x3105, 0x312f],
    [0x3131, 0x318e], [0x3190, 0x31e5], [0x31ef, 0x321e], [0x3220, 0x3247], [0x3250, 0xa48c],
    [0xa490, 0xa4c6], [0xa960, 0xa97c], [0xac00, 0xd7a3], [0xf900, 0xfa6d], [0xfa70, 0xfad9],
    [0xfe10, 0xfe19], [0xfe30, 0xfe52], [0xfe54, 0xfe66], [0xfe68, 0xfe6b], [0xff01, 0xff60],
    [0xffe0, 0xffe6], [0x16fe0, 0x16fe3], [0x16ff0, 0x16ff1], [0x17000, 0x187f7], [0x18800, 0x18cd5],
    [0x18cff, 0x18d08], [0x1aff0, 0x1aff3], [0x1aff5, 0x1affb], [0x1affd, 0x1affe],
    [0x1b000, 0x1b122], [0x1b132, 0x1b132], [0x1b150, 0x1b152], [0x1b155, 0x1b155],
    [0x1b164, 0x1b167], [0x1b170, 0x1b2fb], [0x1d300, 0x1d356], [0x1d360, 0x1d376],
    [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf], [0x1f18e, 0x1f18e], [0x1f191, 0x1f19a],
    [0x1f200, 0x1f202], [0x1f210, 0x1f23b], [0x1f240, 0x1f248], [0x1f250, 0x1f251],
    [0x1f260, 0x1f265], [0x1f300, 0x1f320], [0x1f32d, 0x1f335], [0x1f337, 0x1f37c],
    [0x1f37e, 0x1f393], [0x1f3a0, 0x1f3ca], [0x1f3cf, 0x1f3d3], [0x1f3e0, 0x1f3f0],
    [0x1f3f4, 0x1f3f4], [0x1f3f8, 0x1f43e], [0x1f440, 0x1f440], [0x1f442, 0x1f4fc],
    [0x1f4ff, 0x1f53d], [0x1f54b, 0x1f54e], [0x1f550, 0x1f567], [0x1f57a, 0x1f57a],
    [0x1f595, 0x1f596], [0x1f5a4, 0x1f5a4], [0x1f5fb, 0x1f64f], [0x1f680, 0x1f6c5],
    [0x1f6cc, 0x1f6cc], [0x1f6d0, 0x1f6d2], [0x1f6d5, 0x1f6d7], [0x1f6dc, 0x1f6df],
    [0x1f6eb, 0x1f6ec], [0x1f6f4, 0x1f6fc], [0x1f7e0, 0x1f7eb], [0x1f7f0, 0x1f7f0],
    [0x1f90c, 0x1f93a], [0x1f93c, 0x1f945], [0x1f947, 0x1f9ff], [0x1fa70, 0x1fa7c],
    [0x1fa80, 0x1fa89], [0x1fa8f, 0x1fac6], [0x1face, 0x1fadc], [0x1fadf, 0x1fae9],
    [0x1faf0, 0x1faf8], [0x20000, 0x2a6df], [0x2a700, 0x2b739], [0x2b740, 0x2b81d],
    [0x2b820, 0x2cea1], [0x2ceb0, 0x2ebe0], [0x2ebf0, 0x2ee5d], [0x2f800, 0x2fa1d],
    [0x30000, 0x3134a], [0x31350, 0x323af],
];
const ZERO = /^[\p{Mn}\p{Me}]$/u;
function isWide(code) {
    let low = 0;
    let high = WIDE.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        const [first, last] = WIDE[middle];
        if (code < first)
            high = middle - 1;
        else if (code > last)
            low = middle + 1;
        else
            return true;
    }
    return false;
}
/** Below U+0300 nothing is a combining mark (`ZERO`) or wide (`WIDE` starts at U+1100): one cell, untested. Every
 *  draw measures the open report's text again, and the regex test per character was most of its cost. */
const PLAIN_BELOW = 0x300;
function width(char) {
    const code = char.codePointAt(0);
    if (code < PLAIN_BELOW)
        return 1;
    // A hidden mark (U+034F, U+FE0F, U+180B) is `Mn`, so it measured 0 here while `compose` drew it as `�`:
    // three of them pushed a state cell three cells off the pane (run #33's finding, d13(b)).
    if (ZERO.test(char))
        return hasHidden(char) ? 1 : 0;
    return isWide(code) ? 2 : 1;
}
export function cells(text) {
    let sum = 0;
    for (const char of text)
        sum += width(char);
    return sum;
}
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
            out.push(...tail.slice(0, -1).map((piece) => indent + piece));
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
