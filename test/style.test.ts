import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Tone } from '../src/apply_layout.js';
import { readFileSync } from 'node:fs';
import { ARCHETYPES } from '../src/tty.js';
import { ANSI16, colourOf, FLOOR, LIGHT, TERMINAL, type Colour } from '@uluops/agent-pane-theme/colour';
import { depthOf, GREY as GREY_COLOUR, paletteOf, render, RESET, screenRows, sgr, STATE_STYLE, styleOf, type CellMark, type Depth, type Mark } from '../src/style.js';

const TONES = Object.keys(STATE_STYLE) as Tone[];
const DEPTHS: Exclude<Depth, 'none'>[] = ['truecolor', 'ansi256', 'ansi16'];

test('NO_COLOR set to anything turns colour off, and an empty one does not', () => {
  assert.equal(depthOf({ NO_COLOR: '1', COLORTERM: 'truecolor', TERM: 'xterm-256color' }), 'none');
  assert.equal(depthOf({ NO_COLOR: '0' }), 'none');
  assert.equal(depthOf({ NO_COLOR: '', TERM: 'xterm-256color' }), 'ansi256');
});

test('a dumb terminal draws plain text', () => {
  assert.equal(depthOf({ TERM: 'dumb' }), 'none');
  assert.equal(depthOf({ TERM: 'dumb', COLORTERM: 'truecolor' }), 'none');
});

test('the ladder: truecolor only when COLORTERM claims it, 256 from TERM, else sixteen', () => {
  assert.equal(depthOf({ COLORTERM: 'truecolor', TERM: 'xterm' }), 'truecolor');
  assert.equal(depthOf({ COLORTERM: '24bit' }), 'truecolor');
  assert.equal(depthOf({ COLORTERM: 'yes', TERM: 'xterm-256color' }), 'ansi256');
  assert.equal(depthOf({ TERM: 'screen-256color' }), 'ansi256');
  assert.equal(depthOf({ TERM: 'xterm' }), 'ansi16');
  assert.equal(depthOf({}), 'ansi16');
});

test('each tone draws its table pair at every depth (§8.8)', () => {
  const want: Record<Tone, Record<Exclude<Depth, 'none'>, string>> = {
    neutral: { truecolor: '38;2;230;230;230;48;2;42;42;42', ansi256: '38;5;254;48;5;236', ansi16: '37;40' },
    attention: { truecolor: '38;2;0;0;0;48;2;255;210;77', ansi256: '38;5;16;48;5;221', ansi16: '30;103' },
    warn: { truecolor: '38;2;0;0;0;48;2;255;159;67', ansi256: '38;5;16;48;5;215', ansi16: '30;43' },
    alert: { truecolor: '38;2;255;255;255;48;2;179;38;30', ansi256: '38;5;231;48;5;124', ansi16: '97;41' },
  };
  for (const tone of TONES) {
    for (const depth of DEPTHS) assert.equal(sgr(STATE_STYLE[tone], depth), `\u001b[${want[tone][depth]}m`, `${tone} at ${depth}`);
    assert.equal(sgr(STATE_STYLE[tone], 'none'), '');
  }
});

test('the state cell sets its own ink and ground at every depth, so no theme ground shows through it', () => {
  // Both halves present means the table decides every pixel of the cell, whatever is painted around it.
  for (const tone of TONES) {
    for (const depth of DEPTHS) {
      const code = sgr(STATE_STYLE[tone], depth);
      assert.match(code, depth === 'ansi16' ? /^\u001b\[(3\d|9\d);(4\d|10\d)m$/ : /^\u001b\[38;[25];[\d;]+;48;[25];[\d;]+m$/, `${tone} at ${depth}`);
    }
  }
});

// xterm's defaults, as the prototype validator reads them (theme-0.3/validate_0_3.py).
const XTERM16 = ['#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5', '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff'];
function x256(n: number): string {
  if (n < 16) return XTERM16[n] as string;
  const hex = (v: number) => v.toString(16).padStart(2, '0');
  if (n >= 232) return `#${hex(8 + 10 * (n - 232)).repeat(3)}`;
  const level = [0, 95, 135, 175, 215, 255];
  const k = n - 16;
  return `#${hex(level[Math.floor(k / 36)] as number)}${hex(level[Math.floor(k / 6) % 6] as number)}${hex(level[k % 6] as number)}`;
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
const hexAt = (colour: Colour, depth: Exclude<Depth, 'none'>) =>
  depth === 'truecolor' ? colour.truecolor : depth === 'ansi256' ? x256(colour.ansi256) : (XTERM16[ANSI16.indexOf(colour.ansi16)] as string);

test('every tone clears 4.5:1 at all three depths', () => {
  for (const tone of TONES) {
    const { fg, bg } = STATE_STYLE[tone];
    assert.ok(fg !== undefined && bg !== undefined);
    for (const depth of DEPTHS) {
      const ratio = contrast(hexAt(fg, depth), hexAt(bg, depth));
      assert.ok(ratio >= 4.5, `${tone} at ${depth} is ${ratio.toFixed(2)}:1`);
    }
  }
  // The check can fail: grey on grey doesn't clear it.
  assert.ok(contrast('#777777', '#555555') < 4.5);
});

test('a malformed colour draws nothing, and what is drawn is digits', () => {
  const odd: Colour[] = [
    { truecolor: 'red', ansi256: 300, ansi16: 'pink' as never },
    { truecolor: '#12345', ansi256: 1.5, ansi16: '__proto__' as never },
    { truecolor: '#zzzzzz;2J', ansi256: -1, ansi16: 'toString' as never },
    { truecolor: 'x#1234567', ansi256: Number.NaN, ansi16: '' as never },
  ];
  for (const colour of odd) for (const depth of DEPTHS) assert.equal(sgr({ fg: colour, bg: colour }, depth), '', `${JSON.stringify(colour)} at ${depth}`);
  assert.equal(sgr({}, 'truecolor'), '');
  assert.equal(sgr({ fg: { truecolor: '#0A0b0C', ansi256: 0, ansi16: 'black' } }, 'truecolor'), '\u001b[38;2;10;11;12m');
  assert.equal(sgr({ bg: { truecolor: '#000000', ansi256: 255, ansi16: 'bright_black' } }, 'ansi256'), '\u001b[48;5;255m');
  assert.equal(sgr({ fg: { truecolor: '#000000', ansi256: 0, ansi16: 'bright_black' } }, 'ansi16'), '\u001b[90m');
});

test('a tone outside the table draws plain and never throws', () => {
  for (const state of ['x', '__proto__', 'toString', 'constructor']) {
    assert.deepEqual(styleOf({ state } as unknown as CellMark, 'ansi16'), {});
    assert.equal(render(['a'], [{ state } as unknown as CellMark], 'ansi16'), 'a');
  }
});

const N: Mark = { state: 'neutral' };
const A: Mark = { state: 'alert' };

test('render opens a style where marks change, resets before plain text, and ends every line plain', () => {
  const on = sgr(STATE_STYLE.neutral, 'ansi16');
  const alert = sgr(STATE_STYLE.alert, 'ansi16');
  assert.equal(render(['a', 'b', 'c', 'd'], [null, N, N, null], 'ansi16'), `a${on}bc${RESET}d`);
  assert.equal(render(['a', 'b'], [N, A], 'ansi16'), `${on}a${RESET}${alert}b${RESET}`);
  assert.equal(render(['a', 'b'], [null, N], 'ansi16'), `a${on}b${RESET}`);
  assert.equal(render(['a', 'b', 'c'], [null, N, null], 'none'), 'abc');
  // A wide character's right half is an empty cell, and adds nothing.
  assert.equal(render(['検', '', 'x'], [N, N, null], 'ansi16'), `${on}検${RESET}x`);
});

test('screenRows at none is the plain frame, and keeps a coloured trailing space when colouring', () => {
  const canvas = { chars: [['a', ' ', ' '], [' ', ' ', ' '], ['b', ' ', ' ']], marks: [[null, null, null], [null, null, null], [null, N, null]] };
  assert.deepEqual(screenRows(canvas, 'none'), ['a', '', 'b']);
  assert.deepEqual(screenRows(canvas, 'ansi16'), ['a', '', `b${sgr(STATE_STYLE.neutral, 'ansi16')} ${RESET}`]);
});

// Recorder spec §7.4 (D243, D248, D249): a theme's palette as drawing will read it.
const fixtureTheme = (name: string) => JSON.parse(readFileSync(new URL(`../../test/fixtures/${name}.theme.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
const withPalette = (palette: Record<string, unknown>) => ({ theme_id: 't', palette });
const colour = (truecolor: string, ansi256: number, ansi16: (typeof ANSI16)[number]) => ({ truecolor, ansi256, ansi16 });
const DARK = { ground: colour('#000000', 16, 'black'), ink: colour('#ffffff', 231, 'bright_white'), accent: colour('#d9a441', 179, 'yellow'), alert: colour('#d0605c', 167, 'red'), muted: colour('#8a8a8a', 245, 'bright_black') };

test("e5: the accent is kept or dropped on the terminal at each depth, by the worked themes' ratios (D243)", () => {
  const kept = (name: string) => paletteOf(fixtureTheme(name))?.kept;
  const ratios = (name: string) => Object.values(paletteOf(fixtureTheme(name))?.onTerminal ?? {}).map((r) => r.toFixed(1));
  // Confucius: dropped at truecolor (2.6:1) and 16 colours (1.8:1), kept at 256 (3.7:1).
  assert.deepEqual(kept('confucius'), { truecolor: false, ansi256: true, ansi16: false });
  assert.deepEqual(ratios('confucius'), ['2.6', '3.7', '1.8']);
  // Rams: dropped at 16 colours only (2.9:1). Nietzsche keeps its accent everywhere (3.6:1 at the least).
  assert.deepEqual(kept('rams'), { truecolor: true, ansi256: true, ansi16: false });
  assert.equal(ratios('rams')[2], '2.9');
  assert.deepEqual(kept('nietzsche'), { truecolor: true, ansi256: true, ansi16: true });
  assert.equal(Math.min(...Object.values(paletteOf(fixtureTheme('nietzsche'))?.onTerminal ?? {})).toFixed(1), '3.6');
  // An accent that clears its own ground but not the terminal's is dropped on the terminal: the ratio is
  // read against #1e1e1e, not the theme's ground (#5a5a5a is 3.04:1 on #000000, 2.42:1 on #1e1e1e).
  const own = paletteOf(withPalette({ ...DARK, accent: colour('#5a5a5a', 240, 'bright_black') }));
  assert.equal(own?.kept.truecolor, false);
  assert.ok((own?.onTerminal.truecolor ?? 0) < FLOOR.accent && TERMINAL === '#1e1e1e');
});

test('e4: a ground is light over 0.4 at every depth, and a malformed one reads as light (D238, D249)', () => {
  assert.equal(paletteOf(fixtureTheme('confucius'))?.light, true);
  assert.equal(paletteOf(fixtureTheme('rams'))?.light, true);
  assert.equal(paletteOf(fixtureTheme('socrates'))?.light, false);
  assert.equal(paletteOf(fixtureTheme('nietzsche'))?.light, false);
  // Either side of the line: #a9a9a9 is 0.397, #aaaaaa 0.402.
  assert.equal(paletteOf(withPalette({ ...DARK, ground: colour('#a9a9a9', 248, 'white') }))?.light, false);
  assert.equal(paletteOf(withPalette({ ...DARK, ground: colour('#aaaaaa', 248, 'white') }))?.light, true);
  assert.equal(LIGHT, 0.4);
  // A NaN luminance reads as light, so a ground no loader would pass draws host, never as a ground.
  assert.equal(paletteOf(withPalette({ ...DARK, ground: colour('#zzzzzz', 16, 'black') }))?.light, true);
});

test('paletteOf returns null for a theme with no palette of five role objects, an archetype among them', () => {
  assert.ok(ARCHETYPES.size > 0);
  for (const archetype of ARCHETYPES.values()) assert.equal(paletteOf(archetype), null, archetype.theme_id);
  assert.equal(paletteOf({ theme_id: 't' }), null);
  assert.equal(paletteOf(withPalette({ ...DARK, muted: undefined })), null, 'a role missing');
  assert.equal(paletteOf(withPalette({ ...DARK, accent: '#d9a441' })), null, 'a role that is not an object');
  assert.equal(paletteOf({ theme_id: 't', palette: [DARK] }), null, 'an array');
  // A role that is an array would reach colourOf with no truecolor, and nearest256 would throw on it.
  assert.equal(paletteOf(withPalette({ ...DARK, ink: ['#ffffff', 231, 'bright_white'] })), null, 'a role that is an array');
  // A NaN ratio reads as not kept.
  const odd = paletteOf(withPalette({ ...DARK, accent: colour('#zzzzzz', 179, 'yellow') }));
  assert.equal(odd?.kept.truecolor, false);
  // Derived ansi256 is read through colourOf (D166): a palette that leaves it out still has one.
  const { ansi256: _drop, ...unwritten } = DARK.accent;
  assert.equal(paletteOf(withPalette({ ...DARK, accent: unwritten }))?.accent.ansi256, 179);
});

test("e7: paletteOf's floor and its light line are the theme package's rules, with no number of its own", () => {
  const source = readFileSync(new URL('../../src/style.ts', import.meta.url), 'utf8');
  const start = source.indexOf('export function paletteOf(');
  const body = source.slice(start, source.indexOf('\n}\n', start)).replace(/\/\/.*$/gm, '');
  assert.ok(start >= 0 && body.length > 200, 'the body was found');
  // D336: D243's drop and D238's light ground are the theme package's `accentOnTerminal` and `isLight`, so each
  // rule exists once; `paletteOf` calls them and measures nothing itself.
  assert.match(body, /\baccentOnTerminal\(accent\)/);
  assert.match(body, /\bisLight\(ground\)/);
  for (const own of ['FLOOR', 'LIGHT', 'TERMINAL', 'contrast', 'luminance']) assert.doesNotMatch(body, new RegExp(`\\b${own}\\b`), own);
  // A number literal here would be a second floor, a second line or a second terminal: changing the
  // constant would then move validate's floor and not the drop. `ansi256` is a name, not a literal.
  assert.deepEqual(body.match(/(?<![\w.$#])\d+(?:\.\d+)?(?![\w])/g) ?? [], []);
  // The check can fail.
  assert.ok(/(?<![\w.$#])\d+(?:\.\d+)?(?![\w])/.test('kept: ratio >= 3.0'));
});

test('a palette that leaves out ansi256 derives each one as colourOf does, the same on a second read (laziness itself is timed by e12)', () => {
  const unwritten = Object.fromEntries(Object.entries(fixtureTheme('confucius')['palette'] as Record<string, { truecolor: string; ansi16: string }>).map(([role, { truecolor, ansi16 }]) => [role, { truecolor, ansi16 }]));
  const palette = paletteOf(withPalette(unwritten));
  assert.ok(palette !== null);
  for (const role of ['ground', 'ink', 'accent', 'alert', 'muted'] as const) {
    const want = colourOf(unwritten[role] as never).ansi256;
    assert.equal(palette[role].ansi256, want, role);
    assert.equal(palette[role].ansi256, want, `${role}, read again`);
  }
  // The ratios read the derived accent: Confucius's derived 65, not its written 29.
  assert.equal(palette.onTerminal.ansi256, paletteOf(withPalette({ ...unwritten, accent: { ...(unwritten['accent'] as object), ansi256: 65 } }))?.onTerminal.ansi256);
});

test('styleOf draws an unsettled role mark plain rather than throwing (run #29)', () => {
  for (const depth of ['truecolor', 'ansi16', 'none'] as const) assert.deepEqual(styleOf({ role: 'accent' } as unknown as CellMark, depth), {});
});

test('render reuses a shared mark\'s escape across neighbouring cells, and still changes it where marks change', () => {
  const grey = { role: 'muted', paint: { palette: null, grounded: false } } as const;
  const on = sgr(STATE_STYLE.neutral, 'ansi256');
  const off = sgr({ fg: GREY_COLOUR }, 'ansi256');
  assert.equal(render(['a', 'b', 'c', 'd'], [grey, grey, N, grey], 'ansi256'), `${off}ab${RESET}${on}c${RESET}${off}d${RESET}`);
});
