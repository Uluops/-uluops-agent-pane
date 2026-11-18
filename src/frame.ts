// One frame: every stage, from facts to screen rows (pipeline §1). Pure, so the shell's only work is
// reading, timing and writing. A pane that fails to draw shows its title and `pane failed`, alone; it
// is past `fold`, so it isn't counted as skipped (spec §5.3).
import { applyLayout, type Layout } from './apply_layout.js';
import { arrange, listOrder, ordinals, spawnOrder, type Plan } from './arrange.js';
import { composeCanvas, inner, textOf, type Canvas, type PaintedPane, type Viewport } from './compose.js';
import { atEnd, derive, finished, standingEnd, stoppedAt, type Signals } from './derive.js';
import type { AgentFacts, Facts } from './fold.js';
import type { Ui } from './interact.js';
import { paintStyled, PLAIN_LOOK, rowColumns, rowHeading, type Look, type ReportView, type RowColumns } from './paint.js';
import { project, type PaneView, type ViewHealth } from './project.js';
import { resolve, type Candidate, type Theme } from './resolve.js';
import { viewLine, type ViewNotice } from './view_line.js';

export interface Status {
  readonly session: string;
  readonly label: string;
  readonly replaying: boolean;
  readonly notices: readonly ViewNotice[];
  /** The notice slot's turn (D131). */
  readonly turn?: number;
  /** The main thread's open prompt, by age (D147). */
  readonly mainBlocked?: string | null;
  /** False where no key works, as in `preview`'s printed frame (D170). */
  readonly keys?: boolean;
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
}

/** A theme's captions and closing line, for `paint` (D156). A loaded theme passed the validator, so the
 *  shape is checked here only against a hand-built one: anything else reads as plain. `paint` uses them
 *  only where the tier carries voice, so `--plain` stays plain. */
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
      const agent = atEnd(raw, facts.ended);
      const signals = derive(agent, now);
      return [id, { agent, signals, view: project(agent, signals, health) }];
    }),
  );
  const of = (id: string) => seen.get(id) as Seen;
  const panes = spawnOrder(facts.instances).map((id) => ({ id, signal: of(id).signals.signal, finished_at: stoppedAt(of(id).agent.life) }));
  const plan = arrange(panes, { cols: viewport.cols, rows: viewport.rows - 1 }, ui, looks.layout.tiers);
  const numbers = ordinals(facts.instances);
  const rowTier = (looks.layout.tiers[0] as { id: string }).id;
  const treeOf = (id: string, tier: string) => {
    const { agent, view } = of(id);
    return applyLayout(looks.layout, view, resolve(agent.identity, looks.themes, looks.archetypes), { tier, ordinal: numbers.get(id) ?? null });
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
  const placed: PaintedPane[] = plan.placements.map((placement) => {
    const { agent } = of(placement.id);
    try {
      const theme = resolve(agent.identity, looks.themes, looks.archetypes);
      const tree = treeOf(placement.id, placement.tier);
      const body = bodies.get(placement.id);
      const space = placement.tier === rowTier && columns !== undefined ? { ...inner(placement), columns } : inner(placement);
      // The band's span goes to the open pane only, the placement that scrolls (recorder spec §4, D190).
      const band = placement.scroll !== undefined ? of(placement.id).view.recorder : null;
      const span = band === null ? {} : { span: { start: band.born, end: band.stop ?? now, live: band.stop === null } };
      const lines = paintStyled(tree, { ...space, ...span, ...(body === undefined ? {} : { report: body }) }, lookOf(theme));
      return { ...placement, lines: lines.map((l) => l.text), spans: lines.map((l) => l.spans) };
    } catch {
      const name = agent.identity['name'];
      return { ...placement, lines: [`${typeof name === 'string' ? name : 'Agent'}  pane failed`] };
    }
  });
  if (plan.heading !== undefined && columns !== undefined) {
    // No id is ever the cursor's, so the heading takes the strip's two-cell indent and never its mark.
    placed.push({ id: '', tier: 'heading', x: 0, y: plan.heading, w: viewport.cols, h: 1, lines: [rowHeading(columns, viewport.cols - 2)] });
  }
  const stopped = [...seen.values()].filter(({ agent }) => finished(agent.life)).length;
  const gone = standingEnd(facts);
  const notices = [...status.notices, ...(gone === null ? [] : [{ kind: 'ended', text: `session ended: ${gone.reason}` }])];
  const line = viewLine(
    {
      session: status.session,
      label: status.label,
      running: seen.size - stopped,
      finished: stopped,
      hidden: plan.overflow,
      replaying: status.replaying,
      notices,
      turn: status.turn ?? 0,
      mainBlocked: status.mainBlocked ?? null,
      keys: status.keys ?? true,
    },
    viewport.cols,
  );
  const drawn = plan.placements.map((p) => p.id);
  const cursor = ui.cursor !== undefined && ui.cursor !== null && drawn.includes(ui.cursor) ? ui.cursor : (drawn[0] ?? null);
  const canvas = composeCanvas(placed, line, viewport, cursor);
  return {
    plan,
    rows: textOf(canvas),
    canvas,
    painted: new Map(placed.filter(({ id }) => id !== '').map(({ id, lines }) => [id, lines.length])),
    cursor,
    order: listOrder(panes),
  };
}
