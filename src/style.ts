// Colour (spec §7 R1, §8.8, D134). A style rides beside the text as cell spans, never inside it: every
// character still passes `clean` in `compose`, so the only escape codes on screen are the ones `sgr`
// writes here, from numbers. The state cell is coloured from the fixed table below whatever the theme
// (D241), so state reads the same on every pane and no ground can hide it. A theme's palette is read here
// by `paletteOf` (recorder spec §7.4), and every other cell of a pane carries a role and its pane's paint
// from `compose` (P-d1b, §7.3): the open pane stands on its theme's ground, and every other pane on the
// terminal's, its borders and labels grey and its accent kept only where it clears the floor there.
import type { Tone } from './apply_layout.js';
import type { Role } from './sprite.js';

/** How many colours the terminal takes. `none` draws plain text. */
export type Depth = 'truecolor' | 'ansi256' | 'ansi16' | 'none';

/** xterm's sixteen, in SGR order. Terminal themes remap these, so a contrast check on them is a floor. */
export const ANSI16 = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'bright_black',
  'bright_red',
  'bright_green',
  'bright_yellow',
  'bright_blue',
  'bright_magenta',
  'bright_cyan',
  'bright_white',
] as const;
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
export const XTERM16: readonly string[] = ['#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5', '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff'];
const LEVELS = [0, 95, 135, 175, 215, 255];
const hex2 = (n: number): string => n.toString(16).padStart(2, '0');

/**
 * The colour an xterm-256 index draws: the sixteen, the 6×6×6 cube, then the grey ramp.
 *
 * @param n An index from 0 to 255.
 * @returns `#rrggbb`, by xterm's default palette.
 */
export function xterm256(n: number): string {
  if (n < 16) return XTERM16[n] as string;
  if (n >= 232) {
    const grey = 8 + 10 * (n - 232);
    return `#${hex2(grey)}${hex2(grey)}${hex2(grey)}`;
  }
  const at = n - 16;
  return `#${hex2(LEVELS[Math.floor(at / 36)] as number)}${hex2(LEVELS[Math.floor(at / 6) % 6] as number)}${hex2(LEVELS[at % 6] as number)}`;
}

/** CIELAB (D65) from `#rrggbb`. Distance here is perceptual: in plain RGB a muted green's nearest index
 *  is on the grey ramp (Confucius's accent, #2f6a4e, went to 239), in Lab it is a green (65). */
function lab(hex: string): readonly [number, number, number] {
  const linear = (at: number): number => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [linear(1), linear(3), linear(5)];
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** D166: the index nearest a hex colour, from 16 up. The sixteen are left out because terminal themes
 *  remap them, so a derived value never lands where the terminal decides what it means. A tie keeps the
 *  lower index, so the answer is the same in every implementation. */
export function nearest256(hex: string): number {
  const want = lab(hex);
  let best = 16;
  let least = Infinity;
  for (let n = 16; n < 256; n += 1) {
    const [l, a, b] = lab(xterm256(n));
    const distance = (l - want[0]) ** 2 + (a - want[1]) ** 2 + (b - want[2]) ** 2;
    if (distance < least) [best, least] = [n, distance];
  }
  return best;
}

/** A written colour at all three depths: a written `ansi256` is the author's, and wins (D166). */
export function colourOf(written: WrittenColour): Colour {
  return { truecolor: written.truecolor, ansi256: written.ansi256 ?? nearest256(written.truecolor), ansi16: written.ansi16 };
}

/** {@link colourOf}, but a derived `ansi256` is found the first time it is read, and kept. `nearest256`
 *  costs about 40 µs, and a frame reads a palette per theme: 64 themes that leave out `ansi256` cost
 *  12.9 ms a frame derived up front, over e12's 16 ms with the rest of a 100-tile frame (recorder spec
 *  §7.7; `probe/census/frame_cost.mjs` in the specs folder, 2026-11-24). Most panes never read most of
 *  it: off the open pane only the accent's is read, for the drop. A local cache on one object, not
 *  module memory. A `truecolor` that is not a string, which no loader passes, is derived at once, so
 *  `nearest256`'s throw on it happens inside `paletteOf`, in the pane's `try`, and never at the draw. */
function lazyColour(written: WrittenColour): Colour {
  if (written.ansi256 !== undefined || typeof written.truecolor !== 'string') return colourOf(written);
  let derived: number | undefined;
  return {
    truecolor: written.truecolor,
    ansi16: written.ansi16,
    get ansi256(): number {
      derived ??= nearest256(written.truecolor);
      return derived;
    },
  };
}

// The contrast maths (§8.8), moved here from `validate.ts` (recorder spec §7.4, D248): `frame` is a stage
// and cannot import the validator, and §8.8's floor and D243's drop must read one formula and one constant.
// `validate.ts` imports these back and re-exports `contrast`, `hexAt`, `FLOOR` and `DEPTHS` on `./validate`.

/** The contrast floor (§8.8.1): the least ratio each palette role must reach against the ground, at
 *  every depth in {@link DEPTHS}. The sixteen are read as xterm's defaults (`XTERM16`): terminal themes
 *  remap them, so this is a floor. `accent` is also the floor an accent is kept by on the terminal (D243). */
export const FLOOR = { ink: 4.5, accent: 3.0, alert: 3.0, muted: 3.0 } as const;
/** The colour depths the floor is checked at, and a palette is read at. */
export const DEPTHS = ['truecolor', 'ansi256', 'ansi16'] as const;
/** One of {@link DEPTHS}: a depth that draws colour. */
export type ColourDepth = (typeof DEPTHS)[number];

/**
 * WCAG's relative luminance.
 *
 * @param hex A colour as `#rrggbb`.
 * @returns From 0 (black) to 1 (white); NaN when `hex` is not one.
 */
export function luminance(hex: string): number {
  const channel = (at: number): number => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * WCAG's contrast ratio of two colours, lighter over darker.
 *
 * @param a A colour as `#rrggbb`.
 * @param b Another, in the same form. The order does not matter.
 * @returns The ratio, from 1 (the same luminance) to 21 (black on white).
 */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The colour a palette entry draws as at a depth.
 *
 * @param c A palette colour with all three depths written or derived.
 * @param depth The depth to read it at.
 * @returns `#rrggbb`: the truecolor value, the ansi256 index through xterm's palette, or the ansi16
 *   name through xterm's sixteen.
 */
export function hexAt(c: Colour, depth: ColourDepth): string {
  if (depth === 'truecolor') return c.truecolor;
  return depth === 'ansi256' ? xterm256(c.ansi256) : (XTERM16[ANSI16.indexOf(c.ansi16)] as string);
}

/** The terminal's background every accent is measured against (D242: the terminal is taken to be dark).
 *  It is darker than most terminal themes' grounds, so an accent kept near the floor can read under it
 *  there (recorder spec §7.4). A light-terminal setting, if one is added, replaces this. */
export const TERMINAL = '#1e1e1e';
/** What muted words and an unthemed or unselected border draw on the terminal's background, and what a
 *  dropped accent's cursor falls back to (recorder spec §7.3), at truecolor and 256. At 16 colours the
 *  grey is not drawn: the cell takes the terminal's own text colour. `bright_black` is kept here as the
 *  value read at 16, but Solarized Dark maps that slot to its own background, and every border vanished
 *  under it (Alex's reading, D262, 2026-11-24); the terminal's default foreground is the one 16-colour
 *  value every terminal theme keeps legible. */
export const GREY: Colour = { truecolor: '#8a8a8a', ansi256: 245, ansi16: 'bright_black' };
/** A sprite's roles on the terminal's background, where a pane has no ground to draw on (U20a-2). A half-block
 *  cell whose halves differ needs both as colours, so ink can't be left to the terminal as a word's is: it is
 *  the state table's light ink. That assumes a dark terminal, as {@link TERMINAL} does (D329): on a light one
 *  the outline loses contrast, a stated limit. `alert` is the sprite's own (an error body), held to 3:1 on the
 *  terminal by a test. At 16 colours a muted body draws as this ink (D329, after D264). */
export const SPRITE_INK: Colour = { truecolor: '#e6e6e6', ansi256: 254, ansi16: 'white' };
export const SPRITE_ALERT: Colour = { truecolor: '#ff5f57', ansi256: 203, ansi16: 'bright_red' };
/** A ground whose luminance is over this is light, and is drawn in the terminal's own colours on a dark
 *  terminal (D238). */
export const LIGHT = 0.4;

/** The five roles of a theme's palette. */
const ROLES = ['ground', 'ink', 'accent', 'alert', 'muted'] as const;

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
  /** The accent's ratio against {@link TERMINAL} at each depth. The sixteen read as xterm's defaults. */
  readonly onTerminal: Readonly<Record<ColourDepth, number>>;
  /** Whether the accent clears `FLOOR.accent` on the terminal at each depth; where it doesn't, it is
   *  dropped there (D243). */
  readonly kept: Readonly<Record<ColourDepth, boolean>>;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A theme's palette, read once per theme per frame (D248). Pure: it reads nothing but the theme, and is
 * the one place that reads the reference terminal. It does not catch throws: both loaders validate, so a
 * throw is a bug here and shows as `pane failed`, not as a look that can't be told from a drop.
 *
 * @param theme A loaded theme, or an archetype.
 * @returns Null when the palette is not an object of five role objects, as an archetype has none. A NaN
 *   luminance reads as light and a NaN ratio as not kept.
 */
export function paletteOf(theme: { readonly [key: string]: unknown }): Palette | null {
  const written = theme['palette'];
  if (!isObject(written) || !ROLES.every((role) => isObject(written[role]))) return null;
  const [ground, ink, accent, alert, muted] = ROLES.map((role) => lazyColour(written[role] as WrittenColour)) as [Colour, Colour, Colour, Colour, Colour];
  // Built from DEPTHS, so a depth added there is measured here too.
  const onTerminal = Object.fromEntries(DEPTHS.map((depth) => [depth, contrast(hexAt(accent, depth), TERMINAL)])) as Record<ColourDepth, number>;
  const kept = Object.fromEntries(DEPTHS.map((depth) => [depth, onTerminal[depth] >= FLOOR.accent])) as Record<ColourDepth, boolean>;
  return { ground, ink, accent, alert, muted, light: !(luminance(ground.truecolor) <= LIGHT), onTerminal, kept };
}

export interface Style {
  readonly fg?: Colour;
  readonly bg?: Colour;
  /** Bold weight (SGR 1). Only the dashboard header's title takes it (DA-0, DB-48). */
  readonly bold?: boolean;
}

/** §8.8: ink on ground per tone. Each pair clears 4.5:1 at all three depths, which a test checks. */
export const STATE_STYLE: Readonly<Record<Tone, Style>> = {
  neutral: { fg: { truecolor: '#e6e6e6', ansi256: 254, ansi16: 'white' }, bg: { truecolor: '#2a2a2a', ansi256: 236, ansi16: 'black' } },
  attention: { fg: { truecolor: '#000000', ansi256: 16, ansi16: 'black' }, bg: { truecolor: '#ffd24d', ansi256: 221, ansi16: 'bright_yellow' } },
  warn: { fg: { truecolor: '#000000', ansi256: 16, ansi16: 'black' }, bg: { truecolor: '#ff9f43', ansi256: 215, ansi16: 'yellow' } },
  alert: { fg: { truecolor: '#ffffff', ansi256: 231, ansi16: 'bright_white' }, bg: { truecolor: '#b3261e', ansi256: 124, ansi16: 'red' } },
};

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
export type Mark = StateMark | { readonly role: SpanRole; readonly paint?: never; readonly state?: never } | SpriteSpanMark;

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

export const RESET = '\u001b[0m';

/**
 * The depth to draw at, from the environment the shell was started in. `NO_COLOR` set to anything but
 * the empty string turns colour off (no-color.org), and so does a dumb terminal. `COLORTERM` is the only
 * claim of truecolor; a `TERM` naming 256 colours gives 256; anything else gets the sixteen.
 */
export function depthOf(env: Readonly<Record<string, string | undefined>>): Depth {
  if ((env['NO_COLOR'] ?? '') !== '') return 'none';
  const term = env['TERM'] ?? '';
  if (term === 'dumb') return 'none';
  if (/^(truecolor|24bit)$/i.test(env['COLORTERM'] ?? '')) return 'truecolor';
  if (/256col/i.test(term)) return 'ansi256';
  return 'ansi16';
}

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** The SGR parameters for one colour, or none when it isn't one: a malformed value draws plain, never
 *  text. Everything returned is digits and `;`. */
function params(colour: Colour, depth: Exclude<Depth, 'none'>, ground: boolean): string | null {
  if (depth === 'truecolor') {
    const hex = HEX.exec(colour.truecolor);
    if (hex === null) return null;
    const [r, g, b] = hex.slice(1).map((part) => Number.parseInt(part, 16));
    return `${ground ? 48 : 38};2;${r};${g};${b}`;
  }
  if (depth === 'ansi256') {
    const n = colour.ansi256;
    return Number.isInteger(n) && n >= 0 && n <= 255 ? `${ground ? 48 : 38};5;${n}` : null;
  }
  const n = ANSI16.indexOf(colour.ansi16);
  if (n < 0) return null;
  return String((n < 8 ? 30 : 82) + (ground ? 10 : 0) + n);
}

/** The escape sequence that starts a style, `''` when it draws nothing at this depth. */
export function sgr(style: Style, depth: Depth): string {
  if (depth === 'none') return '';
  const parts = [style.bold === true ? '1' : null, style.fg === undefined ? null : params(style.fg, depth, false), style.bg === undefined ? null : params(style.bg, depth, true)];
  const set = parts.filter((part): part is string => part !== null);
  return set.length === 0 ? '' : `\u001b[${set.join(';')}m`;
}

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
export function styleOf(mark: CellMark, depth: Depth): Style {
  if ('state' in mark) return Object.hasOwn(STATE_STYLE, mark.state) ? STATE_STYLE[mark.state] : {};
  if (depth === 'none') return {};
  // A sprite mark `compose` never settled has no paint: plain, as an unsettled role mark is (run #50).
  if ('halves' in mark) return mark.paint === undefined ? {} : spriteCell(mark, depth).style;
  // Weight, or the unpainted grey: the dashboard has no palette to draw a colour from (DB-48, DB-104). At 16
  // colours there is no grey, so muted is the terminal's own ink there, as an unpainted pane's is (D262).
  if ('emphasis' in mark) return mark.emphasis === 'bold' ? { bold: true } : mark.emphasis === 'muted' && depth !== 'ansi16' ? { fg: GREY } : {};
  // A role mark that `compose` never settled has no paint. None can reach here (every span lies inside a
  // settled rectangle), but it draws plain rather than throwing, as a mark is data.
  if (!('paint' in mark)) return {};
  const { palette, grounded } = mark.paint;
  if (palette !== null && grounded) {
    // D264: at 16 colours a theme's muted is its ink on its ground, since the sixteen a theme names for it
    // can vanish on the ground under a terminal theme (D262's reading).
    const muted = depth === 'ansi16' ? palette.ink : palette.muted;
    const fg = mark.role === 'ink' ? palette.ink : mark.role === 'muted' ? muted : mark.role === 'accent' || mark.role === 'cursor' ? palette.accent : undefined;
    return fg === undefined ? {} : { fg, bg: palette.ground };
  }
  const accent = palette !== null && palette.kept[depth] ? palette.accent : undefined;
  // D262: no grey at 16 colours, so a muted word or a grey border is the terminal's own text colour there.
  const grey = depth === 'ansi16' ? undefined : GREY;
  const fg = mark.role === 'muted' ? grey : mark.role === 'accent' ? accent : mark.role === 'cursor' ? (accent ?? grey) : undefined;
  return fg === undefined ? {} : { fg };
}

/** A sprite cell's character (§8.7): the one statement of the half-block rule. One half set draws `▀` or `▄`, both
 *  alike `█`, two that differ `▀`, the lower half then drawn behind it. The painter applies it to roles and the
 *  terminal writers to the colours those roles take at a depth, where an emblem half and a body half that take
 *  one colour keep the emblem's alone (D330). `sprite()`'s own `char` is the shape alone, as the studio's engine draws it (SP15). */
export function halfBlock<T>(top: T | null, bottom: T | null, same: (a: T, b: T) => boolean = Object.is): ' ' | '▀' | '▄' | '█' {
  if (top === null) return bottom === null ? ' ' : '▄';
  return bottom === null || !same(top, bottom) ? '▀' : '█';
}

/** How a settled sprite cell draws at a depth: its character and its style. */
export interface SpriteDraw {
  readonly char: ' ' | '▀' | '▄' | '█';
  readonly style: Style;
}

/** A sprite role's colour at a depth. */
function spriteColour(role: Role, { palette, grounded }: PanePaint, depth: Exclude<Depth, 'none'>): Colour {
  if (palette !== null && grounded) {
    // D264: at 16 colours a theme's muted is its ink on its ground.
    if (role === 'muted') return depth === 'ansi16' ? palette.ink : palette.muted;
    return palette[role];
  }
  switch (role) {
    // D329: no grey at 16 colours (D262), so a muted body is the sprite's ink there, as a muted word is the terminal's.
    case 'muted':
      return depth === 'ansi16' ? SPRITE_INK : GREY;
    case 'alert':
      return SPRITE_ALERT;
    case 'ink':
      return SPRITE_INK;
    case 'accent':
      // D243: an accent dropped at this depth draws as ink, as a dropped accent's text does.
      return palette !== null && palette.kept[depth] ? palette.accent : SPRITE_INK;
    default:
      return role satisfies never;
  }
}

/**
 * A sprite cell at a depth (§8.7, U20a-2). A grounded pane draws each role from its palette and an empty half on
 * its ground; elsewhere the roles take {@link SPRITE_INK}, {@link GREY} (ink at 16 colours, D329), the accent
 * where it is kept (else ink, D243), and {@link SPRITE_ALERT}, and an empty half shows the terminal. Where an
 * emblem half and a body half would take one colour, the body's half is left empty, so the emblem's edge stays
 * apart from the outline (D330). With no colour, a cell whose halves are both set is whole, since `▀` over a background can't show
 * its lower half.
 */
export function spriteCell({ halves, paint }: SpriteMark, depth: Depth): SpriteDraw {
  if (depth === 'none') return { char: halves.top !== null && halves.bottom !== null ? '█' : halfBlock(halves.top, halves.bottom), style: {} };
  let top = halves.top === null ? null : spriteColour(halves.top, paint, depth);
  let bottom = halves.bottom === null ? null : spriteColour(halves.bottom, paint, depth);
  if (halves.emblem !== undefined && top !== null && bottom !== null && top === bottom) {
    if (halves.emblem === 'top') bottom = null;
    else top = null;
  }
  const char = halfBlock(top, bottom);
  const ground = paint.grounded && paint.palette !== null ? paint.palette.ground : undefined;
  const front = top ?? bottom;
  if (front === null) return { char, style: ground === undefined ? {} : { bg: ground } };
  const back = char === '▀' && bottom !== null ? bottom : ground;
  return { char, style: back === undefined ? { fg: front } : { fg: front, bg: back } };
}

/** The character a cell draws at a depth: a settled sprite cell's from {@link spriteCell}, any other as written. */
export function cellChar(char: string, mark: CellMark | null, depth: Depth): string {
  return mark !== null && 'halves' in mark && mark.paint !== undefined ? spriteCell(mark, depth).char : char;
}

/** One row of cells and the mark of each, as `compose` leaves it, to one line of terminal output. Every
 *  line ends in the default style, so clearing to its end can't paint a ground across the screen. */
export function render(chars: readonly string[], marks: readonly (CellMark | null)[], depth: Depth): string {
  let out = '';
  let open = '';
  // `compose` makes one mark per role per pane, so neighbouring cells share one: its escape is reused.
  let last: CellMark | null = null;
  let lastWant = '';
  for (let at = 0; at < chars.length; at += 1) {
    const mark = marks[at] ?? null;
    const want = mark === last ? lastWant : mark === null ? '' : sgr(styleOf(mark, depth), depth);
    last = mark;
    lastWant = want;
    if (want !== open) {
      out += open === '' ? want : RESET + want;
      open = want;
    }
    out += cellChar(chars[at] as string, mark, depth);
  }
  return open === '' ? out : out + RESET;
}

/** A frame's rows for the terminal. Trailing blank cells drop unless something colours them, so at
 *  `none` the rows are exactly `compose`'s, and a grounded pane's trailing ground survives. */
export function screenRows(canvas: { readonly chars: readonly (readonly string[])[]; readonly marks: readonly (readonly (CellMark | null)[])[] }, depth: Depth): string[] {
  return canvas.chars.map((chars, y) => {
    const marks = canvas.marks[y] ?? [];
    const coloured = (mark: CellMark | null | undefined) => mark != null && sgr(styleOf(mark, depth), depth) !== '';
    let end = chars.length;
    while (end > 0 && (chars[end - 1] as string).trim() === '' && !coloured(marks[end - 1])) end -= 1;
    return render(chars.slice(0, end), marks.slice(0, end), depth);
  });
}
