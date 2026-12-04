// P1: the negative fixtures kept as files. Each differs from its base in one change (a renamed key shows
// as two paths), and exactly the rules named for it must refuse it: one change can break more than one
// rule, and the test pins the whole set. The base must pass, or a refusal proves nothing.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { validateTheme, type Rule } from '../src/validate.js';

type Json = unknown;
const root = new URL('../../', import.meta.url);
const read = (path: string): Json => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const negative = (name: string): Json => read(`test/fixtures/negative/${name}`);

/** Every path at which two documents differ, so a fixture that changes two things is caught. */
function differences(a: Json, b: Json, at = ''): string[] {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) {
    return Object.is(a, b) ? [] : [at || '/'];
  }
  const ra = a as Record<string, Json>;
  const rb = b as Record<string, Json>;
  const keys = [...new Set([...Object.keys(ra), ...Object.keys(rb)])];
  return keys.flatMap((k) => (k in ra && k in rb ? differences(ra[k], rb[k], `${at}/${k}`) : [`${at}/${k}`]));
}

/** What the fixtures' README promises: one change, where a renamed key shows as two paths, an old one gone and a new one holding the same value. */
function oneChange(base: Json, doc: Json, paths: readonly string[], file = 'fixture'): void {
  if (paths.length === 1) return;
  const at = (root: Json, pointer: string): { present: boolean; value: Json } => {
    let node: Json = root;
    for (const part of pointer.split('/').slice(1)) {
      if (node === null || typeof node !== 'object' || !(part in (node as object))) return { present: false, value: undefined };
      node = (node as Record<string, Json>)[part];
    }
    return { present: true, value: node };
  };
  const parent = (pointer: string): string => pointer.slice(0, pointer.lastIndexOf('/'));
  if (paths.length === 2) {
    const [gone, added] = paths as [string, string];
    const [g0, g1, a0, a1] = [at(base, gone), at(doc, gone), at(base, added), at(doc, added)];
    if (parent(gone) === parent(added) && g0.present && !g1.present && !a0.present && a1.present) {
      assert.deepEqual(g0.value, a1.value, `${file}: a rename must keep the value`);
      return;
    }
  }
  assert.fail(`${file}: ${paths.length} changes`);
}

const THEMES: Record<string, { change: string[]; rules: Rule[] }> = {
  'theme-url.theme.json': { change: ['/theme_id'], rules: ['data-only', 'schema'] },
  'theme-control-in-value.theme.json': { change: ['/display/title'], rules: ['data-only'] },
  'theme-control-in-key.theme.json': { change: ['/voice/labels/findings', '/voice/labels/find\u001bings'], rules: ['data-only', 'schema'] },
  // `blocked` is a pane word too, so the fence also reports it; the status word rule skips the theme
  // whatever the fence says (recorder spec §6.5).
  'theme-status-word-blocked.theme.json': { change: ['/status_words/working'], rules: ['fence', 'status word'] },
};
/** Everything in the folder but its README needs an expectation, whatever its extension. */
const listed = (names: readonly string[]): string[] => names.filter((f) => f !== 'README.md').sort();
const EVENTS: Record<string, string[]> = { 'event-unknown-top-level-key.event.json': ['/planted'] };

test('every negative fixture on disk has an expectation here', () => {
  const files = listed(readdirSync(new URL('test/fixtures/negative/', root)));
  assert.deepEqual(files, [...Object.keys(THEMES), ...Object.keys(EVENTS)].sort());
});

test('each negative theme changes one thing from socrates, and the named rules refuse it', () => {
  const base = read('test/fixtures/socrates.theme.json');
  assert.deepEqual(validateTheme(base), [], 'the base theme loads');
  for (const [file, { change, rules }] of Object.entries(THEMES)) {
    const theme = negative(file);
    oneChange(base, theme, differences(base, theme), file);
    assert.deepEqual(differences(base, theme), change, `${file}: one change only`);
    assert.deepEqual([...new Set(validateTheme(theme).map((p) => p.rule))].sort(), rules, file);
  }
});

test('the negative event changes one thing from the fleet fixture, and event 0.3 refuses it', () => {
  const validate = new Ajv2020({ strict: false, allErrors: true }).compile(read('schemas/event-0.3.schema.json') as object);
  const base = JSON.parse(readFileSync(new URL('test/fixtures/fleet-run.events.jsonl', root), 'utf8').split('\n')[0] as string) as Json;
  assert.ok(validate(base), 'the base event validates');
  for (const [file, change] of Object.entries(EVENTS)) {
    const event = negative(file);
    oneChange(base, event, differences(base, event), file);
    assert.deepEqual(differences(base, event), change, `${file}: one change only`);
    assert.equal(validate(event), false, file);
    assert.ok(validate.errors?.some((e) => e.keyword === 'additionalProperties'), JSON.stringify(validate.errors));
  }
});

test('the README table names, for each theme fixture, the same rules this test expects', () => {
  const rows = readFileSync(new URL('test/fixtures/negative/README.md', root), 'utf8')
    .split('\n')
    .map((line) => line.split('|').map((c) => c.trim()))
    .filter((cells) => /^`[^`]+\.theme\.json`$/.test(cells[1] ?? ''));
  assert.ok(rows.length > 0, 'the README table parsed');
  assert.equal(rows.length, Object.keys(THEMES).length, 'one row per theme fixture');
  for (const cells of rows) {
    const file = (cells[1] as string).slice(1, -1);
    const named = [...new Set([...(cells[cells.length - 2] as string).matchAll(/`([^`]+)`/g)].map((m) => m[1] as string))].sort();
    assert.deepEqual(named, [...(THEMES[file]?.rules ?? [])].sort(), file);
  }
});

test('oneChange refuses what is not one change, and accepts a value-preserving key rename', () => {
  const refused = (base: Json, doc: Json) => assert.throws(() => oneChange(base, doc, differences(base, doc)), /changes|keep the value/);
  refused({ a: 1, b: 2 }, { a: 3, b: 4 });
  refused({ x: { k: 1 } }, { x: { j: 2 } });
  const base = read('test/fixtures/socrates.theme.json');
  const renamed = negative('theme-control-in-key.theme.json');
  const paths = differences(base, renamed);
  assert.equal(paths.length, 2, JSON.stringify(paths));
  oneChange(base, renamed, paths);
});

test('the completeness filter keeps every file but the README', () => {
  assert.deepEqual(listed(['README.md', 'a.theme.json', 'b.events.jsonl']), ['a.theme.json', 'b.events.jsonl']);
});
