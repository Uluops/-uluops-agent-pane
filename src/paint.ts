// Stage 8: a tree and a width in, lines of text out, for `row` and `tile` (layout spec §4). Status is
// placed first and the title gets what is left, so a long title can never hide state. A number or a
// word that carries a floor prints whole or not at all: `5…` isn't a total, and `2 rep…` has lost the
// mark that says who claims it. What gives way is decided by width, never by a title's length (D83), so
// rows in one strip show the same facts. Height decides the one other thing: with a row to spare, the
// latest action takes a line of its own under the tally (D130). The expanded forms, for `card`,
// `standard` and `focus`, are text (D138–D140). Colour isn't text: each line carries a span marking its
// state cell, and the painter colours it from the fixed table (§8.8, U13b), so `paint` imports types only.
import type {
  CountersNode,
  FilesNode,
  FindingsNode,
  HeaderNode,
  PaneTree,
  RecorderNode,
  RegionNode,
  ReportNode,
  TokenNode,
} from './apply_layout.js';
import { cells, fit, fitTail } from './cells.js';
import { stripCells, type KeyPart, type Scale, type StripSpan } from './recorder.js';
import { clean } from './sanitize.js';
import type { Span, StyledLine } from './style.js';
import { layoutBody } from './table.js';

const GAP = '  ';
const TITLE_FLOOR = 8;
/** Under these a row drops the fact, so the title keeps room: all of them cost about 41 cells, and at 60
 *  columns that would leave 17 for a name whose p90 is 25 (D121). With cache gone from 72 down, the title
 *  has at least 29 from 60 up, over the p99 of 28, and with findings gone too, 38 at 59. */
const ROW_CACHE_FROM = 72;
const ROW_FINDINGS_FROM = 60;
/** Sharing a line, the action keeps this many cells or the tally waits: the action outranks it (D105),
 *  and `› …` answers nothing (D130). A p90 tally of 29 shares a line from 43 columns. */
const ACTION_FLOOR = 12;

export interface Surface {
  readonly width: number;
  /** A row's columns, measured over every agent in the view (D180). Absent, a row spaces its own cells. */
  readonly columns?: RowColumns;
  /** Lines inside the border. Absent, nothing is spare, so the counters keep to one line. */
  readonly rows?: number;
  /** A report's body, read and sanitized by the shell for the open pane only (spec §7.1). */
  readonly report?: ReportView;
  /** The band's span, which `frame` passes to the open pane only (recorder spec §4). Absent, no band. */
  readonly span?: StripSpan;
  /** The frame's one spend scale (recorder spec §5.3, D190). Absent, the band scales to its own top. */
  readonly scale?: Scale;
}

/** What the shell read for the open pane: the body's lines, and what to say about them. */
export interface ReportView {
  /** `no report: transcript tail`, `read with no stop: …`, or why nothing could be read. */
  readonly label: string | null;
  readonly lines: readonly string[];
}


/** The theme's words for a view: captions over data regions, and the report's closing line. Only
 *  `paint` reads them, so the tree stays profile-blind (D18). Plain until themes load (U18). */
export interface Look {
  readonly labels: Readonly<Partial<Record<Captioned, string>>>;
  readonly closing: string | null;
}

/** The regions a theme may caption. Not the meter: it is the region made of numbers, and a persona
 *  caption over it decorates the one place a reader goes to count (D163). Nor the header, which has none. */
export type Captioned = 'file_ledger' | 'findings' | 'counters' | 'report';
const CAPTIONED: ReadonlySet<string> = new Set<Captioned>(['file_ledger', 'findings', 'counters', 'report']);

export const PLAIN_LOOK: Look = { labels: {}, closing: null };

/** Where the head's total starts, after the caption. The bar and legend start at the caption's own column,
 *  under it (D182): indented to the total, they left the meter's first 9 cells empty on every pane. */
const METER_INDENT = 9;
/** The bar's least width where the pane has room for it (layout §4.5, D26). */
const BAR_FLOOR = 30;
const INDENT = '  ';
/** Spec layout §4.5: a block per token kind, so the bar reads without colour. */
const BLOCKS: Readonly<Record<string, string>> = {
  uncached_input: '█',
  cache_creation: '▓',
  output: '▒',
  thinking: '▚',
  cache_read: '░',
};
/** What each block is, beside it in the legend (D175). `cache write` is what `▓` adds; the head's share is
 *  `cache read`, so the two can't be read as one. */
const NAMES: Readonly<Record<string, string>> = {
  uncached_input: 'input',
  cache_creation: 'cache write',
  output: 'output',
  thinking: 'thinking',
};

/** The state cell: glyph, word and age. Too narrow for the age, it goes whole and the state stays. */
function state({ status }: HeaderNode, upper: boolean, width = Number.POSITIVE_INFINITY): string {
  const word = upper ? status.word.toUpperCase() : status.word;
  const full = [status.glyph, word, status.age].filter((part) => part !== null).join(' ');
  return cells(full) <= width ? full : `${status.glyph} ${word}`;
}

/** The ordinal is what tells two of a definition apart, so the title clips before it does. With no
 *  room for both, the ordinal goes; status never does (D128). */
function who({ glyph, title, ordinal }: HeaderNode, limit: number): string {
  const name = glyph === null ? title : `${glyph} ${title}`;
  const number = ordinal === null ? '' : ` #${ordinal}`;
  if (number === '' || limit - cells(number) < 1) return fit(name, limit);
  return fit(name, limit - cells(number)) + number;
}

/** The most that fits, losing the cache share first, then the findings. The total goes last. */
function facts(total: string | undefined, cache: string | undefined, found: string | undefined, room: number): string {
  const tries = [[total, cache, found], [total, found], [total]];
  return tries.map((parts) => parts.filter((part) => part !== undefined).join(GAP)).find((text) => cells(text) <= room) ?? '';
}

const cacheText = (meter: TokenNode | undefined) => (meter === undefined ? undefined : `cache ${meter.cache.text}`);

/** A line whose state cell starts `at` cells in. */
function stated(text: string, at: number, status: string, header: HeaderNode): StyledLine {
  return { text, spans: [{ at, cells: cells(status), mark: { state: header.status.tone } }] };
}

function row(header: HeaderNode, meter: TokenNode | undefined, found: FindingsNode | undefined, width: number): StyledLine {
  const status = state(header, false, width);
  const room = width - cells(status) - TITLE_FLOOR - 2 * GAP.length;
  const shown = facts(
    meter?.total.text,
    width >= ROW_CACHE_FROM ? cacheText(meter) : undefined,
    width >= ROW_FINDINGS_FROM ? found?.brief : undefined,
    room,
  );
  const title = width - cells(status) - GAP.length - (shown === '' ? 0 : cells(shown) + GAP.length);
  const name = who(header, title);
  return stated([name, status, shown].filter((part) => part !== '').join(GAP), name === '' ? 0 : cells(name) + GAP.length, status, header);
}

/**
 * D180 (Alex 2026-11-15). The rows under an open pane, or beside a grid, read as a table: each cell
 * starts where the same cell starts on every other row, under a heading line that names the columns.
 * Widths come from every agent in the view, shown or not, so columns hold still as agents finish,
 * move or scroll; the name's is capped and a longer name clips. Under the heading the cells drop the
 * words it already says (`79%`, `pending`); a count keeps `reported`, the mark of whose claim it is.
 */
export interface RowColumns {
  readonly name: number;
  readonly status: number;
  readonly total: number;
  readonly findings: number;
}

export const NAME_CAP = 32;
export const HEADING = { name: 'agent', status: 'status', total: 'tokens', cache: 'cache', findings: 'findings' } as const;
/** `cache` is the widest a share's cell gets: `100%` is four. */
const CACHE_CELLS = HEADING.cache.length;

interface RowCells {
  readonly name: string;
  readonly status: string;
  readonly total: string;
  readonly cache: string;
  readonly findings: string;
}

function cellsOf(tree: PaneTree): RowCells {
  const header = tree.regions[0] as HeaderNode;
  const meter = tree.regions.find((r) => r.region === 'token_meter') as TokenNode | undefined;
  const found = tree.regions.find((r) => r.region === 'findings') as FindingsNode | undefined;
  return {
    name: who(header, Number.POSITIVE_INFINITY),
    status: state(header, false),
    total: meter?.total.text ?? '',
    cache: meter?.cache.text ?? '',
    findings: found?.text ?? '',
  };
}

/** Each column as wide as its widest cell or its heading, the name no wider than `NAME_CAP`. */
export function rowColumns(trees: readonly PaneTree[]): RowColumns {
  const widest = (key: keyof RowCells) => Math.max(cells(HEADING[key]), ...trees.map((tree) => cells(cellsOf(tree)[key])));
  return { name: Math.min(NAME_CAP, widest('name')), status: widest('status'), total: widest('total'), findings: widest('findings') };
}

interface Shape {
  readonly name: number;
  readonly total: boolean;
  readonly cache: boolean;
  readonly findings: boolean;
}

/** What a width holds: the cache share goes first, then the findings, then the total, as on a row of its
 *  own (D121), so the name keeps `TITLE_FLOOR`; status never goes. Every row takes the same answer, so a
 *  column drops whole. */
function layoutOf(c: RowColumns, width: number): Shape {
  const tries: [boolean, boolean, boolean][] = [[true, true, true], [true, false, true], [true, false, false]];
  for (const [total, cache, findings] of tries) {
    const fixed = c.status + GAP.length + (total ? c.total + GAP.length : 0) + (cache ? CACHE_CELLS + GAP.length : 0) + (findings ? c.findings + GAP.length : 0);
    const name = Math.min(c.name, width - fixed);
    if (name >= TITLE_FLOOR) return { name, total, cache, findings };
  }
  return { name: Math.min(c.name, Math.max(0, width - c.status - GAP.length)), total: false, cache: false, findings: false };
}

const padEnd = (text: string, n: number) => text + ' '.repeat(Math.max(0, n - cells(text)));
const padStart = (text: string, n: number) => ' '.repeat(Math.max(0, n - cells(text))) + text;

function tableLine(parts: RowCells, c: RowColumns, width: number, name: string): string {
  const shape = layoutOf(c, width);
  const fields = [padEnd(name, shape.name), padEnd(parts.status, c.status)];
  if (shape.total) fields.push(padStart(parts.total, c.total));
  if (shape.cache) fields.push(padStart(parts.cache, CACHE_CELLS));
  if (shape.findings) fields.push(parts.findings);
  return fields.join(GAP).trimEnd();
}

/** The heading over a table of rows, its words over their columns. */
export function rowHeading(c: RowColumns, width: number): string {
  return tableLine(HEADING, c, width, HEADING.name);
}

function tableRow(tree: PaneTree, c: RowColumns, width: number): StyledLine {
  const header = tree.regions[0] as HeaderNode;
  const parts = cellsOf(tree);
  const shape = layoutOf(c, width);
  const name = who(header, shape.name);
  const text = tableLine(parts, c, width, name);
  return { text, spans: [{ at: shape.name + GAP.length, cells: cells(parts.status), mark: { state: header.status.tone } }] };
}

function headerLine(header: HeaderNode, width: number): StyledLine {
  const status = state(header, true, width);
  const name = who(header, width - cells(status) - GAP.length);
  return stated([name, status].filter((part) => part !== '').join(GAP), name === '' ? 0 : cells(name) + GAP.length, status, header);
}

/** The count whole or not at all; the top finding gets what is left, its title clipping. */
function findingsLine({ brief: text, rows }: FindingsNode, width: number): string {
  if (cells(text) > width) return '';
  const [top] = rows;
  const room = width - cells(text) - GAP.length;
  return top === undefined || room < 3 ? text : `${text}${GAP}${fit(`${top.glyph} ${top.title}`, room)}`;
}

/** Calls that may touch files and aren't in the counts, so a bare zero can't read as clean. */
function tallyText({ reads, writes, bash, mcp, other, estimated }: CountersNode['tally']): string {
  const mark = estimated ? '~' : '';
  const uncounted = Object.entries({ bash, mcp, other }).filter(([, calls]) => calls > 0);
  return [`${mark}${reads} read`, `${mark}${writes} written`, ...uncounted.map(([kind, calls]) => `+${mark}${calls} ${kind}`)].join(' · ');
}

/** What the agent is at, and for how long. A fact beside the status, never a state. The action clips;
 *  its age prints whole or not at all (§3.1). */
function doing({ open_block: open, block_age: blockAge, latest, age }: CountersNode, width: number): string {
  const [mark, what, when] = open === null ? ['›', latest ?? '—', age] : ['⏸', String(open), blockAge];
  const tail = when === null ? '' : ` ${when}`;
  const room = width - cells(mark) - 1 - cells(tail);
  if (room >= 1) return `${mark} ${fit(what, room)}${tail}`;
  return cells(`${mark}${tail}`) <= width ? `${mark}${tail}` : mark;
}

/** The tally whole or not at all (D128), and the action always, on a line of its own when one is spare. */
function countersLines(counters: CountersNode, width: number, spare: boolean): string[] {
  const tally = tallyText(counters.tally);
  const action = doing(counters, width);
  if (spare) return cells(tally) <= width ? [tally, action] : [action];
  const shared = cells(tally) + GAP.length + ACTION_FLOOR <= width;
  return [shared ? `${tally}${GAP}${doing(counters, width - cells(tally) - GAP.length)}` : action];
}

/** A theme's caption where the tier carries voice, else the layout's label. */
function caption(tree: PaneTree, look: Look, region: RegionNode & { readonly label: string }): string {
  const own = tree.voice && CAPTIONED.has(region.region) ? look.labels[region.region as Captioned] : undefined;
  return own ?? region.label;
}

/** The parts that fit, in order, each whole: the first is kept if anything is, the rest drop from the end. */
function whole(parts: readonly string[], width: number, gap = GAP): string {
  for (let n = parts.length; n > 0; n -= 1) {
    const text = parts.slice(0, n).join(gap);
    if (cells(text) <= width) return text;
  }
  return '';
}

/** The full header, as text until sprites draw (D139): title and version, the state cell at the right,
 *  the lead, the name and the task. The stop's cause is in the state word (D137). */
function headLines(header: HeaderNode, width: number): (string | StyledLine)[] {
  const status = state(header, true, width);
  const version = header.version === null ? '' : ` ${header.version}`;
  const room = width - cells(status) - GAP.length;
  const left = room - cells(version) > TITLE_FLOOR ? who(header, room - cells(version)) + version : who(header, room);
  // With no room for a title, status stands alone: padding it would cut it for nothing.
  const at = left === '' ? 0 : cells(left) + Math.max(GAP.length, width - cells(left) - cells(status));
  const top = stated(`${left}${' '.repeat(at - cells(left))}${status}`, at, status, header);
  const lead = header.lead === null ? [] : [`"${header.lead}"`];
  // With no theme the title is the harness's name (D121), and a second line saying it again says nothing.
  const name = header.name === header.title ? [] : [header.name];
  return [top, ...lead, ...name, ...(header.task === null ? [] : [header.task])];
}

/** Largest remainder, so the bar is exactly its width and each part is as near its share as cells allow. */
function bar(segments: TokenNode['segments'], width: number): string {
  const want = segments.map((s) => s.share * width);
  const got = want.map((w) => Math.trunc(w));
  const order = want.map((_, n) => n).sort((a, b) => (got[a] as number) - (want[a] as number) - ((got[b] as number) - (want[b] as number)) || a - b);
  for (const n of order.slice(0, width - got.reduce((sum, g) => sum + g, 0))) got[n] = (got[n] as number) + 1;
  return segments.map((s, n) => (BLOCKS[s.component] ?? '?').repeat(got[n] as number)).join('');
}

/** The prompt's side of the meter, which a two-line legend puts on its first line and output on its second. */
const PROMPT_SIDE: ReadonlySet<string> = new Set(['uncached_input', 'cache_creation']);

/** Every part named (D175): on one line under the bar, else the prompt's side over the output's. Only where
 *  that can't fit do the names go, all at once, and the parts drop whole from the end, so a glyph is never
 *  named on one part and left bare on the next. Every line starts at the caption's column (D182). */
function legendLines(segments: TokenNode['segments'], width: number): string[] {
  const parts = segments.filter((s) => s.value > 0);
  const glyph = (s: TokenNode['segments'][number]) => BLOCKS[s.component] ?? '?';
  const named = (side: typeof parts) => side.map((s) => `${glyph(s)} ${NAMES[s.component] ?? s.component} ${s.text}`).join(GAP);
  const one = named(parts);
  if (cells(one) <= width) return [one];
  const sides = [named(parts.filter((s) => PROMPT_SIDE.has(s.component))), named(parts.filter((s) => !PROMPT_SIDE.has(s.component)))].filter((line) => line !== '');
  if (sides.every((line) => cells(line) <= width)) return sides;
  return [whole(parts.map((s) => `${glyph(s)} ${s.text}`), width)];
}

function meterLines(meter: TokenNode, cap: string, width: number): string[] {
  const head = `${cap.padEnd(METER_INDENT)}${meter.available ? whole([meter.total.text, `cache read ${meter.cache.text}`], width - Math.max(METER_INDENT, cap.length)) : meter.total.text}`;
  if (!meter.available) return [head];
  const legend = legendLines(meter.segments, width);
  // As long as the legend's longest line, so the two end together (Alex 2026-11-13), and never under 30
  // where the pane has room (§4.5): a longer bar is also a finer one. Never past the pane: the old 10-cell
  // least drew past a narrow pane's edge, where the line was cut with `…`. Never under 0: a negative width
  // throws.
  const span = Math.max(BAR_FLOOR, ...legend.map(cells));
  return [head, bar(meter.segments, Math.max(0, Math.min(width, span))), ...legend];
}

/** A section's header with its key after it, each part whole and the key dropping from its end first. */
function keyed(cap: string, first: string, key: readonly string[], width: number): string {
  return whole([cap, first, ...key], width) || whole([first, ...key], width);
}

/** The count, then each severity's, most severe first, so a narrow pane loses the least severe (D175). */
function findingsLines(found: FindingsNode, cap: string, width: number): string[] {
  const key = found.tally.map(({ glyph, word, count }) => `${glyph} ${count}${found.cut ? '+' : ''} ${word}`);
  return [keyed(cap, found.text, key, width), ...found.rows.map((row) => `${INDENT}${row.glyph} ${row.title}`)];
}

/** Each path keeps its end, which names the file; its tape of operations prints whole or not at all. */
function ledgerLines(ledger: FilesNode, cap: string, width: number): string[] {
  const rows = ledger.rows.map(({ path, tape, thrashing }) => {
    const marks = `${tape}${thrashing ? ' ⚠' : ''}`;
    const room = width - INDENT.length - GAP.length - cells(marks);
    return room >= 8 ? `${INDENT}${fitTail(path, room)}${GAP}${marks}` : `${INDENT}${fitTail(path, width - INDENT.length)}`;
  });
  const more = ledger.more > 0 ? [`${INDENT}+${ledger.more} more`] : [];
  const key = ledger.key.map(({ glyph, word }) => `${glyph} ${word}`);
  return [keyed(cap, String(ledger.count), key, width), ...rows, ...more];
}

/** Calls and wait, then the tally on a line of its own, whole or not at all (D128), then the action. */
function countersFull(counters: CountersNode, cap: string, width: number): string[] {
  const mark = counters.tally.estimated ? '~' : '';
  const calls = `${mark}${counters.tally.tool_calls} tools`;
  const head = whole([cap, calls, `${counters.waited_text} waited`], width) || whole([calls, `${counters.waited_text} waited`], width);
  const tally = tallyText(counters.tally);
  return [head, ...(cells(tally) + INDENT.length <= width ? [`${INDENT}${tally}`] : []), `${INDENT}${doing(counters, width - INDENT.length)}`];
}

/** The body under its label: never a blank pane when something was asked for (§7.1). It fills the pane's
 *  width, so a wider terminal shows more of each line (Alex 2026-11-12; §7.1's 72 cells until then cut a
 *  path in two on any terminal). */
function bodyLines(view: ReportView | undefined, width: number): string[] {
  if (view === undefined) return [];
  return [...(view.label === null ? [] : [view.label]), ...layoutBody(view.lines, width)];
}

function reportLines(report: ReportNode, cap: string, voiced: boolean, look: Look, body: ReportView | undefined, width: number): string[] {
  const head = `${cap}${GAP}${report.ready ? 'ready' : '—'}`;
  // No report yet: a stalled agent with no stop can still show its final text or tail, labelled (D100).
  if (!report.ready) return [head, ...bodyLines(body, width)];
  return [
    head,
    ...(look.closing !== null && voiced ? [`${INDENT}— ${look.closing}`] : []),
    // Size, store and id each whole: a cut id reads as another report's.
    `${INDENT}${whole([`${report.bytes ?? 0} B`, report.store ?? '—', report.sha256_prefix ?? '—'], width - INDENT.length, ' · ')}`,
    ...(typeof report.verdict_summary === 'string' && report.verdict_summary !== '' ? [`${INDENT}${report.verdict_summary}`] : []),
    // The body stays out of the tree. The shell fetches it for the open pane only.
    ...bodyLines(body, width),
  ];
}

/** Cut to the width. A span keeps only the cells still drawn, and never the `…` that marks a cut. */
function fitLine(line: string | StyledLine, width: number): StyledLine {
  const { text, spans } = typeof line === 'string' ? { text: line, spans: [] } : line;
  const shown = fit(text, width);
  const end = shown === text ? cells(text) : cells(shown) - 1;
  const kept: Span[] = [];
  for (const span of spans) {
    const size = Math.min(span.at + span.cells, end) - span.at;
    if (span.at >= 0 && size > 0) kept.push({ ...span, cells: size });
  }
  return { text: shown, spans: kept };
}

export function paint(tree: PaneTree, surface: Surface, look: Look = PLAIN_LOOK): string[] {
  return paintStyled(tree, surface, look).map((line) => line.text);
}

/** The band's own `try` (recorder spec §4): a throw costs the band one line, never the pane. The cause is
 *  cleaned and capped as the CLI's `follow stopped` is, since an internal error can carry a path. */
function recorderLines(node: RecorderNode, span: StripSpan, width: number, scale: Scale | undefined): { lines: string[]; axis?: string; key?: readonly KeyPart[] } {
  try {
    const { lines, axis, key } = stripCells(node, span, width, scale);
    return { lines: [...lines], ...(axis === undefined ? {} : { axis }), ...(key === undefined ? {} : { key }) };
  } catch (error) {
    return { lines: [`recorder failed: ${clean(String(error), 400)}`] };
  }
}

/** A pane's lines, and the axis its bottom border carries, where it has a `line` strip (recorder spec §5.5). */
export interface PaintedLines {
  readonly lines: readonly StyledLine[];
  readonly bottom?: string;
  /** The key parts of the strip it drew, for the grid's key (§5.4). Absent where no strip shows. */
  readonly key?: readonly KeyPart[];
}

/** `paint`, with each line's spans: today, where its state cell is. */
export function paintStyled(tree: PaneTree, surface: Surface, look: Look = PLAIN_LOOK): StyledLine[] {
  return [...paintPane(tree, surface, look).lines];
}

export function paintPane(tree: PaneTree, surface: Surface, look: Look = PLAIN_LOOK): PaintedLines {
  const { width, rows } = surface;
  const find = <T extends RegionNode>(kind: T['region']) => tree.regions.find((r) => r.region === kind) as T | undefined;
  const header = tree.regions[0] as HeaderNode;
  const found = find<FindingsNode>('findings');
  if (header.mode === 'inline') {
    const line = surface.columns === undefined ? row(header, find<TokenNode>('token_meter'), found, width) : tableRow(tree, surface.columns, width);
    return { lines: [fitLine(line, width)] };
  }
  const inline = found?.mode === 'inline' ? found : undefined;
  // A grid pane's strip (recorder spec §5.2), drawn where `frame` passes a span. It is placed after the
  // regions, so the rows it needs are kept from them first: a card's two at its foot; a tile's one, unless
  // its tally carries `~`, which then keeps its row and the strip goes (D210).
  const band = find<RecorderNode>('recorder');
  const strip = band !== undefined && band.mode !== 'full' && surface.span !== undefined ? recorderLines(band, surface.span, width, surface.scale) : null;
  const drawn = strip !== null && strip.lines.length > 0 ? strip : null;
  const reserve = drawn === null || band === undefined ? 0 : band.mode === 'line' ? drawn.lines.length : band.partial ? 0 : 1;
  const lines: (string | StyledLine)[] = [];
  let headed = 0;
  let action: number | null = null;
  for (const region of tree.regions) {
    // Neither the header nor the band takes a caption: the band's lane words name it (recorder spec §4).
    const cap = region.region === 'header' || region.region === 'recorder' ? '' : caption(tree, look, region);
    switch (region.region) {
      case 'header':
        lines.push(...(region.mode === 'full' ? headLines(region, width) : [headerLine(region, width)]));
        headed = lines.length;
        break;
      case 'token_meter':
        lines.push(...(region.mode === 'full' ? meterLines(region, cap, width) : [facts(region.total.text, cacheText(region), inline?.brief, width)]));
        break;
      case 'findings':
        if (region.mode === 'full') lines.push(...findingsLines(region, cap, width));
        else if (region.mode === 'line') lines.push(findingsLine(region, width));
        break;
      case 'file_ledger':
        lines.push(...ledgerLines(region, cap, width));
        break;
      case 'counters':
        lines.push(...(region.mode === 'full' ? countersFull(region, cap, width) : countersLines(region, width, rows !== undefined && lines.length + 2 + reserve <= rows)));
        action = lines.length - 1;
        break;
      case 'report':
        lines.push(...reportLines(region, cap, tree.voice, look, surface.report, width));
        break;
      case 'recorder':
        // The band where `frame` passes a span: under the header, not pinned (recorder spec §4, §5.2).
        if (region.mode === 'full' && surface.span !== undefined) lines.push(...recorderLines(region, surface.span, width, surface.scale).lines);
        break;
    }
  }
  if (drawn === null || band === undefined) return { lines: lines.map((line) => fitLine(line, width)) };
  if (band.mode === 'inline') {
    // Where a row is left; a 3-row tile, or a partial agent's 4-row one, has none.
    if (rows === undefined || lines.length + drawn.lines.length > rows) return { lines: lines.map((line) => fitLine(line, width)) };
    lines.push(...drawn.lines);
    return { lines: lines.map((line) => fitLine(line, width)), ...(drawn.key === undefined ? {} : { key: drawn.key }) };
  }
  // Pinned to the foot (D210). Too many lines above: cut upward from the one over the action, never the
  // header or the action. Still too many, and they run past `rows`: `compose` then says `↓ N more`.
  if (rows !== undefined) {
    const room = rows - drawn.lines.length;
    let over = action ?? lines.length;
    while (lines.length > room && over - 1 >= headed) {
      lines.splice(over - 1, 1);
      over -= 1;
    }
    while (lines.length < room) lines.push('');
  }
  lines.push(...drawn.lines);
  // A strip run past `rows` is under `↓ N more`, not on screen, so the key does not name it.
  const shown = rows === undefined || lines.length <= rows;
  return {
    lines: lines.map((line) => fitLine(line, width)),
    ...(drawn.axis === undefined ? {} : { bottom: drawn.axis }),
    ...(drawn.key === undefined || !shown ? {} : { key: drawn.key }),
  };
}
