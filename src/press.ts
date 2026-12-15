// A key against the last frame drawn (layout spec §5.1, D82, D173): the one rule both front ends fold a key by,
// the terminal's `Follower` and the in-session pane (R3-4), so the two cannot move a cursor differently. Pure.
import type { Frame } from './frame.js';
import { interact, type Action, type Ui } from './interact.js';

/**
 * The grid's cursor walks the panes drawn; an open pane walks every agent, off-screen ones too, in the list's
 * order, so `→` goes to the row below it (D82, D173), and scrolls no further than `paint` drew. `has` says
 * whether an agent is still in the facts: an open pane whose agent is gone counts as closed.
 */
export function pressOn(ui: Ui, action: Action, last: Frame, has: (id: string) => boolean): Ui {
  const selected = ui.selected;
  const opened = selected !== undefined && selected !== null && has(selected);
  const drawn = last.plan.placements.map((p) => p.id);
  const ids = opened ? last.order : drawn;
  // Only the open pane, or a lone agent, scrolls: `arrange` gives that placement a scroll.
  const open = last.plan.placements.find((p) => p.scroll !== undefined);
  const lines = open === undefined ? 0 : (last.painted.get(open.id) ?? 0);
  const page = open === undefined ? 1 : Math.max(1, open.h - 2);
  const view = open === undefined ? {} : { lines, page };
  // Lines can shrink under a scroll between frames: start from what is drawn (D143).
  const scroll = Math.min(ui.scroll ?? 0, Math.max(0, lines - page));
  // The frame's cursor stands in only for one it didn't draw: keys in one chunk come between draws,
  // and each must start from where the one before it left the cursor.
  const cursor = ui.cursor !== undefined && ui.cursor !== null && drawn.includes(ui.cursor) ? ui.cursor : last.cursor;
  return interact({ ...ui, cursor, scroll }, action, ids, view);
}
