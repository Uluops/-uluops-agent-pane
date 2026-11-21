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

/**
 * The view line's clock (Alex 2026-11-20): the moment the screen describes, `now` above, as local date
 * and minutes, `2026-11-20 16:42`. Live that is the wall clock; while catching up it is the newest
 * source time, so the clock says when the replayed screen was true. Minutes, not seconds: it changes
 * once a minute and never flickers. Local time is the shell's to read, so this lives here, not in a stage.
 */
export function clockText(ms: number): string {
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
}
