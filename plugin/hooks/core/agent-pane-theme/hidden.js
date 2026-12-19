// The hidden-character table of the theme contract (D340): every character the pane's sanitizer replaces and
// the validator refuses, in one table, so the validator never accepts a character the sanitizer would replace.
// That is the whole of the claim: the pane's `clean` also cuts a run of more than four combining marks and text
// past its length limit, which this table does not cover.
// Moved verbatim from `@uluops/agent-pane`'s `sanitize.ts` at 463b64a (its lines 5-46); the pane's `clean`
// calls `replaceHidden`. The compiled `/g` pattern stays private, so no consumer shares its `lastIndex`.
// Pure, and runs in a browser (D339).
/** Every control (Cc), format character (Cf), surrogate (Cs), Default_Ignorable_Code_Point and line and paragraph
 *  separator (Zl, Zp), as of Unicode 16.0; `test/hidden.test.ts` holds it equal to the runtime's Unicode.
 *  Exported so `validate` refuses exactly what this replaces (recorder spec D229): a copied subset there
 *  let hidden combining marks through, which measure 0 cells and are drawn as a 1-cell `�`. */
export const HIDDEN = [
    [0x0000, 0x001f],
    [0x007f, 0x009f],
    [0x00ad, 0x00ad],
    [0x034f, 0x034f],
    [0x0600, 0x0605],
    [0x061c, 0x061c],
    [0x06dd, 0x06dd],
    [0x070f, 0x070f],
    [0x0890, 0x0891],
    [0x08e2, 0x08e2],
    [0x115f, 0x1160],
    [0x17b4, 0x17b5],
    [0x180b, 0x180f],
    [0x200b, 0x200f],
    [0x2028, 0x202e],
    [0x2060, 0x206f],
    [0x3164, 0x3164],
    [0xd800, 0xdfff],
    [0xfe00, 0xfe0f],
    [0xfeff, 0xfeff],
    [0xffa0, 0xffa0],
    [0xfff0, 0xfffb],
    [0x110bd, 0x110bd],
    [0x110cd, 0x110cd],
    [0x13430, 0x1343f],
    [0x1bca0, 0x1bca3],
    [0x1d173, 0x1d17a],
    [0xe0000, 0xe0fff],
];
const hex = (code) => `\\u{${code.toString(16)}}`;
const UNSAFE = new RegExp(`[${HIDDEN.map(([a, b]) => `${hex(a)}-${hex(b)}`).join('')}]`, 'gu');
/**
 * Whether `text` holds a character `clean` would replace.
 *
 * @param text Any string.
 * @returns True when any code point of `text` is in {@link HIDDEN}.
 */
export function hasHidden(text) {
    UNSAFE.lastIndex = 0;
    return UNSAFE.test(text);
}
/**
 * Each hidden character in `text` replaced by U+FFFD, the one rewrite the pane's `clean` makes for them.
 *
 * @param text Any string.
 * @returns `text` with every character in {@link HIDDEN} replaced, one `�` per code point.
 */
export function replaceHidden(text) {
    return text.replace(UNSAFE, '�');
}
