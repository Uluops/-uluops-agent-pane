// Stage 2: facts from events (spec §5.4). No clock and no interpretation: "working" is never said
// here. Times are running maxima, or kept in time order, so `derive` can compare them and which
// source arrived first decides nothing. Pure from outside: what it's given is never changed.
//
// `fold` is `foldAll` of one event. A run is folded in batches because what grows with the session is
// `seen` and each agent's lists, and a batch copies each once (`Draft`). Copied per event, `seen` made the
// prototype's fold super-linear (MS-6), and the lists made this one so: an agent of 32,000 calls took 21 s,
// and `follow` could not be quit meanwhile (ship run #84).
import { isDoc, type Doc } from './gate.js';
import { count, FILE_TOOLS, HANDBACK, NAMES_A_MODEL, type PaneEvent } from './normalize.js';
import { SEVERITIES, type Severity } from './severity.js';
import { PROFILES } from './shipped.js';
import { spread } from './spread.js';
import { SOURCES } from './words.js';
import type { Source } from '@uluops/agent-pane-theme/words';

export type { Severity } from './severity.js';

/** Tools known to have no side effects of their own, so any other tool counts as `other`. */
const QUIET: ReadonlySet<string> = new Set([
  ...Object.keys(FILE_TOOLS),
  'Agent',
  HANDBACK,
  'TodoWrite',
  'ToolSearch',
  'Skill',
  'AskUserQuestion',
  'WebFetch',
  'WebSearch',
]);
const TOKEN_KEYS = ['input', 'cached_input', 'cache_creation', 'cache_read', 'output', 'thinking'] as const;
const ACCURACIES = ['exact', 'estimated'] as const;

type TokenKey = (typeof TOKEN_KEYS)[number];

export type TokenFacts = Readonly<Record<TokenKey, number>> & { readonly accuracy: 'exact' | 'estimated' };

export interface FileFact {
  readonly path: string;
  readonly ops: readonly string[];
}

export interface ToolFacts {
  readonly open: ReadonlyMap<string, { readonly tool: string; readonly t: number }>;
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
export const DORMANT_MS = 600000;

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
  readonly model: { readonly t: number; readonly id: string } | null;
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

export const NO_FACTS: Facts = { seen: new Set(), instances: new Map(), ends: [], skipped: new Map() };

function newAgent(id: string): AgentFacts {
  return {
    id,
    identity: { name: '?' },
    tokens: { input: 0, cached_input: 0, cache_creation: 0, cache_read: 0, output: 0, thinking: 0, accuracy: 'exact' },
    files: [],
    findings: [],
    report: null,
    tools: { open: new Map(), count: 0, bash: 0, mcp: 0, other: 0 },
    latest: null,
    error_kind: null,
    blocks: new Map(),
    life: {
      born_t: null,
      last_t: null,
      act_t: null,
      request_t: null,
      start_t: null,
      done_t: null,
      interrupt_t: null,
      end_t: null,
      flag_t: null,
      error_t: null,
      ticks: [],
      answers: [],
      stops: [],
      user_t: null,
      assistant_t: null,
      line_t: null,
    },
    trace: { level: 0, buckets: [] },
    model: null,
  };
}

/** The most keys a trace may span (recorder spec §2.2): 15 hours fits in 425 buckets at level 7. */
const K = 512;
const CLASSES: readonly ToolClass[] = ['read', 'write', 'bash', 'mcp', 'agent', 'other'];
const OPS: readonly FileOp[] = ['read', 'search', 'glob', 'edit', 'write'];
const READ_OPS: ReadonlySet<string> = new Set(['read', 'search', 'glob']);

// Typed reads of event data, by the event contract (event-0.3, `schemas/`). Events come from this
// package's own stages, so a wrong type means a stage or the schema moved: each read throws, inside
// `foldAll`'s `try`, and the event is skipped and counted rather than folded with an `undefined` where a
// string was promised (ship tracker run #24, type-safety-validator).
function text(data: Doc, key: string): string {
  const value = data[key];
  if (typeof value !== 'string') throw new Error(`${key}: not a string`);
  return value;
}

/** A count: a whole number, not below 0 (the schema's `integer` with `minimum: 0`). */
function whole(data: Doc, key: string): number {
  const value = data[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(`${key}: not a count`);
  return value;
}

function oneOf<T extends string>(data: Doc, key: string, values: readonly T[]): T {
  const found = values.find((value) => value === data[key]);
  if (found === undefined) throw new Error(`${key}: not one of ${values.join(', ')}`);
  return found;
}

/** An optional enum: absent is undefined; present and outside the list throws. */
function maybeOneOf<T extends string>(data: Doc, key: string, values: readonly T[]): T | undefined {
  return data[key] === undefined ? undefined : oneOf(data, key, values);
}

function docOf(data: Doc, key: string): Doc {
  const value = data[key];
  if (!isDoc(value)) throw new Error(`${key}: not an object`);
  return value;
}

/** An optional list of objects: absent is empty; anything but an array of objects throws. */
function docsOf(data: Doc, key: string): readonly Doc[] {
  const value = data[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isDoc)) throw new Error(`${key}: not a list of objects`);
  return value;
}
const zeroes = <T extends string>(keys: readonly T[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<T, number>;
const EMPTY: Bucket = { starts: zeroes(CLASSES), busy: false, ops: zeroes(OPS), spend: 0 };

/** One test each for a shell call and an MCP call, so the tool counts and the trace's classes can't disagree. */
const isBash = (tool: string) => tool.toLowerCase() === 'bash';
const isMcp = (tool: string) => tool.startsWith('mcp__');

/** NotebookEdit is a `write` by name, though its file op is `edit` (D199). */
function classOf(tool: string): ToolClass {
  const op = Object.hasOwn(FILE_TOOLS, tool) ? FILE_TOOLS[tool] : undefined;
  if (op !== undefined) return READ_OPS.has(op) ? 'read' : 'write';
  if (isBash(tool)) return 'bash';
  if (isMcp(tool)) return 'mcp';
  return tool === 'Agent' ? 'agent' : 'other';
}

const keyAt = (t: number, level: number) => Math.floor(t / (1000 * 2 ** level));

function merged(a: Bucket, b: Bucket): Bucket {
  const x = a.starts;
  const y = b.starts;
  const p = a.ops;
  const q = b.ops;
  return {
    starts: { read: x.read + y.read, write: x.write + y.write, bash: x.bash + y.bash, mcp: x.mcp + y.mcp, agent: x.agent + y.agent, other: x.other + y.other },
    busy: a.busy || b.busy,
    ops: { read: p.read + q.read, search: p.search + q.search, glob: p.glob + q.glob, edit: p.edit + q.edit, write: p.write + q.write },
    spend: a.spend + b.spend,
  };
}

/** One level up: `floor(floor(t / w) / 2) = floor(t / 2w)`, so the result is the same in any order. */
function risen({ level, buckets }: Trace): Trace {
  const out: [number, Bucket][] = [];
  for (const [key, bucket] of buckets) {
    const j = Math.floor(key / 2);
    const last = out[out.length - 1];
    if (last !== undefined && last[0] === j) last[1] = merged(last[1], bucket);
    else out.push([j, bucket]);
  }
  return { level: level + 1, buckets: out };
}

/** First index whose key is at least `key`. */
function indexOf(buckets: Trace['buckets'], key: number): number {
  let lo = 0;
  let hi = buckets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((buckets[mid] as readonly [number, Bucket])[0] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** One write to a trace, taken as its event folds (§2.1). `foldAll` applies a batch's writes in order on
 *  one private copy per agent, which gives what writing each event alone gives, without a copy per event. */
interface TraceWrite {
  readonly from: number;
  readonly to: number;
  readonly change: (bucket: Bucket) => Bucket;
}

/** One change per class and per op, made once, so a start or a file write allocates no function of its own. A
 *  spend write does: `spent(share)` closes over its share, one per 1-second key. */
const STARTED = Object.fromEntries(
  CLASSES.map((kind) => [
    kind,
    (b: Bucket): Bucket => {
      const starts = { ...b.starts };
      starts[kind] += 1;
      return { starts, busy: b.busy, ops: b.ops, spend: b.spend };
    },
  ]),
) as Readonly<Record<ToolClass, (b: Bucket) => Bucket>>;
const TOUCHED = Object.fromEntries(
  OPS.map((op) => [
    op,
    (b: Bucket): Bucket => {
      const ops = { ...b.ops };
      ops[op] += 1;
      return { starts: b.starts, busy: b.busy, ops, spend: b.spend };
    },
  ]),
) as Readonly<Record<FileOp, (b: Bucket) => Bucket>>;
const spent = (spend: number) => (b: Bucket): Bucket => ({ starts: b.starts, busy: b.busy, ops: b.ops, spend: b.spend + spend });
const busied = (b: Bucket): Bucket => (b.busy ? b : { starts: b.starts, busy: true, ops: b.ops, spend: b.spend });

/** An optional time: absent is undefined; present, it must be a whole number of milliseconds. */
function maybeTime(data: Doc, key: string): number | undefined {
  const value = data[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error(`${key}: not a time`);
  return value;
}

/**
 * Where a `token_delta`'s spend lands (recorder spec §3.9): over `[from_ms, to_ms]` when it has both, a
 * point at `to_ms` with only that (a cut start), and a point at `t_ms` otherwise (an event from before
 * P-f, or a line `ingest` could not mark). Clamped in this order, as busy writes clamp: `to_ms` up to
 * `t_ms`, then `from_ms` down to `to_ms`. The schema cannot compare two fields, so the check is here.
 */
function spendSpan(data: Doc, t: number): readonly [number, number] {
  const from = maybeTime(data, 'from_ms');
  const given = maybeTime(data, 'to_ms');
  if (given === undefined) return [t, t];
  const to = Math.max(given, t);
  return from === undefined ? [to, to] : [Math.min(from, to), to];
}

/**
 * What an event writes to its agent's trace: none, or one write each. A start counts its class; an end
 * marks its call busy from its start to its end, clamped to the start (D149); the hand-back writes
 * nothing; spend is one write per 1-second key its generation meets, in whole tokens (D280), and none when it
 * is not positive (see `spread`). Read before
 * the fold changes the draft: the end needs the start `toolFacts` deletes. It throws where the event is
 * malformed, inside `foldAll`'s `try`, so a failed event moves no fact and no trace.
 */
function traceWrites({ open }: Draft, { type, data, t_ms: t }: PaneEvent): readonly TraceWrite[] {
  if (type === 'token_delta') {
    // The meter's `total_effective` basis (`project`): fresh input, cache writes and output. Thinking is inside output.
    const spend = count(data['input']) - count(data['cached_input']) + count(data['cache_creation']) + count(data['output']);
    const [from, to] = spendSpan(data, t);
    // A share's key at level 0 is its key at any level, `floor(k / 2^level)`, so where it lands is order-free.
    return spread(spend, from, to).map(([key, share]) => ({ from: key * 1000, to: key * 1000, change: spent(share) }));
  }
  if (type === 'file_touched') {
    return [{ from: t, to: t, change: TOUCHED[oneOf(data, 'op', OPS)] }];
  }
  if (type !== 'tool_call') return [];
  if (data['phase'] === 'start') {
    const tool = text(data, 'tool');
    return tool === HANDBACK ? [] : [{ from: t, to: t, change: STARTED[classOf(tool)] }];
  }
  // An end with no start writes nothing: `lostBlocks` counts the start lost to the gate.
  const start = open.get(text(data, 'call_id'));
  if (start === undefined || start.tool === HANDBACK) return [];
  return [{ from: start.t, to: Math.max(start.t, t), change: busied }];
}

/**
 * Applies writes in order to a copy of `trace`. Before each, the level rises until the keys in use and
 * the ones the write touches span at most `K`, so a long busy write is never cut part way (§2.2). Each
 * write changes every bucket from `from`'s key to `to`'s key, making the missing ones.
 */
function written(trace: Trace, writes: readonly TraceWrite[]): Trace {
  let { level } = trace;
  let buckets: (readonly [number, Bucket])[] = [...trace.buckets];
  for (const { from, to, change } of writes) {
    let lo = keyAt(from, level);
    let hi = keyAt(to, level);
    while (Math.max(buckets[buckets.length - 1]?.[0] ?? hi, hi) - Math.min(buckets[0]?.[0] ?? lo, lo) >= K) {
      ({ level, buckets } = risen({ level, buckets }) as { level: number; buckets: [number, Bucket][] });
      lo = keyAt(from, level);
      hi = keyAt(to, level);
    }
    const tail = buckets[buckets.length - 1];
    if (lo === hi && (tail === undefined || tail[0] < lo)) {
      buckets.push([lo, change(EMPTY)]); // Most writes: a new key after the last,
      continue;
    }
    if (lo === hi && tail !== undefined && tail[0] === lo) {
      buckets[buckets.length - 1] = [lo, change(tail[1])]; // or the last key again.
      continue;
    }
    const start = indexOf(buckets, lo);
    const end = indexOf(buckets, hi + 1);
    const one = buckets[start];
    if (lo === hi && end === start + 1 && one !== undefined) {
      buckets[start] = [lo, change(one[1])]; // A key already in use.
      continue;
    }
    const fresh = change(EMPTY); // Buckets are never changed in place, so the missing keys can share one.
    const middle: [number, Bucket][] = [];
    for (let key = lo, at = start; key <= hi; key += 1) {
      const held = buckets[at];
      if (at < end && held !== undefined && held[0] === key) {
        middle.push([key, change(held[1])]);
        at += 1;
      } else {
        middle.push([key, fresh]);
      }
    }
    buckets.splice(start, end - start, ...middle);
  }
  return { level, buckets };
}

function spawnedFacts(agent: AgentFacts, data: Doc): AgentFacts {
  // Merge, never reset: a later start with no label (a wake) can't erase what an earlier one carried.
  // `unknown` is the placeholder for no name, so it only fills a name that isn't set yet.
  const { name, ...rest } = docOf(data, 'agent');
  const known = agent.identity['name'] !== '?';
  const task = Object.hasOwn(data, 'task_summary') ? { task_summary: data['task_summary'] } : {};
  const identity: Doc = { ...agent.identity, ...rest, ...(typeof name !== 'string' || (name === 'unknown' && known) ? {} : { name }), ...task };
  return { ...agent, identity: withProfile(identity) };
}

/** D328: the identity with `agent_type` and `profile` filled from `profiles.json` for its name, each only where the
 *  start record carried none (the event contract's own fields, §4, which an adapter that knows them may set). One
 *  join in `fold`, so both front ends join alike. A `Map` lookup, so a name like `__proto__` joins nothing. A name
 *  is a claim, not a proof (§8.4.1). */
export function withProfile(identity: Doc): Doc {
  const name = identity['name'];
  const row = typeof name === 'string' ? PROFILES.get(name) : undefined;
  if (row === undefined) return identity;
  // Absent or null is not supplied (run #50): a start record may carry `agent_type: null` before a type is known.
  const type = identity['agent_type'] != null ? {} : { agent_type: row.agent_type };
  const profile = identity['profile'] != null || row.profile === undefined ? {} : { profile: row.profile };
  return { ...identity, ...type, ...profile };
}

function tokenFacts(agent: AgentFacts, data: Doc, t: number): AgentFacts {
  const sum = (key: TokenKey) => agent.tokens[key] + count(data[key]);
  const added = Object.fromEntries(TOKEN_KEYS.map((key) => [key, sum(key)])) as Record<TokenKey, number>;
  // Read without throwing, unlike `accuracy`: a model that isn't a string must never cost the spend (D283).
  const named = data['model'];
  const { model } = agent;
  const newer = typeof named === 'string' && NAMES_A_MODEL.test(named) && (model === null || t > model.t || (t === model.t && named > model.id));
  // The canary's word on the run so far, not a latch: it clears when output falls (§5.5).
  return { ...agent, tokens: { ...added, accuracy: oneOf(data, 'accuracy', ACCURACIES) }, model: newer ? { t, id: named } : model };
}

/**
 * One agent's lists while a batch folds: private to that `foldAll` call and changed in place, then put into
 * the facts once by `sealed`. The agent's own lists stay as they were until then, so only the draft is read
 * for them meanwhile. A reader below takes every value it needs before it changes anything, so an event that
 * throws leaves the draft as it was.
 */
interface Draft {
  readonly open: Map<string, { readonly tool: string; readonly t: number }>;
  readonly blocks: Map<string, BlockFact>;
  /** Each path's ops, the path touched last at the end. */
  readonly files: Map<string, string[]>;
  /** The times this batch adds, in the order they came: `sealed` sorts them in. */
  readonly ticks: number[];
  readonly answers: number[];
  readonly stops: number[];
  writes: TraceWrite[];
}

function draftOf({ tools, blocks, files }: AgentFacts): Draft {
  return {
    open: new Map(tools.open),
    blocks: new Map(blocks),
    files: new Map([...files].reverse().map(({ path, ops }) => [path, [...ops]])),
    ticks: [],
    answers: [],
    stops: [],
    writes: [],
  };
}

/** `held` with `added`, in time order whichever came first, so replays give the same facts and not just the same set. */
function inTime(held: readonly number[], added: readonly number[]): readonly number[] {
  return added.length === 0 ? held : [...held, ...added].sort((a, b) => a - b);
}

/** The agent with its draft's lists in it. The draft is not used again. */
function sealed(agent: AgentFacts, draft: Draft): AgentFacts {
  const { life, tools, trace } = agent;
  return {
    ...agent,
    files: [...draft.files].reverse().map(([path, ops]) => ({ path, ops })),
    tools: { ...tools, open: draft.open },
    blocks: draft.blocks,
    life: {
      ...life,
      ticks: inTime(life.ticks, draft.ticks),
      answers: inTime(life.answers, draft.answers),
      stops: draft.stops.length === 0 ? life.stops : [...new Set(inTime(life.stops, draft.stops))],
    },
    trace: draft.writes.length === 0 ? trace : written(trace, draft.writes),
  };
}

function fileFacts(agent: AgentFacts, data: Doc, { files }: Draft): AgentFacts {
  const path = text(data, 'path');
  const op = text(data, 'op'); // Which ops the contract allows is `traceWrites`' check, on the same event, first.
  const ops = files.get(path) ?? [];
  ops.push(op);
  files.delete(path); // Set again, it goes last: the path touched last.
  files.set(path, ops);
  const tool = (agent.latest ?? '').split(' ')[0] || op;
  return { ...agent, latest: `${tool} ${path}` };
}

function toolFacts(agent: AgentFacts, data: Doc, t: number, { open }: Draft): AgentFacts {
  const { tools } = agent;
  const call = text(data, 'call_id');
  if (data['phase'] !== 'start') {
    open.delete(call);
    return agent;
  }
  const tool = text(data, 'tool');
  const bash = isBash(tool);
  const mcp = isMcp(tool);
  const other = !bash && !mcp && !QUIET.has(tool);
  open.set(call, { tool, t });
  return {
    ...agent,
    // The hand-back is the agent stopping, not something it did, so the latest action stays put (D133).
    latest: tool === HANDBACK ? agent.latest : tool,
    tools: {
      open: tools.open,
      count: tools.count + 1,
      bash: tools.bash + (bash ? 1 : 0),
      mcp: tools.mcp + (mcp ? 1 : 0),
      other: tools.other + (other ? 1 : 0),
    },
  };
}

function reportFacts(agent: AgentFacts, data: Doc): AgentFacts {
  const items = docsOf(data, 'items');
  // A later report replaces the earlier one, findings and all.
  return {
    ...agent,
    findings: items.map((item) => ({ severity: maybeOneOf(item, 'severity', SEVERITIES), title: text(item, 'title') })),
    report: {
      ready: true,
      ref: text(data, 'report_id'),
      bytes: whole(data, 'bytes'),
      store: text(data, 'store'),
      sha256_prefix: text(data, 'sha256').slice(0, 8),
      findings: data['findings'],
      cut: data['items_cut'] === true,
      verdict_summary: data['verdict_summary'],
      // Not `oneOf`: a source that isn't ours is a fact with no source, not a record to skip.
      source: SOURCES.find((source) => source === data['source']) ?? null,
    },
  };
}

function applied(agent: AgentFacts, event: PaneEvent, draft: Draft): AgentFacts {
  const { data, t_ms: t } = event;
  switch (event.type) {
    case 'agent_spawned':
      return spawnedFacts(agent, data);
    case 'token_delta':
      return tokenFacts(agent, data, t);
    case 'file_touched':
      return fileFacts(agent, data, draft);
    case 'tool_call':
      return toolFacts(agent, data, t, draft);
    case 'blocked':
      draft.blocks.set(text(data, 'block_id'), { subject: data['subject'], t });
      return agent;
    case 'agent_error':
      // The latest kind rides into the full header's lead slot on `error` (D107).
      return { ...agent, error_kind: text(data, 'kind') };
    case 'report_ready':
      return reportFacts(agent, data);
    default:
      return agent;
  }
}

function high(held: number | null, t: number): number {
  return held === null ? t : Math.max(held, t);
}

/** `times` with `t` in its place in time order. */
export function inOrder(times: readonly number[], t: number): readonly number[] {
  let at = times.length;
  while (at > 0 && (times[at - 1] as number) > t) at -= 1;
  return [...times.slice(0, at), t, ...times.slice(at)];
}

/** `inOrder` for a set: a time already held is not added again. */
function inSet(times: readonly number[], t: number): readonly number[] {
  return times.includes(t) ? times : inOrder(times, t);
}

/**
 * The last wake (recorder spec D213): the first sign of life after a stop that stood `DORMANT_MS` or more,
 * followed by a tool start, or null if the agent never woke. A session's end inside the life counts as a
 * stop, so pass every end's time from the facts (D287: each end the session had, not only the agent's own,
 * because an agent cut at the first end and woken after it has two stops inside its life). Read from the
 * life before `atEnd`, which writes that end into `done_t` and `ticks`. Scans back from the latest stop: a stop with nothing after it is the agent's end,
 * and a quick reply joins the turns either side of it, so the latest dormant wake is the one that counts.
 */
export function wakeOf(life: Life, ends: readonly number[]): number | null {
  const stops = ends.reduce((held, end) => (life.born_t !== null && end > life.born_t ? inSet(held, end) : held), life.stops);
  for (let k = stops.length - 1; k >= 0; k -= 1) {
    const stop = stops[k] as number;
    if (life.act_t === null || life.act_t <= stop) continue;
    const next = life.ticks.find((t) => t > stop && !stops.includes(t));
    if (next !== undefined && next - stop >= DORMANT_MS) return next;
  }
  return null;
}

function lived(life: Life, event: PaneEvent, draft: Draft): Life {
  const { type, data, t_ms: t } = event;
  // A block isn't activity: its stamp is taken by an async hook, and can land after the agent's last
  // line. A real wake needs no help, because a call's own line comes before its prompt (D123).
  const callStart = type === 'tool_call' && data['phase'] === 'start';
  const started = type === 'agent_spawned' || callStart;
  const acts = started && data['tool'] !== HANDBACK;
  // Any sign the agent has moved on, for a block with no answer on record. Tool calls don't count, at
  // either end: a parallel call's result lands during the prompt, and its tool_use line can too (P0b).
  // Only a new request means the prompt is over. From 2.1.311 a repeat line of one message emits no
  // delta (0 of 16,135); 2.1.280 and 281 wrote partial output on later lines, so there one can end a
  // block early (§5.2.2).
  const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';
  const answered = type === 'tool_call' && data['answered'] === true;
  const flag = type === 'agent_done' && event.source?.inferred === true;
  const direct = type === 'agent_done' && !flag;
  // D277: a prompt or a result opens a request. A call, a file, the spend's last line or an API error says
  // it was answered: an error is the API's answer, and its retry writes no new prompt (run #35, F1).
  const user = type === 'agent_spawned' || (type === 'tool_call' && !callStart);
  const answeredAt = type === 'token_delta' ? spendSpan(data, t)[1] : callStart || type === 'file_touched' || type === 'agent_error' ? t : null;
  const line = type === 'agent_spawned' || type === 'token_delta' || type === 'tool_call' || type === 'file_touched';
  if (moved) draft.ticks.push(t);
  if (answered) draft.answers.push(t);
  if (direct) draft.stops.push(t);
  return {
    ...life,
    born_t: life.born_t === null ? t : Math.min(life.born_t, t),
    last_t: high(life.last_t, t),
    act_t: acts ? high(life.act_t, t) : life.act_t,
    request_t: type === 'token_delta' ? high(life.request_t, t) : life.request_t,
    start_t: type === 'agent_spawned' ? high(life.start_t, t) : life.start_t,
    done_t: direct ? high(life.done_t, t) : life.done_t,
    interrupt_t: direct && data['interrupted'] === true ? high(life.interrupt_t, t) : life.interrupt_t,
    flag_t: flag ? high(life.flag_t, t) : life.flag_t,
    error_t: type === 'agent_error' ? high(life.error_t, t) : life.error_t,
    user_t: user ? high(life.user_t, t) : life.user_t,
    assistant_t: answeredAt === null ? life.assistant_t : high(life.assistant_t, answeredAt),
    line_t: line ? (life.line_t === null ? t : Math.min(life.line_t, t)) : life.line_t,
  };
}

/**
 * The most trace writes `foldAll` holds for one agent before it applies them (run #34, security F1). A
 * message can make up to 901 (a 900 s spread), so a batch read from one 8 MiB chunk of crafted lines could
 * otherwise hold tens of millions until the batch ends. Writes are applied in the order they were made, so
 * applying them in runs gives the trace applying them at once gives: this bounds memory, not the result.
 */
const HELD_WRITES = 4096;

/**
 * The most session ends `Facts.ends` keeps, the latest ones (security run #40). Each `SessionEnd` is a spool
 * line with its own event id, so a spool of distinct ids grew the list without bound, with an O(n) insert and
 * a scan per agent on every frame. A real session ends a handful of times. Past this many, an agent cut at a
 * dropped end is stopped by a later one instead: the reading from before D287, a stated limit.
 */
export const MAX_ENDS = 64;

/** `ends` with one more, kept by time then reason so arrival order decides nothing, and cut to `MAX_ENDS` (D287). */
function endsWith(ends: readonly SessionEnd[], end: SessionEnd): readonly SessionEnd[] {
  const after = (e: SessionEnd) => e.t > end.t || (e.t === end.t && e.reason > end.reason);
  const at = ends.findIndex(after);
  const made = at === -1 ? [...ends, end] : [...ends.slice(0, at), end, ...ends.slice(at)];
  return made.length > MAX_ENDS ? made.slice(made.length - MAX_ENDS) : made;
}

export function foldAll(facts: Facts, events: readonly PaneEvent[]): Facts {
  const seen = new Set(facts.seen);
  const instances = new Map(facts.instances);
  const skipped = new Map(facts.skipped);
  const drafts = new Map<string, Draft>();
  let { ends } = facts;
  for (const event of events) {
    if (seen.has(event.event_id)) continue;
    seen.add(event.event_id); // First, so a failed event that comes again counts once.
    const { t_ms: t, agent_instance_id: id } = event;
    if (event.type === 'session_ended') {
      // Outside the per-agent `try`, so read without throwing. A reason that isn't a string is read as
      // `unknown`, as `normalize` reads a missing one: the session still ends (ship run #25, code-auditor).
      const reason = event.data['reason'];
      ends = endsWith(ends, { t, reason: typeof reason === 'string' ? reason : 'unknown' });
      continue;
    }
    const agent = instances.get(id) ?? newAgent(id);
    const draft = drafts.get(id) ?? draftOf(agent);
    drafts.set(id, draft);
    try {
      const made = traceWrites(draft, event);
      const next = applied(agent, event, draft);
      instances.set(id, { ...next, life: lived(agent.life, event, draft) });
      // Pushed only once the event folded, so a throw anywhere above leaves the trace as it was.
      for (const write of made) draft.writes.push(write);
      if (draft.writes.length >= HELD_WRITES) {
        const folded = instances.get(id) as AgentFacts;
        instances.set(id, { ...folded, trace: written(folded.trace, draft.writes) });
        draft.writes = [];
      }
    } catch {
      skipped.set(id, (skipped.get(id) ?? 0) + 1); // Never fatal, so one bad event can't stop a restart.
    }
  }
  for (const [id, draft] of drafts) {
    const agent = instances.get(id);
    if (agent !== undefined) instances.set(id, sealed(agent, draft)); // None: its every event failed.
  }
  return { seen, instances, ends, skipped };
}

export function fold(facts: Facts, event: PaneEvent): Facts {
  return foldAll(facts, [event]);
}
