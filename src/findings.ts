// What a report's structured block lists, and the one `report_ready` a read makes (spec §5.2.4, §5.2.5).
// A report is agent-written, so any value can stand where a list, a string or a severity should: every
// read here takes only what has the right type, and everything kept passes `clean`. Pure: the shell
// reads the transcript (`report.ts`) and hands the body and its measurements in.
import { isDoc, type Doc } from './gate.js';
import type { PaneEvent } from './normalize.js';
import { clean, cleanAll } from './sanitize.js';
import { isSeverity } from './severity.js';

/** A failure code's last segment grades a finding that gives no severity of its own. */
const GRADE: ReadonlyMap<string, string> = new Map([
  ['/C', 'critical'],
  ['/H', 'high'],
  ['/M', 'medium'],
  ['/L', 'low'],
  ['/I', 'info'],
]);
/** Findings kept per report (D79): the largest real report lists 33. Past it, `items_cut` (D142). */
export const FINDINGS_CAP = 500;
const TITLE_CAP = 120;
const VERDICT_CAP = 200;

/** The fence's own regex, kept as the specification `lastFence` is held to (test/findings-fence.test.ts): the last
 *  fenced block, with or without a `json` tag. Never run on a body: each opener's lazy scan runs to the end of the
 *  text, so a body of unclosed openers is quadratic (security review run #48, F11: 256 KB took 1.56 s). */
export const FENCE = /```(?:json)?\s*\n([\s\S]*?)\n```/g;

const WHITESPACE = /\s/;

/** The first index in sorted `at` that is at least `from`, or -1. */
function firstAtLeast(at: readonly number[], from: number): number {
  let lo = 0;
  let hi = at.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((at[mid] as number) < from) lo = mid + 1;
    else hi = mid;
  }
  return lo < at.length ? (at[lo] as number) : -1;
}

/**
 * What the last match of `FENCE` captures, found in linear time (n log n at worst), or undefined. The regex's own
 * steps, each kept: an opener is three backticks, then `json` when it follows, then a run of whitespace that must
 * hold a newline; the greedy run tries its last newline first and steps back to earlier ones; the content runs
 * lazily to the first newline-and-three-backticks after it. A match resumes the search after its closer; a failed
 * opener resumes one character on. Where the regex rescans the text for every opener, this finds the closer in a
 * list of every closer's position, made once.
 */
export function lastFence(body: string): string | undefined {
  const closers: number[] = [];
  for (let at = body.indexOf('\n```'); at !== -1; at = body.indexOf('\n```', at + 1)) closers.push(at);
  let last: string | undefined;
  let from = 0;
  for (let open = body.indexOf('```', from); open !== -1; open = body.indexOf('```', from)) {
    let after = open + 3;
    if (body.startsWith('json', after)) after += 4;
    // The whitespace run and its newlines, last first: the greedy `\s*` gives back one character at a time.
    let end = after;
    const newlines: number[] = [];
    while (end < body.length && WHITESPACE.test(body[end] as string)) {
      if (body[end] === '\n') newlines.push(end);
      end += 1;
    }
    let matched = false;
    for (let k = newlines.length - 1; k >= 0; k -= 1) {
      const start = (newlines[k] as number) + 1;
      const close = firstAtLeast(closers, start);
      if (close === -1) continue;
      last = body.slice(start, close);
      from = close + 4;
      matched = true;
      break;
    }
    if (!matched) from = open + 1;
  }
  return last;
}

/** The objects in a list. Anything else where a list should be is no list at all. */
function members(value: unknown): Doc[] {
  return Array.isArray(value) ? value.filter(isDoc) : [];
}

/** Each recognised shape a root carries, in precedence order (D288; D104 dropped `recommendations[]`: 0 reports, and it inflated n). */
function shapes(root: Doc): Doc[][] {
  const found: Doc[][] = [];
  const categories = root['categories'];
  const groups = Array.isArray(categories) ? categories.filter((c): c is Doc => isDoc(c) && Array.isArray(c['findings'])).map((c) => c['findings']) : [];
  if (groups.length > 0) found.push(groups.flatMap((group) => members(group).flatMap((finding) => members(finding['issues']))));
  if (Array.isArray(root['issues'])) found.push(members(root['issues']));
  const analysis = root['analysis'];
  if (isDoc(analysis) && Array.isArray(analysis['records'])) found.push(members(analysis['records']));
  return found;
}

/** What a block lists: the first shape it carries, in the order categories, issues, records (D288), at the
 *  top and then under `result`. A longest-of rule let a second list inflate `n`: records won 139 of 264
 *  two-shape reports by 1,124 items. A present list, even an empty one, is the answer. `categories: []`, or
 *  categories none of which carries a `findings` list, is no shape, so the next shape is read (Alex,
 *  2026-12-02). Null means no recognised key, which is not an empty list: only an empty list can print a
 *  zero (§5.2.4). */
export function findingsOf(block: unknown): Doc[] | null {
  if (!isDoc(block)) return null;
  const roots = [block, ...(isDoc(block['result']) ? [block['result']] : [])];
  return roots.flatMap(shapes)[0] ?? null;
}

/** The body's last fenced block, parsed. Undefined when there is none or it doesn't parse. */
export function blockOf(body: string): unknown {
  const last = lastFence(body);
  if (last === undefined) return undefined;
  try {
    return JSON.parse(last) as unknown;
  } catch {
    return undefined;
  }
}

/** One read's measurements: the shell takes them off the body before it is cleaned or cut. */
export interface ReportRead {
  readonly t_ms: number;
  readonly session_id: string;
  readonly agent: string;
  readonly report_id: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly locator: string;
  readonly source: 'handback' | 'final_text' | 'transcript_tail';
}

/** Only a string is read: `String()` on an agent-written object can throw (`{"toString": 1}`). */
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function severityOf(item: Doc): string | undefined {
  const own = text(item['severity']).toLowerCase();
  if (isSeverity(own)) return own;
  // No usable severity: a failure code's last segment (/C /H /M /L /I) grades it. Neither leaves it absent.
  const code = text(item['failure_code']);
  return code.slice(-2, -1) === '/' ? GRADE.get(code.slice(-2)) : undefined;
}

/** A field the agent wrote that can name an item: a non-empty string, or a finite number (`id: 1`). */
function part(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() === '' ? undefined : value;
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined;
}

/** The first key of `keys` whose field names something. */
const first = (item: Doc, keys: readonly string[]): string | undefined => keys.map((key) => part(item[key])).find((x) => x !== undefined);

/**
 * D342: a finding with no title or category, named by what the agent wrote to identify it: its id, then its kind
 * (`classification`, `class`, `failure_code`, `code`), then where it is (`file:line`, `loc`, `section`). Some
 * agents' blocks are an index into the report's prose, and drew every row as `untitled` (8 of 406 reports with
 * findings, census 2026-12-18). Joined by `, `, not ` · `, which separates fields elsewhere; nothing invented.
 * Undefined when the item names nothing, which draws as `untitled`.
 */
function labelOf(item: Doc): string | undefined {
  const file = first(item, ['file', 'file_path']);
  const line = first(item, ['line', 'line_number']);
  const where = file === undefined ? first(item, ['loc', 'section']) : line === undefined ? file : `${file}:${line}`;
  const parts = [first(item, ['id', 'record_id']), first(item, ['classification', 'class', 'failure_code', 'code']), where].filter((x) => x !== undefined);
  return parts.length === 0 ? undefined : parts.join(', ');
}

/** Report facts for one read: one `report_ready`, carrying what the block lists. */
export function reportEvents(m: ReportRead, found: unknown): PaneEvent[] {
  // D289: a tail is not a report. It collects tool results, so its last fenced block can be a file the agent
  // read; counting it would mark someone else's list as the agent's claim. No block, so no findings, no verdict.
  const block = m.source === 'transcript_tail' ? undefined : found;
  const items = findingsOf(block);
  const shown = (items ?? []).slice(0, FINDINGS_CAP).map((item) => {
    // Only a string is a title: a number or an object would print as its repr.
    const named = [item['title'], item['category']].find((x): x is string => typeof x === 'string' && x !== '');
    const row = { title: clean(named ?? labelOf(item) ?? 'untitled', TITLE_CAP) };
    const severity = severityOf(item);
    return severity === undefined ? row : { ...row, severity };
  });
  const result = isDoc(block) ? (isDoc(block['result']) ? block['result'] : block) : {};
  const verdict = ['decision', 'summary']
    .map((key) => result[key])
    .filter((value): value is string => typeof value === 'string')
    .join(': ');
  const data: Doc = {
    report_id: m.report_id,
    bytes: m.bytes,
    sha256: m.sha256,
    store: 'transcript',
    locator: m.locator,
    source: m.source,
    findings: items === null ? 'unavailable' : 'known',
    ...(items === null ? {} : { items: shown }),
    ...(items !== null && items.length > FINDINGS_CAP ? { items_cut: true } : {}),
    ...(verdict === '' ? {} : { verdict_summary: clean(verdict, VERDICT_CAP) }),
  };
  const event = {
    spec: 'agent-pane-event/0.3',
    event_id: `report:${m.report_id}`,
    t_ms: m.t_ms,
    session_id: m.session_id,
    agent_instance_id: m.agent,
    type: 'report_ready',
    data,
  };
  return [cleanAll(event) as PaneEvent];
}
