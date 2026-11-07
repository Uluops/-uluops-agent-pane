// Turns one bound session's files into the records `normalize` reads. Panes are for subagents
// only (D17), so records come from <session>/subagents/, found by polling (D72): each agent's
// transcript, and its meta.json, which names it and carries the `finished` flag (§5.2.1). The main
// transcript makes no record. It is read for one thing: whether an `Agent` call succeeded, because
// a moved subagents/ writes nothing and no agent line could ever show the loss (§5.5).
import { closeSync, readdirSync, readSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Binding, Notice } from './binding.js';
import { viewNow } from './clock.js';
import { blocksOf, isDoc, isRead, lineTime, ShapeGate, type Doc } from './gate.js';
import { safeOpen, statOf, type OpenRefusal } from './safe_open.js';
import { realpathOrSelf } from './sessions.js';
import { LINE_CAP, READ_BUDGET, Tail } from './tail.js';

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
}

/** A `finished` flip. Timed by the file's mtime, which is all that says when it happened. */
export interface FinishedRecord {
  readonly event: 'Finished';
  readonly t_recv: number;
  readonly payload: { readonly session_id: string; readonly agent_id: string };
}

export type SourceRecord = LineRecord | FinishedRecord;

export interface IngestRead {
  readonly records: SourceRecord[];
  /** Budget ran out with files unread: poll again at once. */
  readonly more: boolean;
}

/** The shell's word on its sources, as `project` reads it (§5.5). */
export interface Health {
  /** False means the gate stopped the meter, so tokens print `—`. */
  readonly tokens: boolean;
  /** By agent. Above zero, that agent's totals are short and print `~`. A Map: `constructor` is a valid id. */
  readonly skipped: ReadonlyMap<string, number>;
}

interface Agent {
  readonly id: string;
  readonly tail: Tail;
  readonly metaPath: string;
  metaKey?: string;
  joined?: Joined;
  finished: boolean;
  /** meta.json has said `finished` at least once. */
  flagged: boolean;
  /** The latest handback's time. */
  handbackMs?: number;
  /** The first start, sent unnamed. Holds its ids and time only, never the prompt. */
  unnamedStart?: Doc;
}

const AGENT_FILE = /^agent-([A-Za-z0-9_-]{8,64})\.jsonl$/;
const HANDBACK = 'SubagentHandback';
/** A handback's flag lands with its last lines; this is margin, not a measurement. */
const FLAG_WAIT_MS = 5000;

/** A plain user line: no tool_result in it. `normalize` decides what it means; this only joins. */
function isStart(line: Doc): boolean {
  return line['type'] === 'user' && !blocksOf(line).some((b) => b['type'] === 'tool_result');
}

function parse(text: string): Doc | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isDoc(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export class Ingest {
  private readonly agents = new Map<string, Agent>();
  private readonly folder: string;
  /** Where `folder` must really be: its project folder is what `bind` checked (§5.3, D113). */
  private readonly realFolder: string;
  private readonly gate = new ShapeGate();
  private readonly main: Tail;
  private readonly agentCalls = new Set<string>();
  private agentCallsMade = 0;
  private agentFiles = 0;
  private caughtUp = false;
  private mainSeen = false;
  private mainGone = false;
  private newestLineMs = 0;
  private newestFileMs = 0;
  private readonly refusedFiles = new Set<string>();
  private readonly skippedLines = new Map<string, number>();

  constructor(private readonly binding: Binding) {
    const { transcript } = binding;
    this.folder = join(transcript.slice(0, -'.jsonl'.length), 'subagents');
    this.realFolder = join(realpathOrSelf(dirname(transcript)), basename(transcript, '.jsonl'), 'subagents');
    this.main = new Tail(transcript);
  }

  /** Replay has caught up once every file has been read to its end once (§5.3). */
  now(wallMs: number): number {
    const { caughtUp, newestLineMs, newestFileMs } = this;
    return viewNow({ caughtUp, wallMs, newestLineMs, newestFileMs });
  }

  get health(): Health {
    const { stopped, lost } = this.gate;
    return {
      tokens: !lost && !stopped.has('lines') && !stopped.has('tokens'),
      skipped: this.skippedLines,
    };
  }

  /** Unordered: `view_line` ranks them. Fixed text, and the version is pattern-checked. */
  notices(nowMs: number): Notice[] {
    const { stopped, lost, version } = this.gate;
    const notices: Notice[] = [];
    const source = (what: string) =>
      notices.push({ kind: 'source', text: `${what} unavailable for Claude Code ${version}` });
    if (lost || stopped.has('lines')) source('transcript lines');
    if (stopped.has('tokens')) source('token meter');
    if (stopped.has('tools')) source('tool calls');
    if (stopped.has('names')) source('agent names');
    if (this.agentCallsMade > 0 && this.agentFiles === 0) source('agent files');
    if (this.flagMissing(nowMs)) source('finished flag');
    const skipped = [...this.skippedLines.values()].reduce((sum, n) => sum + n, 0);
    if (skipped > 0) notices.push({ kind: 'skipped', text: `${skipped} records skipped` });
    if (this.refused > 0) notices.push({ kind: 'file', text: `${this.refused} files refused` });
    if (this.mainGone) notices.push({ kind: 'session', text: 'no session found' });
    return notices;
  }

  /** Stops still come from the handback, so this only says which of the two is missing (§5.5). */
  private flagMissing(nowMs: number): boolean {
    const agents = [...this.agents.values()];
    if (agents.some((a) => a.flagged)) return false;
    return agents.some((a) => a.handbackMs !== undefined && nowMs - a.handbackMs > FLAG_WAIT_MS);
  }

  /** Files seen and never read: a bad name, a link, a FIFO. Names stay in here, unprintable. */
  get refused(): number {
    return this.refusedFiles.size;
  }

  poll(budget: number = READ_BUDGET): IngestRead {
    // The main transcript first: an agent's first line lands before its call's result (1,838 of
    // 1,838 real calls), so a result read here means the listing below can see the file.
    const main = this.main.read(budget);
    this.seeFile(main.mtimeMs);
    this.noteRefusal(this.main.path, main.refusal);
    this.mainSeen ||= main.refusal === undefined;
    this.mainGone = this.mainSeen && main.refusal === 'missing';
    // A line skipped here shorts no total: this file makes no record. It can only hide a call.
    for (const text of main.lines) this.takeMainLine(text);
    this.discover();
    const records: SourceRecord[] = [];
    let left = budget - main.bytes;
    let more = main.more;
    for (const agent of this.agents.values()) {
      this.readMeta(agent, records);
      const read = agent.tail.read(left);
      left -= read.bytes;
      more ||= read.more;
      this.seeFile(read.mtimeMs);
      this.noteRefusal(agent.tail.path, read.refusal);
      if (read.restarted) this.skippedLines.delete(agent.id); // The same lines are about to count again.
      this.count(agent, read.skipped);
      for (const text of read.lines) this.takeLine(agent, text, records);
      this.sendLateStart(agent, records);
    }
    this.caughtUp ||= !more;
    return { records, more };
  }

  /** Clears as well as sets: a failure that passes shouldn't read as refused for the whole session. */
  private noteRefusal(path: string, refusal: OpenRefusal | undefined): void {
    if (refusal === undefined || refusal === 'missing') this.refusedFiles.delete(path);
    else this.refusedFiles.add(path);
  }

  private seeFile(mtimeMs: number): void {
    this.newestFileMs = Math.max(this.newestFileMs, mtimeMs);
  }

  /** Only a call that succeeded promises a file: a failed one spawns nothing (7 real sessions). */
  private takeMainLine(text: string): void {
    if (!text.includes('tool_use') && !text.includes('tool_result')) return;
    const line = parse(text);
    if (line === undefined) return;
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

  private discover(): void {
    let entries;
    if (realpathOrSelf(this.folder) !== this.realFolder) {
      this.refusedFiles.add(this.folder); // A link, here or above: `readdir` would follow it.
      this.agentFiles = 0;
      return;
    }
    this.refusedFiles.delete(this.folder);
    try {
      entries = readdirSync(this.folder, { withFileTypes: true });
    } catch (error) {
      // No agent yet, or none any more. Any other failure says nothing about how many there are.
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') this.agentFiles = 0;
      return;
    }
    this.agentFiles = 0;
    for (const entry of entries) {
      if (!entry.name.endsWith('.jsonl')) continue; // meta.json, and the harness's own side files.
      const id = AGENT_FILE.exec(entry.name)?.[1];
      if (id !== undefined) this.agentFiles += 1;
      if (id !== undefined && this.agents.has(id)) continue; // Its tail refuses what changes later.
      const path = join(this.folder, entry.name);
      if (id === undefined) {
        this.refusedFiles.add(path);
        continue;
      }
      const tail = new Tail(path); // A link or a FIFO is refused at its first read.
      const metaPath = join(this.folder, `agent-${id}.meta.json`);
      this.agents.set(id, { id, tail, metaPath, finished: false, flagged: false });
    }
  }

  /** Re-read only once read: a failure or a half-written file is tried again at the next poll. */
  private readMeta(agent: Agent, records: SourceRecord[]): void {
    const stat = statOf(agent.metaPath);
    if (stat === undefined) return;
    this.seeFile(stat.mtimeMs);
    const key = `${stat.mtimeMs}:${stat.size}`;
    if (key === agent.metaKey) return;
    const opened = safeOpen(agent.metaPath);
    if (!opened.ok) {
      this.noteRefusal(agent.metaPath, opened.refusal);
      return;
    }
    const size = Math.min(opened.stat.size, LINE_CAP + 1); // It can grow after the stat.
    const buffer = Buffer.allocUnsafe(size);
    let meta: Doc | undefined;
    try {
      const count = readSync(opened.fd, buffer, 0, size, 0);
      this.noteRefusal(agent.metaPath, count > LINE_CAP ? 'unreadable' : undefined);
      if (count <= LINE_CAP) meta = parse(buffer.toString('utf8', 0, count));
    } catch {
      this.noteRefusal(agent.metaPath, 'unreadable');
    } finally {
      closeSync(opened.fd);
    }
    if (meta === undefined) return;
    agent.metaKey = key;
    this.gate.checkMeta(meta);
    const { agentType, description, finished } = meta;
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
    agent.flagged ||= agent.finished;
  }

  private takeLine(agent: Agent, text: string, records: SourceRecord[]): void {
    const line = parse(text);
    const admitted = this.gate.admit(line);
    if (line !== undefined && !isRead(line)) return; // Nothing lost: `normalize` reads neither.
    if (line === undefined || !admitted) {
      this.count(agent, 1);
      return;
    }
    const time = lineTime(line); // An admitted line has a real one.
    this.newestLineMs = Math.max(this.newestLineMs, time);
    if (blocksOf(line).some((b) => b['name'] === HANDBACK)) agent.handbackMs = time;
    const start = isStart(line);
    if (start) delete agent.handbackMs; // A wake: that handback no longer says a flag is due.
    if (start && agent.joined === undefined && agent.unnamedStart === undefined) {
      const { type, timestamp, uuid } = line;
      agent.unnamedStart = { type, timestamp, uuid, message: { content: [] } };
    }
    records.push(this.record(agent, line, start ? agent.joined : undefined));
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

  private count(agent: Agent, skipped: number): void {
    if (skipped > 0) this.skippedLines.set(agent.id, (this.skippedLines.get(agent.id) ?? 0) + skipped);
  }
}
