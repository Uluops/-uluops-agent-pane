// Stage 3: the facts' timing slice and `now` in, signals out (spec §6.1, §6.2). The first stage that
// knows the time, and the only one that takes `now`. Everything here compares times `fold` recorded,
// so which source arrived first decides nothing.
import { inOrder, type AgentFacts, type BlockFact, type Facts, type Life } from './fold.js';

const LONG_TOOL_MS = 20000;
const STALLED_MS = 600000;
const AGE_SHOWN_MS = 10000;

export type Signal = 'error' | 'blocked' | 'done' | 'stalled' | 'long_tool' | 'working';

export type StopCause = 'interrupt' | 'session' | 'handback' | 'flag';

/** Most urgent first: what a pane shows is the first of these that holds. */
const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'done', 'stalled', 'long_tool', 'working'];

export interface Signals {
  readonly signal: Signal;
  readonly active: readonly Signal[];
  /** Seconds since anything happened, once that's worth showing on an agent still running. */
  readonly age_s: number | null;
  /** Seconds the oldest open block has waited. */
  readonly block_s: number | null;
}

export interface BlockState {
  /** Oldest first. */
  readonly open: readonly BlockFact[];
  readonly waited_ms: number;
  /** Every end is inferred: no source records an answer alone. */
  readonly inferred: boolean;
}

/**
 * An agent is finished when its last stop is no earlier than its last activity, so a line written
 * before the stop and flushed after it can't reopen. A `meta.json` flag is a stop only while no direct
 * stop stands at or after the last start, because a flag from an earlier stop can land after a quick
 * wake.
 */
export function finished(life: Life): boolean {
  const { act_t: acted, start_t: started, done_t: done, flag_t: flag } = life;
  const direct = done !== null && (acted === null || done >= acted);
  const covered = done !== null && (started === null || done >= started);
  return direct || (flag !== null && !covered && (acted === null || flag >= acted));
}

/**
 * What ended a finished agent, from times alone, so arrival order decides nothing. It says how the turn
 * ended, never whether the work is good (§5.2.6, D127). `atEnd` has to run first for `session`.
 */
export function stopCause(life: Life): StopCause | null {
  if (!finished(life)) return null;
  const { act_t: acted, done_t: done, end_t: end, interrupt_t: interrupt } = life;
  if (end !== null && done === end) return 'session';
  if (done === null || (acted !== null && done < acted)) return 'flag';
  return done === interrupt ? 'interrupt' : 'handback';
}

/** When the agent last stopped, by either kind of stop, so flag-only panes can still be ordered. */
export function stoppedAt(life: Life): number | null {
  const times = [life.done_t, life.flag_t].filter((t) => t !== null);
  return times.length > 0 ? Math.max(...times) : null;
}

/** An error holds until the agent does something later, so a retried request clears it. */
export function failing(life: Life): boolean {
  const { error_t: error, act_t: acted, request_t: asked } = life;
  return error !== null && (acted === null || error >= acted) && (asked === null || error >= asked);
}

/**
 * Which blocks are open and how long the ended ones took. Each recorded answer closes one block,
 * oldest first: two prompts can stand open in one agent. An answer's time is the call's result, so it
 * holds the tool's run as well as the wait. With no answer, the next sign of life ends a block. A
 * stopped agent with no call open has no prompt to answer, so a block left on one is over, for a time
 * nobody knows (D123): a prompt always has its call open, and its stamp can be late.
 */
export function blockState({ blocks, life, tools }: AgentFacts): BlockState {
  const over = finished(life) && tools.open.size === 0;
  const answers = [...life.answers];
  const open: BlockFact[] = [];
  let waited = 0;
  let ended = false;
  for (const block of [...blocks.values()].sort((a, b) => a.t - b.t)) {
    const at = answers.findIndex((t) => t > block.t);
    const next = life.ticks.find((t) => t > block.t);
    if (at !== -1) {
      waited += (answers.splice(at, 1)[0] as number) - block.t;
      ended = true;
    } else if (next !== undefined) {
      waited += next - block.t;
      ended = true;
    } else if (over) {
      ended = true;
    } else {
      open.push(block);
    }
  }
  return { open, waited_ms: waited, inferred: ended };
}

/** What the main transcript and the spool say of the main thread's prompts (D147, D149). Times in ms. */
export interface MainFacts {
  /** A `PermissionRequest` with no `agent_id`: the main thread's prompt. */
  readonly blocks: readonly number[];
  /** Each main `tool_result`, whoever or whatever produced it: approved, rejected, or run. */
  readonly results: readonly number[];
  /** Each `[Request interrupted ...]` marker on the main thread: Esc, and the line after a No. */
  readonly interrupts: readonly number[];
  /** Each new assistant message: a new request, so any prompt before it is over. */
  readonly ticks: readonly number[];
  readonly ended: number | null;
}

/**
 * The oldest standing main-thread prompt's start, or null. Each result closes one prompt, oldest
 * first; an interrupt, a new request or the session's end closes every prompt before it.
 *
 * Read from the transcript as it is on disk, which is not the order things happened (D149, measured
 * live on Claude Code 2.1.316, 2026-11-09): while a main prompt is pending, the assistant line that
 * carries its `tool_use` is not written. It lands after the answer, stamped tens of ms before the
 * spool's `PermissionRequest`. So "is a call open?" has no answer while the prompt stands, and D147's
 * guard on it hid every main prompt. Nor is the person's answer always marked: a Yes carries
 * `permissionDecision.source`, but a No or an Esc writes an `is_error` result with none, then the
 * interrupt marker, and no new message. Hence any result, and the marker, close a prompt here.
 */
export function mainBlock({ blocks, results, interrupts, ticks, ended }: MainFacts): number | null {
  const left = [...results].sort((a, b) => a - b);
  const over = (block: number) =>
    interrupts.some((t) => t > block) || ticks.some((t) => t > block) || (ended !== null && ended >= block);
  for (const block of [...blocks].sort((a, b) => a - b)) {
    const at = left.findIndex((t) => t > block);
    if (at !== -1) {
      left.splice(at, 1);
      continue;
    }
    if (over(block)) continue;
    return block;
  }
  return null;
}

/**
 * A session's end stops whatever it left open and ends its blocks. Applied when reading, not folded in,
 * so it covers every agent however it was found, in any arrival order. An agent resumed afterwards
 * stays running, because its later activity outranks this stop.
 */
export function atEnd(agent: AgentFacts, ended: Facts['ended']): AgentFacts {
  const { life } = agent;
  if (ended === null || finished(life)) return agent;
  return { ...agent, life: { ...life, done_t: ended.t, end_t: ended.t, ticks: inOrder(life.ticks, ended.t) } };
}

/** The session's end while it still stands: a resumed agent keeps its session id, so later activity outranks it. */
export function standingEnd({ ended, instances }: Facts): Facts['ended'] {
  if (ended === null) return null;
  const resumed = [...instances.values()].some(({ life }) => life.act_t !== null && life.act_t > ended.t);
  return resumed ? null : ended;
}

export function derive(agent: AgentFacts, now: number): Signals {
  const { life, tools } = agent;
  const quiet = now - (life.last_t as number); // An agent exists because an event set it.
  const openTools = [...tools.open.values()].map((call) => call.t);
  const openBlocks = blockState(agent).open.map((block) => block.t);
  const stopped = finished(life);
  const blocked = openBlocks.length > 0;
  const stalled = !stopped && !blocked && quiet >= STALLED_MS;
  const longTool = openTools.length > 0 && !stopped && now - Math.min(...openTools) >= LONG_TOOL_MS;
  const holds: Readonly<Record<Signal, boolean>> = {
    error: failing(life),
    blocked,
    done: stopped,
    stalled,
    long_tool: longTool,
    working: !stopped && !blocked && !stalled,
  };
  const active = PRECEDENCE.filter((signal) => holds[signal]);
  return {
    signal: active[0] as Signal, // `working` or one of the states that excludes it always holds.
    active,
    age_s: quiet >= AGE_SHOWN_MS && !stopped ? Math.floor(quiet / 1000) : null,
    block_s: blocked ? Math.floor((now - Math.min(...openBlocks)) / 1000) : null,
  };
}
