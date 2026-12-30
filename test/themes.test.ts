// Loading themes (§8.4.2, U18): what loads, what is refused and named, and that a theme a person made
// reaches a pane.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { checkFile, compareNames, inNameOrder, loadThemes, noticesOf, overriddenNotices, THEME_BYTES, THEME_FILES, themeNotices, type Skip } from '../src/themes.js';

const root = new URL('../../', import.meta.url);
const SOCRATES = readFileSync(new URL('test/fixtures/socrates.theme.json', root), 'utf8');
const RAMS = readFileSync(new URL('test/fixtures/rams.theme.json', root), 'utf8');
const uid = process.getuid?.() ?? 0;
const folder = () => realpathSync(tempDir('agent-pane-themes-'));
const user = (dir: string) => loadThemes(dir, { source: 'user', uid });
const rule = (skipped: readonly Skip[], file: string) => skipped.find((s) => s.file === file)?.rule;

test('a valid theme loads, as user or shipped, and nothing else in the folder is read', () => {
  const dir = folder();
  writeFileSync(join(dir, 'socrates.theme.json'), SOCRATES);
  writeFileSync(join(dir, 'README.md'), 'not a theme');
  writeFileSync(join(dir, 'socrates.json'), SOCRATES);
  mkdirSync(join(dir, 'data'));
  const got = user(dir);
  assert.deepEqual(got.skipped, []);
  assert.deepEqual(got.themes.map((c) => [c.source, c.theme.theme_id]), [['user', 'socrates']]);
  assert.equal(loadThemes(dir, { source: 'shipped' }).themes[0]?.source, 'shipped');
});

test('ship run #74: a theme nested too deep is skipped by name, and the rest still load', () => {
  const dir = folder();
  writeFileSync(join(dir, 'deep.theme.json'), `{"display":${'['.repeat(60_000)}${']'.repeat(60_000)}}`);
  writeFileSync(join(dir, 'socrates.theme.json'), SOCRATES);
  const got = user(dir);
  assert.equal(rule(got.skipped, 'deep.theme.json'), 'nested too deep');
  assert.deepEqual(got.themes.map((c) => c.theme.theme_id), ['socrates']);
});

test('the depth guard and the theme validator agree where "too deep" starts: an object at level 32, even empty', () => {
  // Theme 0.3.0 calls any object at level 32 "nested more than 32 levels deep" (a `schema` problem). The guard used
  // to wait for a value one level further, so an empty array there was skipped under the validator's name instead.
  const dir = folder();
  const at = (levels: number, inner: string) => {
    const path = join(dir, `${levels}-${inner || 'empty'}.json`);
    writeFileSync(path, `{"display":${'['.repeat(levels)}${inner}${']'.repeat(levels)}}`);
    const got = checkFile(path, uid);
    return 'rule' in got ? got.rule : 'loaded';
  };
  assert.equal(at(32, ''), 'nested too deep');
  assert.equal(at(32, '1'), 'nested too deep');
  assert.notEqual(at(31, ''), 'nested too deep');
  assert.notEqual(at(31, '1'), 'nested too deep');
});

test('no folder loads nothing and says nothing', () => {
  assert.deepEqual(user(join(folder(), 'missing')), { themes: [], skipped: [], overridden: [], dropped: [] });
});

test('a symlinked theme is refused and a notice names it (U18 exit)', () => {
  const dir = folder();
  const elsewhere = folder();
  writeFileSync(join(elsewhere, 'real.theme.json'), SOCRATES);
  symlinkSync(join(elsewhere, 'real.theme.json'), join(dir, 'linked.theme.json'));
  const got = user(dir);
  assert.deepEqual(got.themes, []);
  assert.equal(rule(got.skipped, 'linked.theme.json'), 'symlink');
  assert.deepEqual(themeNotices(got.skipped), [{ kind: 'theme', text: 'theme not used: linked.theme.json (symlink) · agent-pane validate says more' }]);
});

test('a folder reached through a link loads once the caller resolves it (D91)', () => {
  const real = folder();
  writeFileSync(join(real, 'socrates.theme.json'), SOCRATES);
  const link = join(folder(), 'panes');
  symlinkSync(real, link);
  assert.equal(user(realpathSync(link)).themes.length, 1);
});

test('a FIFO or a folder named like a theme is refused, and nothing hangs', () => {
  const dir = folder();
  execFileSync('mkfifo', [join(dir, 'pipe.theme.json')]);
  mkdirSync(join(dir, 'dir.theme.json'));
  const got = user(dir);
  assert.equal(rule(got.skipped, 'pipe.theme.json'), 'not a file');
  assert.equal(rule(got.skipped, 'dir.theme.json'), 'not a file');
});

test("a person's file must be theirs; the package's needn't be", () => {
  const dir = folder();
  writeFileSync(join(dir, 'socrates.theme.json'), SOCRATES);
  assert.equal(rule(loadThemes(dir, { source: 'user', uid: uid + 1 }).skipped, 'socrates.theme.json'), 'not yours');
  assert.equal(loadThemes(dir, { source: 'shipped' }).themes.length, 1);
});

test('256 KiB loads and one byte more is refused', () => {
  const dir = folder();
  writeFileSync(join(dir, 'at.theme.json'), SOCRATES.padEnd(THEME_BYTES, ' '));
  writeFileSync(join(dir, 'over.theme.json'), SOCRATES.padEnd(THEME_BYTES + 1, ' '));
  const got = user(dir);
  assert.deepEqual(got.themes.length, 1);
  assert.deepEqual(got.skipped, [{ file: 'over.theme.json', raw: 'over.theme.json', rule: 'over 256 KiB' }]);
});

test('64 files are read and the 65th is refused', () => {
  const dir = folder();
  for (let n = 0; n <= THEME_FILES; n += 1) writeFileSync(join(dir, `t${String(n).padStart(3, '0')}.theme.json`), SOCRATES);
  const got = user(dir);
  assert.equal(got.themes.length, THEME_FILES);
  assert.deepEqual(got.skipped, [{ file: 't064.theme.json', raw: 't064.theme.json', rule: 'over 64 files' }]);
});

test('a file that is not JSON, or not UTF-8, is refused as not JSON', () => {
  const dir = folder();
  writeFileSync(join(dir, 'broken.theme.json'), '{"spec":');
  // A JSON string holding a Latin-1 byte: decoded leniently it would parse, as U+FFFD.
  writeFileSync(join(dir, 'latin.theme.json'), Buffer.from([0x22, 0xe9, 0x22]));
  const got = user(dir);
  assert.equal(rule(got.skipped, 'broken.theme.json'), 'not JSON');
  assert.equal(rule(got.skipped, 'latin.theme.json'), 'not JSON');
});

test('a theme that fails the validator is skipped with the rule it broke', () => {
  const dir = folder();
  const theme = JSON.parse(SOCRATES) as { status_words: { working: string }; display: { title: string } };
  writeFileSync(join(dir, 'liar.theme.json'), JSON.stringify({ ...theme, status_words: { ...theme.status_words, working: 'BLOCKED' } }));
  writeFileSync(join(dir, 'open.theme.json'), JSON.stringify({ ...theme, planted: true }));
  writeFileSync(join(dir, 'link.theme.json'), JSON.stringify({ ...theme, display: { title: 'see https://x.io' } }));
  const got = user(dir);
  assert.equal(rule(got.skipped, 'liar.theme.json'), 'status word');
  assert.equal(rule(got.skipped, 'open.theme.json'), 'schema');
  assert.equal(rule(got.skipped, 'link.theme.json'), 'data-only');
  assert.equal(got.themes.length, 0);
});

test("a file's name reaches the view line cleaned", () => {
  const dir = folder();
  writeFileSync(join(dir, 'x\u001b[31m\u202e.theme.json'), '{');
  const [notice] = themeNotices(user(dir).skipped);
  assert.ok(notice !== undefined && !/[\u0000-\u001f\u202e]/u.test(notice.text), notice?.text);
});

test('past three skipped, the rest share one notice', () => {
  const skip = (n: number): Skip[] => Array.from({ length: n }, (_, i) => ({ file: `f${i}.theme.json`, raw: `f${i}.theme.json`, rule: 'symlink' }));
  assert.equal(themeNotices(skip(3)).length, 3);
  assert.deepEqual(
    themeNotices(skip(5)).map((n) => n.text),
    ['theme not used: f0.theme.json (symlink) · agent-pane validate says more', 'theme not used: f1.theme.json (symlink) · agent-pane validate says more', '3 more themes not used'],
  );
  assert.deepEqual(themeNotices([]), []);
});

test('two valid themes load in name order', () => {
  const dir = folder();
  writeFileSync(join(dir, 'b.theme.json'), SOCRATES);
  writeFileSync(join(dir, 'a.theme.json'), RAMS);
  assert.deepEqual(user(dir).themes.map((c) => c.theme.theme_id), ['rams', 'socrates']);
});

// D169 (spec §8.4.4): the first file in name order wins within a source, and the rest are reported.
const bound = (agent: object, id = 'socrates') => JSON.stringify({ ...(JSON.parse(SOCRATES) as object), theme_id: id, agent });
const NFD_E = 'e\u0301';
const NFC_E = '\u00e9';

test('names compare NFC first, then by UTF-16 code unit, and the raw name breaks a tie', () => {
  const order = (...names: string[]) => [...names].sort(compareNames);
  assert.deepEqual(order('a', 'B'), ['B', 'a'], 'code units, not the locale');
  assert.deepEqual(order(`${NFD_E}.theme.json`, 'f.theme.json'), ['f.theme.json', `${NFD_E}.theme.json`], 'normalized: an NFD \u00e9 is still \u00e9');
  assert.deepEqual(order('\uff41', '\u{1f600}'), ['\u{1f600}', '\uff41'], 'UTF-16: a surrogate pair sorts before U+FF41');
  for (const names of [[NFC_E, NFD_E], [NFD_E, NFC_E]]) assert.deepEqual(order(...names), [NFD_E, NFC_E], 'one NFC form: the raw name decides');
  assert.equal(compareNames('x', 'x'), 0);
  assert.ok(compareNames('10-socrates.theme.json', 'socrates.theme.json') < 0, 'a prefix puts a file first');
});

test('the order of a folder\'s names sorts them, whatever order they came in, and leaves the list alone', () => {
  const given = ['socrates.theme.json', '9-x.theme.json', '10-x.theme.json', 'B.theme.json'];
  const sorted = ['10-x.theme.json', '9-x.theme.json', 'B.theme.json', 'socrates.theme.json'];
  assert.deepEqual(inNameOrder(given), sorted);
  assert.deepEqual(inNameOrder([...given].reverse()), sorted);
  assert.deepEqual(given[0], 'socrates.theme.json');
});

test('within a source the first of two themes binding one name or one profile wins, and the other is reported', () => {
  const dir = folder();
  writeFileSync(join(dir, 'b.theme.json'), bound({ name: 'scout' }, 'b'));
  writeFileSync(join(dir, '10-a.theme.json'), bound({ name: 'scout' }, 'a'));
  writeFileSync(join(dir, 'p2.theme.json'), bound({ profile: 'socrates' }, 'p2'));
  writeFileSync(join(dir, 'p1.theme.json'), bound({ profile: 'socrates' }, 'p1'));
  const got = user(dir);
  assert.deepEqual(got.themes.map((c) => c.theme.theme_id), ['a', 'b', 'p1', 'p2'], 'an overridden file stays loaded');
  assert.deepEqual(got.overridden, [
    { file: 'b.theme.json', by: '10-a.theme.json', rawFile: 'b.theme.json', rawBy: '10-a.theme.json' },
    { file: 'p2.theme.json', by: 'p1.theme.json', rawFile: 'p2.theme.json', rawBy: 'p1.theme.json' },
  ]);
});

test('a name and a profile on one value override nothing', () => {
  const dir = folder();
  writeFileSync(join(dir, 'a.theme.json'), bound({ name: 'socrates' }));
  writeFileSync(join(dir, 'b.theme.json'), bound({ profile: 'socrates' }));
  assert.deepEqual(user(dir).overridden, []);
});

test('an invalid or refused earlier file overrides nothing, so the next one wins', () => {
  const dir = folder();
  const invalid = { ...(JSON.parse(bound({ name: 'scout' })) as object), status_words: { working: 'BLOCKED' } };
  writeFileSync(join(dir, 'a.theme.json'), JSON.stringify(invalid));
  const elsewhere = folder();
  writeFileSync(join(elsewhere, 'real.theme.json'), bound({ name: 'scout' }));
  symlinkSync(join(elsewhere, 'real.theme.json'), join(dir, 'b.theme.json'));
  writeFileSync(join(dir, 'c.theme.json'), bound({ name: 'scout' }, 'c'));
  const got = user(dir);
  assert.deepEqual(got.skipped.map((s) => s.rule), ['status word', 'symlink']);
  assert.deepEqual(got.themes.map((c) => c.theme.theme_id), ['c']);
  assert.deepEqual(got.overridden, []);
});

test('three files on one key give two pairs, each naming the first', () => {
  const dir = folder();
  for (const name of ['a', 'b', 'c']) writeFileSync(join(dir, `${name}.theme.json`), bound({ name: 'scout' }));
  assert.deepEqual(user(dir).overridden, [
    { file: 'b.theme.json', by: 'a.theme.json', rawFile: 'b.theme.json', rawBy: 'a.theme.json' },
    { file: 'c.theme.json', by: 'a.theme.json', rawFile: 'c.theme.json', rawBy: 'a.theme.json' },
  ]);
});

test('65 copies of one theme load 64 and report 63 overridden', () => {
  const dir = folder();
  for (let n = 0; n <= THEME_FILES; n += 1) writeFileSync(join(dir, `t${String(n).padStart(3, '0')}.theme.json`), SOCRATES);
  const got = user(dir);
  assert.equal(got.themes.length, THEME_FILES);
  assert.equal(got.overridden.length, THEME_FILES - 1);
  assert.ok(got.overridden.every((o) => o.by === 't000.theme.json'));
  assert.deepEqual(got.skipped, [{ file: 't064.theme.json', raw: 't064.theme.json', rule: 'over 64 files' }]);
});

test('nothing is overridden across sources: each folder is its own', () => {
  const mine = folder();
  const pkg = folder();
  writeFileSync(join(mine, 'socrates.theme.json'), SOCRATES);
  writeFileSync(join(pkg, 'socrates.theme.json'), SOCRATES);
  assert.deepEqual(user(mine).overridden, []);
  assert.deepEqual(loadThemes(pkg, { source: 'shipped' }).overridden, []);
});

test('the package\'s own folder overrides nothing, so no release puts the notice on every screen', () => {
  // Read where cli.ts reads it. Since U20a-1 the folder holds the sprite studio's 57 (D326), so this binds.
  const shipped = loadThemes(fileURLToPath(new URL('themes/', root)), { source: 'shipped' });
  assert.equal(shipped.themes.length, 57, 'not vacuous: the shipped folder loads');
  assert.deepEqual(shipped.overridden, []);
  assert.deepEqual(shipped.skipped, []);
  assert.deepEqual(shipped.dropped, []);
});

test('every source\'s skips are named and its overrides counted together, skips first', () => {
  const pair = { file: 'b.theme.json', by: 'a.theme.json', rawFile: 'b.theme.json', rawBy: 'a.theme.json' };
  const mine = { themes: [], skipped: [{ file: 'x.theme.json', raw: 'x.theme.json', rule: 'symlink' as const }], overridden: [pair], dropped: [] };
  const pkg = { themes: [], skipped: [{ file: 'y.theme.json', raw: 'y.theme.json', rule: 'not JSON' as const }], overridden: [pair], dropped: [] };
  assert.deepEqual(noticesOf([mine, pkg]).map((n) => [n.kind, n.text]), [
    ['theme', 'theme not used: x.theme.json (symlink) · agent-pane validate says more'],
    ['theme', 'theme not used: y.theme.json (not JSON) · agent-pane validate says more'],
    ['overridden', '2 themes overridden'],
  ]);
  assert.deepEqual(noticesOf([]), []);
});

test('the overridden notice is a count, of kind overridden', () => {
  const pair = { file: 'b.theme.json', by: 'a.theme.json', rawFile: 'b.theme.json', rawBy: 'a.theme.json' };
  assert.deepEqual(overriddenNotices([]), []);
  assert.deepEqual(overriddenNotices([pair]), [{ kind: 'overridden', text: '1 theme overridden' }]);
  assert.deepEqual(overriddenNotices([pair, pair]), [{ kind: 'overridden', text: '2 themes overridden' }]);
});

test('a folder that is there but cannot be listed says so, as a fault ahead of the skips (D172)', () => {
  const dir = folder();
  const asFile = join(dir, 'panes');
  writeFileSync(asFile, 'a file where the folder should be');
  assert.deepEqual(user(asFile), { unreadable: 'user', themes: [], skipped: [], overridden: [], dropped: [] });
  assert.equal(loadThemes(asFile, { source: 'shipped' }).unreadable, 'shipped');
  // Missing is not unreadable: most people have no folder, and nothing is said.
  assert.equal(user(join(dir, 'missing')).unreadable, undefined);
  const skip = { file: 'x.theme.json', raw: 'x.theme.json', rule: 'symlink' as const };
  assert.deepEqual(noticesOf([{ themes: [], skipped: [skip], overridden: [], dropped: [] }, user(asFile), loadThemes(asFile, { source: 'shipped' })]).map((n) => [n.kind, n.text]), [
    ['theme', "your themes folder can't be read"],
    ['theme', "the package's themes folder can't be read"],
    ['theme', 'theme not used: x.theme.json (symlink) · agent-pane validate says more'],
  ]);
});

test('a folder without read permission is unreadable, not empty (D172)', { skip: uid === 0 ? 'root reads anything' : false }, () => {
  const dir = folder();
  writeFileSync(join(dir, 'socrates.theme.json'), SOCRATES);
  chmodSync(dir, 0o300);
  try {
    assert.equal(user(dir).unreadable, 'user');
  } finally {
    chmodSync(dir, 0o700);
  }
  assert.equal(user(dir).themes.length, 1, 'the same folder, readable again, loads');
});

test('a loaded theme is cleaned at load: stacked marks are capped at four (D125, recorder spec D229)', () => {
  const dir = folder();
  const stacked = JSON.parse(SOCRATES) as Record<string, Record<string, unknown>>;
  // Six combining acutes on one base: not hidden, so validation passes; cleaning caps the stack at four (D125).
  (stacked['display'] as Record<string, unknown>)['epigraph'] = `e${'\u0301'.repeat(6)}`;
  writeFileSync(join(dir, 'stacked.theme.json'), JSON.stringify(stacked));
  const got = checkFile(join(dir, 'stacked.theme.json'), uid);
  assert.ok('theme' in got, JSON.stringify(got));
  assert.equal(got.theme.display?.epigraph, `e${'\u0301'.repeat(4)}`);
  // A clean theme loads unchanged.
  writeFileSync(join(dir, 'ok.theme.json'), SOCRATES);
  const ok = checkFile(join(dir, 'ok.theme.json'), uid);
  assert.ok('theme' in ok);
  assert.deepEqual(ok.theme, JSON.parse(SOCRATES));
});

test('checkFile applies the load rules in order and keeps every problem for validate', () => {
  const dir = folder();
  writeFileSync(join(dir, 'ok.theme.json'), SOCRATES);
  const ok = checkFile(join(dir, 'ok.theme.json'), uid);
  assert.ok('theme' in ok && ok.theme.theme_id === 'socrates');
  writeFileSync(join(dir, 'text.theme.json'), 'not json');
  const text = checkFile(join(dir, 'text.theme.json'), uid);
  assert.ok('rule' in text && text.rule === 'not JSON' && text.problems.length === 0, JSON.stringify(text));
  // The parser's wording is the engine's: that there is one is held, not what it says.
  assert.ok(typeof text.detail === 'string' && text.detail.length > 0, JSON.stringify(text));
  const bad = JSON.parse(SOCRATES) as Record<string, unknown>;
  delete bad['theme_id'];
  (bad['display'] as Record<string, unknown>)['title'] = 'http://x.io';
  writeFileSync(join(dir, 'bad.theme.json'), JSON.stringify(bad));
  const got = checkFile(join(dir, 'bad.theme.json'), uid);
  assert.ok('rule' in got);
  assert.equal(got.rule, 'schema', 'the first problem names the rule');
  assert.deepEqual([...new Set(got.problems.map((p) => p.rule))].sort(), ['data-only', 'schema']);
  assert.deepEqual(checkFile(join(dir, 'ok.theme.json'), uid + 1), { rule: 'not yours', problems: [] });
});
