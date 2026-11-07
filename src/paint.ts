// Stage 8: a tree and a width in, lines of text out, for `row` and `tile` (layout spec §4). Status is
// placed first and the title gets what is left, so a long title can never hide state. A number or a
// word that carries a floor prints whole or not at all: `5…` isn't a total, and `2 rep…` has lost the
// mark that says who claims it. What gives way is decided by width, never by a title's length (D83), so
// rows in one strip show the same facts. U13 adds the expanded forms; until then a `full` region prints
// its line form, and a region with no line form, the ledger and the report, prints nothing.
import type {
  CountersNode,
  FindingsNode,
  HeaderNode,
  PaneTree,
  RegionNode,
  TokenNode,
} from './apply_layout.js';
import { cells, fit } from './cells.js';

const GAP = '  ';
const TITLE_FLOOR = 8;
/** Under these a row drops the fact, so the title keeps room: all of them cost about 41 cells, and at 60
 *  columns that would leave 17 for a name whose p90 is 25 (D121). With cache gone from 72 down, the title
 *  has at least 29 from 60 up, over the p99 of 28, and with findings gone too, 38 at 59. */
const ROW_CACHE_FROM = 72;
const ROW_FINDINGS_FROM = 60;
/** A narrower tile leaves the whole line to the action (D105). The action keeps its mark and a cut. */
const TALLY_FROM = 34;
const ACTION_FLOOR = 3;

export interface Surface {
  readonly width: number;
}

function state({ status }: HeaderNode, upper: boolean): string {
  const word = upper ? status.word.toUpperCase() : status.word;
  return [status.glyph, word, status.age].filter((part) => part !== null).join(' ');
}

/** The ordinal is what tells two of a definition apart, so the title clips and it doesn't. */
function who({ glyph, title, ordinal }: HeaderNode, limit: number): string {
  const number = ordinal === null ? '' : ` #${ordinal}`;
  return fit(glyph === null ? title : `${glyph} ${title}`, limit - cells(number)) + number;
}

/** The most that fits, losing the cache share first, then the findings. The total goes last. */
function facts(total: string | undefined, cache: string | undefined, found: string | undefined, room: number): string {
  const tries = [[total, cache, found], [total, found], [total]];
  return tries.map((parts) => parts.filter((part) => part !== undefined).join(GAP)).find((text) => cells(text) <= room) ?? '';
}

const cacheText = (meter: TokenNode | undefined) => (meter === undefined ? undefined : `cache ${meter.cache.text}`);

function row(header: HeaderNode, meter: TokenNode | undefined, found: FindingsNode | undefined, width: number): string {
  const status = state(header, false);
  const room = width - cells(status) - TITLE_FLOOR - 2 * GAP.length;
  const shown = facts(
    meter?.total.text,
    width >= ROW_CACHE_FROM ? cacheText(meter) : undefined,
    width >= ROW_FINDINGS_FROM ? found?.text : undefined,
    room,
  );
  const title = width - cells(status) - GAP.length - (shown === '' ? 0 : cells(shown) + GAP.length);
  return [who(header, title), status, shown].filter((part) => part !== '').join(GAP);
}

function headerLine(header: HeaderNode, width: number): string {
  const status = state(header, true);
  return [who(header, width - cells(status) - GAP.length), status].filter((part) => part !== '').join(GAP);
}

function findingsLine({ text, rows }: FindingsNode): string {
  const [top] = rows;
  return top === undefined ? text : `${text}${GAP}${top.glyph} ${top.title}`;
}

/** Calls that may touch files and aren't in the counts, so a bare zero can't read as clean. */
function tallyText({ reads, writes, bash, mcp, other, estimated }: CountersNode['tally']): string {
  const mark = estimated ? '~' : '';
  const uncounted = Object.entries({ bash, mcp, other }).filter(([, calls]) => calls > 0);
  return [`${mark}${reads} read`, `${mark}${writes} written`, ...uncounted.map(([kind, calls]) => `+${mark}${calls} ${kind}`)].join(' · ');
}

/** What the agent is at, and for how long. A fact beside the status, never a state. */
function doing({ open_block: open, block_age: blockAge, latest, age }: CountersNode): string {
  const parts = open === null ? ['›', latest ?? '—', age] : ['⏸', String(open), blockAge];
  return parts.filter((part) => part !== null).join(' ');
}

function countersLine(counters: CountersNode, width: number): string {
  const tally = tallyText(counters.tally);
  const fits = width >= TALLY_FROM && cells(tally) + GAP.length + ACTION_FLOOR <= width;
  return fits ? `${tally}${GAP}${doing(counters)}` : doing(counters);
}

export function paint(tree: PaneTree, { width }: Surface): string[] {
  const find = <T extends RegionNode>(kind: T['region']) => tree.regions.find((r) => r.region === kind) as T | undefined;
  const header = tree.regions[0] as HeaderNode;
  const meter = find<TokenNode>('token_meter');
  const found = find<FindingsNode>('findings');
  const counters = find<CountersNode>('counters');
  if (header.mode === 'inline') return [fit(row(header, meter, found, width), width)];
  const inline = found?.mode === 'inline' ? found : undefined;
  const lines = [headerLine(header, width)];
  if (meter !== undefined) lines.push(facts(meter.total.text, cacheText(meter), inline?.text, width));
  if (found !== undefined && inline === undefined) lines.push(findingsLine(found));
  if (counters !== undefined) lines.push(countersLine(counters, width));
  return lines.map((line) => fit(line, width));
}
