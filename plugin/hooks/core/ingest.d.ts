import type { Binding, Notice } from './binding.js';
import { type MainFacts } from './derive.js';
import { type Doc, type Source } from './gate.js';
import { type HookRecord } from './normalize.js';
export interface Joined {
    readonly agent: {
        readonly name: string;
    };
    readonly task_summary?: string;
    /** This start is being sent again, because meta.json could only be read after the first. */
    readonly late?: true;
}
export interface LineRecord {
    readonly event: 'line';
    readonly session_id: string;
    readonly agent: string;
    readonly line: Doc;
    readonly joined?: Joined;
    /** On an assistant line: the stamp of its message's last line among the lines passed on with it
     *  (recorder spec D279). Kept beside the line, never inside it. Absent where `ingest` could not mark it. */
    readonly message_last_ms?: number;
}
/** A `finished` flip. Timed by the file's mtime, which is all that says when it happened. */
export interface FinishedRecord {
    readonly event: 'Finished';
    readonly t_recv: number;
    readonly payload: {
        readonly session_id: string;
        readonly agent_id: string;
    };
}
export type SourceRecord = LineRecord | FinishedRecord | HookRecord;
/** The cap on a session's title, in code points (dashboard spec §0). */
export declare const TITLE_CAP = 60;
/** The tasks a line reports on: each `<task-id>`, paired with the final `<status>` after it. One pass over the tags:
 *  one pattern for the pair searched to the line's end again from every `<task-id>` with no status, and 1.3 MB of
 *  those in a tool's result held the view for 15 s (run #68). */
export declare function reportedTasks(text: string): string[];
/** What the main transcript says of the main thread's turn (dashboard DB-59, DB-66, DB-68, DB-72). */
export interface TurnFacts {
    /** The newest turn-end line's time (`system` `turn_duration`), or null. */
    readonly endedAt: number | null;
    /** Whether that line's `pendingBackgroundAgentCount` is above 0. Claude Code omits the key at zero (DB-75),
     *  so absent reads as none pending: a known fail-open (dashboard §8). */
    readonly agentsPending: boolean;
    /** Background shell tasks started and not yet reported: task id to start, its `Bash` result line's time. */
    readonly tasks: ReadonlyMap<string, number>;
    /** The last typed prompt's time, or null: where "this turn" starts (DB-102, DB-110). */
    readonly promptAt: number | null;
}
/** Where a spool skip is counted: no agent's totals are short for it, but the view line says so. */
export declare const SPOOL_SKIPS = "spool";
export interface IngestRead {
    readonly records: SourceRecord[];
    /** Budget ran out with files unread: poll again at once. */
    readonly more: boolean;
    /** Transcript and spool bytes this poll read: what it spent of its budget (the dashboard's deep pass, DB-54). */
    readonly bytes: number;
}
/** The shell's word on its sources, as `project` reads it (§5.5). */
export interface Health {
    /** False means the gate stopped the meter, so tokens print `—`. */
    readonly tokens: boolean;
    /** By agent. Above zero, that agent's totals are short and print `~`. A Map: `constructor` is a valid id. */
    readonly skipped: ReadonlyMap<string, number>;
    /** By agent, then by what each was: a tool's name, or `tool result`. Its tally is short too. */
    readonly lostBlocks: ReadonlyMap<string, ReadonlyMap<string, number>>;
    /** Every stopped source, so each value can print `—`, not only the meter (§5.5). */
    readonly stopped: ReadonlySet<Source>;
}
/** How far apart the two spools' copies of one question may be. Ten times the slowest hook start measured, 101 ms
 *  (PROBE-RESULTS §19, T-4, T-5): the plugin records in process, the hook once its `node` is up. */
export declare const ASK_TWIN_MS = 1000;
export declare class Ingest {
    private readonly binding;
    private readonly agents;
    private readonly folder;
    /** Where `folder` must really be: its project folder is what `bind` checked (§5.3, D113). */
    private realFolder?;
    private readonly gate;
    private readonly main;
    private readonly agentCalls;
    private agentCallsMade;
    private agentFiles;
    private caughtUp;
    private mainSeen;
    private mainGone;
    private newestLineMs;
    private newestFileMs;
    private readonly refusedFiles;
    /** Rebuilt at each listing, so a file that goes stops counting. */
    private badNames;
    private readonly skippedLines;
    private readonly blocksLost;
    /** D147: the main thread's prompts and what ends them. Rebuilt when a file restarts. */
    private mainBlocks;
    private mainEnded;
    /** The in-session pane's `SessionEnd`, held until the settings hooks' spool is read to its end (run #68). */
    private paneEnd;
    /** The settings hooks' spool holds a prompt with no `SessionEnd` after it: its own hooks will record the end. */
    private hooksAsked;
    private mainCalls;
    private mainStarts;
    /** Each main prompt's tool, by its time (DB-138). */
    private mainTools;
    private mainResults;
    private mainInterrupts;
    private mainTicks;
    private readonly mainMessages;
    /** D151: when a person answered a prompt (`permissionDecision.source` starting `user`), by who: null is the main thread. */
    private readonly answered;
    /** D291: when each call's own line was stamped, by who made it (null is the main thread) and `tool_use` id.
     *  An answer is dated by its call, so a prompt that stood across the install is not read as one the hooks
     *  missed. Kept per file, as `answered` is, so one transcript cannot re-date another's call, and dropped
     *  when its file restarts. */
    private readonly callStart;
    /** The subagents' recorded prompts, by agent id. The main thread's are `mainBlocks`. */
    private readonly agentPrompts;
    /** D311: the transcript's own end, the latest dated `cost-state`, kept apart from the spool's `mainEnded`;
     *  each is cleared only by its own file's restart (dashboard DB-30). */
    private transcriptEnded;
    /** `cost-state` lines read and not yet dated: each waits for a line that follows it or the file's end (DB-40, DB-44). */
    private endsPending;
    /** The latest `aiTitle`, cleaned and capped. */
    private latestTitle;
    /** The newest turn-end line: its time, and whether it carried a pending background agent (DB-59). */
    private turnEnd;
    /** Main `Bash` calls whose result is not read yet: only such a result can open a task (DB-72). */
    private readonly bashCalls;
    /** Background shell tasks not yet reported, by task id, with their start (DB-68, DB-72). */
    private readonly tasks;
    /** The last typed prompt's time (DB-102, DB-110). */
    private promptAt;
    /** Each question the spools recorded, by asker, tool and second, so one that both recorded is one prompt. */
    private readonly asks;
    /** The spools for this session (U17): the settings hooks' and the in-session pane's (R3-5, D317), each read
     *  with the same line checks (D318). Empty, nothing is read: no hooks, or a test. */
    private spools;
    constructor(binding: Binding, spoolPath?: string | readonly string[]);
    /** Until every file has been read to its end once: the view line says `catching up` (§5.3). */
    get replaying(): boolean;
    /** How far an agent's file has been read, so a report can be read again when it grows (§5.2.5).
     *  Undefined for an agent with no file seen. */
    consumed(agentId: string): number | undefined;
    /** Replay has caught up once every file has been read to its end once (§5.3). */
    now(wallMs: number): number;
    get health(): Health;
    /** Unordered: `view_line` ranks them. Fixed text, and the version is pattern-checked. */
    notices(nowMs: number): Notice[];
    /** Most-lost first, three at most: `4 tool blocks lost: 2 Read, 1 Agent, 1 tool result`. */
    private lostBlockText;
    /** An agent ran and no file of any is there: the session has subagents, and none can be shown. */
    get agentsUnfound(): boolean;
    /** Files that can't be read right now: a bad name, a link, a FIFO. Names stay in here, unprintable. */
    get refused(): number;
    /**
     * One pass over the session's files, spending `budget` on transcript bytes. Never throws: what a
     * file can't give shows in `refused`, `health` and `notices`. Poll again at once while `more`.
     */
    poll(budget?: number): IngestRead;
    /** Clears as well as sets: a failure that passes shouldn't read as refused for the whole session. */
    private noteRefusal;
    private seeFile;
    /** The main thread's state, for the view line's prompt (D147). Its end is the latest of the spool's and the
     *  transcript's (D311): either closes a prompt. */
    get mainThread(): MainFacts;
    /** The session's latest `aiTitle`, cleaned and capped at `TITLE_CAP`, or undefined. */
    get title(): string | undefined;
    /** Your turn's facts (dashboard DB-59): read for every session, drawn only by the dashboard. */
    get turn(): TurnFacts;
    /** A main transcript that starts over took the answers with it, so the prompts they answered go
     *  too; otherwise each would stand again until the next request (D149). */
    private resetMain;
    /** D151: the follower's witness that a hook ran. A person's answer in a transcript with no prompt
     *  recorded for it, older than the grace: `now` is the view's clock. */
    silent(now: number, since?: number): boolean;
    private noteAnswer;
    /** D291: a call's start is its own line's time, kept by id for the answer that names it. */
    private noteCalls;
    /** A new message is a new request; a result or an interrupt answers a prompt (D149). Repeat lines
     *  of one message share its id, so a later line of the message that asked can't end its prompt. */
    private watchMain;
    /** Only a call that succeeded promises a file: a failed one spawns nothing (7 real sessions). */
    private takeMainLine;
    /**
     * D311: a `cost-state` line is a session end. It carries no `timestamp` (C-6), so it waits, undated, for
     * a main `user` or `assistant` line the old prefilter passes with a finite time, which dates it 1 ms before
     * itself (DB-44, DB-65), or for the file's end (DB-40, in `poll`). A turn-end or `<task-notification>` line
     * never follows, whatever its type: a `user` one is kept out by its content (8 of 450 ends would have been
     * dated by a report written after the close), nor a typed prompt the old prefilter skips (DB-110). Then the
     * title, the turn-end line, the last typed prompt, and the background tasks.
     */
    private watchSession;
    /**
     * DB-72: a task opens on a main `Bash` call's own result carrying `toolUseResult.backgroundTaskId`, set
     * whether the call asked for the background or Claude Code moved it there at its timeout; its start is that
     * result line's time. Text holding the acknowledgement anywhere else opens nothing. It closes on its report,
     * on a `queue-operation`, `user` or `attachment` line.
     */
    private watchTasks;
    /** Dates every pending end at `t` and sends each to `fold` as a `SessionEnd` with reason `exit`, once. */
    private dateEnds;
    /** False when the folder is a link: nothing is read through it, known agents included. */
    private discover;
    /**
     * The folder's real path against its project folder's. Worked out once both exist, because a
     * session's folder doesn't exist before its first message, and an unresolved path can't be compared.
     */
    private isLinked;
    /**
     * Reads a meta.json once per change. A read failure is tried again at the next poll, because this
     * can be an agent's only stop. A file that won't parse may be half-written, so it gets one poll to
     * move; one that stays put counts as refused and isn't read again until it does.
     */
    private readMeta;
    /**
     * D279: a read ends on a message. While the file has more than this read took, the lines from the first
     * line of the last message onward wait for the next read, so no message's spend is cut part way; what
     * is passed on is marked with each message's last stamp. Held lines are kept parsed: none is parsed
     * twice, and the budget is spent as before. A read with no bytes that has more, or one of a refused or
     * missing file, moves nothing held. Held lines over `READ_BUDGET` are passed on whole (a stated limit).
     */
    private pass;
    private takeLine;
    /**
     * A hook's line, held to what the hook writes (§5.3): one of the two events, a time, and the bound
     * session's id. Ids are checked here, not only at the spool (§5.3). Anything else is skipped and
     * counted: a `BLOCKED` may be lost with it.
     */
    private takeSpoolLine;
    /**
     * The time a recorded prompt stands under, or null when the other spool's copy of it is already taken. With the
     * hooks and the plugin both installed each question is recorded in both, a few milliseconds apart; read as two
     * prompts, a Yes closed one and `BLOCKED` stood on the other for as long as the approved command ran (ship run
     * #58). Two lines are one question when they come from different spools, name the same asker and tool, and are at
     * most `ASK_TWIN_MS` apart, the nearest first. Two lines of one spool are always two.
     *
     * The pairing outlives a restart: the plugin rewrites its file at every prompt and answer, and a question that
     * took the other copy's time on the second reading would be a second block to `fold`, which knows it by its time.
     */
    private askedAt;
    private sendLateStart;
    private record;
    private countBlocks;
    private count;
}
