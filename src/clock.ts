// The `now` the stages see (§5.3, D111). While replaying, the newest source time, so a replayed
// agent can't read STALLED against the wall clock. A line sets its own time, so that is capped by
// the newest file's mtime, which no honest line exceeds: one future-dated line can't advance `now`
// and stall every other pane.
export interface ClockInput {
  readonly caughtUp: boolean;
  readonly wallMs: number;
  readonly newestLineMs: number;
  readonly newestFileMs: number;
}

export function viewNow({ caughtUp, wallMs, newestLineMs, newestFileMs }: ClockInput): number {
  return caughtUp ? wallMs : Math.min(newestLineMs, newestFileMs);
}
