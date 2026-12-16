import { type Signals } from './derive.js';
import { type Facts, type Life } from './fold.js';
import type { PaneView } from './project.js';
import type { StripSpan } from './recorder.js';
/** How long a member may hold a call or a prompt open in silence before its wave closes at its last event
 *  (D212, Alex 2026-11-18): a session that died holding one would otherwise keep its wave live for good. */
export declare const LIVE_CAP_MS: number;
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
export declare function member(view: PaneView, signals: Signals, raw: Life, ends: Facts['ends']): {
    born: number;
    end: number | null;
} | null;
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
export declare function lifeOf(life: Life, signals: Signals, open: number | null, grid: boolean): {
    start: number;
    end: number | null;
} | null;
/** Each member's span, its wave's: from the earliest born to the latest end, live while any member is
 *  held to now (§5.1). Members sort by birth, then id, so a tie places the same way every frame. */
export declare function waveSpans(members: readonly Member[]): Map<string, StripSpan>;
