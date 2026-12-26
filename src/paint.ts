// Stage 8: a tree and a width in, lines of text out, for `row` and `tile` (layout spec §4). Status is
// placed first and the title gets what is left, so a long title can never hide state. A number or a
// word that carries a floor prints whole or not at all: `5…` isn't a total, and `2 rep…` has lost the
// mark that says who claims it. What gives way is decided by width, never by a title's length (D83), so
// rows in one strip show the same facts. Height decides the one other thing: with a row to spare, the
// latest action takes a line of its own under the tally (D130). The expanded forms, for `card`,
// `standard` and `focus`, are text (D138–D140); the card's and the open pane's are composed in
// `open_pane.ts` (recorder spec §6.3, §6.8). Colour isn't text: each line carries a span marking its
// state cell, which the painter colours from the fixed table (§8.8, U13b), and spans marking the words
// that take a role (recorder spec §7.2, §7.6); `compose` gives every other cell its pane's role (§7.3),
// so `paint` imports types only.
import { append } from './append.js';
import type { CountersNode, FindingsNode, HeaderNode, PaneTree, RecorderNode, RegionNode, TokenNode } from './apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { CARD_TIER, cardHead, H_TIER, lookRule, openHead, reportPart, STANDARD_TIER, standardHead, underBand } from './open_pane.js';
import {
  ACTION_FLOOR,
  caption,
  countersFull,
  doing,
  findingsLines,
  fitLine,
  GAP,
  headLines,
  join,
  ledgerLines,
  marked,
  meterLines,
  plain,
  recorderLines,
  state,
  stated,
  tallyText,
  TITLE_FLOOR,
  who,
  type Look,
  type PaintedLines,
  type Part,
  type RowColumns,
  type Surface,
} from './regions.js';
import type { StyledLine } from './style.js';

// The region painters and the types they need live in `regions.ts`, which the open pane shares (recorder
// spec §6.10). These re-exports keep every type `paint.ts` exported before the move.
export type { Captioned, Look, PaintedLines, ReportView, RowColumns, Surface } from './regions.js';

/** Under these a row drops the fact, so the title keeps room: all of them cost about 41 cells, and at 60
 *  columns that would leave 17 for a name whose p90 is 25 (D121). With cache gone from 72 down, the title
 *  has at least 29 from 60 up, over the p99 of 28, and with findings gone too, 38 at 59. */
const ROW_CACHE_FROM = 72;
const ROW_FINDINGS_FROM = 60;

export const PLAIN_LOOK: Look = { labels: {}, closing: null };

/** The most that fits, losing the cache share first, then the findings. The total goes last. */
function facts(total: Part | undefined, cache: Part | undefined, found: Part | undefined, room: number): StyledLine {
  const tries = [[total, cache, found], [total, found], [total]];
  return tries.map((parts) => join(parts.filter((part) => part !== undefined))).find((line) => cells(line.text) <= room) ?? plain();
}

/** The cache share, its `cache` a unit word, muted (D253). */
const cacheText = (meter: TokenNode | undefined) => (meter === undefined ? undefined : join([marked('cache', 'muted'), meter.cache.text], ' '));

function row(header: HeaderNode, meter: TokenNode | undefined, found: FindingsNode | undefined, width: number): StyledLine {
  const status = state(header, false, width);
  const room = width - cells(status) - TITLE_FLOOR - 2 * GAP.length;
  const shown = facts(
    meter?.total.text,
    width >= ROW_CACHE_FROM ? cacheText(meter) : undefined,
    width >= ROW_FINDINGS_FROM ? found?.brief : undefined,
    room,
  );
  const title = width - cells(status) - GAP.length - (shown.text === '' ? 0 : cells(shown.text) + GAP.length);
  const name = who(header, title);
  return join([name, stated(status, 0, status, header), shown].filter((part) => part.text !== ''));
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
    name: who(header, Number.POSITIVE_INFINITY).text,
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

/** The heading over a table of rows, its words over their columns, muted as a label row: D253's one
 *  named exception (recorder spec §7.5). */
export function rowHeading(c: RowColumns, width: number): StyledLine {
  return marked(tableLine(HEADING, c, width, HEADING.name), 'muted');
}

function tableRow(tree: PaneTree, c: RowColumns, width: number): StyledLine {
  const header = tree.regions[0] as HeaderNode;
  const parts = cellsOf(tree);
  const shape = layoutOf(c, width);
  const name = who(header, shape.name);
  const text = tableLine(parts, c, width, name.text);
  // The name is first, so its spans stand where `who` put them (D239).
  return { text, spans: [...name.spans, { at: shape.name + GAP.length, cells: cells(parts.status), mark: { state: header.status.tone } }] };
}

function headerLine(header: HeaderNode, width: number): StyledLine {
  const status = state(header, true, width);
  const name = who(header, width - cells(status) - GAP.length);
  return join([name, stated(status, 0, status, header)].filter((part) => part.text !== ''));
}

/** The count whole or not at all; the top finding gets what is left, its title clipping. Its mark takes
 *  the accent (D245); the count and the title are ink. */
function findingsLine({ brief: text, rows }: FindingsNode, width: number): Part {
  if (cells(text) > width) return '';
  const [top] = rows;
  const room = width - cells(text) - GAP.length;
  return top === undefined || room < 3 ? text : join([text, fitLine(join([marked(top.glyph, 'accent'), top.title], ' '), room)]);
}

/** The tally whole or not at all (D128), and the action always, on a line of its own when one is spare. */
function countersLines(counters: CountersNode, width: number, spare: boolean): StyledLine[] {
  const tally = tallyText(counters.tally);
  const action = doing(counters, width);
  if (spare) return cells(tally.text) <= width ? [tally, action] : [action];
  const shared = cells(tally.text) + GAP.length + ACTION_FLOOR <= width;
  return [shared ? join([tally, doing(counters, width - cells(tally.text) - GAP.length)]) : action];
}

export function paint(tree: PaneTree, surface: Surface, look: Look = PLAIN_LOOK): string[] {
  return paintStyled(tree, surface, look).map((line) => line.text);
}

/** `paint`, with each line's spans: where its state cell is, and the roles its painters marked (D246). */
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
  const lines: Part[] = [];
  let headed = 0;
  let action: number | null = null;
  // The open pane's header as q8d H (recorder spec §6.3): what it draws beside the sprite is not drawn again.
  const open = tree.tier === H_TIER && header.mode === 'full' ? openHead(tree, header, surface, look) : null;
  // The card as q9 D (recorder spec §6.8) draws every region but its strip itself; the strip follows below.
  const card = tree.tier === CARD_TIER && header.mode === 'full' ? cardHead(tree, header, surface) : null;
  if (card !== null) {
    lines.push(...card.lines);
    headed = card.headed;
    action = card.action;
  }
  for (const region of card === null ? tree.regions : []) {
    // Neither the header nor the band takes a caption: the band's lane words name it (recorder spec §4).
    const cap = region.region === 'header' || region.region === 'recorder' ? '' : caption(tree, look, region);
    // The open pane draws its header and band here, and everything else under the band in the order its
    // state decides (`underBand`, recorder spec §6.6): the layout's one order can't say both.
    if (open !== null && region.region !== 'header' && region.region !== 'recorder') continue;
    switch (region.region) {
      case 'header':
        lines.push(...(open !== null ? open.lines : region.mode === 'full' ? (tree.tier === STANDARD_TIER ? standardHead(region, width) : headLines(region, width)) : [headerLine(region, width)]));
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
        // `report` belongs to `focus` only (`layoutRules`), and a `focus` pane with a full header draws it
        // under the band (`underBand`). Here only for a layout whose `focus` header is not full, which no
        // layout read in 0.x has (D87); with no verdict, which `underBand` alone draws before the findings.
        append(lines, reportPart(region, cap, tree.voice, look, surface.report, width));
        break;
      case 'recorder':
        // The band where `frame` passes a span: under the header, not pinned (recorder spec §4, §5.2).
        if (region.mode === 'full' && surface.span !== undefined) lines.push(...recorderLines(region, surface.span, width, surface.scale).lines);
        break;
    }
  }
  // D293: the open pane's last line says which theme drew it and how it was bound.
  if (open !== null) append(lines, [...underBand(tree, surface, look, open), lookRule(header.look, width)]);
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
