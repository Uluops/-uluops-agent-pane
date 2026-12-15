import type { Frame } from './frame.js';
import { type Action, type Ui } from './interact.js';
/**
 * The grid's cursor walks the panes drawn; an open pane walks every agent, off-screen ones too, in the list's
 * order, so `→` goes to the row below it (D82, D173), and scrolls no further than `paint` drew. `has` says
 * whether an agent is still in the facts: an open pane whose agent is gone counts as closed.
 */
export declare function pressOn(ui: Ui, action: Action, last: Frame, has: (id: string) => boolean): Ui;
