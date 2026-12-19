// The colour maths of the theme contract (pane spec §8.8, D336): the sixteen and xterm's 256, the derived
// `ansi256` (D166), WCAG luminance and contrast, the floor each palette role must clear and the depths it is
// checked at, and the reference terminal an accent is kept or dropped on (D243). Moved verbatim from
// `@uluops/agent-pane`'s `style.ts` at 463b64a (its lines 14-105, 131-182 and 197-199), so the validator, the
// pane's painters, the sprite studio's host gate and a registry check read one formula and one constant.
// `accentOnTerminal` and `isLight` are D243's and D238's rules, lifted out of the pane's `paletteOf`, which
// calls them, so neither rule exists twice. Pure, and runs in a browser (D339): no import, no global but the
// language's.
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
];
/** xterm's defaults for the sixteen, the values every check reads them as. Terminal themes remap them. */
export const XTERM16 = ['#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5', '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff'];
const LEVELS = [0, 95, 135, 175, 215, 255];
/** A colour as a theme writes it, and the only form the maths reads (D341): anything else measures as NaN. */
const HEX = /^#[0-9a-f]{6}$/i;
const hex2 = (n) => n.toString(16).padStart(2, '0');
/**
 * The colour an xterm-256 index draws: the sixteen, the 6×6×6 cube, then the grey ramp.
 *
 * @param n An index from 0 to 255.
 * @returns `#rrggbb`, by xterm's default palette; `''` for anything but an integer from 0 to 255, which every
 *   function here reads as NaN (D341), so a bad index fails a gate closed.
 */
export function xterm256(n) {
    if (!Number.isInteger(n) || n < 0 || n > 255)
        return '';
    if (n < 16)
        return XTERM16[n];
    if (n >= 232) {
        const grey = 8 + 10 * (n - 232);
        return `#${hex2(grey)}${hex2(grey)}${hex2(grey)}`;
    }
    const at = n - 16;
    return `#${hex2(LEVELS[Math.floor(at / 36)])}${hex2(LEVELS[Math.floor(at / 6) % 6])}${hex2(LEVELS[at % 6])}`;
}
/** CIELAB (D65) from `#rrggbb`. Distance here is perceptual: in plain RGB a muted green's nearest index
 *  is on the grey ramp (Confucius's accent, #2f6a4e, went to 239), in Lab it is a green (65). */
function lab(hex) {
    const linear = (at) => {
        const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const [r, g, b] = [linear(1), linear(3), linear(5)];
    const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
    const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
/** D166: the index nearest a hex colour, from 16 up. The sixteen are left out because terminal themes
 *  remap them, so a derived value never lands where the terminal decides what it means. A tie keeps the
 *  lower index, so the answer is the same in every implementation.
 *
 * @param hex A colour as `#rrggbb`.
 * @returns An index from 16 to 255; NaN when `hex` is not `#rrggbb` (D341).
 */
export function nearest256(hex) {
    if (!HEX.test(hex))
        return Number.NaN;
    const want = lab(hex);
    let best = 16;
    let least = Infinity;
    for (let n = 16; n < 256; n += 1) {
        const [l, a, b] = lab(xterm256(n));
        const distance = (l - want[0]) ** 2 + (a - want[1]) ** 2 + (b - want[2]) ** 2;
        if (distance < least)
            [best, least] = [n, distance];
    }
    return best;
}
/**
 * A written colour at all three depths: a written `ansi256` is the author's, and wins (D166).
 *
 * @param written A palette colour as a theme file writes it.
 * @returns The colour with `ansi256` derived by {@link nearest256} where it was left out (NaN for a bad hex).
 */
export function colourOf(written) {
    return { truecolor: written.truecolor, ansi256: written.ansi256 ?? nearest256(written.truecolor), ansi16: written.ansi16 };
}
/** The contrast floor (§8.8.1): the least ratio each palette role must reach against the ground, at
 *  every depth in {@link DEPTHS}. The sixteen are read as xterm's defaults (`XTERM16`): terminal themes
 *  remap them, so this is a floor. `accent` is also the floor an accent is kept by on the terminal (D243). */
export const FLOOR = { ink: 4.5, accent: 3.0, alert: 3.0, muted: 3.0 };
/** The colour depths the floor is checked at, and a palette is read at. */
export const DEPTHS = ['truecolor', 'ansi256', 'ansi16'];
/**
 * WCAG's relative luminance.
 *
 * @param hex A colour as `#rrggbb`.
 * @returns From 0 (black) to 1 (white); NaN when `hex` is not exactly `#rrggbb` (D341: `parseInt` alone read
 *   a valid prefix, so `#1g2233` or `ff0000` measured as some other colour).
 */
export function luminance(hex) {
    if (!HEX.test(hex))
        return Number.NaN;
    const channel = (at) => {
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
export function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}
/**
 * The colour a palette entry draws as at a depth.
 *
 * @param c A palette colour with all three depths written or derived.
 * @param depth The depth to read it at.
 * @returns `#rrggbb`: the truecolor value, the ansi256 index through xterm's palette, or the ansi16
 *   name through xterm's sixteen; `''` for an index or a name outside them, read as NaN (D341).
 */
export function hexAt(c, depth) {
    if (depth === 'truecolor')
        return c.truecolor;
    return depth === 'ansi256' ? xterm256(c.ansi256) : (XTERM16[ANSI16.indexOf(c.ansi16)] ?? '');
}
/** The terminal's background every accent is measured against (D242: the terminal is taken to be dark).
 *  It is darker than most terminal themes' grounds, so an accent kept near the floor can read under it
 *  there (recorder spec §7.4). A light-terminal setting, if one is added, replaces this. */
export const TERMINAL = '#1e1e1e';
/** A ground whose luminance is over this is light, and is drawn in the terminal's own colours on a dark
 *  terminal (D238). */
export const LIGHT = 0.4;
/**
 * D243: an accent on the terminal's background, at each depth. Off its own pane a theme's accent draws on
 * the terminal, not on its ground, so it is measured against {@link TERMINAL} and kept only where it clears
 * `FLOOR.accent` there. The pane's `paletteOf` and the sprite studio's host gate both read this.
 *
 * @param accent The accent at all three depths.
 * @returns Its ratio and whether it is kept, at each of {@link DEPTHS}. A NaN ratio (a colour that is not
 *   `#rrggbb`) is not kept.
 */
export function accentOnTerminal(accent) {
    // Built from DEPTHS, so a depth added there is measured here too.
    const ratio = Object.fromEntries(DEPTHS.map((depth) => [depth, contrast(hexAt(accent, depth), TERMINAL)]));
    const kept = Object.fromEntries(DEPTHS.map((depth) => [depth, ratio[depth] >= FLOOR.accent]));
    return { ratio, kept };
}
/**
 * D238: whether a ground is light, by its truecolor value. A light ground is drawn in the terminal's own
 * colours on a dark terminal, never as a ground.
 *
 * @param ground The ground at all three depths; only its truecolor value is read.
 * @returns True over {@link LIGHT}. A NaN luminance (a colour that is not `#rrggbb`) reads as light, so a
 *   ground no loader would pass is drawn host.
 */
export function isLight(ground) {
    return !(luminance(ground.truecolor) <= LIGHT);
}
