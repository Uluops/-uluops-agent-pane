// The identity (recorder spec §7.2, §7.6, P-d2a): the glyph, the title and its `#N` take the accent; the
// version, the epigraph and the harness's name are muted; the task, the clock, the error kind, counts and
// every `…` a cut draws take nothing. Checks e9's identity half (the H header's rows, `headLines` at
// `standard` and at `focus` under `H_FLOOR`, a row and a tile), e10 (the rows and their heading in a
// frame, resolved through the pane's paint) and D264. The open pane's regions are P-d2b's and the card
// P-d2c's, so their spans are not asserted here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type HeaderNode, type Layout } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, lookOf } from '../src/frame.js';
import { COLUMN_AT, H_FLOOR } from '../src/open_pane.js';
import { paintStyled, type Surface } from '../src/paint.js';
import type { PaneView } from '../src/project.js';
import { headLines, join, marked, who, whole } from '../src/regions.js';
import type { Theme } from '../src/resolve.js';
import { GREY, paletteOf, styleOf, type CellMark, type Palette, type StyledLine } from '../src/style.js';
import { ARCHETYPES } from '../src/tty.js';
import { all, events, find, HEALTH, letters, roles, spriteRow, STATUS, T0 } from './roles.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const socrates = json<Theme>('socrates.theme.json');
const sample = json<PaneView>('sample.view.json');
const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null } };
const LIFE = { start: 0, end: 641_000, live: true, held: true };

/** The header a tier draws under Socrates, as `lines` lays it out. */
const headOf = (tier: string, v: PaneView = view, ordinal: number | null = 3): HeaderNode => applyLayout(layout, v, socrates, { tier, ordinal }).regions[0] as HeaderNode;

/** A pane's styled lines, under Socrates, at a tier and width. */
function lines(tier: string, width: number, v: PaneView = view, more: Partial<Surface> = {}, ordinal: number | null = 3): StyledLine[] {
  return paintStyled(applyLayout(layout, v, socrates, { tier, ordinal }), { width, rows: 30, life: LIFE, ...more }, lookOf(socrates));
}


test('e9: the H header: the sprite, the title and #N accent; the name and version muted; the clock and task none', () => {
  const ls = lines('focus', 118);
  const [top] = ls;
  assert.equal(letters(top as StyledLine).slice(0, COLUMN_AT), `${spriteRow(headOf('focus')).letters}..`, 'the sprite\'s cells in the space, no glyph (U20a-2)');
  assert.equal((top as StyledLine).text.slice(0, 12), spriteRow(headOf('focus')).text, 'the sprite\'s own row');
  assert.equal(roles(top, 'Socrates', COLUMN_AT), all('a', 'Socrates'));
  assert.equal(roles(top, '#3'), 'aa');
  assert.equal(roles(top, ' #3'), '.aa', 'the space before #N takes nothing');
  assert.equal(roles(top, 'socrates-analyst'), all('m', 'socrates-analyst'));
  assert.equal(roles(top, '1.3.5'), 'mmmmm');
  assert.equal(roles(top, '10m 41s'), '.......', 'the elapsed time is data');
  assert.equal(roles(top, '● QUESTIONING'), all('s', '● QUESTIONING'));
  assert.equal(roles(find(ls, 'unexamined'), '"An unexamined life is not worth living."'), all('m', '"An unexamined life is not worth living."'));
  assert.equal(roles(find(ls, 'Examine the auth'), 'Examine the auth design'), all('.', 'Examine the auth design'));
  assert.equal(roles(find(ls, 'tools'), '11'), '..', 'a count is ink');
});

test('e9: on error the lead row is the error kind, in ink, at H and in headLines (D258)', () => {
  const failed: PaneView = { ...view, status: { ...view.status, signal: 'error', error_kind: 'api_error' } };
  for (const width of [118, 50, 80]) {
    const tier = width === 80 ? 'standard' : 'focus';
    const ls = lines(tier, width, failed);
    const lead = find(ls, 'api_error');
    assert.ok(lead !== undefined && !lead.text.includes('"api_error"'), `${tier} ${width}: unquoted`);
    assert.equal(roles(lead, 'api_error'), '.........', `${tier} ${width}`);
  }
});

test('e9: on error with no kind the lead is the epigraph, quoted and muted', () => {
  const failed: PaneView = { ...view, status: { ...view.status, signal: 'error', error_kind: null } };
  for (const [tier, width] of [['focus', 118], ['standard', 80]] as const) {
    const said = '"An unexamined life is not worth living."';
    assert.equal(roles(find(lines(tier, width, failed), 'unexamined'), said), all('m', said), `${tier} ${width}`);
  }
});

test('e9: row 1 draws the harness name muted, cut from the right, and the … of its cut takes nothing (D286)', () => {
  // By hand: the inside less COLUMN_AT (14) and row 1's reserves (31) is the left part; the name gets what
  // ` #3` (3), `Socrates` (8), a gap and `  1.3.5` (7) leave: at 75 inside, 10 cells.
  const long: PaneView = { ...view, identity: { ...view.identity, name: 'a-very-long-harness-name-that-will-not-fit-beside-the-title-anywhere-at-all' } };
  const ls = lines('focus', 75, long);
  const [top, second] = ls;
  assert.ok(top !== undefined && top.text.includes('Socrates #3  a-very-lo…  1.3.5'), top?.text);
  assert.equal(roles(top, 'a-very-lo…'), `${all('m', 'a-very-lo')}.`);
  assert.ok(second !== undefined && !second.text.includes('a-very'), `no row 1a: ${second?.text}`);
});

test('e9: headLines, at standard (beside the sprite) and at focus under H_FLOOR (with the glyph): title accent, version, epigraph and name muted, task none', () => {
  for (const [tier, width] of [['standard', 80], ['focus', H_FLOOR + COLUMN_AT - 1]] as const) {
    const ls = lines(tier, width);
    const top = ls[0];
    assert.equal(roles(top, 'Socrates'), all('a', 'Socrates'), tier);
    if (tier === 'focus') assert.equal(letters(top as StyledLine)[0], 'a', `${tier}: the glyph`);
    else {
      assert.equal(letters(top as StyledLine).slice(0, COLUMN_AT), `${spriteRow(headOf(tier)).letters}..`, `${tier}: the sprite, no glyph (Alex 2026-12-16)`);
      assert.equal((top as StyledLine).text.slice(0, 12), spriteRow(headOf(tier)).text, `${tier}: the sprite's own row`);
    }
    assert.equal(roles(top, '#3'), 'aa', tier);
    assert.equal(roles(top, '1.3.5'), 'mmmmm', tier);
    assert.equal(roles(top, ' 1.3.5'), '.mmmmm', `${tier}: the version's space takes nothing`);
    assert.equal(roles(find(ls, 'unexamined'), '"An'), 'mmm', tier);
    assert.equal(roles(find(ls, 'socrates-analyst'), 'socrates-analyst'), all('m', 'socrates-analyst'), tier);
    assert.equal(roles(find(ls, 'Examine'), 'Examine the auth design'), all('.', 'Examine the auth design'), tier);
  }
});

test('e9: a row: glyph, name and #N accent, the state the table, `cache` muted (D253), counts and `reported` none', () => {
  const [line] = lines('row', 100);
  assert.equal(roles(line, '? Socrates #3'), `${all('a', '? Socrates')}.aa`);
  assert.equal(roles(line, 'cache 93%'), 'mmmmm....');
  assert.equal(roles(line, '51.0k'), '.....');
  assert.equal(roles(line, '2 reported'), '..........', '`reported` is the trust mark, ink (D253)');
});

test('e9: a tile: the header line\'s glyph and title accent, the facts line\'s `cache` muted', () => {
  const ls = lines('tile', 60);
  assert.equal(roles(ls[0], 'Socrates #3'), 'aaaaaaaa.aa');
  assert.equal(roles(find(ls, 'cache'), 'cache 93%'), 'mmmmm....');
  assert.equal(roles(find(ls, 'cache'), '51.0k'), '.....');
});

test('e9: the … of a cut title takes nothing, in who and on row 1', () => {
  const longTitle: Theme = { ...socrates, display: { ...(socrates['display'] as object), title: 'Socrates of Athens, the gadfly, examining everything' } };
  const tree = applyLayout(layout, view, longTitle, { tier: 'row', ordinal: 3 });
  const [line] = paintStyled(tree, { width: 50 });
  assert.ok(line !== undefined && line.text.includes('…'), line?.text);
  assert.equal(roles(line, '…'), '.', 'a row');
  for (const width of [H_FLOOR + COLUMN_AT, 90]) {
    const [top] = paintStyled(applyLayout(layout, view, longTitle, { tier: 'focus', ordinal: 3 }), { width, life: LIFE }, lookOf(longTitle));
    assert.ok(top !== undefined && top.text.includes('…'), `${width}: ${top?.text}`);
    assert.equal(roles(top, '…'), '.', `${width}: row 1`);
    const shown = top.text.slice(top.text.indexOf('Socrates'), top.text.indexOf('…'));
    assert.equal(roles(top, shown, COLUMN_AT), all('a', shown), `${width}: the title up to its cut keeps the accent`);
    assert.equal(roles(top, '#3'), 'aa', `${width}: #N after the cut`);
  }
  const shown = line.text.slice(0, line.text.indexOf('…'));
  assert.equal(roles(line, shown), all('a', shown), 'a row: the glyph and title up to the cut');
  assert.equal(roles(line, '#3'), 'aa', 'a row: #N after the cut');
});

test('who: a cut leaves its … plain; with no room for #N the number goes and leaves no span', () => {
  const header = applyLayout(layout, view, socrates, { tier: 'row', ordinal: 3 }).regions[0] as HeaderNode;
  const four = who(header, 4);
  assert.equal(four.text, '… #3');
  assert.equal(letters(four), '..aa');
  const three = who(header, 3);
  assert.equal(three.text, '? …');
  assert.equal(letters(three), 'aa.', 'the glyph and its space keep the accent, as in a whole name; the … takes nothing');
  const bare = who({ ...header, glyph: null, ordinal: null }, 40);
  assert.equal(bare.text, 'Socrates');
  assert.equal(letters(bare), all('a', 'Socrates'), 'no glyph, no number: the title alone');
});

test('headLines with no version: no muted cell on row 1 but the title is still the accent', () => {
  const header = applyLayout(layout, view, socrates, { tier: 'standard', ordinal: null }).regions[0] as HeaderNode;
  const [top] = headLines({ ...header, version: null }, 80);
  assert.ok(top !== undefined && !top.text.includes('1.3.5') && !top.text.includes('#'), top?.text);
  assert.equal(roles(top, '? Socrates'), all('a', '? Socrates'));
  assert.ok(!letters(top).includes('m'), letters(top));
});

test('the join moves each part\'s spans by its offset, in cells, and whole keeps the spans of the parts it keeps', () => {
  const line = join(['検証', marked('ab', 'accent'), { text: 'cd', spans: [{ at: 1, cells: 1, mark: { state: 'alert' } }] }]);
  assert.equal(line.text, '検証  ab  cd');
  assert.deepEqual(line.spans, [
    { at: 6, cells: 2, mark: { role: 'accent' } },
    { at: 11, cells: 1, mark: { state: 'alert' } },
  ]);
  assert.deepEqual(join([]), { text: '', spans: [] });
  assert.deepEqual(marked('', 'muted'), { text: '', spans: [] }, 'an empty text carries no span');
  const kept = whole([marked('aa', 'muted'), 'bb', marked('cc', 'accent')], 6);
  assert.equal(kept.text, 'aa  bb');
  assert.deepEqual(kept.spans, [{ at: 0, cells: 2, mark: { role: 'muted' } }], 'the dropped part takes its span with it');
  assert.deepEqual(whole([marked('toolong', 'muted')], 3), { text: '', spans: [] });
});

// e10: whole frames, where rows draw through `tableRow` and the heading is its own placement.
test('e10: in a frame a row\'s glyph and name draw its theme\'s accent, its facts ink, and the heading the grey', () => {
  const profile = (socrates.agent?.profile ?? '') as string;
  const facts = foldAll(NO_FACTS, events([{ id: 'p', profile }, { id: 'q', profile }, { id: 'r' }]));
  const looks = { layout: DEFAULT_LAYOUT, themes: [{ source: 'user' as const, theme: socrates }], archetypes: ARCHETYPES };
  const f = frame(facts, HEALTH, T0 + 3000, { cols: 120, rows: 40 }, { selected: 'p' }, STATUS, looks);
  const palette = paletteOf(socrates) as Palette;
  const rowPane = f.plan.placements.find((p) => p.id === 'q' && p.scroll === undefined);
  assert.ok(rowPane !== undefined && rowPane.h === 1, 'q draws as a row');
  const y = rowPane.y + 1;
  const text = (f.canvas.chars[y] ?? []).join('');
  const markAt = (part: string, k = 0): CellMark | null => {
    const at = cells(text.slice(0, text.indexOf(part))) + k;
    return f.canvas.marks[y]?.[at] ?? null;
  };
  // The frame reads its own palette, so colours are compared by value.
  const fg = (mark: CellMark | null) => (mark === null ? undefined : styleOf(mark, 'truecolor').fg?.truecolor);
  assert.ok(palette.kept.truecolor, 'Socrates keeps its accent on the terminal at truecolor');
  assert.ok(text.includes('? Socrates #2  '), text);
  assert.equal(fg(markAt('Socrates')), palette.accent.truecolor, 'the name, through the pane\'s paint');
  assert.equal(fg(markAt('? Socrates')), palette.accent.truecolor, 'the glyph');
  assert.equal(styleOf(markAt('Socrates') as CellMark, 'truecolor').bg, undefined, 'a row stands on the terminal\'s background');
  assert.equal(fg(markAt('5.3k')), undefined, 'the total is ink');
  assert.equal(fg(markAt('Socrates', cells('Socrates'))), undefined, 'the gap after the name is ink');
  assert.ok(markAt('● questioning') !== null && 'state' in (markAt('● questioning') as CellMark), 'the state cell is the table\'s');
  // The unthemed row's name is plain: no palette, no accent.
  const plainRow = f.plan.placements.find((p) => p.id === 'r') as { y: number };
  const plainText = (f.canvas.chars[plainRow.y + 1] ?? []).join('');
  const plainMark = f.canvas.marks[plainRow.y + 1]?.[cells(plainText.slice(0, plainText.indexOf('agent-r')))] ?? null;
  assert.equal(fg(plainMark), undefined, 'an unthemed name draws ink');
  // The heading: its own placement, its words muted with no paint, so the grey.
  assert.ok(f.plan.heading !== undefined);
  const hy = f.plan.heading + 1;
  const heading = (f.canvas.chars[hy] ?? []).join('');
  const word = cells(heading.slice(0, heading.indexOf('agent')));
  const inked = [...heading].flatMap((char, x) => (char === ' ' ? [] : [x]));
  assert.ok(inked.length >= cells('agentstatustokens'), heading);
  for (const x of inked) assert.equal(fg(f.canvas.marks[hy]?.[x] ?? null), GREY.truecolor, `heading cell ${x} of ${JSON.stringify(heading)} is grey (D253's named exception)`);
  assert.equal(styleOf(f.canvas.marks[hy]?.[word] as CellMark, 'ansi16').fg, undefined, 'at 16 colours no grey (D262)');
});

test('e10: in a narrow frame a wide title cut in its column keeps the accent up to the cut, at 256 colours too', () => {
  const wide: Theme = { ...socrates, display: { ...(socrates['display'] as object), title: '検証エージェントの長い名前' } };
  const profile = (socrates.agent?.profile ?? '') as string;
  const facts = foldAll(NO_FACTS, events([{ id: 'p', profile }, { id: 'q', profile }]));
  const looks = { layout: DEFAULT_LAYOUT, themes: [{ source: 'user' as const, theme: wide }], archetypes: ARCHETYPES };
  const f = frame(facts, HEALTH, T0 + 3000, { cols: 60, rows: 40 }, { selected: 'p' }, STATUS, looks);
  const palette = paletteOf(wide) as Palette;
  const rowPane = f.plan.placements.find((p) => p.id === 'q' && p.scroll === undefined);
  assert.ok(rowPane !== undefined && rowPane.h === 1, 'q draws as a row');
  const y = rowPane.y + 1;
  const chars = f.canvas.chars[y] ?? [];
  const text = chars.join('');
  assert.ok(text.includes('…') && text.includes('検証'), text);
  const x0 = chars.indexOf('検');
  const cut = chars.indexOf('…');
  const accent = (x: number, depth: 'truecolor' | 'ansi256') => {
    const mark = f.canvas.marks[y]?.[x] ?? null;
    return mark === null ? undefined : styleOf(mark, depth).fg;
  };
  for (let x = x0; x < cut; x += 1) if (chars[x] !== '') assert.equal(accent(x, 'truecolor')?.truecolor, palette.accent.truecolor, `cell ${x} of ${JSON.stringify(text)}`);
  assert.equal(accent(cut, 'truecolor'), undefined, 'the cut mark takes nothing');
  if (palette.kept.ansi256) assert.equal(accent(x0, 'ansi256')?.ansi256, palette.accent.ansi256, 'the accent at 256 colours');
});

test('D264: at 16 colours a grounded pane\'s muted draws its ink on its ground; above 16, its muted', () => {
  const palette = paletteOf(socrates) as Palette;
  const mark: CellMark = { role: 'muted', paint: { palette, grounded: true } };
  assert.deepEqual(styleOf(mark, 'ansi16'), { fg: palette.ink, bg: palette.ground });
  for (const depth of ['truecolor', 'ansi256'] as const) assert.deepEqual(styleOf(mark, depth), { fg: palette.muted, bg: palette.ground }, depth);
  // Off its ground, muted is D262's: grey above 16, the terminal's own at 16.
  const off: CellMark = { role: 'muted', paint: { palette, grounded: false } };
  assert.deepEqual(styleOf(off, 'ansi16'), {});
});
