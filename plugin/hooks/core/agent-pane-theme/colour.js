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
export const XTERM16 = ['#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5', '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff'];
const LEVELS = [0, 95, 135, 175, 215, 255];
const HEX = /^#[0-9a-f]{6}$/i;
const hex2 = (n) => n.toString(16).padStart(2, '0');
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
export function colourOf(written) {
    return { truecolor: written.truecolor, ansi256: written.ansi256 ?? nearest256(written.truecolor), ansi16: written.ansi16 };
}
export const FLOOR = { ink: 4.5, accent: 3.0, alert: 3.0, muted: 3.0 };
export const DEPTHS = ['truecolor', 'ansi256', 'ansi16'];
export function luminance(hex) {
    if (!HEX.test(hex))
        return Number.NaN;
    const channel = (at) => {
        const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
export function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}
export function hexAt(c, depth) {
    if (depth === 'truecolor')
        return c.truecolor;
    return depth === 'ansi256' ? xterm256(c.ansi256) : (XTERM16[ANSI16.indexOf(c.ansi16)] ?? '');
}
export const TERMINAL = '#1e1e1e';
export const LIGHT = 0.4;
export function accentOnTerminal(accent) {
    const ratio = Object.fromEntries(DEPTHS.map((depth) => [depth, contrast(hexAt(accent, depth), TERMINAL)]));
    const kept = Object.fromEntries(DEPTHS.map((depth) => [depth, ratio[depth] >= FLOOR.accent]));
    return { ratio, kept };
}
export function isLight(ground) {
    return !(luminance(ground.truecolor) <= LIGHT);
}
