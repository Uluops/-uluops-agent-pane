import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Tone } from '../src/apply_layout.js';
import { ANSI16, depthOf, render, RESET, screenRows, sgr, STATE_STYLE, styleOf, type Colour, type Depth, type Mark } from '../src/style.js';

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
    assert.deepEqual(styleOf({ state } as unknown as Mark), {});
    assert.equal(render(['a'], [{ state } as unknown as Mark], 'ansi16'), 'a');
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
