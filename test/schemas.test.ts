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
    'layout-0.1.schema.json': 'https://uluops.ai/schemas/agent-pane/layout/0.1.json',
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

test('layout 0.1 takes the default layout and refuses an unknown key', () => {
  const validate = validator('layout-0.1.schema.json');
  const layout = json('test/fixtures/default.layout.json');
  assert.ok(validate(layout), JSON.stringify(validate.errors));
  assert.equal(validate({ ...layout, planted: true }), false);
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
    'token_delta.data.thinking', 'token_delta.data.tool', 'tool_call.data.call_id', 'blocked.data.block_id', 'report_ready.data.report_id',
    'report_ready.data.bytes', 'report_ready.data.sha256', 'report_ready.data.locator'];
  const label = ['agent_spawned.data.agent.name', 'agent_spawned.data.agent.agent_type', 'agent_spawned.data.agent.profile',
    'agent_spawned.data.task_summary', 'tool_call.data.tool', 'agent_error.data.kind', 'blocked.data.subject',
    'report_ready.data.items[].title', 'report_ready.data.verdict_summary', 'session_ended.data.reason'];
  const want: Record<string, string> = {
    ...Object.fromEntries(id.map((f) => [f, 'id'])),
    ...Object.fromEntries(label.map((f) => [f, 'label'])),
    'file_touched.data.path': 'path',
  };
  assert.deepEqual(found, want);
  assert.match(String(schema['description']), /content \(prompts, tool input and output, report bodies, Bash commands\), never appears/);
});
