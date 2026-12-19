// P-c2b: the card as q9 D (recorder spec §6.8, checks d5's `card` half and d12, D228), and Alex's two
// rulings of 2026-11-23: the error kind in the outcome rows after the verdict, and the findings row's
// severity tally after the count. `paintPane` is driven with a hand-built `Surface`, so a check names its
// width, rows and span; the widest card comes from `arrange`, as `frame` would place it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type FindingsNode, type HeaderNode, type Layout } from '../src/apply_layout.js';
import { arrange, type Tier } from '../src/arrange.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { lookOf } from '../src/frame.js';
import { BESIDE, CARD_FLOOR, COLUMN_AT, SPRITE_ROWS, spriteLines, STATE_RESERVE } from '../src/open_pane.js';
import { paintPane, type Surface } from '../src/paint.js';
import type { PaneView } from '../src/project.js';
import { doing } from '../src/regions.js';
import type { Theme } from '../src/resolve.js';
import { all, letters, spriteRow } from './roles.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const nietzsche = json<Theme>('nietzsche.theme.json');
const plain: Theme = { theme_id: 'plain', sprite: { glyph: 'o' } };
const sample = json<PaneView>('sample.view.json');
const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null } };
type Tweak = { [K in keyof PaneView]?: Partial<PaneView[K]> | null };
const tweak = (changes: Tweak, from: PaneView = view): PaneView => ({
  ...from,
  ...Object.fromEntries(Object.entries(changes).map(([key, part]) => [key, part === null ? null : { ...(from[key as keyof PaneView] as object), ...part }])),
});
const born = (sample.recorder as NonNullable<PaneView['recorder']>).born;
const span = { start: born, end: born + 480_000, live: true, held: true };
const VERDICT = 'UNEXAMINED: two commitments rest on nothing.';

/** A card `width` by `rows` inside its border, its strip drawn. */
/** The header a card lays out, for its sprite rows. */
const cardHead = (v: PaneView, theme: Theme = plain, ordinal: number | null = 2): HeaderNode => applyLayout(layout, v, theme, { tier: 'card', ordinal }).regions[0] as HeaderNode;
const card = (v: PaneView, width: number, rows: number, theme: Theme = plain, more: Partial<Surface> = {}) => {
  const painted = paintPane(applyLayout(layout, v, theme, { tier: 'card', ordinal: 2 }), { width, rows, span, ...more }, lookOf(theme));
  return { lines: painted.lines.map((l) => l.text), styled: painted.lines, bottom: painted.bottom };
};
/** The sprite's six rows of text as a card under `plain` draws them. */
const spriteLinesOf = (v: PaneView): string[] => spriteLines(cardHead(v)).map((l) => l.text);
/** The column beside the sprite: rows 0-5 from `COLUMN_AT`. */
const column = (lines: readonly string[]) => lines.slice(0, SPRITE_ROWS).map((l) => l.slice(COLUMN_AT));
const isStrip = (l: string) => /^[▁▂▃▄▅▆▇RWB▬ ]+$/.test(l) && l.trim() !== '';

// The tier's widest: under `standard`'s 26 rows, two agents split the columns as cards (one agent is the
// open pane), so a card is as wide as half the terminal. 400 columns gives 200.
const WIDEST = (() => {
  const { tiers } = json<{ tiers: Tier[] }>('default.layout.json');
  const two = ['a', 'b'].map((id) => ({ id, signal: 'working' as const, finished_at: null }));
  const [placed] = arrange(two, { cols: 400, rows: 25 }, {}, tiers).placements;
  assert.equal(placed?.tier, 'card', 'two agents at 400x25 are cards');
  return { width: (placed?.w ?? 0) - 2, rows: (placed?.h ?? 0) - 2 };
})();

test('d12: the card at 36x13, 40x25 and the tier\'s widest: rows as §6.8, blank rows above the strip', () => {
  for (const [width, rows] of [[34, 11], [38, 23], [WIDEST.width, WIDEST.rows]] as const) {
    const { lines, bottom } = card(view, width, rows);
    const tag = `${width}x${rows}:\n${lines.join('\n')}`;
    assert.equal(lines.length, rows, tag);
    // Rows 0-5: the sprite in its space (U20a-2), the gap blank, and beside it the column from `COLUMN_AT`.
    lines.slice(0, SPRITE_ROWS).forEach((line, row) => {
      assert.match(line.slice(0, COLUMN_AT), /^.{12}( {2})?$/u, `the sprite's space: ${tag}`);
      assert.equal(line.slice(0, 12), spriteLinesOf(view)[row], `the sprite's row ${row}: ${tag}`);
    });
    const [title, state, task0, task1, meter, found] = column(lines);
    assert.equal(title, 'socrates-analyst #2', tag);
    assert.equal(state, '● WORKING', tag);
    // `Examine the auth design` is 23 cells: wrapped by word in a 20-cell column, one row from 37.
    const task = width - COLUMN_AT >= 23 ? ['Examine the auth design', ''] : ['Examine the auth', 'design'];
    assert.deepEqual([task0, task1], task, `the task keeps its two rows: ${tag}`);
    assert.equal(meter, '51.0k  cache 93%', tag);
    assert.equal(found, '2 reported  ▲1 ●1', tag);
    // Row 6 the tally, rows 7-8 the verdict with its source, then blank rows, the strip in the last two.
    assert.equal(lines[6], '5 read · 1 written · +41 bash', tag);
    assert.equal(lines[7], `(source unknown) ${VERDICT}`.length <= width ? `(source unknown) ${VERDICT}` : '(source unknown) UNEXAMINED: two', tag);
    for (const line of lines.slice(9, rows - 2)) assert.equal(line, '', `blank rows above the strip: ${tag}`);
    assert.ok(isStrip(lines.at(-2) ?? '') && isStrip(lines.at(-1) ?? ''), `the strip in the last two rows: ${tag}`);
    assert.equal(cells(bottom ?? ''), width, `the axis in the border: ${tag}`);
  }
  assert.ok(WIDEST.width > 150, `the widest card is wide: ${WIDEST.width}`);
});

test('d12: the state cell falls back to the spec\'s own word when the theme\'s does not fit', () => {
  const done = tweak({ status: { signal: 'done', stop: 'handback' } });
  // `■ REVALUATION COMPLETE` is 22 cells; at 34 the column has 20.
  assert.equal(column(card(done, 34, 11, nietzsche).lines)[1], '■ DONE');
  // With room, the theme's word.
  assert.equal(column(card(done, 38, 23, nietzsche).lines)[1], '■ REVALUATION COMPLETE');
  // The age goes before the word does: `◷ IN TOOL` keeps its word where the age would pass the room.
  const held = tweak({ status: { signal: 'long_tool', quiet_s: 41 } });
  assert.equal(column(card(held, 34, 11).lines)[1], '◷ IN TOOL 41s');
  // The state cell is marked where it is drawn, once. Since P-d2c the card's other spans carry roles
  // (recorder spec §7.6), so the state's is found by its mark, not by being the only span.
  const marks = card(done, 34, 11, nietzsche).styled.flatMap((l) => l.spans).filter((span) => 'state' in span.mark);
  assert.equal(marks.length, 1);
  assert.equal(marks[0]?.at, COLUMN_AT);
  assert.equal(marks[0]?.cells, cells('■ DONE'));
});

test('d12: the task is wrapped by word in its two rows, the second cut with …', () => {
  const task = 'Check every name in the event schema against what the fold reads and writes';
  const [, , first, second] = column(card(tweak({ identity: { task_summary: task } }), 34, 11).lines);
  assert.equal(first, 'Check every name in');
  assert.equal(second, 'the event schema ag…');
  assert.ok(task.startsWith(`${first} ${(second ?? '').slice(0, -1)}`), 'by word: the first row ends at a space');
  // A task that fits keeps a blank second row, so the rows below never move.
  assert.equal(column(card(tweak({ identity: { task_summary: 'Short' } }), 34, 11).lines)[3], '');
  assert.deepEqual(column(card(tweak({ identity: { task_summary: null } }), 34, 11).lines).slice(2, 4), ['', '']);
});

test('d12: the verdict comes from FindingsNode.verdict with its source, and a long one is cut at row 8\'s end', () => {
  const sourced = tweak({ report: { source: 'handback' } });
  assert.equal(card(sourced, 34, 11).lines[7], '(handback) UNEXAMINED: two');
  assert.equal(card(sourced, 34, 11).lines[8], 'commitments rest on nothing.');
  // The node carries it (D228): the same value and source the report node reads, at every tier.
  const node = applyLayout(layout, sourced, plain, { tier: 'card' }).regions.find((r) => r.region === 'findings') as FindingsNode;
  assert.deepEqual([node.verdict, node.source], [VERDICT, 'handback']);
  // 200 characters: two rows, the second cut at its end with `…`, the prefix whole.
  const long = 'A'.repeat(20) + ' ' + Array.from({ length: 30 }, (_, n) => `word${n}`).join(' ');
  const lines = card(tweak({ report: { verdict_summary: long.slice(0, 200), source: null } }), 34, 11).lines;
  assert.equal(lines[7], '(source unknown)', 'the prefix whole; the first word too long to share its row');
  assert.ok(lines[8]?.endsWith('…') && cells(lines[8] ?? '') === 34, lines[8]);
  assert.ok(isStrip(lines[9] ?? ''), 'the strip is not pushed down');
  // Control: with the findings node's verdict gone, the card draws the action, though the view's report
  // still holds one. The card reads no report node, since it has none.
  const tree = applyLayout(layout, sourced, plain, { tier: 'card' });
  const unjudged = { ...tree, regions: tree.regions.map((r) => (r.region === 'findings' ? { ...r, verdict: null } : r)) };
  const drawn = paintPane(unjudged, { width: 34, rows: 11, span }).lines.map((l) => l.text);
  assert.equal(drawn[7], '› Read src/auth/session.ts');
  assert.ok(!tree.regions.some((r) => r.region === 'report'), 'the card has no report region');
});

test('an errored card says what went wrong after the verdict, before the action (Alex 2026-11-23)', () => {
  const failed = tweak({ status: { signal: 'error', error_kind: 'api_error' }, report: null });
  const lines = card(failed, 34, 11).lines;
  assert.equal(lines[7], 'api_error', 'unquoted: a fact, not a theme line');
  // A verdict outranks it.
  assert.equal(card(tweak({ status: { signal: 'error', error_kind: 'api_error' } }), 34, 11).lines[7], `(source unknown) UNEXAMINED: two`);
  // Not on error, an error kind left on the view is not drawn: the action is.
  assert.equal(card(tweak({ status: { error_kind: 'api_error' }, report: null }), 34, 11).lines[7], '› Read src/auth/session.ts');
  // No action, no verdict, no error: `—`.
  assert.equal(card(tweak({ activity: { latest: null }, report: null }), 34, 11).lines[7], '—');
  // A blocked agent's action is what holds it.
  assert.equal(card(tweak({ activity: { open_block: 'Bash', block_s: 41 }, report: null }), 34, 11).lines[7], '⏸ Bash 41s');
});

test('the findings row: the count whole, then the severity tally, the least severe dropped first (Alex 2026-11-23)', () => {
  const items = [
    { severity: 'critical', title: 'a' },
    { severity: 'high', title: 'b' },
    { severity: 'medium', title: 'c' },
    { severity: 'low', title: 'd' },
    { severity: 'info', title: 'e' },
  ];
  const v = tweak({ findings: { state: 'known', count: 5, items } });
  const at = (width: number) => column(card(v, width, 11).lines)[5];
  // Critical and high share `▲`, low and info `○`: with no word beside a mark, its count is the mark's.
  assert.equal(at(34), '5 reported  ▲2 ●1 ○2');
  assert.equal(at(CARD_FLOOR), '5 reported  ▲2 ●1', 'the least severe mark dropped first, whole');
  // A floor marks each mark's count as one too, and so the tally gives way sooner.
  const floor = (width: number) => column(card(tweak({ findings: { state: 'known', count: 5, items, cut: true } }), width, 11).lines)[5];
  assert.equal(floor(38), '5+ reported  ▲2+ ●1+ ○2+');
  assert.equal(floor(34), '5+ reported  ▲2+ ●1+');
  assert.equal(floor(CARD_FLOOR), '5+ reported  ▲2+');
  // No count, no tally: the word says why.
  assert.equal(column(card(tweak({ findings: { state: 'pending', count: 0, items: [] } }), 34, 11).lines)[5], 'findings pending');
});

test('d5 (card): BESIDE\'s card regions draw beside the sprite, the rest under it', () => {
  assert.deepEqual(BESIDE['card'], ['token_meter', 'findings']);
  const lines = card(view, 34, 11).lines;
  const beside = lines.slice(0, SPRITE_ROWS).join('\n');
  const under = lines.slice(SPRITE_ROWS).join('\n');
  for (const part of ['51.0k  cache 93%', '2 reported']) assert.ok(beside.includes(part) && !under.includes(part), `${part} beside the sprite, once`);
  for (const part of ['5 read · 1 written', 'UNEXAMINED']) assert.ok(under.includes(part) && !beside.includes(part), `${part} under the sprite`);
});

test('under CARD_FLOOR a card is the stacked form, and the floor holds the state cell whole', () => {
  assert.equal(CARD_FLOOR, COLUMN_AT + STATE_RESERVE);
  assert.ok(CARD_FLOOR <= 34, 'the tier\'s own minimum is above it, so a grid never draws the stacked card');
  const under = card(view, CARD_FLOOR - 1, 11).lines;
  assert.ok(under[0]?.startsWith('o socrates-'), `stacked: the glyph before the title: ${under[0]}`);
  const at = card(view, CARD_FLOOR, 11).lines;
  assert.match(at[0] ?? '', /^[ ▀▄█]{12} {2}socrates-/, at[0]);
  assert.equal(column(at)[1], '● WORKING');
});

test('the tally is whole or blank, and the rows under it never move (D128)', () => {
  const long = tweak({ activity: { reads: 120, writes: 88, bash: 41, mcp: 12, other: 3 }, report: null });
  const lines = card(long, 34, 11).lines;
  assert.equal(lines[6], '', 'too wide for the card: the row is kept, blank');
  assert.equal(lines[7], '› Read src/auth/session.ts', 'the action stays on its row');
  assert.ok(card(long, 80, 11).lines[6]?.startsWith('120 read · 88 written'), 'with room, whole');
});

test('the findings count is whole or not at all at the card\'s floor', () => {
  const uncounted = tweak({ findings: { state: 'unavailable', count: 0, items: [] } });
  // `findings not counted` is 20 cells: the tier's 34 holds it, `CARD_FLOOR`'s 19 does not.
  assert.equal(column(card(uncounted, 34, 11).lines)[5], 'findings not counted');
  assert.equal(column(card(uncounted, CARD_FLOOR, 11).lines)[5], '');
});

test('a short card cuts upward from above the outcome, never the sprite\'s rows or the outcome', () => {
  const full = card(view, 34, 11).lines;
  const short = card(view, 34, 10).lines;
  assert.deepEqual(short.slice(0, SPRITE_ROWS), full.slice(0, SPRITE_ROWS), 'the column whole');
  assert.deepEqual(short.slice(SPRITE_ROWS, SPRITE_ROWS + 2), full.slice(7, 9), 'the tally goes, the outcome moves up');
  assert.ok(isStrip(short.at(-1) ?? '') && short.length === 10, short.join('\n'));
  // No room even then: nothing of the column or the outcome is cut, and the lines run past the rows.
  const tight = card(view, 34, 9).lines;
  assert.deepEqual(tight.slice(0, SPRITE_ROWS + 2), [...full.slice(0, SPRITE_ROWS), ...full.slice(7, 9)]);
  assert.equal(tight.length, 10);
});

// e9 (card), recorder spec §7.6 (P-d2c): every outcome form and findings form the card draws, by role.
// Review run #32 found these unpinned: each mutant in `test/mutants.ts`'s P-d2c block that names one of
// them survived the suite before these cases.
const roleRow = (v: PaneView, width: number, row: number, theme: Theme = plain): string => {
  const line = card(v, width, 11, theme).styled[row];
  assert.ok(line !== undefined, `row ${row} at ${width}`);
  return letters(line);
};
const besideRow = (v: PaneView, width: number, row: number): string => roleRow(v, width, row).slice(COLUMN_AT);

test('e9 (card): the outcome. An error kind, the `—` of no action and the verdict are ink; `›` and `⏸` accent', () => {
  const failed = tweak({ status: { signal: 'error', error_kind: 'api_error' }, report: null });
  assert.equal(card(failed, 34, 11).lines[7], 'api_error');
  assert.equal(roleRow(failed, 34, 7), all('.', 'api_error'), 'the error kind is a fact, ink (D258)');
  const idle = tweak({ activity: { latest: null }, report: null });
  assert.equal(card(idle, 34, 11).lines[7], '—');
  assert.equal(roleRow(idle, 34, 7), '.', 'the `—` of no action is ink');
  const held = tweak({ activity: { open_block: 'Bash', block_s: 41 }, report: null });
  assert.equal(card(held, 34, 11).lines[7], '⏸ Bash 41s');
  assert.equal(roleRow(held, 34, 7), `a${all('.', ' Bash 41s')}`, 'the mark accent (D245); what holds it and its age ink');
  // A verdict that wraps: both rows ink, the prefix and the cut's `…` included.
  const said = card(view, 34, 11).lines;
  assert.deepEqual([said[7], said[8]], ['(source unknown) UNEXAMINED: two', 'commitments rest on nothing.']);
  assert.equal(roleRow(view, 34, 7), all('.', said[7] ?? ''));
  assert.equal(roleRow(view, 34, 8), all('.', said[8] ?? ''), 'the verdict\'s second row too');
});

test('e9 (card): the action\'s narrow forms keep the mark\'s accent', () => {
  const tree = applyLayout(layout, tweak({ activity: { age_s: 41 } }), plain, { tier: 'card', ordinal: 2 });
  const counters = tree.regions.find((r) => r.region === 'counters');
  assert.ok(counters !== undefined && counters.region === 'counters');
  const aged = { ...counters, age: '41s' };
  // Room for the mark and its age, not the action: `› 41s`.
  const short = doing(aged, 5);
  assert.equal(short.text, '› 41s');
  assert.equal(letters(short), 'a....');
  // Room for the mark alone.
  const bare = doing(aged, 3);
  assert.equal(bare.text, '›');
  assert.equal(letters(bare), 'a');
});

test('e9 (card): the findings row. Each mark accent; the brief, the counts and a floor\'s `+` ink; cut or not', () => {
  const items = ['critical', 'high', 'medium', 'low', 'info'].map((severity, n) => ({ severity, title: `t${n}` }));
  const known = tweak({ findings: { state: 'known', count: 5, items } });
  // Whole: three marks.
  assert.equal(column(card(known, 34, 11).lines)[5], '5 reported  ▲2 ●1 ○2');
  assert.equal(besideRow(known, 34, 5), `${all('.', '5 reported  ')}a..a..a.`);
  // Cut at the floor: `○` dropped, and what is left keeps its roles.
  assert.equal(column(card(known, CARD_FLOOR, 11).lines)[5], '5 reported  ▲2 ●1');
  assert.equal(besideRow(known, CARD_FLOOR, 5), `${all('.', '5 reported  ')}a..a.`);
  // A floor's `+` is part of the count, ink.
  const floored = tweak({ findings: { state: 'known', count: 5, items, cut: true } });
  assert.equal(column(card(floored, 38, 11).lines)[5], '5+ reported  ▲2+ ●1+ ○2+');
  assert.equal(besideRow(floored, 38, 5), `${all('.', '5+ reported  ')}a...a...a..`);
  // No tally: the brief alone, ink.
  const pending = tweak({ findings: { state: 'pending', count: 0, items: [] } });
  assert.equal(column(card(pending, 34, 11).lines)[5], 'findings pending');
  assert.equal(besideRow(pending, 34, 5), all('.', 'findings pending'));
});

test('e9 (card): a task that wraps is ink on both rows; a title with no ordinal is accent whole', () => {
  const task = 'Check every name in the event schema against what the fold reads and writes';
  const long = tweak({ identity: { task_summary: task } });
  const rows = column(card(long, 34, 11).lines);
  assert.deepEqual([rows[2], rows[3]], ['Check every name in', 'the event schema ag…']);
  assert.equal(besideRow(long, 34, 2), all('.', rows[2] ?? ''));
  assert.equal(besideRow(long, 34, 3), all('.', rows[3] ?? ''), 'the second row, its `…` included (D244)');
  const lone = paintPane(applyLayout(layout, view, plain, { tier: 'card', ordinal: null }), { width: 34, rows: 11, span }, lookOf(plain));
  const [head] = lone.lines;
  assert.ok(head !== undefined);
  const title = head.text.slice(COLUMN_AT);
  assert.ok(!title.includes('#'), `no ordinal: ${head.text}`);
  assert.equal(letters(head).slice(COLUMN_AT), all('a', title), 'the whole title in the accent');
  assert.equal(letters(head).slice(0, COLUMN_AT), `${spriteRow(cardHead(view, plain, null)).letters}..`, 'the sprite\'s cells, then the gap, unmarked');
});

test('e9 (card): a themed card\'s state cell keeps its own mark, with no role beside it on its row', () => {
  const done = tweak({ status: { signal: 'done', stop: 'handback' } });
  const row = roleRow(done, 38, 1, nietzsche);
  assert.equal(row.slice(COLUMN_AT), all('s', '■ REVALUATION COMPLETE'));
  assert.equal(row.slice(0, COLUMN_AT), `${spriteRow(cardHead(done, nietzsche), 1).letters}..`, 'only sprite cells before it');
});
