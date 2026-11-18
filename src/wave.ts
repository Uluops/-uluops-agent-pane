// The wave clock (recorder spec §5.1, D196, D212, D213): which agents ran together, and the time each
// one's strip spans. A wave is a run of agents whose lives overlap, chained by when each was born against
// the running end, so panes of one wave share a clock and read down a column. No clock comes in here: a
// member that runs to now says so with `end: null`, and `frame`, which holds `now`, fills it in.
import type { Signals } from './derive.js';
import { wakeOf, type Facts, type Life } from './fold.js';
import type { PaneView } from './project.js';
import type { StripSpan } from './recorder.js';

/** How long a member may hold a call or a prompt open in silence before its wave closes at its last event
 *  (D212, Alex 2026-11-18): a session that died holding one would otherwise keep its wave live for good. */
export const LIVE_CAP_MS = 6 * 3600000;

/** One agent on the wave clock. `held`: it runs to now. */
export interface Member {
  readonly id: string;
  readonly born: number;
  readonly end: number;
  readonly held: boolean;
}

/**
 * When an agent's strip starts and ends, for its wave (D212, D213), or null if it has no band. `raw` is its
 * life before `atEnd`, which writes the session's end into `done_t` and `ticks`; `view` and `signals` are
 * after it. The end, in order:
 * 1. its stop, as the band has it: set only while it is finished, so a resumed agent has none;
 * 2. its last event, when `derive` marks it stalled with no call open, or it has been quiet
 *    `LIVE_CAP_MS` whatever it holds;
 * 3. otherwise `null`: it runs to now. A call or a prompt held open writes nothing, so silence alone
 *    can't tell either from a stall, and a held prompt is the wait a person must act on.
 * Its start is its last wake where it has one, so a dormant past cannot chain the agents between into one
 * wave (the collapse D196 fixed).
 */
export function member(view: PaneView, signals: Signals, raw: Life, ended: Facts['ended']): { born: number; end: number | null } | null {
  const band = view.recorder;
  if (band === null) return null;
  const wake = wakeOf(raw, ended === null ? null : ended.t);
  const born = wake !== null && wake > band.born ? wake : band.born;
  if (band.stop !== null) return { born, end: band.stop };
  const quiet = (signals.age_s ?? 0) * 1000;
  const silent = signals.active.includes('stalled') && band.open === null;
  return { born, end: silent || quiet >= LIVE_CAP_MS ? (raw.last_t as number) : null };
}

/** Each member's span, its wave's: from the earliest born to the latest end, live while any member is
 *  held to now (§5.1). Members sort by birth, then id, so a tie places the same way every frame. */
export function waveSpans(members: readonly Member[]): Map<string, StripSpan> {
  const order = [...members].sort((a, b) => a.born - b.born || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const spans = new Map<string, StripSpan>();
  let wave: Member[] = [];
  const close = () => {
    if (wave.length === 0) return;
    const start = Math.min(...wave.map((m) => m.born));
    const end = Math.max(...wave.map((m) => m.end));
    const live = wave.some((m) => m.held);
    for (const m of wave) spans.set(m.id, { start, end, live, held: m.held });
    wave = [];
  };
  let running = Number.NEGATIVE_INFINITY;
  for (const m of order) {
    if (wave.length > 0 && m.born > running) close();
    if (wave.length === 0) running = Number.NEGATIVE_INFINITY;
    wave.push(m);
    running = Math.max(running, m.end);
  }
  close();
  return spans;
}
