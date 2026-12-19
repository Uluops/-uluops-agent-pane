/**
 * The cells one code point takes. Exported for the pane's `fit` and `fitTail` (D336).
 *
 * @param char A string; only its first code point is read, not a grapheme.
 * @returns 0 for an empty string or a combining mark that is not hidden; 2 for East Asian Wide or Fullwidth
 *   that is not hidden; 1 otherwise. A hidden character is 1, wide or not, since the pane draws it as a
 *   one-cell `�` (D341: U+115F and U+3164 are in both tables, and measured 2).
 */
export declare function width(char: string): number;
/**
 * A string's width in terminal cells: the sum of {@link width} over its code points.
 *
 * @param text Any string.
 * @returns The cells it takes when the pane draws it.
 */
export declare function cells(text: string): number;
