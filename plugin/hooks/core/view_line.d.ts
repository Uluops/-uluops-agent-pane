/** Most severe first. A kind this list doesn't know ranks last: a notice added later must not stop the line. */
export declare const NOTICE_RANK: readonly string[];
/** Information, not a fault: it takes the slot only when nothing is wrong, and carries no ⚠, so ⚠
 *  always means look (D135). Pieces of information take turns with each other, `hooks` first (D169).
 *  A theme field the fence dropped is information too: the theme loaded (recorder spec §6.5). */
export declare const INFO: readonly string[];
export declare const LABEL_CELLS = 24;
/** Below this a label that would be cut is left out: a few cells of a slug's tail tell no two apart (D294).
 *  A label that fits whole is not a stub, and stays at any room (D310). */
export declare const LABEL_FLOOR = 8;
export interface ViewNotice {
    readonly kind?: string;
    readonly text: string;
}
export interface ViewState {
    readonly session: string;
    /** The launch-cwd slug, or a `--label` (D114). Its end is what tells two apart. */
    readonly label: string;
    readonly running: number;
    readonly finished: number;
    readonly hidden: number;
    readonly replaying: boolean;
    readonly notices: readonly ViewNotice[];
    /** The main thread's open prompt, by age (`20s`, `14m`), or null (D147). It has no pane, so this is
     *  the only place it can show. */
    readonly mainBlocked?: string | null;
    /** Other listed sessions asking, on a dashboard (dashboard §5.4, DB-24, DB-59): a fixed part after a main
     *  BLOCKED and ahead of the notice slot, shown only while it holds. No notice: nothing turns it out. */
    readonly elsewhere?: number;
    /** The session's title, on a dashboard (dashboard §5.1 Identity, DB-11): drawn in the label's place, cut from
     *  its end, as the list cuts it. Absent or empty, the label stands. */
    readonly title?: string | null;
    /** Which fault the slot shows, counting from the worst: the shell turns it every few seconds, so
     *  every fault can be read (D118, D131, D135). Taken modulo the count. */
    readonly turn?: number;
    /** Whether any key works here. A printed frame takes none, so it offers none (§7.5, D170). */
    readonly keys?: boolean;
    /** Strips are drawn and no row is free for their key, so `?` shows it (recorder spec §5.4). */
    readonly keyHint?: boolean;
    /** The date and time the screen describes, already formatted, widest form first (`2026-11-20 16:42`,
     *  then `16:42`), at the right edge. Absent or empty, no clock (a printed preview carries none). */
    readonly clock?: readonly string[];
}
/** A notice's place, worst first: the view line's and the dashboard header's one order (§5.2). */
export declare function noticeRank({ kind }: ViewNotice): number;
export declare function viewLine(view: ViewState, cols: number): string;
/** The line, and the notice it drew whole, or null. The notice is placed, never searched for: a title or a report can
 *  hold the same words (ship run #70). */
export declare function viewLineSaid(view: ViewState, cols: number): {
    readonly line: string;
    readonly said: string | null;
};
