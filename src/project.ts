// Stage 5: facts and signals in, the pane's view out (pipeline §1). The layout's main input, not its only
// one: the wave and life spans read the raw `Life` beside `PaneView`, for time across agents. Totals are
// worked out here, once, and the sprite's mood is read off the signal. Pure, and takes no `now`: time
// reached it through `derive`.
//
// `atEnd` runs first, so a session's end shows here as the stop it is.
import { blockSpans, blockState, finished, stopCause, stoppedAt, type BlockEnd, type Signal, type Signals, type StopCause } from './derive.js';
import type { AgentFacts, FileFact, ReportFact, TokenFacts, Trace } from './fold.js';
import type { Doc } from './gate.js';
import { HANDBACK } from './normalize.js';
import { TAPE } from '@uluops/agent-pane-theme/words';

const READ_OPS: readonly string[] = ['read', 'search', 'glob'];
const WRITE_OPS: readonly string[] = ['edit', 'write'];
const TAPE_CELLS = 16;
const THRASHING_EDITS = 8;

/** What the sprite shows for a signal. A theme can't change it, so state reads the same on every pane. */
const DEFAULT_MOOD: Readonly<Record<Signal, string>> = {
  error: 'error',
  blocked: 'waiting',
  done: 'done',
  stalled: 'working',
  long_tool: 'working',
  working: 'working',
};

/** The shell's word on its sources, for one view. Nothing here is a fact about an agent's work. */
export interface ViewHealth {
  /** False means the gate stopped the meter, so tokens print `—`. */
  readonly tokens: boolean;
  /** False means no record could have said a wait, so `waited` prints `—` (D124). */
  readonly hooks: boolean;
  /** By agent: records lost whole, from `Ingest.health` and `Facts.skipped` both. Totals and tally are short. */
  readonly skipped: ReadonlyMap<string, number>;
  /** By agent, then by what each was: tool blocks lost off lines that still counted. Only the tally is short. */
  readonly lostBlocks: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** By agent: the shell's label, never the transcript's (D74). No entry prints nothing. */
  readonly versions: ReadonlyMap<string, unknown>;
}

/** What the open pane's band draws (recorder spec §4): the facts as they are, times in ms. The band's
 *  honesty marks are not here: `apply_layout` reads them off the fields the meter and tally read (D205). */
export interface RecorderView {
  readonly trace: Trace;
  /** The start of the earliest call still open, the hand-back left out. Its letter comes from `trace`. */
  readonly open: number | null;
  /** Each block with its end, oldest first, without the id or subject the band has no use for. */
  readonly spans: readonly { readonly from: number; readonly to: number | null; readonly end: BlockEnd }[];
  readonly born: number;
  /** The stop, once the agent has stopped, after `atEnd`. */
  readonly stop: number | null;
  /**
   * When the request still open began, while one is (recorder spec D277): the agent's newest prompt or tool
   * result, once nothing has answered it, the agent is `working` (live, not blocked, quiet under 10
   * minutes) and no call is open, the hand-back included. Null otherwise. The band draws `⋯` from here to
   * its end. It is drawn from an absence of lines, so it says a request is open, not that tokens flow.
   */
  readonly writing: number | null;
}

export type FindingsState = 'pending' | 'known' | 'unavailable';
const FINDINGS: readonly FindingsState[] = ['pending', 'known', 'unavailable'];
const isFindingsState = (value: unknown): value is FindingsState => (FINDINGS as readonly unknown[]).includes(value);

export interface PaneView {
  /** `model` is the id the newest `token_delta` named, as the event carried it (D283); the header draws
   *  its short form (`HeaderNode.model`). */
  readonly identity: Doc & { readonly version: string | null; readonly model: string | null };
  readonly status: {
    readonly signal: Signal;
    readonly mood: string;
    readonly block_s: number | null;
    readonly error_kind: string | null;
    readonly stop: StopCause | null;
    /** Seconds since the agent's last event; while `long_tool` shows, how long the oldest open call has been open (D136). */
    readonly quiet_s: number | null;
  };
  readonly tokens: {
    readonly available: boolean;
    readonly accuracy: TokenFacts['accuracy'];
    readonly uncached_input: number;
    readonly cache_creation: number;
    readonly cache_read: number;
    readonly output: number;
    readonly thinking: number;
    readonly total_effective: number;
    readonly cache_share: number;
  };
  readonly files: readonly { readonly path: string; readonly tape: string; readonly thrashing: boolean }[];
  readonly findings: {
    readonly state: FindingsState;
    readonly trust: 'agent-reported' | null;
    readonly count: number;
    /** The count is a floor: the report listed more than were kept (D79, D142). */
    readonly cut: boolean;
    readonly items: readonly { readonly severity: unknown; readonly title: string }[];
  };
  readonly activity: {
    readonly tool_calls: number;
    readonly files: number;
    readonly reads: number;
    readonly writes: number;
    readonly bash: number;
    readonly mcp: number;
    readonly other: number;
    /** Null with no hooks: nothing could have recorded one (D124). */
    readonly waited_ms: number | null;
    readonly waited_estimated: boolean;
    readonly tally_estimated: boolean;
    readonly open_block: unknown;
    readonly block_s: number | null;
    readonly latest: string | null;
    readonly age_s: number | null;
  };
  readonly report: ReportFact | null;
  /** Null until a line of the agent's transcript is folded (D281): only an agent known from a hook or an
   *  inferred stop alone has none, and its band takes no rows. */
  readonly recorder: RecorderView | null;
}

function tally(rows: readonly FileFact[], ops: readonly string[]): number {
  return rows.filter((row) => row.ops.some((op) => ops.includes(op))).length;
}

function fileRow({ path, ops }: FileFact): PaneView['files'][number] {
  return {
    path,
    tape: ops
      .slice(-TAPE_CELLS)
      .map((op) => TAPE[op] ?? '')
      .join(''),
    thrashing: ops.filter((op) => WRITE_OPS.includes(op)).length >= THRASHING_EDITS,
  };
}

/** D281: from the agent's first transcript line, so its first request, and an agent that never calls a
 *  tool, have a band. `signals` says whether it is working, for `writing` (D277), rather than restating it. */
function recorder(agent: AgentFacts, signals: Signals): RecorderView | null {
  const { trace, tools, life } = agent;
  if (life.line_t === null) return null;
  const opens = [...tools.open.values()].filter(({ tool }) => tool !== HANDBACK).map(({ t }) => t);
  const { user_t: asked, assistant_t: answered } = life;
  const open = asked !== null && (answered === null || asked > answered);
  return {
    trace,
    open: opens.length > 0 ? opens.reduce((least, t) => Math.min(least, t)) : null,
    spans: blockSpans(agent).map(({ from, to, end }) => ({ from, to, end })),
    born: life.born_t ?? life.line_t, // Every event sets `born_t`, a line's included, so this is `born_t`.
    stop: finished(life) ? stoppedAt(life) : null,
    writing: open && signals.active.includes('working') && tools.open.size === 0 ? asked : null,
  };
}

export function project(agent: AgentFacts, signals: Signals, health: ViewHealth): PaneView {
  const { id, tokens: k, life, report, tools } = agent;
  const fresh = k.input - k.cached_input;
  const promptSide = fresh + k.cache_creation + k.cache_read;
  const skipped = health.skipped.get(id) ?? 0;
  const lostBlocks = [...(health.lostBlocks.get(id)?.values() ?? [])].reduce((sum, n) => sum + n, 0);
  const blocks = blockState(agent);
  const version = health.versions.get(id);
  const { version: _transcriptVersion, ...identity } = agent.identity;
  // Pending until the report is read, which is after the stop, and again if the agent wakes.
  const said = report?.findings;
  // A report's own word for its findings, if it is one of ours; anything else reads unavailable, never pending.
  const state: FindingsState =
    report === null || !finished(life) ? 'pending' : isFindingsState(said) ? said : 'unavailable';
  const shown = state === 'known' ? agent.findings : [];
  return {
    identity: { ...identity, version: typeof version === 'string' ? version : null, model: agent.model?.id ?? null },
    status: {
      signal: signals.signal,
      mood: DEFAULT_MOOD[signals.signal],
      block_s: signals.block_s,
      error_kind: agent.error_kind,
      stop: stopCause(life),
      // The `in tool` age is the oldest open call's, not the quiet time: a second call's event resets quiet,
      // and D136 says a call open that long (e564b54c). A stall keeps the quiet time.
      quiet_s: signals.signal === 'long_tool' ? signals.tool_s : signals.age_s,
    },
    tokens: {
      available: health.tokens,
      accuracy: skipped > 0 ? 'estimated' : k.accuracy,
      uncached_input: fresh,
      cache_creation: k.cache_creation,
      cache_read: k.cache_read,
      output: k.output,
      thinking: k.thinking,
      total_effective: fresh + k.cache_creation + k.output,
      cache_share: promptSide > 0 ? k.cache_read / promptSide : 0,
    },
    files: agent.files.map(fileRow),
    findings: {
      state,
      trust: state === 'known' ? 'agent-reported' : null,
      count: shown.length,
      cut: state === 'known' && report?.cut === true,
      items: shown.map(({ severity, title }) => ({ severity, title })),
    },
    activity: {
      tool_calls: tools.count,
      files: agent.files.length,
      reads: tally(agent.files, READ_OPS),
      writes: tally(agent.files, WRITE_OPS),
      bash: tools.bash,
      mcp: tools.mcp,
      other: tools.other,
      waited_ms: health.hooks ? blocks.waited_ms : null,
      waited_estimated: blocks.inferred,
      tally_estimated: skipped > 0 || lostBlocks > 0,
      open_block: blocks.open[0]?.subject ?? null,
      block_s: signals.block_s,
      latest: agent.latest,
      age_s: signals.age_s,
    },
    report,
    recorder: recorder(agent, signals),
  };
}
