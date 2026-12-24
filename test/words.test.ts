// The word fence as the pane meets it (recorder spec §6.5, P-c2a3): the field fallback through load, notice,
// `validate` and `preview`, and d6's refused-value half. The fence itself, its pinned vocabulary and the walk
// of the schema's drawn fields moved to `@uluops/agent-pane-theme` with the validator (D336).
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
import type { PaneView } from '../src/project.js';
import type { Theme } from '../src/resolve.js';
import { checkFile, droppedNotices, loadThemes, noticesOf } from '../src/themes.js';
import { FENCED, validateTheme, type Problem } from '@uluops/agent-pane-theme';
import { viewLine } from '../src/view_line.js';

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
  assert.ok(!viewLine({ ...view, notices: [...notices, { kind: 'theme', text: 'theme not used: x (schema)' }] }, 120).includes('dropped'));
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

test('d13(a): a theme with a hidden character in any drawn field is skipped, not loaded with the field dropped (D229)', () => {
  const dir = realpathSync(tempDir('agent-pane-words-'));
  const hidden = ['\u001b', '\u202e', '\u200b', '\u034f', '\ufe0f', '\u180b'];
  let cases = 0;
  for (const where of Object.keys(FENCED)) {
    for (const char of hidden) {
      // A value the fence passes on its own, so the hidden character is the only thing wrong.
      const theme = at(SOCRATES, where, `Agon${char}e`);
      writeFileSync(join(dir, 'x.theme.json'), JSON.stringify(theme));
      const got = checkFile(join(dir, 'x.theme.json'), uid);
      assert.ok('rule' in got && got.rule === 'data-only', `${where}: skipped, not loaded with the field dropped`);
      cases += 1;
    }
  }
  assert.equal(cases, 54, 'nine drawn fields by six characters');
  // Control: the same value without the character loads whole.
  writeFileSync(join(dir, 'x.theme.json'), JSON.stringify(at(SOCRATES, '/voice/labels/findings', 'Agone')));
  assert.ok('theme' in checkFile(join(dir, 'x.theme.json'), uid), 'the control loads');
});
