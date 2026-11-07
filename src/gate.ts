// The shape gate (spec §5.5, D117). Checks what the stages depend on: each user and assistant line,
// every meta.json, a `usage` block on any other line type, and the tool blocks of main-transcript
// lines. It answers for four sources: lines, tokens, tools and names. Nothing here fires on the real
// store (166,379 read lines, 2026-11-06), so one fault means the format moved, and the source stops
// rather than silently undercounting. A source stays stopped for the session.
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

/** The only types `normalize` reads. */
export function isRead(line: Doc): boolean {
  return line['type'] === 'user' || line['type'] === 'assistant';
}

/**
 * A line of another type that holds `usage` is a lost assistant line: 0 of 90,164 real ones
 * do. `message` alone proves nothing, since every real `api-request-blob` has one.
 */
export function carriesUsage(line: Doc): boolean {
  return !isRead(line) && isDoc(line['message']) && isDoc(line['message']['usage']);
}

function isId(value: unknown): boolean {
  return typeof value === 'string' && value !== '';
}

function isCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function lineTime(line: Doc): number {
  return typeof line['timestamp'] === 'string' ? Date.parse(line['timestamp']) : NaN;
}

export function faultsOf(line: Doc): Set<Source> {
  const faults = new Set<Source>();
  if (Number.isNaN(lineTime(line)) || !isId(line['uuid'])) faults.add('lines');
  if (line['type'] === 'assistant') {
    const message = isDoc(line['message']) ? line['message'] : {};
    const usage = isDoc(message['usage']) ? message['usage'] : {};
    const counted = COUNTERS.every((key) => isCount(usage[key]));
    if (!isId(message['id']) || !counted) faults.add('tokens');
  }
  // No content, no blocks: a renamed `content` would otherwise read as a line with no tool calls.
  const content = isDoc(line['message']) ? line['message']['content'] : undefined;
  if (typeof content !== 'string' && !Array.isArray(content)) faults.add('tools');
  return new Set([...faults, ...toolFaults(line)]);
}

function toolFaults(line: Doc): Set<Source> {
  const faults = new Set<Source>();
  for (const block of blocksOf(line)) {
    const named = isId(block['id']) && typeof block['name'] === 'string';
    if (block['type'] === 'tool_use' && !named) faults.add('tools');
    if (block['type'] === 'tool_result' && !isId(block['tool_use_id'])) faults.add('tools');
  }
  return faults;
}

export class ShapeGate {
  readonly stopped = new Set<Source>();
  /** Checked before it prints: it comes from a transcript. */
  version = 'unknown';
  private lines = 0;
  private recognised = 0;
  private users = 0;
  private assistants = 0;

  /** Takes one parsed line, or undefined for one that didn't parse. True if it goes on to `normalize`. */
  admit(line: Doc | undefined): boolean {
    this.lines += 1;
    if (line === undefined) return false;
    this.noteVersion(line);
    if (!isRead(line)) {
      // `assistant` renamed alone would otherwise leave user lines recognised and the meter at zero.
      if (carriesUsage(line)) this.stopped.add('tokens');
      return false;
    }
    if (line['type'] === 'user') this.users += 1;
    else this.assistants += 1;
    const faults = faultsOf(line);
    for (const fault of faults) this.stopped.add(fault);
    if (faults.has('lines')) return false; // No time or id: no event could be made from it.
    this.recognised += 1;
    return true;
  }

  /** Every real meta.json names its agent (1,945 of 1,945). `finished` is absent until true, so it isn't checked. */
  checkMeta(meta: unknown): void {
    if (!isDoc(meta) || typeof meta['agentType'] !== 'string') this.stopped.add('names');
  }

  /** A main-transcript line that may hold a tool call, or undefined if it didn't parse. It makes no record. */
  checkMain(line: Doc | undefined): void {
    if (line === undefined || toolFaults(line).size > 0) this.stopped.add('tools');
  }

  noteVersion(line: Doc): void {
    if (typeof line['version'] === 'string' && VERSION.test(line['version'])) this.version = line['version'];
  }

  /**
   * Lines arrive and none can make an event, or assistant lines arrive with no user line before
   * them: `user` renamed alone carries no `usage` to trip `admit`. Every real agent opens on a user
   * line (1,955 of 1,955 have one), so neither can flicker.
   */
  get lost(): boolean {
    return (this.lines > 0 && this.recognised === 0) || (this.assistants > 0 && this.users === 0);
  }
}
