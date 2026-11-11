// Loading themes (§8.4.2, U18): what loads, what is refused and named, and that a theme a person made
// reaches a pane.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { loadThemes, THEME_BYTES, THEME_FILES, themeNotices, type Skip } from '../src/themes.js';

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

test('no folder loads nothing and says nothing', () => {
  assert.deepEqual(user(join(folder(), 'missing')), { themes: [], skipped: [] });
});

test('a symlinked theme is refused and a notice names it (U18 exit)', () => {
  const dir = folder();
  const elsewhere = folder();
  writeFileSync(join(elsewhere, 'real.theme.json'), SOCRATES);
  symlinkSync(join(elsewhere, 'real.theme.json'), join(dir, 'linked.theme.json'));
  const got = user(dir);
  assert.deepEqual(got.themes, []);
  assert.equal(rule(got.skipped, 'linked.theme.json'), 'symlink');
  assert.deepEqual(themeNotices(got.skipped), [{ kind: 'theme', text: 'theme skipped: linked.theme.json (symlink)' }]);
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
  assert.deepEqual(got.skipped, [{ file: 'over.theme.json', rule: 'over 256 KiB' }]);
});

test('64 files are read and the 65th is refused', () => {
  const dir = folder();
  for (let n = 0; n <= THEME_FILES; n += 1) writeFileSync(join(dir, `t${String(n).padStart(3, '0')}.theme.json`), SOCRATES);
  const got = user(dir);
  assert.equal(got.themes.length, THEME_FILES);
  assert.deepEqual(got.skipped, [{ file: 't064.theme.json', rule: 'over 64 files' }]);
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
  const skip = (n: number): Skip[] => Array.from({ length: n }, (_, i) => ({ file: `f${i}.theme.json`, rule: 'symlink' }));
  assert.equal(themeNotices(skip(3)).length, 3);
  assert.deepEqual(
    themeNotices(skip(5)).map((n) => n.text),
    ['theme skipped: f0.theme.json (symlink)', 'theme skipped: f1.theme.json (symlink)', '3 more themes skipped'],
  );
  assert.deepEqual(themeNotices([]), []);
});

test('two valid themes load in name order', () => {
  const dir = folder();
  writeFileSync(join(dir, 'b.theme.json'), SOCRATES);
  writeFileSync(join(dir, 'a.theme.json'), RAMS);
  assert.deepEqual(user(dir).themes.map((c) => c.theme.theme_id), ['rams', 'socrates']);
});
