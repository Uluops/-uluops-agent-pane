// U1's exit: the live schemas validate, and not the retired root 0.2 ones (D115).
// Each schema is held to a real document and to a planted bad one, because a schema that
// compiles and accepts everything would otherwise pass.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';

type Doc = Record<string, unknown>;

const root = new URL('../../', import.meta.url);
const json = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as Doc;

function validator(file: string) {
  // strict: false matches the drafts' reviewed validator (Python jsonschema has no strict mode);
  // the keyword-level tightening belongs to U19's `./validate`.
  return new Ajv2020({ strict: false, allErrors: true }).compile(json(`schemas/${file}`));
}

test('the package carries exactly the three live schemas, at their own $ids', () => {
  const ids = Object.fromEntries(
    readdirSync(new URL('schemas/', root)).map((f) => [f, json(`schemas/${f}`)['$id']]),
  );
  assert.deepEqual(ids, {
    'event-0.3.schema.json': 'https://uluops.ai/schemas/agent-pane/event/0.3.json',
    'layout-0.2.schema.json': 'https://uluops.ai/schemas/agent-pane/layout/0.2.json',
    'theme-0.3.schema.json': 'https://uluops.ai/schemas/agent-pane/theme/0.3.json',
  });
});

test('event 0.3 takes the fleet fixture and refuses a planted key', () => {
  const validate = validator('event-0.3.schema.json');
  const events = readFileSync(new URL('test/fixtures/fleet-run.events.jsonl', root), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Doc);
  assert.ok(events.length > 0);
  for (const event of events) assert.ok(validate(event), JSON.stringify(validate.errors));
  assert.equal(validate({ ...events[0], seq: 1 }), false, 'retired 0.2 seq must be refused');
  assert.equal(validate({ ...events[0], planted: true }), false);
});

test('theme 0.3 takes a shipped theme and refuses a URL and an unknown key', () => {
  const validate = validator('theme-0.3.schema.json');
  const theme = json('test/fixtures/socrates.theme.json');
  assert.ok(validate(theme), JSON.stringify(validate.errors));
  assert.equal(validate({ ...theme, planted: true }), false);
  assert.equal(validate({ ...theme, theme_id: 'https://example.com/x' }), false);
});

test('layout 0.2 takes the default layout and refuses an unknown key', () => {
  const validate = validator('layout-0.2.schema.json');
  const layout = json('test/fixtures/default.layout.json');
  assert.ok(validate(layout), JSON.stringify(validate.errors));
  assert.equal(validate({ ...layout, planted: true }), false);
});

interface Tier {
  readonly id: string;
  readonly min: { readonly cols: number; readonly rows: number };
  readonly regions: readonly { readonly region: string; readonly mode?: string; readonly limit?: number; readonly sprite?: string }[];
}

/** What a schema can't say about a layout: the prototype's rules (`layout-0.1/test_layout.py:43-66` in the
 *  specs folder), re-run on 0.2, plus 0.2's own (recorder spec c9, which replaced b8's): the recorder under the
 *  header at the largest tier, last at every tier between, and never at the smallest, a row. */
function layoutRules(tiers: readonly Tier[]): string[] {
  const errs: string[] = [];
  const names = (t: Tier) => t.regions.map(({ region }) => region);
  if (new Set(tiers.map(({ id }) => id)).size !== tiers.length) errs.push('tier ids must be unique');
  if (tiers[0]?.min.rows !== 1) errs.push('the smallest tier must fit one row');
  tiers.slice(1).forEach((b, n) => {
    const a = tiers[n] as Tier;
    if (!(a.min.cols <= b.min.cols && a.min.rows < b.min.rows)) errs.push(`tiers must grow: ${a.id} before ${b.id}`);
    if (!names(a).every((r) => names(b).includes(r))) errs.push(`tiers must nest: ${a.id} shows something ${b.id} does not`);
  });
  tiers.forEach((t, n) => {
    const rs = names(t);
    if (rs[0] !== 'header') errs.push(`${t.id}: header must come first`);
    if (new Set(rs).size !== rs.length) errs.push(`${t.id}: a region appears twice`);
    if (rs.includes('report') && n !== tiers.length - 1) errs.push('report belongs to the largest tier only');
    if (rs.includes('recorder')) {
      if (n === 0) errs.push(`${t.id}: a row draws no recorder`);
      else if (n === tiers.length - 1 && rs[1] !== 'recorder') errs.push(`${t.id}: the band sits under the header`);
      else if (n > 0 && n < tiers.length - 1 && rs.at(-1) !== 'recorder') errs.push(`${t.id}: a strip comes last`);
    }
    for (const r of t.regions) {
      if (r.limit !== undefined && !['file_ledger', 'findings'].includes(r.region)) errs.push(`${t.id}: limit does not apply to ${r.region}`);
      if (r.sprite !== undefined && r.region !== 'header') errs.push(`${t.id}: sprite applies to header only`);
    }
  });
  return errs;
}

test('layout 0.2, document 1.2.0: the band under the header at focus, a strip last at tile, card and standard, none in a row (c9)', () => {
  const validate = validator('layout-0.2.schema.json');
  const layout = json('test/fixtures/default.layout.json') as { layout_version: string; tiers: Tier[] };
  assert.equal(layout.layout_version, '1.2.0');
  assert.ok(validate(layout));
  assert.deepEqual(layoutRules(layout.tiers), []);
  const at = (id: string) => layout.tiers.find((t) => t.id === id) as Tier;
  const recorderOf = (id: string) => at(id).regions.find(({ region }) => region === 'recorder');
  assert.deepEqual(['row', 'tile', 'card', 'standard', 'focus'].map((id) => recorderOf(id)?.mode ?? (recorderOf(id) ? 'full' : null)), [null, 'inline', 'line', 'line', 'full']);
  const focus = at('focus');
  const withTier = (id: string, regions: Tier['regions']) => ({ ...layout, tiers: layout.tiers.map((t) => (t.id === id ? { ...t, regions } : t)) });
  const without = (id: string) => at(id).regions.filter(({ region }) => region !== 'recorder');
  // Controls: each must be caught by the rule, though the schema allows it.
  const offCard = withTier('card', without('card'));
  assert.ok(validate(offCard), 'the schema allows it: the rule is the one that must catch it');
  assert.ok(layoutRules(offCard.tiers).some((e) => e.startsWith('tiers must nest: tile')), JSON.stringify(layoutRules(offCard.tiers)));
  const onRow = withTier('row', [...at('row').regions, { region: 'recorder' }]);
  assert.ok(validate(onRow));
  assert.ok(layoutRules(onRow.tiers).some((e) => e.startsWith('row: a row draws no recorder')), JSON.stringify(layoutRules(onRow.tiers)));
  const notLast = withTier('standard', [...without('standard').slice(0, 2), { region: 'recorder' }, ...without('standard').slice(2)]);
  assert.ok(layoutRules(notLast.tiers).some((e) => e === 'standard: a strip comes last'), JSON.stringify(layoutRules(notLast.tiers)));
  assert.ok(layoutRules(withTier('focus', [focus.regions[0] as Tier['regions'][number], ...focus.regions.slice(2), { region: 'recorder' }]).tiers).some((e) => e.includes('under the header')));
  assert.equal(validate(withTier('focus', [...focus.regions, { region: 'counters' }])), false, 'an eighth region');
  assert.equal(validate({ ...layout, labels: { recorder: 'BAND' } }), false, 'the band takes no label: labels are closed');
});

// P1: every open field states its §9.2 sensitivity class, and the classes are the ones the spec's table
// gives. Open means a string or integer the schema does not fix (no const, no enum); agent_type is an
// enum the table names a label. A field added without a class, or with the wrong one, fails here.
test('event 0.3 states a sensitivity class on every open field, matching spec §9.2', () => {
  const schema = json('schemas/event-0.3.schema.json');
  const found: Record<string, string> = {};
  const walk = (node: unknown, path: string): void => {
    if (node === null || typeof node !== 'object') return;
    const n = node as Doc;
    for (const [key, value] of Object.entries((n['properties'] as Record<string, Doc> | undefined) ?? {})) {
      const at = `${path}.${key}`;
      const open = (value['type'] === 'string' || value['type'] === 'integer') && !('const' in value) && !('enum' in value);
      const cls = /Sensitivity: (id|label|path) \(spec §9\.2\)/.exec(String(value['description'] ?? ''))?.[1];
      if (open || cls !== undefined || key === 'agent_type') found[at] = cls ?? 'none';
      walk(value, at);
    }
    if (n['items'] !== undefined) walk(n['items'], `${path}[]`);
    for (const [name, def] of Object.entries((n['$defs'] as Record<string, Doc> | undefined) ?? {})) walk(def, name);
  };
  walk(schema, '');
  const id = ['.event_id', '.t_ms', '.session_id', '.agent_instance_id', 'token_delta.data.input', 'token_delta.data.cached_input',
    'token_delta.data.cache_creation', 'token_delta.data.cache_read', 'token_delta.data.output', 'token_delta.data.reasoning_output',
    'token_delta.data.thinking', 'token_delta.data.tool', 'token_delta.data.from_ms', 'token_delta.data.to_ms', 'tool_call.data.call_id', 'blocked.data.block_id', 'report_ready.data.report_id',
    'report_ready.data.bytes', 'report_ready.data.sha256', 'report_ready.data.locator'];
  const label = ['agent_spawned.data.agent.name', 'agent_spawned.data.agent.agent_type', 'agent_spawned.data.agent.profile',
    'agent_spawned.data.task_summary', 'tool_call.data.tool', 'agent_error.data.kind', 'blocked.data.subject',
    'report_ready.data.items[].title', 'report_ready.data.verdict_summary', 'session_ended.data.reason', 'token_delta.data.model'];
  const want: Record<string, string> = {
    ...Object.fromEntries(id.map((f) => [f, 'id'])),
    ...Object.fromEntries(label.map((f) => [f, 'label'])),
    'file_touched.data.path': 'path',
  };
  assert.deepEqual(found, want);
  assert.match(String(schema['description']), /content \(prompts, tool input and output, report bodies, Bash commands\), never appears/);
});

test("the layout schema's tiers description says what the open pane gets (layout spec §5)", () => {
  const tiers = ((json('schemas/layout-0.2.schema.json')['properties'] as Doc)['tiers'] as { description: string }).description;
  assert.match(tiers, /open pane/);
  assert.match(tiers, /last tier/);
  assert.match(tiers, /scrolls/);
});
