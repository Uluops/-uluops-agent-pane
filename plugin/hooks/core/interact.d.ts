/** `hooks` is `h`, the first-run install (D314): the views act on it, and the fold leaves the cursor where it is. */
export type Action = 'next' | 'prev' | 'open' | 'close' | 'up' | 'down' | 'page_up' | 'page_down' | 'key' | 'hooks';
export interface Ui {
    /** The pane the cursor is on. Null or gone, it falls back to the first pane. */
    readonly cursor?: string | null;
    /** The open pane, if any. */
    readonly selected?: string | null;
    /** How many lines of the open pane are scrolled past. */
    readonly scroll?: number;
    /** The grid's key shown over the top row, where no row is free for it (recorder spec §5.4). */
    readonly key?: boolean;
}
export interface PaneShape {
    /** Lines `paint` drew for the open pane. Absent, nothing can scroll. */
    readonly lines?: number;
    /** Lines it shows at once: a page. */
    readonly page?: number;
}
/** `?` flips the grid's key; any other action, the wheel's too, puts it away, except `h`, which acts on the
 *  machine's hooks and leaves the view as it was (recorder spec §5.4, D314). */
export declare function interact(ui: Ui, key: Action, ids: readonly string[], view?: PaneShape): Ui;
/** What a key press asks for: an action, quitting, or nothing. */
export type Press = Action | 'quit';
/** Where the chunk's last sequence starts if the chunk cuts it short, else the chunk's length. A read takes what the
 *  terminal's queue holds, so a fast wheel can be cut anywhere, and an `ESC` cut from its report read as `esc` (ship run #77). */
export declare function unfinishedAt(chunk: string): number;
/**
 * A chunk of raw-mode input, key by key. Every sequence is read whole, so a key this doesn't know is
 * skipped as one key, and its bytes can't be read as others: `ESC [ 1 ; 5 q` is ctrl-something, not a
 * quit. An `ESC` alone, or before another `ESC`, is `esc`; `ESC` before any other character is an alt
 * chord, skipped with that character. A pasted `q` still quits: it is a key like any other.
 *
 * A wheel turn is a line up or down, one per report, so a trackpad scrolls as far as it reports
 * (spec D177). A click is a key this doesn't know. A terminal that takes mouse reporting but not its
 * SGR form sends `ESC [ M` and three raw bytes, any of which can be a `q`; those are read with it, so a
 * click never quits.
 */
export declare function keys(chunk: string): Press[];
