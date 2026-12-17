// The word fence (recorder spec §6.5, P-c2a3): `words.ts` pinned, the drawn fields found by walking the
// schema, d8 one rule at a time with its control, the field fallback through load, notice, `validate` and
// `preview`, and d6's refused-value half.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { applyLayout, type Layout } from '../src/apply_layout.js';
import { checkTheme, loadedTheme } from '../src/check.js';
import { lookOf } from '../src/frame.js';
import { starterTheme } from '../src/init.js';
import { paint } from '../src/paint.js';
import { previewRows } from '../src/preview.js';
import type { PaneView } from '../src/project.js';
import type { Theme } from '../src/resolve.js';
import { checkFile, droppedNotices, loadThemes, noticesOf } from '../src/themes.js';
import { FENCED, validateTheme, type Problem } from '../src/validate.js';
import { viewLine } from '../src/view_line.js';
import { PANE_MARKS, PANE_WORDS } from '../src/words.js';

type Doc = Record<string, unknown>;
const root = new URL('../../', import.meta.url);
const read = (path: string): Doc => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as Doc;
const SOCRATES = read('test/fixtures/socrates.theme.json');
const SHIPPED = ['socrates', 'nietzsche', 'confucius', 'rams'];
const uid = process.getuid?.() ?? 0;

/** A copy of a theme with one pointer set, or removed when `value` is undefined. */
function at(theme: Doc, pointer: string, value: unknown): Doc {
  const copy = structuredClone(theme);
  const keys = pointer.split('/').slice(1);
  const last = keys.pop() as string;
  let here = copy;
  for (const key of keys) here = (here[key] ??= {}) as Doc;
  if (value === undefined) delete here[last];
  else here[last] = value;
  return copy;
}
/** The open pane `cols` wide with its band, where the lead row draws (recorder spec §6.3): the card has none. */
const LAYOUT = read('test/fixtures/default.layout.json') as unknown as Layout;
const SAMPLE = read('test/fixtures/sample.view.json') as unknown as PaneView;
const openPane = (theme: Theme, cols: number): string[] => {
  const born = (SAMPLE.recorder as NonNullable<PaneView['recorder']>).born;
  const span = { start: born, end: born + 41_000, live: true, held: true };
  const v: PaneView = { ...SAMPLE, status: { ...SAMPLE.status, error_kind: null, stop: null } };
  return paint(applyLayout(LAYOUT, v, theme, { tier: 'focus' }), { width: cols - 2, span, life: span }, lookOf(theme));
};
const fence = (theme: Doc): Problem[] => validateTheme(theme).filter(({ rule }) => rule === 'fence');
const brief = (theme: Doc): string[] => fence(theme).map(({ at: where, detail }) => `${where} ${detail}`);

test('the fence vocabulary is pinned: a word or mark added to words.ts is a deliberate edit', () => {
  // Changing either list changes which themes load whole: name the effect in the changelog.
  assert.deepEqual(PANE_WORDS, [
    'activity', 'asking', 'blocked', 'done', 'error', 'failed', 'failing', 'files', 'final text', 'findings', 'handback',
    'in tool', 'interrupted', 'main thread', 'no report', 'no room for details', 'not counted', 'nothing waiting',
    'nothing working', 'pending', 'read', 'read with no stop', 'ready', 'report', 'report unavailable', 'reported',
    'session ended', 'since your prompt', 'source unknown', 'stalled', 'tokens', 'tools', 'transcript tail', 'turn over',
    'waited', 'working', 'written', 'your turn',
  ]);
  // In UTF-16 order, as `sort()` leaves it.
  assert.deepEqual(PANE_MARKS, ['#', '+', '~', '·', '—', '…', '›', '↓', '∘', '⋯', '⏸', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '█', '■', '▪', '▬', '▲', '○', '◌', '●', '◷', '⚠', '✖', '✻']);
  // Not in it, on purpose (§6.5): function words, the band's other lane names, the tools lane's letters, ( ).
  for (const word of ['a', 'no', 'not', 'with', 'texts', 'spend', 'waits']) assert.ok(!PANE_WORDS.includes(word), word);
  for (const mark of ['R', 'W', 'B', 'M', 'A', 'O', '(', ')']) assert.ok(!PANE_MARKS.includes(mark), mark);
});

/** Every string the theme schema can hold, as a pointer: properties, map keys and values, array items. */
function stringFields(schema: Doc): string[] {
  const defs = (schema['$defs'] ?? {}) as Record<string, Doc>;
  const out: string[] = [];
  const walk = (node: Doc, where: string): void => {
    const ref = node['$ref'];
    if (typeof ref === 'string') return walk(defs[ref.split('/').at(-1) as string] as Doc, where);
    if (node['type'] === 'string') out.push(where);
    for (const [key, child] of Object.entries((node['properties'] ?? {}) as Record<string, Doc>)) walk(child, `${where}/${key}`);
    const names = node['propertyNames'] as Doc | undefined;
    if (names !== undefined) walk(names, `${where}/<key>`);
    const extra = node['additionalProperties'];
    if (typeof extra === 'object' && extra !== null) walk(extra as Doc, `${where}/*`);
    const items = node['items'];
    if (typeof items === 'object' && items !== null) walk(items as Doc, `${where}/*`);
    for (const branch of ['oneOf', 'anyOf', 'allOf']) for (const child of (node[branch] ?? []) as Doc[]) walk(child, where);
  };
  walk(schema, '');
  return out;
}

/** The string fields no row draws, each with why (§6.5). Every other one must be in `FENCED`. */
const NOT_DRAWN: Readonly<Record<string, string>> = {
  '/theme_id': 'names the file for the binding; the view line names the file, never this',
  '/theme_version': 'the theme author\'s version; never drawn',
  '/agent/name': 'the binding\'s key: it chooses the theme, it is not drawn',
  '/agent/profile': 'the binding\'s key: it chooses the theme, it is not drawn',
  '/palette/ground/truecolor': 'a hex colour, drawn as colour, never as text',
  '/palette/ink/truecolor': 'a hex colour, drawn as colour, never as text',
  '/palette/accent/truecolor': 'a hex colour, drawn as colour, never as text',
  '/palette/alert/truecolor': 'a hex colour, drawn as colour, never as text',
  '/palette/muted/truecolor': 'a hex colour, drawn as colour, never as text',
  '/sprite/glyph': 'its own rule, D231: one letter or ASCII mark, never a digit',
  '/sprite/legend/<key>': 'an emblem or icon character, read as a role and drawn as a half-block cell (U20a-2, U20b), never as text',
  '/sprite/emblem/*': 'emblem rows, drawn as half-block cells (U20a-2), never as text',
  '/sprite/icon/*': 'icon rows, drawn as half-block cells (U20b, D331), never as text',
};

function unclassified(fields: readonly string[]): string[] {
  return fields.filter((field) => !Object.hasOwn(FENCED, field) && !Object.hasOwn(NOT_DRAWN, field));
}

test('every string field the schema holds is fenced or named as not drawn, with a reason', () => {
  const schema = read('schemas/theme-0.3.schema.json');
  const fields = stringFields(schema);
  assert.ok(fields.length >= 20, `the walk reached the schema: ${fields.length} fields`);
  assert.deepEqual(unclassified(fields), []);
  // Neither list names a field the schema no longer has.
  assert.deepEqual([...Object.keys(FENCED), ...Object.keys(NOT_DRAWN)].filter((field) => !fields.includes(field)), []);
  // Drawn today (§6.5), and how each is read.
  assert.deepEqual(Object.entries(FENCED).sort(), [
    ['/display/epigraph', 'prose'], ['/display/title', 'slot'], ['/status_words/done', 'slot'], ['/status_words/working', 'slot'],
    ['/voice/closing', 'prose'], ['/voice/labels/counters', 'slot'], ['/voice/labels/file_ledger', 'slot'],
    ['/voice/labels/findings', 'slot'], ['/voice/labels/report', 'slot'],
  ]);
  // Control: a drawn string field the schema gains, unclassified, fails the walk.
  const grown = structuredClone(schema);
  const display = (grown['properties'] as Record<string, Doc>)['display'] as Doc;
  (display['properties'] as Record<string, Doc>)['subtitle'] = { type: 'string' };
  assert.deepEqual(unclassified(stringFields(grown)), ['/display/subtitle']);
});

test('d8: the fence, one rule at a time, each with the part that trips it removed as its control', () => {
  const cases: readonly (readonly [string, string, string, string])[] = [
    // [pointer, refused value, what it says, the same value without what trips it]
    ['/voice/labels/findings', 'TEXTS ３', '"３" is a number', 'TEXTS'],
    ['/voice/labels/findings', 'TEXTS · SEEN', '"·" is a pane mark', 'TEXTS SEEN'],
    ['/display/title', 'Socrates…', '"…" is a pane mark', 'Socrates'],
    ['/voice/labels/findings', 'ALL REPORTED', '"reported" is a pane word', 'ALL'],
    ['/voice/labels/findings', 'transcript  tail', '"transcript tail" is a pane word', 'transcript'],
    ['/voice/labels/findings', 'FINAL-TEXT', '"final text" is a pane word', 'FINAL'],
    ['/status_words/working', 'done', '"done" is a pane word', 'pondering'],
    // The dashboard list's distinctive phrases (DB-125): a title drawn beside them must not spell one.
    ['/display/title', 'Your Turn', '"your turn" is a pane word', 'Your'],
    ['/display/title', 'Main thread', '"main thread" is a pane word', 'Main'],
  ];
  for (const [where, refused, says, plain] of cases) {
    assert.deepEqual(brief(at(SOCRATES, where, refused)), [`${where} ${says}`], refused);
    assert.deepEqual(validateTheme(at(SOCRATES, where, plain)), [], `${plain}: the control loads whole`);
  }
  // A number is checked before a mark and a mark before a word, and only the first is named per field.
  assert.deepEqual(brief(at(SOCRATES, '/voice/labels/report', '2 · REPORTED')), ['/voice/labels/report "2" is a number']);
});

test('d8: substrings, prose fields and same values pass; prose is still fenced for numbers and marks', () => {
  const pass: readonly (readonly [string, string])[] = [
    // `ready` and `read` only inside words; `é` is a letter, so `éready` is one word (not `\b`'s ASCII).
    ['/voice/labels/findings', 'ALREADY READABLE'],
    ['/voice/labels/findings', 'éready'],
    ['/voice/labels/findings', 'REPORTING'],
    // The list's ordinary words stay out of the fence (DB-125).
    ['/display/title', 'Last call'],
    ['/display/title', 'Back office'],
    // Words are not checked in the prose fields.
    ['/display/epigraph', 'Read what was written.'],
    ['/voice/closing', 'The report is ready.'],
    // A value equal to what its slot draws without it (run #35 CMP-1).
    ['/status_words/working', 'working'],
    ['/status_words/done', 'done'],
    ['/voice/labels/findings', 'FINDINGS'],
    ['/voice/labels/report', 'REPORT'],
  ];
  for (const [where, value] of pass) assert.deepEqual(validateTheme(at(SOCRATES, where, value)), [], `${where} ${value}`);
  // The title's unthemed value is the harness name the theme binds, digits and all.
  const bound = at(at(SOCRATES, '/agent', { name: 'x2-auditor' }), '/display/title', 'x2-auditor');
  assert.deepEqual(validateTheme(bound), []);
  assert.deepEqual(brief(at(bound, '/display/title', 'x2 auditor')), ['/display/title "2" is a number'], 'only the bound name is the same value');
  // Same value is exact: another case draws differently.
  assert.deepEqual(brief(at(SOCRATES, '/voice/labels/findings', 'findings')), ['/voice/labels/findings "findings" is a pane word']);
  assert.deepEqual(brief(at(SOCRATES, '/voice/closing', 'Asked 3 times.')), ['/voice/closing "3" is a number']);
  assert.deepEqual(brief(at(SOCRATES, '/display/epigraph', 'Know thyself — then ask.')), ['/display/epigraph "—" is a pane mark']);
});

test('d8: a status word that spells a state is skipped whole, whatever the fence also says', () => {
  const dir = realpathSync(tempDir('agent-pane-words-'));
  writeFileSync(join(dir, 'x.theme.json'), JSON.stringify(at(SOCRATES, '/status_words/done', 'blocked')));
  const got = checkFile(join(dir, 'x.theme.json'), uid);
  assert.ok('rule' in got && got.rule === 'status word', JSON.stringify(got));
});

test('d8: the four shipped themes load whole, and init writes one that does too', () => {
  for (const name of SHIPPED) assert.deepEqual(validateTheme(read(`test/fixtures/${name}.theme.json`)), [], name);
  for (const name of ['2fa-auditor', 'scout', '9']) assert.deepEqual(validateTheme(starterTheme(name)), [], name);
  assert.equal((starterTheme('2fa-auditor')['sprite'] as Doc)['glyph'], 'f');
});

test('d8: a refused field is dropped, the theme loads, and the view line, validate and preview say so', () => {
  const dir = realpathSync(tempDir('agent-pane-words-'));
  const theme = at(SOCRATES, '/voice/labels/findings', 'ALL REPORTED');
  writeFileSync(join(dir, 'socrates.theme.json'), JSON.stringify(theme));
  const got = checkFile(join(dir, 'socrates.theme.json'), uid);
  assert.ok('theme' in got, JSON.stringify(got));
  // Every other field loads: the dropped one draws as the pane's own caption.
  assert.deepEqual(got.theme, at(SOCRATES, '/voice/labels/findings', undefined));
  assert.deepEqual(got.dropped.map(({ at: where }) => where), ['/voice/labels/findings']);
  const loaded = loadThemes(dir, { source: 'user', uid });
  assert.deepEqual(loaded.skipped, []);
  assert.equal(loaded.themes.length, 1);
  const notices = noticesOf([loaded]);
  assert.deepEqual(notices, [{ kind: 'dropped', text: 'theme field dropped: socrates.theme.json voice.labels.findings (pane word)' }]);
  // Information, not a fault: drawn without ⚠, and a fault takes the slot from it.
  const view = { session: 'abcdef12', label: '', running: 1, finished: 0, hidden: 0, replaying: false };
  const line = viewLine({ ...view, notices }, 120);
  assert.ok(line.includes('theme field dropped: socrates.theme.json voice.labels.findings (pane word)') && !line.includes('⚠'), line);
  assert.ok(!viewLine({ ...view, notices: [...notices, { kind: 'theme', text: 'theme skipped: x (schema)' }] }, 120).includes('dropped'));
  // validate: loads, then the field, its entry and the rule; `loads` is what sets the exit code to 0.
  const report = checkTheme(join(dir, 'socrates.theme.json'), { user: join(dir, 'elsewhere'), shipped: join(dir, 'also'), uid });
  assert.equal(report.loads, true);
  assert.deepEqual(report.lines.slice(0, 2), ['socrates.theme.json: loads', '  fence: /voice/labels/findings "reported" is a pane word']);
  // preview draws what follow would: the theme with the field dropped, so the default caption.
  assert.deepEqual(loadedTheme(report), got.theme);
});

test('several dropped fields are counted, not listed', () => {
  const one = { file: 'a.theme.json', at: '/display/title', kind: 'number' as const };
  assert.deepEqual(droppedNotices([]), []);
  assert.deepEqual(droppedNotices([one]), [{ kind: 'dropped', text: 'theme field dropped: a.theme.json display.title (number)' }]);
  assert.deepEqual(droppedNotices([one, one, one]), [{ kind: 'dropped', text: '3 theme fields dropped' }]);
});

test('d6, refused value: an epigraph holding a digit draws as a theme with no epigraph', () => {
  const dir = realpathSync(tempDir('agent-pane-words-'));
  const refused = at(SOCRATES, '/display/epigraph', 'Know thyself, 2 times.');
  writeFileSync(join(dir, 'socrates.theme.json'), JSON.stringify(refused));
  const got = checkFile(join(dir, 'socrates.theme.json'), uid);
  assert.ok('theme' in got);
  const none = at(SOCRATES, '/display/epigraph', undefined) as unknown as Theme;
  // The open pane, not preview's cards: the card draws no lead row (recorder spec §6.8), so a card frame
  // would pass with the epigraph drawn or not.
  const band = (lines: readonly string[]) => lines.findIndex((l) => l.startsWith('─'));
  for (const cols of [80, 120, 160]) {
    const drawn = openPane(got.theme, cols);
    assert.deepEqual(drawn, openPane(none, cols), `${cols}: the lead row absent, the band where no epigraph puts it`);
    // Control: the refused epigraph drawn anyway is another pane, its lead row present.
    const anyway = openPane(refused as unknown as Theme, cols);
    assert.notDeepEqual(drawn, anyway);
    assert.ok(anyway.join('\n').includes('Know thyself'), `${cols}: the control draws the epigraph`);
    assert.ok(band(drawn) > 0 && band(anyway) >= band(drawn), `${cols}: the band starts no lower without the lead`);
  }
  assert.deepEqual(noticesOf([loadThemes(dir, { source: 'user', uid })]).map(({ text }) => text), ['theme field dropped: socrates.theme.json display.epigraph (number)']);
});

test('d13(a): each hidden character in each drawn field is refused as data-only, and the theme skipped (D229)', () => {
  const dir = realpathSync(tempDir('agent-pane-words-'));
  const hidden = ['\u001b', '\u202e', '\u200b', '\u034f', '\ufe0f', '\u180b'];
  let cases = 0;
  for (const where of Object.keys(FENCED)) {
    for (const char of hidden) {
      // A value the fence passes on its own, so the hidden character is the only thing wrong.
      const theme = at(SOCRATES, where, `Agon${char}e`);
      const problems = validateTheme(theme);
      assert.ok(problems.some(({ rule, at: place }) => rule === 'data-only' && place === where), `${where} U+${char.codePointAt(0)?.toString(16)}`);
      writeFileSync(join(dir, 'x.theme.json'), JSON.stringify(theme));
      const got = checkFile(join(dir, 'x.theme.json'), uid);
      assert.ok('rule' in got && got.rule === 'data-only', `${where}: skipped, not loaded with the field dropped`);
      cases += 1;
    }
  }
  assert.equal(cases, 54, 'nine drawn fields by six characters');
  // Control: the same value without the character loads whole.
  assert.deepEqual(validateTheme(at(SOCRATES, '/voice/labels/findings', 'Agone')), []);
});

test('the status word rule reads words as the fence does: a letter in any script joins a word', () => {
  // `\b` would have refused `éerror` as spelling `error`; Python's validator, whose `\b` is Unicode, never did.
  for (const word of ['éerror', 'terror', 'errorless', 'blockedness']) assert.deepEqual(validateTheme(at(SOCRATES, '/status_words/done', word)), [], word);
  for (const word of ['error', 'é error', 'Session-Ended', 'in\ttool']) {
    assert.ok(validateTheme(at(SOCRATES, '/status_words/done', word)).some(({ rule }) => rule === 'status word'), word);
  }
});
