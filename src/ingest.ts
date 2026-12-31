// Turns one bound session's files into the records `normalize` reads. Panes are for subagents
// only (D17), so records come from <session>/subagents/, found by polling (D72): each agent's
// transcript, and its meta.json, which names it and carries the `finished` flag (§5.2.1). The main
// transcript makes no record. It is read for one thing: whether an `Agent` call succeeded, because
// a moved subagents/ writes nothing and no agent line could ever show the loss (§5.5). And, from
// D147 and D149, for the main thread's prompts: the view line shows one while it stands, and no pane does.
import { readdirSync, readSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Binding, Notice } from './binding.js';
import { viewNow } from './clock.js';
import { SILENT_GRACE_MS, unrecordedAnswers, type MainCall, type MainFacts, type MainResult, type MainStart } from './derive.js';
import { blocksOf, carriesUsage, isDoc, isRead, lineTime, lostBlocks, ShapeGate, STOPPED_SOURCES, type Doc, type Source } from './gate.js';
import { forkStep, isStart, marked, messageOf, type ForkRead, opensFork } from './lines.js';
import { interrupted, type HookRecord } from './normalize.js';
import { closeQuietly, safeOpen, statOf, type OpenOptions, type OpenRefusal } from './safe_open.js';
import { clean, toolKey } from './sanitize.js';
import { AGENT_FILE, realpathOrSelf, SESSION_ID } from './sessions.js';
import { HOOK_EVENTS, RETENTION_MS } from './spool.js';
import { LINE_CAP, READ_BUDGET, Tail, type TailRead } from './tail.js';


export interface Joined {
  readonly agent: { readonly name: string };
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
  readonly payload: { readonly session_id: string; readonly agent_id: string };
}

export type SourceRecord = LineRecord | FinishedRecord | HookRecord;

/** The cap on a session's title, in code points (dashboard spec §0). */
export const TITLE_CAP = 60;

/** The report of a background task, as Claude Code writes it: `<task-id>` and a final `<status>` (dashboard §5.7). */
const NOTIFICATION = '<task-notification>';
/**
 * The session's own lines, found by their `type` or `subtype` before a line is parsed. JSON may put spaces between a
 * key and its value, so these allow them. Matched on the exact compact spelling, a Claude Code that wrote
 * `"type": "user"` would have lost the title, the turn end, the prompt and the end with no notice (lens run #90,
 * Sunzi F-1, Seneca SF-1). Each is matched again on the parsed line.
 */
const SESSION_LINE = /"type"\s*:\s*"(?:user|cost-state|ai-title)"|"subtype"\s*:\s*"turn_duration"/;
const CALL_STARTED = /"type"\s*:\s*"call-started"/;
/**
 * How long a turn's end may wait for its turn-end line before the list says it can't show your turn. Measured
 * 2026-12-30 on the real store: all 4,202 `end_turn` replies in terminal sessions were followed by `turn_duration`,
 * the slowest after 5.7 s (p99 1.8 s); none ended a file without one. Ten times the slowest, so a renamed line is
 * said while the session waits, not only after the next prompt (lens run #90).
 */
export const TURN_LINE_GRACE_MS = 60_000;
const REPORT_TAGS = /<task-id>(\w+)<\/task-id>|<status>(?:completed|failed|killed|stopped)<\/status>/g;

/** The tasks a line reports on: each `<task-id>`, paired with the final `<status>` after it. One pass over the tags:
 *  one pattern for the pair searched to the line's end again from every `<task-id>` with no status, and 1.3 MB of
 *  those in a tool's result held the view for 15 s (run #68). */
export function reportedTasks(text: string): string[] {
  const done: string[] = [];
  let open: string | undefined;
  for (const [, id] of text.matchAll(REPORT_TAGS)) {
    if (id !== undefined) open ??= id;
    else if (open !== undefined) {
      done.push(open);
      open = undefined;
    }
  }
  return done;
}
/** The line types a task's report is read on (C-11: 506, 6 and 4 of 516). */
const REPORT_LINES: ReadonlySet<unknown> = new Set(['queue-operation', 'user', 'attachment']);
/** The tags a typed prompt may start with (C-11, DB-110): a slash command, its message, a paste. */
const TYPED_TAGS = ['<command-name>', '<command-message>', '<pasted_content'];

/** A prompt's words: a string, or the text blocks of a list. An image adds none. */
function promptText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(isDoc)
    .map((block) => (block['type'] === 'text' && typeof block['text'] === 'string' ? block['text'] : ''))
    .join(' ');
}

/** Words a person typed (C-11): some text, not an interrupt, and no leading tag but a slash command's or a paste's.
 *  `<task-notification>`, `<local-command-stdout>` and `<system-reminder>` are written by the harness. */
function typedText(content: unknown): boolean {
  const text = promptText(content).trimStart();
  if (text === '' || text.startsWith('[Request interrupted')) return false;
  return !text.startsWith('<') || TYPED_TAGS.some((tag) => text.startsWith(tag));
}

/**
 * A prompt the person typed (dashboard DB-102, DB-110, C-11's `typed()`): a main `user` line that is not
 * meta, a compact summary, a tool's result or an interrupt, with typed words; or a prompt typed while the
 * main thread was busy, an `attachment` of type `queued_command` whose `origin.kind` is `human`.
 */
function typedPrompt(line: Doc): boolean {
  if (line['isMeta'] === true) return false;
  if (line['type'] === 'attachment') {
    const queued = line['attachment'];
    if (!isDoc(queued) || queued['type'] !== 'queued_command') return false;
    const origin = queued['origin'];
    return isDoc(origin) && origin['kind'] === 'human' && typedText(queued['prompt']);
  }
  if (line['type'] !== 'user' || line['isCompactSummary'] === true) return false;
  if (line['toolUseResult'] !== undefined && line['toolUseResult'] !== null) return false;
  if (blocksOf(line).some((block) => block['type'] === 'tool_result')) return false;
  const message = line['message'];
  return typedText(isDoc(message) ? message['content'] : undefined);
}

/** What the main transcript says of the main thread's turn (dashboard DB-59, DB-66, DB-68, DB-72). */
export interface TurnFacts {
  /** The newest turn-end line's time (`system` `turn_duration`), or null. */
  readonly endedAt: number | null;
  /** The time of a main reply that ended its turn (`end_turn`) with no turn-end line after it yet, or null. The
   *  line follows within seconds where Claude Code writes it, so one long overdue says it no longer does
   *  (`TURN_LINE_GRACE_MS`, lens run #90). */
  readonly endDueAt: number | null;
  /** Whether that line's `pendingBackgroundAgentCount` is above 0. Claude Code omits the key at zero (DB-75),
   *  so absent reads as none pending: a known fail-open (dashboard §8). */
  readonly agentsPending: boolean;
  /** Background shell tasks started and not yet reported: task id to start, its `Bash` result line's time. */
  readonly tasks: ReadonlyMap<string, number>;
  /** The last typed prompt's time, or null: where "this turn" starts (DB-102, DB-110). */
  readonly promptAt: number | null;
  /** The main thread finished a turn and a prompt was typed after it, with no turn-end line between: Claude Code no
   *  longer writes the line this reads, so `endedAt` says nothing (ship run #74). */
  readonly endLost: boolean;
  /** The last reply was stopped by the person (`esc`), and no turn-end line or reply has come since. */
  readonly interrupted: boolean;
}

/** Where a spool skip is counted: no agent's totals are short for it, but the view line says so. */
export const SPOOL_SKIPS = 'spool';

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

/** A line `takeLine` parsed and admitted, with its size, held until its message is whole (D279). */
interface Held {
  readonly record: LineRecord;
  readonly bytes: number;
}

interface Agent {
  readonly id: string;
  /** From the first line of the last message read onward, while the file has more than was read. */
  held: Held[];
  readonly tail: Tail;
  readonly metaPath: string;
  metaKey?: string;
  /** Read and didn't parse. Seen unchanged on a later poll, it isn't half-written: it's broken. */
  failedKey?: string;
  joined?: Joined;
  finished: boolean;
  /** `meta.json`'s `isFork`, and where the reading stands on a fork's inherited lines (D298, D355). */
  isFork: boolean;
  /** Read from its first line as no fork: wrong if it turns out to be one (`Ingest.misread`). */
  whole: boolean;
  fork: ForkRead;
  /** The first start, sent unnamed. Holds its ids and time only, never the prompt. */
  unnamedStart?: Doc;
}


/** Where the last assistant message of `lines` starts: its first line, `user` lines after it included.
 *  A message's lines are never split by another's (0 of 45,966, `spread_interval.py`). */
function lastMessageStart(lines: readonly Held[]): number {
  let at = lines.length - 1;
  while (at >= 0 && messageOf((lines[at] as Held).record.line) === undefined) at -= 1;
  if (at < 0) return lines.length;
  const id = messageOf((lines[at] as Held).record.line);
  let first = at;
  for (let k = at - 1; k >= 0; k -= 1) {
    const other = messageOf((lines[k] as Held).record.line);
    if (other === id) first = k;
    else if (other !== undefined) break;
  }
  return first;
}



const NOT_JSON = Symbol('not JSON');

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return NOT_JSON;
  }
}

function parse(text: string): Doc | undefined {
  const value = parseJson(text);
  return isDoc(value) ? value : undefined;
}

/**
 * The `permissionDecision.source` values that mean a person answered a prompt (D151). Only
 * `user_temporary` is measured (a Yes, PROBE-RESULTS §13, §14). Not a prefix match: a decision made
 * by a rule fires no `PermissionRequest`, so a source like `user_reject` with no prompt would read as a
 * silent hook. A source left out here can only hide a silent hook, never invent one.
 */
const ANSWERED: ReadonlySet<unknown> = new Set(['user_temporary']);

/** A person's answer: its line's time, and the call it answers (the first `tool_result`'s id), if it names one. */
interface Answer {
  readonly t: number;
  readonly call: string | null;
}

/** The latest time a `Date` can hold. A hook line past it is no time: one of 1e306 s overflowed to Infinity, which no
 *  loop over a strip's span ever reaches, so `follow` spun and answered neither `q` nor SIGTERM (ship run #83). */
const LAST_MS = 8.64e15;

/** Claude Code's own line for a reply stopped with `esc`: `[Request interrupted by user]`, or `... for tool use]`. */
const STOPPED = '[Request interrupted by user';
function stoppedByPerson(line: Doc): boolean {
  const content = isDoc(line['message']) ? line['message']['content'] : undefined;
  if (typeof content === 'string') return content.startsWith(STOPPED);
  return blocksOf(line).some((block) => block['type'] === 'text' && typeof block['text'] === 'string' && block['text'].startsWith(STOPPED));
}

export class Ingest {
  private readonly agents = new Map<string, Agent>();
  private readonly folder: string;
  /** Transcripts and meta.json are spelled under the projects root, `<root>/<slug>/<id>.jsonl`: one with a link below
   *  it is refused (ship run #85, F-4). The root is the transcript's own spelling of it, resolved at each read, so a
   *  root that did not exist at start, under a config folder reached through a link, still reads (ship run #87, I-1).
   *  The spool is not under it, so it is opened without. */
  private readonly open: OpenOptions;
  /** Where `folder` must really be: its project folder is what `bind` checked (§5.3, D113). */
  private realFolder?: string;
  private readonly gate = new ShapeGate();
  private readonly main: Tail;
  private readonly agentCalls = new Set<string>();
  private agentCallsMade = 0;
  private agentFiles = 0;
  private caughtUp = false;
  private spoolUnread = false;
  private mainSeen: boolean;
  private mainGone = false;
  private newestLineMs = 0;
  private newestFileMs = 0;
  private readonly refusedFiles = new Set<string>();
  /** Rebuilt at each listing, so a file that goes stops counting. */
  private badNames = 0;
  private readonly skippedLines = new Map<string, number>();
  private readonly blocksLost = new Map<string, Map<string, number>>();
  /** D147: the main thread's prompts and what ends them. Rebuilt when a file restarts. */
  private mainBlocks: number[] = [];
  private mainEnded: number | null = null;
  /** Every main prompt the spool holds, for `silent`: a transcript that starts over clears `mainBlocks`, not this. */
  private mainRecorded: number[] = [];
  private mainCalls: MainCall[] = [];
  private mainStarts: MainStart[] = [];
  /** Each main prompt's tool, by its time (DB-138). */
  private mainTools = new Map<number, string>();
  private mainResults: MainResult[] = [];
  private mainInterrupts: number[] = [];
  private mainTicks: number[] = [];
  private readonly mainMessages = new Set<string>();
  /** D151: when a person answered a prompt (`permissionDecision.source` starting `user`), by who: null is the main thread. */
  private readonly answered = new Map<string | null, Answer[]>();
  /** D291: when each call's own line was stamped, by who made it (null is the main thread) and `tool_use` id.
   *  An answer is dated by its call, so a prompt that stood across the install is not read as one the hooks
   *  missed. Kept per file, as `answered` is, so one transcript cannot re-date another's call, and dropped
   *  when its file restarts. */
  private readonly callStart = new Map<string | null, Map<string, number>>();
  /** The subagents' recorded prompts, by agent id. The main thread's are `mainBlocks`. */
  private readonly agentPrompts = new Map<string, number[]>();
  /** D311: the transcript's own end, the latest dated `cost-state`, kept apart from the spool's `mainEnded`;
   *  each is cleared only by its own file's restart (dashboard DB-30). */
  private transcriptEnded: number | null = null;
  /** `cost-state` lines read and not yet dated: each waits for a line that follows it or the file's end (DB-40, DB-44). */
  private endsPending = 0;
  /** The latest `aiTitle`, cleaned and capped. */
  private latestTitle: string | undefined;
  /** The newest turn-end line: its time, and whether it carried a pending background agent (DB-59). */
  private turnEnd: { readonly t: number; readonly agentsPending: boolean } | null = null;
  /** Main `Bash` calls whose result is not read yet: only such a result can open a task (DB-72). */
  private readonly bashCalls = new Set<string>();
  /** Background shell tasks not yet reported, by task id, with their start (DB-68, DB-72). */
  private readonly tasks = new Map<string, number>();
  /** The last typed prompt's time (DB-102, DB-110). */
  private promptAt: number | null = null;
  /** A main reply ended its turn (`end_turn`) and no turn-end line has followed. */
  private endDue = false;
  /** That reply's time, when it has one. */
  private endDueAt: number | null = null;
  /** A typed prompt came while one was due. Measured 2026-12-26: 0 of 1,513 such prompts in terminal sessions. */
  private endLost = false;
  private interrupted = false;

  /** The hooks' spool for this session (U17). Absent, nothing is read: no hooks, or a test. */
  private readonly spool: Tail | undefined;

  /** Agents read whole that turned out to be forks: their parent's lines were counted as theirs, and no record takes an
   *  event back, so the owner reads the session again with these as `forks` (ship run #77). */
  readonly misread = new Set<string>();

  constructor(
    private readonly binding: Binding,
    spoolPath?: string,
    /** Agents known to be forks before their meta.json is read. */
    private readonly forks: ReadonlySet<string> = new Set(),
  ) {
    const { transcript } = binding;
    this.folder = join(transcript.slice(0, -'.jsonl'.length), 'subagents');
    this.mainSeen = binding.present;
    this.open = { canonical: dirname(dirname(transcript)) };
    this.main = new Tail(transcript, this.open);
    this.spool = spoolPath === undefined ? undefined : new Tail(spoolPath);
  }

  /** Until every file has been read to its end once: the view line says `catching up` (§5.3). */
  get replaying(): boolean {
    return !this.caughtUp;
  }

  /** How far an agent's file has been read, so a report can be read again when it grows (§5.2.5).
   *  Undefined for an agent with no file seen. */
  consumed(agentId: string): number | undefined {
    return this.agents.get(agentId)?.tail.consumed;
  }

  /** Replay has caught up once every file has been read to its end once (§5.3). */
  now(wallMs: number): number {
    const { caughtUp, newestLineMs, newestFileMs } = this;
    return viewNow({ caughtUp, wallMs, newestLineMs, newestFileMs });
  }

  get health(): Health {
    const { stopped, lost } = this.gate;
    return {
      tokens: lost === undefined && !stopped.has('lines') && !stopped.has('tokens'),
      skipped: new Map(this.skippedLines),
      lostBlocks: new Map([...this.blocksLost].map(([id, kinds]) => [id, new Map(kinds)])),
      stopped: new Set([...stopped.keys(), ...(lost === undefined ? [] : (['lines'] as const))]),
    };
  }

  /** Unordered: `view_line` ranks them. Fixed text, and the version is pattern-checked. */
  notices(): Notice[] {
    const { stopped, lost, version } = this.gate;
    const notices: Notice[] = [];
    // What is missing and what to do come first, since a narrow line cuts the end; the version and the field are for
    // whoever fixes it (PC-7).
    const source = (what: string, field?: string) =>
      notices.push({
        kind: 'source',
        text: `can't ${what} · agent-pane may need an update (${version === 'unknown' ? 'version unknown' : version}${field === undefined ? '' : ` ${field}`})`,
      });
    for (const [name, what] of STOPPED_SOURCES) {
      const field = stopped.get(name) ?? (name === 'lines' ? lost : undefined);
      if (field !== undefined) source(what, field);
    }
    if (this.agentsUnfound) source('find subagent files');
    const skipped = [...this.skippedLines.values()].reduce((sum, n) => sum + n, 0);
    if (skipped > 0) notices.push({ kind: 'skipped', text: `${skipped} transcript line${skipped === 1 ? '' : 's'} skipped` });
    const blocks = this.lostBlockText();
    if (blocks !== undefined) notices.push({ kind: 'skipped', text: blocks });
    if (this.refused > 0) notices.push({ kind: 'file', text: `${this.refused} file${this.refused === 1 ? '' : 's'} can't be read` });
    if (this.mainGone) notices.push({ kind: 'session', text: 'transcript gone · showing what was read' });
    return notices;
  }

  /** Most-lost first, three at most: `4 tool blocks lost: 2 Read, 1 Agent, 1 tool result`. */
  private lostBlockText(): string | undefined {
    const totals = new Map<string, number>();
    for (const kinds of this.blocksLost.values()) {
      for (const [kind, n] of kinds) totals.set(kind, (totals.get(kind) ?? 0) + n);
    }
    if (totals.size === 0) return undefined;
    const ranked = [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const named = ranked.slice(0, 3).map(([kind, n]) => `${n} ${kind}`);
    if (ranked.length > 3) named.push(`${ranked.length - 3} more kinds`);
    const total = ranked.reduce((sum, [, n]) => sum + n, 0);
    return `${total} tool blocks lost: ${named.join(', ')}`;
  }

  /** An agent ran and no file of any is there: the session has subagents, and none can be shown. */
  get agentsUnfound(): boolean {
    return !this.mainGone && this.agentCallsMade > 0 && this.agentFiles === 0;
  }

  /** Files that can't be read right now: a bad name, a link, a FIFO. Names stay in here, unprintable. */
  get refused(): number {
    return this.refusedFiles.size + this.badNames;
  }

  /**
   * One pass over the session's files, spending `budget` on transcript bytes. Never throws: what a
   * file can't give shows in `refused`, `health` and `notices`. Poll again at once while `more`.
   */
  poll(budget: number = READ_BUDGET): IngestRead {
    // The main transcript first: an agent's first line lands before its call's result (1,838 of
    // 1,838 real calls), so a result read here means the listing below can see the file.
    const main = this.main.read(budget);
    this.noteRefusal(this.main.path, main.refusal);
    this.mainSeen ||= main.refusal !== 'missing';
    this.mainGone = this.mainSeen && main.refusal === 'missing';
    // A line skipped here shorts no total, since this file makes no record, but it can hide a call.
    if (main.skipped > 0) this.gate.checkMain(undefined);
    if (main.restarted) this.resetMain();
    const records: SourceRecord[] = [];
    for (const text of main.lines) this.takeMainLine(text, records);
    // DB-40: an end nothing followed by the file's end is dated by the file's mtime at this read, which is at
    // or after every line written before the close (C-7: 315 of 315 closed sessions, 230 with subagents).
    if (this.endsPending > 0 && !main.more && main.refusal === undefined) this.dateEnds(Math.floor(main.mtimeMs), records);
    const listed = this.discover();
    let left = budget - main.bytes;
    let more = main.more;
    for (const agent of listed ? this.agents.values() : []) {
      this.readMeta(agent, records);
      const read = agent.tail.read(left);
      left -= read.bytes;
      more ||= read.more;
      this.seeFile(read.mtimeMs); // Agent files only: no other file's time can lower a line's.
      this.noteRefusal(agent.tail.path, read.refusal);
      if (read.restarted) {
        this.skippedLines.delete(agent.id); // The same lines are about to count again.
        this.answered.delete(agent.id);
        this.callStart.delete(agent.id);
        this.blocksLost.delete(agent.id);
        agent.held = []; // And so are the held ones.
        agent.fork = 'unread';
        agent.whole = false;
      }
      this.count(agent, read.skipped);
      const fresh: Held[] = [];
      for (const text of read.lines) this.takeLine(agent, text, fresh);
      this.pass(agent, fresh, read, records);
      this.sendLateStart(agent, records);
    }
    if (this.spool !== undefined) {
      const read = this.spool.read(left);
      left -= read.bytes;
      more ||= read.more;
      // A missing spool is a healthy install with no prompt yet; only a link or a FIFO is refused.
      this.noteRefusal(this.spool.path, read.refusal);
      this.spoolUnread = read.refusal !== undefined && read.refusal !== 'missing';
      this.seeFile(read.mtimeMs); // The spool from U17 (D111): no hook line is later than its file.
      if (read.restarted) {
        this.skippedLines.delete(SPOOL_SKIPS);
        this.mainBlocks = [];
        this.mainTools = new Map();
        this.agentPrompts.clear();
        this.mainRecorded = [];
        this.mainEnded = null;
      }
      if (read.skipped > 0) this.skippedLines.set(SPOOL_SKIPS, (this.skippedLines.get(SPOOL_SKIPS) ?? 0) + read.skipped);
      for (const text of read.lines) this.takeSpoolLine(text, records);
    }
    this.caughtUp ||= !more;
    return { records, more, bytes: budget - left };
  }

  /** The last poll could not read the spool: it says nothing about which prompts stand (ship run #70). */
  get spoolRefused(): boolean {
    return this.spoolUnread;
  }

  /** Clears as well as sets: a failure that passes shouldn't read as refused for the whole session. */
  private noteRefusal(path: string, refusal: OpenRefusal | undefined): void {
    if (refusal === undefined || refusal === 'missing') this.refusedFiles.delete(path);
    else this.refusedFiles.add(path);
  }

  private seeFile(mtimeMs: number): void {
    this.newestFileMs = Math.max(this.newestFileMs, mtimeMs);
  }

  /** The main thread's state, for the view line's prompt (D147). Its end is the latest of the spool's and the
   *  transcript's (D311): either closes a prompt. */
  get mainThread(): MainFacts {
    const { mainBlocks: blocks, mainCalls: calls, mainResults: results, mainInterrupts: interrupts, mainTicks: ticks, mainStarts: starts, mainTools: tools } = this;
    const { mainEnded: spool, transcriptEnded: transcript } = this;
    const ended = spool === null ? transcript : transcript === null ? spool : Math.max(spool, transcript);
    return { blocks, tools, calls, starts, results, interrupts, ticks, ended };
  }

  /** The session's latest `aiTitle`, cleaned and capped at `TITLE_CAP`, or undefined. */
  get title(): string | undefined {
    return this.latestTitle;
  }

  /** Your turn's facts (dashboard DB-59): read for every session, drawn only by the dashboard. */
  get turn(): TurnFacts {
    const { turnEnd } = this;
    return { endedAt: turnEnd?.t ?? null, endDueAt: this.endDueAt, agentsPending: turnEnd?.agentsPending ?? false, tasks: new Map(this.tasks), promptAt: this.promptAt, endLost: this.endLost, interrupted: this.interrupted };
  }

  /** A main transcript that starts over took the answers with it, so the prompts they answered go
   *  too; otherwise each would stand again until the next request (D149). */
  private resetMain(): void {
    this.mainBlocks = [];
    this.mainTools = new Map();
    this.mainCalls = [];
    this.mainStarts = [];
    this.mainResults = [];
    this.mainInterrupts = [];
    this.mainTicks = [];
    this.mainMessages.clear();
    this.answered.delete(null);
    this.callStart.delete(null);
    // Read again from the top, the end is dated again by what is read then: the restart exception (D311, §5.3).
    this.transcriptEnded = null;
    this.endsPending = 0;
    this.latestTitle = undefined;
    this.turnEnd = null;
    this.bashCalls.clear();
    this.tasks.clear();
    this.promptAt = null;
    this.endDue = false;
    this.endDueAt = null;
    this.endLost = false;
    this.interrupted = false;
  }

  /** D151: the follower's witness that a hook ran. A person's answer in a transcript with no prompt
   *  recorded for it, older than the grace: `now` is the view's clock. */
  silent(now: number, since = -Infinity): boolean {
    // A prompt asked before the hooks were installed had no hook to record it, whenever it was answered
    // (D291): only an answer whose call began at or after the install counts. A call whose line was never
    // read has no known start, so its answer's own time stands in, as before D291. Pairing and the grace
    // still run on the answer's time. The dialog does not wait for the hook (PROBE-RESULTS §19, T-4), so a prompt
    // can be recorded just after its answer: pairing allows for it (D299). An answer older than the retention may have
    // had its prompt swept with the spool, so it is no witness either (ship run #75).
    const missed = (who: string | null, prompts: readonly number[]): boolean =>
      unrecordedAnswers(
        (this.answered.get(who) ?? []).filter((a) => (a.call === null ? a.t : (this.callStart.get(who)?.get(a.call) ?? a.t)) >= since).map((a) => a.t),
        prompts,
      ).some((t) => now - t > SILENT_GRACE_MS && now - t <= RETENTION_MS);
    if (missed(null, this.mainRecorded)) return true;
    return [...this.answered.keys()].some((who) => who !== null && missed(who, this.agentPrompts.get(who) ?? []));
  }

  private noteAnswer(who: string | null, line: Doc, t: number): void {
    const said = line['permissionDecision'];
    if (!isDoc(said) || !ANSWERED.has(said['source'])) return;
    const asked = blocksOf(line).find((block) => block['type'] === 'tool_result')?.['tool_use_id'];
    const times = this.answered.get(who) ?? [];
    times.push({ t, call: typeof asked === 'string' ? asked : null });
    this.answered.set(who, times);
  }

  /** D291: a call's start is its own line's time, kept by id for the answer that names it. */
  private noteCalls(who: string | null, line: Doc, t: number): void {
    if (line['type'] !== 'assistant') return;
    for (const block of blocksOf(line)) {
      if (block['type'] !== 'tool_use' || typeof block['id'] !== 'string') continue;
      const starts = this.callStart.get(who) ?? new Map<string, number>();
      starts.set(block['id'], t);
      this.callStart.set(who, starts);
    }
  }

  /** A new message is a new request; a result or an interrupt answers a prompt (D149). Repeat lines
   *  of one message share its id, so a later line of the message that asked can't end its prompt. */
  private watchMain(line: Doc): void {
    const t = lineTime(line);
    if (!Number.isFinite(t)) return;
    const message = line['message'];
    if (line['type'] === 'assistant' && isDoc(message) && isDoc(message['usage']) && typeof message['id'] === 'string') {
      if (!this.mainMessages.has(message['id'])) {
        this.mainMessages.add(message['id']);
        this.mainTicks.push(t);
      }
    }
    if (line['type'] === 'call-started') {
      const { toolUseId: id, name } = line;
      if (typeof id === 'string' && typeof name === 'string') this.mainStarts.push({ id, name: toolKey(name), t });
      return;
    }
    this.noteCalls(null, line, t);
    // D152: a call is kept by id, with its line's time; the asking call is the one stamped just before its prompt.
    if (line['type'] === 'assistant') {
      for (const block of blocksOf(line)) {
        if (block['type'] === 'tool_use' && typeof block['id'] === 'string') this.mainCalls.push({ id: block['id'], t });
      }
    }
    if (line['type'] !== 'user') return;
    const blocks = blocksOf(line);
    if (blocks.some((block) => block['type'] === 'tool_result')) this.noteAnswer(null, line, t);
    for (const block of blocks) {
      if (block['type'] === 'tool_result') this.mainResults.push({ id: typeof block['tool_use_id'] === 'string' ? block['tool_use_id'] : null, t });
    }
    if (interrupted(blocks)) this.mainInterrupts.push(t);
  }

  /** Only a call that succeeded promises a file: a failed one spawns nothing (7 real sessions). */
  private takeMainLine(text: string, records: SourceRecord[]): void {
    const tools = text.includes('tool_use') || text.includes('tool_result');
    // A line with usage and no tool says only that a request was made (D147); an interrupt marker,
    // that a prompt was refused (D149); a `call-started`, that it was approved (DB-138). None is gated: the gate covers the tool lines this file
    // was read for, and a bad text line hides no call.
    const watched = tools || text.includes('"usage"') || text.includes('[Request interrupted') || CALL_STARTED.test(text);
    // D311 and the dashboard's your turn (§5.7): the session's end, its title, the turn-end line and a
    // background task's report. Each is matched again on the parsed line, so a tool result quoting one opens nothing.
    const notified = text.includes(NOTIFICATION);
    // DB-102, DB-110: a `user` line or a `queued_command` attachment may be a typed prompt. Neither follows an end.
    const session = notified || text.includes('"queued_command"') || SESSION_LINE.test(text);
    if (!watched && !session) return;
    const line = parse(text);
    if (tools) this.gate.checkMain(line);
    if (line === undefined) return;
    this.watchSession(line, text, watched && !notified, records);
    if (!watched) return;
    this.watchMain(line);
    if (!tools) return;
    this.gate.noteVersion(line);
    for (const block of blocksOf(line)) {
      const { id, name, tool_use_id: answered, is_error: failed } = block;
      if (block['type'] === 'tool_use' && name === 'Agent' && typeof id === 'string') {
        this.agentCalls.add(id);
      }
      if (block['type'] === 'tool_result' && typeof answered === 'string' && this.agentCalls.delete(answered)) {
        if (failed !== true) this.agentCallsMade += 1;
      }
    }
  }

  /**
   * D311: a `cost-state` line is a session end. It carries no `timestamp` (C-6), so it waits, undated, for
   * a main `user` or `assistant` line the old prefilter passes with a finite time, which dates it 1 ms before
   * itself (DB-44, DB-65), or for the file's end (DB-40, in `poll`). A turn-end or `<task-notification>` line
   * never follows, whatever its type: a `user` one is kept out by its content (8 of 450 ends would have been
   * dated by a report written after the close), nor a typed prompt the old prefilter skips (DB-110). Then the
   * title, the turn-end line, the last typed prompt, and the background tasks.
   */
  private watchSession(line: Doc, text: string, follows: boolean, records: SourceRecord[]): void {
    const { type } = line;
    const t = lineTime(line);
    if (this.endsPending > 0 && follows && (type === 'user' || type === 'assistant') && Number.isFinite(t)) this.dateEnds(t - 1, records);
    if (type === 'cost-state') this.endsPending += 1;
    if (type === 'ai-title' && typeof line['aiTitle'] === 'string') {
      const title = clean(line['aiTitle'].trim(), TITLE_CAP);
      this.latestTitle = title === '' ? undefined : title;
    }
    if (type === 'system' && line['subtype'] === 'turn_duration' && Number.isFinite(t) && (this.turnEnd === null || t >= this.turnEnd.t)) {
      const count = line['pendingBackgroundAgentCount'];
      this.turnEnd = { t, agentsPending: typeof count === 'number' && count > 0 };
    }
    if (type === 'system' && line['subtype'] === 'turn_duration') {
      this.endDue = false;
      this.endDueAt = null;
      this.endLost = false;
      this.interrupted = false;
    }
    if (type === 'user' && stoppedByPerson(line)) this.interrupted = true;
    else if (type === 'assistant' || typedPrompt(line)) this.interrupted = false;
    if (type === 'assistant') {
      this.endDue = isDoc(line['message']) && line['message']['stop_reason'] === 'end_turn';
      this.endDueAt = this.endDue && Number.isFinite(t) ? t : null;
    }
    if (typedPrompt(line)) {
      if (this.endDue) this.endLost = true;
      if (Number.isFinite(t) && (this.promptAt === null || t >= this.promptAt)) this.promptAt = t;
    }
    this.watchTasks(line, text, t);
  }

  /**
   * DB-72: a task opens on a main `Bash` call's own result carrying `toolUseResult.backgroundTaskId`, set
   * whether the call asked for the background or Claude Code moved it there at its timeout; its start is that
   * result line's time. Text holding the acknowledgement anywhere else opens nothing. It closes on its report,
   * on a `queue-operation`, `user` or `attachment` line.
   */
  private watchTasks(line: Doc, text: string, t: number): void {
    const { type } = line;
    if (type === 'assistant') {
      for (const block of blocksOf(line)) {
        if (block['type'] === 'tool_use' && block['name'] === 'Bash' && typeof block['id'] === 'string') this.bashCalls.add(block['id']);
      }
    }
    if (type === 'user') {
      const result = line['toolUseResult'];
      const task = isDoc(result) ? result['backgroundTaskId'] : undefined;
      for (const block of blocksOf(line)) {
        if (block['type'] !== 'tool_result' || typeof block['tool_use_id'] !== 'string' || !this.bashCalls.delete(block['tool_use_id'])) continue;
        if (typeof task === 'string' && task !== '' && Number.isFinite(t)) this.tasks.set(task, t);
      }
    }
    if (this.tasks.size > 0 && REPORT_LINES.has(type) && text.includes(NOTIFICATION)) {
      for (const id of reportedTasks(text)) this.tasks.delete(id);
    }
  }

  /** Dates every pending end at `t` and sends each to `fold` as a `SessionEnd` with reason `exit`, once. */
  private dateEnds(t: number, records: SourceRecord[]): void {
    for (let n = 0; n < this.endsPending; n += 1) {
      records.push({ event: 'SessionEnd', t_recv: t / 1000, payload: { session_id: this.binding.sessionId, reason: 'exit' } });
    }
    this.endsPending = 0;
    this.transcriptEnded = Math.max(this.transcriptEnded ?? t, t);
  }

  /** False when the folder is a link: nothing is read through it, known agents included. */
  private discover(): boolean {
    let entries;
    if (this.isLinked()) {
      this.refusedFiles.add(this.folder); // A link, here or above: `readdir` would follow it.
      this.agentFiles = 0;
      this.badNames = 0;
      return false;
    }
    this.refusedFiles.delete(this.folder);
    try {
      entries = readdirSync(this.folder, { withFileTypes: true });
    } catch (error) {
      // No agent yet, or none any more. Any other failure says nothing about how many there are,
      // but it hides any agent that starts now, so it counts.
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        this.agentFiles = 0;
        this.badNames = 0;
      } else {
        this.refusedFiles.add(this.folder);
      }
      return true;
    }
    this.agentFiles = 0;
    this.badNames = 0;
    for (const entry of entries) {
      if (!entry.name.endsWith('.jsonl')) continue; // meta.json, and the harness's own side files.
      const id = AGENT_FILE.exec(entry.name)?.[1];
      if (id !== undefined) this.agentFiles += 1;
      if (id === undefined) {
        this.badNames += 1;
        continue;
      }
      if (this.agents.has(id)) continue; // Its tail refuses what changes later.
      const tail = new Tail(join(this.folder, entry.name), this.open); // A link or a FIFO is refused at its first read.
      const metaPath = join(this.folder, `agent-${id}.meta.json`);
      this.agents.set(id, { id, tail, metaPath, finished: false, isFork: this.forks.has(id), whole: false, fork: 'unread', held: [] });
    }
    return true;
  }

  /**
   * The folder's real path against its project folder's. Worked out once both exist, because a
   * session's folder doesn't exist before its first message, and an unresolved path can't be compared.
   */
  private isLinked(): boolean {
    const real = realpathOrSelf(this.folder);
    if (real === this.folder && statOf(this.folder) === undefined) return false; // Nothing there to follow.
    const { transcript } = this.binding;
    this.realFolder ??= join(realpathOrSelf(dirname(transcript)), basename(transcript, '.jsonl'), 'subagents');
    return real !== this.realFolder;
  }

  /**
   * Reads a meta.json once per change. A read failure is tried again at the next poll, because this
   * can be an agent's only stop. A file that won't parse may be half-written, so it gets one poll to
   * move; one that stays put counts as refused and isn't read again until it does.
   */
  private readMeta(agent: Agent, records: SourceRecord[]): void {
    const stat = statOf(agent.metaPath);
    if (stat === undefined) {
      this.noteRefusal(agent.metaPath, undefined);
      return;
    }
    const key = `${stat.mtimeMs}:${stat.size}`;
    if (key === agent.metaKey) {
      this.noteRefusal(agent.metaPath, undefined);
      return;
    }
    if (key === agent.failedKey) {
      this.noteRefusal(agent.metaPath, 'unreadable');
      return;
    }
    const opened = safeOpen(agent.metaPath, this.open);
    if (!opened.ok) {
      this.noteRefusal(agent.metaPath, opened.refusal);
      return;
    }
    let value: unknown = NOT_JSON;
    try {
      if (opened.stat.size > LINE_CAP) {
        this.noteRefusal(agent.metaPath, 'unreadable');
        return;
      }
      const buffer = Buffer.allocUnsafe(opened.stat.size);
      const count = readSync(opened.fd, buffer, 0, buffer.length, 0);
      this.noteRefusal(agent.metaPath, undefined);
      value = parseJson(buffer.toString('utf8', 0, count));
    } catch {
      this.noteRefusal(agent.metaPath, 'unreadable');
      return;
    } finally {
      closeQuietly(opened.fd);
    }
    if (value === NOT_JSON) {
      agent.failedKey = key;
      return;
    }
    agent.metaKey = key;
    this.gate.checkMeta(value);
    if (!isDoc(value)) return;
    const { agentType, description, finished } = value;
    agent.isFork = value['isFork'] === true || this.forks.has(agent.id);
    if (agent.isFork && agent.whole) this.misread.add(agent.id);
    if (typeof agentType === 'string') {
      agent.joined = {
        agent: { name: agentType },
        ...(typeof description === 'string' ? { task_summary: description } : {}),
      };
    }
    if (finished === true && !agent.finished) {
      records.push({
        event: 'Finished',
        t_recv: opened.stat.mtimeMs / 1000,
        payload: { session_id: this.binding.sessionId, agent_id: agent.id },
      });
    }
    agent.finished = finished === true;
  }

  /**
   * D279: a read ends on a message. While the file has more than this read took, the lines from the first
   * line of the last message onward wait for the next read, so no message's spend is cut part way; what
   * is passed on is marked with each message's last stamp. Held lines are kept parsed: none is parsed
   * twice, and the budget is spent as before. A read with no bytes that has more, or one of a refused or
   * missing file, moves nothing held. Held lines over `READ_BUDGET` are passed on whole (a stated limit).
   */
  private pass(agent: Agent, fresh: readonly Held[], read: TailRead, records: SourceRecord[]): void {
    if (read.bytes === 0 && (read.more || read.refusal !== undefined)) return;
    const lines = agent.held.length === 0 ? fresh : [...agent.held, ...fresh];
    let cut = read.more ? lastMessageStart(lines) : lines.length;
    if (cut < lines.length && lines.slice(cut).reduce((sum, held) => sum + held.bytes, 0) > READ_BUDGET) cut = lines.length;
    agent.held = lines.slice(cut);
    for (const record of marked(lines.slice(0, cut).map((held) => held.record))) records.push(record); // A loop: a spread of a whole read's lines can overflow the stack.
  }

  private takeLine(agent: Agent, text: string, records: Held[]): void {
    let parsed = parse(text);
    if (parsed !== undefined) {
      const step = forkStep(agent.fork, parsed, agent.isFork);
      if (agent.fork === 'unread' && step.state === 'own') agent.whole = !agent.isFork;
      agent.fork = step.state;
      // With no meta.json to say so, its own prompt does.
      if (agent.whole && agent.metaKey === undefined && opensFork(parsed)) this.misread.add(agent.id);
      if (step.line === undefined) return; // The parent's line, counted on the parent (D298).
      parsed = step.line;
    }
    const line = this.gate.admit(agent.id, parsed);
    if (parsed !== undefined && !isRead(parsed)) {
      if (carriesUsage(parsed)) this.count(agent, 1); // A lost assistant line, so its totals are short.
      return; // Otherwise nothing lost: `normalize` reads neither.
    }
    const lost = parsed === undefined ? [] : lostBlocks(parsed);
    this.countBlocks(agent, lost);
    if (line === undefined) {
      if (lost.length === 0) this.count(agent, 1); // Otherwise the blocks are the count.
      return;
    }
    const time = lineTime(line); // An admitted line has a real one.
    this.newestLineMs = Math.max(this.newestLineMs, time);
    this.noteCalls(agent.id, line, time);
    if (blocksOf(line).some((block) => block['type'] === 'tool_result')) this.noteAnswer(agent.id, line, time);
    const start = isStart(line);
    if (start && agent.joined === undefined && agent.unnamedStart === undefined) {
      const { type, timestamp, uuid } = line;
      agent.unnamedStart = { type, timestamp, uuid, message: { content: [] } };
    }
    records.push({ record: this.record(agent, line, start ? agent.joined : undefined), bytes: Buffer.byteLength(text) });
  }

  /**
   * A hook's line, held to what the hook writes (§5.3): one of the two events, a time, and the bound
   * session's id. Ids are checked here, not only at the spool (§5.3). Anything else is skipped and
   * counted: a `BLOCKED` may be lost with it.
   */
  private takeSpoolLine(text: string, records: SourceRecord[]): void {
    const line = parse(text);
    const payload = line?.['payload'];
    const event = line?.['event'];
    const t = line?.['t_recv'];
    const valid =
      line !== undefined &&
      typeof event === 'string' &&
      HOOK_EVENTS.includes(event) &&
      typeof t === 'number' &&
      t > 0 &&
      t * 1000 <= LAST_MS &&
      isDoc(payload) &&
      payload['session_id'] === this.binding.sessionId &&
      (payload['agent_id'] === undefined || (typeof payload['agent_id'] === 'string' && SESSION_ID.test(payload['agent_id'])));
    if (!valid) {
      this.skippedLines.set(SPOOL_SKIPS, (this.skippedLines.get(SPOOL_SKIPS) ?? 0) + 1);
      return;
    }
    this.newestLineMs = Math.max(this.newestLineMs, t * 1000);
    if (event === 'SessionEnd') {
      this.mainEnded = Math.max(this.mainEnded ?? 0, t * 1000);
    } else if (typeof payload['agent_id'] === 'string') {
      const times = this.agentPrompts.get(payload['agent_id']) ?? [];
      times.push(t * 1000);
      this.agentPrompts.set(payload['agent_id'], times);
    } else {
      this.mainBlocks.push(t * 1000);
      this.mainRecorded.push(t * 1000);
      if (typeof payload['tool_name'] === 'string') this.mainTools.set(t * 1000, toolKey(payload['tool_name']));
    }
    records.push({ event, t_recv: t, payload });
  }

  private sendLateStart(agent: Agent, records: SourceRecord[]): void {
    if (agent.joined === undefined || agent.unnamedStart === undefined) return;
    records.push(this.record(agent, agent.unnamedStart, { ...agent.joined, late: true }));
    delete agent.unnamedStart;
  }

  private record(agent: Agent, line: Doc, joined: Joined | undefined): LineRecord {
    const base = { event: 'line', session_id: this.binding.sessionId, agent: agent.id, line } as const;
    return joined === undefined ? base : { ...base, joined };
  }

  private countBlocks(agent: Agent, kinds: readonly string[]): void {
    if (kinds.length === 0) return;
    const counts = this.blocksLost.get(agent.id) ?? new Map<string, number>();
    for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    this.blocksLost.set(agent.id, counts);
  }

  private count(agent: Agent, skipped: number): void {
    if (skipped > 0) this.skippedLines.set(agent.id, (this.skippedLines.get(agent.id) ?? 0) + skipped);
  }
}
