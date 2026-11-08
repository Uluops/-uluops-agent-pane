// Stage 5: facts and signals in, the pane's view out (pipeline §1). The one input the layout reads:
// totals are worked out here, once, and the sprite's mood is read off the signal. Pure, and takes no
// `now`: time reached it through `derive`.
//
// `atEnd` runs first, so a session's end shows here as the stop it is.
import { blockState, finished, stopCause, type Signal, type Signals, type StopCause } from './derive.js';
import type { AgentFacts, FileFact, ReportFact, TokenFacts } from './fold.js';
import type { Doc } from './gate.js';

const TAPE: Readonly<Record<string, string>> = { read: '·', search: '∘', glob: '∗', edit: '▪', write: '█' };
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

export type FindingsState = 'pending' | 'known' | 'unavailable';
const FINDINGS: readonly FindingsState[] = ['pending', 'known', 'unavailable'];

export interface PaneView {
  readonly identity: Doc & { readonly version: string | null };
  readonly status: {
    readonly signal: Signal;
    readonly mood: string;
    readonly block_s: number | null;
    readonly error_kind: string | null;
    readonly stop: StopCause | null;
    /** Seconds since the agent's last event; with a call open, how long it has been open (D136). */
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
    report === null || !finished(life) ? 'pending' : FINDINGS.includes(said as FindingsState) ? (said as FindingsState) : 'unavailable';
  const shown = state === 'known' ? agent.findings : [];
  return {
    identity: { ...identity, version: typeof version === 'string' ? version : null },
    status: {
      signal: signals.signal,
      mood: DEFAULT_MOOD[signals.signal],
      block_s: signals.block_s,
      error_kind: agent.error_kind,
      stop: stopCause(life),
      quiet_s: signals.age_s,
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
  };
}
