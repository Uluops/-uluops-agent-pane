import { type PaneEvent } from './normalize.js';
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
export declare const EMPTY_ADAPTER: AdapterCarry;
export declare function spentOf(usage: EngineUsage): Spent;
/** How many events of one agent are held before its spawn is answered. An agent from before the load never has one, so
 *  this is also all it costs. */
export declare const EARLY_CAP = 64;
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
export declare const tooEarly: (held: Early | undefined) => boolean;
/** Holds one event of an agent not known yet. `cwd`: the session's, which a spawn that names none has too. */
export declare function early(held: Early | undefined, event: Exclude<EngineEvent, SpawnEvent | SessionEndEvent>, session: string, cwd: string): Early;
/** The spawn, then what was heard before its answer: dated no later than that, so it is still the agent's first event. */
export declare function spawnedOver(held: Early | undefined, event: SpawnEvent, session: string): {
    carry: AgentCarry | null;
    events: PaneEvent[];
};
/** One engine event and the carry in, the next carry and its event-0.3 events out. */
export declare function adapt(carry: AdapterCarry, event: EngineEvent, session: string): {
    carry: AdapterCarry;
    events: PaneEvent[];
};
