// Adapter A (main spec §5.1, §11.1 R3-2; D316): the in-session pane's engine events in, event-0.3 events out,
// at the seam between `normalize` and `fold` (§4). Pure, like `normalize`: no clock, no I/O, it never changes
// what it is given, and it runs in a Claude Code hooks module, so it reaches no Node (the plugin's copy of the
// core is checked for that by `scripts/build-plugin.mjs`).
//
// The plugin turns each engine event into an `EngineEvent` below, stamps it with `$.clock.now()`, and keeps
// the carry and the events in `$.state`, so a hot reload, which resets module variables, keeps them (R3-0).
//
// One source per agent (D316): an agent is this adapter's only when its `agent.spawn` was seen. Steps, tool
// calls and ends of any other agent (one that started before the pane loaded, or before a reload that lost
// its spawn) make nothing here; R3-3 catches those up from their transcripts. That rule is what keeps the
// two sources' events apart, since `fold`'s dedupe is by id (U5) and a mix for one agent would count twice.
// Event ids also carry `:A:`, but that alone is not a guarantee: the gate takes any non-empty tool id, so a
// transcript id spelled `A:toolu_x` makes the same id (run #47).
//
// The main loop (no `agentId`) makes nothing: R1 draws the main thread from its own signals (ingest D147),
// not as an event-0.3 agent.
import { collapse, FILE_TOOLS, modelOf, PATH_KEY, relative, type PaneEvent } from './normalize.js';
import { clean, cleanAll } from './sanitize.js';

/** What the API reported a request cost: Claude Code's `ModelUsage`, plus the model that answered. */
export interface EngineUsage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_read_input_tokens: number;
  readonly cache_creation_input_tokens: number;
  readonly model?: string;
}

/** `agent.spawn`, once its result names the agent started. */
export interface SpawnEvent {
  readonly kind: 'spawn';
  readonly t: number;
  readonly agentId: string;
  readonly toolUseId: string;
  readonly subagentType: string;
  readonly description: string;
  /** The spawn's own cwd when it named one, else the session's. */
  readonly cwd: string;
}

/** `turn.start` in a subagent's loop. The first is the spawn's own run; a later one is a wake. */
export interface TurnStartEvent {
  readonly kind: 'turn_start';
  readonly t: number;
  readonly agentId: string;
  readonly turnId: string;
}

/**
 * One `turn.step` of a subagent: its request sent at `from`, its response's first piece in at `first`, and the
 * response complete at `t`. The spend is drawn as `normalize` draws a message's (D276, D279): at `first`, where a
 * transcript's first line of the message lands and its gain appears, spread from `from` to `t`.
 */
export interface StepEvent {
  readonly kind: 'step';
  readonly t: number;
  readonly from: number;
  readonly first: number;
  readonly agentId: string;
  readonly turnId: string;
  readonly index: number;
  readonly usage: EngineUsage | null;
}

/** `tool.call` in a subagent's loop: `start` before the tool runs, `end` once it answered or was denied. */
export interface ToolEvent {
  readonly kind: 'tool';
  readonly t: number;
  readonly agentId: string;
  readonly toolUseId: string;
  readonly tool: string;
  readonly phase: 'start' | 'end';
  /** The tool's arguments, on `start`: read only for a file tool's path, never carried (§9.2). */
  readonly input?: Readonly<Record<string, unknown>>;
}

/** `turn.complete` of a subagent's run: where it stopped (R3-0), with the turn's whole usage. */
export interface CompleteEvent {
  readonly kind: 'complete';
  readonly t: number;
  readonly agentId: string;
  readonly turnId: string;
  readonly reason: 'answer' | 'aborted' | 'refusal' | 'error';
  readonly usage?: EngineUsage;
}

/** `session.end`. */
export interface SessionEndEvent {
  readonly kind: 'session_end';
  readonly t: number;
  readonly reason: string;
}

export type EngineEvent = SpawnEvent | TurnStartEvent | StepEvent | ToolEvent | CompleteEvent | SessionEndEvent;

/** A request's tokens, as the meter's components (§4.2). Claude Code's usage names no thinking subset. */
export interface Spent {
  readonly input: number;
  readonly cache_creation: number;
  readonly cache_read: number;
  readonly output: number;
}

/** What one agent's later events need: plain JSON, since it lives in `$.state`. */
export interface AgentCarry {
  readonly name: string;
  readonly task: string;
  readonly cwd: string;
  /** Turns heard start: the first is the spawn's own run, so only a later one is a wake. */
  readonly turns: readonly string[];
  /** What each open turn's steps have emitted, so its end emits only what a lost step left (a reload
   *  mid-stream drops the generator in flight). A turn leaves here at its end. */
  readonly spent: Readonly<Record<string, Spent>>;
}

export interface AdapterCarry {
  readonly agents: Readonly<Record<string, AgentCarry>>;
}

export const EMPTY_ADAPTER: AdapterCarry = { agents: {} };

const NONE: Spent = { input: 0, cache_creation: 0, cache_read: 0, output: 0 };

const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

export function spentOf(usage: EngineUsage): Spent {
  return {
    input: count(usage.input_tokens),
    cache_creation: count(usage.cache_creation_input_tokens),
    cache_read: count(usage.cache_read_input_tokens),
    output: count(usage.output_tokens),
  };
}

const plus = (a: Spent, b: Spent): Spent => ({
  input: a.input + b.input,
  cache_creation: a.cache_creation + b.cache_creation,
  cache_read: a.cache_read + b.cache_read,
  output: a.output + b.output,
});

const less = (a: Spent, b: Spent): Spent => ({
  input: Math.max(0, a.input - b.input),
  cache_creation: Math.max(0, a.cache_creation - b.cache_creation),
  cache_read: Math.max(0, a.cache_read - b.cache_read),
  output: Math.max(0, a.output - b.output),
});

const anything = (s: Spent) => s.input + s.cache_creation + s.cache_read + s.output > 0;

interface Made {
  readonly type: string;
  readonly agent: string;
  readonly key: string;
  readonly data: Record<string, unknown>;
  readonly t: number;
}

/** The label `normalize` gives a spawn (`spawned`): the agent type as its name, the description as the task. */
function spawnedData(agent: AgentCarry): Record<string, unknown> {
  const task = agent.task !== '' ? { task_summary: clean(collapse(agent.task), 200) } : {};
  return { agent: { name: clean(agent.name, 128) }, ...task };
}

function tokenEvent(agent: string, key: string, spent: Spent, t: number, span: Record<string, number>, model: unknown): Made {
  // `exact`: per-step usage equals the deduped transcript sum (M1, §10), so nothing here is estimated.
  return { type: 'token_delta', agent, key, data: { ...spent, accuracy: 'exact', ...span, ...modelOf(model) }, t };
}

function toolEvents(agent: AgentCarry, id: string, event: ToolEvent): Made[] {
  const call = event.toolUseId;
  if (event.phase === 'end') return [{ type: 'tool_call', agent: id, key: `${call}:end`, data: { call_id: call, phase: 'end' }, t: event.t }];
  const made: Made[] = [{ type: 'tool_call', agent: id, key: `${call}:start`, data: { call_id: call, tool: event.tool, phase: 'start' }, t: event.t }];
  const op = Object.hasOwn(FILE_TOOLS, event.tool) ? FILE_TOOLS[event.tool] : undefined;
  const key = (Object.hasOwn(PATH_KEY, event.tool) ? PATH_KEY[event.tool] : undefined) ?? 'file_path';
  const path = event.input?.[key];
  if (op !== undefined && typeof path === 'string' && path !== '') {
    made.push({ type: 'file_touched', agent: id, key: `${call}:file`, data: { path: relative(path, agent.cwd), op }, t: event.t });
  }
  return made;
}

/** A turn's end: its stop, an error before it when the API ended it, and whatever its steps did not emit. */
function completeEvents(agent: AgentCarry, id: string, event: CompleteEvent): Made[] {
  const made: Made[] = [];
  if (event.usage !== undefined) {
    const left = less(spentOf(event.usage), agent.spent[event.turnId] ?? NONE);
    if (anything(left)) made.push(tokenEvent(id, `tok:${event.turnId}:end`, left, event.t, {}, event.usage.model));
  }
  if (event.reason === 'error') made.push({ type: 'agent_error', agent: id, key: `err:${event.turnId}`, data: { kind: 'api_error' }, t: event.t });
  const data = event.reason === 'aborted' ? { interrupted: true } : {};
  made.push({ type: 'agent_done', agent: id, key: `stop:${event.turnId}`, data, t: event.t });
  return made;
}

function withAgent(carry: AdapterCarry, id: string, agent: AgentCarry): AdapterCarry {
  return { agents: { ...carry.agents, [id]: agent } };
}

function step(carry: AdapterCarry, event: EngineEvent): { carry: AdapterCarry; made: Made[] } {
  if (event.kind === 'session_end') {
    return { carry, made: [{ type: 'session_ended', agent: 'session', key: `end:${event.t}`, data: { reason: clean(event.reason || 'unknown', 60) }, t: event.t }] };
  }
  const id = event.agentId;
  if (typeof id !== 'string' || id === '' || id === 'session') return { carry, made: [] };
  const known = Object.hasOwn(carry.agents, id) ? carry.agents[id] : undefined;
  if (event.kind === 'spawn') {
    if (known !== undefined) return { carry, made: [] };
    const name = collapse(event.subagentType).trim();
    const agent: AgentCarry = { name: name === '' ? 'unknown' : name, task: event.description, cwd: event.cwd, turns: [], spent: {} };
    return { carry: withAgent(carry, id, agent), made: [{ type: 'agent_spawned', agent: id, key: `start:${event.toolUseId}`, data: spawnedData(agent), t: event.t }] };
  }
  if (known === undefined) return { carry, made: [] };
  switch (event.kind) {
    case 'turn_start': {
      if (known.turns.includes(event.turnId)) return { carry, made: [] };
      const next = withAgent(carry, id, { ...known, turns: [...known.turns, event.turnId] });
      // A later run of the loop is a wake: `normalize` reads it from a second plain prompt line.
      const made = known.turns.length === 0 ? [] : [{ type: 'agent_spawned', agent: id, key: `start:${event.turnId}`, data: spawnedData(known), t: event.t }];
      return { carry: next, made };
    }
    case 'step': {
      if (event.usage === null) return { carry, made: [] };
      const spent = spentOf(event.usage);
      if (!anything(spent)) return { carry, made: [] };
      const sum = plus(known.spent[event.turnId] ?? NONE, spent);
      const next = withAgent(carry, id, { ...known, spent: { ...known.spent, [event.turnId]: sum } });
      const at = Math.min(Math.max(event.first, event.from), event.t);
      const span = { from_ms: Math.min(event.from, at), to_ms: event.t };
      return { carry: next, made: [tokenEvent(id, `tok:${event.turnId}:${event.index}`, spent, at, span, event.usage.model)] };
    }
    case 'tool':
      return { carry, made: toolEvents(known, id, event) };
    case 'complete': {
      const { [event.turnId]: _done, ...open } = known.spent;
      return { carry: withAgent(carry, id, { ...known, spent: open }), made: completeEvents(known, id, event) };
    }
  }
}

/** How many events of one agent are held before its spawn is answered. An agent from before the load never has one, so
 *  this is also all it costs. */
export const EARLY_CAP = 64;

/** What was heard of an agent whose spawn is not answered yet: the engine does not say that no turn, call or end comes
 *  first (ship run #75: they were dropped, uncounted). Drawn nowhere until `spawnedOver` puts the spawn before it. */
export interface Early {
  readonly carry: AgentCarry;
  readonly events: PaneEvent[];
  /** The first event's time. */
  readonly since: number;
  /** Events heard. Past `EARLY_CAP` none is kept, and the agent is its transcript's. */
  readonly heard: number;
}

export const tooEarly = (held: Early | undefined): boolean => held !== undefined && held.heard > EARLY_CAP;

/** Holds one event of an agent not known yet. `cwd`: the session's, which a spawn that names none has too. */
export function early(held: Early | undefined, event: Exclude<EngineEvent, SpawnEvent | SessionEndEvent>, session: string, cwd: string): Early {
  const before = held ?? { carry: { name: 'unknown', task: '', cwd, turns: [], spent: {} }, events: [], since: event.t, heard: 0 };
  const heard = Math.min(before.heard + 1, EARLY_CAP + 1);
  if (heard > EARLY_CAP) return { ...before, events: [], heard };
  const made = adapt({ agents: { [event.agentId]: before.carry } }, event, session);
  return { carry: made.carry.agents[event.agentId] ?? before.carry, events: [...before.events, ...made.events], since: Math.min(before.since, event.t), heard };
}

/** The spawn, then what was heard before its answer: dated no later than that, so it is still the agent's first event. */
export function spawnedOver(held: Early | undefined, event: SpawnEvent, session: string): { carry: AgentCarry | null; events: PaneEvent[] } {
  const made = adapt(EMPTY_ADAPTER, held === undefined ? event : { ...event, t: Math.min(event.t, held.since) }, session);
  const carry = made.carry.agents[event.agentId] ?? null;
  if (held === undefined || carry === null) return { carry, events: made.events };
  return { carry: { ...carry, turns: held.carry.turns, spent: held.carry.spent }, events: [...made.events, ...held.events] };
}

/** One engine event and the carry in, the next carry and its event-0.3 events out. */
export function adapt(carry: AdapterCarry, event: EngineEvent, session: string): { carry: AdapterCarry; events: PaneEvent[] } {
  const result = step(carry, event);
  const events = result.made.map(({ type, agent, key, data, t }) => {
    const made: PaneEvent = {
      spec: 'agent-pane-event/0.3',
      event_id: `${session.slice(0, 8)}:${agent}:A:${key}`,
      t_ms: Math.max(0, Math.round(t)),
      session_id: session,
      agent_instance_id: agent,
      type,
      data,
    };
    return cleanAll(made);
  });
  return { carry: result.carry, events };
}
