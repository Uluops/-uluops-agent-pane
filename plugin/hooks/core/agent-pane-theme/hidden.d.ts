/** Every control (Cc), format character (Cf), surrogate (Cs), Default_Ignorable_Code_Point and line and paragraph
 *  separator (Zl, Zp), as of Unicode 16.0; `test/hidden.test.ts` holds it equal to the runtime's Unicode.
 *  Exported so `validate` refuses exactly what this replaces (recorder spec D229): a copied subset there
 *  let hidden combining marks through, which measure 0 cells and are drawn as a 1-cell `�`. */
export declare const HIDDEN: readonly (readonly [number, number])[];
/**
 * Whether `text` holds a character `clean` would replace.
 *
 * @param text Any string.
 * @returns True when any code point of `text` is in {@link HIDDEN}.
 */
export declare function hasHidden(text: string): boolean;
/**
 * Each hidden character in `text` replaced by U+FFFD, the one rewrite the pane's `clean` makes for them.
 *
 * @param text Any string.
 * @returns `text` with every character in {@link HIDDEN} replaced, one `�` per code point.
 */
export declare function replaceHidden(text: string): string;
