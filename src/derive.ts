// Stage 3: the facts' timing slice and `now` in, signals out (spec §6.1, §6.2). The first stage that
// knows the time, and the only one that takes `now`. Everything here compares times `fold` recorded,
// so which source arrived first decides nothing.
import { inOrder, type AgentFacts, type BlockFact, type Facts, type Life, type SessionEnd } from './fold.js';
import type { TurnFacts } from './ingest.js';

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
  /** Seconds the oldest open tool call has been open, while the agent runs (D136: "a tool call open that long"). */
  readonly tool_s: number | null;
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
  const { act_t: acted, done_t: done, flag_t: flag } = life;
  // The stronger stop, in `finished`'s order: a direct stop that stands, then a flag that counts. The flag's
  // time is a file's mtime, written after the stop, so a max would let it set the stop time (a42ff9a7).
  if (done !== null && (acted === null || done >= acted)) return done;
  if (flag !== null && finished(life)) return flag;
  return done ?? flag;
}

/** An error holds until the agent does something later, so a retried request clears it. */
export function failing(life: Life): boolean {
  const { error_t: error, act_t: acted, request_t: asked } = life;
  return error !== null && (acted === null || error >= acted) && (asked === null || error >= asked);
}

/** How a block ended: a recorded answer, the next sign of life, the agent's stop (D123), or not yet. */
export type BlockEnd = 'answered' | 'next' | 'over' | 'open';

/** One block with its end (recorder spec §3.4). `to` is null where nobody knows when it ended, or it hasn't. */
export interface BlockSpan {
  readonly id: string;
  readonly subject: unknown;
  readonly from: number;
  readonly to: number | null;
  readonly end: BlockEnd;
}

/**
 * Each block paired with its end, oldest first: the one pairing `blockState` and the recorder share.
 * Each recorded answer closes one block, oldest first: two prompts can stand open in one agent. An
 * answer's time is the call's result, so it holds the tool's run as well as the wait. With no answer,
 * the next sign of life ends a block. A stopped agent with no call open has no prompt to answer, so a
 * block left on one is over, for a time nobody knows (D123): a prompt always has its call open, and its
 * stamp can be late.
 */
export function blockSpans({ blocks, life, tools }: AgentFacts): readonly BlockSpan[] {
  const over = finished(life) && tools.open.size === 0;
  const answers = [...life.answers];
  return [...blocks].sort(([, a], [, b]) => a.t - b.t).map(([id, block]): BlockSpan => {
    const { subject, t: from } = block;
    const at = answers.findIndex((t) => t > block.t);
    const next = life.ticks.find((t) => t > block.t);
    if (at !== -1) {
      return { id, subject, from, to: answers.splice(at, 1)[0] as number, end: 'answered' };
    }
    if (next !== undefined) return { id, subject, from, to: next, end: 'next' };
    return { id, subject, from, to: null, end: over ? 'over' : 'open' };
  });
}

/** Which blocks are open and how long the ended ones took, from `blockSpans`. Every end is inferred (D69). */
export function blockState(agent: AgentFacts): BlockState {
  const spans = blockSpans(agent);
  const waited = spans.filter((span) => span.end === 'answered' || span.end === 'next');
  return {
    open: spans.filter((span) => span.end === 'open').map(({ subject, from }) => ({ subject, t: from })),
    waited_ms: waited.reduce((sum, span) => sum + (span.to as number) - span.from, 0),
    inferred: spans.some((span) => span.end !== 'open'),
  };
}

/** A main-thread `tool_use` the transcript holds, with the time of the line that carries it. `mainActiveAt` reads it;
 *  `mainBlock` no longer does (DB-74). */
export interface MainCall {
  readonly id: string;
  readonly t: number;
}

/** A main-thread `tool_result`: the call it answers, or null when the line names none (D152). */
export interface MainResult {
  readonly id: string | null;
  readonly t: number;
}

/** A main-thread call that began to run: 2.1.354's `call-started` line, written at a Yes, and for many calls no one
 *  was asked about (DB-138). */
export interface MainStart {
  readonly id: string;
  readonly name: string;
  readonly t: number;
}

/** What the main transcript and the spool say of the main thread's prompts (D147, D149, D152). Times in ms. */
export interface MainFacts {
  /** A `PermissionRequest` with no `agent_id`: the main thread's prompt. */
  readonly blocks: readonly number[];
  /** The tool each prompt asks about, by the prompt's time, where the spool names one. */
  readonly tools: ReadonlyMap<number, string>;
  /** Each main call's start, whoever allowed it. */
  readonly starts: readonly MainStart[];
  /** Each main `tool_use`, by id. Activity only: a call closes no prompt (DB-74). */
  readonly calls: readonly MainCall[];
  /** Each main `tool_result`, whoever or whatever produced it: approved, rejected, or run. */
  readonly results: readonly MainResult[];
  /** Each `[Request interrupted ...]` marker on the main thread: Esc, and the line after a No. */
  readonly interrupts: readonly number[];
  /** Each new assistant message: a new request, so any prompt before it is over. */
  readonly ticks: readonly number[];
  readonly ended: number | null;
}

/**
 * The oldest standing main-thread prompt's start, or null. Oldest first, each prompt closes on the first of:
 * (a) a result after it: the oldest unused result, whose id no earlier prompt used up (a result naming no
 * id is its own); it uses up its id. Or a start after it of a call to the tool it asks about, when that comes
 * first (DB-138): the Yes itself. (b) an interrupt, a new request or the session's end. A call's own line
 * closes nothing (DB-74).
 *
 * Why a call closes nothing (DB-74, C-9, 2026-12-06): the asking call's line is on disk before its prompt
 * shows. In the C-9 lab, every one of 8 main prompts (7 Bash, 1 `AskUserQuestion`) had its `tool_use` written
 * 63 to 85 ms before the spool's `PermissionRequest` and already on disk while the prompt stood. D152 read a
 * call stamped up to 5 s before a prompt as its answer, because D149 had measured the call landing only
 * after the answer (live, 2026-11-09; P-W2, an approved 30 s Bash, had its call land 3.8 s after the Yes);
 * under the order C-9 found, that rule closed every main prompt at once, and `main ⏸ BLOCKED` never showed.
 * Both records name Claude Code 2.1.316; why the order differs is not known.
 *
 * Nor is the person's answer always marked: a Yes carries `permissionDecision.source`, but a No or an Esc
 * writes an `is_error` result with none, then the interrupt marker, and no new message. Hence any result,
 * and the marker, close a prompt.
 *
 * A Yes (DB-138). Claude Code 2.1.354 writes `call-started` within 30 ms of it, with the call's id and tool. Many
 * calls no one was asked about have one too, so a start counts only for a prompt about the same tool. No sibling
 * started while a prompt stood (PROBE-RESULTS §19, T-3b), and the start's id is used up, so the approved
 * call's own result cannot close a later prompt.
 *
 * Limits. 2.1.316 writes nothing at a Yes (C-9), so there `BLOCKED` stands until the call's result: for as
 * long as the approved command runs. An `AskUserQuestion` has no start; its result follows its answer at once. Any result after the prompt not matched
 * to an earlier one is taken for its answer, so a call still running from an earlier message, or one made
 * in parallel in the same message, can clear the prompt early when it returns. Matching a prompt to its
 * own call would need the call's id, and the `PermissionRequest` payload carries none (measured on 2.1.314
 * and again on 2.1.316, 2026-11-20; `PreToolUse` carries `tool_use_id`, but listening to it means a third
 * hook, D63).
 */
export function mainBlock(main: MainFacts): number | null {
  return standingMainBlocks(main)[0] ?? null;
}

/**
 * Every standing main-thread prompt's start, oldest first, by `mainBlock`'s rule: a later prompt still uses up
 * the result that answers it. The dashboard's header age is the newest standing prompt's (DB-63), which
 * `mainBlock`, the oldest, cannot give while two stand.
 */
export function standingMainBlocks({ blocks, tools, starts, results, interrupts, ticks, ended }: MainFacts): number[] {
  const standing: number[] = [];
  const left = [...results].sort((a, b) => a.t - b.t);
  const begun = [...starts].sort((a, b) => a.t - b.t);
  const used = new Set<string>(); // Ids a prompt already used up by its start or its result.
  const over = (block: number) =>
    interrupts.some((t) => t > block) || ticks.some((t) => t > block) || (ended !== null && ended >= block);
  for (const block of [...blocks].sort((a, b) => a - b)) {
    const at = left.findIndex((r) => r.t > block && (r.id === null || !used.has(r.id)));
    const yes = begun.find((s) => s.t > block && s.name === tools.get(block) && !used.has(s.id));
    if (yes !== undefined && (at === -1 || yes.t <= (left[at] as MainResult).t)) {
      used.add(yes.id);
      continue;
    }
    if (at !== -1) {
      const [answer] = left.splice(at, 1) as [MainResult];
      if (answer.id !== null) used.add(answer.id);
      continue;
    }
    if (over(block)) continue;
    standing.push(block);
  }
  return standing;
}

/** D151: how old an answered prompt must be, with no `PermissionRequest` recorded for it, before the follower says so. */
export const SILENT_GRACE_MS = 5000;

/**
 * D299: how long after its answer a prompt may be recorded and still account for it. The dialog does not wait for
 * the hook (6 of 6 prompts, `async` or not), whose start-up took 101 ms at most, idle or with every core busy
 * (PROBE-RESULTS §19, T-4, T-5). It can only hide a silent hook, never invent one.
 */
export const PAIRING_SLACK_MS = 5000;

/**
 * D151: the answers (results carrying `permissionDecision.source` starting `user`) that no recorded
 * prompt accounts for. Each prompt accounts for one answer, oldest first, and only a prompt recorded no
 * later than `PAIRING_SLACK_MS` after it: a person answers a prompt that already stood. The hook can fail without a sign of its
 * own (a project's `disableAllHooks`, a crash, a failed write, a `HOME` the follower doesn't share),
 * so the answers are the witness. Times in ms.
 */
export function unrecordedAnswers(answers: readonly number[], prompts: readonly number[]): number[] {
  const free = [...prompts].sort((a, b) => a - b);
  const unrecorded: number[] = [];
  for (const t of [...answers].sort((a, b) => a - b)) {
    const at = free.findIndex((p) => p <= t + PAIRING_SLACK_MS);
    if (at === -1) unrecorded.push(t);
    else free.splice(at, 1);
  }
  return unrecorded;
}

/**
 * The end that stops an agent, or null: the first end at or after its last activity (D287), so an agent cut
 * off by an early end keeps that stop through a later resume and end. "Last activity" is `act_t`, the
 * measure `finished` uses (a start or a tool start, never a handback or a block). An agent with none is
 * anchored at its birth, so one first seen by a prompt after an end is not stopped by an end before it
 * existed; one with neither is stopped by the first end. An end exactly at the anchor stops it, as
 * `standingEnd` reads it.
 */
export function endOf(life: Life, ends: Facts['ends']): SessionEnd | null {
  const anchor = life.act_t ?? life.born_t;
  return ends.find((e) => anchor === null || e.t >= anchor) ?? null;
}

/**
 * A session's end stops whatever it left open and ends its blocks. Applied when reading, not folded in,
 * so it covers every agent however it was found, in any arrival order. An agent resumed afterwards
 * stays running, because its later activity outranks this stop.
 */
export function atEnd(agent: AgentFacts, ends: Facts['ends']): AgentFacts {
  const { life } = agent;
  const end = finished(life) ? null : endOf(life, ends);
  if (end === null) return agent;
  return { ...agent, life: { ...life, done_t: end.t, end_t: end.t, ticks: inOrder(life.ticks, end.t) } };
}

/** When the main thread last acted: its newest request or call, or null if it hasn't (spec 6.2). */
export function mainActiveAt({ ticks, calls }: MainFacts): number | null {
  return [...ticks, ...calls.map((c) => c.t)].reduce<number | null>((latest, t) => (latest === null || t > latest ? t : latest), null);
}

/**
 * What outranks an end on the main thread: its newest request or call (`mainActiveAt`), or a spool prompt
 * (dashboard DB-39), since a prompt comes only from a running session. Kept apart from `mainActiveAt`, which
 * your turn reads (DB-66): a prompt is no sign the turn went on.
 */
export function mainActivityAt(main: MainFacts): number | null {
  const prompt = main.blocks.reduce<number | null>((latest, t) => (latest === null || t > latest ? t : latest), null);
  const active = mainActiveAt(main);
  return prompt === null ? active : active === null ? prompt : Math.max(prompt, active);
}

/**
 * The session's latest end while it still stands: it stands only while neither a subagent nor the main
 * thread acts after it (spec 6.2). A resumed session keeps its id, so later activity outranks the end.
 * A subagent's spool prompt is activity too (DB-39), though `act_t` never counts a block. `mainActive` is
 * `mainActivityAt` of the main thread, passed in so this stays a function of its arguments.
 */
export function standingEnd({ ends, instances }: Facts, mainActive: number | null = null): SessionEnd | null {
  const ended = ends[ends.length - 1];
  if (ended === undefined) return null;
  if (mainActive !== null && mainActive > ended.t) return null;
  const resumed = [...instances.values()].some(
    ({ life, blocks }) => (life.act_t !== null && life.act_t > ended.t) || [...blocks.values()].some((block) => block.t > ended.t),
  );
  return resumed ? null : ended;
}

export function derive(agent: AgentFacts, now: number): Signals {
  const { life, tools } = agent;
  const quiet = now - (life.last_t as number); // An agent exists because an event set it.
  // The oldest open call, found once: a reduce, since a spread of a large set can overflow the stack.
  const oldestTool = [...tools.open.values()].reduce<number | null>((oldest, { t }) => (oldest === null || t < oldest ? t : oldest), null);
  const openBlocks = blockState(agent).open.map((block) => block.t);
  const stopped = finished(life);
  const blocked = openBlocks.length > 0;
  const stalled = !stopped && !blocked && quiet >= STALLED_MS;
  const longTool = oldestTool !== null && !stopped && now - oldestTool >= LONG_TOOL_MS;
  const holds: Readonly<Record<Signal, boolean>> = {
    error: failing(life),
    blocked,
    done: stopped,
    stalled,
    long_tool: longTool,
    working: !stopped && !blocked && !stalled,
  };
  const active = PRECEDENCE.filter((signal) => holds[signal]);
  // A stamp ahead of `now` (a clock set back, or two machines' clocks) has waited no time, not less than none.
  const since = (t: number) => Math.max(0, Math.floor((now - t) / 1000));
  return {
    signal: active[0] as Signal, // `working` or one of the states that excludes it always holds.
    active,
    age_s: quiet >= AGE_SHOWN_MS && !stopped ? Math.floor(quiet / 1000) : null,
    tool_s: oldestTool !== null && !stopped ? since(oldestTool) : null,
    block_s: blocked ? since(openBlocks.reduce((least, t) => Math.min(least, t))) : null,
  };
}

/** How many agents have stopped and how many have not, after the session's end (`atEnd`): the grid's view
 *  line counts and the dashboard's counts cell, one function for both (dashboard DB-28). */
export function agentCounts({ instances, ends }: Facts): { readonly running: number; readonly finished: number } {
  let stopped = 0;
  for (const agent of instances.values()) if (finished(atEnd(agent, ends).life)) stopped += 1;
  return { running: instances.size - stopped, finished: stopped };
}

/** An unreported background shell task holds your turn off while now − its start is under this (dashboard DB-64). */
export const BG_TASK_HOLD_MS = 600000;

/**
 * What a session's settled facts say of its needs (dashboard §0), as times rather than ages, so a row that gives
 * up its pipeline keeps them as its last known state and its ages keep advancing. Taken at the dashboard's
 * clock, which `derive` needs for `stalled`; a released row's needs stay as they were taken (§5.1).
 */
export interface Needs {
  /** The end that stands, or null (`standingEnd` over `mainActivityAt`). */
  readonly ended: SessionEnd | null;
  /** The main thread's standing prompts, oldest first. */
  readonly mainPrompts: readonly number[];
  /** Each asking agent's standing prompts: one entry per agent whose active signals include `blocked`. */
  readonly agentPrompts: readonly (readonly number[])[];
  /** Each agent whose active signals include `stalled`, by its last event's time: the list's `◌ n stalled <age>`
   *  (dashboard §5.1), the age from the oldest, as the grid dates a stall from the agent's last event. */
  readonly stalls: readonly number[];
  readonly turn: TurnFacts;
  /** `mainActiveAt`: the newest main tick or call, which a turn-end line must be newer than. */
  readonly mainActiveAt: number | null;
}

/** A session's needs from its pipeline's facts, at `now`. An agent asks when `blocked` is among its active
 *  signals, never by its first signal, so one that errored while a prompt stands still asks. */
export function needsOf(facts: Facts, main: MainFacts, turn: TurnFacts, now: number): Needs {
  const agentPrompts: number[][] = [];
  const stalls: number[] = [];
  for (const raw of facts.instances.values()) {
    const agent = atEnd(raw, facts.ends);
    const { active } = derive(agent, now);
    if (active.includes('blocked')) agentPrompts.push(blockState(agent).open.map((block) => block.t));
    if (active.includes('stalled')) stalls.push(agent.life.last_t as number); // An agent exists because an event set it.
  }
  return {
    ended: standingEnd(facts, mainActivityAt(main)),
    mainPrompts: standingMainBlocks(main),
    agentPrompts,
    stalls,
    turn,
    mainActiveAt: mainActiveAt(main),
  };
}

/** Asking: not ended, and a main prompt or an asking agent stands (dashboard §0). */
export function asking(needs: Needs): boolean {
  return needs.ended === null && (needs.mainPrompts.length > 0 || needs.agentPrompts.length > 0);
}

/** Stalled: not ended, not asking, and an agent has gone quiet (dashboard §0). Marked and sorted, never counted. */
export function stalled(needs: Needs): boolean {
  return needs.ended === null && !asking(needs) && needs.stalls.length > 0;
}

/**
 * Your turn (dashboard §0, DB-59, DB-64, DB-66): the session does not need you and has not ended, its newest
 * turn-end line is newer than the main thread's last tick or call, that line had no background agent pending,
 * and no unreported background shell task is younger than `BG_TASK_HOLD_MS` at `now`, so a held turn can
 * begin as the clock passes, with no new line. A typed prompt is neither tick nor call: `›` stays until the
 * reply's first line.
 */
export function yourTurn(needs: Needs, now: number): boolean {
  if (needs.ended !== null || asking(needs) || stalled(needs)) return false;
  const { endedAt, agentsPending, tasks } = needs.turn;
  if (endedAt === null || agentsPending) return false;
  if (needs.mainActiveAt !== null && needs.mainActiveAt >= endedAt) return false;
  for (const start of tasks.values()) if (now - start < BG_TASK_HOLD_MS) return false;
  return true;
}

/** The newest standing prompt's start, main thread's or an agent's, or null: the header's age (DB-63). */
export function newestPrompt(needs: Needs): number | null {
  let newest: number | null = null;
  for (const t of [...needs.mainPrompts, ...needs.agentPrompts.flat()]) if (newest === null || t > newest) newest = t;
  return newest;
}
