// What a report's structured block lists, and the one `report_ready` a read makes (spec §5.2.4, §5.2.5).
// A report is agent-written, so any value can stand where a list, a string or a severity should: every
// read here takes only what has the right type, and everything kept passes `clean`. Pure: the shell
// reads the transcript (`report.ts`) and hands the body and its measurements in.
import { isDoc, type Doc } from './gate.js';
import type { PaneEvent } from './normalize.js';
import { clean, cleanAll } from './sanitize.js';

const SEVERITIES: readonly string[] = ['critical', 'high', 'medium', 'low', 'info'];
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

/** The last fenced block, with or without a `json` tag. */
const FENCE = /```(?:json)?\s*\n([\s\S]*?)\n```/g;

/** The objects in a list. Anything else where a list should be is no list at all. */
function members(value: unknown): Doc[] {
  return Array.isArray(value) ? value.filter(isDoc) : [];
}

/** Each recognised shape a root carries (D104 dropped `recommendations[]`: 0 reports, and it inflated n). */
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

/** What a block lists: the longest shape, at the top or under `result`. Null means no recognised key,
 *  which is not an empty list: only an empty list can print a zero (§5.2.4). */
export function findingsOf(block: unknown): Doc[] | null {
  if (!isDoc(block)) return null;
  const roots = [block, ...(isDoc(block['result']) ? [block['result']] : [])];
  const lists = roots.flatMap(shapes);
  return lists.length === 0 ? null : lists.reduce((best, list) => (list.length > best.length ? list : best));
}

/** The body's last fenced block, parsed. Undefined when there is none or it doesn't parse. */
export function blockOf(body: string): unknown {
  const blocks = [...body.matchAll(FENCE)];
  const last = blocks.at(-1)?.[1];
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
  if (SEVERITIES.includes(own)) return own;
  // No usable severity: a failure code's last segment (/C /H /M /L /I) grades it. Neither leaves it absent.
  const code = text(item['failure_code']);
  return code.slice(-2, -1) === '/' ? GRADE.get(code.slice(-2)) : undefined;
}

/** Report facts for one read: one `report_ready`, carrying what the block lists. */
export function reportEvents(m: ReportRead, block: unknown): PaneEvent[] {
  const items = findingsOf(block);
  const shown = (items ?? []).slice(0, FINDINGS_CAP).map((item) => {
    // Only a string is a title: a number or an object would print as its repr.
    const named = [item['title'], item['category']].find((x): x is string => typeof x === 'string' && x !== '');
    const row = { title: clean(named ?? 'untitled', TITLE_CAP) };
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
