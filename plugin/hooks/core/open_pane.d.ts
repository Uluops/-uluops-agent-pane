import { type HeaderNode, type LookNode, type PaneTree, type RegionNode, type ReportNode } from './apply_layout.js';
import { STATE_RESERVE, type Look, type Part, type ReportView, type Surface } from './regions.js';
import { type StyledLine } from './style.js';
/** The tier H draws at. The open pane is always `focus` (`arrange.ts:100-101`); grid `focus` members share it. */
export declare const H_TIER = "focus";
/** The tier q9 D's card draws at (§6.8). */
export declare const CARD_TIER = "card";
/** The sprite's space (D192), where the sprite draws (U20a-2), and the gap after it. */
export declare const SPRITE_COLS = 12;
export declare const SPRITE_ROWS = 6;
/** Where the header's column starts: the space and two cells. Row 1's spans are shifted by it. */
export declare const COLUMN_AT: number;
/** The icon as authored (D331): 24 cells by 12 rows, drawn only in the open pane, and the column after it. */
export declare const ICON_COLS = 24;
export declare const ICON_COLUMN_AT: number;
/** The regions drawn beside the sprite, by tier (recorder spec §6.7, D224). */
export declare const BESIDE: Readonly<Record<string, readonly RegionNode['region'][]>>;
/** The state cell's reserve, defined beside `headLines`, which reads it too (run #36). */
export { STATE_RESERVE };
/** H's least header width (recorder spec §6.3), derived from row 1's protected parts at their widest: the
 *  title's floor, a two-digit ordinal, the elapsed time's reserve and the state cell's, and the gaps. */
export declare const H_FLOOR: number;
/** From this inside width the open pane draws a theme's icon at 24×24, its header's column beside it still at
 *  `H_FLOOR` (D331, amended 2026-12-16: derived from the open head, where 45 was the card's measure); narrower,
 *  the 12×12. A grid pane never draws the 24×24, so panes don't swap sizes as the grid resizes. */
export declare const ICON_BESIDE: number;
/** From this header width the meter's row also carries a 30-cell bar and the legend, one line (§6.3).
 *  Derived from the formatters: the head and every legend part at their widest, so a live legend that
 *  grows never moves the bar; one that outgrows it drops whole parts from its end. */
export declare const BAR_BESIDE: number;
/** The elapsed time of a life, or `—` for none (§6.4). */
export declare function elapsed(surface: Surface): string;
/** The sprite's six rows of twelve cells (§8.7, D328): the body of the agent's archetype (`default`'s when it has
 *  none, or none the package ships), the bound theme's emblem over it, the body's role by mood. A theme with an
 *  icon draws the icon instead, at 12×12 derived (D332), or at `ICON_SIZE` as authored, 24 cells by 12 rows,
 *  where the open pane has room (D331); the icon keeps its roles in every mood. Each cell's character is its
 *  halves' {@link halfBlock}, so an emblem's edge keeps both colours; the terminal writers re-read it at their
 *  depth (`cellChar`). */
export declare function spriteLines(header: HeaderNode, size?: 12 | 24): StyledLine[];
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
export declare function openHead(tree: PaneTree, header: HeaderNode, surface: Surface, look: Look): OpenHead;
/** The tier whose full header draws beside the sprite with today's text header as its column (§8.7, Alex
 *  2026-12-16): the meter, findings, ledger and counters stay full under it, as before. */
export declare const STANDARD_TIER = "standard";
/** `standard`'s header: the sprite, and beside it `headLines` in the column (title, version and state, the lead,
 *  the name, the task), the glyph left to rows and tiles. Narrower than the card's floor, the text header alone,
 *  so the state cell is never cut for the sprite. */
export declare function standardHead(header: HeaderNode, width: number): StyledLine[];
/**
 * The open pane's last line (D293): `— LOOK — socrates · by profile · shipped —`, or with no theme bound
 * `— LOOK — default · no theme matched —`. Muted throughout. Narrow, the source goes first, then the rung, then
 * the caption; the theme id is never cut, since a cut id names another theme.
 */
export declare function lookRule(look: LookNode, width: number): StyledLine;
/** The report once its agent has stopped (§6.6 done 5-7): the rule, the body under its label, then the
 *  theme's closing, so no theme text sits between the provenance and what it labels. With no report, the
 *  caption and `—`, and whatever body the shell read, labelled (D100). The body stays out of the tree:
 *  the shell reads it for the open pane only. */
export declare function reportPart(report: ReportNode, cap: string, voiced: boolean, look: Look, body: ReportView | undefined, width: number): Part[];
/**
 * Under the band, by state (recorder spec §6.6, D223), for the open pane and any `focus` pane: the regions
 * `BESIDE` did not draw, in an order the state decides, since the layout's one order cannot say both.
 * Done reads the stop, not the state cell, so an agent that errored after its stop still shows its verdict.
 * Live: the ledger's rows, then the stalled tail where no report is ready (D100), else the findings and
 * the report as one-line states, then the meter's bar and legend where they are not beside. Done: the
 * verdict with its source, the findings, the ledger's rows, the report rule, the body under its label and,
 * last, the theme's closing, so no theme text sits between the provenance and what it labels.
 */
export declare function underBand(tree: PaneTree, surface: Surface, look: Look, open: OpenHead): Part[];
/** The card's least inside width: the sprite's space and a column that holds the state cell at its widest,
 *  age included (`STATE_RESERVE`). The tier's own minimum is 34 (36 columns less the border), so a grid never
 *  draws under it; a narrower card is today's stacked form, as H is `headLines` below `H_FLOOR`. */
export declare const CARD_FLOOR: number;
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
export declare function cardHead(tree: PaneTree, header: HeaderNode, surface: Surface): CardHead | null;
