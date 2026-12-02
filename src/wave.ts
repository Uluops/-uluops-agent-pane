// The wave clock (recorder spec §5.1, D196, D212, D213): which agents ran together, and the time each
// one's strip spans. A wave is a run of agents whose lives overlap, chained by when each was born against
// the running end, so panes of one wave share a clock and read down a column. No clock comes in here: a
// member that runs to now says so with `end: null`, and `frame`, which holds `now`, fills it in.
import { finished, stoppedAt, type Signals } from './derive.js';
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
 * When an agent's strip starts and ends, for its wave (D212, D213), or null if it has no band. From D281
 * that means no line of its transcript has been read, so an agent in its first request, or one that never
 * calls a tool, is a member. `raw` is its life before `atEnd`, which writes the session's end into
 * `done_t` and `ticks`; `view` and `signals` are after it. The end, in order:
 * 1. its stop, as the band has it: set only while it is finished, so a resumed agent has none;
 * 2. its last event, when `derive` marks it stalled with no call open, or it has been quiet
 *    `LIVE_CAP_MS` whatever it holds;
 * 3. otherwise `null`: it runs to now. A call or a prompt held open writes nothing, so silence alone
 *    can't tell either from a stall, and a held prompt is the wait a person must act on.
 * So the signal and the strip read one silence for two purposes (D290): `derive` calls an agent with a
 * call open `stalled` after 10 minutes, which catches a session killed mid-call (D100), while this keeps
 * it live to now, because a held call writes nothing. The signal names the silence; the strip doesn't end
 * a span on it. `ends` is every session end (D287): each one inside the agent's life is a stop for its wake.
 * Its start is its last wake where it has one, so a dormant past cannot chain the agents between into one
 * wave (the collapse D196 fixed).
 */
export function member(view: PaneView, signals: Signals, raw: Life, ends: Facts['ends']): { born: number; end: number | null } | null {
  const band = view.recorder;
  if (band === null) return null;
  const wake = wakeOf(raw, ends.map((e) => e.t));
  const born = wake !== null && wake > band.born ? wake : band.born;
  if (band.stop !== null) return { born, end: band.stop };
  const quiet = (signals.age_s ?? 0) * 1000;
  const silent = signals.active.includes('stalled') && band.open === null;
  return { born, end: silent || quiet >= LIVE_CAP_MS ? (raw.last_t as number) : null };
}

/**
 * A `focus` pane's own life, for its header's elapsed time and the open pane's band (recorder spec §6.4,
 * D222): from its birth, never a wake, so a woken agent's time includes its dormancy. `life` is after
 * `atEnd`. The end, in order:
 * 1. its stop, while it is finished;
 * 2. its last event, once it has been quiet `LIVE_CAP_MS`, whatever it holds; and for a grid member only,
 *    also when it is stalled with no call open, which is `member`'s rule (D212). The open pane has no
 *    stalled clause (Alex 2026-11-21): its elapsed time runs to now through a stall rather than dropping
 *    back 10 minutes and jumping forward at the next event;
 * 3. otherwise `null`: it runs to now, which `frame` fills in.
 * Null when it has no events at all, which the header draws as `—`.
 */
export function lifeOf(life: Life, signals: Signals, open: number | null, grid: boolean): { start: number; end: number | null } | null {
  if (life.born_t === null) return null;
  if (finished(life)) return { start: life.born_t, end: stoppedAt(life) };
  const quiet = (signals.age_s ?? 0) * 1000;
  const silent = grid && signals.active.includes('stalled') && open === null;
  return { start: life.born_t, end: silent || quiet >= LIVE_CAP_MS ? (life.last_t as number) : null };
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
