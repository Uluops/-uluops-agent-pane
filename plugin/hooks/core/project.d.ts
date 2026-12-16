import { type BlockEnd, type Signal, type Signals, type StopCause } from './derive.js';
import type { AgentFacts, ReportFact, TokenFacts, Trace } from './fold.js';
import type { Doc } from './gate.js';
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
    readonly spans: readonly {
        readonly from: number;
        readonly to: number | null;
        readonly end: BlockEnd;
    }[];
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
export interface PaneView {
    /** `model` is the id the newest `token_delta` named, as the event carried it (D283); the header draws
     *  its short form (`HeaderNode.model`). */
    readonly identity: Doc & {
        readonly version: string | null;
        readonly model: string | null;
    };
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
    readonly files: readonly {
        readonly path: string;
        readonly tape: string;
        readonly thrashing: boolean;
    }[];
    readonly findings: {
        readonly state: FindingsState;
        readonly trust: 'agent-reported' | null;
        readonly count: number;
        /** The count is a floor: the report listed more than were kept (D79, D142). */
        readonly cut: boolean;
        readonly items: readonly {
            readonly severity: unknown;
            readonly title: string;
        }[];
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
export declare function project(agent: AgentFacts, signals: Signals, health: ViewHealth): PaneView;
