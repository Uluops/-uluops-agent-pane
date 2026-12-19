// P-c2a1: the open pane's header as q8d H (recorder spec §6.3-§6.5, checks d1, d2, d3, d5's `focus` half,
// d6 and d7, and the §6.2 rows this part builds, d4). `paint` is driven with a hand-built `Surface`, so a
// check names its life and its width; d3 then runs whole frames from events, where `frame` builds the life.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type HeaderNode, type Layout } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { duration, DURATION_CELLS } from '../src/cells.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, lookOf, type Looks, type Status } from '../src/frame.js';
import type { PaneEvent } from '../src/normalize.js';
import { BAR_BESIDE, BESIDE, COLUMN_AT, H_FLOOR, SPRITE_COLS, spriteLines, STATE_RESERVE } from '../src/open_pane.js';
import { paint, paintStyled, type Surface } from '../src/paint.js';
import type { PaneView, ViewHealth } from '../src/project.js';
import type { StripSpan } from '../src/recorder.js';
import type { Theme } from '../src/resolve.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const socrates = json<Theme>('socrates.theme.json');
const plain: Theme = { theme_id: 'plain', sprite: { glyph: 'o' } };
const sample = json<PaneView>('sample.view.json');
const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null }, activity: { ...sample.activity, tally_estimated: false } };
type Tweak = { [K in keyof PaneView]?: Partial<PaneView[K]> };
const tweak = (changes: Tweak, from: PaneView = view): PaneView => ({
  ...from,
  ...Object.fromEntries(Object.entries(changes).map(([key, part]) => [key, { ...(from[key as keyof PaneView] as object), ...part }])),
});
const born = (sample.recorder as NonNullable<PaneView['recorder']>).born;
const lived = (ms: number, live = true): StripSpan => ({ start: born, end: born + ms, live, held: live });

/** An open pane `inside` cells wide (a terminal two wider), its life `ms` long. */
const open = (v: PaneView, inside: number, profile: Theme = plain, more: Partial<Surface> & { ordinal?: number } = {}, ms = 641_000) => {
  const theme = profile;
  const life = more.life ?? lived(ms, v.status.signal !== 'done');
  return paint(applyLayout(layout, v, theme, { tier: 'focus', ordinal: more.ordinal ?? null }), { width: inside, life, ...more }, lookOf(theme));
};
/** A line that starts in the sprite's space: twelve cells of sprite or blank, then the gap or nothing (U20a-2). */
const SPACE = new RegExp(`^[ ▀▄█]{${SPRITE_COLS}}( |$)|^[ ▀▄█]*$`);
/** The header column's rows: each line's text from `COLUMN_AT`, until the first line that is not in the
 *  column (the band's rule, the meter's bar, a region's caption). */
const column = (lines: readonly string[]): string[] => {
  const out: string[] = [];
  for (const [n, line] of lines.entries()) {
    if (n > 0 && line !== '' && !SPACE.test(line)) break;
    out.push(line.slice(COLUMN_AT));
  }
  return out;
};
/** Where the band starts: its top rule. */
const bandRow = (lines: readonly string[]) => lines.findIndex((l) => l.startsWith('─'));
const withBand = (v: PaneView, inside: number, profile: Theme = plain, ms = 41_000, more: Partial<Surface> = {}) => {
  const span = lived(ms, v.status.signal !== 'done');
  return open(v, inside, profile, { span, life: span, ...more }, ms);
};

test('duration: the elapsed time\'s forms, never wider than its reserve, and `—` for no span (§6.4)', () => {
  const s = 1000;
  const cases: [number, string][] = [
    [0, '0s'], [41 * s, '41s'], [59_999, '59s'], [60 * s, '1m 00s'], [(59 * 60 + 59) * s, '59m 59s'], [3600 * s, '1h 00m'],
    [(23 * 3600 + 59 * 60 + 59) * s, '23h 59m'], [86400 * s, '1d 00h'], [(998 * 86400 + 23 * 3600) * s, '998d 23h'],
    [999 * 86400 * s, '999d+'], [Date.UTC(2026, 0, 1) - Date.UTC(1, 0, 1), '999d+'],
    [Number.NaN, '—'], [Number.POSITIVE_INFINITY, '—'], [-1, '—'],
  ];
  for (const [ms, want] of cases) assert.equal(duration(ms), want, String(ms));
  for (let ms = 0; ms < 1000 * 86400 * s; ms = ms * 3 + 7919) assert.ok(cells(duration(ms)) <= DURATION_CELLS, `${ms}: ${duration(ms)}`);
});

test('H_FLOOR, BAR_BESIDE and the state reserve are derived, and their values are these (§6.3)', () => {
  // `■ SESSION ENDED 23h`; 3 + ` #99` + 2 + 8 + 2 + 19; the meter's widest head, 30 cells and the widest legend.
  assert.deepEqual({ STATE_RESERVE, H_FLOOR, BAR_BESIDE }, { STATE_RESERVE: 19, H_FLOOR: 38, BAR_BESIDE: 138 });
  // The meter's widest row fits `BAR_BESIDE` exactly: every legend part drawn, no cut.
  const widest = tweak({ tokens: { accuracy: 'estimated', uncached_input: 999_949_999, cache_creation: 999_949_999, output: 1_999_899_998, thinking: 999_949_999, total_effective: 999_949_999, cache_share: 1 } });
  const meter = column(open(widest, BAR_BESIDE + COLUMN_AT)).find((l) => l.startsWith('TOKENS')) ?? '';
  assert.equal(cells(meter), BAR_BESIDE, meter);
  assert.match(meter, /thinking 999\.9M$/, 'the last legend part, whole');
});

test('d1: the H rows at 80, 120 and 160 columns, live and done, themed and plain', () => {
  const at120 = column(open(view, 118));
  assert.match(at120[0] ?? '', /^socrates-analyst {2}1\.3\.5 +10m 41s {2}● WORKING$/);
  assert.equal(cells(at120[0] ?? ''), 118 - COLUMN_AT, 'row 1 fills the header column');
  assert.deepEqual(at120.slice(1, 6), [
    'Examine the auth design',
    'ACTIVITY 11 tools  4.2s waited   FILES 6',
    '› Read src/auth/session.ts',
    '5 read · 1 written · +41 bash',
    'TOKENS 51.0k · cache read 93%',
  ]);
  const themed = column(open(view, 118, socrates));
  assert.deepEqual(themed.slice(1, 7), [
    '"An unexamined life is not worth living."',
    'Examine the auth design',
    'QUESTIONS ASKED 11 tools  4.2s waited   TEXTS EXAMINED 6',
    '› Read src/auth/session.ts',
    '5 read · 1 written · +41 bash',
    'TOKENS 51.0k · cache read 93%',
  ], 'six rows beside the space, the meter the seventh, in the column under the sprite');
  assert.match(themed[0] ?? '', /^Socrates  socrates-analyst  1\.3\.5 +10m 41s  ● QUESTIONING$/);
  const done = column(open(tweak({ status: { signal: 'done', stop: 'handback' } }), 118, socrates));
  assert.ok(!done.some((l) => l.startsWith('›')), `done: no action row\n${done.join('\n')}`);
  assert.ok(done.includes('5 read · 1 written · +41 bash'), 'done keeps the tally');
  for (const inside of [78, 118, 158]) {
    for (const lines of [open(view, inside), open(view, inside, socrates), open(tweak({ status: { signal: 'done', stop: 'handback' } }), inside, socrates)]) {
      for (const line of lines) assert.ok(cells(line) <= inside, `${inside}: ${line}`);
      assert.match(lines[0]?.slice(0, COLUMN_AT) ?? '', /^[ ▀▄█]{12} {2}$/, `${inside}: the sprite's first row in the space (U20a-2)`);
      assert.match(lines[0] ?? '', /[▀▄█]/, `${inside}: and it draws`);
    }
  }
});

test('d1: the state cell\'s span lands on its drawn columns beside the sprite', () => {
  for (const inside of [52, 78, 118, 158]) {
    const [top] = paintStyled(applyLayout(layout, view, socrates, { tier: 'focus' }), { width: inside, life: lived(641_000) }, lookOf(socrates));
    const span = top?.spans.find((s) => 'state' in s.mark);
    assert.ok(span !== undefined, `${inside}: a span`);
    assert.equal([...(top?.text ?? '')].slice(span.at, span.at + span.cells).join(''), '● QUESTIONING', `${inside}: ${top?.text}`);
  }
});

test('d1: the meter carries its bar and legend beside the sprite from BAR_BESIDE, and draws them under the band below it', () => {
  const at = (inside: number) => withBand(view, inside);
  const beside = at(BAR_BESIDE + COLUMN_AT);
  const row = column(beside).find((l) => l.startsWith('TOKENS')) ?? '';
  assert.match(row, /^TOKENS 51\.0k · cache read 93% {2}[█▓▒▚]{30} {2}█ input 12 {2}▓ cache write 41\.2k {2}▒ output 5\.1k {2}▚ thinking 4\.7k$/, row);
  assert.ok(!beside.slice(bandRow(beside)).some((l) => /[█▓▒▚]{5}/.test(l)), 'nothing of the meter under the band');
  const under = at(BAR_BESIDE + COLUMN_AT - 1);
  assert.equal(column(under).find((l) => l.startsWith('TOKENS')), 'TOKENS 51.0k · cache read 93%');
  const below = under.slice(bandRow(under));
  const bar = below.findIndex((l) => /^[█▓▒▚]{30,}$/.test(l));
  assert.ok(bar > 0 && below[bar + 1]?.startsWith('█ input 12'), `the bar, then its legend, under the band:\n${below.join('\n')}`);
  const off = column(open(tweak({ tokens: { available: false } }), BAR_BESIDE + COLUMN_AT));
  assert.ok(off.includes('TOKENS —'), `no figures: TOKENS — and no bar\n${off.join('\n')}`);
});

test('d1: H draws from H_FLOOR with row 1\'s protected parts whole, and below it the header is headLines with the elapsed time', () => {
  const blocked = tweak({ status: { signal: 'blocked', block_s: 86_000 } });
  for (let inside = H_FLOOR + COLUMN_AT; inside <= 200; inside += 1) {
    const top = open(blocked, inside, plain, { ordinal: 12 }, 641_000)[0] ?? '';
    assert.ok(top.endsWith('10m 41s  ⏸ BLOCKED 23h'), `${inside}: ${top}`);
    assert.match(top.slice(0, COLUMN_AT), /^[ ▀▄█]{12} {2}$/, `${inside}: the space and its sprite`);
  }
  const atFloor = open(view, H_FLOOR + COLUMN_AT, plain, { ordinal: 2 }, 641_000);
  assert.match(atFloor[0] ?? '', /^[ ▀▄█]{12} {2}\S.* #2 +10m 41s {2}● WORKING$/, atFloor[0]);
  const under = open(view, H_FLOOR + COLUMN_AT - 1, plain, {}, 641_000);
  assert.doesNotMatch(under[0] ?? '', /^[ ▀▄█]{12} {2}/, `below H_FLOOR, no space: ${under[0]}`);
  assert.match(under[0] ?? '', /^o socrates-analyst.* {2}10m 41s {2}● WORKING$/, under[0]);
  // A pane too narrow for the elapsed time beside the state cell drops it: status is never cut.
  assert.equal(open(blocked, 13)[0], '⏸ BLOCKED 23h');
});

test('d2: rows follow state; values that change continuously never move the band', () => {
  const inside = 118;
  const base = withBand(view, inside, plain, 41_000);
  const at = bandRow(base);
  assert.ok(at > 0, base.join('\n'));
  const longer = tweak({ status: { signal: 'long_tool', quiet_s: 59 } });
  const frames: [string, string[]][] = [
    ['a legend part grows', withBand(tweak({ tokens: { uncached_input: 0 } }), inside)],
    ['the tally grows `+3 bash`', withBand(tweak({ activity: { bash: 0 } }), inside)],
    ['59s', withBand(view, inside, plain, 59_000)],
    ['1m 00s', withBand(view, inside, plain, 60_000)],
    ['59m 59s', withBand(view, inside, plain, 3_599_000)],
    ['1h 00m', withBand(view, inside, plain, 3_600_000)],
    ['the task changes', withBand(tweak({ identity: { task_summary: 'Something else entirely, much longer than before' } }), inside)],
    ['a wait of 25200.0s', withBand(tweak({ activity: { waited_ms: 25_200_000 } }), inside)],
  ];
  for (const [what, lines] of frames) assert.equal(bandRow(lines), at, what);
  // The state cell gains an age while the state holds.
  assert.equal(bandRow(withBand(longer, inside)), bandRow(withBand(tweak({ status: { signal: 'long_tool', quiet_s: 7200 } }), inside)), 'an age');
  // A change of state may add a row: an error with no epigraph adds the lead.
  const failed = withBand(tweak({ status: { signal: 'error', error_kind: 'server_error' } }), inside);
  assert.equal(bandRow(failed), at + 1, `the lead row, exactly\n${failed.join('\n')}`);
  // Done removes the action row; the space keeps six rows, so the band moves only past six.
  const meterUnder = (inside: number) => bandRow(withBand(view, inside)) - bandRow(withBand(view, inside + 1));
  assert.equal(meterUnder(BAR_BESIDE + COLUMN_AT - 1), 0, 'one cell either side of BAR_BESIDE: the header keeps its rows');
  // Where the meter's bar draws reads `W` only: below `BAR_BESIDE` a legend short enough to fit beside the
  // sprite still draws under the band, as the full one does.
  const form = (v: PaneView) => column(withBand(v, BAR_BESIDE + COLUMN_AT - 1)).some((l) => /[█▓▒▚]{20}/.test(l));
  assert.equal(form(tweak({ tokens: { uncached_input: 0, cache_creation: 0, thinking: 0 } })), false, 'a one-part legend under the band');
  assert.equal(form(view), false, 'the full legend under the band');
});

test('the counts row: theme captions cut first, then the default captions, then the wait, never a count', () => {
  const row = (v: PaneView, profile: Theme) => column(open(v, H_FLOOR + COLUMN_AT, profile)).find((l) => / tools/.test(l));
  // The default captions are the spec's words and are never cut: at `H_FLOOR` the 40-cell row drops its wait.
  assert.equal(row(view, plain), 'ACTIVITY 11 tools   FILES 6');
  assert.equal(column(open(view, 40 + COLUMN_AT))[2], 'ACTIVITY 11 tools  4.2s waited   FILES 6', 'with room, the wait');
  assert.equal(row(view, socrates), 'QUES… 11 tools  4.2s waited   TEXTS… 6', 'the theme captions cut, the wider first');
  const busy = tweak({ activity: { tool_calls: 1_000_000, waited_ms: 25_200_000 } });
  assert.equal(row(busy, socrates), 'ACTIVITY 1000000 tools   FILES 6', 'then the default captions, then the wait dropped whole');
  assert.equal(row(busy, plain), 'ACTIVITY 1000000 tools   FILES 6');
  const vast = tweak({ activity: { tool_calls: 10 ** 15 } });
  assert.equal(row(vast, plain), '1000000000000000 tools   FILES 6', 'then the activity caption; the counts never cut');
});

test('frame passes the widest ordinal in the view, which row 1 reserves', () => {
  let serial = 0;
  const T0 = 1_794_873_600_000;
  const ev = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({ spec: 'agent-pane-event/0.3', event_id: `w${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'] });
  const name = 'n'.repeat(90);
  const spawn = (agent: string, t: number) => ev(agent, 'agent_spawned', t, { agent: { name, agent_type: 'explorer' }, task_summary: 'look' });
  const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
  const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
  const top = (events: PaneEvent[]) => frame(foldAll(NO_FACTS, events), HEALTH, T0 + 5_000, { cols: 80, rows: 30 }, { cursor: 'a', selected: 'a' }, STATUS, LOOKS).rows.find((r) => r.includes('nnn')) ?? '';
  const alone = top([spawn('a', T0)]);
  const shared = top([spawn('a', T0), spawn('b', T0 + 100)]);
  assert.equal(alone.indexOf('…') - shared.indexOf('…'), cells(' #2'), `agent a has no ordinal; its title gives #2's reserve\n${alone}\n${shared}`);
});

test('row 1 reserves the widest ordinal in the view, so a late name cannot change the title\'s cut', () => {
  const titled: Theme = { theme_id: 't', display: { title: 'T'.repeat(80) } };
  const cut = (more: Partial<Surface>) => (column(open(view, 78, titled, more))[0] ?? '').indexOf('…');
  assert.equal(cut({}) - cut({ ordinal: cells('#12') }), cells(' #12'), 'the title gives the reserve its cells');
});

test('d2: the harness name\'s cut is decided against the elapsed reserve, not the current elapsed time (D286)', () => {
  // A name that fits beside a 3-cell elapsed time and not beside the 8-cell reserve, at 80 columns.
  const inside = 78;
  const left = inside - COLUMN_AT - 2 - DURATION_CELLS - 2 - STATE_RESERVE;
  const name = 'n'.repeat(left - 5 - 2 - 7 + 4);
  const v = tweak({ identity: { name } });
  const theme: Theme = { theme_id: 't', display: { title: 'Title' } };
  const rows = (ms: number) => column(open(v, inside, theme, {}, ms));
  assert.equal(rows(41_000)[0]?.split('  ')[1], rows(3_599_000)[0]?.split('  ')[1], 'the same cut at 41s as at 59m 59s');
  assert.ok(rows(41_000)[0]?.includes('…'), `cut: ${rows(41_000)[0]}`);
  assert.equal(rows(41_000).length, rows(3_599_000).length);
});

test('d3: the header\'s elapsed time and the open band read one life', () => {
  const T0 = 1_794_873_600_000;
  let serial = 0;
  const ev = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({ spec: 'agent-pane-event/0.3', event_id: `o${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'] });
  const calls = (agent: string, t: number, n: number) =>
    Array.from({ length: n }, (_, i) => [
      ev(agent, 'tool_call', t + 1000 + i * 4000, { call_id: `${agent}${i}`, tool: 'Read', phase: 'start' }),
      ev(agent, 'tool_call', t + 2500 + i * 4000, { call_id: `${agent}${i}`, phase: 'end' }),
    ]).flat();
  const spawn = (agent: string, t: number) => ev(agent, 'agent_spawned', t, { agent: { name: `scout-${agent}`, agent_type: 'explorer' }, task_summary: 'look' });
  const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
  const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
  const rows = (events: PaneEvent[], now: number, ui: object = { cursor: 'a', selected: 'a' }, vp = { cols: 120, rows: 40 }) => frame(foldAll(NO_FACTS, events), HEALTH, now, vp, ui, STATUS, LOOKS).rows;
  const top = (r: readonly string[]) => r.find((l) => /scout-a/.test(l)) ?? '';
  const hasNow = (r: readonly string[]) => r.some((l) => /│ +0s .* now/.test(l));
  // Done: the life ends at the stop, however long after it is looked at.
  const done = [spawn('a', T0), ...calls('a', T0, 3), ev('a', 'agent_done', T0 + 641_000)];
  for (const now of [T0 + 700_000, T0 + 9_000_000]) assert.match(top(rows(done, now)), /10m 41s {2}■ DONE│$/, String(now));
  assert.ok(!hasNow(rows(done, T0 + 700_000)), 'a done band does not say now');
  // The band's end label is the same duration (recorder spec §6.9; d3's end-label half, P-c2a2).
  const endOf = (r: readonly string[]) => r.find((l) => /│ +0s /.test(l))?.replace(/│$/, '').trimEnd() ?? '';
  for (const now of [T0 + 700_000, T0 + 9_000_000]) assert.ok(endOf(rows(done, now)).endsWith(' 10m 41s'), endOf(rows(done, now)));
  // Live: the header ticks and the band says now.
  const live = [spawn('a', T0), ...calls('a', T0, 3)];
  assert.match(top(rows(live, T0 + 41_000)), / 41s  ● WORKING│$/);
  assert.match(top(rows(live, T0 + 42_000)), / 42s  ● WORKING│$/);
  assert.ok(hasNow(rows(live, T0 + 41_000)));
  // A bandless agent has a life all the same.
  assert.match(top(rows([spawn('a', T0)], T0 + 5_000)), / 5s  ● WORKING│$/);
  // Stalled with no call open, 11 quiet minutes: the open pane runs to now; its grid member ends at its last event.
  const quiet = T0 + 12_500 + 11 * 60_000;
  // The state carries its quiet time, since the agent's last event (Alex 2026-11-23, d15).
  assert.match(top(rows(live, quiet)), / 11m 12s  ◌ STALLED 11m│$/, top(rows(live, quiet)));
  assert.ok(hasNow(rows(live, quiet)), 'the open band still says now');
  const grid = rows([...live, spawn('b', T0 + 500), ...calls('b', T0 + 500, 3)], quiet, {}, { cols: 200, rows: 50 });
  assert.match(top(grid), / 10s  ◌ STALLED 11m│/, `the grid member ends at its last event, +10.5 s (D212)\n${grid.join('\n')}`);
  // Quiet past 6 hours with nothing open: the time drops back to the last event, and the stall says how
  // long it has been quiet beside it, as a held prompt does below (Alex 2026-11-23, d15). Control: just
  // under the cap, the time still runs to now.
  const capped = T0 + 12_500 + 6 * 3_600_000 + 30_000;
  assert.match(top(rows(live, capped)), / 10s  ◌ STALLED 6h│$/, top(rows(live, capped)));
  assert.match(top(rows(live, capped - 60_000)), / 5h 59m  ◌ STALLED 5h│$/, top(rows(live, capped - 60_000)));
  // Quiet 6 hours, holding a prompt: the life ends at the last event, on the open pane and as a grid member.
  const asking = [...live, ev('a', 'blocked', T0 + 12_600, { block_id: 'p', subject: 'Bash' })];
  const late = T0 + 12_600 + 7 * 3_600_000;
  assert.match(top(rows(asking, late)), / 12s  ⏸ BLOCKED 7h│$/, top(rows(asking, late)));
  assert.ok(!hasNow(rows(asking, late)), 'capped: the band no longer says now');
  assert.ok(endOf(rows(asking, late)).endsWith(' 12s'), `capped: the band's end label is the duration: ${endOf(rows(asking, late))}`);
  const lateGrid = rows([...asking, spawn('b', T0 + 500), ...calls('b', T0 + 500, 3)], late, {}, { cols: 200, rows: 50 });
  assert.match(top(lateGrid), / 12s  ⏸ BLOCKED 7h│/, lateGrid.join('\n'));
  // A grid focus member whose wave outlives it draws its own life, not the wave's.
  const wave = [spawn('a', T0), ...calls('a', T0, 1), ev('a', 'agent_done', T0 + 5_000), spawn('b', T0 + 1_000), ...calls('b', T0 + 1_000, 20)];
  assert.match(top(rows(wave, T0 + 90_000, {}, { cols: 200, rows: 50 })), / 5s {2}■ DONE│/);
  // Once the wave has ended, the member's header says its own life and its band's end label the wave's: two values.
  const ended = rows([...wave, ev('b', 'agent_done', T0 + 85_000)], T0 + 90_000, {}, { cols: 200, rows: 50 });
  const member = ended.slice(ended.findIndex((l) => /scout-a/.test(l)));
  assert.match(top(member), / 5s {2}■ DONE│/);
  assert.ok(/ 1m 25s *│/.test(member.find((l) => /│ +0s /.test(l)) ?? ''), member.join('\n'));
  // No span, or a backwards one, draws `—`.
  assert.match(open(view, 118, plain, { life: { start: born, end: born - 1, live: false, held: false } })[0] ?? '', / — {2}● WORKING$/);
  assert.match(open(view, 118, plain, { life: { start: born, end: Number.NaN, live: false, held: false } })[0] ?? '', / — {2}● WORKING$/);
});

test('d5 (focus): BESIDE\'s regions draw in the header\'s column, every other under the band', () => {
  assert.deepEqual(BESIDE, { focus: ['token_meter', 'counters'], card: ['token_meter', 'findings'] });
  const lines = withBand(view, 118);
  const at = bandRow(lines);
  const above = lines.slice(0, at).join('\n');
  const below = lines.slice(at).join('\n');
  for (const part of ['ACTIVITY 11 tools', '› Read src/auth/session.ts', '5 read · 1 written', 'TOKENS 51.0k']) {
    assert.ok(above.includes(part) && !below.includes(part), `${part} beside the sprite, once`);
  }
  // Live (§6.6): the ledger's rows without a second count, then the findings and the report as states.
  for (const part of ['docs/auth-design.md', 'FINDINGS 2 reported   REPORT ready']) assert.ok(below.includes(part) && !above.includes(part), `${part} under the band`);
  assert.ok(above.includes('FILES 6') && !below.includes('FILES'), 'the files count once, on the counts row');
  // Done: the findings under their caption and the report rule.
  const done = withBand(tweak({ status: { signal: 'done', stop: 'handback' } }), 118);
  const under = done.slice(bandRow(done)).join('\n');
  for (const part of ['FINDINGS  2 reported', '— REPORT — 4.1 kB · transcript · 3f9a5d1c —']) assert.ok(under.includes(part), `${part} under the band, done`);
  assert.equal(DEFAULT_LAYOUT.spec, 'agent-pane-layout/0.2', 'the layout format is unchanged (D224)');
});

test('d6: two themes with the same fields draw the same rows in the same places', () => {
  const wide: Theme = {
    theme_id: 'wide',
    display: { title: 'Ｗ'.repeat(16), epigraph: 'e'.repeat(60) },
    status_words: { working: 'w'.repeat(20) },
    voice: { labels: { counters: 'C'.repeat(20), file_ledger: 'F'.repeat(20), findings: 'G'.repeat(20), report: 'R'.repeat(20) } },
  };
  const narrow: Theme = { theme_id: 'narrow', display: { title: 'Abc', epigraph: 'eee' }, status_words: { working: 'wrk' }, voice: { labels: { counters: 'Ctr', file_ledger: 'Fil', findings: 'Fnd', report: 'Rpt' } } };
  const shape = (lines: readonly string[]) => lines.map((l) => (l === '' ? 'blank' : l.startsWith(' '.repeat(COLUMN_AT)) ? 'column' : l.startsWith('─') ? 'rule' : 'body'));
  for (const inside of [78, 118, 158]) {
    const a = withBand(view, inside, wide);
    const b = withBand(view, inside, narrow);
    assert.deepEqual(shape(a.slice(0, bandRow(a) + 1)), shape(b.slice(0, bandRow(b) + 1)), `${inside}\n${a.join('\n')}\n---\n${b.join('\n')}`);
    assert.equal(bandRow(a), bandRow(b), `${inside}: the band starts on one row`);
  }
});

test('d7: row 1 at 80 columns (D286: one row, the harness name cut first)', () => {
  const inside = 78;
  const W = inside - COLUMN_AT;
  const left = W - 2 - DURATION_CELLS - 2 - STATE_RESERVE;
  const long = 'x'.repeat(100) + 'agent-tail-end-0123456789';
  const theme: Theme = { theme_id: 't', display: { title: 'A very long themed title that cannot fit beside' } };
  const v = tweak({ identity: { name: long } });
  const [top, next] = column(open(v, inside, theme, { ordinal: 2 }, 641_000));
  // The name is dropped, so the title only shrinks: the version stays (§6.5's cut order), and no row 1a.
  assert.match(top ?? '', /^A very long .*… #2 {2}1\.3\.5 +10m 41s {2}● WORKING$/, `the title cut, the ordinal, elapsed and state whole: ${top}`);
  assert.ok(!(next ?? '').includes('agent-tail-end'), `no row 1a: ${next}`);
  assert.deepEqual(column(open(v, inside, theme, { ordinal: 2 }, 41_000)).slice(0, 1), column(open(v, inside, theme, { ordinal: 2 }, 641_000)).slice(0, 1).map((l) => l.replace('10m 41s', '    41s')), 'the same choice at 41s');
  // A name exactly as wide as row 1 holds beside the reserves is whole; one cell wider is cut from the right.
  const fits = 'f'.repeat(left - 3 - cells(' #2') - 2 - 7);
  const short: Theme = { theme_id: 's', display: { title: 'Abc' } };
  const whole = column(open(tweak({ identity: { name: fits } }), inside, short, { ordinal: 2 }));
  assert.match(whole[0] ?? '', new RegExp(`^Abc #2  ${fits}  1\\.3\\.5 `), whole[0]);
  const cut = column(open(tweak({ identity: { name: `${fits}f` } }), inside, short, { ordinal: 2 }));
  assert.match(cut[0] ?? '', new RegExp(`^Abc #2  ${fits.slice(1)}…  1\\.3\\.5 `), `one cell wider: cut from the right, on row 1: ${cut[0]}`);
  // A themed working word of 24 characters gives way to the spec's word and does not move the name.
  const wordy: Theme = { theme_id: 'w', display: { title: 'Abc' }, status_words: { working: 'w'.repeat(24) } };
  const fallen = column(open(tweak({ identity: { name: fits } }), inside, wordy, { ordinal: 2 }));
  assert.match(fallen[0] ?? '', / {2}● WORKING$/, fallen[0]);
  assert.match(fallen[0] ?? '', new RegExp(`^Abc #2  ${fits} `), 'the name keeps its cells');
});

test('d4: the §6.2 rows H draws', () => {
  const inside = 118;
  const rows = (v: PaneView, profile: Theme = plain, more: Partial<Surface> & { ordinal?: number } = {}) => column(open(v, inside, profile, more));
  // D74: the version goes before the title is cut under 3 cells.
  const narrow = H_FLOOR + COLUMN_AT;
  const titled: Theme = { theme_id: 't', display: { title: 'Titled' } };
  const versioned = column(open(view, narrow, titled, { ordinal: 2 }));
  assert.ok(!versioned[0]?.includes('1.3.5') && /^Ti/.test(versioned[0] ?? ''), `the version dropped, the title at its floor: ${versioned[0]}`);
  // D83, D129: `#2` drawn when the title is cut.
  assert.match(versioned[0] ?? '', /^\S+ #2 /);
  // D128: a tally that does not fit leaves its row blank, the rows under it unmoved.
  const heavy = tweak({ activity: { reads: 10 ** 12, writes: 10 ** 12, bash: 10 ** 12, mcp: 10 ** 12, other: 10 ** 12 } });
  const blank = column(open(heavy, narrow));
  const at = blank.findIndex((l) => l.startsWith('›')) + 1;
  assert.equal(blank[at], '', 'the tally row kept blank');
  assert.ok(blank[at + 1]?.startsWith('TOKENS'), 'the meter row where it was');
  // D107: the error kind on the lead row, as a fact, not quoted.
  assert.equal(rows(tweak({ status: { signal: 'error', error_kind: 'server_error' } }), socrates)[1], 'server_error');
  // D121: `Agent` with no theme and no name.
  assert.match(rows(tweak({ identity: { name: '?' } }))[0] ?? '', /^Agent {2}\? /);
  // D130: the action on its own row, the tally's row under it.
  const r = rows(view);
  assert.equal(r[r.findIndex((l) => l.startsWith('› Read')) + 1], '5 read · 1 written · +41 bash');
  // D192, D328: the space six rows tall, holding the sprite exactly (U20a-2), then the gap.
  const space = open(view, inside, socrates);
  const art = spriteLines(applyLayout(layout, view, socrates, { tier: 'focus' }).regions[0] as HeaderNode).map((l) => l.text);
  assert.deepEqual(space.slice(0, 6).map((line) => line.slice(0, SPRITE_COLS)), art);
  for (const line of space.slice(0, 6)) assert.equal(line.slice(SPRITE_COLS, COLUMN_AT).trim(), '', 'the gap stays blank');
  // D124, D205: `~` and `— waited` on the counts row.
  assert.ok(rows(tweak({ activity: { tally_estimated: true, waited_estimated: true } })).some((l) => /^ACTIVITY ~11 tools {2}~4\.2s waited {3}FILES 6$/.test(l)));
  assert.ok(rows(tweak({ activity: { waited_ms: null } })).some((l) => /^ACTIVITY 11 tools {2}— waited {3}FILES 6$/.test(l)));
  // D163: `TOKENS` under a theme with labels.
  assert.ok(rows(view, socrates).some((l) => l.startsWith('TOKENS 51.0k')));
  // D38, D57, D136, D137: `■ INTERRUPTED` under a theme with a done word.
  assert.match(rows(tweak({ status: { signal: 'done', stop: 'interrupt' } }), socrates)[0] ?? '', / {2}■ INTERRUPTED$/);
  // D26, D175, D182: no bar without its legend, in either form.
  for (const w of [118, BAR_BESIDE + COLUMN_AT]) {
    const all = open(view, w).join('\n');
    assert.equal(/[█▓▒▚]{20}/.test(all), /█ input 12/.test(all), `${w}`);
  }
});

test('b4, P-c2a1: a live open pane one second later changes only its times: the elapsed time, the action\'s age, the band\'s axis, and ⋯ to now', () => {
  let serial = 0;
  const T0 = 1_794_873_600_000;
  const ev = (type: string, t: number, data: object = {}): PaneEvent => ({ spec: 'agent-pane-event/0.3', event_id: `s${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: 'a', type, data: data as PaneEvent['data'] });
  const events = [
    ev('agent_spawned', T0, { agent: { name: 'scout', agent_type: 'explorer' }, task_summary: 'look' }),
    ev('tool_call', T0 + 1000, { call_id: 'c1', tool: 'Read', phase: 'start' }),
    ev('tool_call', T0 + 2500, { call_id: 'c1', phase: 'end' }),
  ];
  const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
  const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
  const rows = (now: number) => frame(foldAll(NO_FACTS, events), HEALTH, now, { cols: 120, rows: 40 }, { cursor: 'a', selected: 'a' }, STATUS, LOOKS).rows;
  const a = rows(T0 + 20_000);
  const b = rows(T0 + 21_000);
  const changed = a.map((row, n) => (row === b[n] ? null : n)).filter((n) => n !== null);
  const top = a.findIndex((r) => r.includes('scout'));
  const action = a.findIndex((r) => r.includes('› Read'));
  const axis = a.findIndex((r) => /│ +0s .*now/.test(r));
  // The result at 2.5 s is the newest line, so a request is open and `⋯` runs to now (D277).
  const spend = a.findIndex((r) => r.includes('│ spend '));
  assert.deepEqual(changed, [top, action, axis, spend], `rows ${changed.join(', ')} changed\n${a.join('\n')}\n---\n${b.join('\n')}`);
  const dots = (row: string) => [...row].filter((c) => c === '⋯').length;
  assert.equal((a[spend] ?? '').replaceAll('⋯', ' '), (b[spend] ?? '').replaceAll('⋯', ' '), 'the spend row: its ⋯ cells, and nothing else');
  assert.equal(dots(b[spend] ?? ''), dots(a[spend] ?? '') + 1, 'one cell longer, from the same start');
  assert.equal((a[spend] ?? '').indexOf('⋯'), (b[spend] ?? '').indexOf('⋯'));
  assert.equal((a[top] ?? '').replace(' 20s ', ' 21s '), b[top], 'row 1: the elapsed time, and nothing else');
  assert.equal((a[action] ?? '').replace('Read 17s', 'Read 18s'), b[action], 'the action: its age, and nothing else');
});

// P-c2a2: under the band (recorder spec §6.6), the axis (§6.9), and untrusted text through paint (d13(b)).

const stopped = (more: Tweak = {}) => tweak({ ...more, status: { signal: 'done', stop: 'handback', ...more.status } });
const underOf = (lines: readonly string[]) => lines.slice(lines.findLastIndex((l) => l.startsWith('─')) + 1);
const indexOf = (lines: readonly string[], test: (l: string) => boolean, what: string) => {
  const at = lines.findIndex(test);
  assert.ok(at >= 0, `${what}\n${lines.join('\n')}`);
  return at;
};

test('d9: done, under the band in §6.6\'s order, from the verdict to the closing', () => {
  const look = { theme_id: 'v', voice: { closing: 'The end.' } } as Theme;
  const body = { label: 'handback', lines: ['BODY'] };
  const under = underOf(withBand(stopped({ report: { source: 'handback' } }), 118, look, 641_000, { report: body }));
  const order = [
    indexOf(under, (l) => l === '(handback) UNEXAMINED: two commitments rest on nothing.', 'the verdict'),
    indexOf(under, (l) => l.startsWith('FINDINGS  2 reported'), 'the findings caption'),
    indexOf(under, (l) => l === '  ▲ token expiry depends on the server clock', 'a finding'),
    indexOf(under, (l) => l.includes('src/auth/session.ts'), 'a ledger row'),
    indexOf(under, (l) => l === '— REPORT — 4.1 kB · transcript · 3f9a5d1c —', 'the rule'),
    indexOf(under, (l) => l === 'handback', 'the body\'s label'),
    indexOf(under, (l) => l === 'BODY', 'the body'),
    indexOf(under, (l) => l === '  — The end.', 'the closing'),
    indexOf(under, (l) => /^[█▓▒▚]{20}/.test(l), 'the bar'),
  ];
  assert.deepEqual(order, [...order].sort((a, b) => a - b), `in order\n${under.join('\n')}`);
  // The ledger's count is on the counts row: under the band its rows and key, no second `FILES 6`.
  assert.ok(!under.some((l) => l.startsWith('FILES')), under.join('\n'));
  // Done reads the stop, not the state cell: an agent that errored after its stop still shows its verdict.
  const failed = underOf(withBand(stopped({ status: { signal: 'error', error_kind: 'server_error' }, report: { source: 'handback' } }), 118));
  assert.equal(failed[0], '(handback) UNEXAMINED: two commitments rest on nothing.', failed.join('\n'));
});

test('d9: live, the ledger\'s rows, then the stalled tail or the one-line states, then the bar', () => {
  const pending = { findings: { state: 'pending' as const, trust: null, count: 0, items: [] } };
  const live = underOf(withBand({ ...tweak(pending), report: null }, 118));
  const states = indexOf(live, (l) => l === 'FINDINGS pending   REPORT pending', 'the states line');
  assert.ok(indexOf(live, (l) => l.includes('src/auth/session.ts'), 'a ledger row') < states);
  assert.ok(indexOf(live, (l) => /^[█▓▒▚]{20}/.test(l), 'the bar') > states);
  // A woken agent with a ready report.
  assert.ok(underOf(withBand(tweak(pending), 118)).includes('FINDINGS pending   REPORT ready'));
  // Themed, the captions are the theme's.
  assert.ok(underOf(withBand({ ...tweak(pending), report: null }, 118, socrates)).includes('OBJECTIONS pending   THE DIALOGUE pending'));
  // Stalled with no report: the labelled tail in the states' place (D100).
  const stalled = underOf(withBand({ ...tweak({ status: { signal: 'stalled' } }), report: null }, 118, plain, 41_000, { report: { label: 'read with no stop: final text', lines: ['last words'] } }));
  const tail = indexOf(stalled, (l) => l === 'read with no stop: final text', 'the tail\'s label');
  assert.equal(stalled[tail + 1], 'last words');
  assert.ok(!stalled.some((l) => l.includes('pending')), stalled.join('\n'));
});

test('d9: every verdict carries its source, and `(source unknown)` for a fact with none', () => {
  const verdict = (source: unknown) => underOf(withBand(stopped({ report: { source } as Partial<PaneView['report']> }), 118))[0];
  assert.equal(verdict('handback'), '(handback) UNEXAMINED: two commitments rest on nothing.');
  assert.equal(verdict('final_text'), '(final text) UNEXAMINED: two commitments rest on nothing.');
  assert.equal(verdict('transcript_tail'), '(transcript tail) UNEXAMINED: two commitments rest on nothing.');
  assert.equal(verdict(null), '(source unknown) UNEXAMINED: two commitments rest on nothing.');
  // Cut from its end: the prefix is drawn whole.
  const narrow = underOf(withBand(stopped({ report: { source: 'handback' } }), 30))[0] ?? '';
  assert.ok(narrow.startsWith('(handback) ') && narrow.endsWith('…'), narrow);
  // No verdict, no line.
  assert.ok(!underOf(withBand(stopped({ report: { verdict_summary: null, source: 'handback' } }), 118)).some((l) => l.startsWith('(')));
});

test('d9: the report rule keeps its id whole at 56 columns with a 20-character label, the label dropped first', () => {
  const labelled = { theme_id: 'r', voice: { labels: { report: 'R'.repeat(20) } } } as Theme;
  const rule = (inside: number) => underOf(withBand(stopped(), inside, labelled)).find((l) => l.includes('3f9a5d1c')) ?? '';
  assert.equal(rule(57), `— ${'R'.repeat(20)} — 4.1 kB · transcript · 3f9a5d1c —`);
  assert.equal(rule(56), '— 4.1 kB · transcript · 3f9a5d1c —');
});

test('d4: the §6.2 rows under the band', () => {
  // D79, D142, D179: a floor is a floor, and no count is `not counted`.
  const items = Array.from({ length: 8 }, (_, n) => ({ severity: 'low', title: `t${n}` }));
  const cut = underOf(withBand(stopped({ findings: { count: 13, cut: true, items } }), 118));
  assert.ok(cut.some((l) => /^FINDINGS {2}13\+ reported {2}○ 8\+ low$/.test(l)), cut.join('\n'));
  assert.equal(cut.filter((l) => /^ {2}○ t\d$/.test(l)).length, 8);
  assert.ok(underOf(withBand(stopped({ findings: { state: 'unavailable', trust: null, count: 0, items: [] } }), 118)).some((l) => l === 'FINDINGS  not counted'));
  // D174: a body line as wide as the pane.
  const wide = underOf(withBand(stopped(), 100, plain, 641_000, { report: { label: 'handback', lines: ['w'.repeat(100)] } }));
  assert.ok(wide.includes('w'.repeat(100)), 'the body fills the pane');
  // D183 (7): above (d9's rule test). D188, D208: no rails: the tools lane is blank between calls.
  const band = withBand(stopped(), 118);
  const tools = band.find((l) => /^ tools /.test(l)) ?? '';
  assert.ok(tools !== '' && !tools.includes('·'), tools);
});

test('d4, D82: scrolled to the end, an open pane\'s body\'s last line shows, below the band', () => {
  const T0 = 1_794_873_600_000;
  let serial = 0;
  const ev = (type: string, t: number, data: object = {}): PaneEvent => ({ spec: 'agent-pane-event/0.3', event_id: `s${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: 'a', type, data: data as PaneEvent['data'] });
  const events = [
    ev('agent_spawned', T0, { agent: { name: 'scout', agent_type: 'explorer' } }),
    ev('tool_call', T0 + 1000, { call_id: 'c', tool: 'Read', phase: 'start' }),
    ev('tool_call', T0 + 2000, { call_id: 'c', phase: 'end' }),
    ev('agent_done', T0 + 3000),
    ev('report_ready', T0 + 3000, { report_id: 'r', bytes: 10, sha256: '0'.repeat(64), store: 'transcript', locator: 'x', findings: 'known', items: [], verdict_summary: 'PASS', source: 'handback' }),
  ];
  const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
  const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
  const body = new Map([['a', { label: 'handback', lines: Array.from({ length: 60 }, (_, n) => `line ${n}`) }]]);
  const rows = frame(foldAll(NO_FACTS, events), HEALTH, T0 + 9000, { cols: 80, rows: 24 }, { cursor: 'a', selected: 'a', scroll: 10_000 }, STATUS, LOOKS, body).rows;
  assert.ok(rows.some((r) => r.includes('line 59')), rows.join('\n'));
});

test('d13(b): raw theme text and agent text through paint and compose: nothing hidden drawn, the state cell and elapsed time where they were measured', () => {
  const T0 = 1_794_873_600_000;
  const H = '\u001b[31m\u202e\u200b\u034f\ufe0f\u180b';
  let serial = 0;
  const ev = (type: string, t: number, data: object = {}): PaneEvent => ({ spec: 'agent-pane-event/0.3', event_id: `h${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: 'a', type, data: data as PaneEvent['data'] });
  // Raw, past every cleaning stage: the events go straight to `fold`, the theme past validation.
  const raw = {
    theme_id: 'raw',
    display: { title: `T${H}itle`, epigraph: `E${H}pi` },
    status_words: { done: `d${H}n` },
    voice: { labels: { counters: `C${H}T`, file_ledger: `F${H}L`, findings: `G${H}F`, report: `R${H}P` }, closing: `c${H}l` },
    sprite: { glyph: 'g' },
  } as Theme;
  const events = (name: string) => [
    ev('agent_spawned', T0, { agent: { name, agent_type: 'explorer' }, task_summary: `t${H}ask` }),
    ev('tool_call', T0 + 1000, { call_id: 'c', tool: 'Read', phase: 'start' }),
    ev('file_touched', T0 + 1100, { path: `p${H}ath.ts`, op: 'read' }),
    ev('tool_call', T0 + 2000, { call_id: 'c', phase: 'end' }),
    ev('agent_done', T0 + 4000),
    ev('report_ready', T0 + 4000, { report_id: 'r', bytes: 10, sha256: '0'.repeat(64), store: 'transcript', locator: 'x', findings: 'known', items: [{ title: `f${H}t`, severity: 'high' }], verdict_summary: `V${H}erdict`, source: 'handback' }),
  ];
  const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
  const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', raw]]) };
  const cols = 120;
  const draw = (name: string) => frame(foldAll(NO_FACTS, events(name)), HEALTH, T0 + 9000, { cols, rows: 40 }, { cursor: 'a', selected: 'a' }, STATUS, LOOKS).rows;
  const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u034f\u180b-\u180f\u200b-\u200f\u202a-\u202e\ufe00-\ufe0f]/u;
  for (const rows of [draw(`x${H}y`), draw(`${'n'.repeat(140)}${H}`)]) {
    for (const [n, row] of rows.entries()) {
      assert.ok(!HIDDEN.test(row), JSON.stringify(row));
      // The view line is not padded; every row of the pane fills its rectangle exactly.
      if (n > 0) assert.equal(cells(row), cols, `no cell outside the pane's rectangle: ${row}`);
    }
    const top = rows[2] ?? '';
    assert.ok(/ 4s {2}■ D�\[31M�{5}N│$/.test(top), `the elapsed time and the state cell end at the border: ${top}`);
  }
  // The harness name by width (D232, D286; run #38): hostile text at the HEAD of a name wider than W, which a
  // cut from the right draws: a state cell's words, U+2800 padding (not whitespace, so D230 keeps it) before
  // them, fullwidth and CJK characters. Row 1 is drawn, fills the pane exactly, and its last 31 cells (the
  // elapsed time's and the state cell's reserves and their gaps) hold only the real elapsed time and state.
  // No row 1a carries the name.
  const heads: [string, string][] = [
    ['■ done 4m 12s' + 'm'.repeat(140), '■ done'],
    ['\u2800'.repeat(30) + '■ done 4m 12s' + 'm'.repeat(100), '\u2800'],
    ['Ｗ'.repeat(64), 'ＷＷ'],
    ['日'.repeat(64), '日日'],
  ];
  for (const [name, drawn] of heads) {
    const rows = draw(name);
    const row1 = (rows[2] ?? '').slice(1, -1);
    assert.equal(cells(rows[2] ?? ''), cols, `row 1 fills the pane exactly: ${JSON.stringify(row1)}`);
    assert.ok(row1.includes(drawn), `the hostile head is drawn on row 1, so this checks something: ${JSON.stringify(row1)}`);
    const reserves = Array.from(row1).slice(-(2 + DURATION_CELLS + 2 + STATE_RESERVE)).join('');
    assert.match(reserves, /^ {2,}4s {2}■ D�\[31M�{5}N$/, `the reserves hold only the real elapsed time and state: ${JSON.stringify(reserves)}`);
    assert.ok(!rows.slice(3).some((r) => r.includes(drawn)), `no row 1a: ${rows.slice(3, 5).join(' / ')}`);
  }
});
