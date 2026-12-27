// The open pane's band (recorder spec §3, §4) and the grid's strips (§5.2): the node and a span in, lines
// out. It only draws: what each mark means and when a flag shows were decided upstream (`project`,
// `apply_layout`, D205). Pure, and takes no `now`: `frame` puts it in the span's end. Every line is
// exactly `width` cells.
//
// The band (`full`): rule · axis · tools · texts · spend · waits · key · rule (§3.3). Each lane is a 7-cell
// label (a `~` cell, the lane word, a space) and then `n` cells, which cover the drawn length `T` from the
// span's start, each `T / n` ms (§3.7). The strips have no
// label column, so `n` is the width (§5.2): `line` is spend over tools, its axis for the pane's bottom
// border (§5.5); `inline` is the tools lane alone. Strips carry no `~` (D211): the pane's own lines do.
import { cells } from '@uluops/agent-pane-theme/width';
import { duration, fit } from './cells.js';
import { BAND_MARKS, COUNT_WORDS, SEVERITY_MARKS, TAPE } from '@uluops/agent-pane-theme/words';
import type { RecorderNode, Severity } from './apply_layout.js';
import type { Bucket, FileOp, ToolClass, Trace } from './fold.js';

/** The time a band draws, in ms (D190). The open pane's runs from the agent's birth to `now` or its
 *  stop; a grid pane's is its wave's (§5.1). `live`: the span ends at `now`, so the axis says so. `held`:
 *  this agent itself runs to now, so a block it still holds draws `≈` (D208). The open pane's two agree. */
export interface StripSpan {
  readonly start: number;
  readonly end: number;
  readonly live: boolean;
  readonly held: boolean;
}

/** One spend scale for every strip in a frame (§5.3): the largest display-bucket rate (§3.7, D271), in
 *  tokens per second, and whether the pane it came from is estimated, which the key then says. */
export interface Scale {
  readonly top: number;
  readonly estimated: boolean;
}

export interface StripRows {
  /** §3.3's rows in order, each exactly the pane's inside width. None below the `n = 8` floor. */
  readonly lines: readonly string[];
  /** The spend scale used, in tokens per second: the frame's, or the strip's own largest display-bucket
   *  rate (§3.7, D271). The tallest bar may not reach it. */
  readonly top: number;
  /** The `line` form's axis, `width` cells, for the pane's bottom border (§5.5); blanks take the edge. */
  readonly axis?: string;
  /** A strip's key parts, one per glyph drawn, for the grid's key (§5.4, D214). The band keys itself. */
  readonly key?: readonly KeyPart[];
}

/** D206's ranks, 1 dropping last: waits, spend scale, finding and stop, `▬`, classes, files, and `⋯ writing`
 *  (D277), which only the band draws. */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** One glyph the key names (D214): `R read`, `▲ finding`, `▇ 120/s`. `glyph` is what `frame` merges by;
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
const WRITING = BAND_MARKS.writing;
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

/** The ranks in the key's left-to-right order, which is the lanes' (§3.5); D206 drops them by number.
 *  `⋯ writing` is last, so its coming and going moves no other part, and dropped first (D277). */
const LANES: readonly Rank[] = [5, 4, 6, 2, 1, 3, 7];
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

/** A live band's ladder starts at no less than this many seconds: below it a step would come round faster
 *  than the one-second redraw. `DRAW_MS / (2^(1/11) − 1)` is 15.4 s, rounded up; `recorder.test.ts` holds
 *  the two together (§3.7, D266). */
const LADDER_FLOOR = 16;
/** A live band's steps per doubling of its drawn length, each about 6.5% of it (D256's sixteenth, D266). */
const STEPS_PER_DOUBLING = 11;

/** The drawn length `T`, the time a strip's `n` cells cover, in ms (§3.7, D266-D268). Done: the span,
 *  floored at `n` seconds (a cell is never under 1 s). Live: the least ladder point
 *  `ceil(b × 2^(j / 11))` at or past the span, `b` being `max(n, 16)` seconds, so a live band re-fits only
 *  in steps of about 6.5% and fills more than 93.8% of its width past the base. A function of its inputs
 *  alone: nothing is carried between frames. */
export function drawnLength(start: number, end: number, n: number, live: boolean): number {
  const length = Math.max(0, end - start);
  if (!live) return Math.max(n * BASE, length);
  const base = Math.max(n, LADDER_FLOOR) * BASE;
  // Stepped with whole-number comparisons: a log can land one step off near a ladder point.
  const point = (j: number) => Math.ceil(base * 2 ** (j / STEPS_PER_DOUBLING));
  let j = 0;
  while (point(j) < length) j += 1;
  return point(j);
}

export interface Cell {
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

/** Adds a bucket's marks to a cell: its letters, ops and busy, and `spend` of its spend. */
function add(cell: Cell, bucket: Bucket, spend: number): void {
  for (const k of CLASS_ORDER) cell.starts[k] += bucket.starts[k];
  for (const op of OP_ORDER) cell.ops[op] += bucket.ops[op];
  cell.busy ||= bucket.busy;
  cell.spend += spend;
}

/** The trace's buckets merged up to `level` (D270), in pairs as `fold` rises and order-free for the same
 *  reason: keys by division, `Math.floor(k / 2^d)`, never `k >> d`, which coerces to 32 bits and wraps on
 *  2038-01-19. Nothing is stored: this runs on each call. */
function displayed({ level: from, buckets }: Trace, level: number): Map<number, Cell> {
  const out = new Map<number, Cell>();
  const d = 2 ** (level - from);
  for (const [key, bucket] of buckets) {
    const k = Math.floor(key / d);
    const cell = out.get(k) ?? blankCell();
    add(cell, bucket, bucket.spend);
    out.set(k, cell);
  }
  return out;
}

export interface Grid {
  readonly cells: readonly Cell[];
  /** A cell's width, `T / n` ms: not a whole number in general. */
  readonly c: number;
  readonly m: number;
  readonly at: (t: number) => number;
  /** The display width, `1000 × 2^ℓ` ms (D270): the merged buckets' width, never under the trace's own and
   *  at most a cell wide unless the trace is coarser than a cell. */
  readonly w: number;
  /** A cell's spend as a rate, in tokens per second. It sets the cell's glyph, not the top. */
  readonly rates: readonly number[];
  /** The largest display-bucket rate, in tokens per second (D271): a bucket's drawn spend (its share at or
   *  after the strip's start; a point in the strip in full) over the display width `w`, whether the bucket
   *  is cut or not. It does not depend on cell edges, so a re-fit alone does not move it (§3.7). */
  readonly top: number;
}

/** The cells of a strip `n` wide: the shared aggregation of `stripCells` and `peakRate`, so the scale
 *  and the drawing cannot disagree (§5.3). Cells run from the span's start, each `T / n` ms (§3.7).
 *  Exported for tests (f3, f4 read cell rates); not in `package.json#exports`. */
export function gridOf(node: RecorderNode, strip: StripSpan, n: number): Grid {
  // Times in whole ms, so a fractional clock cannot split a cell edge.
  const s = Math.floor(strip.start);
  // A wall clock stepped back puts `now`, the live end, before the start; the grid then covers the one cell.
  const e = Math.max(Math.floor(strip.end), s);
  const T = drawnLength(s, e, n, strip.live);
  const c = T / n;
  const m = Math.min(n, Math.floor(((e - s) * n) / T) + 1); // cells drawn: the start's to the end cell
  // Scaled units, `(t − s) · n`, in which cell `i` is `[i·T, (i+1)·T)`: every placement is whole numbers.
  const u = (t: number) => (Math.floor(t) - s) * n;
  const clamp = (i: number) => Math.min(m - 1, Math.max(0, i));
  const at = (t: number) => clamp(Math.floor(u(t) / T));
  const cells = Array.from({ length: m }, blankCell);

  // The display level (D270): the coarsest bucket no wider than a cell, or the trace's own if coarser.
  let level = 0;
  // Bounded for a span with no end, which no time that `ingest` takes can make: it would never stop (ship run #83).
  while (level < 1023 && BASE * 2 ** (level + 1) * n <= T) level += 1;
  level = Math.max(node.trace.level, level);
  const w = BASE * 2 ** level;
  const born = Math.floor(node.born);
  const stop = node.stop === null ? null : Math.floor(node.stop);

  let top = 0;
  for (const [k, bucket] of displayed(node.trace, level)) {
    // The bucket's support (D269): the time it can stand for, cut to the agent's life, never to the
    // strip's start or to `now`, so it is fixed once its events are written.
    const a = Math.max(k * w, born);
    const z = stop !== null ? Math.min((k + 1) * w, stop) : strip.live ? (k + 1) * w : Math.min((k + 1) * w, e);
    const ua = u(a);
    const uz = u(z);
    if (uz <= ua) {
      // No length (written at or after the stop): a point, drawn whole in its cell, never past ■ (D208).
      // One before the strip draws nothing.
      const p = u(Math.min(a, stop ?? e));
      if (p < 0) continue;
      add(cells[clamp(Math.floor(p / T))] as Cell, bucket, bucket.spend);
      top = Math.max(top, bucket.spend / (w / 1000));
      continue;
    }
    // Wholly before the strip (a woken member's pre-wake bucket): no spend, letter, op or busy.
    if (uz <= 0) continue;
    // The top counts the share the strip draws: from its start, cut at the life and not at `now` (D271).
    top = Math.max(top, (bucket.spend * (uz - Math.max(ua, 0))) / (uz - ua) / (w / 1000));
    // Letters and ops at the support's midpoint, through the clamp: one past the end cell waits there.
    add(cells[clamp(Math.floor((ua + uz) / (2 * T)))] as Cell, { ...bucket, busy: false }, 0);
    // Spend by overlap and busy wherever the support meets a drawn cell. The part before the strip and
    // the part past the end cell are not drawn; the latter is drawn when the band reaches it.
    for (let i = Math.max(0, Math.floor(ua / T)); i <= Math.min(m - 1, Math.floor((uz - 1) / T)); i += 1) {
      const cell = cells[i] as Cell;
      cell.busy ||= bucket.busy;
      cell.spend += (bucket.spend * (Math.min(uz, (i + 1) * T) - Math.max(ua, i * T))) / (uz - ua);
    }
  }
  // A call still open has no busy bucket yet (busy is written at its end): `open` draws it (§4), from the
  // first cell its start bucket meets, so the busy write at its end changes no cell already drawn, and to
  // the agent's own stop where it has one (D208).
  const last = stop === null ? m - 1 : at(stop);
  if (node.open !== null) for (let i = at(Math.max(Math.floor(node.open / w) * w, born)); i <= last; i += 1) (cells[i] as Cell).busy = true;
  return { cells, c, m, at, w, top, rates: cells.map(({ spend }) => spend / (c / 1000)) };
}

/** `⋯` from cell `from` to the end cell `m - 1` in the cells that draw no spend, so a spread that lands
 *  later takes its cells back (D277). A copy: `spend` is left as it is. */
function withWriting(spend: readonly string[], from: number, m: number): string[] {
  const out = [...spend];
  for (let i = from; i < m; i += 1) if (out[i] === ' ') out[i] = WRITING;
  return out;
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

/** The largest display-bucket rate a pane draws, in tokens per second, for the frame's one scale (§5.3,
 *  D271). A tile draws no spend, so it never sets the top. */
export function peakRate(node: RecorderNode, strip: StripSpan, width: number): number {
  const n = cellsIn(node, width);
  if (node.mode === 'inline' || n < FLOOR) return 0;
  return gridOf(node, strip, n).top;
}

export function stripCells(node: RecorderNode, strip: StripSpan, width: number, scale?: Scale): StripRows {
  const n = cellsIn(node, width);
  if (n < FLOOR) return { lines: [], top: 0 };
  const { start: s, held } = strip;
  const { cells: grid, c, m, at, w, rates, top: own } = gridOf(node, strip, n);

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

  // One scale for the frame where `frame` passes one; the strip's own top where it is alone (§5.3, D271).
  const top = scale?.top ?? own;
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
  if (node.mode === 'inline') return { lines: [cellsOf(tools)], top, key: parts };
  if (node.mode === 'line') {
    return { lines: [node.tokens ? cellsOf(spend) : '—'.repeat(n), cellsOf(tools)], top, axis: axisOf(strip, n, m, at), key: parts };
  }

  // A request still open (D277), on the band only: the strips' keys have no room (§5.4).
  const spendLane = node.writing !== null && node.tokens ? withWriting(spend, at(node.writing), m) : spend;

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

  // Axis: `≥64s` in the label column when a display bucket is wider than a cell (§3.2, D270).
  const wide = w > c ? fit(`≥${span(w)}`, LABEL - 1) : '';

  // The key: only what was drawn, through the grid's own `keyLine`, so the band's text is P-b's (§3.5, D214).
  OP_KEY.forEach((op, order) => {
    const glyph = TAPE[op] ?? '?';
    if (drawn(texts, glyph)) parts.push({ rank: 6, order, glyph, text: `${glyph} ${op}` });
  });
  if (spendLane !== spend && drawn(spendLane, WRITING)) parts.push({ rank: 7, order: 0, glyph: WRITING, text: `${WRITING} writing` });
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
      node.tokens ? lane('spend', node.estimated, spendLane, n) : label('spend', false) + '—'.repeat(n),
      node.hooks ? lane('waits', ended, waits, n) : across('waits', false, 'no hooks', n),
      key,
      rule,
    ],
    top,
  };
}
