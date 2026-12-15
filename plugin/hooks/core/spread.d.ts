/** Longer than this, a spread is a point at its end: the census's longest generation is 751 s. */
export declare const SPREAD_CAP_MS = 900000;
/**
 * `tokens` spread over `[from, to]` (integer milliseconds, `from <= to`), as `[key, share]` pairs on
 * 1-second keys (`floor(t / 1000)`), keys ascending, zero shares left out. Each key's share is its
 * overlap's proportion, cut by largest remainder with ties to the earlier key, so the shares are whole
 * and sum exactly to `tokens`, each within one token of its proportional share. `from === to` is a
 * point: one key, every token. A spread longer than `SPREAD_CAP_MS`, or one whose `tokens` times its
 * length reaches 2^53, is a point at `to`, so every product here is an exact integer. `tokens` at or
 * below 0 is no pairs: a spend that is not positive writes nothing (before P-f1 a negative one wrote its
 * negative). In this package a spend cannot be negative: gains are clamped at 0 and no stage emits
 * `cached_input` (review run #34, code-auditor); a foreign event-0.3 stream could carry one.
 * A `tokens` that is not a safe integer (fractional, NaN, ±Infinity) gives no pairs; no stage emits one, because
 * usage is gate-checked.
 */
export declare function spread(tokens: number, from: number, to: number): [number, number][];
