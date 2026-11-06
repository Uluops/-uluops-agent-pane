// Turns one bound session's files into the records `normalize` reads. Panes are for subagents
// only (D17), so the source is <session>/subagents/, found by polling (D72): each agent's
// transcript, and its meta.json, which names it and carries the `finished` flag (§5.2.1).
import { lstatSync, readdirSync, readFileSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import type { Binding } from './binding.js';
import { safeOpen } from './safe_open.js';
import { LINE_CAP, READ_BUDGET, Tail } from './tail.js';

type Doc = Record<string, unknown>;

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

interface Agent {
  readonly id: string;
  readonly tail: Tail;
  readonly metaPath: string;
  metaKey?: string;
  joined?: Joined;
  finished: boolean;
  /** The first start, sent unnamed. Holds its ids and time only, never the prompt. */
  unnamedStart?: Doc;
}

const AGENT_FILE = /^agent-([A-Za-z0-9_-]{8,64})\.jsonl$/;

function isDoc(value: unknown): value is Doc {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A plain user line: no tool_result in it. `normalize` decides what it means; this only joins. */
function isStart(line: Doc): boolean {
  if (line['type'] !== 'user') return false;
  const content = isDoc(line['message']) ? line['message']['content'] : undefined;
  return !(Array.isArray(content) && content.some((b) => isDoc(b) && b['type'] === 'tool_result'));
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
  private readonly refusedFiles = new Set<string>();
  private readonly skippedLines = new Map<string, number>();

  constructor(private readonly binding: Binding) {
    this.folder = join(binding.transcript.slice(0, -'.jsonl'.length), 'subagents');
  }

  /** Lines skipped so far, by agent. A count above zero means that agent's totals are short. */
  get skipped(): ReadonlyMap<string, number> {
    return this.skippedLines;
  }

  /** Files seen and never read: a bad name, a link, a FIFO. Names stay in here, unprintable. */
  get refused(): number {
    return this.refusedFiles.size;
  }

  poll(budget: number = READ_BUDGET): IngestRead {
    this.discover();
    const records: SourceRecord[] = [];
    let left = budget;
    let more = false;
    for (const agent of this.agents.values()) {
      this.readMeta(agent, records);
      const read = agent.tail.read(left);
      left -= read.bytes;
      more ||= read.more;
      if (read.refusal !== undefined && read.refusal !== 'missing') this.refusedFiles.add(agent.tail.path);
      this.count(agent, read.skipped);
      for (const text of read.lines) this.takeLine(agent, text, records);
      this.sendLateStart(agent, records);
    }
    return { records, more };
  }

  private discover(): void {
    let entries;
    try {
      entries = readdirSync(this.folder, { withFileTypes: true });
    } catch {
      return; // No agent yet.
    }
    for (const entry of entries) {
      if (!entry.name.endsWith('.jsonl')) continue; // meta.json, and the harness's own side files.
      const id = AGENT_FILE.exec(entry.name)?.[1];
      if (id !== undefined && this.agents.has(id)) continue; // Its tail refuses what changes later.
      const path = join(this.folder, entry.name);
      if (id === undefined) {
        this.refusedFiles.add(path);
        continue;
      }
      const tail = new Tail(path); // A link or a FIFO is refused at its first read.
      const metaPath = join(this.folder, `agent-${id}.meta.json`);
      this.agents.set(id, { id, tail, metaPath, finished: false });
    }
  }

  /** Re-read only when the file moves. A half-written file moves again when it is finished. */
  private readMeta(agent: Agent, records: SourceRecord[]): void {
    const stat = lstatSync(agent.metaPath, { throwIfNoEntry: false });
    if (stat === undefined) return;
    const key = `${stat.mtimeMs}:${stat.size}`;
    if (key === agent.metaKey) return;
    agent.metaKey = key;
    const opened = safeOpen(agent.metaPath);
    if (!opened.ok) {
      if (opened.refusal !== 'missing') this.refusedFiles.add(agent.metaPath);
      return;
    }
    let meta: Doc | undefined;
    try {
      if (opened.stat.size <= LINE_CAP) meta = parse(readFileSync(opened.fd, 'utf8'));
    } finally {
      closeSync(opened.fd);
    }
    if (meta === undefined) return;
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
  }

  private takeLine(agent: Agent, text: string, records: SourceRecord[]): void {
    const line = parse(text);
    if (line === undefined) {
      this.count(agent, 1);
      return;
    }
    const start = isStart(line);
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
