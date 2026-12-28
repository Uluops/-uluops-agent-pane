import type { Signal } from './derive.js';
import type { AgentFacts } from './fold.js';
export interface PaneRef {
    readonly id: string;
    readonly signal: Signal;
    readonly finished_at: number | null;
}
export interface Tier {
    readonly id: string;
    readonly min: {
        readonly cols: number;
        readonly rows: number;
    };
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
export declare function arrange(panes: readonly PaneRef[], viewport: Viewport, ui: Selection, tiers: readonly Tier[]): Plan;
/** The order a list of panes reads in (layout §5.1): attention first, then the rest still working, in
 *  spawn order, then finished panes newest first. An open pane walks it, over every agent, so `→` lands on
 *  the row below where that pane sits in the list (D173). */
export declare function listOrder(panes: readonly PaneRef[]): string[];
/** Ids by when each agent first appeared, by source time, so no arrival order shows in the grid. */
export declare function spawnOrder(instances: ReadonlyMap<string, AgentFacts>): string[];
/** `#2`, `#3` for agents shown under one title, in spawn order, so two rows can be told apart (a look proves a name, not
 *  a definition). By the title drawn, not the harness's name: one theme can title two agents alike (ship run #84). */
export declare function ordinals(instances: ReadonlyMap<string, AgentFacts>, titleOf: (id: string) => string): ReadonlyMap<string, number | null>;
