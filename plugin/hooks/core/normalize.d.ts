import { type Doc } from './gate.js';
import type { FinishedRecord, LineRecord } from './ingest.js';
/** The tools whose input names a path. Everything else is counted as a call, never guessed at (D55). */
export declare const FILE_TOOLS: Readonly<Record<string, string>>;
/** Where each file tool names its path, when not `file_path`. Shared with Adapter A (§11.1, D316). */
export declare const PATH_KEY: Readonly<Record<string, string>>;
export declare const HANDBACK = "SubagentHandback";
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
    readonly source?: {
        readonly inferred: true;
    };
}
interface Tokens {
    readonly input: number;
    readonly cache_creation: number;
    readonly cache_read: number;
    readonly output: number;
    readonly thinking: number;
}
export declare class PersistentMap<V> {
    private readonly root;
    private constructor();
    static readonly EMPTY: PersistentMap<never>;
    get(id: string): V | undefined;
    has(id: string): boolean;
    set(id: string, value: V): PersistentMap<V>;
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
export declare const EMPTY_CARRY: Carry;
/** A token count: a whole number from 0, else 0. A transcript can hold any number (`1e400` parses as Infinity). */
export declare function count(value: unknown): number;
/** A path as an event carries it (§9.2): relative to the agent's cwd, or its last two segments outside it. */
export declare function relative(path: string, cwd: string): string;
/** Also how ingest knows a main-thread prompt was refused (D149). */
export declare function interrupted(blocks: readonly Doc[]): boolean;
/** A run of whitespace, tabs, newlines and NBSP among them, as one space (recorder spec D230): before
 *  `clean`, which would draw a tab or a newline as `�`, and before the cap, so a padded name keeps its
 *  words. A row's width then reads the words, not how the harness spaced them. */
export declare const collapse: (text: string) => string;
/** A model id names something only when it has a character that isn't white space (run #36). */
export declare const NAMES_A_MODEL: RegExp;
/** The model a message names, as `data.model` (D282): a label, cleaned and capped at 64 code points. Left out
 *  when it is not a string with a character that isn't white space, or is `<synthetic>`, and the event is made
 *  as before. A blank one would otherwise draw an empty ` · ` and win the newest over a real id (run #36). */
export declare function modelOf(model: unknown): Doc;
export declare function normalize(record: StageRecord, carry: Carry): {
    carry: Carry;
    events: PaneEvent[];
};
export {};
