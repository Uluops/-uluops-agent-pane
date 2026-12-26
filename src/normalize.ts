// Stage 1: one source record and the carry in, the next carry and its events out (spec §5, §5.4).
// Pure: no clock, no I/O, and it never changes what it is given. Ids come from the source record,
// so a restarted follower reproduces them. The carry is kept per agent, because it holds only what
// one transcript's own lines need, so nothing here depends on another source's timing.
//
// What reaches here has passed the gate (D118): a tool block has its id and name, and a line's
// `usage` is either whole or gone. A file replaced mid-session isn't signalled here: the same bytes
// repeat to no effect, and no writer is known to replace them with different ones (§5.3).
import { append } from './append.js';
import { blocksOf, isDoc, lineTime, type Doc } from './gate.js';
import type { FinishedRecord, LineRecord } from './ingest.js';
import { clean, cleanAll, toolKey } from './sanitize.js';

/** The tools whose input names a path. Everything else is counted as a call, never guessed at (D55). */
export const FILE_TOOLS: Readonly<Record<string, string>> = {
  Read: 'read',
  Grep: 'search',
  Glob: 'glob',
  Edit: 'edit',
  Write: 'write',
  NotebookEdit: 'edit',
};
/** Where each file tool names its path, when not `file_path`. Shared with Adapter A (§11.1, D316). */
export const PATH_KEY: Readonly<Record<string, string>> = { Grep: 'path', Glob: 'path', NotebookEdit: 'notebook_path' };
export const HANDBACK = 'SubagentHandback';
/** A closed set, so an unknown source falls back to the next sign of life rather than closing a block. */
const ANSWERED_BY: readonly unknown[] = ['user_temporary', 'user_reject'];
const CANARY_RUN = 5;

export interface HookRecord {
  readonly event: string;
  readonly t_recv: number;
  readonly payload: Doc;
}

export type StageRecord = LineRecord | FinishedRecord | HookRecord;

export interface PaneEvent {
  readonly spec: 'agent-pane-event/0.3';
  readonly event_id: string;
  readonly t_ms: number;
  readonly session_id: string;
  readonly agent_instance_id: string;
  readonly type: string;
  readonly data: Doc;
  readonly source?: { readonly inferred: true };
}

interface Tokens {
  readonly input: number;
  readonly cache_creation: number;
  readonly cache_read: number;
  readonly output: number;
  readonly thinking: number;
}

/**
 * A string-keyed map that is never changed: `set` returns a new map and leaves this one as it was, which is
 * what a carry that "never changes what it is given" needs (issue 642a7df1). A `Map` copied whole for each
 * new id made an agent of N messages cost N squared (16,000 ids: 9.7 s). This copies one path, root to leaf:
 * four levels of sixteen, picked by four bits each of the id's 32-bit FNV-1a hash, so a `set` costs a few
 * sixty-four-slot arrays and one leaf, and a `get` walks four levels. A leaf is a small `Map` of the ids that
 * share a bucket (exactly equal ids, and the rare collision), copied on write and never changed after.
 * Nothing iterates it: the carry only asks for an id, so no order is promised.
 */
type Slot<V> = Branch<V> | ReadonlyMap<string, V> | undefined;
interface Branch<V> extends ReadonlyArray<Slot<V>> {}

const FANOUT = 16;
const LEVELS = 4;

function hashOf(id: string): number {
  let h = 0x811c9dc5;
  for (let n = 0; n < id.length; n += 1) h = Math.imul(h ^ id.charCodeAt(n), 0x01000193);
  return h >>> 0;
}

function put<V>(branch: Branch<V> | undefined, hash: number, level: number, id: string, value: V): Branch<V> {
  const copy: Slot<V>[] = branch === undefined ? new Array<Slot<V>>(FANOUT).fill(undefined) : branch.slice();
  const at = (hash >>> (4 * level)) & (FANOUT - 1);
  if (level === LEVELS - 1) copy[at] = new Map(copy[at] as ReadonlyMap<string, V> | undefined).set(id, value);
  else copy[at] = put(copy[at] as Branch<V> | undefined, hash, level + 1, id, value);
  return Object.freeze(copy);
}

export class PersistentMap<V> {
  private constructor(private readonly root: Branch<V> | undefined) {}

  static readonly EMPTY: PersistentMap<never> = new PersistentMap<never>(undefined);

  get(id: string): V | undefined {
    const hash = hashOf(id);
    let here: Slot<V> = this.root;
    for (let level = 0; level < LEVELS && here !== undefined; level += 1) here = (here as Branch<V>)[(hash >>> (4 * level)) & (FANOUT - 1)];
    return (here as ReadonlyMap<string, V> | undefined)?.get(id);
  }

  has(id: string): boolean {
    return this.get(id) !== undefined;
  }

  set(id: string, value: V): PersistentMap<V> {
    return new PersistentMap<V>(put(this.root, hashOf(id), 0, id, value));
  }
}

/** What the canary needs of an agent's output counts, without keeping them. */
interface OutputRun {
  readonly count: number;
  readonly last: number;
  readonly rising: boolean;
}

interface AgentCarry {
  /** Each message's running maximum: its lines repeat and can fall, and a total can't go back. */
  readonly usage: PersistentMap<Tokens>;
  readonly outputs: OutputRun;
  readonly handbacks: PersistentMap<true>;
  /** The largest stamp of this agent's `user` lines so far: a prompt, or a result a request answers. */
  readonly user_t: number | null;
  /** Each message's start (recorder spec D276), pinned at its first line: `user_t` then, so a result
   *  interleaved inside the message never moves it. Null when no `user` line came before (a cut start). */
  readonly starts: PersistentMap<number | null>;
}

export type Carry = ReadonlyMap<string, AgentCarry>;

export const EMPTY_CARRY: Carry = new Map();

const FRESH: AgentCarry = {
  usage: PersistentMap.EMPTY,
  outputs: { count: 0, last: 0, rising: true },
  handbacks: PersistentMap.EMPTY,
  user_t: null,
  starts: PersistentMap.EMPTY,
};

interface Made {
  readonly type: string;
  readonly agent: string;
  readonly key: string;
  readonly data: Doc;
  readonly t: number;
  readonly inferred?: true;
}

/** A token count: a whole number from 0, else 0. A transcript can hold any number (`1e400` parses as Infinity). */
export function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function tokensOf(usage: Doc): Tokens {
  const details = isDoc(usage['output_tokens_details']) ? usage['output_tokens_details'] : {};
  const output = count(usage['output_tokens']);
  return {
    input: count(usage['input_tokens']),
    cache_creation: count(usage['cache_creation_input_tokens']),
    cache_read: count(usage['cache_read_input_tokens']),
    output,
    // A part of the output, never more: past it the meter's output share went below zero and the pane failed (run #74).
    thinking: Math.min(output, count(details['thinking_tokens'])),
  };
}

/** A path as an event carries it (§9.2): relative to the agent's cwd, or its last two segments outside it. */
export function relative(path: string, cwd: string): string {
  if (cwd !== '' && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1) || '.'; // The folder itself, spelled with its slash.
  return path.split('/').slice(-2).join('/');
}

/** Output that only ever rises is a cumulative counter, not a per-message one (§5.2.2). */
function looksCumulative(run: OutputRun): boolean {
  return run.count >= CANARY_RUN && run.rising;
}

/**
 * The harness's own marker for a stopped request: a text block that is exactly
 * `[Request interrupted ...]`. Measured shape: a user line, one text block, 29 characters, on all 16
 * real markers. Never the whole string: that is how a prompt arrives, so a prompt of the exact words
 * is a start, not a stop (D120). A long prompt that merely mentions the phrase is not it either.
 */
function isMarker(text: unknown): boolean {
  if (typeof text !== 'string' || !text.startsWith('[Request interrupted') || !text.endsWith(']')) return false;
  return Array.from(text).length <= 80 && !text.slice(0, -1).includes(']');
}

/** Also how ingest knows a main-thread prompt was refused (D149). */
export function interrupted(blocks: readonly Doc[]): boolean {
  return blocks.some((block) => block['type'] === 'text' && isMarker(block['text']));
}

/** A run of whitespace, tabs, newlines and NBSP among them, as one space (recorder spec D230): before
 *  `clean`, which would draw a tab or a newline as `�`, and before the cap, so a padded name keeps its
 *  words. A row's width then reads the words, not how the harness spaced them. */
export const collapse = (text: string): string => text.replace(/\s+/gu, ' ');

function spawned(record: LineRecord): Doc {
  const { agent, task_summary: summary } = record.joined ?? {};
  // A version is a label from outside the transcript, shown from `health`: not a fact an event carries.
  const { version: _version, ...label } = (agent ?? {}) as Doc;
  const name = typeof label['name'] === 'string' && label['name'] !== '' ? collapse(label['name']) : 'unknown';
  const task = typeof summary === 'string' && summary !== '' ? { task_summary: clean(collapse(summary), 200) } : {};
  return { agent: { ...label, name: clean(name, 128) }, ...task };
}

/**
 * Where a message's spend is drawn (D276, D279): from its pinned start to `to`, the stamp `ingest` marked
 * as its last line. Either is left out when it is not known, and `fold` reads what is left.
 */
function spanOf(start: number | null | undefined, to: number | undefined): Doc {
  if (to === undefined) return {};
  return start === null || start === undefined ? { to_ms: to } : { from_ms: start, to_ms: to };
}

/** Claude Code's stamp on a message it wrote itself, an API error among them: not a model (D282). */
const SYNTHETIC = '<synthetic>';

/** A model id names something only when it has a character that isn't white space (run #36). */
export const NAMES_A_MODEL = /\S/u;

/** The model a message names, as `data.model` (D282): a label, cleaned and capped at 64 code points. Left out
 *  when it is not a string with a character that isn't white space, or is `<synthetic>`, and the event is made
 *  as before. A blank one would otherwise draw an empty ` · ` and win the newest over a real id (run #36). */
export function modelOf(model: unknown): Doc {
  return typeof model === 'string' && NAMES_A_MODEL.test(model) && model !== SYNTHETIC ? { model: clean(model, 64) } : {};
}

function tokenEvent(line: Doc, agent: string, t: number, state: AgentCarry, to: number | undefined): { state: AgentCarry; made: Made[] } {
  const message = line['message'] as Doc;
  const { id, usage } = message;
  if (typeof id !== 'string' || id === '' || !isDoc(usage)) return { state, made: [] };
  const now = tokensOf(usage);
  const high = state.usage.get(id);
  const seen = high ?? { input: 0, cache_creation: 0, cache_read: 0, output: 0, thinking: 0 };
  const gain: Tokens = {
    input: Math.max(0, now.input - seen.input),
    cache_creation: Math.max(0, now.cache_creation - seen.cache_creation),
    cache_read: Math.max(0, now.cache_read - seen.cache_read),
    output: Math.max(0, now.output - seen.output),
    thinking: Math.max(0, now.thinking - seen.thinking),
  };
  // The canary reads each message's first output: later lines of one message are the same call.
  const { outputs } = state;
  const run: OutputRun =
    high === undefined
      ? {
          count: outputs.count + 1,
          last: now.output,
          rising: outputs.rising && (outputs.count === 0 || outputs.last <= now.output),
        }
      : outputs;
  const moved = Object.values(gain).some((n) => n > 0);
  const next: AgentCarry = {
    ...state,
    outputs: run,
    usage:
      moved || high === undefined
        ? state.usage.set(id, {
            input: Math.max(now.input, seen.input),
            cache_creation: Math.max(now.cache_creation, seen.cache_creation),
            cache_read: Math.max(now.cache_read, seen.cache_read),
            output: Math.max(now.output, seen.output),
            thinking: Math.max(now.thinking, seen.thinking),
          })
        : state.usage,
  };
  if (!moved) return { state: next, made: [] };
  const accuracy = looksCumulative(run) ? 'estimated' : 'exact';
  const key = `tok:${String(line['uuid'])}`;
  const data = { ...gain, accuracy, ...spanOf(state.starts.get(id), to), ...modelOf(message['model']) };
  return { state: next, made: [{ type: 'token_delta', agent, key, data, t }] };
}

function toolEvents(line: Doc, block: Doc, agent: string, t: number): Made[] {
  const call = block['id'] as string;
  const tool = block['name'] as string;
  const made: Made[] = [
    { type: 'tool_call', agent, key: `${call}:start`, data: { call_id: call, tool, phase: 'start' }, t },
  ];
  const op = Object.hasOwn(FILE_TOOLS, tool) ? FILE_TOOLS[tool] : undefined;
  const input = isDoc(block['input']) ? block['input'] : {};
  const path = input[(Object.hasOwn(PATH_KEY, tool) ? PATH_KEY[tool] : undefined) ?? 'file_path'];
  if (op !== undefined && typeof path === 'string' && path !== '') {
    const cwd = typeof line['cwd'] === 'string' ? line['cwd'] : '';
    made.push({ type: 'file_touched', agent, key: `${call}:file`, data: { path: relative(path, cwd), op }, t });
  }
  return made;
}

/** Pins a message's start at its first line (D276): the largest `user` stamp seen before it, in file order. */
function pinned(line: Doc, state: AgentCarry): AgentCarry {
  const message = line['message'];
  const id = isDoc(message) ? message['id'] : undefined;
  if (typeof id !== 'string' || id === '' || state.starts.has(id)) return state;
  return { ...state, starts: state.starts.set(id, state.user_t) };
}

function assistantEvents(record: LineRecord, t: number, state: AgentCarry): { state: AgentCarry; made: Made[] } {
  const { line, agent } = record;
  const tokens = tokenEvent(line, agent, t, pinned(line, state), record.message_last_ms);
  let next = tokens.state;
  const made = [...tokens.made];
  for (const block of blocksOf(line)) {
    if (block['type'] !== 'tool_use') continue;
    // Its result line is the stop. The carry holds only the ids this one transcript has called.
    if (block['name'] === HANDBACK) {
      next = { ...next, handbacks: next.handbacks.set(block['id'] as string, true) };
    }
    append(made, toolEvents(line, block, agent, t));
  }
  return { state: next, made };
}

function userEvents(record: LineRecord, t: number, state: AgentCarry): Made[] {
  const { line, agent } = record;
  const blocks = blocksOf(line);
  const results = blocks.filter((block) => block['type'] === 'tool_result');
  const made: Made[] = [];
  for (const block of results) {
    const call = block['tool_use_id'] as string;
    // A person answered this call, and the line says so. Its time is the call's result: the answer
    // plus however long the tool then ran. No source records the answer alone.
    const said = isDoc(line['permissionDecision']) ? line['permissionDecision'] : {};
    const answered = ANSWERED_BY.includes(said['source']) ? { answered: true } : {};
    const data = { call_id: call, phase: 'end', ...answered };
    made.push({ type: 'tool_call', agent, key: `${call}:end`, data, t });
    if (state.handbacks.has(call)) made.push({ type: 'agent_done', agent, key: `stop:${call}`, data: {}, t });
  }
  if (results.length > 0) return made;
  const uuid = String(line['uuid']);
  if (interrupted(blocks)) {
    return [{ type: 'agent_done', agent, key: `stop:${uuid}`, data: { interrupted: true }, t }];
  }
  // Keyed on the line: an agent wakes with a second plain user line, and one id would drop it as a
  // repeat. `late` is `ingest` re-sending a start once meta.json can be read: the same line, so it
  // needs its own id.
  const key = `start:${uuid}${record.joined?.late === true ? ':named' : ''}`;
  return [{ type: 'agent_spawned', agent, key, data: spawned(record), t }];
}

/** An API failure is a line of its own. A tool_result's is_error is deliberately not one. */
function errorEvent(line: Doc, agent: string, t: number): Made[] {
  const { isApiErrorMessage: flagged, error } = line;
  if (flagged !== true || typeof error !== 'string' || error === '') return [];
  return [{ type: 'agent_error', agent, key: `err:${String(line['uuid'])}`, data: { kind: clean(error, 64) }, t }];
}

function lineEvents(record: LineRecord, carry: Carry): { carry: Carry; made: Made[] } {
  const { line, agent } = record;
  const type = line['type'];
  if (type !== 'user' && type !== 'assistant') return { carry, made: [] };
  const t = lineTime(line);
  const state = carry.get(agent) ?? FRESH;
  const side =
    type === 'assistant'
      ? assistantEvents(record, t, state)
      : { state: state.user_t !== null && state.user_t >= t ? state : { ...state, user_t: t }, made: userEvents(record, t, state) };
  const next = side.state === state ? carry : new Map(carry).set(agent, side.state);
  return { carry: next, made: [...side.made, ...errorEvent(line, agent, t)] };
}

/**
 * Hook records, and `Finished`, which `ingest` makes from a `meta.json.finished` flip: its `t_recv`
 * is the file's mtime. Subagent starts and stops aren't read from hooks: transcripts say them.
 */
function hookEvents(record: FinishedRecord | HookRecord): Made[] {
  const payload: Doc = { ...record.payload };
  const agent = typeof payload['agent_id'] === 'string' ? payload['agent_id'] : '';
  const t = Math.round(record.t_recv * 1000);
  const said = (value: unknown, fallback: string) => (typeof value === 'string' && value !== '' ? value : fallback);
  if (record.event === 'Finished' && agent !== '') {
    // A flag is a weaker stop than a line: `fold` keeps it apart, and it says so in the stream.
    return [{ type: 'agent_done', agent, key: `fin:${t}`, data: {}, t, inferred: true }];
  }
  if (record.event === 'PermissionRequest' && agent !== '') {
    const block = `perm:${t}`;
    const data = { block_id: block, subject: toolKey(said(payload['tool_name'], '')) };
    return [{ type: 'blocked', agent, key: block, data, t }];
  }
  if (record.event === 'SessionEnd') {
    const data = { reason: clean(said(payload['reason'], 'unknown'), 60) };
    return [{ type: 'session_ended', agent: 'session', key: `end:${t}`, data, t }];
  }
  return [];
}

function isLine(record: StageRecord): record is LineRecord {
  return record.event === 'line';
}

export function normalize(record: StageRecord, carry: Carry): { carry: Carry; events: PaneEvent[] } {
  const session = isLine(record) ? record.session_id : String(record.payload['session_id']);
  const result = isLine(record) ? lineEvents(record, carry) : { carry, made: hookEvents(record) };
  const events = result.made.map(({ type, agent, key, data, t, inferred }) => {
    const event: PaneEvent = {
      spec: 'agent-pane-event/0.3',
      event_id: `${session.slice(0, 8)}:${agent}:${key}`,
      t_ms: t,
      session_id: session,
      agent_instance_id: agent,
      type,
      data,
      ...(inferred === true ? { source: { inferred } } : {}),
    };
    return cleanAll(event);
  });
  return { carry: result.carry, events };
}
