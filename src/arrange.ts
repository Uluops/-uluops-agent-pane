// Stage 6: who is on screen, at which tier, where (layout spec §5). It sees ids, signals and finish
// times only, so a pane's size doesn't track what it's doing. The viewport is what the view line
// leaves. What doesn't fit is counted in `overflow`, which the view line prints, so no pane row is
// ever spent on it.
import type { Signal } from './derive.js';
import type { AgentFacts } from './fold.js';

const ATTENTION: readonly Signal[] = ['error', 'blocked', 'stalled'];

export interface PaneRef {
  readonly id: string;
  readonly signal: Signal;
  readonly finished_at: number | null;
}

export interface Tier {
  readonly id: string;
  readonly min: { readonly cols: number; readonly rows: number };
}

export interface Viewport {
  readonly cols: number;
  readonly rows: number;
}

export interface Selection {
  readonly selected?: string | null;
  readonly scroll?: number;
}

export interface Placement {
  readonly id: string;
  readonly tier: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly scroll?: number;
}

export interface Plan {
  readonly placements: readonly Placement[];
  readonly overflow: number;
  /** D180. The line over a strip of rows that names its columns, when there is a strip. */
  readonly heading?: number;
}

/** D180. A strip's heading takes a line only where what it comes out of keeps a box (3 lines). */
const HEADED_FROM = 3;

function attentionFirst(panes: readonly PaneRef[]): PaneRef[] {
  return [...panes.filter((p) => ATTENTION.includes(p.signal)), ...panes.filter((p) => !ATTENTION.includes(p.signal))];
}

function newest(panes: readonly PaneRef[]): PaneRef[] {
  return [...panes].sort((a, b) => (b.finished_at ?? 0) - (a.finished_at ?? 0));
}

function strip(panes: readonly PaneRef[], y: number, cols: number, tier: string): Placement[] {
  return panes.map((pane, n) => ({ id: pane.id, tier, x: 0, y: y + n, w: cols, h: 1 }));
}

/** The largest tier whose grid fits, in the fewest columns that fit. Null if even tiles don't. */
function grid(
  panes: readonly PaneRef[],
  rows: number,
  cols: number,
  tiers: readonly Tier[],
): { tier: string; placements: Placement[] } | null {
  const n = panes.length;
  for (const tier of tiers.slice(1).reverse()) {
    const across = Math.floor(cols / tier.min.cols);
    const down = Math.floor(rows / tier.min.rows);
    if (n === 0 || across === 0 || down === 0 || across * down < n) continue;
    // Fewest columns: wider panes keep titles readable when height allows.
    const wide = Math.ceil(n / down);
    const high = Math.ceil(n / wide);
    const w = Math.floor(cols / wide);
    const h = Math.floor(rows / high);
    return {
      tier: tier.id,
      placements: panes.map((pane, k) => ({ id: pane.id, tier: tier.id, x: (k % wide) * w, y: Math.floor(k / wide) * h, w, h })),
    };
  }
  return null;
}

export function arrange(panes: readonly PaneRef[], viewport: Viewport, ui: Selection, tiers: readonly Tier[]): Plan {
  const { cols, rows } = viewport;
  const row = (tiers[0] as Tier).id;
  // One agent has the screen to itself, so it behaves as if selected.
  const chosen = panes.length === 1 ? (panes[0] as PaneRef).id : ui.selected;
  if (panes.some((pane) => pane.id === chosen)) {
    const rest = panes.filter((pane) => pane.id !== chosen);
    const room = Math.min(rest.length, Math.floor(rows / 3));
    // The heading's line comes out of the open pane, not out of the rows (D180).
    const headed = room > 0 && rows - room - 1 >= HEADED_FROM ? 1 : 0;
    const h = rows - room - headed;
    const shown = [...attentionFirst(rest.filter((p) => p.signal !== 'done')), ...newest(rest.filter((p) => p.signal === 'done'))];
    // Selecting always gives the top tier, however small the space: the pane scrolls instead.
    const open: Placement = { id: chosen as string, tier: (tiers.at(-1) as Tier).id, x: 0, y: 0, w: cols, h, scroll: ui.scroll ?? 0 };
    return {
      placements: [open, ...strip(shown.slice(0, room), h + headed, cols, row)],
      overflow: rest.length - room,
      ...(headed === 1 ? { heading: h } : {}),
    };
  }
  const done = newest(panes.filter((pane) => pane.signal === 'done'));
  const live = panes.filter((pane) => pane.signal !== 'done');
  const whole = grid(panes, rows, cols, tiers);
  const room = Math.min(done.length, Math.floor(rows / 3));
  const headed = room > 0 && rows - room - 1 >= HEADED_FROM ? 1 : 0;
  const apart = grid(live, rows - room - headed, cols, tiers);
  // A finished pane keeps its space until a live pane would be smaller for it: that is where its
  // findings and verdict are, and findings only exist once an agent has finished.
  if (whole !== null && (live.length === 0 || (apart !== null && whole.tier === apart.tier))) {
    return { placements: whole.placements, overflow: 0 };
  }
  if (apart !== null) {
    return {
      placements: [...apart.placements, ...strip(done.slice(0, room), rows - room, cols, row)],
      overflow: done.length - room,
      ...(headed === 1 ? { heading: rows - room - 1 } : {}),
    };
  }
  const everyone = [...attentionFirst(live), ...done];
  const top = rows >= 2 && everyone.length > 0 ? 1 : 0;
  const fits = Math.min(everyone.length, rows - top);
  return {
    placements: strip(everyone.slice(0, fits), top, cols, row),
    overflow: everyone.length - fits,
    ...(top === 1 ? { heading: 0 } : {}),
  };
}

/** The order a list of panes reads in (layout §5.1): attention first, then the rest still working, in
 *  spawn order, then finished panes newest first. An open pane walks it, over every agent, so `→` lands on
 *  the row below where that pane sits in the list (D173). */
export function listOrder(panes: readonly PaneRef[]): string[] {
  return [...attentionFirst(panes.filter((p) => p.signal !== 'done')), ...newest(panes.filter((p) => p.signal === 'done'))].map((p) => p.id);
}

/** Ids by when each agent first appeared, by source time, so no arrival order shows in the grid. */
export function spawnOrder(instances: ReadonlyMap<string, AgentFacts>): string[] {
  const born = (id: string) => instances.get(id)?.life.born_t ?? 0;
  return [...instances.keys()].sort((a, b) => born(a) - born(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** `#2`, `#3` for agents shown under one title, in spawn order, so two rows can be told apart (a look proves a name, not
 *  a definition). By the title drawn, not the harness's name: one theme can title two agents alike (ship run #84). */
export function ordinals(instances: ReadonlyMap<string, AgentFacts>, titleOf: (id: string) => string): ReadonlyMap<string, number | null> {
  const seen = new Map<string, number>();
  const out = new Map<string, number | null>();
  for (const id of spawnOrder(instances)) {
    const name = titleOf(id);
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    out.set(id, count > 1 ? count : null);
  }
  return out;
}
