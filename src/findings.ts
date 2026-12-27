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

/** Fences searched for the JSON block, counted from the end of the report. The most any real report had was 22
 *  (census 2026-12-22); the title hook (`uluops-scripts`, finding-titles) holds the same number. It bounds the
 *  search: at most 496 parses, whatever the body holds. */
export const FENCE_CAP = 32;

/** After a fence and its tag, only `{` can open an object. Sticky, so a run of whitespace is read once. */
const OBJECT_AHEAD = /\s*\{/y;

/**
 * The last fenced span of a body that parses as a JSON object, or undefined (decided 2026-12-22,
 * uluops-scripts-remediation decision 7). Openers are tried from the last fence back and, for each, closers from
 * the nearest on. Pairing fences is not enough: a sample tagged with another language, or an indented one, leaves
 * the fences unpaired, and prose and code don't parse as an object where the JSON does. A broken last block
 * therefore falls back to an earlier one that parses, which can be an example and not the report's result.
 *
 * The body is agent-written, so the work is bounded (security review run #48, F11): the last `FENCE_CAP` fences,
 * and no parse of a span that doesn't open with `{`, which also means what parses is an object.
 */
export function lastJsonBlock(body: string): Doc | undefined {
  const all: number[] = [];
  for (let at = body.indexOf('```'); at !== -1; at = body.indexOf('```', at + 3)) all.push(at);
  const fences = all.slice(-FENCE_CAP);
  for (let i = fences.length - 1; i >= 0; i -= 1) {
    let start = (fences[i] as number) + 3;
    if (body.slice(start, start + 4).toLowerCase() === 'json') start += 4;
    OBJECT_AHEAD.lastIndex = start;
    if (!OBJECT_AHEAD.test(body)) continue;
    for (let j = i + 1; j < fences.length; j += 1) {
      try {
        return JSON.parse(body.slice(start, fences[j])) as Doc;
        // AUDIT-OK(no_empty_catch): Not this closer: a fence inside a JSON string is stepped over.
      } catch {}
    }
  }
  return undefined;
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

/** The body's JSON block, or undefined when it has none. */
export function blockOf(body: string): Doc | undefined {
  return lastJsonBlock(body);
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
  // D289: a tail is not a report. It collects tool results, so its JSON block can be a file the agent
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
  const event: PaneEvent = {
    spec: 'agent-pane-event/0.3',
    event_id: `report:${m.report_id}`,
    t_ms: m.t_ms,
    session_id: m.session_id,
    agent_instance_id: m.agent,
    type: 'report_ready',
    data,
  };
  return [cleanAll(event)];
}
