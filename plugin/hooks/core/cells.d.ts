export declare function cells(text: string): number;
/** Cuts to `limit` cells from the left, marking the cut with `…`, which never overruns the limit. */
export declare function fit(text: string, limit: number): string;
/** The same from the right, for a name whose end is the part that tells it apart. */
export declare function fitTail(text: string, limit: number): string;
/**
 * One line of prose in lines of at most `width` cells, broken at spaces (layout §7.1: a report reads
 * as prose). A line's leading spaces indent each line it wraps to, so a list item stays one item, up
 * to half the width; a word longer than the room is split. An empty line stays one empty line.
 */
export declare function wrap(text: string, width: number): string[];
/** The longest a duration draws: `998d 23h`. Row 1 reserves it (recorder spec §6.5). */
export declare const DURATION_CELLS = 8;
/**
 * How long a span ran, from milliseconds, for the open pane's elapsed time (recorder spec §6.4): `41s`,
 * `1m 00s`, `1h 00m`, `1d 00h`, and `999d+` from 999 days, the `+` meaning "at least" as on a findings
 * count (D79), so a forged year-0001 start cannot widen row 1. Never more than `DURATION_CELLS`. `age()`
 * cannot serve: it rounds to minutes, and a live header ticks seconds. A span that is not finite, or ends
 * before it starts, is `—`.
 */
export declare function duration(ms: number): string;
