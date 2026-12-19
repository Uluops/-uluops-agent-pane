/** xterm's sixteen, in SGR order. Terminal themes remap these, so a contrast check on them is a floor. */
export declare const ANSI16: readonly ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "bright_black", "bright_red", "bright_green", "bright_yellow", "bright_blue", "bright_magenta", "bright_cyan", "bright_white"];
export type Ansi16 = (typeof ANSI16)[number];
/** One colour at each depth, as a theme's palette writes it (§8.3). */
export interface Colour {
    readonly truecolor: string;
    readonly ansi256: number;
    readonly ansi16: Ansi16;
}
/** A palette colour as a theme file writes it: `ansi256` may be left out and is derived (D166). `ansi16`
 *  may not, because the sixteen are a judgement no distance makes: by any metric a dark or muted hue's
 *  nearest of the sixteen is grey, which is how three of the four worked themes would lose their accent. */
export interface WrittenColour {
    readonly truecolor: string;
    readonly ansi256?: number;
    readonly ansi16: Ansi16;
}
/** xterm's defaults for the sixteen, the values every check reads them as. Terminal themes remap them. */
export declare const XTERM16: readonly string[];
/**
 * The colour an xterm-256 index draws: the sixteen, the 6×6×6 cube, then the grey ramp.
 *
 * @param n An index from 0 to 255.
 * @returns `#rrggbb`, by xterm's default palette; `''` for anything but an integer from 0 to 255, which every
 *   function here reads as NaN (D341), so a bad index fails a gate closed.
 */
export declare function xterm256(n: number): string;
/** D166: the index nearest a hex colour, from 16 up. The sixteen are left out because terminal themes
 *  remap them, so a derived value never lands where the terminal decides what it means. A tie keeps the
 *  lower index, so the answer is the same in every implementation.
 *
 * @param hex A colour as `#rrggbb`.
 * @returns An index from 16 to 255; NaN when `hex` is not `#rrggbb` (D341).
 */
export declare function nearest256(hex: string): number;
/**
 * A written colour at all three depths: a written `ansi256` is the author's, and wins (D166).
 *
 * @param written A palette colour as a theme file writes it.
 * @returns The colour with `ansi256` derived by {@link nearest256} where it was left out (NaN for a bad hex).
 */
export declare function colourOf(written: WrittenColour): Colour;
/** The contrast floor (§8.8.1): the least ratio each palette role must reach against the ground, at
 *  every depth in {@link DEPTHS}. The sixteen are read as xterm's defaults (`XTERM16`): terminal themes
 *  remap them, so this is a floor. `accent` is also the floor an accent is kept by on the terminal (D243). */
export declare const FLOOR: {
    readonly ink: 4.5;
    readonly accent: 3;
    readonly alert: 3;
    readonly muted: 3;
};
/** The colour depths the floor is checked at, and a palette is read at. */
export declare const DEPTHS: readonly ["truecolor", "ansi256", "ansi16"];
/** One of {@link DEPTHS}: a depth that draws colour. */
export type ColourDepth = (typeof DEPTHS)[number];
/**
 * WCAG's relative luminance.
 *
 * @param hex A colour as `#rrggbb`.
 * @returns From 0 (black) to 1 (white); NaN when `hex` is not exactly `#rrggbb` (D341: `parseInt` alone read
 *   a valid prefix, so `#1g2233` or `ff0000` measured as some other colour).
 */
export declare function luminance(hex: string): number;
/**
 * WCAG's contrast ratio of two colours, lighter over darker.
 *
 * @param a A colour as `#rrggbb`.
 * @param b Another, in the same form. The order does not matter.
 * @returns The ratio, from 1 (the same luminance) to 21 (black on white).
 */
export declare function contrast(a: string, b: string): number;
/**
 * The colour a palette entry draws as at a depth.
 *
 * @param c A palette colour with all three depths written or derived.
 * @param depth The depth to read it at.
 * @returns `#rrggbb`: the truecolor value, the ansi256 index through xterm's palette, or the ansi16
 *   name through xterm's sixteen; `''` for an index or a name outside them, read as NaN (D341).
 */
export declare function hexAt(c: Colour, depth: ColourDepth): string;
/** The terminal's background every accent is measured against (D242: the terminal is taken to be dark).
 *  It is darker than most terminal themes' grounds, so an accent kept near the floor can read under it
 *  there (recorder spec §7.4). A light-terminal setting, if one is added, replaces this. */
export declare const TERMINAL = "#1e1e1e";
/** A ground whose luminance is over this is light, and is drawn in the terminal's own colours on a dark
 *  terminal (D238). */
export declare const LIGHT = 0.4;
/** The accent against {@link TERMINAL} at one depth, and whether it is kept there. */
export interface OnTerminal {
    /** The accent's ratio against {@link TERMINAL} at each depth. The sixteen read as xterm's defaults. */
    readonly ratio: Readonly<Record<ColourDepth, number>>;
    /** Whether the accent clears `FLOOR.accent` on the terminal at each depth; where it doesn't, it is
     *  dropped there (D243). */
    readonly kept: Readonly<Record<ColourDepth, boolean>>;
}
/**
 * D243: an accent on the terminal's background, at each depth. Off its own pane a theme's accent draws on
 * the terminal, not on its ground, so it is measured against {@link TERMINAL} and kept only where it clears
 * `FLOOR.accent` there. The pane's `paletteOf` and the sprite studio's host gate both read this.
 *
 * @param accent The accent at all three depths.
 * @returns Its ratio and whether it is kept, at each of {@link DEPTHS}. A NaN ratio (a colour that is not
 *   `#rrggbb`) is not kept.
 */
export declare function accentOnTerminal(accent: Colour): OnTerminal;
/**
 * D238: whether a ground is light, by its truecolor value. A light ground is drawn in the terminal's own
 * colours on a dark terminal, never as a ground.
 *
 * @param ground The ground at all three depths; only its truecolor value is read.
 * @returns True over {@link LIGHT}. A NaN luminance (a colour that is not `#rrggbb`) reads as light, so a
 *   ground no loader would pass is drawn host.
 */
export declare function isLight(ground: Colour): boolean;
