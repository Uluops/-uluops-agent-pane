// The open pane's band (recorder spec §3, §4) and the grid's strips (§5.2): the node and a span in, lines
// out. It only draws: what each mark means and when a flag shows were decided upstream (`project`,
// `apply_layout`, D205). Pure, and takes no `now`: `frame` puts it in the span's end. Every line is
// exactly `width` cells.
//
// The band (`full`): rule · axis · tools · texts · spend · waits · key · rule (§3.3). Each lane is a 7-cell
// label (a `~` cell, the lane word, a space) and then `n` cells, one per `c` ms (§3.2). The strips have no
// label column, so `n` is the width (§5.2): `line` is spend over tools, its axis for the pane's bottom
// border (§5.5); `inline` is the tools lane alone. Strips carry no `~` (D211): the pane's own lines do.
import { cells, duration, fit } from './cells.js';
import { BAND_MARKS, COUNT_WORDS, SEVERITY_MARKS, TAPE } from './words.js';
import type { RecorderNode, Severity } from './apply_layout.js';
import type { FileOp, ToolClass } from './fold.js';

/** The time a band draws, in ms (D190). The open pane's runs from the agent's birth to `now` or its
 *  stop; a grid pane's is its wave's (§5.1). `live`: the span ends at `now`, so the axis says so. `held`:
 *  this agent itself runs to now, so a block it still holds draws `≈` (D208). The open pane's two agree. */
export interface StripSpan {
  readonly start: number;
  readonly end: number;
  readonly live: boolean;
  readonly held: boolean;
}

/** One spend scale for every strip in a frame (§5.3): the largest cell rate, in tokens per second, and
 *  whether the pane it came from is estimated, which the key then says. */
export interface Scale {
  readonly top: number;
  readonly estimated: boolean;
}

export interface StripRows {
  /** §3.3's rows in order, each exactly the pane's inside width. None below the `n = 8` floor. */
  readonly lines: readonly string[];
  /** The cell width chosen, in ms. */
  readonly c: number;
  /** The spend scale used: the largest cell rate, in tokens per second. */
  readonly top: number;
  /** The `line` form's axis, `width` cells, for the pane's bottom border (§5.5); blanks take the edge. */
  readonly axis?: string;
  /** A strip's key parts, one per glyph drawn, for the grid's key (§5.4, D214). The band keys itself. */
  readonly key?: readonly KeyPart[];
}

/** D206's ranks, 1 dropping last: waits, spend scale, finding and stop, `▬`, classes, files. */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6;

/** One mark the key names (D214): `R read`, `▲ finding`, `▇ 120/s`. `glyph` is what `frame` merges by;
 *  a part with none (`no hooks`) is text alone and merges by text. `rank` is D206's, `order` its place
 *  within the rank. */
export interface KeyPart {
  readonly rank: Rank;
  readonly order: number;
  readonly glyph: string;
  readonly text: string;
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
const SPARK = BAND_MARKS.spark;
/** The findings region's glyphs (`apply_layout`'s `SEVERITY`); `recorder.test.ts` holds the two equal. */
const WORST: Readonly<Record<Severity, string>> = SEVERITY_MARKS;
/** The findings' glyphs in the key's order, worst first. */
const FINDING_ORDER: readonly string[] = ['▲', '●', '○'];
const OPEN = BAND_MARKS.open;
const STOP = BAND_MARKS.stop;
const HELD = BAND_MARKS.held;
/** The first step giving at most six ticks (§3.2), then whole days. `2m` (recorder spec §6.9, D225): with
 *  `1m` then `5m`, an 8-minute agent's axis read `0s 5m` and nothing between. */
const STEPS: readonly number[] = [10, 30, 60, 120, 300, 600, 1800, 3600, 10800, 21600, 43200, 86400].map((s) => s * 1000);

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

/** A rate for the key (§5.3): the meter's rounding from 10 a second, one decimal below, never `0/s`. */
function rate(perSecond: number): string {
  if (perSecond >= 10) return `${count(perSecond)}/s`;
  if (perSecond >= 0.1) return `${perSecond.toFixed(1)}/s`;
  return '<0.1/s';
}

/** The frame's scale as the key says it (§5.3): its value is the frame's, whichever pane drew it. */
export function scalePart({ top, estimated }: Scale): KeyPart {
  return { rank: 2, order: 0, glyph: '▇', text: `▇ ${estimated ? '~' : ''}${rate(top)}` };
}

/** The ranks in the key's left-to-right order, which is the lanes' (§3.5); D206 drops them by number. */
const LANES: readonly Rank[] = [5, 4, 6, 2, 1, 3];
/** A rank's own word, ahead of its parts: `files` keeps `· read` from reading as `R read` (§3.5). */
const PREFIX: Readonly<Partial<Record<Rank, string>>> = { 6: 'files ' };

/** One rank's parts as one compound part: by `order`, and parts sharing a word join their glyphs before
 *  it, `▲● finding` (D214). */
function group(rank: Rank, parts: readonly KeyPart[]): string {
  const words: { glyphs: string; word: string }[] = [];
  for (const { glyph, text } of [...parts].sort((a, b) => a.order - b.order)) {
    const word = glyph === '' ? text : text.slice(glyph.length + 1);
    const last = words.at(-1);
    if (glyph !== '' && last !== undefined && last.glyphs !== '' && last.word === word) last.glyphs += glyph;
    else words.push({ glyphs: glyph, word });
  }
  return (PREFIX[rank] ?? '') + words.map(({ glyphs, word }) => (glyphs === '' ? word : `${glyphs} ${word}`)).join(' ');
}

/** The key's text within `n` cells (D214): the parts grouped by rank, ranks in lane order, the
 *  lowest-ranked dropping whole first (D206). Empty when nothing fits. */
export function keyLine(parts: readonly KeyPart[], n: number): string {
  let ranks = LANES.filter((rank) => parts.some((part) => part.rank === rank));
  const joined = () => ranks.map((rank) => group(rank, parts.filter((part) => part.rank === rank))).join('  ');
  while (ranks.length > 0 && cells(joined()) > n) {
    const lowest = Math.max(...ranks);
    ranks = ranks.filter((rank) => rank !== lowest);
  }
  return joined();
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

interface Grid {
  readonly cells: readonly Cell[];
  readonly c: number;
  readonly m: number;
  readonly at: (t: number) => number;
  /** A cell's spend as a rate, in tokens per second. */
  readonly rates: readonly number[];
}

/** The cells of a strip `n` wide: the shared aggregation of `stripCells` and `peakRate`, so the scale
 *  and the drawing cannot disagree (§5.3). */
function gridOf(node: RecorderNode, strip: StripSpan, n: number): Grid {
  const { start: s } = strip;
  // A wall clock stepped back puts `now`, the live end, before the start; the grid then covers the one cell.
  const e = Math.max(strip.end, s);
  const c = cellWidth(s, e, n);
  const first = Math.floor(s / c);
  const m = Math.floor(e / c) - first + 1; // cells drawn: the start's to the end cell
  const at = (t: number) => Math.min(m - 1, Math.max(0, Math.floor(t / c) - first));
  const cells = Array.from({ length: m }, blankCell);
  // A strip that starts after the agent's birth (a woken member's, §5.1) takes only the part of a bucket
  // that overlaps it: the rest was spent before the wake. One that starts at the birth has nothing earlier.
  const late = s > node.born;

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
    const head = cells[lo] as Cell;
    for (const k of CLASS_ORDER) head.starts[k] += bucket.starts[k];
    for (const op of OP_ORDER) head.ops[op] += bucket.ops[op];
    // A bucket that ended at or before the strip start can still map into cell 0 (a cell wider than the
    // gap): it adds no spend, so the share is floored at 0.
    const share = late && key * w < s ? Math.max(0, ((key + 1) * w - s) / w) : 1;
    for (let i = lo; i <= hi; i += 1) {
      const cell = cells[i] as Cell;
      cell.busy ||= bucket.busy;
      cell.spend += (bucket.spend * share) / (hi - lo + 1);
    }
  }
  // A call still open has no busy bucket yet (busy is written at its end): `open` draws it (§4), to the
  // agent's own stop where it has one (D208).
  const last = node.stop === null ? m - 1 : at(node.stop);
  if (node.open !== null) for (let i = at(node.open); i <= last; i += 1) (cells[i] as Cell).busy = true;
  return { cells, c, m, at, rates: cells.map(({ spend }) => spend / (c / 1000)) };
}

/** Cells a form draws in `width`: the band keeps a label column, the strips none (§5.2). */
const cellsIn = (node: RecorderNode, width: number) => (node.mode === 'full' ? width - LABEL : width);

/** Ticks from the span's start and `now` ending at the end cell while live, `n` cells (§3.2). A label that
 *  would touch the next is dropped. The band draws it as its axis row, a card in its bottom border (§5.5).
 *  With `ended`, the band's span once it has ended is said flush right as its duration, which the header's
 *  elapsed time also reads (recorder spec §6.9), and a tick that would touch it gives way. */
function axisOf(strip: StripSpan, n: number, m: number, at: (t: number) => number, ended = false): string {
  const { start: s, end: e, live } = strip;
  const axis: string[] = Array.from({ length: n }, () => ' ');
  const last = live ? 'now' : ended ? duration(e - s) : '';
  // Flush with the span's end cell, as `now` is, which is not always the axis's last.
  const nowAt = last === '' ? n + 1 : Math.max(0, m - cells(last));
  for (const [k, ch] of [...last].entries()) if (nowAt + k < n) axis[nowAt + k] = ch;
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
  return axis.join('');
}

/** The largest cell rate a pane draws, in tokens per second, for the frame's one scale (§5.3). A tile
 *  draws no spend, so it never sets the top. */
export function peakRate(node: RecorderNode, strip: StripSpan, width: number): number {
  const n = cellsIn(node, width);
  if (node.mode === 'inline' || n < FLOOR) return 0;
  return Math.max(0, ...gridOf(node, strip, n).rates);
}

export function stripCells(node: RecorderNode, strip: StripSpan, width: number, scale?: Scale): StripRows {
  const n = cellsIn(node, width);
  if (n < FLOOR) return { lines: [], c: BASE, top: 0 };
  const { start: s, held } = strip;
  const { cells: grid, c, m, at, rates } = gridOf(node, strip, n);
  const w = BASE * 2 ** node.trace.level;

  // Tools: a letter, else ▬, else blank; then the stop, then the worst finding over it (§3.2).
  const tools = grid.map((cell) => {
    const k = CLASS_ORDER.find((x) => cell.starts[x] > 0);
    return k !== undefined ? LETTER[k] : cell.busy ? OPEN : ' ';
  });
  // At the agent's own stop, which on a grid pane is not the wave's end (D208).
  if (node.stop !== null) {
    const stop = at(node.stop);
    tools[stop] = STOP;
    if (node.worst !== null) tools[Math.max(0, stop - 1)] = WORST[node.worst];
  }

  const texts = grid.map((cell) => {
    const op = OP_ORDER.find((x) => cell.ops[x] > 0);
    return op === undefined ? ' ' : (TAPE[op] ?? '?');
  });

  // One scale for the frame where `frame` passes one; the strip's own top where it is alone (§5.3).
  const top = scale?.top ?? Math.max(0, ...rates);
  const spend = rates.map((v) => (v > 0 && top > 0 ? (SPARK[Math.min(7, Math.max(1, Math.ceil(7 * Math.sqrt(v / top)))) - 1] as string) : ' '));
  const cellsOf = (marks: readonly string[]) => marks.join('') + ' '.repeat(Math.max(0, n - marks.length));

  // The key's parts, one per glyph drawn (D214), ranked as §3.5 ranks them.
  const drawn = (glyphs: readonly string[], glyph: string) => glyphs.includes(glyph);
  const parts: KeyPart[] = [];
  CLASS_KEY.forEach((k, order) => {
    if (drawn(tools, LETTER[k])) parts.push({ rank: 5, order, glyph: LETTER[k], text: `${LETTER[k]} ${CLASS_WORD[k]}` });
  });
  if (drawn(tools, OPEN)) parts.push({ rank: 4, order: 0, glyph: OPEN, text: `${OPEN} open` });
  const spent = node.tokens && top > 0 && node.mode !== 'inline';
  if (spent) parts.push(scalePart({ top, estimated: scale?.estimated ?? node.estimated }));
  if (node.stop !== null && node.worst !== null) {
    const glyph = WORST[node.worst];
    parts.push({ rank: 3, order: FINDING_ORDER.indexOf(glyph), glyph, text: `${glyph} finding` });
  }
  if (node.stop !== null) parts.push({ rank: 3, order: FINDING_ORDER.length, glyph: STOP, text: `${STOP} stop` });

  // The strips (§5.2): no label, no texts, no waits; their parts go to the grid's key (§5.4).
  if (node.mode === 'inline') return { lines: [cellsOf(tools)], c, top, key: parts };
  if (node.mode === 'line') {
    return { lines: [node.tokens ? cellsOf(spend) : '—'.repeat(n), cellsOf(tools)], c, top, axis: axisOf(strip, n, m, at), key: parts };
  }

  // Waits: each span's start ⏸, then how it was held to its end. Where two overlap, ⏸ wins, then a
  // wait still held, then an answered one, then one ended by the next sign of life (the spec is silent).
  const RANK: Readonly<Record<string, number>> = { [HELD]: 4, '≈': 3, '═': 2, '┄': 1, ' ': 0 };
  const waits: string[] = Array.from({ length: m }, () => ' ');
  const mark = (i: number, glyph: string) => {
    if ((RANK[glyph] ?? 0) > (RANK[waits[i] as string] ?? 0)) waits[i] = glyph;
  };
  let ended = false;
  for (const { from, to, end } of node.spans) {
    // A woken member's block before its strip is clipped, not clamped to cell 0 (§5.1).
    if (to !== null && to < s) continue;
    const before = from < s;
    const i = before ? 0 : at(from);
    if (!before) mark(i, HELD);
    const fill = end === 'answered' ? '═' : end === 'next' ? '┄' : end === 'open' && node.stop === null && held ? '≈' : null;
    if (fill === null) continue;
    if (end === 'answered' || end === 'next') ended = true;
    const j = to === null ? m - 1 : at(to);
    for (let x = before ? i : i + 1; x <= j; x += 1) mark(x, fill);
  }

  // Axis: `≥64s` in the label column when a bucket is wider than a cell (§3.2).
  const wide = w > c ? fit(`≥${span(w)}`, LABEL - 1) : '';

  // The key: only what was drawn, through the grid's own `keyLine`, so the band's text is P-b's (§3.5, D214).
  OP_KEY.forEach((op, order) => {
    const glyph = TAPE[op] ?? '?';
    if (drawn(texts, glyph)) parts.push({ rank: 6, order, glyph, text: `${glyph} ${op}` });
  });
  if (!node.hooks) parts.push({ rank: 1, order: 0, glyph: '', text: 'no hooks' });
  else {
    const said: readonly (readonly [string, string])[] = [
      [HELD, `${HELD} held`],
      ['═', '═ to answer'],
      ['┄', '┄ to next'],
      ['≈', '≈ held now'],
    ];
    said.forEach(([glyph, text], order) => {
      if (drawn(waits, glyph)) parts.push({ rank: 1, order, glyph, text });
    });
  }
  const joined = keyLine(parts, n);

  const rule = '─'.repeat(width);
  // The key starts under the lanes' first cell, so it reads as theirs.
  const key = ' '.repeat(LABEL) + joined + ' '.repeat(Math.max(0, n - cells(joined)));
  return {
    lines: [
      rule,
      wide.padEnd(LABEL) + axisOf(strip, n, m, at, true),
      lane(COUNT_WORDS.tools, node.partial, tools, n),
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
