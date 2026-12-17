// The theme validator (D157). Its schema half is held to ajv on the shipped schema, case by case, over
// a corpus of planted changes to the four prototype themes, because a hand-written schema that accepts
// everything would otherwise pass. Its other half is held to the prototype validator's own controls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { colourOf, nearest256, STATE_STYLE } from '../src/style.js';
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
      [['voice', 'labels', 'findings'], 20], [['sprite', 'glyph'], 1],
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
    // The icon (U20b): optional, 24 rows of 24, every boundary of both counts.
    const icon = Array.from({ length: 24 }, () => '.'.repeat(24));
    out.push(at(theme, ['sprite', 'icon'], icon), at(theme, ['sprite', 'icon'], icon.slice(1)), at(theme, ['sprite', 'icon'], [...icon, '.'.repeat(24)]));
    out.push(at(theme, ['sprite', 'icon'], []), at(theme, ['sprite', 'icon'], icon.map((_, i) => (i === 3 ? 'ab' : '.'.repeat(24)))));
    for (const value of lengths(1)) out.push(at(at(theme, ['sprite', 'icon'], icon), ['sprite', 'icon', 5], value.padEnd(24, value || '.')));
    for (const odd of ODD) out.push(at(theme, ['sprite', 'icon'], odd), at(at(theme, ['sprite', 'icon'], icon), ['sprite', 'icon', 0], odd));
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

test('a theme with a 24×24 icon over its legend passes every rule (U20b, D333)', () => {
  const legend = (SOCRATES['sprite'] as Doc)['legend'] as Doc;
  const chars = Object.keys(legend).join('');
  const icon = Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (__, x) => chars[(x + y) % chars.length]).join(''));
  const iconed = at(SOCRATES, ['sprite', 'icon'], icon);
  assert.deepEqual(validateTheme(iconed), []);
  assert.equal(ajv(iconed), true, JSON.stringify(ajv.errors));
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
    // Hidden combining marks measure 0 cells and draw as a 1-cell U+FFFD, so a 1-cell title could paint
    // 32 and push the state cell out of the pane (recorder spec D229, review run #33).
    ['grapheme joiners in a title', at(SOCRATES, ['display', 'title'], `A${'\u034f'.repeat(31)}`), 'data-only'],
    ['a Mongolian selector in a label', at(SOCRATES, ['voice', 'labels', 'findings'], 'OBJ\u180bECTIONS'), 'data-only'],
    ['a variation selector in a done word', at(SOCRATES, ['status_words', 'done'], 'aporia\ufe0f'), 'data-only'],
    ['a supplementary selector in the closing', at(SOCRATES, ['voice', 'closing'], 'I know\u{e0100}'), 'data-only'],
    ['a Hangul filler in the epigraph', at(SOCRATES, ['display', 'epigraph'], 'a\u3164b'), 'data-only'],
    ['a zero-width space in a title', at(SOCRATES, ['display', 'title'], 'Soc\u200brates'), 'data-only'],
    ['working spells BLOCKED', at(SOCRATES, ['status_words', 'working'], 'BLOCKED'), 'status word'],
    ['done spells ERROR', at(SOCRATES, ['status_words', 'done'], 'error here'), 'status word'],
    ['done spells a cut stop (D137)', at(SOCRATES, ['status_words', 'done'], 'interrupted'), 'status word'],
    ['done spells a session end (D137)', at(SOCRATES, ['status_words', 'done'], 'Session  Ended'), 'status word'],
    ['working spells a long call (D136)', at(SOCRATES, ['status_words', 'working'], 'in tool'), 'status word'],
    ['mood_rules come back', at(SOCRATES, ['mood_rules'], [{ when: { signal: 'error' }, mood: 'calm' }]), 'schema'],
    ['face comes back', at(SOCRATES, ['display', 'face'], { stack: ['Helvetica'] }), 'schema'],
    ['an icon of one row', at(SOCRATES, ['sprite', 'icon'], ['.'.repeat(24)]), 'schema'],
    ['an icon row of 23', at(SOCRATES, ['sprite', 'icon'], Array.from({ length: 24 }, (_, i) => '.'.repeat(i === 7 ? 23 : 24))), 'schema'],
    ['icon off the legend', at(SOCRATES, ['sprite', 'icon'], Array.from({ length: 24 }, (_, i) => (i === 9 ? `${'.'.repeat(23)}z` : '.'.repeat(24)))), 'legend'],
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
    // D162: outside the set, so refused without a list: the pane's marks, including two the first list
    // missed (↓, …), and symbols no worked theme uses.
    ...['~', '—', '▲', '○', '›', '✔', '↓', '…', '★', '§', '½', ' '].map((mark): [string, Doc, Rule] => [`the mark ${JSON.stringify(mark)} (D162)`, at(SOCRATES, ['sprite', 'glyph'], mark), 'glyph']),
    ['an empty title (run #10)', at(SOCRATES, ['display', 'title'], ''), 'schema'],
    ['an empty epigraph (run #10)', at(SOCRATES, ['display', 'epigraph'], ''), 'schema'],
    ['an emblem cell in alert (D161)', at(SOCRATES, ['sprite', 'legend'], { ...((SOCRATES['sprite'] as Doc)['legend'] as Doc), z: 'alert' }), 'schema'],
    ['a name and a profile (D160)', at(SOCRATES, ['agent'], { name: 'socrates-analyst', profile: 'socrates' }), 'schema'],
    ['the done glyph', at(SOCRATES, ['sprite', 'glyph'], '■'), 'glyph'],
    // D231: never a digit, in any script, the ASCII range's included: a digit beside a title reads as a count.
    ...['0', '3', '7', '9', '٣', '３'].map((digit): [string, Doc, Rule] => [`the digit ${JSON.stringify(digit)} (D231)`, at(SOCRATES, ['sprite', 'glyph'], digit), 'glyph']),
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
    // D231's set: a letter (any script) or an ASCII mark other than ~, never a digit. `#` and `+` are
    // pane marks admitted as glyphs (Alex 2026-11-22): the glyph draws in the sprite's corner.
    ...['?', '#', '+', 'o', 'Z', '}', '!', '/', ':', 'λ'].map((glyph) => at(SOCRATES, ['sprite', 'glyph'], glyph)),
    // Either status word alone: the other keeps the pane's own (run #10).
    at(SOCRATES, ['status_words'], { working: 'pondering' }),
    at(SOCRATES, ['status_words'], { done: 'examined' }),
    at(SOCRATES, ['status_words'], {}),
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

test('D166: ansi256 may be left out and is the nearest index in CIELAB; a written one wins; ansi16 may not be', () => {
  // Computed by an independent implementation (Python, the spec's lab oracle), not by this one.
  const want: Record<string, Record<string, number>> = {
    confucius: { ground: 254, ink: 235, accent: 65, alert: 88, muted: 243 },
    nietzsche: { ground: 233, ink: 254, accent: 167, alert: 215, muted: 243 },
    rams: { ground: 254, ink: 234, accent: 166, alert: 88, muted: 242 },
    socrates: { ground: 234, ink: 254, accent: 179, alert: 167, muted: 102 },
  };
  for (const theme of THEMES) {
    const id = String(theme['theme_id']);
    const palette = theme['palette'] as Record<string, { truecolor: string }>;
    const derived = Object.fromEntries(Object.entries(palette).map(([role, c]) => [role, nearest256(c.truecolor)]));
    assert.deepEqual(derived, want[Object.keys(want).find((k) => id.includes(k)) as string], id);
  }
  // The sixteen are never derived: black and white come from the cube, which terminals don't remap.
  assert.equal(nearest256('#000000'), 16);
  assert.equal(nearest256('#ffffff'), 231);
  // In RGB, Confucius's muted green would go grey (239); a written 29 is still the author's.
  const confucius = THEMES[0] as Doc;
  assert.equal(colourOf({ truecolor: '#2f6a4e', ansi256: 29, ansi16: 'blue' }).ansi256, 29);
  const accent = floorOf(confucius['palette']).find((f) => f.role === 'accent' && f.depth === 'ansi256');
  assert.equal(accent?.ratio, contrast(xterm256(29), xterm256(254)));
  assert.equal(accent?.derived, false);

  // Every fallback left out: three of the four worked themes still clear the floor on derived values.
  const strip = (theme: Doc): Doc => {
    let out = theme;
    for (const role of Object.keys(theme['palette'] as Doc)) out = at(out, ['palette', role, 'ansi256'], undefined);
    return out;
  };
  for (const theme of THEMES.filter((t) => !String(t['theme_id']).includes('rams'))) assert.deepEqual(validateTheme(strip(theme)), [], String(theme['theme_id']));
  // Rams's derived accent (166) misses by 0.01: refused, and the notice says writing one is the fix.
  const rams = THEMES.find((t) => String(t['theme_id']).includes('rams')) as Doc;
  const refused = validateTheme(strip(rams));
  assert.deepEqual(refused.map((p) => [p.rule, p.at]), [['legibility', '/palette/accent']]);
  assert.match(refused[0]?.detail ?? '', /^2\.99:1 on ground at ansi256 \(derived from truecolor: write an ansi256 to choose one, D166\)/);
  assert.deepEqual(validateTheme(at(strip(rams), ['palette', 'accent', 'ansi256'], 130)), []);
  // ansi16 is the author's: leaving it out is a schema problem, not a derivation.
  assert.deepEqual(rules(at(SOCRATES, ['palette', 'accent', 'ansi16'], undefined)), ['schema']);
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

test('./validate still carries the maths that moved to style.ts, as the same values (recorder spec §7.4, run #28)', async () => {
  const subpath = await import('../src/validate.js');
  const style = await import('../src/style.js');
  // The same bindings, not copies: the floor validate enforces is the one the drop reads.
  assert.equal(subpath.contrast, style.contrast);
  assert.equal(subpath.hexAt, style.hexAt);
  assert.equal(subpath.FLOOR, style.FLOOR);
  assert.equal(subpath.DEPTHS, style.DEPTHS);
  assert.equal(subpath.FLOOR.accent, 3);
  assert.deepEqual([...subpath.DEPTHS], ['truecolor', 'ansi256', 'ansi16']);
  // What did not move onto the subpath stays off it.
  for (const name of ['paletteOf', 'luminance', 'TERMINAL', 'GREY', 'LIGHT']) assert.ok(!(name in subpath), name);
});

test('the schema says the recorder letters lie inside the glyph set (D194), and the validator admits them', () => {
  const schema = read('schemas/theme-0.3.schema.json') as { description: string; properties: { sprite: { properties: { glyph: { description: string } } } } };
  assert.match(schema.properties.sprite.properties.glyph.description, /D194/);
  for (const letter of ['R', 'W', 'B', 'M', 'A', 'O']) {
    const problems = validateTheme(at(SOCRATES, ['sprite', 'glyph'], letter)).filter((p) => p.rule === 'glyph');
    assert.deepEqual(problems, [], letter);
  }
});

test('the schema description points at the shipped export, not a source path, and says the schema alone is not enough', () => {
  const { description } = read('schemas/theme-0.3.schema.json') as { description: string };
  assert.ok(!description.includes('src/'), 'the tarball ships dist only');
  assert.ok(description.includes('./validate'));
  assert.match(description, /alone is not enough/);
});
