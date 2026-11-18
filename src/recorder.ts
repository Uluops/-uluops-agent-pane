// The open pane's band (recorder spec §3, §4): the node and a span in, eight lines out. It only draws:
// what each mark means and when a flag shows were decided upstream (`project`, `apply_layout`, D205).
// Pure, and takes no `now`: `frame` puts it in the span's end. Every line is exactly `width` cells.
//
// Rows: rule · axis · tools · texts · spend · waits · key · rule (§3.3). Each lane is a 7-cell label
// (a `~` cell, the lane word, a space) and then `n` cells, one per `c` ms (§3.2).
import { cells, fit } from './cells.js';
import { TAPE } from './tape.js';
import type { RecorderNode, Severity } from './apply_layout.js';
import type { FileOp, ToolClass } from './fold.js';

/** The time a band draws, in ms: the agent's birth to `now` while live, or to its stop (D190). */
export interface StripSpan {
  readonly start: number;
  readonly end: number;
  readonly live: boolean;
}

export interface StripRows {
  /** §3.3's rows in order, each exactly the pane's inside width. None below the `n = 8` floor. */
  readonly lines: readonly string[];
  /** The cell width chosen, in ms. */
  readonly c: number;
  /** The spend scale: the largest cell's spend, in tokens. */
  readonly top: number;
}

const LABEL = 7;
const FLOOR = 8;
const BASE = 1000;
/** Highest first: a cell takes the first class present (§3.1), so a write among reads shows. */
const CLASS_ORDER: readonly ToolClass[] = ['write', 'bash', 'mcp', 'agent', 'other', 'read'];
/** The key's order, which is the order a reader learns them in. */
const CLASS_KEY: readonly ToolClass[] = ['read', 'write', 'bash', 'mcp', 'agent', 'other'];
const LETTER: Readonly<Record<ToolClass, string>> = { read: 'R', write: 'W', bash: 'B', mcp: 'M', agent: 'A', other: 'O' };
const CLASS_WORD: Readonly<Record<ToolClass, string>> = { read: 'read', write: 'write', bash: 'bash', mcp: 'mcp', agent: 'agent', other: 'rest' };
/** Highest first: write, then edit, then glob, then search, then read (§3.1). */
const OP_ORDER: readonly FileOp[] = ['write', 'edit', 'glob', 'search', 'read'];
const OP_KEY: readonly FileOp[] = ['read', 'search', 'glob', 'edit', 'write'];
const SPARK = '▁▂▃▄▅▆▇';
/** The findings region's glyphs (`apply_layout`'s `SEVERITY`); `recorder.test.ts` holds the two equal. */
const WORST: Readonly<Record<Severity, string>> = { critical: '▲', high: '▲', medium: '●', low: '○', info: '○', unrated: '○' };
const OPEN = '▬';
const STOP = '■';
const HELD = '⏸';
/** The first step giving at most six ticks (§3.2), then whole days. */
const STEPS: readonly number[] = [10, 30, 60, 300, 600, 1800, 3600, 10800, 21600, 43200, 86400].map((s) => s * 1000);

/** `90s`, `5m`, `2h`, `1d`: the largest unit that divides it. */
function span(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s !== 0 && s % 86400 === 0) return `${s / 86400}d`;
  if (s !== 0 && s % 3600 === 0) return `${s / 3600}h`;
  if (s !== 0 && s % 60 === 0) return `${s / 60}m`;
  return `${s}s`;
}

/** The meter's rounding (`apply_layout`'s `count`), for the key's spend scale. */
function count(value: number): string {
  if (value < 1000) return String(Math.round(value));
  if (value < 999_950) return `${(value / 1000).toFixed(1)}k`;
  return `${(value / 1_000_000).toFixed(1)}M`;
}

/** The smallest `1000 × 2^k` whose cells, aligned to the epoch, fit `n` (D198). */
export function cellWidth(start: number, end: number, n: number): number {
  let c = BASE;
  while (Math.floor(end / c) - Math.floor(start / c) + 1 > n) c *= 2;
  return c;
}

interface Cell {
  readonly starts: Record<ToolClass, number>;
  readonly ops: Record<FileOp, number>;
  busy: boolean;
  spend: number;
}

const blankCell = (): Cell => ({
  starts: { read: 0, write: 0, bash: 0, mcp: 0, agent: 0, other: 0 },
  ops: { read: 0, search: 0, glob: 0, edit: 0, write: 0 },
  busy: false,
  spend: 0,
});

function label(word: string, marked: boolean): string {
  return `${marked ? '~' : ' '}${word.padEnd(5)} `;
}

/** Marks in `n` cells, the rest blank padding. */
function lane(word: string, marked: boolean, marks: readonly string[], n: number): string {
  return label(word, marked) + marks.join('') + ' '.repeat(Math.max(0, n - marks.length));
}

/** A text from the lane's first cell, as `no hooks` is (D124). */
function across(word: string, marked: boolean, text: string, n: number): string {
  return label(word, marked) + fit(text, n).padEnd(n);
}

export function stripCells(node: RecorderNode, strip: StripSpan, width: number): StripRows {
  const n = width - LABEL;
  if (n < FLOOR) return { lines: [], c: BASE, top: 0 };
  const { start: s, end: e, live } = strip;
  const c = cellWidth(s, e, n);
  const first = Math.floor(s / c);
  const m = Math.floor(e / c) - first + 1; // cells drawn: the start's to the end cell
  const at = (t: number) => Math.min(m - 1, Math.max(0, Math.floor(t / c) - first));
  const grid = Array.from({ length: m }, blankCell);

  // At or above the bucket width each cell is an exact union of buckets. Below it a bucket covers
  // several cells: its letters and ops go in its first, busy marks all, and its spend is shared among
  // the ones in the strip, so the lane's sum is the bucket's (§3.2).
  const w = BASE * 2 ** node.trace.level;
  for (const [key, bucket] of node.trace.buckets) {
    const from = Math.floor((key * w) / c) - first;
    const to = Math.floor(((key + 1) * w - 1) / c) - first;
    const lo = Math.max(0, from);
    const hi = Math.min(m - 1, to);
    if (lo > hi) continue;
    const head = grid[lo] as Cell;
    for (const k of CLASS_ORDER) head.starts[k] += bucket.starts[k];
    for (const op of OP_ORDER) head.ops[op] += bucket.ops[op];
    for (let i = lo; i <= hi; i += 1) {
      const cell = grid[i] as Cell;
      cell.busy ||= bucket.busy;
      cell.spend += bucket.spend / (hi - lo + 1);
    }
  }
  // A call still open has no busy bucket yet (busy is written at its end): `open` draws it (§4).
  if (node.open !== null) for (let i = at(node.open); i < m; i += 1) (grid[i] as Cell).busy = true;

  // Tools: a letter, else ▬, else blank; then the stop, then the worst finding over it (§3.2).
  const tools = grid.map((cell) => {
    const k = CLASS_ORDER.find((x) => cell.starts[x] > 0);
    return k !== undefined ? LETTER[k] : cell.busy ? OPEN : ' ';
  });
  if (!live) {
    tools[m - 1] = STOP;
    if (node.worst !== null) tools[Math.max(0, m - 2)] = WORST[node.worst];
  }

  const texts = grid.map((cell) => {
    const op = OP_ORDER.find((x) => cell.ops[x] > 0);
    return op === undefined ? ' ' : (TAPE[op] ?? '?');
  });

  const top = Math.max(0, ...grid.map((cell) => cell.spend));
  const spend = grid.map(({ spend: v }) => (v > 0 && top > 0 ? (SPARK[Math.min(7, Math.max(1, Math.ceil(7 * Math.sqrt(v / top)))) - 1] as string) : ' '));

  // Waits: each span's start ⏸, then how it was held to its end. Where two overlap, ⏸ wins, then a
  // wait still held, then an answered one, then one ended by the next sign of life (the spec is silent).
  const RANK: Readonly<Record<string, number>> = { [HELD]: 4, '≈': 3, '═': 2, '┄': 1, ' ': 0 };
  const waits: string[] = Array.from({ length: m }, () => ' ');
  const mark = (i: number, glyph: string) => {
    if ((RANK[glyph] ?? 0) > (RANK[waits[i] as string] ?? 0)) waits[i] = glyph;
  };
  let ended = false;
  for (const { from, to, end } of node.spans) {
    const i = at(from);
    mark(i, HELD);
    const fill = end === 'answered' ? '═' : end === 'next' ? '┄' : end === 'open' && live ? '≈' : null;
    if (fill === null) continue;
    if (end === 'answered' || end === 'next') ended = true;
    const j = to === null ? m - 1 : at(to);
    for (let x = i + 1; x <= j; x += 1) mark(x, fill);
  }

  // Axis: `≥64s` in the label column when a bucket is wider than a cell; round ticks from the start;
  // `now` ending at the end cell while live. A label that would touch the next is dropped (§3.2).
  const axis: string[] = Array.from({ length: n }, () => ' ');
  const nowAt = live ? Math.max(0, m - 3) : n + 1;
  if (live) for (const [k, ch] of [...'now'].entries()) if (nowAt + k < n) axis[nowAt + k] = ch;
  const length = e - s;
  let step = STEPS.find((x) => Math.floor(length / x) + 1 <= 6) ?? (STEPS.at(-1) as number);
  while (Math.floor(length / step) + 1 > 6) step *= 2;
  let free = 0;
  for (let t = 0; t <= length; t += step) {
    const text = span(t);
    const x = at(s + t);
    const end = x + text.length - 1;
    if (x < free || end >= n || end >= nowAt - 1) continue;
    for (const [k, ch] of [...text].entries()) axis[x + k] = ch;
    free = end + 2;
  }
  const wide = w > c ? fit(`≥${span(w)}`, LABEL - 1) : '';

  // The key: only what was drawn, parts in this order, the lowest-ranked dropping whole first (§3.5).
  const drawn = (glyphs: readonly string[], glyph: string) => glyphs.includes(glyph);
  const parts: { readonly rank: number; readonly text: string }[] = [];
  const letters = CLASS_KEY.filter((k) => drawn(tools, LETTER[k])).map((k) => `${LETTER[k]} ${CLASS_WORD[k]}`);
  if (letters.length > 0) parts.push({ rank: 5, text: letters.join(' ') });
  if (drawn(tools, OPEN)) parts.push({ rank: 4, text: `${OPEN} open` });
  const files = OP_KEY.filter((op) => drawn(texts, TAPE[op] ?? '?')).map((op) => `${TAPE[op] ?? '?'} ${op}`);
  if (files.length > 0) parts.push({ rank: 6, text: `files ${files.join(' ')}` });
  if (node.tokens && top > 0) parts.push({ rank: 2, text: `▇ ${count(top)}` });
  if (!node.hooks) parts.push({ rank: 1, text: 'no hooks' });
  else {
    const said = [
      [HELD, `${HELD} held`],
      ['═', '═ to answer'],
      ['┄', '┄ to next'],
      ['≈', '≈ held now'],
    ].filter(([glyph]) => drawn(waits, glyph as string)).map(([, text]) => text);
    if (said.length > 0) parts.push({ rank: 1, text: said.join(' ') });
  }
  const ends = [
    ...(!live && node.worst !== null ? [`${WORST[node.worst]} finding`] : []),
    ...(!live ? [`${STOP} stop`] : []),
  ];
  if (ends.length > 0) parts.push({ rank: 3, text: ends.join(' ') });
  let kept = parts;
  const joined = () => kept.map(({ text }) => text).join('  ');
  while (kept.length > 0 && cells(joined()) > n) {
    const lowest = Math.max(...kept.map(({ rank }) => rank));
    kept = kept.filter(({ rank }) => rank !== lowest);
  }

  const rule = '─'.repeat(width);
  // The key starts under the lanes' first cell, so it reads as theirs.
  const key = ' '.repeat(LABEL) + joined() + ' '.repeat(Math.max(0, n - cells(joined())));
  return {
    lines: [
      rule,
      wide.padEnd(LABEL) + axis.join(''),
      lane('tools', node.partial, tools, n),
      lane('texts', node.partial, texts, n),
      node.tokens ? lane('spend', node.estimated, spend, n) : label('spend', false) + '—'.repeat(n),
      node.hooks ? lane('waits', ended, waits, n) : across('waits', false, 'no hooks', n),
      key,
      rule,
    ],
    c,
    top,
  };
}
