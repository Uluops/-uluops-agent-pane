// The open pane's header, laid out as mockup q8d H (recorder spec §6.3, D183, D221): the 12×6 sprite
// space at the left with the glyph in its corner (D192), and beside it a column of rows: identity, the
// lead, the task, the counts, the action, the tally and the meter. Which rows exist is decided by the
// width, the state and the facts that have arrived, never by a value's width, so the band below starts
// on the same row while a live agent's numbers grow (Alex 2026-11-21: rows follow state). Below
// `H_FLOOR` the space goes and the header is `headLines` with the elapsed time on its first line.
//
// What draws beside the sprite is `BESIDE`, a constant here until a layout file can say it (D224, D87).
// `paint` draws every other region under the band, as it does today.
import {
  count,
  DEFAULT_LABELS,
  SPEC_STATES,
  specWord,
  type CountersNode,
  type FilesNode,
  type FindingsNode,
  type HeaderNode,
  type PaneTree,
  type RegionNode,
  type ReportNode,
  type TokenNode,
} from './apply_layout.js';
import { cells, duration, DURATION_CELLS, fit, fitTail } from './cells.js';
import {
  BAR_FLOOR,
  bar,
  bodyLines,
  caption,
  countersFull,
  doing,
  findingsLines,
  GAP,
  headLines,
  INDENT,
  leadText,
  ledgerLines,
  legendPart,
  meterLines,
  stated,
  tallyText,
  verdictText,
  whole,
  type Look,
  type ReportView,
  type Surface,
} from './regions.js';
import type { StyledLine } from './style.js';
import { COUNT_WORDS } from './words.js';

/** The tier H draws at. The open pane is always `focus` (`arrange.ts:100-101`); grid `focus` members share it. */
export const H_TIER = 'focus';

/** The sprite's space, kept before U20 with the glyph in its corner (D192), and the gap after it. */
export const SPRITE_COLS = 12;
export const SPRITE_ROWS = 6;
/** Where the header's column starts: the space and two cells. Row 1's spans are shifted by it. */
export const COLUMN_AT = SPRITE_COLS + GAP.length;

/** The regions drawn beside the sprite, by tier (recorder spec §6.7, D224). P-c2b adds `card`. */
export const BESIDE: Readonly<Record<string, readonly RegionNode['region'][]>> = {
  focus: ['token_meter', 'counters'],
};

/** Between the counts row's groups, and wider than the gap inside one, so `0.0s waited   FILES 3` reads
 *  as two groups. */
const GROUP = '   ';
/** The title's least width on row 1 before the version goes (§6.5). */
const TITLE_MIN = 3;
/** The widest age `age()` gives a state cell that row 1 reserves (§6.5). A wider one is dropped. */
const AGE_RESERVED = '23h';
/** The ordinal `H_FLOOR` assumes: two digits. A view with a 100th agent of one definition has a wider one,
 *  which row 1 reserves from `Surface.ordinal` and the title gives way to. */
const ORDINAL_AT_FLOOR = ' #99';

/** The state cell's reserve: the widest spec-owned cell, upper-cased as the header draws it, with a `23h` age. */
export const STATE_RESERVE = Math.max(...SPEC_STATES.map(({ glyph, word }) => cells(`${glyph} ${word.toUpperCase()} ${AGE_RESERVED}`)));

/** H's least header width (recorder spec §6.3), derived from row 1's protected parts at their widest: the
 *  title's floor, a two-digit ordinal, the elapsed time's reserve and the state cell's, and the gaps. */
export const H_FLOOR = TITLE_MIN + cells(ORDINAL_AT_FLOOR) + GAP.length + DURATION_CELLS + GAP.length + STATE_RESERVE;

/** The meter's widest count, `count()`'s form just under 999.95M, with the estimate's `~`. */
const WIDEST_COUNT = `~${count(999_949_999)}`;
const WIDEST_SEGMENTS: TokenNode['segments'] = ['uncached_input', 'cache_creation', 'output', 'thinking'].map((component) => ({
  component,
  value: 1,
  share: 0.25,
  text: count(999_949_999),
}));

/** The meter's row head: the caption and total, then the cache share, each part whole. */
function meterHead(meter: TokenNode, width: number): string {
  if (!meter.available) return `${meter.label} ${meter.total.text}`;
  return whole([`${meter.label} ${meter.total.text}`, `cache read ${meter.cache.text}`], width, ' · ');
}

/** From this header width the meter's row also carries a 30-cell bar and the legend, one line (§6.3).
 *  Derived from the formatters: the head and every legend part at their widest, so a live legend that
 *  grows never moves the bar; one that outgrows it drops whole parts from its end. */
export const BAR_BESIDE =
  cells(`${DEFAULT_LABELS.token_meter} ${WIDEST_COUNT} · cache read 100%`) + GAP.length + BAR_FLOOR + GAP.length + cells(WIDEST_SEGMENTS.map(legendPart).join(GAP));

/** The elapsed time of a life, or `—` for none (§6.4). */
export function elapsed(surface: Surface): string {
  const { life } = surface;
  return life === undefined ? '—' : duration(life.end - life.start);
}

/** The state cell on row 1: a themed word wider than the reserve gives way to the spec's own, and an age
 *  that would pass the reserve is dropped (§6.5). */
function stateCell(header: HeaderNode): string {
  const { glyph, word, age, signal, stop } = header.status;
  const own = `${glyph} ${word.toUpperCase()}`;
  const shown = cells(own) <= STATE_RESERVE ? own : `${glyph} ${specWord(signal, stop).toUpperCase()}`;
  const aged = age === null ? shown : `${shown} ${age}`;
  return cells(aged) <= STATE_RESERVE ? aged : shown;
}

/** Row 1, and row 1a when the harness name moves there (§6.5). The parts at the right are reserved at
 *  their widest, so the choices on the left read `W` and the name's width only, never the clock or a
 *  themed word. */
function identity(header: HeaderNode, width: number, surface: Surface): (string | StyledLine)[] {
  const own = header.ordinal === null ? '' : ` #${header.ordinal}`;
  const ordinal = Math.max(cells(own), surface.ordinal === undefined || surface.ordinal === 0 ? 0 : surface.ordinal + 1);
  const left = width - GAP.length - DURATION_CELLS - GAP.length - STATE_RESERVE;
  const named = header.name !== header.title;
  const floor = Math.min(cells(header.title), TITLE_MIN);
  const beside = named && floor + ordinal + GAP.length + cells(header.name) <= left;
  const name = named && beside ? `${GAP}${header.name}` : '';
  const version = header.version === null ? '' : `${GAP}${header.version}`;
  // The title is cut to its floor before the version goes, then gets what the version leaves.
  const keeps = left - ordinal - cells(name) - cells(version) >= floor;
  const room = left - ordinal - cells(name) - (keeps ? cells(version) : 0);
  const text = `${fit(header.title, Math.max(floor, room))}${own}${name}${keeps ? version : ''}`;
  const status = stateCell(header);
  const right = `${elapsed(surface)}${GAP}${status}`;
  const at = width - cells(status);
  const top = stated(`${text}${' '.repeat(Math.max(GAP.length, width - cells(text) - cells(right)))}${right}`, at, status, header);
  if (!named || beside) return [top];
  // Row 1a: flush right in `W` less the state cell's reserve and its gap, so no character of the name can
  // reach the state cell's columns, whatever it holds (D232). Cut from the left: its end tells definitions apart.
  const room1a = width - STATE_RESERVE - GAP.length;
  const tail = fitTail(header.name, room1a);
  return [top, ' '.repeat(Math.max(0, room1a - cells(tail))) + tail];
}

/** The counts row: calls and wait under the activity caption, then the files count under its own. Theme
 *  captions that don't fit are cut first, then drawn as the default captions, then the wait goes, then the
 *  activity caption; the counts themselves are never cut (§6.3). `files` says whether the files count is
 *  on the row, so the ledger under the band drops its own only where this one is drawn (§6.6). */
function countsRow(tree: PaneTree, look: Look, counters: CountersNode, ledger: FilesNode | undefined, width: number): { readonly text: string; readonly files: boolean } {
  const mark = counters.tally.estimated ? '~' : '';
  const calls = `${mark}${counters.tally.tool_calls} ${COUNT_WORDS.tools}`;
  const waited = `${counters.waited_text} ${COUNT_WORDS.waited}`;
  const row = (activity: string, files: string | null, wait: boolean) => ({
    text: [[activity, calls].filter((part) => part !== '').join(' ') + (wait ? `${GAP}${waited}` : ''), ...(ledger === undefined || files === null ? [] : [`${files} ${ledger.count}`])].join(GROUP),
    files: ledger !== undefined && files !== null,
  });
  let activity = caption(tree, look, counters);
  let files = ledger === undefined ? null : caption(tree, look, ledger);
  if (cells(row(activity, files, true).text) <= width) return row(activity, files, true);
  // Cut the wider theme caption a cell at a time, neither under three cells. A default caption is the
  // spec's word, never a theme value, so it is never cut: it is drawn whole or dropped.
  const themed = (text: string | null, plain: string | undefined) => text !== null && text !== plain && cells(text) > TITLE_MIN;
  while (cells(row(activity, files, true).text) > width) {
    const a = themed(activity, counters.label) ? cells(activity) : 0;
    const f = themed(files, ledger?.label) ? cells(files as string) : 0;
    if (a === 0 && f === 0) break;
    if (a >= f) activity = fit(activity, a - 1);
    else files = fit(files as string, f - 1);
  }
  if (cells(row(activity, files, true).text) <= width) return row(activity, files, true);
  // The default captions with the wait are not tried: they are at least as wide as theme captions cut to
  // three cells, which did not fit. So the wait goes, under the default captions, and then the activity
  // caption and, last, the files part, each whole.
  const plain = ledger === undefined ? null : ledger.label;
  const bare = row(counters.label, plain, false);
  if (cells(bare.text) <= width) return bare;
  const counted = ledger === undefined || plain === null ? [] : [`${plain} ${ledger.count}`];
  const text = whole([calls, ...counted], width, GROUP);
  return { text, files: counted.length > 0 && text !== calls && text !== '' };
}

/** The header's column and the space beside it, or `null` where the tier has no H. */
export interface OpenHead {
  readonly lines: readonly (string | StyledLine)[];
  /** The regions drawn here, which `paint` does not draw again under the band. */
  readonly beside: ReadonlySet<RegionNode['region']>;
  /** The meter's bar and legend are on its row here, so nothing of the meter draws under the band. */
  readonly barBeside: boolean;
  /** The counts row drew the files count, so the ledger under the band draws its rows without it. */
  readonly filesCounted: boolean;
}

/**
 * The open pane's header at `H_TIER` (§6.3): the rows of the header's column, each prefixed by its row of
 * the sprite's space, the space kept six rows tall. Below `H_FLOOR`, `headLines` with the elapsed time,
 * and nothing beside.
 */
export function openHead(tree: PaneTree, header: HeaderNode, surface: Surface, look: Look): OpenHead {
  const width = surface.width - COLUMN_AT;
  if (width < H_FLOOR) return { lines: headLines(header, surface.width, elapsed(surface)), beside: new Set(), barBeside: false, filesCounted: false };
  const regions = new Set(BESIDE[tree.tier] ?? []);
  const find = <T extends RegionNode>(kind: T['region']) => (regions.has(kind) ? (tree.regions.find((r) => r.region === kind) as T | undefined) : undefined);
  const counters = find<CountersNode>('counters');
  const meter = find<TokenNode>('token_meter');
  const ledger = tree.regions.find((r) => r.region === 'file_ledger') as FilesNode | undefined;
  const live = header.status.signal !== 'done';
  const said = leadText(header);
  const lead = said === null ? [] : [fit(said, width)];
  const task = header.task === null ? [] : [fit(header.task, width)];
  const counts = counters === undefined ? undefined : countsRow(tree, look, counters, ledger, width);
  const activity =
    counters === undefined || counts === undefined
      ? []
      : [
          counts.text,
          ...(live ? [doing(counters, width)] : []),
          // Whole or blank: the row is kept, so a tally that grows past the width moves nothing (D128).
          cells(tallyText(counters.tally)) <= width ? tallyText(counters.tally) : '',
        ];
  const barBeside = meter !== undefined && meter.available && width >= BAR_BESIDE;
  const metered =
    meter === undefined
      ? []
      : [
          barBeside
            ? (() => {
                const head = meterHead(meter, width);
                const room = width - cells(head) - GAP.length - BAR_FLOOR - GAP.length;
                const legend = whole(meter.segments.filter((s) => s.value > 0).map(legendPart), room);
                return `${head}${GAP}${bar(meter.segments, BAR_FLOOR)}${legend === '' ? '' : `${GAP}${legend}`}`;
              })()
            : meterHead(meter, width),
        ];
  const column = [...identity(header, width, surface), ...lead, ...task, ...activity, ...metered];
  const lines: (string | StyledLine)[] = [];
  for (let row = 0; row < Math.max(SPRITE_ROWS, column.length); row += 1) {
    const corner = row === 0 && header.glyph !== null ? header.glyph : '';
    const prefix = corner + ' '.repeat(Math.max(0, COLUMN_AT - cells(corner)));
    const line = column[row];
    if (line === undefined) lines.push(corner);
    else if (typeof line === 'string') lines.push(line === '' ? corner : `${prefix}${line}`);
    else lines.push({ text: `${prefix}${line.text}`, spans: line.spans.map((span) => ({ ...span, at: span.at + COLUMN_AT })) });
  }
  return { lines, beside: new Set([...regions].filter((r) => tree.regions.some((n) => n.region === r))), barBeside, filesCounted: counts?.files === true };
}

/** The report rule (§6.6): `— REPORT — 9.1 kB · transcript · d0b24a59 —`. The id is never dropped: the
 *  label goes first, then the store, then the size (D183 (7)); a cut id reads as another report's. */
function reportRule(report: ReportNode, cap: string, width: number): string {
  const id = report.sha256_prefix ?? '—';
  const store = report.store ?? '—';
  const tries = [`— ${cap} — ${report.size} · ${store} · ${id} —`, `— ${report.size} · ${store} · ${id} —`, `— ${report.size} · ${id} —`, `— ${id} —`];
  return tries.find((text) => cells(text) <= width) ?? id;
}

/** The report once its agent has stopped (§6.6 done 5-7): the rule, the body under its label, then the
 *  theme's closing, so no theme text sits between the provenance and what it labels. With no report, the
 *  caption and `—`, and whatever body the shell read, labelled (D100). The body stays out of the tree:
 *  the shell reads it for the open pane only. */
export function reportPart(report: ReportNode, cap: string, voiced: boolean, look: Look, body: ReportView | undefined, width: number): string[] {
  const lines = bodyLines(body, width);
  if (!report.ready) return [`${cap}${GAP}—`, ...lines];
  const closing = voiced && look.closing !== null ? [`${INDENT}— ${look.closing}`] : [];
  return [reportRule(report, cap, width), ...lines, ...closing];
}

/**
 * Under the band, by state (recorder spec §6.6, D223), for the open pane and any `focus` pane: the regions
 * `BESIDE` did not draw, in an order the state decides, since the layout's one order cannot say both.
 * Done reads the stop, not the state cell, so an agent that errored after its stop still shows its verdict.
 * Live: the ledger's rows, then the stalled tail where no report is ready (D100), else the findings and
 * the report as one-line states, then the meter's bar and legend where they are not beside. Done: the
 * verdict with its source, the findings, the ledger's rows, the report rule, the body under its label and,
 * last, the theme's closing, so no theme text sits between the provenance and what it labels.
 */
export function underBand(tree: PaneTree, surface: Surface, look: Look, open: OpenHead): (string | StyledLine)[] {
  const { width } = surface;
  const find = <T extends RegionNode>(kind: T['region']) => (open.beside.has(kind) ? undefined : (tree.regions.find((r) => r.region === kind) as T | undefined));
  const header = tree.regions[0] as HeaderNode;
  const counters = find<CountersNode>('counters');
  const found = find<FindingsNode>('findings');
  const ledger = find<FilesNode>('file_ledger');
  const report = find<ReportNode>('report');
  const meter = tree.regions.find((r) => r.region === 'token_meter') as TokenNode | undefined;
  const cap = (region: RegionNode & { readonly label: string }) => caption(tree, look, region);
  // Below `H_FLOOR` nothing is beside, and the counters draw here in today's form, after the ledger as today.
  const activity = counters === undefined ? [] : countersFull(counters, cap(counters), width);
  const files = ledger === undefined ? [] : ledgerLines(ledger, cap(ledger), width, open.filesCounted);
  // Beside, the meter's row carries its head; the bar and legend draw here until `BAR_BESIDE`.
  const metered =
    meter === undefined || meter.mode !== 'full' ? [] : open.beside.has('token_meter') ? (open.barBeside ? [] : meterLines(meter, cap(meter), width).slice(1)) : meterLines(meter, cap(meter), width);
  const body = bodyLines(surface.report, width);
  if (header.status.stop === null) {
    const ready = report?.ready === true;
    const states = whole(
      [...(found === undefined ? [] : [`${cap(found)} ${found.text}`]), ...(report === undefined ? [] : [`${cap(report)} ${ready ? COUNT_WORDS.ready : COUNT_WORDS.pending}`])],
      width,
      '   ',
    );
    // The shell reads a live pane's body only when it is stalled, so a body here is the stalled tail.
    const middle = !ready && body.length > 0 ? body : states === '' ? [] : [states];
    return [...files, ...activity, ...middle, ...metered];
  }
  const verdict = report === undefined ? null : verdictText(report);
  const reported = report === undefined ? [] : reportPart(report, cap(report), tree.voice, look, surface.report, width);
  return [...(verdict === null ? [] : [verdict]), ...(found === undefined ? [] : findingsLines(found, cap(found), width)), ...files, ...activity, ...reported, ...metered];
}
