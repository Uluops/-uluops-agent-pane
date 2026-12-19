// The open pane's header, laid out as mockup q8d H (recorder spec §6.3, D183, D221): the 12×6 sprite
// at the left (D192's space; drawn from U20a-2, D328: the agent's archetype body, the bound theme's emblem,
// coloured by mood, §8.7), and beside it a column of rows: identity, the
// lead, the task, the counts, the action, the tally and the meter. Which rows exist is decided by the
// width, the state and the facts that have arrived, never by a value's width, so the band below starts
// on the same row while a live agent's numbers grow (Alex 2026-11-21: rows follow state). Below
// `H_FLOOR` the space goes and the header is `headLines` with the elapsed time on its first line.
//
// What draws beside the sprite is `BESIDE`, a constant here until a layout file can say it (D224, D87).
// `paint` draws every other region under the band, as it does today.
//
// The card (recorder spec §6.8, q9 D) shares the space: identity, state and task beside the sprite with
// `BESIDE`'s `card` regions, then the tally and the outcome under it, and the strip `paint` pins below.
import {
  count,
  DEFAULT_LABELS,
  specWord,
  type CountersNode,
  type FilesNode,
  type FindingsNode,
  type HeaderNode,
  type LookNode,
  type PaneTree,
  type RegionNode,
  type ReportNode,
  type TokenNode,
} from './apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { duration, DURATION_CELLS, fit, wrap } from './cells.js';
import { BODIES } from './shipped.js';
import { ICON_SIZE, iconSprite, sprite, type SpriteCell, type SpriteSize } from './sprite.js';
import {
  activityParts,
  BAR_FLOOR,
  bar,
  bodyLines,
  cacheRead,
  caption,
  countersFull,
  doing,
  findingsLines,
  GAP,
  headLines,
  fitLine,
  INDENT,
  join,
  leadText,
  ledgerLines,
  legendPart,
  marked,
  meterLines,
  modelPart,
  sourced,
  stated,
  STATE_RESERVE,
  tallyText,
  TITLE_FLOOR,
  verdictText,
  whole,
  who,
  type Look,
  type Part,
  type ReportView,
  type Surface,
} from './regions.js';
import { halfBlock, type Span, type SpanRole, type StyledLine } from './style.js';
import { COUNT_WORDS } from '@uluops/agent-pane-theme/words';

/** The tier H draws at. The open pane is always `focus` (`arrange.ts:100-101`); grid `focus` members share it. */
export const H_TIER = 'focus';
/** The tier q9 D's card draws at (§6.8). */
export const CARD_TIER = 'card';

/** The sprite's space (D192), where the sprite draws (U20a-2), and the gap after it. */
export const SPRITE_COLS = 12;
export const SPRITE_ROWS = 6;
/** Where the header's column starts: the space and two cells. Row 1's spans are shifted by it. */
export const COLUMN_AT = SPRITE_COLS + GAP.length;
/** The icon as authored (D331): 24 cells by 12 rows, drawn only in the open pane, and the column after it. */
const ICON_COLS = ICON_SIZE;
export const ICON_COLUMN_AT = ICON_COLS + GAP.length;

/** The regions drawn beside the sprite, by tier (recorder spec §6.7, D224). */
export const BESIDE: Readonly<Record<string, readonly RegionNode['region'][]>> = {
  focus: ['token_meter', 'counters'],
  card: ['token_meter', 'findings'],
};

/** Between the counts row's groups, and wider than the gap inside one, so `0.0s waited   FILES 3` reads
 *  as two groups. */
const GROUP = '   ';
/** The title's least width on row 1 before the version goes (§6.5). */
const TITLE_MIN = 3;
/** The ordinal `H_FLOOR` assumes: two digits. A view with a 100th agent of one definition has a wider one,
 *  which row 1 reserves from `Surface.ordinal` and the title gives way to. */
const ORDINAL_AT_FLOOR = ' #99';

/** The state cell's reserve, defined beside `headLines`, which reads it too (run #36). */
export { STATE_RESERVE };

/** H's least header width (recorder spec §6.3), derived from row 1's protected parts at their widest: the
 *  title's floor, a two-digit ordinal, the elapsed time's reserve and the state cell's, and the gaps. */
export const H_FLOOR = TITLE_MIN + cells(ORDINAL_AT_FLOOR) + GAP.length + DURATION_CELLS + GAP.length + STATE_RESERVE;

/** From this inside width the open pane draws a theme's icon at 24×24, its header's column beside it still at
 *  `H_FLOOR` (D331, amended 2026-12-16: derived from the open head, where 45 was the card's measure); narrower,
 *  the 12×12. A grid pane never draws the 24×24, so panes don't swap sizes as the grid resizes. */
export const ICON_BESIDE = ICON_COLUMN_AT + H_FLOOR;

/** The meter's widest count, `count()`'s form just under 999.95M, with the estimate's `~`. */
const WIDEST_COUNT = `~${count(999_949_999)}`;
const WIDEST_SEGMENTS: TokenNode['segments'] = ['uncached_input', 'cache_creation', 'output', 'thinking'].map((component) => ({
  component,
  value: 1,
  share: 0.25,
  text: count(999_949_999),
}));

/** The meter's row head: the caption and total, then the cache share, each part whole. The caption takes
 *  the accent; `cache read` is muted (§7.6); the ` · ` between is ink, as a tally's is. */
function meterHead(meter: TokenNode, width: number): StyledLine {
  const total = join([marked(meter.label, 'accent'), meter.total.text], ' ');
  if (!meter.available) return total;
  return whole([total, cacheRead(meter)], width, ' · ');
}

/** From this header width the meter's row also carries a 30-cell bar and the legend, one line (§6.3).
 *  Derived from the formatters: the head and every legend part at their widest, so a live legend that
 *  grows never moves the bar; one that outgrows it drops whole parts from its end. */
export const BAR_BESIDE =
  cells(`${DEFAULT_LABELS.token_meter} ${WIDEST_COUNT} · cache read 100%`) + GAP.length + BAR_FLOOR + GAP.length + cells(join(WIDEST_SEGMENTS.map(legendPart)).text);

/** The elapsed time of a life, or `—` for none (§6.4). */
export function elapsed(surface: Surface): string {
  const { life } = surface;
  return life === undefined ? '—' : duration(life.end - life.start);
}

/** The state cell on row 1: a themed word wider than the reserve gives way to the spec's own, and an age
 *  that would pass the reserve is dropped (§6.5). On the card the room is the column's (§6.8). */
function stateCell(header: HeaderNode, room = STATE_RESERVE): string {
  const { glyph, word, age, signal, stop } = header.status;
  const own = `${glyph} ${word.toUpperCase()}`;
  const shown = cells(own) <= room ? own : `${glyph} ${specWord(signal, stop).toUpperCase()}`;
  const aged = age === null ? shown : `${shown} ${age}`;
  return cells(aged) <= room ? aged : shown;
}

/** The sprite's six rows of twelve cells (§8.7, D328): the body of the agent's archetype (`default`'s when it has
 *  none, or none the package ships), the bound theme's emblem over it, the body's role by mood. A theme with an
 *  icon draws the icon instead, at 12×12 derived (D332), or at `ICON_SIZE` as authored, 24 cells by 12 rows,
 *  where the open pane has room (D331); the icon keeps its roles in every mood. Each cell's character is its
 *  halves' {@link halfBlock}, so an emblem's edge keeps both colours; the terminal writers re-read it at their
 *  depth (`cellChar`). */
export function spriteLines(header: HeaderNode, size: SpriteSize = SPRITE_COLS): StyledLine[] {
  if (header.icon !== null) {
    // One layer, so no half is an emblem's: two halves of one colour are the art's, not a fused edge (D330).
    return iconSprite(header.icon, size).cells.map((row) => paintedRow(row));
  }
  const body = (header.body !== null ? BODIES.get(header.body) : undefined) ?? BODIES.get('default') ?? [];
  const drawn = sprite(body, header.emblem, header.sprite.mood, header.sprite.second);
  // The body alone, to tell an emblem half from a body half: the bodies keep the emblem's window empty (studio A18),
  // so a half set in the sprite and empty in the body is the emblem's.
  const bare = sprite(body, null, header.sprite.mood, header.sprite.second);
  return drawn.cells.map((row, y) =>
    paintedRow(row, (x, top, bottom) => {
      const under = bare.cells[y]?.[x];
      if (top === null || bottom === null || under === undefined) return undefined;
      return under.top === null && under.bottom !== null ? 'top' : under.bottom === null && under.top !== null ? 'bottom' : undefined;
    }),
  );
}

/** One row of sprite cells as a styled line: each cell's {@link halfBlock}, and a `halves` mark on every set cell,
 *  with the emblem's side where `emblemHalf` names one (D330). */
function paintedRow(row: readonly SpriteCell[], emblemHalf?: (x: number, top: SpriteCell['top'], bottom: SpriteCell['bottom']) => 'top' | 'bottom' | undefined): StyledLine {
  let text = '';
  const spans: Span[] = [];
  row.forEach(({ top, bottom }, x) => {
    text += halfBlock(top, bottom);
    if (top === null && bottom === null) return;
    const emblem = emblemHalf?.(x, top, bottom);
    spans.push({ at: x, cells: 1, mark: { halves: emblem === undefined ? { top, bottom } : { top, bottom, emblem } } });
  });
  return { text, spans };
}

/** A column beside the sprite: each row prefixed by its row of the sprite (D192's space, six rows tall; the
 *  24×24 icon's twelve), the column starting two cells after the art on every row so the sprite never moves.
 *  A styled row's spans move with it. */
function besideSprite(column: readonly Part[], header: HeaderNode, size: SpriteSize = SPRITE_COLS): StyledLine[] {
  const art = spriteLines(header, size);
  const at = size + GAP.length;
  const lines: StyledLine[] = [];
  for (let row = 0; row < Math.max(art.length, column.length); row += 1) {
    const head = art[row] ?? { text: ' '.repeat(size), spans: [] };
    const line = column[row];
    // An empty row draws the sprite's row alone, with no padding after it (run #31).
    if (line === undefined || (typeof line === 'string' ? line : line.text) === '') lines.push(row < art.length ? head : marked('', 'accent'));
    else lines.push(join([head, ' '.repeat(Math.max(0, at - cells(head.text))), line], ''));
  }
  return lines;
}

/** The fewest cells a themed pane's harness name is cut to on row 1, its `…` included. Narrower, it is
 *  dropped; a name shorter than this is drawn when it fits whole (recorder spec D286, run #38). */
const NAME_MIN = 3;

/** Row 1, always one row (D286). The parts at the right are reserved at their widest, so the choices on the
 *  left read `W` and the parts' widths only, never the clock or a themed word. On a themed pane the harness's
 *  name gives way first: it is cut from the right and dropped below `NAME_MIN`. Then the title is cut to
 *  `TITLE_FLOOR` (or its own width) before the model goes, and to `TITLE_MIN` (or its own width) before the
 *  version goes (D285). The title and its
 *  `#N` take the accent; the harness's name, the version and the model are muted (recorder spec §7.6). */
function identity(header: HeaderNode, width: number, surface: Surface): StyledLine {
  const own = header.ordinal === null ? '' : ` #${header.ordinal}`;
  const ordinal = Math.max(cells(own), surface.ordinal === undefined || surface.ordinal === 0 ? 0 : surface.ordinal + 1);
  const left = width - GAP.length - DURATION_CELLS - GAP.length - STATE_RESERVE;
  const named = header.name !== header.title;
  const floor = Math.min(cells(header.title), TITLE_MIN);
  // Each part is the gap before it and its word, which alone takes the role.
  const after = (gap: string, word: string | null, role: SpanRole): StyledLine => (word === null ? join([]) : join([gap, marked(word, role)], ''));
  const version = after(GAP, header.version, 'muted');
  const model = modelPart(header, GAP);
  // The name takes what the whole title, the version and the model leave it, cut from the right as the
  // unthemed title is, its `…` taking no role (D286, Alex 2026-12-01).
  const spare = left - ordinal - cells(header.title) - GAP.length - cells(version.text) - cells(model.text);
  const name = named && spare >= Math.min(NAME_MIN, cells(header.name)) ? join([GAP, fitLine(marked(header.name, 'muted'), spare)], '') : join([]);
  // The title is cut to TITLE_FLOOR (or its own width) before the model goes, then to its floor before the
  // version goes, then gets what they leave (D285).
  const stamped = left - ordinal - cells(name.text) - cells(version.text) - cells(model.text) >= Math.min(cells(header.title), TITLE_FLOOR);
  const keeps = left - ordinal - cells(name.text) - cells(version.text) >= floor;
  const room = left - ordinal - cells(name.text) - (keeps ? cells(version.text) : 0) - (stamped ? cells(model.text) : 0);
  const number = after(' ', header.ordinal === null ? null : `#${header.ordinal}`, 'accent');
  const text = join([fitLine(marked(header.title, 'accent'), Math.max(floor, room)), number, name, ...(keeps ? [version] : []), ...(stamped ? [model] : [])], '');
  const status = stateCell(header);
  const right = `${elapsed(surface)}${GAP}${status}`;
  const at = width - cells(status);
  const top = stated(`${text.text}${' '.repeat(Math.max(GAP.length, width - cells(text.text) - cells(right)))}${right}`, at, status, header);
  return { text: top.text, spans: [...text.spans, ...top.spans] };
}

/** The counts row: calls and wait under the activity caption, then the files count under its own. Theme
 *  captions that don't fit are cut first, then drawn as the default captions, then the wait goes, then the
 *  activity caption; the counts themselves are never cut (§6.3). `files` says whether the files count is
 *  on the row, so the ledger under the band drops its own only where this one is drawn (§6.6). */
function countsRow(tree: PaneTree, look: Look, counters: CountersNode, ledger: FilesNode | undefined, width: number): { readonly line: StyledLine; readonly files: boolean } {
  const { calls, waited } = activityParts(counters);
  // A caption takes the accent, drawn to the cells it is given: a cut one ends in `…`, which `fitLine` leaves
  // unmarked (recorder spec §7.2; run #31). The counts are ink, and `tools` and `waited` muted.
  const drawn = (text: string, at = cells(text)): StyledLine => fitLine(marked(text, 'accent'), at);
  const row = (activity: StyledLine, files: StyledLine | null, wait: boolean) => {
    const head = join([...(activity.text === '' ? [] : [activity]), calls], ' ');
    const group = wait ? join([head, waited]) : head;
    const shown = ledger !== undefined && files !== null;
    return { line: join([group, ...(shown ? [join([files, String(ledger.count)], ' ')] : [])], GROUP), files: shown };
  };
  const fits = (r: { readonly line: StyledLine }) => cells(r.line.text) <= width;
  const activity = caption(tree, look, counters);
  const files = ledger === undefined ? null : caption(tree, look, ledger);
  // The cells each caption is drawn to. Cutting `fit`'s output again is the same as cutting the caption to
  // the narrower width, so stepping these down cuts as the captions once were cut, a cell at a time.
  let a = cells(activity);
  let f = files === null ? 0 : cells(files);
  const full = () => row(drawn(activity, a), files === null ? null : drawn(files, f), true);
  const first = full();
  if (fits(first)) return first;
  // Cut the wider theme caption a cell at a time, neither under three cells. A default caption is the
  // spec's word, never a theme value, so it is never cut: it is drawn whole or dropped.
  const themed = (text: string | null, label: string | undefined, at: number) => (text !== null && text !== label && at > TITLE_MIN ? at : 0);
  for (let r = first; !fits(r); r = full()) {
    const ac = themed(activity, counters.label, cells(drawn(activity, a).text));
    const fc = files === null ? 0 : themed(files, ledger?.label, cells(drawn(files, f).text));
    if (ac === 0 && fc === 0) break;
    if (ac >= fc) a = ac - 1;
    else f = fc - 1;
  }
  const cut = full();
  if (fits(cut)) return cut;
  // The default captions with the wait are not tried: they are at least as wide as theme captions cut to
  // three cells, which did not fit. So the wait goes, under the default captions, and then the activity
  // caption and, last, the files part, each whole.
  const label = ledger === undefined ? null : ledger.label;
  const bare = row(drawn(counters.label), label === null ? null : drawn(label), false);
  if (fits(bare)) return bare;
  const filed = ledger === undefined || label === null ? [] : [join([drawn(label), String(ledger.count)], ' ')];
  const line = whole([calls, ...filed], width, GROUP);
  return { line, files: filed.length > 0 && line.text !== calls.text && line.text !== '' };
}

/** The header's column and the space beside it, or `null` where the tier has no H. */
export interface OpenHead {
  readonly lines: readonly Part[];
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
  // The 24×24 icon on the open pane alone, where its column still holds `H_FLOOR` (D331).
  const size: SpriteSize = surface.open === true && header.icon !== null && surface.width >= ICON_BESIDE ? ICON_COLS : SPRITE_COLS;
  // The column starts two cells after the art, as `besideSprite` places it.
  const width = surface.width - (size + GAP.length);
  if (width < H_FLOOR) return { lines: headLines(header, surface.width, elapsed(surface)), beside: new Set(), barBeside: false, filesCounted: false };
  const regions = new Set(BESIDE[tree.tier] ?? []);
  const find = <T extends RegionNode>(kind: T['region']) => (regions.has(kind) ? (tree.regions.find((r) => r.region === kind) as T | undefined) : undefined);
  const counters = find<CountersNode>('counters');
  const meter = find<TokenNode>('token_meter');
  const ledger = tree.regions.find((r) => r.region === 'file_ledger') as FilesNode | undefined;
  const live = header.status.signal !== 'done';
  const said = leadText(header);
  const lead = said === null ? [] : [fitLine(said, width)];
  const task = header.task === null ? [] : [fit(header.task, width)];
  const counts = counters === undefined ? undefined : countsRow(tree, look, counters, ledger, width);
  const activity =
    counters === undefined || counts === undefined
      ? []
      : [
          counts.line,
          ...(live ? [doing(counters, width)] : []),
          // Whole or blank: the row is kept, so a tally that grows past the width moves nothing (D128).
          cells(tallyText(counters.tally).text) <= width ? tallyText(counters.tally) : '',
        ];
  const barBeside = meter !== undefined && meter.available && width >= BAR_BESIDE;
  const metered =
    meter === undefined
      ? []
      : [
          barBeside
            ? (() => {
                const head = meterHead(meter, width);
                const room = width - cells(head.text) - GAP.length - BAR_FLOOR - GAP.length;
                const legend = whole(meter.segments.filter((s) => s.value > 0).map(legendPart), room);
                return join([head, marked(bar(meter.segments, BAR_FLOOR), 'accent'), ...(legend.text === '' ? [] : [legend])]);
              })()
            : meterHead(meter, width),
        ];
  const column = [identity(header, width, surface), ...lead, ...task, ...activity, ...metered];
  const lines = besideSprite(column, header, size);
  return { lines, beside: new Set([...regions].filter((r) => tree.regions.some((n) => n.region === r))), barBeside, filesCounted: counts?.files === true };
}

/** The report rule (§6.6): `— REPORT — 9.1 kB · transcript · d0b24a59 —`. The id is never dropped: the
 *  label goes first, then the store, then the size (D183 (7)); a cut id reads as another report's. */
function reportRule(report: ReportNode, cap: string, width: number): StyledLine {
  const id = report.sha256_prefix ?? '—';
  const store = report.store ?? '—';
  // The dashes and `·` are muted and the caption accent (D254); the size, store and id are ink, an unknown
  // `—` in their place too (D258).
  const dash = marked('—', 'muted');
  const rule = (cap: string | null, facts: readonly string[]) =>
    join([dash, ...(cap === null ? [] : [marked(cap, 'accent'), dash]), ...facts.flatMap((fact, n) => (n === 0 ? [fact] : [marked('·', 'muted'), fact])), dash], ' ');
  const tries = [rule(cap, [report.size, store, id]), rule(null, [report.size, store, id]), rule(null, [report.size, id]), rule(null, [id])];
  return tries.find((line) => cells(line.text) <= width) ?? join([id]);
}

/** The tier whose full header draws beside the sprite with today's text header as its column (§8.7, Alex
 *  2026-12-16): the meter, findings, ledger and counters stay full under it, as before. */
export const STANDARD_TIER = 'standard';

/** `standard`'s header: the sprite, and beside it `headLines` in the column (title, version and state, the lead,
 *  the name, the task), the glyph left to rows and tiles. Narrower than the card's floor, the text header alone,
 *  so the state cell is never cut for the sprite. */
export function standardHead(header: HeaderNode, width: number): StyledLine[] {
  if (width < CARD_FLOOR) return headLines(header, width);
  const room = width - COLUMN_AT;
  return besideSprite(headLines({ ...header, glyph: null }, room).map((line) => fitLine(line, room)), header);
}

/** The words a look rule names a source by (D293). */
const SOURCE_WORDS = { user: 'your file', injected: 'injected', shipped: 'shipped' } as const;

/**
 * The open pane's last line (D293): `— LOOK — socrates · by profile · shipped —`, or with no theme bound
 * `— LOOK — default · no theme matched —`. Muted throughout. Narrow, the source goes first, then the rung, then
 * the caption; the theme id is never cut, since a cut id names another theme.
 */
export function lookRule(look: LookNode, width: number): StyledLine {
  const matched = look.rung !== null;
  const id = matched ? look.theme_id : 'default';
  const facts = matched
    ? [[id, `by ${look.rung}`, ...(look.source === null ? [] : [SOURCE_WORDS[look.source]])], [id, `by ${look.rung}`], [id]]
    : [[id, 'no theme matched'], [id]];
  const tries = [...facts.map((f) => `— LOOK — ${f.join(' · ')} —`), `— ${id} —`, id];
  return marked(tries.find((line) => cells(line) <= width) ?? id, 'muted');
}

/** The report once its agent has stopped (§6.6 done 5-7): the rule, the body under its label, then the
 *  theme's closing, so no theme text sits between the provenance and what it labels. With no report, the
 *  caption and `—`, and whatever body the shell read, labelled (D100). The body stays out of the tree:
 *  the shell reads it for the open pane only. */
export function reportPart(report: ReportNode, cap: string, voiced: boolean, look: Look, body: ReportView | undefined, width: number): Part[] {
  const lines = bodyLines(body, width);
  // With no report the `—` stands alone, an unknown, ink; the caption takes the accent.
  if (!report.ready) return [join([marked(cap, 'accent'), '—']), ...lines];
  // The closing is the theme's voice, its `—` with it, in the accent (D254).
  const closing = voiced && look.closing !== null ? [join([INDENT, marked(`— ${look.closing}`, 'accent')], '')] : [];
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
export function underBand(tree: PaneTree, surface: Surface, look: Look, open: OpenHead): Part[] {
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
    // Each caption takes the accent; the count, `reported`, `ready` and `pending` are ink (D253).
    const states = whole(
      [
        ...(found === undefined ? [] : [join([marked(cap(found), 'accent'), found.text], ' ')]),
        ...(report === undefined ? [] : [join([marked(cap(report), 'accent'), ready ? COUNT_WORDS.ready : COUNT_WORDS.pending], ' ')]),
      ],
      width,
      '   ',
    );
    // The shell reads a live pane's body only when it is stalled, so a body here is the stalled tail.
    const middle = !ready && body.length > 0 ? body : states.text === '' ? [] : [states];
    return [...files, ...activity, ...middle, ...metered];
  }
  const verdict = report === undefined ? null : verdictText(report);
  const reported = report === undefined ? [] : reportPart(report, cap(report), tree.voice, look, surface.report, width);
  return [...(verdict === null ? [] : [verdict]), ...(found === undefined ? [] : findingsLines(found, cap(found), width)), ...files, ...activity, ...reported, ...metered];
}

/** Text in two rows, broken by word, the second cut at its end with `…` when more is left (§6.8). */
function twoRows(text: string, width: number): string[] {
  const rows = wrap(text, width);
  return rows.length <= 2 ? rows : [rows[0] as string, fit(rows.slice(1).join(' '), width)];
}

/** The meter's line on a card: the total, then the cache share, each whole. `cache` is a unit word, muted
 *  (D253); the total and the share are ink. */
const meterRow = (meter: TokenNode, width: number): StyledLine =>
  whole([meter.total.text, join([marked('cache', 'muted'), meter.cache.text], ' ')], width);

/** The findings line on a card: the count, which carries the trust mark, whole or not at all; then each
 *  mark's count, most severe first, the least severe dropped first (Alex 2026-11-23, q9 D's tally). With no
 *  word beside it, a mark is the count: severities that share one (`▲` critical and high, `○` low, info and
 *  unrated) are summed, so `▲1 ▲1` can't read as one severity twice. Each mark takes the accent (D245); the
 *  count, its `+` and the brief are ink. */
function findingsRow(found: FindingsNode, width: number): Part {
  const marks = new Map<string, number>();
  for (const { glyph, count } of found.tally) marks.set(glyph, (marks.get(glyph) ?? 0) + count);
  const tally = [...marks].map(([glyph, count]) => join([marked(glyph, 'accent'), `${count}${found.cut ? '+' : ''}`], ''));
  for (let n = tally.length; n > 0; n -= 1) {
    const line = join([found.brief, join(tally.slice(0, n), ' ')]);
    if (cells(line.text) <= width) return line;
  }
  return cells(found.brief) <= width ? found.brief : '';
}

/** What the card says an agent came to, under the tally (§6.8, rows 7-8): the verdict with its source,
 *  else on `error` what went wrong, as the fact it is (D107; Alex 2026-11-23), else the action, else `—`.
 *  The verdict is the findings node's (D228): the card has no report region. The action's mark takes the
 *  accent (D245); the verdict, the error kind and `—` are ink. */
function outcome(header: HeaderNode, found: FindingsNode | undefined, counters: CountersNode, width: number): Part[] {
  const verdict = found === undefined ? null : sourced(found.verdict, found.source);
  if (verdict !== null) return twoRows(verdict, width);
  const failed = header.status.signal === 'error' ? header.status.error_kind : null;
  if (failed !== null) return twoRows(failed, width);
  return [counters.latest === null && counters.open_block === null ? '—' : doing(counters, width)];
}

/** The card's least inside width: the sprite's space and a column that holds the state cell at its widest,
 *  age included (`STATE_RESERVE`). The tier's own minimum is 34 (36 columns less the border), so a grid never
 *  draws under it; a narrower card is today's stacked form, as H is `headLines` below `H_FLOOR`. */
export const CARD_FLOOR = COLUMN_AT + STATE_RESERVE;

/** The card's lines above its strip, and where `paint` may cut them from. */
export interface CardHead {
  /** Each row plain or styled: the card's roles ride on its rows' spans (recorder spec §7.6, P-d2c). */
  readonly lines: readonly Part[];
  /** The rows never cut: the sprite's space and what is beside it. */
  readonly headed: number;
  /** The outcome's first row, kept when a short card cuts upward from the row above it. */
  readonly action: number | null;
}

/**
 * The card at `CARD_TIER` (recorder spec §6.8, q9 D): beside the sprite's space, the title and ordinal, the
 * state cell, the task in two rows and `BESIDE`'s `card` regions; under it the tally, whole or blank, then
 * the outcome. Every other region draws its line under the sprite in the layout's order. The strip is
 * `paint`'s, pinned below with blank rows above it. Null under `CARD_FLOOR`.
 */
export function cardHead(tree: PaneTree, header: HeaderNode, surface: Surface): CardHead | null {
  const { width } = surface;
  if (width < CARD_FLOOR) return null;
  const room = width - COLUMN_AT;
  const regions = new Set(BESIDE[CARD_TIER] ?? []);
  const found = tree.regions.find((r) => r.region === 'findings') as FindingsNode | undefined;
  const line = (region: RegionNode, w: number): Part | null =>
    region.region === 'token_meter' ? meterRow(region, w) : region.region === 'findings' ? findingsRow(region, w) : null;
  const status = stateCell(header, room);
  const task = header.task === null ? [] : twoRows(header.task, room);
  const column: Part[] = [
    who({ ...header, glyph: null }, room),
    stated(status, 0, status, header),
    task[0] ?? '',
    task[1] ?? '',
    ...tree.regions.filter((r) => regions.has(r.region)).map((r) => line(r, room) ?? ''),
  ];
  const lines: Part[] = besideSprite(column, header);
  const headed = lines.length;
  let action: number | null = null;
  for (const region of tree.regions) {
    if (regions.has(region.region) || region.region === 'header' || region.region === 'recorder') continue;
    if (region.region === 'counters') {
      const tally = tallyText(region.tally);
      lines.push(cells(tally.text) <= width ? tally : '');
      action = lines.length;
      lines.push(...outcome(header, found, region, width));
      continue;
    }
    const drawn = line(region, width);
    if (drawn !== null) lines.push(drawn);
  }
  return { lines, headed, action };
}
