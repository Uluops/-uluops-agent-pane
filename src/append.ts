/**
 * Adds every item of `more` to `to`. For a list whose length the data sets (a report's lines, a transcript's
 * events): `push(...more)` passes each item as an argument, and past about 120,000 of them the call throws a
 * RangeError, which drew an open pane as `pane failed` (ship run #61). A list the code bounds may be spread.
 */
export function append<T>(to: T[], more: readonly T[]): void {
  for (const item of more) to.push(item);
}
