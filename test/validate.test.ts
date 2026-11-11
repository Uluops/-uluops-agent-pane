// The theme validator (D157). Its schema half is held to ajv on the shipped schema, case by case, over
// a corpus of planted changes to the four prototype themes, because a hand-written schema that accepts
// everything would otherwise pass. Its other half is held to the prototype validator's own controls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { STATE_STYLE } from '../src/style.js';
import { contrast, floorOf, toneProblems, validateTheme, xterm256, type Rule } from '../src/validate.js';

type Doc = Record<string, unknown>;
const root = new URL('../../', import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as Doc;
const THEMES = ['confucius', 'nietzsche', 'rams', 'socrates'].map((name) => read(`test/fixtures/${name}.theme.json`));
const SOCRATES = THEMES[3] as Doc;
const ajv = new Ajv2020({ strict: false, allErrors: true }).compile(read('schemas/theme-0.3.schema.json'));

const copy = (doc: Doc): Doc => structuredClone(doc);
const rules = (value: unknown): Rule[] => [...new Set(validateTheme(value).map((p) => p.rule))].sort();
const schemaOk = (value: unknown) => !validateTheme(value).some((p) => p.rule === 'schema');

/** Sets the value at a path, or deletes it with `undefined`. */
function at(doc: Doc, path: readonly (string | number)[], value: unknown): Doc {
  const out = copy(doc);
  let node = out as Record<string | number, unknown>;
  for (const key of path.slice(0, -1)) node = node[key] as Record<string | number, unknown>;
  if (typeof node !== 'object' || node === null) return out; // No parent to plant in: the case is the original.
  const last = path[path.length - 1] as string | number;
  if (value === undefined) delete node[last];
  // defineProperty, so a planted `__proto__` is an own key, as JSON.parse would make it.
  else Object.defineProperty(node, last, { value, enumerable: true, writable: true, configurable: true });
  return out;
}

/** Every path to a value in a document. */
function paths(value: unknown, prefix: (string | number)[] = []): (string | number)[][] {
  if (Array.isArray(value)) return [prefix, ...value.flatMap((item, i) => paths(item, [...prefix, i]))];
  if (typeof value === 'object' && value !== null) return [prefix, ...Object.entries(value).flatMap(([k, v]) => paths(v, [...prefix, k]))];
  return [prefix];
}

const A = '𝔄'; // one code point, two UTF-16 units: counted as one, as ajv and Python count
const lengths = (n: number) => ['', 'a'.repeat(Math.max(0, n - 1)), 'a'.repeat(n), 'a'.repeat(n + 1), A.repeat(n), A.repeat(n + 1)];
const ODD: readonly unknown[] = [null, true, 0, 1.5, -1, 256, 255, 'x', [], {}, ['x'], { x: 1 }];

/** Planted changes: every path replaced by every odd value and removed, unknown keys added at every
 *  object, and the boundaries of every length, pattern and enum the schema has. */
function corpus(): Doc[] {
  const out: Doc[] = [];
  for (const theme of THEMES) {
    for (const path of paths(theme).filter((p) => p.length > 0)) {
      out.push(at(theme, path, undefined));
      for (const odd of ODD) out.push(at(theme, path, odd));
      out.push(at(theme, [...path.slice(0, -1), '__proto__'], 'x'));
      out.push(at(theme, [...path.slice(0, -1), 'planted'], 'x'));
    }
    const strings: [string[], number][] = [
      [['display', 'title'], 32], [['display', 'epigraph'], 60], [['agent', 'name'], 128], [['agent', 'profile'], 48],
      [['status_words', 'working'], 24], [['status_words', 'done'], 24], [['voice', 'closing'], 120],
      [['voice', 'labels', 'findings'], 20], [['sprite', 'glyph'], 2],
    ];
    for (const [path, max] of strings) for (const value of lengths(max)) out.push(at(theme, path, value));
    for (const value of lengths(1)) out.push(at(theme, ['sprite', 'emblem', 0], value.padEnd(6, value || '.')));
    for (const value of ['abc', 'Abc', '1x', 'x.y', '-x', 'x x', 'x\n', '__proto__', 'a'.repeat(64), 'a'.repeat(65)]) out.push(at(theme, ['theme_id'], value));
    for (const value of ['1.0.0', '1.0', '1.0.0.0', 'v1.0.0', '1.0.0\n', '١.٠.٠', `1.0.${'0'.repeat(28)}`, `1.0.${'0'.repeat(29)}`]) out.push(at(theme, ['theme_version'], value));
    for (const value of ['a', 'plugin:agent', 'a:b:c', ':a', 'a:', 'A_b-c', 'a b']) out.push(at(theme, ['agent', 'name'], value));
    for (const value of ['ab', 'a-b', 'a--b', 'A', 'a-', '1a']) out.push(at(theme, ['agent', 'profile'], value));
    for (const value of ['#00ff00', '#00FF00', '#00ff0', '00ff00', '#00ff000', '#gg0000']) out.push(at(theme, ['palette', 'ink', 'truecolor'], value));
    for (const value of ['red', 'bright_red', 'pink', 'Red', '']) out.push(at(theme, ['palette', 'ink', 'ansi16'], value));
    for (const value of [0, 255, -1, 256, 1.0, 1.5, '1']) out.push(at(theme, ['palette', 'ink', 'ansi256'], value));
    out.push(at(theme, ['agent'], {}), at(theme, ['agent'], { profile: 'x' }), at(theme, ['spec'], 'agent-pane-theme/0.2'));
    out.push(at(theme, ['sprite', 'legend'], { '.': 'transparent' }), at(theme, ['sprite', 'legend'], { '.': 'transparent', ab: 'ink' }));
    out.push(at(theme, ['sprite', 'emblem'], ['......', '......', '......', '......', '......']));
    out.push(at(theme, ['status_words'], { working: 'x' }));
  }
  return out;
}

test('the four prototype themes pass every rule', () => {
  for (const theme of THEMES) assert.deepEqual(validateTheme(theme), [], String(theme['theme_id']));
});

test('the schema half agrees with ajv on the shipped schema, case by case', () => {
  const cases = corpus();
  let refused = 0;
  for (const value of cases) {
    const expected = ajv(value);
    assert.equal(schemaOk(value), expected, `${JSON.stringify(value).slice(0, 300)}\najv: ${JSON.stringify(ajv.errors)}`);
    if (!expected) refused += 1;
  }
  // Both sides of the corpus are reached, or agreement would prove nothing.
  assert.ok(cases.length > 2000 && refused > 1000 && cases.length - refused > 100, `${cases.length} cases, ${refused} refused`);
});

test('a value that is not a theme is refused, never thrown on', () => {
  for (const value of [null, [], 'x', 5, true, undefined]) assert.deepEqual(rules(value), ['schema']);
});

test("each of the prototype's planted themes is caught by the rule it breaks", () => {
  const plants: [string, Doc, Rule][] = [
    ['url in a word', at(SOCRATES, ['display', 'title'], 'http://x.io'), 'data-only'],
    ['data uri', at(SOCRATES, ['display', 'title'], 'data:text/html,x'), 'data-only'],
    ['javascript', at(SOCRATES, ['display', 'epigraph'], 'javascript:alert(1)'), 'data-only'],
    ['script tag', at(SOCRATES, ['display', 'epigraph'], '< script>'), 'data-only'],
    ['escape in a value', at(SOCRATES, ['display', 'epigraph'], 'a\u001b[31mb'), 'data-only'],
    ['bidi in a value', at(SOCRATES, ['display', 'epigraph'], 'a\u202eb'), 'data-only'],
    ['C1 in a value', at(SOCRATES, ['display', 'epigraph'], 'a\u009bb'), 'data-only'],
    ['control in a key', at(SOCRATES, ['sprite', 'legend', '\u0007'], 'ink'), 'data-only'],
    ['working spells BLOCKED', at(SOCRATES, ['status_words', 'working'], 'BLOCKED'), 'status word'],
    ['done spells ERROR', at(SOCRATES, ['status_words', 'done'], 'error here'), 'status word'],
    ['done spells a cut stop (D137)', at(SOCRATES, ['status_words', 'done'], 'interrupted'), 'status word'],
    ['done spells a session end (D137)', at(SOCRATES, ['status_words', 'done'], 'Session  Ended'), 'status word'],
    ['working spells a long call (D136)', at(SOCRATES, ['status_words', 'working'], 'in tool'), 'status word'],
    ['mood_rules come back', at(SOCRATES, ['mood_rules'], [{ when: { signal: 'error' }, mood: 'calm' }]), 'schema'],
    ['face comes back', at(SOCRATES, ['display', 'face'], { stack: ['Helvetica'] }), 'schema'],
    ['icon comes back', at(SOCRATES, ['sprite', 'icon'], ['.'.repeat(24)]), 'schema'],
    ['moments come back', at(SOCRATES, ['sprite', 'moments'], [{ on: { event: 'report_ready' } }]), 'schema'],
    ['aside comes back (D107)', at(SOCRATES, ['display', 'aside'], 'x'), 'schema'],
    ['a blocked word comes back (D107)', at(SOCRATES, ['status_words', 'blocked'], 'waiting'), 'schema'],
    ['no transparent', at(SOCRATES, ['sprite', 'legend'], { '.': 'muted', a: 'accent', b: 'ink' }), 'legend'],
    ['emblem off the legend', at(SOCRATES, ['sprite', 'emblem', 0], 'zzzzzz'), 'legend'],
    ['wide glyph', at(SOCRATES, ['sprite', 'glyph'], '字'), 'glyph'],
    ['blank glyph', at(SOCRATES, ['sprite', 'glyph'], ' '), 'glyph'],
    ['invisible glyph', at(SOCRATES, ['sprite', 'glyph'], '\u200b'), 'glyph'],
    ['byte-order glyph', at(SOCRATES, ['sprite', 'glyph'], '\ufeff'), 'glyph'],
    ['two-character glyph', at(SOCRATES, ['sprite', 'glyph'], 'ab'), 'glyph'],
    ['a state glyph', at(SOCRATES, ['sprite', 'glyph'], '⏸'), 'glyph'],
    ...['~', '—', '▲', '○', '›', '✔'].map((mark): [string, Doc, Rule] => [`the spec mark ${mark} (D162)`, at(SOCRATES, ['sprite', 'glyph'], mark), 'glyph']),
    ['an emblem cell in alert (D161)', at(SOCRATES, ['sprite', 'legend'], { ...((SOCRATES['sprite'] as Doc)['legend'] as Doc), z: 'alert' }), 'schema'],
    ['a name and a profile (D160)', at(SOCRATES, ['agent'], { name: 'socrates-analyst', profile: 'socrates' }), 'schema'],
    ['the done glyph', at(SOCRATES, ['sprite', 'glyph'], '■'), 'glyph'],
    ['a theme_id past the store column (D159)', at(SOCRATES, ['theme_id'], 'a'.repeat(65)), 'schema'],
    ['a theme_version past the store column (D159)', at(SOCRATES, ['theme_version'], `1.0.${'0'.repeat(29)}`), 'schema'],
    ['a glyph with a mark on it (§8.8.2)', at(SOCRATES, ['sprite', 'glyph'], 'e\u0301'), 'glyph'],
    ['ink on its own ground', at(SOCRATES, ['palette', 'ink'], (SOCRATES['palette'] as Doc)['ground']), 'legibility'],
  ];
  for (const [name, theme, rule] of plants) assert.ok(rules(theme).includes(rule), `${name}: ${JSON.stringify(validateTheme(theme))}`);
});

test('harmless words pass: data, terror, errorless, a precomposed glyph', () => {
  const harmless = [
    at(SOCRATES, ['display', 'epigraph'], 'Metadata: what the record says'),
    at(SOCRATES, ['status_words', 'working'], 'terror'),
    at(SOCRATES, ['status_words', 'done'], 'errorless'),
    at(SOCRATES, ['status_words', 'done'], 'in toolkit'),
    at(SOCRATES, ['sprite', 'glyph'], '\u00e9'),
    at(SOCRATES, ['theme_id'], 'a'.repeat(64)),
    at(SOCRATES, ['theme_version'], `1.0.${'0'.repeat(28)}`),
    at(SOCRATES, ['sprite', 'glyph'], '§'),
  ];
  for (const theme of harmless) assert.deepEqual(validateTheme(theme), [], JSON.stringify(theme['status_words']));
});

test('the floor matches the prototype summary for the four themes', () => {
  // validate_0_3.py's printed worst ratios, rounded as it rounds them.
  const want: Record<string, Record<string, string>> = {
    'confucius': { ink: '11.9', accent: '3.6', alert: '4.6', muted: '3.2' },
    'nietzsche': { ink: '14.8', accent: '4.5', alert: '9.0', muted: '3.9' },
    'rams': { ink: '13.4', accent: '3.7', alert: '4.6', muted: '3.2' },
    'socrates': { ink: '12.2', accent: '7.7', alert: '3.6', muted: '4.3' },
  };
  for (const theme of THEMES) {
    const floor = floorOf(theme['palette']);
    assert.equal(floor.length, 12);
    const worst: Record<string, string> = {};
    for (const role of ['ink', 'accent', 'alert', 'muted']) worst[role] = Math.min(...floor.filter((f) => f.role === role).map((f) => f.ratio)).toFixed(1);
    const id = String(theme['theme_id']);
    assert.deepEqual(worst, want[Object.keys(want).find((k) => id.includes(k)) as string], id);
  }
});

test('the state table clears the floor, and the check can fail', () => {
  assert.deepEqual(toneProblems(), []);
  assert.ok(contrast('#777777', '#555555') < 4.5);
  assert.equal(contrast('#000000', '#ffffff').toFixed(1), '21.0');
  assert.equal(xterm256(16), '#000000');
  assert.equal(xterm256(231), '#ffffff');
  assert.equal(xterm256(244), '#808080');
  assert.ok(Object.keys(STATE_STYLE).length === 4);
});
