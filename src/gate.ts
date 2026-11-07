// The shape gate (spec §5.5). Checks each user and assistant line for what the stages depend on.
// Over 164,516 real lines nothing here fires, so one fault means the format moved, and the source
// stops rather than silently undercounting. A source stays stopped for the session.
export type Doc = Record<string, unknown>;

export type Source = 'lines' | 'tokens' | 'tools' | 'names';

const COUNTERS = [
  'input_tokens',
  'output_tokens',
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
] as const;
const VERSION = /^\d+\.\d+\.\d+$/;

export function isDoc(value: unknown): value is Doc {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function blocksOf(line: Doc): Doc[] {
  const content = isDoc(line['message']) ? line['message']['content'] : undefined;
  return Array.isArray(content) ? content.filter(isDoc) : [];
}

/** The only types `normalize` reads. No other line has ever carried `usage` (254,904 real lines). */
export function isRead(line: Doc): boolean {
  return line['type'] === 'user' || line['type'] === 'assistant';
}

function isCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function lineTime(line: Doc): number {
  return typeof line['timestamp'] === 'string' ? Date.parse(line['timestamp']) : NaN;
}

export function faultsOf(line: Doc): Set<Source> {
  const faults = new Set<Source>();
  const { uuid } = line;
  if (Number.isNaN(lineTime(line)) || typeof uuid !== 'string' || uuid === '') faults.add('lines');
  if (line['type'] === 'assistant') {
    const message = isDoc(line['message']) ? line['message'] : {};
    const usage = isDoc(message['usage']) ? message['usage'] : {};
    const counted = COUNTERS.every((key) => isCount(usage[key]));
    if (typeof message['id'] !== 'string' || !counted) faults.add('tokens');
  }
  for (const block of blocksOf(line)) {
    const named = typeof block['id'] === 'string' && typeof block['name'] === 'string';
    if (block['type'] === 'tool_use' && !named) faults.add('tools');
    if (block['type'] === 'tool_result' && typeof block['tool_use_id'] !== 'string') faults.add('tools');
  }
  return faults;
}

export class ShapeGate {
  readonly stopped = new Set<Source>();
  /** Checked before it prints: it comes from a transcript. */
  version = 'unknown';
  private lines = 0;
  private recognised = 0;

  /** Takes one parsed line, or undefined for one that didn't parse. True if it goes on to `normalize`. */
  admit(line: Doc | undefined): boolean {
    this.lines += 1;
    if (line === undefined) return false;
    this.noteVersion(line);
    if (!isRead(line)) {
      // `assistant` renamed alone would otherwise leave user lines recognised and the meter at zero.
      if (isDoc(line['message']) && isDoc(line['message']['usage'])) this.stopped.add('tokens');
      return false;
    }
    const faults = faultsOf(line);
    for (const fault of faults) this.stopped.add(fault);
    if (faults.has('lines')) return false; // No time or id: no event could be made from it.
    this.recognised += 1;
    return true;
  }

  /** Every real meta.json names its agent (1,945 of 1,945). `finished` is absent until true, so it isn't checked. */
  checkMeta(meta: Doc): void {
    if (typeof meta['agentType'] !== 'string') this.stopped.add('names');
  }

  noteVersion(line: Doc): void {
    if (typeof line['version'] === 'string' && VERSION.test(line['version'])) this.version = line['version'];
  }

  /** Lines arrive and none can make an event. Every real agent opens on a user line, so this can't flicker. */
  get lost(): boolean {
    return this.lines > 0 && this.recognised === 0;
  }
}
