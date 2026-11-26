// The open pane's regions (recorder spec §7.6, P-d2b; e9's regions half): captions, the finding and action
// marks, the meter's bar and the legend's blocks, and the closing take the accent; unit words and the report
// rule's dashes and `·` are muted (D253, D254); counts, the task, `reported`, `ready`, `pending`, a finding's
// title, the verdict, the report rule's size, store and id, and a standalone `—` take nothing (D258). The
// recorder stays uncoloured (D260). Fixtures: the open pane live and done, under and over `BAR_BESIDE`;
// a `focus` pane under `H_FLOOR`; `standard`; a tile; the stacked card under `CARD_FLOOR`; and the card at
// and over `CARD_FLOOR` (P-d2c): its head, meter row, findings row, tally and outcome.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type Layout, type ReportNode, type TokenNode } from '../src/apply_layout.js';
import { cells } from '../src/cells.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, lookOf } from '../src/frame.js';
import { BAR_BESIDE, CARD_FLOOR, COLUMN_AT, H_FLOOR, reportPart } from '../src/open_pane.js';
import { paintStyled, type Surface } from '../src/paint.js';
import { legendLines } from '../src/regions.js';
import type { PaneView } from '../src/project.js';
import type { Theme } from '../src/resolve.js';
import { paletteOf, styleOf, type CellMark, type Palette, type StyledLine } from '../src/style.js';
import { ARCHETYPES } from '../src/tty.js';
import { all, events, find, HEALTH, letters, roles, STATUS, T0 } from './roles.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const socrates = json<Theme>('socrates.theme.json');
const sample = json<PaneView>('sample.view.json');
const live: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null } };
const LIFE = { start: 0, end: 641_000, live: true, held: true };
const look = lookOf(socrates);

function lines(tier: string, width: number, v: PaneView = live, more: Partial<Surface> = {}): StyledLine[] {
  return paintStyled(applyLayout(layout, v, socrates, { tier, ordinal: 3 }), { width, rows: 60, life: LIFE, ...more }, look);
}

test('e9: the open pane live, under BAR_BESIDE: the counts row, the action, the tally, the meter row and the live states', () => {
  const width = COLUMN_AT + BAR_BESIDE - 2;
  const ls = lines('focus', width);
  const counts = find(ls, 'QUESTIONS ASKED');
  assert.equal(roles(counts, 'QUESTIONS ASKED'), all('a', 'QUESTIONS ASKED'), 'the activity caption');
  assert.equal(roles(counts, '11 tools'), '...mmmmm', '`tools` is a unit word; the count is ink');
  assert.equal(roles(counts, '4.2s waited'), '.....mmmmmm');
  assert.equal(roles(counts, 'TEXTS EXAMINED 6'), `${all('a', 'TEXTS EXAMINED')}..`, 'the files caption; its count ink');
  const row = 'QUESTIONS ASKED 11 tools  4.2s waited   TEXTS EXAMINED 6';
  assert.equal(roles(counts, row), `${all('a', 'QUESTIONS ASKED')}....mmmmm.......mmmmmm...${all('a', 'TEXTS EXAMINED')}..`, 'the whole row, its gaps included');
  assert.equal(roles(find(ls, '› Read'), '› Read src/auth/session.ts'), `a${all('.', ' Read src/auth/session.ts')}`, 'the action mark (D245)');
  assert.equal(roles(find(ls, 'written'), '5 read · 1 written · +41 bash'), '..mmmm.....mmmmmmm.......mmmm', 'the tally: kinds muted; counts, `+` and `·` ink');
  const meter = find(ls, 'cache read');
  assert.equal(roles(meter, 'TOKENS 51.0k'), 'aaaaaa......', 'the meter caption; the total ink');
  assert.equal(roles(meter, 'cache read 93%'), `${all('m', 'cache read')}....`);
  const states = find(ls, 'reported');
  assert.equal(roles(states, 'OBJECTIONS 2 reported'), `${all('a', 'OBJECTIONS')}${all('.', ' 2 reported')}`, '`reported` is the trust mark, ink (D253)');
  assert.equal(roles(states, 'THE DIALOGUE ready'), `${all('a', 'THE DIALOGUE')}${all('.', ' ready')}`);
  const bar = find(ls, '▓▓▓');
  assert.equal(letters(bar as StyledLine), all('a', (bar as StyledLine).text), 'the bar (D237)');
  assert.equal(roles(find(ls, 'cache write'), '▓ cache write 41.2k'), `a.${all('m', 'cache write')}......`, 'a legend part: block accent, name muted, count ink');
  assert.equal(roles(find(ls, '∘ search'), '· read  ∘ search  ▪ edit'), '..mmmm....mmmmmm....mmmm', 'the ledger key: marks ink, words muted');
  assert.equal(roles(find(ls, 'session.ts  ··▪'), 'src/auth/session.ts  ··▪'), all('.', 'src/auth/session.ts  ··▪'), 'a path and its tape are data');
});

test('e9: the open pane at BAR_BESIDE: the meter row carries the bar and the legend beside the sprite', () => {
  const ls = lines('focus', COLUMN_AT + BAR_BESIDE);
  const meter = find(ls, 'thinking') as StyledLine;
  assert.ok(meter.text.includes('TOKENS') && meter.text.includes('▓▓'), meter.text);
  assert.equal(roles(meter, 'TOKENS'), 'aaaaaa');
  assert.equal(roles(meter, ' · cache read'), `...${all('m', 'cache read')}`, 'the ` · ` is ink');
  const bar = (meter.text.match(/[█▓▒▚░]{10,}/) ?? [''])[0];
  assert.equal(cells(bar), 30, 'the bar beside is BAR_FLOOR wide');
  assert.equal(roles(meter, bar), all('a', bar));
  assert.equal(roles(meter, '▚ thinking 4.7k'), `a.${all('m', 'thinking')}.....`);
});

test('e9: the open pane done: the verdict, the findings and their key, the report rule and the closing', () => {
  const ls = lines('focus', 160, sample);
  assert.equal(roles(find(ls, 'UNEXAMINED'), '(source unknown) UNEXAMINED: two commitments rest on nothing.'), all('.', '(source unknown) UNEXAMINED: two commitments rest on nothing.'), 'the verdict is ink');
  const key = find(ls, '1 high');
  assert.equal(roles(key, 'OBJECTIONS'), all('a', 'OBJECTIONS'));
  assert.equal(roles(key, '2 reported'), all('.', '2 reported'));
  assert.equal(roles(key, '▲ 1 high'), 'a...mmmm', 'a key\'s mark is accent, its severity word muted (D245, D253)');
  assert.equal(roles(key, '● 1 medium'), 'a...mmmmmm');
  assert.equal(roles(find(ls, 'server clock'), '▲ token expiry depends on the server clock'), `a${all('.', ' token expiry depends on the server clock')}`, 'a finding: its mark accent, its title ink');
  const rule = find(ls, '4.1 kB');
  assert.equal(roles(rule, '— THE DIALOGUE — 4.1 kB · transcript · 3f9a5d1c —'), `m.${all('a', 'THE DIALOGUE')}.m.${all('.', '4.1 kB')}.m.${all('.', 'transcript')}.m.${all('.', '3f9a5d1c')}.m`, 'dashes and `·` muted, caption accent, size, store and id ink (D254, D258)');
  const closing = find(ls, 'I know that I know nothing');
  assert.equal(roles(closing, '— I know that I know nothing.'), all('a', '— I know that I know nothing.'), 'the closing, its `—` with it (D254)');
  assert.equal(roles(closing, '  —'), '..a', 'the indent before it takes nothing');
});

test('e9: a paused agent\'s `⏸` takes the accent; a live report not ready is `pending`, ink', () => {
  const paused: PaneView = { ...live, activity: { ...live.activity, open_block: 'AskUserQuestion', block_s: 12 } as PaneView['activity'] };
  const ls = lines('focus', 150, paused);
  const action = find(ls, '⏸') as StyledLine;
  assert.ok(action !== undefined && action.text.includes('AskUserQuestion'), ls.map((l) => l.text).join('\n'));
  assert.equal(roles(action, '⏸ AskUserQuestion'), `a${all('.', ' AskUserQuestion')}`);
  // Not ready is no report yet: the view carries none until it is read (project.ts).
  const waiting: PaneView = { ...live, report: null };
  const states = find(lines('focus', 150, waiting), 'pending');
  assert.equal(roles(states, 'THE DIALOGUE pending'), `${all('a', 'THE DIALOGUE')}${all('.', ' pending')}`, '`pending` is a state of a count, ink (D253)');
});

test('e9: a done agent draws no action row, and its tally keeps its roles', () => {
  const done: PaneView = { ...sample, status: { ...sample.status, signal: 'done' } };
  const ls = lines('focus', 160, done);
  assert.equal(find(ls, '› Read'), undefined, 'the action is drawn only while the agent is live');
  assert.equal(roles(find(ls, 'written'), '5 read · 1 written'), '..mmmm.....mmmmmmm');
});

test('e9: the counts row at its narrowest keeps the files caption, and the report rule\'s shorter forms keep their roles', () => {
  // A layout whose own activity label is too long to stand beside the counts at H's least width.
  const long: Layout = { ...layout, labels: { ...layout.labels, counters: 'EVERYTHING THE AGENT DID' } };
  const tree = applyLayout(long, live, { theme_id: 'plain', sprite: { glyph: 'o' } }, { tier: 'focus', ordinal: 3 });
  const ls = paintStyled(tree, { width: H_FLOOR + COLUMN_AT, rows: 60, life: LIFE });
  const counts = find(ls, 'tools') as StyledLine;
  assert.ok(counts !== undefined && !counts.text.includes('EVERYTHING') && counts.text.includes('FILES 6'), counts?.text);
  assert.equal(roles(counts, '11 tools   FILES 6'), '...mmmmm...aaaaa..', 'no activity caption; the files caption still the accent');
  const report = applyLayout(layout, sample, socrates, { tier: 'focus', ordinal: 3 }).regions.find((r) => r.region === 'report') as ReportNode;
  const rule = (width: number) => reportPart(report, 'THE DIALOGUE', true, look, undefined, width)[0] as StyledLine;
  assert.equal(letters(rule(40)), `m.${all('.', '4.1 kB')}.m.${all('.', 'transcript')}.m.${all('.', '3f9a5d1c')}.m`, 'no caption');
  assert.equal(letters(rule(25)), `m.${all('.', '4.1 kB')}.m.${all('.', '3f9a5d1c')}.m`, 'no store');
  assert.equal(letters(rule(15)), `m.${all('.', '3f9a5d1c')}.m`, 'the id alone between dashes');
  assert.equal(letters(rule(9)), all('.', '3f9a5d1c'), 'the id bare');
});

test('e9: a focus pane under H_FLOOR and standard: the meter, counters and ledger with their captions', () => {
  for (const [tier, width] of [['focus', H_FLOOR + COLUMN_AT - 1], ['standard', 80]] as const) {
    const ls = lines(tier, width);
    const ledger = find(ls, '∘ search');
    assert.equal(roles(ledger, 'TEXTS EXAMINED'), all('a', 'TEXTS EXAMINED'), `${tier}: the ledger's caption`);
    assert.equal(roles(ledger, '6  · read'), '.....mmmm', `${tier}: its count ink, its key's mark ink and word muted`);
    if (tier === 'focus') continue;
    assert.equal(roles(find(ls, 'TOKENS'), 'TOKENS   51.0k  cache read 93%'), `aaaaaa${all('.', '   51.0k  ')}${all('m', 'cache read')}....`, `${tier}: the caption; its pad ink`);
    const counters = find(ls, 'QUESTIONS ASKED');
    assert.equal(roles(counters, 'QUESTIONS ASKED  11 tools  4.2s waited'), `${all('a', 'QUESTIONS ASKED')}.....mmmmm.......mmmmmm`, tier);
    assert.equal(roles(find(ls, 'written'), '  5 read'), '....mmmm', `${tier}: the tally's indent takes nothing`);
    assert.equal(roles(find(ls, '› Read'), '  ›'), '..a', `${tier}: the action mark`);
    assert.equal(roles(find(ls, 'more'), '  +1 more'), '.....mmmm', `${tier}: \`more\` is a unit word (D253), its count ink`);
  }
});

test('e9: a tile, and a card stacked under CARD_FLOOR: the tally, the action, a finding\'s mark', () => {
  const tile = lines('tile', 60);
  assert.equal(roles(find(tile, 'written'), '5 read · 1 written'), '..mmmm.....mmmmmmm');
  assert.equal(roles(find(tile, '› Read'), '› '), 'a.');
  const card = lines('card', CARD_FLOOR - 1);
  const found = find(card, 'reported') as StyledLine;
  assert.ok(found.text.includes('▲'), `the stacked card draws its top finding: ${found.text}`);
  assert.equal(roles(found, '▲'), 'a', 'the finding mark');
  assert.equal(roles(found, '2 reported'), all('.', '2 reported'));
});

test('e9: the card (P-d2c): the corner glyph, the title and `#N`, `cache`, the finding marks, the tally, the verdict', () => {
  for (const width of [CARD_FLOOR, 60]) {
    const card = lines('card', width, live);
    const [head] = card;
    assert.equal(roles(head, '?'), 'a', `the corner glyph at ${width}`);
    assert.equal(roles(head, 'Socrates #3'), `${all('a', 'Socrates')}.aa`, 'the title and its `#N` (`who`, as on the open pane)');
    assert.equal(roles(find(card, 'Examine'), 'Examine the auth'), all('.', 'Examine the auth'), 'the task is ink (D244)');
    assert.equal(roles(find(card, 'cache'), '51.0k  cache 93%'), `.......${all('m', 'cache')}....`, '`cache` is a unit word; the total and share ink');
    assert.equal(roles(find(card, 'reported'), '2 reported  ▲1 ●1'), `${all('.', '2 reported  ')}a..a.`, 'each mark accent; the brief and counts ink');
    assert.equal(roles(find(card, 'written'), '5 read · 1 written · +41 bash'), '..mmmm.....mmmmmmm.......mmmm', 'the tally');
    assert.equal(roles(find(card, 'UNEXAMINED'), '(source unknown) UNEXAMINED'), all('.', '(source unknown) UNEXAMINED'), 'the verdict is ink');
  }
});

test('e9: the card\'s outcome with no verdict is the action, its mark accent; a cut findings row keeps the accent on its marks', () => {
  const unjudged: PaneView = { ...live, report: { ...live.report, verdict_summary: null } } as PaneView;
  const card = lines('card', 60, unjudged);
  const action = find(card, '› Read');
  assert.ok(action !== undefined, card.map((l) => l.text).join('\n'));
  assert.equal(roles(action, '› Read'), `a${all('.', ' Read')}`, 'the action mark (D245)');
  // At the floor the row keeps the brief and drops the least severe mark first; what is left keeps its role.
  const narrow = lines('card', CARD_FLOOR, live);
  const row = find(narrow, 'reported') as StyledLine;
  for (const [at, letter] of [...letters(row)].entries()) {
    const ch = [...row.text][at] ?? '';
    assert.equal(letter, '▲●○'.includes(ch) ? 'a' : '.', `cell ${at} ${JSON.stringify(ch)} of ${JSON.stringify(row.text)}`);
  }
});

test('e9: a report not ready: the caption accent and the `—` an unknown, ink; an unknown store or id is ink too', () => {
  const tree = applyLayout(layout, sample, socrates, { tier: 'focus', ordinal: 3 });
  const report = tree.regions.find((r) => r.region === 'report') as ReportNode;
  const [waiting] = reportPart({ ...report, ready: false }, 'THE DIALOGUE', true, look, undefined, 80);
  assert.equal(letters(waiting as StyledLine), `${all('a', 'THE DIALOGUE')}...`, 'caption, gap, `—`');
  const [rule] = reportPart({ ...report, store: null, sha256_prefix: null }, 'THE DIALOGUE', true, look, undefined, 80);
  assert.equal(roles(rule as StyledLine, '· — · — —'), 'm...m...m', 'the unknowns are ink; the `·` and the closing dash muted');
});

test('e9: the legend at its narrowest drops the names, and its blocks keep the accent', () => {
  const tree = applyLayout(layout, live, socrates, { tier: 'focus', ordinal: 3 });
  const meter = tree.regions.find((r) => r.region === 'token_meter') as TokenNode;
  const [compact] = legendLines(meter.segments, 28);
  assert.ok(compact !== undefined && !compact.text.includes('input'), compact?.text);
  assert.equal(roles(compact, '█ 12'), 'a...');
  assert.equal(roles(compact, '▓ 41.2k'), 'a......');
});

test('e9: the recorder stays uncoloured (D260): the band\'s rows carry no role', () => {
  const ls = lines('focus', 160, live, { span: LIFE });
  const rows = ls.slice(ls.findIndex((l) => l.text.includes('cache read')) + 1, ls.findIndex((l) => l.text.includes('∘ search')));
  assert.ok(rows.length > 0, `the band draws under the header: ${ls.map((l) => l.text).join('\n')}`);
  for (const line of rows) assert.deepEqual(line.spans, [], `band row ${JSON.stringify(line.text)}`);
});

test('e9: in a frame the open pane\'s regions resolve through its paint: the accent and muted on its ground, muted as ink at 16 (D264)', () => {
  const profile = (socrates.agent?.profile ?? '') as string;
  const facts = foldAll(NO_FACTS, events([{ id: 'p', profile }]));
  const looks = { layout: DEFAULT_LAYOUT, themes: [{ source: 'user' as const, theme: socrates }], archetypes: ARCHETYPES };
  const f = frame(facts, HEALTH, T0 + 3000, { cols: 160, rows: 50 }, { selected: 'p' }, STATUS, looks);
  const palette = paletteOf(socrates) as Palette;
  const y = f.canvas.chars.findIndex((row) => row.join('').includes('cache read'));
  assert.ok(y >= 0, 'the lone agent stands open (D263), its meter row drawn');
  const text = (f.canvas.chars[y] ?? []).join('');
  const markAt = (part: string): CellMark => {
    assert.ok(text.includes(part), `${JSON.stringify(part)} in ${JSON.stringify(text)}`);
    return f.canvas.marks[y]?.[cells(text.slice(0, text.indexOf(part)))] as CellMark;
  };
  assert.deepEqual(styleOf(markAt('cache read'), 'truecolor'), { fg: palette.muted, bg: palette.ground }, 'a unit word, muted on the ground');
  assert.deepEqual(styleOf(markAt('cache read'), 'ansi16'), { fg: palette.ink, bg: palette.ground }, 'at 16 colours its ink (D264)');
  assert.deepEqual(styleOf(markAt('TOKENS'), 'truecolor'), { fg: palette.accent, bg: palette.ground }, 'the caption');
  assert.deepEqual(styleOf(markAt('5.3k'), 'truecolor'), { fg: palette.ink, bg: palette.ground }, 'the total is ink');
});
