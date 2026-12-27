// Catch-up from a transcript for the in-session pane (main spec §11.1, R3-3; D316). An agent that started
// before the pane loaded (a session that ran before the plugin, or before a hot reload) was never seen
// spawning, so Adapter A holds nothing for it; its transcript is read instead, once, whole, through the same
// shape gate and `normalize` the follower uses. Pure: the plugin reads the files over `$.fs` and hands the
// text here, so this module has no Node in it and is copied into the plugin by `build:plugin`.
//
// It follows `Ingest`'s path for one agent file read to its end (`src/ingest.ts`: `takeLine`, `pass`,
// `readMeta`), so the events it makes are the events the follower makes from the same bytes, and the test
// holds the two equal. What differs, and why:
//   - The file comes whole, in one `$.fs.read`. There is no tail to hold back: every line up to
//     the last newline is passed on, marked with its message's last stamp (D279) over the whole read.
//   - meta.json is read first, so the start line is named when it is read and no late start is sent.
//   - A file over `TRANSCRIPT_CAP` is never read (`$.fs.read` rejects it): the plugin draws that agent `~`
//     with a notice, and nothing here is called. Never a partial read.
import { bodyOf, capped, type HeldBody } from './body.js';
import { atEnd, finished as stoppedLife, stoppedAt } from './derive.js';
import { foldAll, NO_FACTS } from './fold.js';
import { carriesUsage, isDoc, isRead, lostBlocks, ShapeGate, type Doc } from './gate.js';
import type { FinishedRecord, Joined, LineRecord } from './ingest.js';
import { FORK_PROMPT, forkStep, isStart, marked, opensFork, type ForkRead } from './lines.js';
import { collapse, EMPTY_CARRY, normalize, type Carry, type PaneEvent } from './normalize.js';
import { clean } from './sanitize.js';

/** One `$.fs.read` takes at most 4 MiB. 2.1.354 can read a larger file by ranges; this reads none, so a larger transcript is
 *  not caught up. */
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
  /** The body by §5.2.5's order (`bodyOf`), cut to `BODY_CAP`, or null when nothing reads as text (R3-5). */
  readonly body: HeldBody | null;
  /** The whole body's text, uncut, for `report_ready`'s measure; null with no body. */
  readonly bodyText: string | null;
  /** Whether the agent has stopped, and when its report is timed: the body's last line, else its stop. */
  readonly done: boolean;
  readonly reportAt: number;
}

/** The input: the agent's file as text, and its meta.json as parsed: undefined when absent, null when it could not be read. */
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



/**
 * The agent's name from meta.json, as it may be drawn: collapsed, cleaned (§7.4) and capped as `normalize` caps
 * `agent_spawned`'s name, or null when meta.json gives none (run #47: the raw name was kept in `$.state`).
 */
export function nameOf(meta: unknown): string | null {
  if (!isDoc(meta) || typeof meta['agentType'] !== 'string') return null;
  const name = meta['agentType'];
  return clean(name === '' ? 'unknown' : collapse(name), 128); // `normalize`'s `spawned` rule, exactly.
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
  // A fork's inherited lines are its parent's (D298, D355): they make nothing here, its body included.
  // With no meta.json to say so, its own prompt does (ship run #77).
  const opens = (text: string) => {
    const line = text.includes(FORK_PROMPT) ? parse(text) : undefined;
    return line !== undefined && opensFork(line);
  };
  const isFork = isDoc(input.meta) ? input.meta['isFork'] === true : whole.split('\n').some(opens);
  let fork: ForkRead = 'unread';
  const own: string[] = [];
  // A split on the newline character is a split on its byte: 0x0A never occurs inside a UTF-8 sequence.
  for (const text of whole === '' ? [] : whole.split('\n')) {
    if (text === '') continue; // A blank line says nothing, so it costs nothing (`Tail`).
    let parsed = parse(text);
    if (parsed !== undefined) {
      const step = forkStep(fork, parsed, isFork);
      fork = step.state;
      if (step.line === undefined) continue;
      parsed = step.line;
    }
    own.push(text);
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
  // The `finished` flip first, where `Ingest.poll` puts it: meta.json is read before the agent's lines. Then
  // the lines, each assistant line carrying its message's last stamp over the whole read (D279).
  const stages: (LineRecord | FinishedRecord)[] =
    finished && input.metaMtimeMs !== undefined
      ? [{ event: 'Finished', t_recv: input.metaMtimeMs / 1000, payload: { session_id: input.session, agent_id: input.agent } }]
      : [];
  for (const record of marked(records)) stages.push(record);
  let carry: Carry = EMPTY_CARRY;
  const events: PaneEvent[] = [];
  for (const record of stages) {
    const next = normalize(record, carry);
    carry = next.carry;
    for (const event of next.events) events.push(event); // A loop: a spread of a long agent's events can overflow the stack.
  }
  // The body from the lines read (R3-5): the follower reads it only once a stop has landed, but the pane
  // shows a stalled agent's too (D100), so it is kept whatever the agent's state; `report_ready` is made for a
  // stopped agent only, by the plugin (it measures with `crypto.subtle`, which is async).
  const read = bodyOf(own);
  const body = read.ok ? { ...read.body, ...capped(read.body.text) } : null;
  const facts = foldAll(NO_FACTS, events);
  const raw = facts.instances.get(input.agent);
  const life = raw === undefined ? undefined : atEnd(raw, facts.ends).life;
  return {
    events,
    body,
    bodyText: read.ok ? read.body.text : null,
    done: life !== undefined && stoppedLife(life),
    reportAt: (read.ok ? read.body.lastMs : null) ?? (life === undefined ? null : stoppedAt(life)) ?? 0,
    name: nameOf(input.meta),
    skipped,
    lostBlocks: lost,
    // `lost` too, as `Ingest.health` counts it: lines that are read as nothing stop no source by themselves (ship run #76).
    stopped: { ...(gate.lost === undefined ? {} : { lines: gate.lost }), ...Object.fromEntries(gate.stopped) },
    unfinished,
  };
}
