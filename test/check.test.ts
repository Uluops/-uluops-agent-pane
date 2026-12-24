// `agent-pane validate <file>` (spec §8.4.4, D169): the load rules on one file, then, in a folder
// `follow` reads, what it overrides and what overrides it. Folders are compared by real path.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { colourOf, FLOOR } from '@uluops/agent-pane-theme/colour';
import { checkTheme, loadedTheme, paletteLines, previewRefused, toneProblems, type Folders } from '../src/check.js';
import { STATE_STYLE, type Style } from '../src/style.js';
import type { Theme } from '../src/resolve.js';
import { starterTheme } from '../src/init.js';

const uid = process.getuid?.() ?? 0;
const dir = () => realpathSync(tempDir('agent-pane-check-'));
const json = (value: unknown) => JSON.stringify(value);
const byProfile = (name: string) => ({ ...starterTheme(name), agent: { profile: name } });
const ESC = String.fromCharCode(27);
/** D292: the rung line a starter theme for a name `profiles.json` doesn't list prints under `loads`. */
const own = (name: string) => `  binds by name: ${name} (not in the shipped profiles: your own agent, or a misspelled one)`;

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
  assert.deepEqual(report.lines, ['scout.theme.json: loads', own('scout'), 'not in ~/.uluops/panes, so it is checked but not used']);
});

test('in a folder, a file names what it overrides and what overrides it (D169)', () => {
  const { folders, user } = setup();
  for (const file of ['10-scout.theme.json', 'scout.theme.json', 'zz-scout.theme.json']) writeFileSync(join(user, file), json(starterTheme('scout')));
  assert.deepEqual(checkTheme(join(user, '10-scout.theme.json'), folders).lines, [
    '10-scout.theme.json: loads',
    own('scout'),
    'in your themes folder',
    '  overrides scout.theme.json',
    '  overrides zz-scout.theme.json',
  ]);
  const later = checkTheme(join(user, 'scout.theme.json'), folders);
  assert.equal(later.loads, true, 'an overridden file still loads');
  assert.deepEqual(later.lines.slice(1), [own('scout'), 'in your themes folder', '  overridden by 10-scout.theme.json']);
});

test('a name and a profile on one value name nothing; neither does a file alone on its key', () => {
  const { folders, user } = setup();
  writeFileSync(join(user, 'a.theme.json'), json(starterTheme('socrates')));
  writeFileSync(join(user, 'b.theme.json'), json(byProfile('socrates')));
  assert.deepEqual(checkTheme(join(user, 'b.theme.json'), folders).lines, ['b.theme.json: loads', '  binds by profile: socrates (2 agents in the shipped profiles)', 'in your themes folder']);
});

test('an invalid file is reported with every problem, and overrides nothing', () => {
  const { folders, user } = setup();
  writeFileSync(join(user, '10-scout.theme.json'), json({ ...starterTheme('scout'), display: { title: 'http://x.io' } }));
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  const bad = checkTheme(join(user, '10-scout.theme.json'), folders);
  assert.equal(bad.loads, false);
  assert.deepEqual(bad.lines, ['10-scout.theme.json: does not load (data-only)', '  data-only: /display/title reads as a URL, script or control character', 'in your themes folder']);
  assert.deepEqual(checkTheme(join(user, 'scout.theme.json'), folders).lines.slice(1), [own('scout'), 'in your themes folder'], 'the next file on the key is not overridden');
});

test('a symlinked folder counts as itself (D91)', () => {
  const { folders, user, away } = setup();
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  symlinkSync(user, join(away, 'link'));
  assert.equal(checkTheme(join(away, 'link', 'scout.theme.json'), folders).lines[2], 'in your themes folder');
});

test("the package's folder needs no ownership; the person's does", () => {
  const { user, shipped } = setup();
  const folders = { user, shipped, uid: uid + 1 };
  writeFileSync(join(shipped, 'scout.theme.json'), json(starterTheme('scout')));
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  assert.deepEqual(checkTheme(join(shipped, 'scout.theme.json'), folders).lines, ['scout.theme.json: loads', own('scout'), "in the package's themes folder"]);
  assert.equal(checkTheme(join(user, 'scout.theme.json'), folders).lines[0], 'scout.theme.json: does not load (not yours)');
});

test('the 65th file in name order is not loaded, however valid', () => {
  const { folders, user } = setup();
  for (let n = 0; n < 65; n += 1) writeFileSync(join(user, `${String(n).padStart(2, '0')}.theme.json`), json(starterTheme(`a${n}`)));
  const last = checkTheme(join(user, '64.theme.json'), folders);
  assert.equal(last.loads, false);
  assert.deepEqual(last.lines, ['64.theme.json: valid, but not loaded', own('a64'), 'in your themes folder', '  not loaded: past the first 64 files in name order']);
  assert.equal(checkTheme(join(user, '63.theme.json'), folders).loads, true);
});

test('a file in the folder without the suffix is never read there', () => {
  const { folders, user } = setup();
  writeFileSync(join(user, 'scout.json'), json(starterTheme('scout')));
  const report = checkTheme(join(user, 'scout.json'), folders);
  assert.equal(report.loads, false);
  assert.equal(report.lines[0], 'scout.json: valid, but not loaded', 'not `loads` over a line that says it does not (PC-7)');
  assert.equal(report.lines[2], 'in your themes folder, but only *.theme.json files load there; rename it to end in .theme.json');
});

test('a folder that cannot be listed is said once; the file is still checked, and does not load (F7)', { skip: uid === 0 ? 'root reads anything' : false }, () => {
  const { folders, user } = setup();
  writeFileSync(join(user, 'scout.theme.json'), json(starterTheme('scout')));
  writeFileSync(join(user, 'bad.theme.json'), '{}');
  chmodSync(user, 0o300);
  try {
    const report = checkTheme(join(user, 'scout.theme.json'), folders);
    assert.deepEqual(report.lines, ['scout.theme.json: valid, but not loaded', own('scout'), "in your themes folder, which can't be read, so follow loads nothing from it"]);
    assert.equal(report.loads, false, 'follow loads nothing from it, so neither does validate (D172)');
    assert.equal(report.reason, "scout.theme.json: in your themes folder, which can't be read, so follow loads nothing from it");
    const bad = checkTheme(join(user, 'bad.theme.json'), folders);
    assert.equal(bad.lines[0], 'bad.theme.json: does not load (schema)', 'the file is still checked');
    assert.equal(bad.reason, 'bad.theme.json: does not load (schema)', 'its own fault comes first');
  } finally {
    chmodSync(user, 0o700);
  }
});

test('a missing file says so; a flood of problems is counted past forty', () => {
  const { folders, away } = setup();
  assert.deepEqual(checkTheme(join(away, 'none.theme.json'), folders), {
    loads: false,
    lines: ['none.theme.json: no such file'],
    checked: undefined,
    reason: 'none.theme.json: no such file',
  });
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

test('relations are matched on the names as listed, not as printed: two names that clean alike stay two', () => {
  const { folders, user } = setup();
  const [zwsp, zwnj] = [String.fromCharCode(0x200b), String.fromCharCode(0x200c)];
  const [first, second] = [`a${zwsp}.theme.json`, `a${zwnj}.theme.json`];
  for (const file of [first, second]) writeFileSync(join(user, file), json(starterTheme('scout')));
  const winner = checkTheme(join(user, first), folders).lines;
  assert.equal(winner.filter((l) => l.startsWith('  overrides ')).length, 1, winner.join('\n'));
  assert.ok(!winner.some((l) => l.startsWith('  overridden by ')), 'the winner is not overridden by its own look-alike');
  const loser = checkTheme(join(user, second), folders).lines;
  assert.equal(loser.filter((l) => l.startsWith('  overridden by ')).length, 1, loser.join('\n'));
  assert.ok(!loser.some((l) => l.startsWith('  overrides ')));
});

test('a long name that loads is not taken for the 65th file it shares 128 characters with', () => {
  const { folders, user } = setup();
  const long = 'b'.repeat(130);
  for (let i = 0; i <= 64; i++) writeFileSync(join(user, `${long}${String(i).padStart(2, '0')}.theme.json`), json(byProfile(`p${i}`)));
  const report = checkTheme(join(user, `${long}00.theme.json`), folders);
  assert.equal(report.loads, true, report.lines.join('\n'));
  assert.ok(!report.lines.some((l) => l.includes('past the first 64')));
  assert.equal(checkTheme(join(user, `${long}64.theme.json`), folders).loads, false, 'the 65th is still past the cap');
});

test('a file that is not JSON says what stopped it: empty, not UTF-8, or where the parser stopped', () => {
  const { folders, away } = setup();
  const cases: Array<[string, string | Buffer, RegExp]> = [
    ['empty.theme.json', '', /^  the file is empty$/],
    ['latin.theme.json', Buffer.from([0x7b, 0xff, 0x7d]), /^  not UTF-8$/],
    ['cut.theme.json', '{"spec": ', /^  \S/],
  ];
  for (const [file, bytes, detail] of cases) {
    writeFileSync(join(away, file), bytes);
    const report = checkTheme(join(away, file), folders);
    assert.equal(report.loads, false);
    assert.equal(report.lines[0], `${file}: does not load (not JSON)`);
    assert.match(report.lines[1] ?? '', detail, `${file}: ${report.lines.join(' | ')}`);
  }
  // The parser's message can quote the file: it is cleaned like everything else from it (§7.4).
  writeFileSync(join(away, 'esc.theme.json'), `x${ESC}[31m`);
  assert.ok(!checkTheme(join(away, 'esc.theme.json'), folders).lines.join('\n').includes(ESC));
});

test('a file under a folder that cannot be searched is not called missing', { skip: uid === 0 ? 'root reads anything' : false }, () => {
  const { folders, away } = setup();
  const shut = join(away, 'shut');
  mkdirSync(shut);
  writeFileSync(join(shut, 'x.theme.json'), json(starterTheme('scout')));
  chmodSync(shut, 0o000);
  try {
    const report = checkTheme(join(shut, 'x.theme.json'), folders);
    assert.deepEqual(report.lines, ["x.theme.json: can't be read"]);
    assert.equal(report.loads, false);
  } finally {
    chmodSync(shut, 0o700);
  }
  assert.deepEqual(checkTheme(join(away, 'gone.theme.json'), folders).lines, ['gone.theme.json: no such file']);
});

test('every way a file fails to load carries the reason preview refuses with', () => {
  const { folders, user, away } = setup();
  writeFileSync(join(user, 'demo.json'), json(starterTheme('demo')));
  assert.equal(checkTheme(join(user, 'demo.json'), folders).reason, 'demo.json: in your themes folder, but only *.theme.json files load there; rename it to end in .theme.json');
  writeFileSync(join(away, 'bad.theme.json'), '{}');
  assert.equal(checkTheme(join(away, 'bad.theme.json'), folders).reason, 'bad.theme.json: does not load (schema)');
  assert.equal(checkTheme(join(away, 'none.theme.json'), folders).reason, 'none.theme.json: no such file');
  writeFileSync(join(away, 'ok.theme.json'), json(starterTheme('ok')));
  assert.equal(checkTheme(join(away, 'ok.theme.json'), folders).reason, undefined);
  // PC-7: `preview` sends the person to `validate` only when that says more than the reason does.
  assert.equal(previewRefused(checkTheme(join(away, 'bad.theme.json'), folders)), 'bad.theme.json: does not load (schema); agent-pane validate says why');
  assert.equal(previewRefused(checkTheme(join(away, 'none.theme.json'), folders)), 'none.theme.json: no such file');
  assert.equal(previewRefused(checkTheme(join(user, 'demo.json'), folders)), 'demo.json: in your themes folder, but only *.theme.json files load there; rename it to end in .theme.json');
});

test('preview draws only what would load: a valid file its folder refuses is not drawn (D170)', () => {
  const { folders, user, away } = setup();
  writeFileSync(join(user, 'demo.json'), json(starterTheme('demo')));
  assert.equal(loadedTheme(checkTheme(join(user, 'demo.json'), folders)), undefined, 'no suffix in a themes folder');
  for (let i = 0; i <= 64; i++) writeFileSync(join(user, `t${String(i).padStart(3, '0')}.theme.json`), json(byProfile(`p${i}`)));
  assert.equal(loadedTheme(checkTheme(join(user, 't064.theme.json'), folders)), undefined, 'past the cap');
  assert.equal(loadedTheme(checkTheme(join(user, 't000.theme.json'), folders))?.theme_id, 'p0');
  writeFileSync(join(away, 'bad.theme.json'), '{}');
  assert.equal(loadedTheme(checkTheme(join(away, 'bad.theme.json'), folders)), undefined, 'invalid');
});

// F6 (run #16): where the file system ignores case (APFS, NTFS by default), a folder or file reached by
// another case is the same one. Where it doesn't, the other spelling is another path, so there is nothing to test.
const foldsCase = (() => {
  const probe = dir();
  writeFileSync(join(probe, 'Case'), '');
  return existsSync(join(probe, 'case'));
})();

test('a themes folder reached in another case is that folder', { skip: foldsCase ? false : 'this file system keeps case' }, () => {
  const { folders, user } = setup();
  for (const file of ['10-scout.theme.json', 'scout.theme.json']) writeFileSync(join(user, file), json(starterTheme('scout')));
  const shouted = join(dirname(user), basename(user).toUpperCase(), 'scout.theme.json');
  assert.deepEqual(checkTheme(shouted, folders).lines, ['scout.theme.json: loads', own('scout'), 'in your themes folder', '  overridden by 10-scout.theme.json']);
});

test('a file named in another case goes by the name its folder lists', { skip: foldsCase ? false : 'this file system keeps case' }, () => {
  const { folders, user } = setup();
  for (const file of ['10-scout.theme.json', 'scout.theme.json']) writeFileSync(join(user, file), json(starterTheme('scout')));
  assert.deepEqual(checkTheme(join(user, 'SCOUT.THEME.JSON'), folders).lines, ['SCOUT.THEME.JSON: loads', own('scout'), 'in your themes folder', '  overridden by 10-scout.theme.json']);
  for (let i = 0; i <= 64; i++) writeFileSync(join(user, `t${String(i).padStart(3, '0')}.theme.json`), json(byProfile(`p${i}`)));
  assert.equal(checkTheme(join(user, 'T064.theme.json'), folders).loads, false, 'the cap finds it under its listed name too');
});

// Recorder spec §7.4 (D243, D261): what the palette leaves undrawn, under `loads`. Imported, not spawned,
// so the mutant runner's copy reaches it (the CLI's tests run `dist`, which mutants don't touch).
const fixture = (name: string) => readFileSync(new URL(`../../test/fixtures/${name}.theme.json`, import.meta.url), 'utf8');

test('a dropped accent and a light ground are named under loads, with the basis of each ratio (D243, D261)', () => {
  const { folders, away } = setup();
  writeFileSync(join(away, 'confucius.theme.json'), fixture('confucius'));
  const report = checkTheme(join(away, 'confucius.theme.json'), folders);
  assert.equal(report.loads, true, 'neither is a refusal');
  assert.deepEqual(report.lines, [
    'confucius.theme.json: loads',
    "  accent: dropped on the terminal at truecolor, ansi16 (2.61:1, 1.77:1 on xterm's defaults; needs 3.0:1 on #1e1e1e)",
    "  ground: light (luminance 0.79, over 0.4), so the pane is drawn in the terminal's own colours; ground, ink and muted not used",
    '  binds by profile: confucius (4 agents in the shipped profiles)',
    'not in ~/.uluops/panes, so it is checked but not used',
  ]);
  const rams = JSON.parse(fixture('rams')) as Theme;
  assert.deepEqual(paletteLines(rams), [
    "  accent: dropped on the terminal at ansi16 (2.85:1 on xterm's defaults; needs 3.0:1 on #1e1e1e)",
    "  ground: light (luminance 0.80, over 0.4), so the pane is drawn in the terminal's own colours; ground, ink and muted not used",
  ]);
  // A dark theme keeping its accent everywhere prints neither; an archetype, with no palette, neither.
  assert.deepEqual(paletteLines(JSON.parse(fixture('socrates')) as Theme), []);
  assert.deepEqual(paletteLines({ theme_id: 'archetype', sprite: { glyph: 'o' } }), []);
});

test('U20b: an icon painting accent and ink is told its edge is lost where the accent drops (D243, D331)', () => {
  const rams = JSON.parse(fixture('rams')) as Theme;
  const sprite = rams.sprite as Record<string, unknown>;
  const icon = (row: string) => ({ ...rams, sprite: { ...sprite, icon: Array.from({ length: 24 }, () => row) } }) as Theme;
  const accent = "  accent: dropped on the terminal at ansi16 (2.85:1 on xterm's defaults; needs 3.0:1 on #1e1e1e)";
  assert.deepEqual(paletteLines(icon('ai'.repeat(12))).slice(0, 2), [accent, '  icon: its accent and ink cells draw alike at ansi16, where the accent is dropped']);
  // One of the two roles alone, or no drop, says nothing about the icon.
  assert.ok(!paletteLines(icon('a.'.repeat(12))).some((l) => l.startsWith('  icon:')), 'accent alone');
  assert.ok(!paletteLines(icon('im'.repeat(12))).some((l) => l.startsWith('  icon:')), 'no accent');
  const socrates = JSON.parse(fixture('socrates')) as Theme;
  assert.deepEqual(paletteLines({ ...socrates, sprite: { ...(socrates.sprite as Record<string, unknown>), icon: Array.from({ length: 24 }, () => 'ai'.repeat(12)) } } as Theme), [], 'the accent kept');
});

// `toneProblems`, moved here from `validate.ts` when the validator moved to `@uluops/agent-pane-theme` (D336): it
// reads the pane's own state table, never a theme. Its sibling `xterm256`/`contrast` assertions went to the
// package's `colour.test.ts`.

/** Runs `toneProblems` with one tone of the state table replaced, then puts it back. */
function withTone(tone: keyof typeof STATE_STYLE, style: Style): ReturnType<typeof toneProblems> {
  const table = STATE_STYLE as Record<string, Style>;
  const kept = table[tone] as Style;
  table[tone] = style;
  try {
    return toneProblems();
  } finally {
    table[tone] = kept;
  }
}

test('the state table clears the ink floor at every depth', () => {
  assert.deepEqual(toneProblems(), []);
  assert.equal(Object.keys(STATE_STYLE).length, 4);
});

test('the check can fail: a dim tone is a legibility problem at each depth it misses, named against FLOOR.ink', () => {
  const grey = { truecolor: '#777777', ansi256: 243, ansi16: 'bright_black' } as const;
  const dark = { truecolor: '#555555', ansi256: 240, ansi16: 'bright_black' } as const;
  const problems = withTone('neutral', { fg: grey, bg: dark });
  assert.deepEqual(problems.map((p) => [p.rule, p.at]), [['legibility', 'tone/neutral'], ['legibility', 'tone/neutral'], ['legibility', 'tone/neutral']]);
  assert.match(problems[0]?.detail ?? '', new RegExp(`needs ${FLOOR.ink}:1$`));
  assert.deepEqual(toneProblems(), [], 'the table is put back');
});

test('the floor is the ink floor, not the accent one: a tone at 3.4:1 to 3.6:1 is a problem at the two depths under 4.5:1', () => {
  const fg = { truecolor: '#999999', ansi16: 'white' } as const;
  const bg = { truecolor: '#444444', ansi16: 'black' } as const;
  const problems = withTone('neutral', { fg: colourOf(fg), bg: colourOf(bg) });
  assert.deepEqual(problems.map((p) => p.detail.replace(/^[\d.]+:1 /, '')), ['at truecolor, needs 4.5:1', 'at ansi256, needs 4.5:1']);
});

test('a tone whose colour is not #rrggbb is a problem, not a pass (D341: bad colour reads as NaN)', () => {
  const bad = { truecolor: 'white', ansi256: 999, ansi16: 'white' } as const;
  const problems = withTone('alert', { ...STATE_STYLE.alert, fg: bad });
  assert.ok(problems.length > 0);
  assert.ok(problems.every((p) => p.at === 'tone/alert' && /^NaN:1 at /.test(p.detail)), JSON.stringify(problems));
});
