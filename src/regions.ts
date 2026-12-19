// The region painters `paint` and the open pane share (recorder spec §6.10, P-c2a0): each takes one region
// node and a width and returns its lines. Moved out of `paint.ts` unchanged, so the open pane can compose
// its header and under-band from them without importing `paint`, which imports it. Nothing here imports
// `paint.ts` back. The rules each function keeps are in its own comment, as they were in `paint.ts`.
import {
  SPEC_STATES,
  type CountersNode,
  type FilesNode,
  type FindingsNode,
  type HeaderNode,
  type PaneTree,
  type RecorderNode,
  type RegionNode,
  type ReportNode,
  type TokenNode,
} from './apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { DURATION_CELLS, fit, fitTail } from './cells.js';
import { stripCells, type KeyPart, type Scale, type StripSpan } from './recorder.js';
import { clean } from './sanitize.js';
import type { Span, SpanRole, StyledLine } from './style.js';
import { layoutBody } from './table.js';
import { COUNT_WORDS, SOURCE_UNKNOWN, SOURCE_WORDS } from '@uluops/agent-pane-theme/words';

export const GAP = '  ';
export const TITLE_FLOOR = 8;
/** Sharing a line, the action keeps this many cells or the tally waits: the action outranks it (D105),
 *  and `› …` answers nothing (D130). A p90 tally of 29 shares a line from 43 columns. */
export const ACTION_FLOOR = 12;

export interface Surface {
  readonly width: number;
  /** A row's columns, measured over every agent in the view (D180). Absent, a row spaces its own cells. */
  readonly columns?: RowColumns;
  /** Lines inside the border. Absent, nothing is spare, so the counters keep to one line. */
  readonly rows?: number;
  /** A report's body, read and sanitized by the shell for the open pane only (spec §7.1). */
  readonly report?: ReportView;
  /** The open pane, as `frame` places it (`placement.scroll`), not a grid `focus` member: only it draws a
   *  theme's icon at 24×24 (§8.7, D331). Absent, a grid pane. */
  readonly open?: boolean;
  /** The band's span, which `frame` passes to the open pane only (recorder spec §4). Absent, no band. */
  readonly span?: StripSpan;
  /** The frame's one spend scale (recorder spec §5.3, D190). Absent, the band scales to its own top. */
  readonly scale?: Scale;
  /** A `focus` pane's own life, built by `frame` (recorder spec §6.4, D222): the header's elapsed time,
   *  and on the open pane the band's span too. Absent, the elapsed time draws `—`. */
  readonly life?: StripSpan;
  /** The widest ordinal in the view, `#N`, in cells: row 1 reserves it, since a late name can change a
   *  pane's own once (recorder spec §6.5). Absent, the pane's own. */
  readonly ordinal?: number;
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

/** What the shell read for the open pane: the body's lines, and what to say about them. */
export interface ReportView {
  /** `no report: transcript tail`, `read with no stop: …`, or why nothing could be read. */
  readonly label: string | null;
  readonly lines: readonly string[];
}


/** The theme's words for a view: captions over data regions, and the report's closing line. Only
 *  `paint` reads them, so the tree stays profile-blind (D18). */
export interface Look {
  readonly labels: Readonly<Partial<Record<Captioned, string>>>;
  readonly closing: string | null;
}

/** The regions a theme may caption. Not the meter: it is the region made of numbers, and a persona
 *  caption over it decorates the one place a reader goes to count (D163). Nor the header, which has none. */
export type Captioned = 'file_ledger' | 'findings' | 'counters' | 'report';
export const CAPTIONED: ReadonlySet<string> = new Set<Captioned>(['file_ledger', 'findings', 'counters', 'report']);

/** Where the head's total starts, after the caption. The bar and legend start at the caption's own column,
 *  under it (D182): indented to the total, they left the meter's first 9 cells empty on every pane. */
export const METER_INDENT = 9;
/** The bar's least width where the pane has room for it (layout §4.5, D26). */
export const BAR_FLOOR = 30;
export const INDENT = '  ';
/** Spec layout §4.5: a block per token kind, so the bar reads without colour. */
export const BLOCKS: Readonly<Record<string, string>> = {
  uncached_input: '█',
  cache_creation: '▓',
  output: '▒',
  thinking: '▚',
  cache_read: '░',
};
/** What each block is, beside it in the legend (D175). `cache write` is what `▓` adds; the head's share is
 *  `cache read`, so the two can't be read as one. */
export const NAMES: Readonly<Record<string, string>> = {
  uncached_input: 'input',
  cache_creation: 'cache write',
  output: 'output',
  thinking: 'thinking',
};

/** A part of a line: plain text, which draws ink, or text with its spans (recorder spec §7.2). */
export type Part = string | StyledLine;

/** Text that takes no role: ink. A fresh line each call, since a caller may push spans onto it. */
export const plain = (text = ''): StyledLine => ({ text, spans: [] });

const styled = (part: Part): StyledLine => (typeof part === 'string' ? plain(part) : part);

/**
 * Text that takes one role over all of it (D246).
 *
 * @param text The text.
 * @param role The role its cells take.
 * @returns The text with one span over it, or none when it is empty.
 */
export function marked(text: string, role: SpanRole): StyledLine {
  return { text, spans: text === '' ? [] : [{ at: 0, cells: cells(text), mark: { role } }] };
}

/**
 * Parts joined by a gap, each part's spans moved by the cells before it (recorder spec §7.2, P-d2a).
 *
 * @param parts Plain or styled parts, in order.
 * @param gap What goes between two parts. It takes no role.
 * @returns The joined line with every part's spans.
 */
export function join(parts: readonly Part[], gap = GAP): StyledLine {
  let text = '';
  const spans: Span[] = [];
  parts.forEach((part, n) => {
    const line = styled(part);
    if (n > 0) text += gap;
    const at = cells(text);
    for (const span of line.spans) spans.push({ ...span, at: span.at + at });
    text += line.text;
  });
  return { text, spans };
}

/** The state cell: glyph, word and age. Too narrow for the age, it goes whole and the state stays. */
export function state({ status }: HeaderNode, upper: boolean, width = Number.POSITIVE_INFINITY): string {
  const word = upper ? status.word.toUpperCase() : status.word;
  const full = [status.glyph, word, status.age].filter((part) => part !== null).join(' ');
  return cells(full) <= width ? full : `${status.glyph} ${word}`;
}

/** The ordinal is what tells two of a definition apart, so the title clips before it does. With no
 *  room for both, the ordinal goes; status never does (D128). The glyph, the title and its `#N` take the
 *  accent (D237); a cut's `…` takes nothing (recorder spec §7.2). */
export function who({ glyph, title, ordinal }: HeaderNode, limit: number): StyledLine {
  const name = marked(glyph === null ? title : `${glyph} ${title}`, 'accent');
  const number = ordinal === null ? '' : ` #${ordinal}`;
  if (number === '' || limit - cells(number) < 1) return fitLine(name, limit);
  return join([fitLine(name, limit - cells(number)), ' ', marked(`#${ordinal}`, 'accent')], '');
}

/** A line whose state cell starts `at` cells in. */
export function stated(text: string, at: number, status: string, header: HeaderNode): StyledLine {
  return { text, spans: [{ at, cells: cells(status), mark: { state: header.status.tone } }] };
}

/** A count and the unit word it counts, the word muted (D253): `12 read`, `3 tools`. */
export const counted = (count: string, unit: string): StyledLine => join([count, marked(unit, 'muted')], ' ');

/** Calls that may touch files and aren't in the counts, so a bare zero can't read as clean. Each kind's
 *  word is a unit word, muted; the counts, `~` and `·` are ink (recorder spec §7.6). */
export function tallyText({ reads, writes, bash, mcp, other, estimated }: CountersNode['tally']): StyledLine {
  const mark = estimated ? '~' : '';
  const uncounted = Object.entries({ bash, mcp, other }).filter(([, calls]) => calls > 0);
  return join([counted(`${mark}${reads}`, COUNT_WORDS.read), counted(`${mark}${writes}`, COUNT_WORDS.written), ...uncounted.map(([kind, calls]) => counted(`+${mark}${calls}`, kind))], ' · ');
}

/** What the agent is at, and for how long. A fact beside the status, never a state. The action clips;
 *  its age prints whole or not at all (§3.1). The mark, `›` or `⏸`, takes the accent (D245); what it is
 *  at and its age are ink, and so is the `—` of nothing seen yet. */
export function doing({ open_block: open, block_age: blockAge, latest, age }: CountersNode, width: number): StyledLine {
  const [mark, what, when] = open === null ? ['›', latest ?? '—', age] : ['⏸', String(open), blockAge];
  const tail = when === null ? '' : ` ${when}`;
  const room = width - cells(mark) - 1 - cells(tail);
  const drawn = marked(mark, 'accent');
  if (room >= 1) return join([drawn, ` ${fit(what, room)}${tail}`], '');
  return cells(`${mark}${tail}`) <= width ? join([drawn, tail], '') : drawn;
}

/** A theme's caption where the tier carries voice, else the layout's label. */
export function caption(tree: PaneTree, look: Look, region: RegionNode & { readonly label: string }): string {
  const own = tree.voice && CAPTIONED.has(region.region) ? look.labels[region.region as Captioned] : undefined;
  return own ?? region.label;
}

/**
 * The parts that fit, in order, each whole: the first is kept if anything is, the rest drop from the end.
 *
 * @param parts Plain or styled parts; a styled part's spans move with it.
 * @param width The cells the line may take.
 * @param gap What goes between two parts.
 * @returns The line, empty when not even the first part fits. A caller that wants text reads `.text`.
 */
export function whole(parts: readonly Part[], width: number, gap = GAP): StyledLine {
  for (let n = parts.length; n > 0; n -= 1) {
    const line = join(parts.slice(0, n), gap);
    if (cells(line.text) <= width) return line;
  }
  return plain();
}

/** The lead row: on `error`, what went wrong, as the fact it is, in ink (D258); else the theme's epigraph,
 *  quoted as the theme's voice (D107), muted. Quotes on an error kind made an observed fact read as a line
 *  a theme wrote (Alex 2026-11-22: no quotes on the error kind, at every tier). */
export function leadText(header: HeaderNode): StyledLine | null {
  if (header.lead === null) return null;
  const failed = header.status.signal === 'error' && header.lead === header.status.error_kind;
  return failed ? plain(header.lead) : marked(`"${header.lead}"`, 'muted');
}

/** The widest age `age()` gives a state cell that row 1 reserves (§6.5). A wider one is dropped. */
const AGE_RESERVED = '23h';

/** The state cell's reserve: the widest spec-owned cell, upper-cased as the header draws it, with a `23h` age.
 *  Row 1 reserves it for every part; `headLines` for the model's (recorder spec §6.5, D285, run #36). */
export const STATE_RESERVE = Math.max(...SPEC_STATES.map(({ glyph, word }) => cells(`${glyph} ${word.toUpperCase()} ${AGE_RESERVED}`)));

/** The model after the version, `2.5.2 · opus-5.5` (D285): the ` · ` and the model muted together. With no
 *  version the model takes the version's place, after `gap`, which takes no role as the version's does.
 *  Empty with no model: no ` · ` and no gap. */
export function modelPart(header: HeaderNode, gap: string): StyledLine {
  if (header.model === null) return plain();
  return header.version === null ? join([gap, marked(header.model, 'muted')], '') : marked(` · ${header.model}`, 'muted');
}

/** The full header, as text until sprites draw (D139): title and version, the state cell at the right,
 *  the lead, the name and the task. The stop's cause is in the state word (D137). A `focus` pane too
 *  narrow for H draws this, with its elapsed time before the state cell (recorder spec §6.3). The glyph
 *  and title take the accent; the version, the epigraph and the harness's name are muted; the error
 *  kind, the clock and the task are ink (recorder spec §7.6). */
export function headLines(header: HeaderNode, width: number, elapsed = ''): StyledLine[] {
  const status = state(header, true, width);
  // The elapsed time yields to the state cell, which is never cut.
  const clock = elapsed === '' || cells(elapsed) + GAP.length + cells(status) > width ? '' : `${elapsed}${GAP}`;
  const version = header.version === null ? plain() : join([' ', marked(header.version, 'muted')], '');
  const model = modelPart(header, ' ');
  const room = width - cells(clock) - cells(status) - GAP.length;
  // The model goes first, then the version, each while `who()` keeps more than TITLE_FLOOR (D285). The model's
  // test reads the widest state cell and clock, not the live ones, so it does not come and go as the state
  // changes or its age gains a digit; the version's reads the live ones, as before P-g (run #36, Alex 2026-12-01).
  const reserved = width - (elapsed === '' ? 0 : DURATION_CELLS + GAP.length) - STATE_RESERVE - GAP.length;
  const stamp = join([version, model], '');
  const kept = reserved - cells(stamp.text) > TITLE_FLOOR ? stamp : version;
  const left = room - cells(kept.text) > TITLE_FLOOR ? join([who(header, room - cells(kept.text)), kept], '') : who(header, room);
  // With no room for a title, status stands alone: padding it would cut it for nothing.
  const at = (left.text === '' ? 0 : cells(left.text) + Math.max(GAP.length, width - cells(left.text) - cells(clock) - cells(status))) + cells(clock);
  const top = join([left, `${' '.repeat(at - cells(clock) - cells(left.text))}${clock}`, stated(status, 0, status, header)], '');
  const said = leadText(header);
  const lead = said === null ? [] : [said];
  // With no theme the title is the harness's name (D121), and a second line saying it again says nothing.
  const name = header.name === header.title ? [] : [marked(header.name, 'muted')];
  return [top, ...lead, ...name, ...(header.task === null ? [] : [styled(header.task)])];
}

/** Largest remainder, so the bar is exactly its width and each part is as near its share as cells allow. */
export function bar(segments: TokenNode['segments'], width: number): string {
  const want = segments.map((s) => s.share * width);
  const got = want.map((w) => Math.trunc(w));
  const order = want.map((_, n) => n).sort((a, b) => (got[a] as number) - (want[a] as number) - ((got[b] as number) - (want[b] as number)) || a - b);
  for (const n of order.slice(0, width - got.reduce((sum, g) => sum + g, 0))) got[n] = (got[n] as number) + 1;
  return segments.map((s, n) => (BLOCKS[s.component] ?? '?').repeat(got[n] as number)).join('');
}

/** The prompt's side of the meter, which a two-line legend puts on its first line and output on its second. */
export const PROMPT_SIDE: ReadonlySet<string> = new Set(['uncached_input', 'cache_creation']);

/** One part of the legend, its glyph and name before its count (D175): `▓ cache write 12.3k`. The open
 *  pane's meter row draws these on one line (recorder spec §6.3). */
export function legendPart(s: TokenNode['segments'][number]): StyledLine {
  // The block takes the bar's accent (D237); its name is a unit word, muted (D253); the count is ink.
  return join([marked(BLOCKS[s.component] ?? '?', 'accent'), marked(NAMES[s.component] ?? s.component, 'muted'), s.text], ' ');
}

/** Every part named (D175): on one line under the bar, else the prompt's side over the output's. Only where
 *  that can't fit do the names go, all at once, and the parts drop whole from the end, so a glyph is never
 *  named on one part and left bare on the next. Every line starts at the caption's column (D182). */
export function legendLines(segments: TokenNode['segments'], width: number): StyledLine[] {
  const parts = segments.filter((s) => s.value > 0);
  const glyph = (s: TokenNode['segments'][number]) => marked(BLOCKS[s.component] ?? '?', 'accent');
  const named = (side: typeof parts) => join(side.map(legendPart));
  const one = named(parts);
  if (cells(one.text) <= width) return [one];
  const sides = [named(parts.filter((s) => PROMPT_SIDE.has(s.component))), named(parts.filter((s) => !PROMPT_SIDE.has(s.component)))].filter((line) => line.text !== '');
  if (sides.every((line) => cells(line.text) <= width)) return sides;
  return [whole(parts.map((s) => join([glyph(s), s.text], ' ')), width)];
}

/** The cache share under its unit words, `cache read`, muted (D253). */
export const cacheRead = (meter: TokenNode): StyledLine => join([marked('cache read', 'muted'), meter.cache.text], ' ');

export function meterLines(meter: TokenNode, cap: string, width: number): StyledLine[] {
  // The caption takes the accent (§7.6); its pad to the total's column is ink.
  const pad = ' '.repeat(Math.max(0, METER_INDENT - cap.length));
  const head = join([marked(cap, 'accent'), pad, meter.available ? whole([meter.total.text, cacheRead(meter)], width - Math.max(METER_INDENT, cap.length)) : meter.total.text], '');
  if (!meter.available) return [head];
  const legend = legendLines(meter.segments, width);
  // As long as the legend's longest line, so the two end together (Alex 2026-11-13), and never under 30
  // where the pane has room (§4.5): a longer bar is also a finer one. Never past the pane: the old 10-cell
  // least drew past a narrow pane's edge, where the line was cut with `…`. Never under 0: a negative width
  // throws.
  const span = Math.max(BAR_FLOOR, ...legend.map((line) => cells(line.text)));
  return [head, marked(bar(meter.segments, Math.max(0, Math.min(width, span))), 'accent'), ...legend];
}

/**
 * A section's header with its key after it, each part whole and the key dropping from its end first.
 *
 * @param cap The caption, dropped whole when nothing fits with it.
 * @param first The count after the caption.
 * @param key The key's parts.
 * @param width The cells the line may take.
 * @returns The line with its parts' spans, empty when not even the count fits.
 */
export function keyed(cap: Part, first: Part, key: readonly Part[], width: number): StyledLine {
  const capped = whole([cap, first, ...key], width);
  return capped.text !== '' ? capped : whole([first, ...key], width);
}

/** The count, then each severity's, most severe first, so a narrow pane loses the least severe (D175).
 *  The caption and each finding mark take the accent (D245); a severity's word is a unit word, muted
 *  (D253); the counts, `reported` and a finding's title are ink. */
export function findingsLines(found: FindingsNode, cap: string, width: number): StyledLine[] {
  const key = found.tally.map(({ glyph, word, count }) => join([marked(glyph, 'accent'), `${count}${found.cut ? '+' : ''}`, marked(word, 'muted')], ' '));
  return [keyed(marked(cap, 'accent'), found.text, key, width), ...found.rows.map((row) => join([INDENT, marked(row.glyph, 'accent'), ` ${row.title}`], ''))];
}

/** Each path keeps its end, which names the file; its tape of operations prints whole or not at all.
 *  `countedThere`: the count is drawn elsewhere, on the open pane's counts row (recorder spec §6.6), so the
 *  head is the key alone, and nothing when no row uses a mark. */
export function ledgerLines(ledger: FilesNode, cap: string, width: number, countedThere = false): Part[] {
  const rows = ledger.rows.map(({ path, tape, thrashing }) => {
    const marks = `${tape}${thrashing ? ' ⚠' : ''}`;
    const room = width - INDENT.length - GAP.length - cells(marks);
    return room >= 8 ? `${INDENT}${fitTail(path, room)}${GAP}${marks}` : `${INDENT}${fitTail(path, width - INDENT.length)}`;
  });
  // `more` is a unit word (D253); the key's words are, and its marks stay ink, as the rows' marks are.
  const more = ledger.more > 0 ? [join([INDENT, counted(`+${ledger.more}`, 'more')], '')] : [];
  const key = ledger.key.map(({ glyph, word }) => join([glyph, marked(word, 'muted')], ' '));
  const head = countedThere ? whole(key, width) : keyed(marked(cap, 'accent'), String(ledger.count), key, width);
  return [...(countedThere && head.text === '' ? [] : [head]), ...rows, ...more];
}

/** Calls and wait, then the tally on a line of its own, whole or not at all (D128), then the action. The
 *  caption takes the accent; `tools` and `waited` are unit words, muted (D253). */
export function countersFull(counters: CountersNode, cap: string, width: number): StyledLine[] {
  const { calls, waited } = activityParts(counters);
  const capped = whole([marked(cap, 'accent'), calls, waited], width);
  const head = capped.text !== '' ? capped : whole([calls, waited], width);
  const tally = tallyText(counters.tally);
  return [head, ...(cells(tally.text) + INDENT.length <= width ? [join([INDENT, tally], '')] : []), join([INDENT, doing(counters, width - INDENT.length)], '')];
}

/** The activity's two counts with their unit words: calls (`~` when estimated) and the wait. */
export function activityParts(counters: CountersNode): { readonly calls: StyledLine; readonly waited: StyledLine } {
  const mark = counters.tally.estimated ? '~' : '';
  return { calls: counted(`${mark}${counters.tally.tool_calls}`, COUNT_WORDS.tools), waited: counted(counters.waited_text, COUNT_WORDS.waited) };
}

/** The body under its label: never a blank pane when something was asked for (§7.1). It fills the pane's
 *  width, so a wider terminal shows more of each line (Alex 2026-11-12; §7.1's 72 cells until then cut a
 *  path in two on any terminal). */
export function bodyLines(view: ReportView | undefined, width: number): string[] {
  if (view === undefined) return [];
  return [...(view.label === null ? [] : [view.label]), ...layoutBody(view.lines, width)];
}

/** The verdict with its source before it, always (recorder spec §6.6, Alex 2026-11-21): `(handback) PASS`,
 *  and `(source unknown)` for a fact with none. The prefix names where the text sits, not that it is
 *  true (D232). Null when the report has no verdict. Cut from its end, so the prefix goes last. */
export function verdictText(report: ReportNode): string | null {
  return sourced(report.verdict_summary, report.source);
}

/** A verdict and its source as `verdictText` draws them, for any node that carries both: the report's, and
 *  the findings node's on the card (D228). One copy, so the two can't disagree on the prefix. */
export function sourced(said: unknown, source: ReportNode['source']): string | null {
  if (typeof said !== 'string' || said === '') return null;
  return `(${source === null ? SOURCE_UNKNOWN : SOURCE_WORDS[source]}) ${said}`;
}

/** Cut to the width. A span keeps only the cells still drawn, and never the `…` that marks a cut. */
export function fitLine(line: Part, width: number): StyledLine {
  const { text, spans } = styled(line);
  const shown = fit(text, width);
  const end = shown === text ? cells(text) : cells(shown) - 1;
  const kept: Span[] = [];
  for (const span of spans) {
    const size = Math.min(span.at + span.cells, end) - span.at;
    if (span.at >= 0 && size > 0) kept.push({ ...span, cells: size });
  }
  return { text: shown, spans: kept };
}

/** The band's own `try` (recorder spec §4): a throw costs the band one line, never the pane. The cause is
 *  cleaned and capped as the CLI's `follow stopped` is, since an internal error can carry a path. */
export function recorderLines(node: RecorderNode, span: StripSpan, width: number, scale: Scale | undefined): { lines: string[]; axis?: string; key?: readonly KeyPart[] } {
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
