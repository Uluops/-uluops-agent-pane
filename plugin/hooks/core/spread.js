// A message's spend, cut across the 1-second keys its generation meets (recorder spec §3.9, D280).
// Whole tokens, so a trace's sums stay exact integers: any order of the same writes, and any level
// rise, gives the same buckets (a1, a3). No imports: `fold` writes each share as an ordinary one-key
// write, so the trace has one write shape.
/** Longer than this, a spread is a point at its end: the census's longest generation is 751 s. */
export const SPREAD_CAP_MS = 900_000;
const KEY_MS = 1000;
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
export function spread(tokens, from, to) {
    const length = to - from;
    if (!Number.isSafeInteger(tokens) || tokens <= 0)
        return [];
    if (length <= 0 || length > SPREAD_CAP_MS || tokens * length >= 2 ** 53)
        return [[Math.floor(to / KEY_MS), tokens]];
    const first = Math.floor(from / KEY_MS);
    const last = Math.floor(to / KEY_MS);
    if (first === last)
        return [[first, tokens]]; // One key: every token, no apportionment to do.
    const n = last - first + 1;
    // Plain arrays sized once: this runs once per message, over up to 901 keys, and typed arrays measured
    // slower at the census's sizes (p50 5 keys; fold_cost, h9).
    const shares = new Array(n);
    const left = new Array(n);
    let given = 0;
    for (let at = 0; at < n; at += 1) {
        const key = first + at;
        const overlap = Math.min(to, (key + 1) * KEY_MS) - Math.max(from, key * KEY_MS);
        const part = tokens * overlap;
        // The quotient corrected by its remainder: a float division can round across a whole number.
        let share = Math.floor(part / length);
        let rest = part - share * length;
        if (rest < 0) {
            share -= 1;
            rest += length;
        }
        else if (rest >= length) {
            share += 1;
            rest -= length;
        }
        shares[at] = share;
        left[at] = rest;
        given += share;
    }
    const extra = tokens - given;
    if (extra > 0) {
        const order = new Array(n);
        for (let at = 0; at < n; at += 1)
            order[at] = at;
        order.sort((a, b) => left[b] - left[a] || a - b);
        for (let k = 0; k < extra; k += 1)
            shares[order[k]] = shares[order[k]] + 1;
    }
    const out = [];
    for (let at = 0; at < n; at += 1)
        if (shares[at] > 0)
            out.push([first + at, shares[at]]);
    return out;
}
