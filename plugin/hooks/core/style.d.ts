import { type Colour, type ColourDepth } from './agent-pane-theme/colour.js';
import type { Tone } from './apply_layout.js';
import type { Role } from './sprite.js';
/** How many colours the terminal takes. `none` draws plain text. */
export type Depth = 'truecolor' | 'ansi256' | 'ansi16' | 'none';
/** What muted words and an unthemed or unselected border draw on the terminal's background, and what a
 *  dropped accent's cursor falls back to (recorder spec §7.3), at truecolor and 256. At 16 colours the
 *  grey is not drawn: the cell takes the terminal's own text colour. `bright_black` is kept here as the
 *  value read at 16, but Solarized Dark maps that slot to its own background, and every border vanished
 *  under it (Alex's reading, D262, 2026-11-24); the terminal's default foreground is the one 16-colour
 *  value every terminal theme keeps legible. */
export declare const GREY: Colour;
/** A sprite's roles on the terminal's background, where a pane has no ground to draw on (U20a-2). A half-block
 *  cell whose halves differ needs both as colours, so ink can't be left to the terminal as a word's is: it is
 *  the state table's light ink. That assumes a dark terminal, as `TERMINAL` (`/colour`) does (D329): on a light one
 *  the outline loses contrast, a stated limit. `alert` is the sprite's own (an error body), held to 3:1 on the
 *  terminal by a test. At 16 colours a muted body draws as this ink (D329, after D264). */
export declare const SPRITE_INK: Colour;
export declare const SPRITE_ALERT: Colour;
/** A theme's palette, as drawing reads it (recorder spec §7.4, D248, D249). */
export interface Palette {
    readonly ground: Colour;
    readonly ink: Colour;
    readonly accent: Colour;
    /** The sprite's error mood, for U20. Nothing draws it yet. */
    readonly alert: Colour;
    readonly muted: Colour;
    /** The ground is light, at every depth (D249): it is drawn host, never its ground (D238). */
    readonly light: boolean;
    /** The accent's ratio against `TERMINAL` (`/colour`) at each depth. The sixteen read as xterm's defaults. */
    readonly onTerminal: Readonly<Record<ColourDepth, number>>;
    /** Whether the accent clears `FLOOR.accent` on the terminal at each depth; where it doesn't, it is
     *  dropped there (D243). */
    readonly kept: Readonly<Record<ColourDepth, boolean>>;
}
/**
 * A theme's palette, read once per theme per frame (D248). Pure: it reads nothing but the theme, and is
 * the one place that reads the reference terminal. It does not catch throws: both loaders validate, so a
 * throw is a bug here and shows as `pane failed`, not as a look that can't be told from a drop.
 *
 * @param theme A loaded theme, or an archetype.
 * @returns Null when the palette is not an object of five role objects, as an archetype has none. A NaN
 *   luminance reads as light and a NaN ratio as not kept.
 */
export declare function paletteOf(theme: {
    readonly [key: string]: unknown;
}): Palette | null;
export interface Style {
    readonly fg?: Colour;
    readonly bg?: Colour;
    /** Bold weight (SGR 1). Only the dashboard header's title takes it (DA-0, DB-48). */
    readonly bold?: boolean;
}
/** §8.8: ink on ground per tone. Each pair clears 4.5:1 at all three depths, which a test checks. */
export declare const STATE_STYLE: Readonly<Record<Tone, Style>>;
/** A state cell's mark: the fixed table colours it (D241), whatever pane it is in. */
export interface StateMark {
    readonly state: Tone;
}
/** The roles a cell can take. One vocabulary with the sprite's palette (`Role`), less `alert`, which
 *  stays the sprite's for U20, plus `cursor`, which only `compose` writes: the cursor pane's border lines
 *  and a row's `▸` (recorder spec §7.2, D246). */
export type CellRole = Exclude<Role, 'alert'> | 'cursor';
/** The roles a paint function marks text with. Ink has no mark. */
export type SpanRole = Extract<CellRole, 'accent' | 'muted'>;
/** What a run of cells is, which `paint` knows and the painter turns into colour: the state cell, or a
 *  role (D246). */
export type Mark = StateMark | {
    readonly role: SpanRole;
    readonly paint?: never;
    readonly state?: never;
} | SpriteSpanMark;
/** A sprite cell's two halves (§8.7, U20a-2): each a palette role, or null where the half is empty. */
export interface Halves {
    readonly top: Role | null;
    readonly bottom: Role | null;
    /** The half the emblem paints when the other is the body's: where the two would draw one colour, the emblem's
     *  half alone is drawn, so its edge stays apart from the outline (D330). */
    readonly emblem?: 'top' | 'bottom';
}
/** A sprite cell as the painter marks it, before `compose` gives it its pane's paint. */
export interface SpriteSpanMark {
    readonly halves: Halves;
    readonly paint?: never;
    readonly state?: never;
    readonly role?: never;
}
/** A sprite cell once settled: its halves and its pane's paint. */
export interface SpriteMark {
    readonly halves: Halves;
    readonly paint: PanePaint;
}
/** How one pane is drawn: its theme's palette, and whether it stands on that palette's ground (D235). A
 *  pane with no theme, or whose theme has no palette, is `{ palette: null, grounded: false }`. */
export interface PanePaint {
    readonly palette: Palette | null;
    readonly grounded: boolean;
}
/** A cell inside a pane, once `compose` has settled it: its role, and its pane's paint. */
export interface PaneMark {
    readonly role: CellRole;
    readonly paint: PanePaint;
}
/** A header or list cell drawn bold in the terminal's own ink (DA-0, DB-48), or muted in the fixed grey an
 *  unpainted pane's muted words take (DB-104). The dashboard has no theme, and the default theme is an archetype
 *  with no palette, so its cells take weight or the grey, never a theme's colour (DB-93). */
export interface EmphasisMark {
    readonly emphasis: 'bold' | 'muted';
}
/** What a span on the header row (row 0) can carry: the state, as the count of sessions that need you
 *  takes `attention` like a BLOCKED cell (DB-48), or emphasis. Never a role: no pane's pass settles row 0,
 *  so a role there would have no paint. */
export type HeaderMark = StateMark | EmphasisMark;
/** A run of header cells. `at` and `cells` count terminal cells, not characters. */
export interface HeaderSpan {
    readonly at: number;
    readonly cells: number;
    readonly mark: HeaderMark;
}
/** What a canvas cell carries: the state, a pane's mark, header emphasis, or (outside every pane) nothing. */
export type CellMark = StateMark | PaneMark | EmphasisMark | SpriteMark;
/** A run of cells on one line. `at` and `cells` count terminal cells, not characters. */
export interface Span {
    readonly at: number;
    readonly cells: number;
    readonly mark: Mark;
}
export interface StyledLine {
    readonly text: string;
    readonly spans: readonly Span[];
}
export declare const RESET = "\u001B[0m";
/**
 * The depth to draw at, from the environment the shell was started in. `NO_COLOR` set to anything but
 * the empty string turns colour off (no-color.org), and so does a dumb terminal. `COLORTERM` is the only
 * claim of truecolor; a `TERM` naming 256 colours gives 256; anything else gets the sixteen.
 */
export declare function depthOf(env: Readonly<Record<string, string | undefined>>): Depth;
/** The escape sequence that starts a style, `''` when it draws nothing at this depth. */
export declare function sgr(style: Style, depth: Depth): string;
/**
 * A cell's colours at a depth (recorder spec §7.3). The state takes the fixed table (D241). A grounded
 * pane draws each role on its ground. At 16 colours its muted draws as its ink (D264), since a theme's
 * 16-colour muted can be the terminal's background. On the terminal's background ink is the terminal's
 * own, muted words and borders are {@link GREY}, and the accent draws only where it is kept at this
 * depth (D243): a dropped accent is plain text, and a dropped cursor grey.
 *
 * @param mark A settled cell mark.
 * @param depth The depth being drawn. At `none` nothing is coloured.
 * @returns The style. A tone or role outside the table draws plain and never throws: a mark is data.
 */
export declare function styleOf(mark: CellMark, depth: Depth): Style;
/** A sprite cell's character (§8.7): the one statement of the half-block rule. One half set draws `▀` or `▄`, both
 *  alike `█`, two that differ `▀`, the lower half then drawn behind it. The painter applies it to roles and the
 *  terminal writers to the colours those roles take at a depth, where an emblem half and a body half that take
 *  one colour keep the emblem's alone (D330). `sprite()`'s own `char` is the shape alone, as the studio's engine draws it (SP15). */
export declare function halfBlock<T>(top: T | null, bottom: T | null, same?: (a: T, b: T) => boolean): ' ' | '▀' | '▄' | '█';
/** How a settled sprite cell draws at a depth: its character and its style. */
export interface SpriteDraw {
    readonly char: ' ' | '▀' | '▄' | '█';
    readonly style: Style;
}
/**
 * A sprite cell at a depth (§8.7, U20a-2). A grounded pane draws each role from its palette and an empty half on
 * its ground; elsewhere the roles take {@link SPRITE_INK}, {@link GREY} (ink at 16 colours, D329), the accent
 * where it is kept (else ink, D243), and {@link SPRITE_ALERT}, and an empty half shows the terminal. Where an
 * emblem half and a body half would take one colour, the body's half is left empty, so the emblem's edge stays
 * apart from the outline (D330). With no colour, a cell whose halves are both set is whole, since `▀` over a background can't show
 * its lower half.
 */
export declare function spriteCell({ halves, paint }: SpriteMark, depth: Depth): SpriteDraw;
/** The character a cell draws at a depth: a settled sprite cell's from {@link spriteCell}, any other as written. */
export declare function cellChar(char: string, mark: CellMark | null, depth: Depth): string;
/** One row of cells and the mark of each, as `compose` leaves it, to one line of terminal output. Every
 *  line ends in the default style, so clearing to its end can't paint a ground across the screen. */
export declare function render(chars: readonly string[], marks: readonly (CellMark | null)[], depth: Depth): string;
/** A frame's rows for the terminal. Trailing blank cells drop unless something colours them, so at
 *  `none` the rows are exactly `compose`'s, and a grounded pane's trailing ground survives. */
export declare function screenRows(canvas: {
    readonly chars: readonly (readonly string[])[];
    readonly marks: readonly (readonly (CellMark | null)[])[];
}, depth: Depth): string[];
