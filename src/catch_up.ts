// Catch-up from a transcript for the in-session pane (main spec §11.1, R3-3; D316). An agent that started
// before the pane loaded (a session that ran before the plugin, or before a hot reload) was never seen
// spawning, so Adapter A holds nothing for it; its transcript is read instead, once, whole, through the same
// shape gate and `normalize` the follower uses. Pure: the plugin reads the files over `$.fs` and hands the
// text here, so this module has no Node in it and is copied into the plugin by `build:plugin`.
//
// It follows `Ingest`'s path for one agent file read to its end (`src/ingest.ts`: `takeLine`, `pass`,
// `readMeta`), so the events it makes are the events the follower makes from the same bytes, and the test
// holds the two equal. What differs, and why:
//   - The file comes whole (`$.fs.read` has no offset read). There is no tail to hold back: every line up to
//     the last newline is passed on, marked with its message's last stamp (D279) over the whole read.
//   - meta.json is read first, so the start line is named when it is read and no late start is sent.
//   - A file over `TRANSCRIPT_CAP` is never read (`$.fs.read` rejects it): the plugin draws that agent `~`
//     with a notice, and nothing here is called. Never a partial read.
import { blocksOf, carriesUsage, isDoc, isRead, lineTime, lostBlocks, ShapeGate, type Doc } from './gate.js';
import type { FinishedRecord, Joined, LineRecord } from './ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from './normalize.js';

/** `$.fs.read` rejects a file over 4 MiB (Claude Code 2.1.316): a larger transcript cannot be caught up. */
export const TRANSCRIPT_CAP = 4 * 1024 * 1024;

/** What one agent file and its meta.json came to. */
export interface CaughtUp {
  readonly events: PaneEvent[];
  /** The agent's name from meta.json, or null when it gave none. */
  readonly name: string | null;
  /** Lines that made nothing and should have: unparsed, refused by the gate, or a usage line of another type. */
  readonly skipped: number;
  /** Blocks the gate took off a line, by kind. */
  readonly lostBlocks: Readonly<Record<string, number>>;
  /** The source the gate stopped, and the field that stopped it, if one did. */
  readonly stopped: Readonly<Record<string, string>>;
  /** Characters after the last newline: a line still being written, left for the next read. */
  readonly unfinished: number;
}

/** The input: the agent's file as text, and its meta.json as parsed (undefined when absent or unreadable). */
export interface CatchUpInput {
  readonly session: string;
  readonly agent: string;
  readonly text: string;
  readonly meta?: unknown;
  /** meta.json's mtime, which times a `finished` flip, as `Ingest.readMeta` does. */
  readonly metaMtimeMs?: number;
}

function parse(text: string): Doc | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isDoc(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function messageOf(line: Doc): string | undefined {
  if (line['type'] !== 'assistant') return undefined;
  const message = line['message'];
  const id = isDoc(message) ? message['id'] : undefined;
  return typeof id === 'string' && id !== '' ? id : undefined;
}

/** A plain user line: no tool_result in it (`Ingest`'s `isStart`). */
function isStart(line: Doc): boolean {
  return line['type'] === 'user' && !blocksOf(line).some((b) => b['type'] === 'tool_result');
}

/** meta.json as `Ingest.readMeta` reads it: the name and task, and whether the agent has finished. */
function joinedOf(meta: unknown, gate: ShapeGate): { joined?: Joined; finished: boolean } {
  if (meta === undefined) return { finished: false };
  gate.checkMeta(meta);
  if (!isDoc(meta)) return { finished: false };
  const { agentType, description, finished } = meta;
  const joined: Joined | undefined =
    typeof agentType === 'string' ? { agent: { name: agentType }, ...(typeof description === 'string' ? { task_summary: description } : {}) } : undefined;
  return { ...(joined === undefined ? {} : { joined }), finished: finished === true };
}

/**
 * One agent's transcript, read whole, to event-0.3 events. A line counts only at its newline, as `Tail`
 * reads it, so a half-written last line waits. Never throws: what cannot be read is counted.
 */
export function catchUp(input: CatchUpInput): CaughtUp {
  const gate = new ShapeGate();
  const { joined, finished } = joinedOf(input.meta, gate);
  const end = input.text.lastIndexOf('\n');
  const whole = end === -1 ? '' : input.text.slice(0, end);
  const unfinished = input.text.length - (end + 1);
  const records: LineRecord[] = [];
  const lost: Record<string, number> = {};
  let skipped = 0;
  // A split on the newline character is a split on its byte: 0x0A never occurs inside a UTF-8 sequence.
  for (const text of whole === '' ? [] : whole.split('\n')) {
    if (text === '') continue; // A blank line says nothing, so it costs nothing (`Tail`).
    const parsed = parse(text);
    const line = gate.admit(input.agent, parsed);
    if (parsed !== undefined && !isRead(parsed)) {
      if (carriesUsage(parsed)) skipped += 1;
      continue;
    }
    const kinds = parsed === undefined ? [] : lostBlocks(parsed);
    for (const kind of kinds) lost[kind] = (lost[kind] ?? 0) + 1;
    if (line === undefined) {
      if (kinds.length === 0) skipped += 1;
      continue;
    }
    const base = { event: 'line', session_id: input.session, agent: input.agent, line } as const;
    records.push(isStart(line) && joined !== undefined ? { ...base, joined } : base);
  }
  // D279 over the whole read: each assistant line carries its message's last stamp.
  const last = new Map<string, number>();
  for (const { line } of records) {
    const id = messageOf(line);
    if (id !== undefined) last.set(id, lineTime(line));
  }
  // The `finished` flip first, where `Ingest.poll` puts it: meta.json is read before the agent's lines.
  const stages: (LineRecord | FinishedRecord)[] =
    finished && input.metaMtimeMs !== undefined
      ? [{ event: 'Finished', t_recv: input.metaMtimeMs / 1000, payload: { session_id: input.session, agent_id: input.agent } }]
      : [];
  for (const record of records) {
    const id = messageOf(record.line);
    stages.push(id === undefined ? record : { ...record, message_last_ms: last.get(id) as number });
  }
  let carry: Carry = EMPTY_CARRY;
  const events: PaneEvent[] = [];
  for (const record of stages) {
    const next = normalize(record, carry);
    carry = next.carry;
    for (const event of next.events) events.push(event); // A loop: a spread of a long agent's events can overflow the stack.
  }
  return {
    events,
    name: joined?.agent.name ?? null,
    skipped,
    lostBlocks: lost,
    stopped: Object.fromEntries(gate.stopped),
    unfinished,
  };
}
