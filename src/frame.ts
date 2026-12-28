// One frame: every stage, from facts to screen rows (pipeline §1). Pure, so the shell's only work is
// reading, timing and writing. A pane that fails to draw shows its title and `pane failed`, alone; it
// is past `fold`, so it isn't counted as skipped (spec §5.3).
import { applyLayout, titleOf, type Layout, type PaneTree, type RecorderNode } from './apply_layout.js';
import { arrange, listOrder, ordinals, spawnOrder, type Plan } from './arrange.js';
import { composeCanvas, inner, textOf, type Canvas, type PaintedPane, type Viewport } from './compose.js';
import { agentCounts, atEnd, derive, standingEnd, stoppedAt, type Signals } from './derive.js';
import type { AgentFacts, Facts } from './fold.js';
import type { Ui } from './interact.js';
import { paintPane, PLAIN_LOOK, rowColumns, rowHeading, type Look, type ReportView, type RowColumns } from './paint.js';
import { project, type PaneView, type ViewHealth } from './project.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { fit } from './cells.js';
import { keyLine, peakRate, scalePart, type KeyPart, type Scale, type StripSpan } from './recorder.js';
import { binding, type Candidate, type Theme } from './resolve.js';
import { paletteOf, type Palette } from './style.js';
import { viewLineSaid, type ViewNotice } from './view_line.js';
import { H_TIER } from './open_pane.js';
import { lifeOf, member, waveSpans, type Member } from './wave.js';

export interface Status {
  readonly session: string;
  readonly label: string;
  readonly replaying: boolean;
  readonly notices: readonly ViewNotice[];
  /** The notice slot's turn (D131). */
  readonly turn?: number;
  /** The main thread's open prompt, by age (D147). */
  readonly mainBlocked?: string | null;
  /** When the main thread last acted, in ms (`mainActivityAt`: a request, a call or a spool prompt, DB-39): a session end it works after no longer stands (spec 6.2). */
  readonly mainActive?: number | null;
  /** An agent ran and none of its files is there (`Ingest.agentsUnfound`): an empty grid says so, not `no subagents yet` (PC-7). */
  readonly agentsUnfound?: boolean;
  /** False where no key works, as in `preview`'s printed frame (D170). */
  readonly keys?: boolean;
  /** The view line's clock, its forms widest first, formatted by the shell from `now` (`clockForms`). Absent, none. */
  readonly clock?: readonly string[];
  /** Other listed sessions asking, on a dashboard (dashboard §3, §5.4): handed to `ViewState.elsewhere`. */
  readonly elsewhere?: number;
  /** The session's title, on a dashboard (§5.1 Identity): handed to `ViewState.title`. */
  readonly title?: string | null;
  /** A dashboard row's last known counts (§0): while replaying, the view line reads them, not a half-read fold's. */
  readonly known?: { readonly running: number; readonly finished: number } | null;
}

export interface Looks {
  readonly layout: Layout;
  readonly themes: readonly Candidate[];
  readonly archetypes: ReadonlyMap<unknown, Theme>;
}

interface Seen {
  readonly agent: AgentFacts;
  readonly signals: Signals;
  readonly view: PaneView;
}

export interface Frame {
  readonly plan: Plan;
  /** The frame as plain text, which is what reaches a terminal without colour. */
  readonly rows: readonly string[];
  /** The same frame as cells and their marks, for the painter to colour (U13b). */
  readonly canvas: Canvas;
  /** Each placed pane's line count, which `interact` clamps scroll by (D82). */
  readonly painted: ReadonlyMap<string, number>;
  /** The cursor as drawn: the asked-for pane if it is drawn, else the first, else none (D82). */
  readonly cursor: string | null;
  /** Every agent in the order a list reads, which an open pane walks (D173). */
  readonly order: readonly string[];
  /** The view line's notice when it was drawn whole, else null: what `h` may act on (`Surround.drew`). */
  readonly said: string | null;
}

/** A theme's captions and closing line, for `paint` (D156). A loaded theme passed the validator, so the
 *  shape is checked here only against a hand-built one: anything else reads as plain. `paint` uses them
 *  only where the tier carries voice, so `--plain` keeps the pane's own words (colour is not words, D251). */
export function lookOf(theme: Theme): Look {
  const voice = theme['voice'];
  if (voice === null || typeof voice !== 'object') return PLAIN_LOOK;
  const { labels, closing } = voice as { labels?: unknown; closing?: unknown };
  const words: Record<string, string> = {};
  if (labels !== null && typeof labels === 'object') {
    for (const [region, text] of Object.entries(labels)) if (typeof text === 'string') words[region] = text;
  }
  return { labels: words, closing: typeof closing === 'string' ? closing : null };
}

/** What a session with no subagents says, by whether it has ended; the short form where the long one would be cut. */
export const NO_AGENTS = {
  live: ['no subagents yet · each gets a pane here when the session starts one', 'no subagents yet'],
  unfound: ["subagents ran, but their files can't be found", 'subagent files not found'],
  ended: ['no subagents: this session started none', 'no subagents'],
} as const;

function noAgents(ended: boolean, unfound: boolean, room: number): string {
  const [long, short] = unfound ? NO_AGENTS.unfound : ended ? NO_AGENTS.ended : NO_AGENTS.live;
  return cells(long) <= room ? long : fit(short, Math.max(0, room));
}

/** The strips' key parts merged by glyph, so each glyph appears once whichever panes drew it (D214); a
 *  part with no glyph merges by its text. The spend scale's value is the frame's. */
export function gridKey(keyed: readonly (readonly KeyPart[])[], scale: Scale | undefined): KeyPart[] {
  const parts = new Map<string, KeyPart>();
  for (const part of keyed.flat()) {
    const at = part.glyph === '' ? `text:${part.text}` : part.glyph;
    if (!parts.has(at)) parts.set(at, part.glyph === '▇' && scale !== undefined ? scalePart(scale) : part);
  }
  return [...parts.values()];
}

export function frame(
  facts: Facts,
  health: ViewHealth,
  now: number,
  viewport: Viewport,
  ui: Ui,
  status: Status,
  looks: Looks,
  /** Bodies the shell read, by agent: only ever the open pane's (spec §7.1). */
  bodies: ReadonlyMap<string, ReportView> = new Map(),
): Frame {
  const seen = new Map<string, Seen>(
    [...facts.instances].map(([id, raw]) => {
      const agent = atEnd(raw, facts.ends);
      const signals = derive(agent, now);
      return [id, { agent, signals, view: project(agent, signals, health) }];
    }),
  );
  const of = (id: string) => seen.get(id) as Seen;
  const panes = spawnOrder(facts.instances).map((id) => ({ id, signal: of(id).signals.signal, finished_at: stoppedAt(of(id).agent.life) }));
  const plan = arrange(panes, { cols: viewport.cols, rows: viewport.rows - 1 }, ui, looks.layout.tiers);
  const rowTier = (looks.layout.tiers[0] as { id: string }).id;
  // One binding per agent per frame (run #51): the strip's columns, the trees and the painter all read it.
  const bindings = new Map<string, ReturnType<typeof binding>>();
  const boundOf = (id: string) => {
    const known = bindings.get(id);
    if (known !== undefined) return known;
    const made = binding(of(id).agent.identity, looks.themes, looks.archetypes);
    bindings.set(id, made);
    return made;
  };
  const numbers = ordinals(facts.instances, (id) => {
    const { name } = of(id).agent.identity;
    try {
      return titleOf(boundOf(id).theme, name);
    } catch {
      return String(name); // Its pane says `pane failed`, with this name.
    }
  });
  const treeOf = (id: string, tier: string) => {
    const { view } = of(id);
    const { theme, ...bound } = boundOf(id);
    return applyLayout(looks.layout, view, theme, { tier, ordinal: numbers.get(id) ?? null, second: Math.floor(now / 1000), bound });
  };
  // D180: a strip's columns are measured over every agent in the view, so they hold still as the strip changes.
  const columns: RowColumns | undefined = plan.placements.some((p) => p.tier === rowTier)
    ? rowColumns([...seen.keys()].flatMap((id) => {
        try {
          return [treeOf(id, rowTier)];
        } catch {
          return [];
        }
      }))
    : undefined;
  // The wave clock (recorder spec §5.1): over every agent, not only the placed ones, so a wave's span
  // holds still when a pane scrolls off. Each member is tried alone, as `rowColumns` tries each tree.
  const members: Member[] = [...seen].flatMap(([id, { view, signals }]) => {
    try {
      const raw = (facts.instances.get(id) as AgentFacts).life;
      const end = member(view, signals, raw, facts.ends);
      return end === null ? [] : [{ id, born: end.born, end: end.end ?? now, held: end.end === null }];
    } catch {
      return [];
    }
  });
  const waves = waveSpans(members);
  // A `focus` pane's own life (recorder spec §6.4, D222): the header's elapsed time, and the open pane's
  // band span, one value so the two cannot disagree. A grid member's ends by D212's stalled clause too.
  const lifeSpan = (id: string, grid: boolean): StripSpan | null => {
    const { agent, signals, view } = of(id);
    const own = lifeOf(agent.life, signals, view.recorder?.open ?? null, grid);
    return own === null ? null : { start: own.start, end: own.end ?? now, live: own.end === null, held: own.end === null };
  };
  // Each placed pane's tree once, its life at `focus`, and its band's span: the open pane's own life
  // (D190), a grid pane's wave.
  const trees = plan.placements.map((placement): { tree: PaneTree; band: RecorderNode | null; span: StripSpan | null; life: StripSpan | null } | null => {
    try {
      const tree = treeOf(placement.id, placement.tier);
      const open = placement.scroll !== undefined;
      const life = placement.tier === H_TIER ? lifeSpan(placement.id, !open) : null;
      const band = (tree.regions.find((r) => r.region === 'recorder') as RecorderNode | undefined) ?? null;
      if (band === null) return { tree, band, span: null, life };
      if (open) return { tree, band, span: life, life };
      return { tree, band, span: waves.get(placement.id) ?? null, life };
    } catch {
      return null;
    }
  });
  // Row 1 reserves the widest ordinal in the view, since a late name can change a pane's own (§6.5).
  const ordinal = Math.max(0, ...[...numbers.values()].map((n) => (n === null ? 0 : cells(`#${n}`))));
  // One spend scale for every pane that draws spend (§5.3): the band and the `line` strips, not tiles
  // (`peakRate` says 0 for them). Each pane is tried alone.
  let scale: Scale | undefined;
  plan.placements.forEach((placement, k) => {
    const entry = trees[k];
    if (entry === undefined || entry === null || entry.band === null || entry.span === null) return;
    try {
      const top = peakRate(entry.band, entry.span, inner(placement).width);
      if (top > 0 && (scale === undefined || top > scale.top)) scale = { top, estimated: entry.band.estimated };
      // AUDIT-OK(no_empty_catch): A pane whose band throws adds nothing to the scale; it paints, or fails, on its own below.
    } catch {}
  });
  // Each theme's palette once per frame (D248), in a map local to this call: a module cache would be
  // memory a stage may not keep. `paletteOf` runs inside the pane's `try`, so a throw there is that
  // pane's `pane failed`, never an unthemed look that can't be told from a drop.
  const palettes = new Map<Theme, Palette | null>();
  const paletteFor = (theme: Theme): Palette | null => {
    const known = palettes.get(theme);
    if (known !== undefined) return known;
    const made = paletteOf(theme);
    palettes.set(theme, made);
    return made;
  };
  const keyed: (readonly KeyPart[])[] = [];
  const placed: PaintedPane[] = plan.placements.map((placement, k) => {
    try {
      const { theme } = boundOf(placement.id);
      const entry = trees[k];
      if (entry === undefined || entry === null) throw new Error('this pane has no layout tree');
      const { tree, span, life } = entry;
      const body = bodies.get(placement.id);
      const space = placement.tier === rowTier && columns !== undefined ? { ...inner(placement), columns } : inner(placement);
      const banded = span === null ? {} : { span, ...(scale === undefined ? {} : { scale }) };
      const lived = placement.tier !== H_TIER ? {} : { ordinal, ...(life === null ? {} : { life }), ...(placement.scroll !== undefined ? { open: true } : {}) };
      const { lines, bottom, key } = paintPane(tree, { ...space, ...banded, ...lived, ...(body === undefined ? {} : { report: body }) }, lookOf(theme));
      if (key !== undefined) keyed.push(key);
      // D235, D238: only the open pane stands on its ground, and only a dark theme's, on a `theme` surface.
      // Every other pane, row and grid member stands on the terminal's.
      const palette = paletteFor(theme);
      const grounded = placement.scroll !== undefined && tree.surface === 'theme' && palette !== null && !palette.light;
      return { ...placement, lines: lines.map((l) => l.text), spans: lines.map((l) => l.spans), paint: { palette, grounded }, ...(bottom === undefined ? {} : { bottom }) };
    } catch {
      const name = of(placement.id).agent.identity['name'];
      return { ...placement, lines: [`${typeof name === 'string' ? name : 'Agent'}  pane failed`] };
    }
  });
  if (plan.heading !== undefined && columns !== undefined) {
    // No id is ever the cursor's, so the heading takes the strip's two-cell indent and never its mark. It
    // carries no paint, so its muted words are the grey (recorder spec §7.5).
    const heading = rowHeading(columns, viewport.cols - 2);
    placed.push({ id: '', tier: 'heading', x: 0, y: plan.heading, w: viewport.cols, h: 1, lines: [heading.text], spans: [heading.spans] });
  }
  // The grid's key (recorder spec §5.4): the strips' parts merged by glyph, the scale's value the frame's.
  // It takes the first row nothing covers; with none, `?` lays it over the grid's top row, where the
  // top panes' upper borders are, so the bottom panes' axes stay. A throw costs the key, never the frame.
  let hinted = false;
  try {
    const text = keyLine(gridKey(keyed, scale), viewport.cols - 2);
    if (text !== '') {
      const covered = (y: number) => y === plan.heading || plan.placements.some((p) => y >= p.y && y < p.y + p.h);
      const free = Array.from({ length: Math.max(0, viewport.rows - 1) }, (_, y) => y).find((y) => !covered(y));
      const top = Math.min(...plan.placements.map((p) => p.y));
      const y = free ?? (ui.key === true ? top : undefined);
      hinted = free === undefined;
      const line = text + ' '.repeat(Math.max(0, viewport.cols - 2 - cells(text)));
      if (y !== undefined) placed.push({ id: '', tier: 'key', x: 0, y, w: viewport.cols, h: 1, lines: [line] });
    }
  } catch {
    hinted = false;
  }
  const gone = standingEnd(facts, status.mainActive ?? null);
  // No subagents, read to the end: say so, or the screen is blank under its line (PC-5).
  if (facts.instances.size === 0 && !status.replaying) {
    const text = noAgents(gone !== null, status.agentsUnfound === true, viewport.cols - 2);
    if (viewport.rows > 1) placed.push({ id: '', tier: 'empty', x: 0, y: viewport.rows > 3 ? 1 : 0, w: viewport.cols, h: 1, lines: [text] });
  }
  const counts = status.replaying && status.known !== undefined && status.known !== null ? status.known : agentCounts(facts);
  const notices = [...status.notices, ...(gone === null ? [] : [{ kind: 'ended', text: `session ended: ${gone.reason}` }])];
  const { line, said } = viewLineSaid(
    {
      session: status.session,
      label: status.label,
      running: counts.running,
      finished: counts.finished,
      hidden: plan.overflow,
      replaying: status.replaying,
      notices,
      turn: status.turn ?? 0,
      mainBlocked: status.mainBlocked ?? null,
      elsewhere: status.elsewhere ?? 0,
      title: status.title ?? null,
      keys: status.keys ?? true,
      keyHint: hinted,
      ...(status.clock === undefined ? {} : { clock: status.clock }),
    },
    viewport.cols,
  );
  const drawn = plan.placements.map((p) => p.id);
  // Until a key moves it, on a pane that asks: that is what a person entering a session came for (ship run #84).
  const asking = drawn.find((id) => of(id).signals.signal === 'blocked');
  const cursor = ui.cursor !== undefined && ui.cursor !== null && drawn.includes(ui.cursor) ? ui.cursor : (asking ?? drawn[0] ?? null);
  const canvas = composeCanvas(placed, line, viewport, cursor);
  return {
    plan,
    rows: textOf(canvas),
    canvas,
    painted: new Map(placed.filter(({ id }) => id !== '').map(({ id, lines }) => [id, lines.length])),
    cursor,
    order: listOrder(panes),
    said: viewport.rows > 0 ? said : null,
  };
}
