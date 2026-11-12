// `agent-pane validate <file>` (spec §8.4.4, D169): the load rules on one file, then, in a folder
// `follow` reads, what it overrides and what overrides it. Folders are compared by real path.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { checkTheme, type Folders } from '../src/check.js';
import { starterTheme } from '../src/init.js';

const uid = process.getuid?.() ?? 0;
const dir = () => realpathSync(tempDir('agent-pane-check-'));
const json = (value: unknown) => JSON.stringify(value);
const byProfile = (name: string) => ({ ...starterTheme(name), agent: { profile: name } });
const ESC = String.fromCharCode(27);

function setup(): { readonly folders: Folders; readonly user: string; readonly shipped: string; readonly away: string } {
  const user = dir();
  const shipped = dir();
  return { folders: { user, shipped, uid }, user, shipped, away: dir() };
}

test('a file outside every folder follow reads is checked alone', () => {
  const { folders, away } = setup();
  writeFileSync(join(away, 'scout.theme.json'), json(starterTheme('scout')));
  const report = checkTheme(join(away, 'scout.theme.json'), folders);
  assert.equal(report.loads, true);
  assert.deepEqual(report.lines, ['scout.theme.json: loads', 'not in a folder follow reads; checked alone']);
});

test('in a folder, a file names what it overrides and what overrides it (D169)', () => {
  const { folders, user } = setup();
  for (const file of ['10-scout.theme.json', 'scout.theme.json', 'zz-scout.theme.json']) writeFileSync(join(user, file), json(starterTheme('scout')));
  assert.deepEqual(checkTheme(join(user, '10-scout.theme.json'), folders).lines, [
    '10-scout.theme.json: loads',
    'in your themes folder',
    '  overrides scout.theme.json',
    '  overrides zz-scout.theme.json',
  ]);
  const later = checkTheme(join(user, 'scout.theme.json'), folders);
  assert.equal(later.loads, true, 'an overridden file still loads');
  assert.deepEqual(later.lines.slice(1), ['in your themes folder', '  overridden by 10-scout.theme.json']);
});

test('a name and a profile on one value name nothing; neither does a file alone on its key', () => {
  const { folders, user } = setup();
  writeFileSync(join(user, 'a.theme.json'), json(starterTheme('socrates')));
  writeFileSync(join(user, 'b.theme.json'), json(byProfile('socrates')));
  assert.deepEqual(checkTheme(join(user, 'b.theme.json'), folders).lines, ['b.theme.json: loads', 'in your themes folder']);
});

test('an invalid file is reported with every problem, and overrides nothing', () => {
  const { folders, user } = setup();
  writeFileSync(join(user, '10-scout.theme.json'), json({ ...starterTheme('scout'), display: { title: 'http://x.io' } }));
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  const bad = checkTheme(join(user, '10-scout.theme.json'), folders);
  assert.equal(bad.loads, false);
  assert.deepEqual(bad.lines, ['10-scout.theme.json: does not load (data-only)', '  data-only: /display/title reads as a URL, script or control character', 'in your themes folder']);
  assert.deepEqual(checkTheme(join(user, 'scout.theme.json'), folders).lines.slice(1), ['in your themes folder'], 'the next file on the key is not overridden');
});

test('a symlinked folder counts as itself (D91)', () => {
  const { folders, user, away } = setup();
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  symlinkSync(user, join(away, 'link'));
  assert.equal(checkTheme(join(away, 'link', 'scout.theme.json'), folders).lines[1], 'in your themes folder');
});

test("the package's folder needs no ownership; the person's does", () => {
  const { user, shipped } = setup();
  const folders = { user, shipped, uid: uid + 1 };
  writeFileSync(join(shipped, 'scout.theme.json'), json(starterTheme('scout')));
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  assert.deepEqual(checkTheme(join(shipped, 'scout.theme.json'), folders).lines, ['scout.theme.json: loads', "in the package's themes folder"]);
  assert.equal(checkTheme(join(user, 'scout.theme.json'), folders).lines[0], 'scout.theme.json: does not load (not yours)');
});

test('the 65th file in name order is not loaded, however valid', () => {
  const { folders, user } = setup();
  for (let n = 0; n < 65; n += 1) writeFileSync(join(user, `${String(n).padStart(2, '0')}.theme.json`), json(starterTheme(`a${n}`)));
  const last = checkTheme(join(user, '64.theme.json'), folders);
  assert.equal(last.loads, false);
  assert.deepEqual(last.lines, ['64.theme.json: loads', 'in your themes folder', '  not loaded: past the first 64 files in name order']);
  assert.equal(checkTheme(join(user, '63.theme.json'), folders).loads, true);
});

test('a file in the folder without the suffix is never read there', () => {
  const { folders, user } = setup();
  writeFileSync(join(user, 'scout.json'), json(starterTheme('scout')));
  const report = checkTheme(join(user, 'scout.json'), folders);
  assert.equal(report.loads, false);
  assert.equal(report.lines[1], 'in your themes folder, but only *.theme.json files load there');
});

test('a folder that cannot be listed is said once, and the file is still checked', { skip: uid === 0 ? 'root reads anything' : false }, () => {
  const { folders, user } = setup();
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  chmodSync(user, 0o300);
  try {
    assert.deepEqual(checkTheme(join(user, 'scout.theme.json'), folders).lines, ['scout.theme.json: loads', "in your themes folder, which can't be read; checked alone"]);
  } finally {
    chmodSync(user, 0o700);
  }
});

test('a missing file says so; a flood of problems is counted past forty', () => {
  const { folders, away } = setup();
  assert.deepEqual(checkTheme(join(away, 'none.theme.json'), folders), { loads: false, lines: ['none.theme.json: no such file'], checked: undefined });
  const flood: Record<string, number> = {};
  for (let n = 0; n < 50; n += 1) flood[`k${n}`] = n;
  writeFileSync(join(away, 'flood.theme.json'), json({ ...starterTheme('scout'), ...flood }));
  const lines = checkTheme(join(away, 'flood.theme.json'), folders).lines;
  assert.equal(lines.filter((line) => line.startsWith('  schema:')).length, 40);
  assert.ok(lines.includes('  and 10 more'), lines.join('\n'));
});

test('a name or key from the file is cleaned before it is printed (§7.4)', () => {
  const { folders, away } = setup();
  const name = `x${ESC}[31m.theme.json`;
  writeFileSync(join(away, name), `{"${'\\'}u001b[2J": 1}`);
  const text = checkTheme(join(away, name), folders).lines.join('\n');
  assert.ok(!text.includes(ESC), JSON.stringify(text));
  assert.ok(text.includes('does not load (schema)'), text);
});

test('a folder can hold a folder named like a theme; it is refused, never read as one', () => {
  const { folders, user } = setup();
  mkdirSync(join(user, 'dir.theme.json'));
  assert.equal(checkTheme(join(user, 'dir.theme.json'), folders).lines[0], 'dir.theme.json: does not load (not a file)');
});
