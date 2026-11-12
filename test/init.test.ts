// `agent-pane init theme <name>` (D171): a starter that loads as written, bound to the agent `<name>`,
// created without overwriting or following a link.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { INIT_NAME_MAX, initName, initTheme, starterTheme } from '../src/init.js';
import { loadThemes } from '../src/themes.js';
import { validateTheme } from '../src/validate.js';

const uid = process.getuid?.() ?? 0;
const home = () => realpathSync(tempDir('agent-pane-init-'));
const NAMES = ['scout', 'a', '9', 'x'.repeat(INIT_NAME_MAX), 'a-b_c', '0-up'];

test('the starter validates as written, for any name init takes', () => {
  for (const name of NAMES) assert.deepEqual(validateTheme(starterTheme(name)), [], name);
});

test('the starter binds the agent by name and names itself after it (D171)', () => {
  const theme = starterTheme('x'.repeat(INIT_NAME_MAX));
  assert.deepEqual(theme['agent'], { name: 'x'.repeat(INIT_NAME_MAX) });
  assert.equal(theme['theme_id'], 'x'.repeat(INIT_NAME_MAX));
  assert.equal((theme['display'] as { title: string }).title, 'x'.repeat(32), 'the title is cut to the schema\'s 32');
  assert.equal((starterTheme('9lives')['sprite'] as { glyph: string }).glyph, '9');
});

test('a name must fit both patterns: lower case, digits, _ and -, at most 64', () => {
  for (const name of NAMES) assert.ok(initName(name), name);
  for (const name of ['', '../x', 'a/b', 'Scout', 'a.b', 'a:b', '-a', '_a', 'a b', 'x'.repeat(INIT_NAME_MAX + 1), 'café']) assert.ok(!initName(name), name);
});

test('init writes the starter 0600 into a folder it makes 0700, and it loads there', () => {
  const panes = join(home(), '.uluops', 'panes');
  assert.equal(initTheme(panes, 'scout'), 'written');
  assert.equal(statSync(panes).mode & 0o777, 0o700);
  assert.equal(statSync(join(panes, 'scout.theme.json')).mode & 0o777, 0o600);
  const loaded = loadThemes(panes, { source: 'user', uid });
  assert.deepEqual(loaded.skipped, []);
  assert.deepEqual(loaded.themes.map((c) => c.theme.agent), [{ name: 'scout' }]);
});

test('init never overwrites, and never follows a link, live or dangling', () => {
  const dir = home();
  assert.equal(initTheme(dir, 'scout'), 'written');
  writeFileSync(join(dir, 'scout.theme.json'), 'mine');
  assert.equal(initTheme(dir, 'scout'), 'exists');
  assert.equal(readFileSync(join(dir, 'scout.theme.json'), 'utf8'), 'mine');
  const elsewhere = join(home(), 'target.json');
  writeFileSync(elsewhere, 'theirs');
  symlinkSync(elsewhere, join(dir, 'live.theme.json'));
  assert.equal(initTheme(dir, 'live'), 'exists');
  assert.equal(readFileSync(elsewhere, 'utf8'), 'theirs');
  const nowhere = join(home(), 'nowhere.json');
  symlinkSync(nowhere, join(dir, 'dangling.theme.json'));
  assert.equal(initTheme(dir, 'dangling'), 'exists');
  assert.ok(!existsSync(nowhere), 'nothing was created through the link');
});

test('a bad name touches nothing; a folder that is a file is unwritable', () => {
  const dir = home();
  const panes = join(dir, 'panes');
  assert.equal(initTheme(panes, '../x'), 'bad_name');
  assert.ok(!existsSync(panes), 'no folder was made for a refused name');
  assert.ok(!existsSync(join(dir, 'x.theme.json')));
  writeFileSync(panes, 'a file');
  assert.equal(initTheme(panes, 'scout'), 'unwritable');
  mkdirSync(join(dir, 'ok'));
  assert.equal(initTheme(join(dir, 'ok'), 'scout'), 'written', 'an existing folder is used as it is');
});
