import { type Doc } from './gate.js';
import { type PaneEvent } from './normalize.js';
import { type Severity } from './severity.js';
import type { Source } from './agent-pane-theme/words.js';
export type { Severity } from './severity.js';
declare const TOKEN_KEYS: readonly ["input", "cached_input", "cache_creation", "cache_read", "output", "thinking"];
type TokenKey = (typeof TOKEN_KEYS)[number];
export type TokenFacts = Readonly<Record<TokenKey, number>> & {
    readonly accuracy: 'exact' | 'estimated';
};
export interface FileFact {
    readonly path: string;
    readonly ops: readonly string[];
}
export interface ToolFacts {
    readonly open: ReadonlyMap<string, {
        readonly tool: string;
        readonly t: number;
    }>;
    readonly count: number;
    readonly bash: number;
    readonly mcp: number;
    readonly other: number;
}
export interface BlockFact {
    readonly subject: unknown;
    readonly t: number;
}
export interface ReportFact {
    readonly ready: true;
    readonly ref: string;
    readonly bytes: number;
    readonly store: string;
    readonly sha256_prefix: string;
    readonly findings: unknown;
    /** The block listed more than its kept findings (D79, D142). */
    readonly cut: boolean;
    readonly verdict_summary: unknown;
    /** Where the text sits (recorder spec §6.6): the verdict's prefix and the body's label read this one
     *  value. Null when the event names none, or one that is not ours: drawn `(source unknown)`. */
    readonly source: Source | null;
}
export interface FindingFact {
    readonly severity: Severity | undefined;
    readonly title: string;
}
export interface Life {
    readonly born_t: number | null;
    readonly last_t: number | null;
    /** The last tool start or start. A handback isn't activity, and nor is a block (D123). */
    readonly act_t: number | null;
    /** The last request, whatever it did: a retry that answers in text starts no tool. */
    readonly request_t: number | null;
    readonly start_t: number | null;
    /** The last stop a line or the session said. */
    readonly done_t: number | null;
    /** The last stop that was an interrupt, so a pane can say what ended the agent (D127). */
    readonly interrupt_t: number | null;
    /** Set when reading, by `atEnd`: the session's end, where that is what stopped the agent. */
    readonly end_t: number | null;
    /** The last stop only a `meta.json` flag said, kept apart because it's weaker. */
    readonly flag_t: number | null;
    readonly error_t: number | null;
    /** Each new request, in time order: a sign a prompt is over. Tool calls aren't one. */
    readonly ticks: readonly number[];
    /** Each result a person answered, in time order. */
    readonly answers: readonly number[];
    /** Every direct stop, in time order, once each (recorder spec D213). `done_t` keeps only the latest, so
     *  without these a woken agent that stopped again could not say when it woke. A flag stop isn't one: it
     *  can land after a quick wake. A set, so which source said it first changes nothing. */
    readonly stops: readonly number[];
    /** The newest prompt or tool result: an `agent_spawned` or a `tool_call` end (recorder spec D277). */
    readonly user_t: number | null;
    /** The newest sign a response landed: a `tool_call` start, a `file_touched`, an `agent_error`, or a
     *  `token_delta` at its last line (`to_ms`, clamped as its spend is). Above `user_t`, no request is open (D277). */
    readonly assistant_t: number | null;
    /** The first event read off a transcript line: an `agent_spawned`, `token_delta`, `tool_call` or
     *  `file_touched`. A minimum, so order-free. The band exists from here (D281); a hook's `blocked` or an
     *  inferred `agent_done` sets `born_t` but not this. */
    readonly line_t: number | null;
}
/** How long a stop must stand before what follows is a wake, not a quick reply (recorder spec D213). */
export declare const DORMANT_MS = 600000;
/** A call's class on the recorder's tools lane, by tool name (recorder spec D199). */
export type ToolClass = 'read' | 'write' | 'bash' | 'mcp' | 'agent' | 'other';
export type FileOp = 'read' | 'search' | 'glob' | 'edit' | 'write';
export interface Bucket {
    readonly starts: Readonly<Record<ToolClass, number>>;
    /** A call was open somewhere in this bucket, written at the call's end. */
    readonly busy: boolean;
    readonly ops: Readonly<Record<FileOp, number>>;
    /** Effective tokens: the meter's `total_effective` basis. */
    readonly spend: number;
}
/**
 * The flight recorder's fact (recorder spec §2, D184): what happened when, in buckets of
 * `1 s × 2^level` keyed `floor(t_ms / width)` from the epoch, so a key never depends on which event
 * came first. Before a write would make the keys span more than `K`, the level rises and buckets
 * `2j` and `2j+1` merge into `j`: sums add and `busy` ORs. Bounded for any lifetime, and the same for
 * any order of the same events, provided each call's start folds before its end (§2.1, measured, not
 * enforced).
 */
export interface Trace {
    readonly level: number;
    /** `[key, bucket]`, keys ascending. A plain array, so a view writes it to JSON as it is. */
    readonly buckets: readonly (readonly [number, Bucket])[];
}
export interface AgentFacts {
    readonly id: string;
    readonly identity: Doc;
    readonly tokens: TokenFacts;
    readonly files: readonly FileFact[];
    readonly findings: readonly FindingFact[];
    readonly report: ReportFact | null;
    readonly tools: ToolFacts;
    readonly latest: string | null;
    readonly error_kind: string | null;
    readonly blocks: ReadonlyMap<string, BlockFact>;
    readonly life: Life;
    readonly trace: Trace;
    /** The newest model a `token_delta` named, with its `t_ms`: the largest pair by time, then by id, so
     *  arrival order can't change it (recorder spec D283). Null until the first response names one. */
    readonly model: {
        readonly t: number;
        readonly id: string;
    } | null;
}
export interface SessionEnd {
    readonly t: number;
    readonly reason: string;
}
export interface Facts {
    readonly seen: ReadonlySet<string>;
    readonly instances: ReadonlyMap<string, AgentFacts>;
    /** Every `session_ended`, sorted by time then reason, at most `MAX_ENDS` and the latest (D287): a session
     *  resumed under its own id ends more than once. */
    readonly ends: readonly SessionEnd[];
    /** Events that failed here, per agent: a short total, which `health` turns into `~` (D81). */
    readonly skipped: ReadonlyMap<string, number>;
}
export declare const NO_FACTS: Facts;
/** D328: the identity with `agent_type` and `profile` filled from `profiles.json` for its name, each only where the
 *  start record carried none (the event contract's own fields, §4, which an adapter that knows them may set). One
 *  join in `fold`, so both front ends join alike. A `Map` lookup, so a name like `__proto__` joins nothing. A name
 *  is a claim, not a proof (§8.4.1). */
export declare function withProfile(identity: Doc): Doc;
/** In time order, whichever arrived first, so replays give the same facts and not just the same set. */
export declare function inOrder(times: readonly number[], t: number): readonly number[];
/**
 * The last wake (recorder spec D213): the first sign of life after a stop that stood `DORMANT_MS` or more,
 * followed by a tool start, or null if the agent never woke. A session's end inside the life counts as a
 * stop, so pass every end's time from the facts (D287: each end the session had, not only the agent's own,
 * because an agent cut at the first end and woken after it has two stops inside its life). Read from the
 * life before `atEnd`, which writes that end into `done_t` and `ticks`. Scans back from the latest stop: a stop with nothing after it is the agent's end,
 * and a quick reply joins the turns either side of it, so the latest dormant wake is the one that counts.
 */
export declare function wakeOf(life: Life, ends: readonly number[]): number | null;
/**
 * The most session ends `Facts.ends` keeps, the latest ones (security run #40). Each `SessionEnd` is a spool
 * line with its own event id, so a spool of distinct ids grew the list without bound, with an O(n) insert and
 * a scan per agent on every frame. A real session ends a handful of times. Past this many, an agent cut at a
 * dropped end is stopped by a later one instead: the reading from before D287, a stated limit.
 */
export declare const MAX_ENDS = 64;
export declare function foldAll(facts: Facts, events: readonly PaneEvent[]): Facts;
export declare function fold(facts: Facts, event: PaneEvent): Facts;
