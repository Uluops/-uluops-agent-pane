// Terminal cells, not code points (pane spec §7.4), so a wide title can't push status off the line. Moved from
// `@uluops/agent-pane`'s `cells.ts` at 463b64a (its lines 9-73), byte for byte but for one word: `width`, one
// character's cells, is exported here, since the pane's `fit` and `fitTail` stay in the pane and call it. The
// table is vendored because the module imports nothing but the hidden-character table: East Asian Wide and
// Fullwidth, as of Unicode 16.0.0, generated from Python's unicodedata. Ambiguous counts as narrow, which
// terminals disagree on (§14). The pane's `clean` replaces what a terminal would not draw, so a hidden character
// is measured as the one-cell `�` it is drawn as (recorder spec d13(b)). Pure, and runs in a browser (D339).
import { HIDDEN, hasHidden } from './hidden.js';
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
/** Whether `code` is in a sorted table of disjoint ranges, by binary search: `WIDE`, and `HIDDEN` for a wide code
 *  point (D341), so no regex runs per wide character. */
function inRows(rows, code) {
    let low = 0;
    let high = rows.length - 1;
    while (low <= high) {
        const middle = (low + high) >> 1;
        const [first, last] = rows[middle];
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
/**
 * The cells one code point takes. Exported for the pane's `fit` and `fitTail` (D336).
 *
 * @param char A string; only its first code point is read, not a grapheme.
 * @returns 0 for an empty string or a combining mark that is not hidden; 2 for East Asian Wide or Fullwidth
 *   that is not hidden; 1 otherwise. A hidden character is 1, wide or not, since the pane draws it as a
 *   one-cell `�` (D341: U+115F and U+3164 are in both tables, and measured 2).
 */
export function width(char) {
    const code = char.codePointAt(0);
    if (code === undefined)
        return 0;
    if (code < PLAIN_BELOW)
        return 1;
    // A hidden mark (U+034F, U+FE0F, U+180B) is `Mn`, so it measured 0 here while `compose` drew it as `�`:
    // three of them pushed a state cell three cells off the pane (run #33's finding, d13(b)).
    if (ZERO.test(char))
        return hasHidden(char) ? 1 : 0;
    return inRows(WIDE, code) ? (inRows(HIDDEN, code) ? 1 : 2) : 1;
}
/**
 * A string's width in terminal cells: the sum of {@link width} over its code points.
 *
 * @param text Any string.
 * @returns The cells it takes when the pane draws it.
 */
export function cells(text) {
    let sum = 0;
    for (const char of text)
        sum += width(char);
    return sum;
}
