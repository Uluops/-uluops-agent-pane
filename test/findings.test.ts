// The block reader and the one `report_ready` a read makes (spec §5.2.4, §5.2.5, D79, D104, D142).
// The cases follow the prototype's own (pipeline-0.1/test_pipeline.py), so the port is held to them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { blockOf, FINDINGS_CAP, findingsOf, reportEvents, type ReportRead } from '../src/findings.js';

const root = new URL('../../', import.meta.url);
const validate = new Ajv2020({ strict: false, allErrors: true }).compile(JSON.parse(readFileSync(new URL('schemas/event-0.3.schema.json', root), 'utf8')) as object);
const m: ReportRead = { t_ms: 5, session_id: 's'.repeat(12), agent: 'agent-0001', report_id: 'r1', bytes: 9, sha256: '0'.repeat(64), locator: `${'s'.repeat(12)}/agent-0001`, source: 'handback' };
const only = (block: unknown) => {
  const events = reportEvents(m, block);
  assert.equal(events.length, 1);
  assert.ok(validate(events[0]), JSON.stringify(validate.errors));
  return events[0]?.data as Record<string, unknown>;
};

test('every shape the census found, and no key is not an empty list', () => {
  const nested = { categories: [{ findings: [{ issues: [{ title: 'a' }, { title: 'b' }] }, { issues: [{ title: 'c' }] }] }] };
  const cases: [string, unknown, number][] = [
    ['nested', nested, 3],
    ['wrapped', { result: nested }, 3],
    ['issues', { issues: [{ title: 'a' }] }, 1],
    ['records', { analysis: { records: [{ title: 'a' }] } }, 1],
    ['empty', { issues: [] }, 0],
  ];
  for (const [name, block, want] of cases) assert.equal(findingsOf(block)?.length, want, name);
  assert.equal(findingsOf({ score: 80, summary: 'fine' }), null);
  assert.equal(findingsOf([1]), null);
});

test('the first shape a block carries wins, in the order categories, issues, records (D288)', () => {
  const issues = [{ title: 'i1' }, { title: 'i2' }];
  const records = Array.from({ length: 5 }, (_, k) => ({ title: `r${k}` }));
  assert.deepEqual(findingsOf({ issues, analysis: { records } })?.map((x) => x['title']), ['i1', 'i2'], 'issues of 2 beat records of 5');
  assert.deepEqual(findingsOf({ analysis: { records } })?.length, 5, 'records alone still count');
  const nested = { categories: [{ findings: [{ issues: [{ title: 'c1' }] }] }] };
  assert.deepEqual(findingsOf({ ...nested, issues, analysis: { records } })?.map((x) => x['title']), ['c1'], 'categories first, though shortest');
  assert.equal(findingsOf({ issues: [], analysis: { records } })?.length, 0, 'a present empty list is a real zero and is not passed over');
  assert.equal(findingsOf({ categories: [{ findings: [] }], analysis: { records } })?.length, 0, 'an empty findings list in a category is present');
  // A category with no findings list carries no shape, so the next shape is read (Alex ruled keep, 2026-12-02).
  assert.equal(findingsOf({ categories: [], analysis: { records } })?.length, 5, 'categories: [] carries no shape');
  assert.equal(findingsOf({ categories: [{ name: 'x' }], analysis: { records } })?.length, 5, 'no category carrying findings is no shape either');
  // Top level before `result`: the root's own shapes come first.
  assert.deepEqual(findingsOf({ analysis: { records: [{ title: 'top' }] }, result: { issues } })?.map((x) => x['title']), ['top']);
});

test('recommendations[] is no shape (D104): a report of them is unavailable', () => {
  assert.equal(findingsOf({ recommendations: [{ title: 'a' }] }), null);
  assert.equal(only({ recommendations: [{ title: 'a' }] })['findings'], 'unavailable');
});

test('an agent-written block can put anything anywhere, and nothing crashes or reads as a false zero', () => {
  const kept: [string, unknown, number][] = [
    ['list findings', { categories: [{ findings: [5, null, { issues: 7 }, { issues: [1, { title: 'x' }, 'y'] }] }] }, 1],
    ['mixed categories', { categories: [5, null, { findings: 3 }, { findings: [{ issues: [{ title: 'a' }] }] }] }, 1],
    ['members', { issues: [1, 'a', null, [], { title: 'ok' }] }, 1],
    ['records', { analysis: { records: [3, { title: 'ok' }] } }, 1],
  ];
  for (const [name, block, want] of kept) assert.equal(findingsOf(block)?.length, want, name);
  const none: [string, unknown][] = [
    ['categories', { categories: 5 }], ['category list', { categories: [5, null, 'x'] }], ['findings not a list', { categories: [{ findings: 5 }] }],
    ['issues', { issues: 5 }], ['issues text', { issues: 'abc' }], ['recommendations', { recommendations: { a: 1 } }],
    ['analysis', { analysis: 5 }], ['records', { analysis: { records: 5 } }], ['result', { result: 5 }],
    ['list', [1, 2]], ['number', 5], ['text', 'x'], ['none', null], ['undefined', undefined], ['empty', {}],
  ];
  for (const [name, block] of none) {
    assert.equal(findingsOf(block), null, name);
    const data = only(block);
    assert.equal(data['findings'], 'unavailable', name);
    assert.ok(!('items' in data), `${name}: no items without a key`);
  }
});

test('only a string is a title; then the category; then untitled', () => {
  const data = only({ issues: [{ title: 5 }, { title: { a: 1 }, category: 'cat' }, { title: null }, { title: ['x'], category: 7 }, { title: '' }, { title: 'kept' }] });
  assert.deepEqual((data['items'] as { title: string }[]).map((x) => x.title), ['untitled', 'cat', 'untitled', 'untitled', 'untitled', 'kept']);
});

test('D342: with no title or category, a finding is named by its id, kind and place, as the agent wrote them', () => {
  // The shapes the 2026-12-18 census found drawing every row `untitled` (dewey, test-architect, frontend-validator,
  // perverse-outcome-detector, docs-validator, an index-style reviewer).
  const data = only({ analysis: { records: [
    { record_type: 'evidence_finding', record_id: 'D1-build', classification: 'FORM-COMPLETE-FUNCTION-INCOMPLETE', severity: 'high' },
    { id: 'F1', failure_code: 'EPI-FAL/H', file: 'test/for-delegation.test.ts', line: 133 },
    { failure_code: 'SEM-COM/M', file_path: 'plugin/hooks/register.tsx', line_number: 225 },
    { record_id: 'P1', failure_code: 'PRA-ALI/C', class: 'DESIGN', likelihood: 'POSSIBLE' },
    { id: 'N1', failure_code: 'PRA-DOC/M', section: '3.2/5' },
    { id: 1, code: 'PRA-ALI/C', loc: 'Client/due.jsx:144' },
    { file: 'a.ts' },
    { record_type: 'x', severity: 'low', likelihood: 'LIKELY', id: '  ', file: {}, classification: ['A'] },
    { title: 'kept', record_id: 'R9' },
    { category: 'cat', id: 'X' },
  ] } });
  assert.deepEqual((data['items'] as { title: string }[]).map((x) => x.title), [
    'D1-build, FORM-COMPLETE-FUNCTION-INCOMPLETE',
    'F1, EPI-FAL/H, test/for-delegation.test.ts:133',
    'SEM-COM/M, plugin/hooks/register.tsx:225',
    'P1, DESIGN',
    'N1, PRA-DOC/M, 3.2/5',
    '1, PRA-ALI/C, Client/due.jsx:144',
    'a.ts',
    'untitled',
    'kept',
    'cat',
  ]);
});

test('D342: a label is cleaned and capped as a title is', () => {
  const data = only({ issues: [{ id: 'a\u001b[31mb', file: 'x'.repeat(400) }] });
  const [title] = (data['items'] as { title: string }[]).map((x) => x.title);
  assert.ok(title !== undefined && title.startsWith('a') && title.includes(', xxx'), `the label, not untitled: ${title}`);
  assert.ok(!title.includes('\u001b'), 'no escape survives');
  assert.ok([...title].length <= 120, `capped: ${[...title].length}`);
});

test('a severity or failure code String() would throw on is no severity, never a throw (ship run #23)', () => {
  // JSON can make an object whose toString isn't callable: String() on it throws, and one such report
  // ended `follow` on every replay of its session.
  const block = JSON.parse('{"issues":[{"title":"a","severity":{"toString":1}},{"title":"b","failure_code":{"toString":1,"valueOf":1}},{"title":"c","severity":"high"}]}') as unknown;
  const data = only(block);
  assert.deepEqual(
    (data['items'] as { title: string; severity?: string }[]).map((x) => [x.title, x.severity]),
    [['a', undefined], ['b', undefined], ['c', 'high']],
  );
});

test('each of the five contract severities is kept as a finding\'s own (ship run #27)', () => {
  const words = ['critical', 'high', 'medium', 'low', 'info']; // Literal: a word dropped from SEVERITIES must fail here.
  const data = only({ issues: words.map((severity) => ({ title: severity, severity })) });
  assert.deepEqual((data['items'] as { severity?: string }[]).map((x) => x.severity), words);
});

test('severity: its own if it is one of five, else a failure code grades it, else none', () => {
  const data = only({
    issues: [
      { title: 'a', failure_code: 'PRA-FRA/H' }, { title: 'b', failure_code: 'EPI-OVR/C' }, { title: 'c', failure_code: 'STR-OMI/M' },
      { title: 'd', failure_code: 'SEM-AMB/L' }, { title: 'e', failure_code: 'SEM-COH/I' }, { title: 'f', failure_code: 'PRA-FRA/H', severity: 'low' },
      { title: 'g', failure_code: 'PRA-FRA' }, { title: 'h', failure_code: 'PRA-FRA/X' }, { title: 'i' }, { title: 'j', severity: 'HIGH' },
      { title: 'k', severity: 'urgent', failure_code: 'X/L' }, { title: 'l', severity: { a: 1 } }, { title: 'm', failure_code: '/' },
    ],
  });
  assert.deepEqual(
    (data['items'] as { severity?: string }[]).map((x) => x.severity),
    ['high', 'critical', 'medium', 'low', 'info', 'low', undefined, undefined, undefined, 'high', 'low', undefined, undefined],
  );
});

test('the verdict and the findings ride on one report_ready, every string cleaned', () => {
  const data = only({ result: { decision: 'REVISE', summary: 'two gaps' }, issues: [{ title: 't\u001b[2J', severity: 'HIGH' }, { title: 'u' }] });
  assert.equal(data['findings'], 'known');
  assert.equal(data['verdict_summary'], 'REVISE: two gaps');
  assert.ok(!JSON.stringify(data).includes('\\u001b'), 'no escape survives');
  assert.deepEqual(data['items'], [{ title: 't�[2J', severity: 'high' }, { title: 'u' }]);
  assert.equal(only({ decision: 'PASS', summary: 5 })['verdict_summary'], 'PASS', 'only strings join the verdict');
  assert.ok(!('verdict_summary' in only({ issues: [] })), 'no verdict, no key');
  assert.deepEqual(only({ issues: [] })['items'], [], 'an empty list is a real zero');
});

test('the event carries the read’s measurements and its source, as the schema says', () => {
  const [event] = reportEvents({ ...m, source: 'handback' }, { issues: [] });
  assert.equal(event?.type, 'report_ready');
  assert.equal(event?.event_id, 'report:r1');
  assert.equal(event?.t_ms, 5);
  assert.equal(event?.agent_instance_id, 'agent-0001');
  assert.deepEqual(
    { ...event?.data, items: undefined },
    { report_id: 'r1', bytes: 9, sha256: '0'.repeat(64), store: 'transcript', locator: m.locator, source: 'handback', findings: 'known', items: undefined },
  );
});

test('past 500 findings the list is cut, and the event says so (D79, D142)', () => {
  const many = (n: number) => ({ issues: Array.from({ length: n }, (_, k) => ({ title: `f${k}` })) });
  const at = only(many(FINDINGS_CAP));
  assert.equal((at['items'] as unknown[]).length, 500);
  assert.ok(!('items_cut' in at), 'exactly 500 is whole');
  const over = only(many(FINDINGS_CAP + 1));
  assert.equal((over['items'] as unknown[]).length, 500);
  assert.equal(over['items_cut'], true);
  assert.deepEqual((over['items'] as { title: string }[]).at(-1), { title: 'f499' }, 'the first 500, in order');
  // The schema holds the rule too: 501 items, or items_cut without items, is refused.
  const event = reportEvents(m, many(10))[0];
  assert.equal(validate({ ...event, data: { ...event?.data, items: many(501).issues } }), false);
  assert.equal(validate({ ...event, data: { report_id: 'r', bytes: 1, sha256: '0'.repeat(64), store: 'transcript', locator: m.locator, findings: 'unavailable', items_cut: true } }), false);
});

test('blockOf: the last fenced span that is a JSON object; none is undefined', () => {
  assert.deepEqual(blockOf('a\n```json\n{"a":1}\n```\nb\n```\n{"b":2}\n```\n'), { b: 2 });
  assert.deepEqual(blockOf('```json\n{"x":[1,2]}\n```'), { x: [1, 2] });
  assert.equal(blockOf('no block here'), undefined);
  assert.equal(blockOf('```json\n{bad\n```'), undefined);
  // Two rules reversed on purpose (decided 2026-12-22, uluops-scripts-remediation decision 7, option (a) with the
  // fall back): a fence needs no line of its own, and a broken last block falls back to an earlier object.
  assert.deepEqual(blockOf('```json {"inline":1}```'), { inline: 1 }, 'the span between two fences, wherever they sit');
  assert.deepEqual(blockOf('```json\n{"a":1}\n```\n```json\n{bad\n```'), { a: 1 }, 'a broken last block falls back');
});

test('a transcript tail yields no findings and no verdict, though its JSON block parses (D289)', () => {
  // The tail collects tool results, so its JSON block can be a file the agent read: someone else's list.
  const body = ['assistant: looked', 'tool_result:', '```json', JSON.stringify({ decision: 'PASS', summary: 'not mine', issues: [{ title: 'a' }, { title: 'b' }] }), '```'].join('\n');
  const [event] = reportEvents({ ...m, source: 'transcript_tail' }, blockOf(body));
  const data = event?.data as Record<string, unknown>;
  assert.equal(data['findings'], 'unavailable');
  assert.ok(!('items' in data) && !('verdict_summary' in data), JSON.stringify(data));
  assert.equal(data['source'], 'transcript_tail', 'the event still says what was read');
  assert.equal(data['bytes'], m.bytes);
  const [real] = reportEvents({ ...m, source: 'final_text' }, blockOf(body));
  assert.equal((real?.data as Record<string, unknown>)['findings'], 'known', 'the same body from a real report still counts');
});
