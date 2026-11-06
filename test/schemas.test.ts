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
