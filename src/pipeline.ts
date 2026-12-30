// One session's read and fold (dashboard spec §3, DB-14): the transcript and spool `Ingest` reads, each
// record normalized and folded, and each stopped agent's report read once the read has caught up. Taken
// out of `Follower`, which keeps only what a view knows, so one session's facts can be owned by whoever
// lists it — a dashboard row — and handed to a view over it without a second read. It imports the pipeline
// cluster and never `tty.ts`.
import { append } from './append.js';
import type { Binding, Notice } from './binding.js';
import { atEnd, finished, stoppedAt, type MainFacts } from './derive.js';
import { blockOf, reportEvents } from './findings.js';
import { foldAll, NO_FACTS, type Facts } from './fold.js';
import { Ingest, type Health, type TurnFacts } from './ingest.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent } from './normalize.js';
import { locatorPath, measure, readBody } from './report.js';
import { READ_BUDGET } from './tail.js';
import type { OpenOptions } from './safe_open.js';
import { dirname } from 'node:path';

export class Pipeline {
  private carry: Carry = EMPTY_CARRY;
  private folded: Facts = NO_FACTS;
  /** Records `normalize` threw on, per agent: skipped and counted, never fatal (D81). */
  private readonly failures = new Map<string, number>();
  /** Agents found to be forks after they were read as none: at most one more read of the session each. */
  private readonly forks = new Set<string>();
  /** How far each agent's file had been read when its report was: read again when it grows (§5.2.5). */
  private readonly readAt = new Map<string, number>();
  /** The session's own folder: every report resolves under it (§7.1, D101). */
  readonly folder: string;
  /** The projects folder, as the transcript spells it: a report read through a link below it is refused (ship run #87, I-1). */
  readonly open: OpenOptions;

  constructor(
    readonly binding: Binding,
    private readonly spool?: string,
    /** The reader of its files: a parameter so a test can hand over a record no file produces. */
    private ingest: Ingest = new Ingest(binding, spool),
  ) {
    this.folder = binding.transcript.slice(0, -'.jsonl'.length);
    this.open = { canonical: dirname(dirname(this.folder)) };
  }

  /** The fold so far. */
  get facts(): Facts {
    return this.folded;
  }

  /** Records that failed to read, per agent. */
  get failed(): ReadonlyMap<string, number> {
    return this.failures;
  }

  /** Every file has been read to its end at least once. */
  get caughtUp(): boolean {
    return !this.ingest.replaying;
  }

  /** Until every file has been read to its end once: the view line says `catching up` (§5.3). */
  get replaying(): boolean {
    return this.ingest.replaying;
  }

  /** The last poll could not read the spool (`Ingest.spoolRefused`). */
  get spoolRefused(): boolean {
    return this.ingest.spoolRefused;
  }

  /** One poll of at most `budget` bytes. `more` says there is more to read now; `changed`, that something arrived. */
  step(budget: number = READ_BUDGET): { readonly more: boolean; readonly changed: boolean; readonly bytes: number } {
    const { records, more, bytes } = this.ingest.poll(budget);
    if (this.ingest.misread.size > 0) {
      this.startOver(this.ingest.misread);
      return { more: true, changed: true, bytes };
    }
    const events: PaneEvent[] = [];
    for (const record of records) {
      try {
        const next = normalize(record, this.carry);
        this.carry = next.carry;
        append(events, next.events);
      } catch {
        // The record is what failed, so nothing in it can be trusted to name its agent.
        const named: unknown = 'agent' in record ? record.agent : (record.payload as { agent_id?: unknown } | null)?.agent_id;
        const agent = typeof named === 'string' ? named : 'unknown';
        this.failures.set(agent, (this.failures.get(agent) ?? 0) + 1);
      }
    }
    if (events.length > 0) this.folded = foldAll(this.folded, events);
    // Reports are read once the poll has caught up, so a replay reads each once, not per chunk.
    if (!more) this.readReports();
    return { more, changed: records.length > 0, bytes };
  }

  /** Reads the session again from its files, with `forks` known. The fold has no way to take an event back, and a fork
   *  read whole has counted its parent's spend as its own (ship run #77). The view says `catching up` meanwhile. */
  private startOver(forks: Iterable<string>): void {
    for (const id of forks) this.forks.add(id);
    this.ingest = new Ingest(this.binding, this.spool, this.forks);
    this.carry = EMPTY_CARRY;
    this.folded = NO_FACTS;
    this.failures.clear();
    this.readAt.clear();
  }

  /** A report is read after a stop has landed, and again if the file grows after it, or if the last read
   *  was refused (D93, §5.2.5). A running agent's text is never read as one. */
  private readReports(): void {
    const sessionId = this.binding.sessionId;
    const events: PaneEvent[] = [];
    for (const [id, raw] of this.folded.instances) {
      if (!finished(atEnd(raw, this.folded.ends).life)) continue;
      const consumed = this.ingest.consumed(id);
      if (consumed === undefined || this.readAt.get(id) === consumed) continue;
      // A report is agent-written: one that breaks its read is counted against its agent, and the
      // others are still read. Unguarded, one bad report ended `follow` on every replay of the session.
      try {
        const locator = `${sessionId}/${id}`;
        const path = locatorPath(this.folder, sessionId, locator);
        const read = path === undefined ? undefined : readBody(path, undefined, this.open);
        // Marked read once the read reached a verdict about the file. A refused one ('gone') is not a verdict
        // about its content: the next idle poll tries again, where a changed shape is read once per size.
        if (read === undefined || read.ok || read.reason !== 'gone') this.readAt.set(id, consumed);
        // Nothing readable makes no report: findings stay pending, and opening the pane says why.
        if (read === undefined || !read.ok) continue;
        const { source, text, lastMs } = read.body;
        const { bytes, sha256 } = measure(text);
        const t = lastMs ?? stoppedAt(atEnd(raw, this.folded.ends).life) ?? 0;
        const report = { t_ms: t, session_id: sessionId, agent: id, report_id: `${id}-${sha256.slice(0, 12)}`, bytes, sha256, locator, source };
        events.push(...reportEvents(report, blockOf(text)));
      } catch {
        // A throwing report counts once per file size, not once per poll.
        this.readAt.set(id, consumed);
        this.failures.set(id, (this.failures.get(id) ?? 0) + 1);
      }
    }
    if (events.length > 0) this.folded = foldAll(this.folded, events);
  }

  /** The main thread's facts, as `Ingest` gives them. */
  get mainThread(): MainFacts {
    return this.ingest.mainThread;
  }

  /** The session's latest `aiTitle`, cleaned and capped, or undefined. */
  get title(): string | undefined {
    return this.ingest.title;
  }

  /** Your turn's facts (dashboard DB-59, DB-68): a getter apart from `MainFacts`, so `mainBlock` keeps its shape. */
  get turn(): TurnFacts {
    return this.ingest.turn;
  }

  /** Token availability, skipped lines and lost blocks, as `Ingest` gives them. */
  get health(): Health {
    return this.ingest.health;
  }

  /** An agent ran and no file of any is there (`Ingest.agentsUnfound`). */
  get agentsUnfound(): boolean {
    return this.ingest.agentsUnfound;
  }

  /** The reader's own notices, unordered. */
  notices(): Notice[] {
    return this.ingest.notices();
  }

  /** D151's witness: a person answered a prompt the spool holds none for. */
  silent(nowMs: number, since?: number): boolean {
    return this.ingest.silent(nowMs, since);
  }

  /** The view's clock: transcript time while replaying, the wall once caught up. */
  now(wallMs: number): number {
    return this.ingest.now(wallMs);
  }
}
