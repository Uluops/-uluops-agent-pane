// DA-4 (dashboard spec §5.1, §5.2, §5.3, §7): the list, the header and the list key as a pure stage, and the row
// builder that hands it settled values. Each test names its control: the wrong rule it would catch. Where §7's DA-4
// row predates a later ruling (DB-114: your-turn door lines kept before asking ones), the test follows the ruling.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeList, textOf } from '../src/compose.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { DEEP_MS, LIVE_MS, Row, listRowOf, type Found, type Settled } from '../src/dashboard_rows.js';
import { type EmptyList,
  doorLine,
  FOLD_STOP,
  GROUPS,
  HEADLESS_STOP,
  INDENT,
  LIST_KEY,
  LIST_SHOWN,
  listFrame,
  REST_MIN,
  STRIP_MAX,
  tokens,
  type ListFrame,
  type ListRow,
  type ListView,
} from '../src/dashboard_view.js';
import type { Needs } from '../src/derive.js';
import { TURN_LINE_GRACE_MS, type TurnFacts } from '../src/ingest.js';
import { SESSIONS_SHOWN } from '../src/sessions.js';
import { DEPTHS } from '@uluops/agent-pane-theme/colour';
import { GREY, RESET, screenRows, sgr, styleOf, type HeaderSpan } from '../src/style.js';
import { LIST_MARKS } from '../src/words.js';
import { PAINT_MARKS } from '@uluops/agent-pane-theme/words';
import { back, NO_DOOR, row, sheet, sid, view } from './list-fixture.js';

const frame = (v: ListView, cols = 120, height = 40): ListFrame => listFrame(v, cols, height);
const body = (f: ListFrame) => f.lines.slice(1);
/** The row line of a session, by its id's head. */
const lineOf = (f: ListFrame, id: string) => f.lines.find((l) => l.slice(4, 12) === id.slice(0, 8));
const indexOf = (f: ListFrame, id: string) => f.lines.findIndex((l) => l.slice(4, 12) === id.slice(0, 8));
const spansAt = (f: ListFrame, y: number) => f.spans[y] ?? [];
const marked = (f: ListFrame, y: number, text: string) => {
  const line = f.lines[y] as string;
  const at = cells(line.slice(0, line.indexOf(text)));
  return spansAt(f, y).find((s) => s.at <= at && at < s.at + s.cells)?.mark ?? null;
};
const rule = (f: ListFrame, words: string) => f.lines.findIndex((l) => l.startsWith(` ${words}`));

// --- Groups, zones and order ------------------------------------------------------------------------------------

test('DA-4: six groups top to bottom, newest first-line time first within one (control: stalled above your turn dies)', () => {
  const rows = [
    row({ id: sid('0e0e0e0e'), state: 'ended', firstLineAt: 9, hookFault: 'hooks failed to record' }),
    row({ id: sid('0a0a0a0a'), state: 'open', firstLineAt: 9 }),
    row({ id: sid('01010101'), state: 'live', firstLineAt: 1 }),
    row({ id: sid('02020202'), state: 'live', firstLineAt: 2 }),
    row({ id: sid('05050505'), state: 'stalled', stalls: 1, firstLineAt: 9 }),
    row({ id: sid('07070707'), state: 'your-turn', firstLineAt: 9 }),
    row({ id: sid('08080808'), state: 'asking', firstLineAt: 1, ages: { mainBlocked: '5s' } }),
  ];
  const f = frame(view(rows));
  const order = ['08080808', '07070707', '05050505', '02020202', '01010101', '0a0a0a0a', '0e0e0e0e'].map((id) => indexOf(f, id));
  assert.ok(order.every((at) => at > 0), JSON.stringify(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.deepEqual(GROUPS, ['asking', 'your-turn', 'stalled', 'live', 'open', 'ended']);
});

test('DA-4: asking and your turn sit under WAITING ON YOU, a stalled row never does (control: needs-you as the zone predicate dies)', () => {
  const f = frame(view(sheet()));
  const waiting = rule(f, 'WAITING ON YOU');
  const rest = rule(f, 'EVERYTHING ELSE');
  assert.ok(waiting === 1 && rest > waiting);
  const stalledAt = f.lines.findIndex((l) => l.includes('◌ 1 stalled'));
  assert.ok(stalledAt > rest, 'stalled is under EVERYTHING ELSE');
  for (const l of f.lines.slice(waiting + 1, rest)) assert.ok(!l.startsWith('  ◌') && !l.startsWith('▸ ◌'), l);
});

test('DA-4: an empty waiting zone keeps its rule and says nothing waiting (control: the rule dropped, the second zone moves up)', () => {
  const f = frame(view([row({ id: sid('01010101') })]));
  assert.equal(rule(f, 'WAITING ON YOU'), 1);
  assert.equal(f.lines[2], `${' '.repeat(INDENT)}nothing waiting in the last 1h`);
  assert.equal(rule(f, 'EVERYTHING ELSE'), 3);
});

test('run #57, A2: prompts nothing can record take the place of nothing waiting, in a list and an empty one', () => {
  for (const rows of [[row({ id: sid('01010101') })], []]) {
    const f = frame({ ...view(rows), promptsUnseen: true });
    assert.equal(f.lines[2], `${' '.repeat(INDENT)}can't see who is asking: hooks are off`);
    assert.equal(rule(f, 'EVERYTHING ELSE'), 3);
  }
  // Someone is waiting: the zone lists them, and says nothing of what it cannot see.
  const busy = frame({ ...view([row({ state: 'your-turn', ages: { turn: '1m' } })]), promptsUnseen: true });
  assert.ok(!busy.lines.some((l) => l.includes("can't see who is asking")));
});

test('ship run #74: hooks that may be missing prompts take the place of nothing waiting; hooks that are off come first', () => {
  const said = (over: object) => frame({ ...view([row({ id: sid('01010101') })]), ...over }).lines[2]?.trim();
  assert.equal(said({ promptsUnsure: true }), 'nobody seen asking · the hooks may be missing some');
  assert.equal(said({ promptsUnsure: true, turnsUnseen: true }), 'nobody seen asking · the hooks may be missing some');
  assert.equal(said({ promptsUnsure: true, promptsUnseen: true }), "can't see who is asking: hooks are off");
});

test('ship run #75: a session the header counts unknown takes the place of nothing waiting', () => {
  const said = (rows: Parameters<typeof view>[0], over: object = {}) => frame({ ...view(rows), ...over }).lines[2]?.trim();
  const calm = row({ id: sid('01010101') });
  for (const over of [{ settled: false }, { failed: true }, { hookFault: 'hooks silent' }]) {
    assert.equal(said([calm, row({ id: sid('02020202'), ...over })]), 'nobody seen asking · 1 session unknown', JSON.stringify(over));
  }
  const failed = (id: string) => row({ id: sid(id), failed: true });
  assert.equal(said([failed('02020202'), failed('03030303')], { promptsEarlier: true, turnsUnseen: true }), 'nobody seen asking · 2 sessions unknown');
  assert.equal(said([calm], { promptsEarlier: true, turnsUnseen: true }), 'nobody seen asking · one from before the hooks went in would not show');
  assert.equal(said([calm, row({ id: sid('02020202'), failed: true, state: 'ended' })]), 'nothing waiting in the last 1h', 'an ended one asks nothing');
});

test('DA-4: WAITING ON YOU is bold with a waiting row and muted with none; EVERYTHING ELSE is muted (DB-94)', () => {
  const calm = frame(view([row()]));
  assert.deepEqual(spansAt(calm, 1)[0]?.mark, { emphasis: 'muted' });
  const busy = frame(view([row({ state: 'your-turn', ages: { turn: '1m' } })]));
  assert.deepEqual(spansAt(busy, 1)[0]?.mark, { emphasis: 'bold' });
  assert.deepEqual(spansAt(busy, rule(busy, 'EVERYTHING ELSE'))[0]?.mark, { emphasis: 'muted' });
  // The rule runs to the width, in one span, with no colour.
  assert.equal(cells(busy.lines[1] as string), 120);
  assert.equal(styleOf({ emphasis: 'bold' }, 'truecolor').fg, undefined);
});

test('DA-4: an empty window keeps both rules and reads no sessions in the last <since> (DB-77; run #73: rules dropped)', () => {
  const f = frame(view([], { since: '3d' }));
  assert.equal(rule(f, 'WAITING ON YOU'), 1);
  assert.equal(f.lines[2], `${' '.repeat(INDENT)}nothing waiting in the last 3d`);
  assert.equal(rule(f, 'EVERYTHING ELSE'), 3);
  assert.equal(f.lines[4], `${' '.repeat(INDENT)}no sessions in the last 3d`);
  assert.deepEqual(f.stops, []);
});

// --- A row's cells -----------------------------------------------------------------------------------------------

test('DA-4: cell order is mark, id, title, attention, counts, spend, age (DB-78)', () => {
  const r = row({ id: sid('91aa07c2'), title: 'Calibration', state: 'stalled', stalls: 2, ages: { row: '14m', stalled: '15m' }, counts: { running: 1, finished: 12 }, spend: { total: 204_000, estimated: false, available: true } });
  const l = lineOf(frame(view([r])), r.id) as string;
  const at = ['91aa07c2', 'Calibration', '◌ 2 stalled 15m', '1 running', '12 finished', '204k agent tok', '14m'].map((part) => l.indexOf(part, 3));
  assert.ok(at.every((x) => x >= 0), l);
  assert.deepEqual([...at].sort((a, b) => a - b), at, l);
  assert.equal(l.indexOf('◌'), 2, 'the mark sits after the cursor column');
  assert.equal(l.indexOf('Calibration'), INDENT, 'the title column is the door lines\' indent');
});

test('DA-4: marks: ⏸ asking, ◌ stalled, › your turn, ● live, blank open and ended (DB-59)', () => {
  const states = ['asking', 'stalled', 'your-turn', 'live', 'open', 'ended'] as const;
  const rows = states.map((state, n) => row({ id: sid(`${n}${n}${n}${n}${n}${n}${n}${n}`), state, hookFault: state === 'ended' ? 'x' : null, ages: { mainBlocked: '1s', turn: '1m' } }));
  const f = frame(view(rows));
  assert.deepEqual(
    rows.map((r) => (lineOf(f, r.id) as string)[2]),
    ['⏸', '◌', '›', '●', ' ', ' '],
  );
});

test('DA-4: a live row names its newest working agent; n working with no title; an open row is blank (DB-79)', () => {
  const one = row({ id: sid('01010101'), door: { ...NO_DOOR, working: { titles: ['Dieter Rams'], count: 1 }, newest: 'Dieter Rams' } });
  const more = row({ id: sid('02020202'), door: { ...NO_DOOR, working: { titles: ['Explore', 'Plan'], count: 3 }, newest: 'Explore' } });
  const nameless = row({ id: sid('03030303'), door: { ...NO_DOOR, working: { titles: [], count: 2 }, newest: null } });
  const open = row({ id: sid('04040404'), state: 'open', door: { ...NO_DOOR, working: { titles: ['Explore'], count: 1 }, newest: 'Explore' } });
  const f = frame(view([one, more, nameless, open]));
  assert.match(lineOf(f, one.id) as string, /Dieter Rams working/);
  assert.match(lineOf(f, more.id) as string, /Explore \+2 working/);
  assert.match(lineOf(f, nameless.id) as string, / 2 working /);
  assert.doesNotMatch(lineOf(f, open.id) as string, /working/);
});

test('DA-4: attention leads with the worst need; error is muted and neither sorted nor counted (control: error counted dies)', () => {
  const both = row({ id: sid('01010101'), state: 'asking', ages: { mainBlocked: '40s', agentBlocked: '2m' }, promptAt: 5 });
  const agent = row({ id: sid('02020202'), state: 'asking', ages: { agentBlocked: '2m' }, promptAt: 4 });
  const err = row({ id: sid('03030303'), state: 'live', error: true, firstLineAt: 5000 });
  const live = row({ id: sid('04040404'), state: 'live', firstLineAt: 4000 });
  const f = frame(view([both, agent, err, live]));
  assert.match(lineOf(f, both.id) as string, /main ⏸ BLOCKED 40s/);
  assert.match(lineOf(f, agent.id) as string, / ⏸ BLOCKED 2m/);
  assert.doesNotMatch(lineOf(f, agent.id) as string, /main/);
  assert.deepEqual(marked(f, indexOf(f, both.id), '⏸ BLOCKED'), { state: 'attention' }, 'a BLOCKED cell is attention');
  assert.deepEqual(marked(f, indexOf(f, err.id), '✖ error'), { emphasis: 'muted' });
  assert.ok(indexOf(f, err.id) < indexOf(f, live.id), 'error is not sorted: first-line time decides');
  assert.match(f.lines[0] as string, /⚠ 2 asking/);
});

test('DA-4: a waiting row draws no age; the rest keep it (DB-90; control: recency drawn on a waiting row dies)', () => {
  const ask = row({ id: sid('01010101'), state: 'asking', ages: { row: '9m', mainBlocked: '40s' } });
  const live = row({ id: sid('02020202'), ages: { row: '7m' } });
  const f = frame(view([ask, live]));
  assert.doesNotMatch(lineOf(f, ask.id) as string, /9m/);
  assert.match(lineOf(f, live.id) as string, /7m$/);
});

test('DA-4: counting reads counting and n agents; spend reads agent tok, ~ when estimated, — when none is available', () => {
  const counting = row({ id: sid('01010101'), settled: false, agents: 4, counts: null, spend: null, door: null });
  const est = row({ id: sid('02020202'), spend: { total: 57_400, estimated: true, available: true } });
  const none = row({ id: sid('03030303'), spend: { total: 0, estimated: false, available: false } });
  const f = frame(view([counting, est, none]));
  assert.match(lineOf(f, counting.id) as string, /counting +4 agents +counting/);
  assert.match(lineOf(f, est.id) as string, /~57k agent tok/);
  assert.match(lineOf(f, none.id) as string, /— agent tok/);
  assert.deepEqual([tokens(999), tokens(88_000), tokens(412_000), tokens(999_499), tokens(999_500), tokens(1_500_000)], ['999', '88k', '412k', '999k', '1.0M', '1.5M']);
});

test('DA-4: a failed row reads failed to read in its state group; a hook fault reads as a fault (§5.6, DB-34)', () => {
  const failed = row({ id: sid('01010101'), state: 'live', failed: true, firstLineAt: 1 });
  const hook = row({ id: sid('02020202'), state: 'open', hookFault: 'hooks failed to record' });
  const live = row({ id: sid('03030303'), state: 'live', firstLineAt: 9 });
  const f = frame(view([failed, hook, live]));
  assert.match(lineOf(f, failed.id) as string, /⚠ failed to read/);
  assert.match(lineOf(f, hook.id) as string, /⚠ hooks failed to record/);
  assert.ok(indexOf(f, live.id) < indexOf(f, failed.id) && indexOf(f, failed.id) < indexOf(f, hook.id), 'in their state groups');
  assert.match(f.lines[0] as string, /last 1h · 2 unknown/);
});

test('DA-4: every string a row carries passes clean before it is measured', () => {
  const r = row({ id: sid('01010101'), title: 'bad\u001b[31mtitle', door: { ...NO_DOOR, working: { titles: ['x\u0007y'], count: 1 }, newest: 'x\u0007y' } });
  const f = frame(view([r], { notices: [{ kind: 'drift', text: 'hooks\u001b refused' }] }));
  for (const l of f.lines) assert.doesNotMatch(l, /[\u0000-\u001f]/);
});

test('DA-4: a list title is never painted (DB-93; control: the title carries a mark dies)', () => {
  const f = frame(view(sheet()));
  for (const [y, l] of f.lines.entries()) {
    if (y === 0 || !/^[▸ ] [⏸◌›● ] [0-9a-f]{8}/.test(l)) continue;
    const muted = (spansAt(f, y)[0]?.mark as { emphasis?: string } | undefined)?.emphasis === 'muted';
    if (!muted) assert.equal(marked(f, y, l.slice(INDENT, INDENT + 3)), null, l);
  }
});

// --- Narrowing ---------------------------------------------------------------------------------------------------

test('DA-4: cells give way spend, then the finished count, then the title to its floor, then age', () => {
  const r = row({ id: sid('01010101'), title: 'A title of thirty cells, give or', state: 'live', ages: { row: '5m' } });
  const at = (cols: number) => lineOf(frame(view([r]), cols), r.id) as string;
  assert.match(at(120), /finished +12k agent tok +5m$/);
  assert.doesNotMatch(at(80), /agent tok/);
  assert.match(at(80), /finished +5m$/);
  assert.doesNotMatch(at(70), /finished/);
  assert.match(at(70), /A title of thirty cells, give or/);
  assert.match(at(60), /A title of thirty.*…/);
  assert.match(at(60), /5m$/);
  assert.doesNotMatch(at(36), /5m$/);
  assert.match(at(36), /^  ● 01010101 /, 'the mark and the id go last');
});

test('DA-4: a slug is cut keeping its tail within the view line\'s label room, a title from its end (DB-11)', () => {
  const slug = row({ id: sid('01010101'), title: null, slug: '-Users-aself-uluops-specifications' });
  assert.match(lineOf(frame(view([slug]), 80), slug.id) as string, /…uops-specifications/);
  assert.match(lineOf(frame(view([slug]), 120), slug.id) as string, /…f-uluops-specifications/);
});

// --- The cap -------------------------------------------------------------------------------------------------------

test('DA-4: the cap protects asking, then your turn, then stalled (DB-71; control: needs you protected alike cuts your-turn rows)', () => {
  const rows = [
    ...Array.from({ length: 15 }, (_, n) => row({ id: sid(`a${String(n).padStart(7, '0')}`), state: 'asking', ages: { mainBlocked: '1s' } })),
    ...Array.from({ length: 10 }, (_, n) => row({ id: sid(`b${String(n).padStart(7, '0')}`), state: 'your-turn', door: NO_DOOR })),
    ...Array.from({ length: 5 }, (_, n) => row({ id: sid(`c${String(n).padStart(7, '0')}`), state: 'stalled', stalls: 1 })),
  ];
  const f = frame(view(rows), 120, 80);
  assert.equal(f.stops.length, LIST_SHOWN);
  assert.equal(f.lines.filter((l) => /^[▸ ] ⏸/.test(l)).length, 15);
  assert.equal(f.lines.filter((l) => /^[▸ ] ›/.test(l)).length, 5);
  assert.equal(f.lines.filter((l) => /^[▸ ] ◌/.test(l)).length, 0);
  assert.equal(f.lines.at(-1), `${' '.repeat(INDENT)}+10 older`);
  assert.equal(LIST_SHOWN, SESSIONS_SHOWN, 'the cap is sessions\' own number');
});

test('DA-4: failed and hook-fault rows are protected after stalled; counting rows are not (control: 30 counting rows lift the cap)', () => {
  const counting = Array.from({ length: 30 }, (_, n) => row({ id: sid(`d${String(n).padStart(7, '0')}`), settled: false, counts: null, spend: null, firstLineAt: 100 + n }));
  const failed = row({ id: sid('0f0f0f0f'), failed: true, firstLineAt: 0 });
  const f = frame(view([...counting, failed]), 120, 80);
  assert.equal(f.stops.length, 20);
  assert.ok(f.stops.includes(failed.id), 'the failed row is kept above the cap');
  assert.equal(f.lines.at(-1), `${' '.repeat(INDENT)}+11 older`);
});

test('DA-4: rules and door lines do not count against the cap; a shut fold counts as one row (DB-85)', () => {
  const turns = Array.from({ length: 20 }, (_, n) => row({ id: sid(`b${String(n).padStart(7, '0')}`), state: 'your-turn', door: { ...NO_DOOR, back: back({ count: 1, known: 1, reported: 2 }), last: { title: 'Explore', findings: { state: 'known', count: 2, cut: false } } } }));
  const f = frame(view(turns), 120, 80);
  assert.equal(f.stops.length, 20);
  assert.ok(!f.lines.some((l) => l.includes('older')));
  const live = Array.from({ length: 18 }, (_, n) => row({ id: sid(`a${String(n).padStart(7, '0')}`) }));
  const ended = Array.from({ length: 5 }, (_, n) => row({ id: sid(`e${String(n).padStart(7, '0')}`), state: 'ended', endedAt: n }));
  const g = frame(view([...live, ...ended]), 120, 80);
  assert.equal(g.stops.length, 19);
  assert.equal(g.stops.at(-1), FOLD_STOP);
  assert.ok(!g.lines.some((l) => l.includes('older')));
});

// --- The headless row and the ended fold ------------------------------------------------------------------------

test('DA-4: the headless row sums counts and spend with ~ when any is unsettled or a last known state (DB-58)', () => {
  const h = (over: Partial<ListRow>) => row({ id: sid('d0d0d0d0'), headless: true, state: 'open', ...over });
  const exact = frame(view([h({ counts: { running: 1, finished: 2 } }), h({ counts: { running: 0, finished: 3 } })]));
  const line = exact.lines.find((l) => l.includes('2 headless')) as string;
  assert.match(line, / 1 running · 5 finished +24k agent tok/);
  const stale = frame(view([h({}), h({ stale: true })]));
  assert.match(stale.lines.find((l) => l.includes('2 headless')) as string, /~2 running · ~4 finished +~24k agent tok/);
  const counting = frame(view([h({}), h({ settled: false, counts: null, spend: null })]));
  assert.match(counting.lines.find((l) => l.includes('2 headless')) as string, /~1 running · ~2 finished +~12k/);
});

test('DA-4: an asking headless session puts the headless row in the waiting zone (DB-97; control: nothing waiting beside 1 asking)', () => {
  const f = frame(view([row({ id: sid('d1d1d1d1'), headless: true, state: 'asking', ages: { agentBlocked: '9s' } }), row({ id: sid('d2d2d2d2'), headless: true, state: 'open' })]));
  const at = f.lines.findIndex((l) => l.includes('2 headless'));
  assert.ok(at > rule(f, 'WAITING ON YOU') && at < rule(f, 'EVERYTHING ELSE'));
  assert.ok(!f.lines.some((l) => l.includes('nothing waiting')));
  assert.match(f.lines[0] as string, /⚠ 1 asking/);
  assert.equal(f.lines[at + 1]?.startsWith(' EVERYTHING'), true, 'the headless row draws no door line');
});

test('DA-4: expanded headless rows sit by their own state; a stalled one is under EVERYTHING ELSE (DB-107)', () => {
  const ask = row({ id: sid('d1d1d1d1'), headless: true, state: 'asking', ages: { agentBlocked: '9s' } });
  const stall = row({ id: sid('d2d2d2d2'), headless: true, state: 'stalled', stalls: 1 });
  const f = frame(view([ask, stall], { headlessOpen: true }));
  const rest = rule(f, 'EVERYTHING ELSE');
  assert.ok(indexOf(f, ask.id) < rest && indexOf(f, stall.id) > rest);
  assert.ok(f.lines.findIndex((l) => l.includes('2 headless')) < rest);
});

test('DA-4: an expanded asking headless session takes no second strip glyph and no second protection (DB-107, DB-113)', () => {
  const ask = row({ id: sid('d1d1d1d1'), headless: true, state: 'asking', ages: { agentBlocked: '9s' } });
  const f = frame(view([ask], { headlessOpen: true }));
  assert.match(f.lines[0] as string, /  ⏸ {2}/, 'one glyph for the headless row');
  assert.doesNotMatch(f.lines[0] as string, /⏸⏸/);
  const asks = Array.from({ length: 20 }, (_, n) => row({ id: sid(`a${String(n).padStart(7, '0')}`), state: 'asking', ages: { mainBlocked: '1s' } }));
  const first = { ...ask, firstLineAt: 5000 };
  const g = frame(view([...asks, first], { headlessOpen: true }), 120, 80);
  assert.ok(g.stops.includes(HEADLESS_STOP) && !g.stops.includes(first.id), 'the summary is protected, its expanded row is not');
});

test('DA-4: ended interactive rows fold into one muted line; ⏎ opens it; a failed ended row is drawn above it (DB-85, DB-98)', () => {
  const e1 = row({ id: sid('e1e1e1e1'), state: 'ended', endedAt: 10, ages: { row: '30m', ended: '30m' } });
  const e2 = row({ id: sid('e2e2e2e2'), state: 'ended', endedAt: 20, firstLineAt: 2000, ages: { row: '9m', ended: '9m' }, stale: true });
  const bad = row({ id: sid('e3e3e3e3'), state: 'ended', failed: true });
  const shut = frame(view([e1, e2, bad]));
  const fold = shut.lines.findIndex((l) => l.slice(INDENT).startsWith('+ 2 ended'));
  assert.ok(fold > 0 && indexOf(shut, bad.id) === fold - 1, 'the failed row sits just above the fold');
  assert.match(shut.lines[fold] as string, /~2 running · ~4 finished +~24k agent tok +9m$/);
  assert.deepEqual(spansAt(shut, fold)[0]?.mark, { emphasis: 'muted' });
  assert.equal(indexOf(shut, e1.id), -1);
  const open = frame(view([e1, e2, bad], { foldOpen: true }));
  const at = open.lines.findIndex((l) => l.slice(INDENT).startsWith('− 2 ended'));
  assert.ok(indexOf(open, e2.id) === at + 1 && indexOf(open, e1.id) === at + 2);
  assert.deepEqual(open.stops.slice(-3), [FOLD_STOP, e2.id, e1.id]);
});

// --- The door line -------------------------------------------------------------------------------------------------

const ASK = (asks: { main: boolean; agents: number; agent: string | null }, titles: string[], count = titles.length) =>
  row({ state: 'asking', ages: { mainBlocked: '1s' }, door: { ...NO_DOOR, asks, working: { titles, count }, newest: titles[0] ?? null } });
const TURN = (b: Parameters<typeof back>[0], title: string | null, state: 'known' | 'pending' | 'unavailable', n = 0, cut = false) =>
  row({ state: 'your-turn', door: { ...NO_DOOR, back: back(b), last: { title, findings: { state, count: n, cut } } } });

test('DA-4: the generator renders §5.1\'s examples exactly at 120 and at 80 columns (DB-101, DB-111, DB-112)', () => {
  const cases: [ListRow, string, string][] = [
    [ASK({ main: true, agents: 0, agent: null }, ['Dieter Rams', 'chain-tracer', 'Explore']), 'main thread asks · working: Dieter Rams, chain-tracer, Explore', 'main asks · Dieter Rams +2 working'],
    [ASK({ main: false, agents: 1, agent: 'docs-validator' }, []), 'docs-validator asks · nothing working', 'docs-validator asks · nothing working'],
    [ASK({ main: true, agents: 2, agent: null }, ['Explore']), 'main thread and 2 agents ask · working: Explore', 'main + 2 agents ask · Explore working'],
    [ASK({ main: true, agents: 1, agent: 'docs-validator' }, []), 'main thread and docs-validator ask · nothing working', 'main + docs-validator ask · nothing working'],
    [TURN({ count: 3, known: 3, reported: 31 }, 'docs-validator', 'known', 13), 'turn over · 3 back since your prompt, 31 reported · last: docs-validator, 13 reported', '3 back, 31 reported · last: docs-validator, 13 reported'],
    [TURN({ count: 3, known: 2, reported: 31, pending: 1 }, 'Explore', 'pending'), 'turn over · 3 back since your prompt, 31+ reported · last: Explore', '3 back, 31+ reported · last: Explore'],
    [TURN({ count: 1, unavailable: 1 }, 'general-purpose', 'unavailable'), 'turn over · 1 back since your prompt, not counted · last: general-purpose', '1 back, not counted · last: general-purpose'],
    [TURN({ count: 1, pending: 1 }, 'Explore', 'pending'), 'turn over · 1 back since your prompt, pending · last: Explore', '1 back, pending · last: Explore'],
  ];
  for (const [r, wide, narrow] of cases) {
    assert.equal(doorLine(r, 120), wide);
    assert.equal(doorLine(r, 80), narrow);
  }
});

test('DA-4: the tier is the terminal\'s width: 119 columns take short words (control: tier by fit takes long words at 80)', () => {
  const r = ASK({ main: true, agents: 0, agent: null }, ['Explore']);
  assert.equal(doorLine(r, 119), 'main asks · Explore working');
  assert.equal(doorLine(TURN({ count: 2, known: 2, reported: 4 }, 'Plan', 'known', 1), 119), '2 back, 4 reported · last: Plan, 1 reported');
});

test('DA-4: an asking door line carries no back or reported (DB-101; control: totals drawn dies)', () => {
  const r = row({ state: 'asking', ages: { mainBlocked: '1s' }, door: { ...NO_DOOR, asks: { main: true, agents: 0, agent: null }, back: back({ count: 3, known: 3, reported: 9 }) } });
  for (const cols of [80, 120]) assert.doesNotMatch(doorLine(r, cols) as string, /back|reported/);
});

test('DA-4: a your-turn row with nothing back draws no door line (DB-96; control: no agents this turn dies)', () => {
  const r = row({ state: 'your-turn', door: { ...NO_DOOR, back: back({ count: 0 }) } });
  assert.equal(doorLine(r, 120), null);
  const f = frame(view([r]));
  assert.equal(f.lines[indexOf(f, r.id) + 1]?.startsWith(' EVERYTHING'), true);
});

test('DA-4: a sum over an uncounted or cut agent reads n+; none counted reads not counted (DB-92, DB-106; control: — reported dies)', () => {
  assert.match(doorLine(TURN({ count: 2, known: 2, reported: 13, cut: true }, 'A', 'known', 13, true), 120) as string, /13\+ reported · last: A, 13\+ reported$/);
  assert.match(doorLine(TURN({ count: 2, known: 1, reported: 5, unavailable: 1 }, 'A', 'unavailable'), 120) as string, /5\+ reported · last: A, not counted$/);
  assert.match(doorLine(TURN({ count: 2, unavailable: 1, pending: 1 }, 'A', 'pending'), 120) as string, /, not counted · last: A$/);
  for (const cols of [80, 120]) assert.doesNotMatch(doorLine(TURN({ count: 2, unavailable: 2 }, 'A', 'unavailable'), cols) as string, /—/);
});

test('DA-4: a pending last agent\'s word is left out (DB-106; control: kept dies)', () => {
  assert.equal(doorLine(TURN({ count: 2, known: 1, reported: 4, pending: 1 }, 'Explore', 'pending'), 80), '2 back, 4+ reported · last: Explore');
});

test('DA-4: a door line narrows by DB-84\'s order and never cuts a + from its number (control: the + cut with a part dies)', () => {
  const r = TURN({ count: 3, known: 2, reported: 31, unavailable: 1 }, 'docs-validator', 'known', 13);
  assert.equal(doorLine(r, 80), '3 back, 31+ reported · last: docs-validator, 13 reported');
  const room = (text: string) => INDENT + cells(text);
  assert.equal(doorLine(r, room('3 back, 31+ reported · last: docs-validator')), '3 back, 31+ reported · last: docs-validator', 'the last word goes first, the sum keeps its +');
  assert.equal(doorLine(r, room('3 back, 31+ reported · last: docs-validator') - 1), '3 back · last: docs-validator', 'then the findings');
  assert.equal(doorLine(r, room('3 back · la…')), '3 back · la…', 'then the line from its end');
  const ask = ASK({ main: true, agents: 0, agent: null }, ['Dieter Rams', 'chain-tracer'], 3);
  assert.equal(doorLine(ask, 120), 'main thread asks · working: Dieter Rams, chain-tracer +1');
  assert.equal(doorLine(ask, room('main asks · Dieter Rams +2…')), 'main asks · Dieter Rams +2…', 'a cut after +2 keeps it whole');
  assert.equal(doorLine(ask, room('main asks · Dieter Rams +…')), 'main asks · Dieter Rams…', 'a cut inside +2 drops it whole');
  const many = ASK({ main: true, agents: 0, agent: null }, ['Dieter Rams'], 13);
  assert.equal(doorLine(many, 80), 'main asks · Dieter Rams +12 working');
  assert.equal(doorLine(many, room('main asks · Dieter Rams +1…')), 'main asks · Dieter Rams…', 'a cut inside +12 never reads +1');
});

// --- The height rule ---------------------------------------------------------------------------------------------

const turnRow = (n: number) => row({ id: sid(`b${String(n).padStart(7, '0')}`), state: 'your-turn', firstLineAt: 100 - n, door: { ...NO_DOOR, back: back({ count: 1, known: 1, reported: 1 }), last: { title: 'Explore', findings: { state: 'known', count: 1, cut: false } } } });
const askRow = (n: number) => row({ id: sid(`a${String(n).padStart(7, '0')}`), state: 'asking', firstLineAt: 200 - n, ages: { mainBlocked: '1s' }, door: { ...NO_DOOR, asks: { main: true, agents: 0, agent: null } } });
const rest = (n: number) => Array.from({ length: n }, (_, k) => row({ id: sid(`c${String(k).padStart(7, '0')}`) }));
const doors = (f: ListFrame) => f.lines.filter((l) => l.startsWith(' '.repeat(INDENT)) && (l.includes('back') || l.includes('asks')));

test('DA-4: at 24 rows 9 waiting rows draw every door line with 3 rows of the rest (1 + 2 + 9 + 9 + 3 = 24)', () => {
  const f = frame(view([askRow(0), askRow(1), ...Array.from({ length: 7 }, (_, n) => turnRow(n)), ...rest(3)]), 80, 24);
  assert.equal(doors(f).length, 9);
  assert.equal(f.lines.length, 24);
  assert.ok(!(f.lines[1] as string).includes('no room'), 'nothing dropped, so the rule says nothing (DB-109; control: drawn always)');
});

test('DA-4: with room for one kind only, your-turn door lines draw (DB-114; control: asking first dies)', () => {
  const f = frame(view([askRow(0), askRow(1), ...Array.from({ length: 8 }, (_, n) => turnRow(n)), ...rest(3)]), 80, 24);
  assert.equal(doors(f).filter((l) => l.includes('back')).length, 8);
  assert.equal(doors(f).filter((l) => l.includes('asks')).length, 0);
  assert.match(f.lines[1] as string, /^ WAITING ON YOU · no room for details ─/, 'the rule says so (DB-109, DB-116)');
});

test('DA-4: when neither kind fits, none draws, never a half-explained zone (DB-83; control: dropping per row dies)', () => {
  const f = frame(view([...Array.from({ length: 2 }, (_, n) => askRow(n)), ...Array.from({ length: 12 }, (_, n) => turnRow(n)), ...rest(3)]), 80, 24);
  assert.equal(doors(f).length, 0);
  assert.match(f.lines[1] as string, /no room for details/);
});

test('DA-4: the cursor\'s row and its door line stay in view as the list scrolls', () => {
  const rows = [...Array.from({ length: 6 }, (_, n) => turnRow(n)), ...rest(10)];
  const last = rows.at(-1) as ListRow;
  const f = frame(view(rows, { cursor: last.id }), 80, 8);
  assert.ok((f.lines.at(-1) as string).startsWith('▸'), f.lines.join('\n'));
  const first = frame(view(rows, { cursor: (rows[0] as ListRow).id, scroll: f.scroll }), 80, 8);
  assert.ok((first.lines[1] as string).includes('WAITING') || (first.lines[1] as string).startsWith('▸'));
  assert.ok(first.lines.some((l) => l.startsWith('▸')));
});

// --- The header (§5.2) --------------------------------------------------------------------------------------------

test('DA-4: ⚠ n asking counts asking rows only, aged by the newest standing prompt (DB-59, DB-60; control: a stalled row counted dies)', () => {
  const old = row({ id: sid('01010101'), state: 'asking', promptAt: 100, ages: { mainBlocked: '9m', prompt: '9m' } });
  const fresh = row({ id: sid('02020202'), state: 'asking', promptAt: 900, ages: { agentBlocked: '12s', prompt: '12s' } });
  const stall = row({ id: sid('03030303'), state: 'stalled', stalls: 2 });
  const f = frame(view([old, fresh, stall]));
  assert.match(f.lines[0] as string, /· ⚠ 2 asking · 12s ·?/);
  assert.deepEqual(marked(f, 0, '⚠ 2 asking'), { state: 'attention' });
  assert.deepEqual(marked(f, 0, 'AGENT PANE'), { emphasis: 'bold' });
});

test('DA-4: n your turn is plain, after the asking part; both are left out at 0', () => {
  const f = frame(view(sheet()));
  assert.match(f.lines[0] as string, /⚠ 1 asking · 40s · 2 your turn {2}/);
  assert.equal(marked(f, 0, '2 your turn'), null);
  const calm = frame(view([row()]));
  assert.doesNotMatch(calm.lines[0] as string, /asking|your turn/);
});

test('DA-4: the strip is one glyph per row not ended, in display order, reading rows off screen (DB-86; control: ended included dies)', () => {
  const f = frame(view([...sheet(), row({ id: sid('0e0e0e0e'), state: 'ended', hookFault: 'hooks failed to record' })]), 120, 4);
  assert.match(f.lines[0] as string, / {2}⏸››◌●●– /, 'an ended fault row drawn above the fold takes no glyph');
  assert.doesNotMatch(f.lines[0] as string, /⏸››◌●●–\S/);
  assert.equal(f.lines.length, 4, 'most rows are off screen');
  const many = frame(view(Array.from({ length: 25 }, (_, n) => row({ id: sid(`a${String(n).padStart(7, '0')}`) }))));
  assert.match(many.lines[0] as string, new RegExp(` {2}${'●'.repeat(STRIP_MAX)}\\+5 `));
});

test('DA-4: strip glyphs: ⏸ attention, – muted, ◇ for a failed or hook-fault row', () => {
  const f = frame(view([row({ id: sid('01010101'), state: 'asking', ages: { mainBlocked: '1s' } }), row({ id: sid('02020202'), failed: true }), row({ id: sid('03030303'), state: 'open' })]));
  assert.match(f.lines[0] as string, / {2}⏸◇– /);
  assert.deepEqual(marked(f, 0, '–'), { emphasis: 'muted' });
});

test('DA-4: strip glyphs differ by code point and avoid the header\'s own marks (DB-95; control: · for open). Look-alikes (– − —) are for the live-frame read, DB-115', () => {
  const glyphs = [LIST_MARKS.asking, LIST_MARKS.yourTurn, LIST_MARKS.stalled, LIST_MARKS.live, LIST_MARKS.open, LIST_MARKS.fault];
  assert.equal(new Set(glyphs).size, glyphs.length, 'every strip glyph differs, so NO_COLOR still tells them apart');
  for (const g of [LIST_MARKS.open, LIST_MARKS.fault]) assert.ok(!['·', '?', '○', '—', '-', '⚠', '…'].includes(g), g);
  assert.ok(!PAINT_MARKS.includes(LIST_MARKS.open) && !PAINT_MARKS.includes(LIST_MARKS.fault));
  assert.notEqual(LIST_MARKS.foldOpen, LIST_MARKS.open, 'the fold\'s − is not the strip\'s –');
});

test('DA-4: header narrowing: keys, window, clock, then the strip shortens to +n and goes (DB-103, DB-117; control: strip before clock)', () => {
  const rows = sheet();
  const at = (cols: number) => frame(view(rows), cols).lines[0] as string;
  const widths = Array.from({ length: 91 }, (_, k) => 120 - k);
  const seen = widths.map((w) => {
    const l = at(w);
    return { w, keysLong: l.includes('↑↓'), window: l.includes('sessions, '), date: l.includes('2026-12-07'), time: l.includes('08:54'), strip: /⏸››◌●●–/.test(l), cut: /⏸\+\d/.test(l) || /  \+\d/.test(l), turn: l.includes('your turn'), title: l.includes('AGENT PANE'), ask: l.includes('⚠ 1 asking') };
  });
  const firstLost = (key: keyof (typeof seen)[number]) => seen.find((s) => !s[key])?.w ?? 0;
  assert.ok(firstLost('keysLong') >= firstLost('window'), 'keys shorten first');
  assert.ok(firstLost('window') >= firstLost('date'), 'then the window');
  assert.ok(firstLost('date') >= firstLost('strip'), 'then the date, before the strip');
  assert.ok(seen.some((s) => s.cut), 'the strip shortens to +n before it goes');
  assert.ok(firstLost('strip') >= firstLost('turn') && firstLost('turn') >= firstLost('title'), 'then your turn, then the title');
  assert.ok(seen.every((s) => s.ask), 'the asking part goes last');
  for (const w of widths) assert.ok(cells(at(w)) <= w, `${w}: ${at(w)}`);
});

test('DA-4: hook notices with the view line\'s kinds: a fault carries ⚠ and goes last; information goes before the title (DB-34, ship run #84)', () => {
  const fault = frame(view([row()], { notices: [{ kind: 'drift', text: 'hooks refused' }, { kind: 'hooks', text: 'no hooks' }] }));
  assert.match(fault.lines[0] as string, /· ⚠ hooks refused/);
  const info = frame(view([row()], { notices: [{ kind: 'hooks', text: 'no hooks' }] }));
  assert.match(info.lines[0] as string, /· no hooks/);
  assert.doesNotMatch(info.lines[0] as string, /⚠/);
  const narrow = (n: ListView['notices'], cols: number) => frame(view(sheet(), { notices: n }), cols).lines[0] as string;
  const hooks = [{ kind: 'hooks', text: 'no hooks' }];
  assert.match(narrow([{ kind: 'drift', text: 'hooks refused' }], 30), /hooks refused/);
  assert.match(narrow(hooks, 70), /AGENT PANE .*⚠ 1 asking · 40s .*your turn · no hooks/);
  assert.match(narrow(hooks, 44), /⚠ 1 asking · 40s/);
  assert.doesNotMatch(narrow(hooks, 44), /no hooks|·\s*…|·\s{2}/, 'gone whole, its separator too');
});

test('PC-5: every hook notice shows whole in the header at 80 columns, the time giving way before it does', () => {
  // Control: with information going with the title (DB-117) none of these was drawn at 80.
  const at = (text: string) => frame(view([], { notices: [{ kind: 'hooks', text }] }), 80).lines[0] as string;
  for (const text of [
    'hooks on · the next question a session asks you shows ⏸',
    'no hooks · needs npm install -g @uluops/agent-pane',
    'no hooks · agent-pane hooks install says how to fix it',
    'hooks not installed: run claude once, then press h again',
  ]) assert.ok(at(text).includes(text), at(text));
  assert.ok(at('hooks: off · h installs them').includes('AGENT PANE'), 'a short one keeps the title');
});

test('ship run #84: at 80 columns a long notice takes neither the title nor the counts', () => {
  const long = 'hooks not installed: run claude once, then press h again';
  const at = (kind: string, rows: readonly ListRow[], cols = 80) => frame(view(rows, { notices: [{ kind, text: long }] }), cols);
  const busy = at('hooks', sheet());
  const line = busy.lines[0] as string;
  for (const part of ['AGENT PANE', '⚠ 1 asking', 'your turn', 'hooks not', '…']) assert.ok(line.includes(part), `${part}: ${line}`);
  assert.ok(cells(line) <= 80);
  assert.ok(!busy.said.includes(long), 'one that is cut was not said, so `h` does not act on it');
  const quiet = at('hooks', []);
  assert.ok((quiet.lines[0] as string).includes('AGENT PANE') && (quiet.lines[0] as string).includes(long), quiet.lines[0]);
  assert.ok(quiet.said.includes(long), 'control: whole, it was said');
  const fault = at('drift', sheet()).lines[0] as string;
  assert.ok(!fault.includes('AGENT PANE') && fault.includes('⚠ hooks not installed'), 'the title gives way to a fault first');
  assert.ok(cells(fault) <= 80, 'then the fault is cut at the edge, not past it (ship run #85)');
  assert.doesNotMatch(at('hooks', sheet(), 66).lines[0] as string, /your turn · /, 'with no room for a few words of it, it goes');
});

test('ship run #85: at 80 columns a fault too long for the header keeps its command and its counter, and the edge', () => {
  // Anxiety F8: the 80-column tests used notices that fit. These do not: whole, the header ran to 117 cells.
  const notices = [
    { kind: 'drift', text: 'hooks refused: code changed · if that was you, run agent-pane hooks install' },
    { kind: 'theme', text: 'theme not used: my-very-long-agent-name.theme.json (nested too deep) · agent-pane validate says more' },
  ];
  for (const turn of [0, 1]) {
    const f = frame(view(sheet(), { notices, turn }), 80);
    const line = f.lines[0] as string;
    assert.ok(cells(line) <= 80, `${cells(line)}: ${line}`);
    assert.match(line, turn === 0 ? /hooks install \(1\/2\)$/ : /validate says more \(2\/2\)$/, line);
    assert.match(line, /⚠ 1 asking/, 'what to answer stays ahead of it');
    assert.deepEqual(f.said, [], 'cut, it is not said');
  }
  // Control: wide enough, it is whole.
  const wide = frame(view(sheet(), { notices, turn: 0 }), 160).lines[0] as string;
  assert.ok(wide.includes(`⚠ ${notices[0]?.text} (1/2)`), wide);
});

test('DA-4: n unknown counts counting, failed and hook-fault rows, and stays with the window (DB-61, DB-69)', () => {
  const f = frame(view([row({ settled: false, counts: null }), row({ failed: true }), row({ hookFault: 'x' }), row()]), 60);
  assert.match(f.lines[0] as string, /last 1h · 3 unknown/);
});

// --- The key, the stops, and colour --------------------------------------------------------------------------------

test('DA-4: ? shows the list\'s key in place of the rows and keeps the stops', () => {
  const rows = sheet();
  const f = frame(view(rows, { key: true }));
  assert.deepEqual(body(f), LIST_KEY.map((l) => l));
  for (const word of ['asks', 'working', 'nothing working', 'turn over', 'since your prompt', 'last', 'reported', 'pending', 'not counted', '31+', 'no room for details', 'counting', 'agent tok', 'headless', 'unknown']) {
    assert.ok(LIST_KEY.some((l) => l.includes(word)), word);
  }
  assert.deepEqual(f.stops, frame(view(rows)).stops);
});

test('DA-4: the cursor stops on rows, the headless row and the fold only, never a rule, nothing waiting or a door line', () => {
  const f = frame(view(sheet()));
  assert.equal(f.stops.length, 8);
  assert.deepEqual(f.stops.slice(-2), [HEADLESS_STOP, FOLD_STOP]);
  for (const stop of f.stops.slice(0, 6)) assert.ok(/^[0-9a-f]{8}-/.test(stop));
});

test('DA-4 (DB-104): list spans draw bold, muted grey and attention; muted is the terminal\'s ink at 16 colours; none styles nothing', () => {
  const f = frame(view(sheet()));
  const canvas = composeList(f.lines, f.spans, { cols: 120, rows: f.lines.length });
  assert.deepEqual(textOf(canvas), f.lines.map((l) => l.trimEnd()));
  assert.deepEqual(screenRows(canvas, 'none'), textOf(canvas), 'at NO_COLOR no cell is styled');
  const fold = f.lines.findIndex((l) => l.slice(INDENT).startsWith('+ 2 ended'));
  for (const depth of DEPTHS) {
    const rows = screenRows(canvas, depth);
    assert.ok((rows[0] as string).startsWith(` ${sgr({ bold: true }, depth)}AGENT PANE${RESET}`), depth);
    if (depth === 'ansi16') assert.ok(!(rows[fold] as string).includes('\u001b['), 'muted is the terminal\'s own ink at 16 colours (stated limit)');
    else assert.ok((rows[fold] as string).includes(sgr({ fg: GREY }, depth)), depth);
  }
  assert.deepEqual(styleOf({ emphasis: 'muted' }, 'truecolor'), { fg: GREY });
  assert.deepEqual(styleOf({ emphasis: 'muted' }, 'none'), {});
  // Nothing is marked that the stage did not span: the rows' plain cells stay unmarked.
  const live = f.lines.findIndex((l) => l.includes('Dieter Rams working'));
  assert.ok((canvas.marks[live] ?? []).every((m) => m === null));
});

test('DA-4 (DB-104): a span past the width is cut with the line, and the cut\'s … is never marked', () => {
  const spans: HeaderSpan[] = [{ at: 0, cells: 20, mark: { emphasis: 'muted' } }];
  const canvas = composeList(['abcdefghijklmnopqrstuvwxyz'], [spans], { cols: 10, rows: 1 });
  assert.equal(textOf(canvas)[0], 'abcdefghi…');
  assert.equal(canvas.marks[0]?.[9], null);
  assert.ok(canvas.marks[0]?.slice(0, 9).every((m) => m !== null));
});

// --- The builder (listRowOf) ---------------------------------------------------------------------------------------

const NOW = Date.parse('2026-12-07T12:00:00.000Z');
const NO_TURN: TurnFacts = { endedAt: null, endDueAt: null, agentsPending: false, tasks: new Map(), promptAt: null, endLost: false, interrupted: false };
const needs = (over: Partial<Needs> = {}): Needs => ({ ended: null, mainPrompts: [], agentPrompts: [], stalls: [], turn: NO_TURN, mainActiveAt: null, ...over });
const settledOf = (n: Needs): Settled => ({ needs: n, running: 1, finished: 2, spend: { total: 5, estimated: false, available: true }, title: 'T', door: NO_DOOR, error: false });
const foundOf = (over: Partial<Found> = {}): Found => ({ id: sid('0b0b0b0b'), slug: '-w', transcript: '/x/a.jsonl', recency: NOW - 60_000, inWindow: true, agents: 2, entrypoint: 'cli', headless: false, firstLineAt: NOW - 3_600_000, prompts: [], candidates: [], spool: undefined, ...over });
const OK = { failed: false, hookFault: null };

test('DA-4: the builder decides the state by settled facts at the dashboard\'s clock, and by recency without them', () => {
  const r = new Row(foundOf());
  assert.equal(listRowOf(r, settledOf(needs({ mainPrompts: [NOW - 40_000] })), NOW, OK).state, 'asking');
  assert.equal(listRowOf(r, settledOf(needs({ stalls: [NOW - 900_000] })), NOW, OK).state, 'stalled');
  assert.equal(listRowOf(r, settledOf(needs({ turn: { ...NO_TURN, endedAt: NOW - 240_000 } })), NOW, OK).state, 'your-turn');
  assert.equal(listRowOf(r, settledOf(needs({ ended: { t: NOW - 1, reason: 'exit' } })), NOW, OK).state, 'ended');
  assert.equal(listRowOf(r, settledOf(needs()), NOW, OK).state, 'live');
  assert.equal(listRowOf(r, { ...settledOf(needs()), error: true }, NOW, OK).state, 'live', 'an error is no need (control: error counted in needs you)');
  assert.equal(listRowOf(new Row(foundOf({ recency: NOW - LIVE_MS })), settledOf(needs()), NOW, OK).state, 'open');
});

test('DA-4: a counting row is never asking, your turn or stalled; a failed row never needs you (DB-29, DB-52, §5.6)', () => {
  const r = new Row(foundOf({ prompts: [{ t: NOW - 1000, agent: null }] }));
  const counting = listRowOf(r, undefined, NOW, OK);
  assert.equal(counting.state, 'live');
  assert.equal(counting.settled, false);
  assert.equal(counting.door, null);
  const failed = listRowOf(r, settledOf(needs({ mainPrompts: [NOW - 40_000] })), NOW, { failed: true, hookFault: null });
  assert.equal(failed.state, 'live');
  const endedFailed = listRowOf(r, settledOf(needs({ ended: { t: NOW - 1, reason: 'exit' } })), NOW, { failed: true, hookFault: null });
  assert.equal(endedFailed.state, 'ended');
});

test('DA-4: the builder formats ages at its clock: the oldest prompt per kind, the oldest stall, the turn, the newest prompt, the row', () => {
  const r = new Row(foundOf({ recency: NOW - 14 * 60_000 }));
  const n = needs({ mainPrompts: [NOW - 40_000, NOW - 5_000], agentPrompts: [[NOW - 120_000], [NOW - 12_000]], stalls: [NOW - 15 * 60_000, NOW - 11 * 60_000] });
  const out = listRowOf(r, settledOf(n), NOW, OK);
  assert.deepEqual(out.ages, { row: '14m', ended: null, mainBlocked: '40s', agentBlocked: '2m', stalled: '15m', turn: null, prompt: '5s' });
  assert.equal(out.promptAt, NOW - 5_000);
  assert.equal(out.stalls, 2);
  const later = listRowOf(r, settledOf(n), NOW + DEEP_MS * 30, OK);
  assert.equal(later.ages.mainBlocked, '1m', 'a released row\'s times keep its ages advancing');
});

test('DA-4: a row showing its last known state is stale; its sums take ~ (DB-58)', () => {
  const r = new Row(foundOf());
  r.last = settledOf(needs());
  assert.equal(listRowOf(r, r.last, NOW, OK).stale, true);
  assert.equal(listRowOf(r, undefined, NOW, OK).stale, false);
});

test('DA-4: REST_MIN, STRIP_MAX and the cap are the spec\'s constants', () => {
  assert.deepEqual([REST_MIN, STRIP_MAX, LIST_SHOWN], [3, 20, 20]);
});

// --- Review run #73 (tag da4rev-1208-957ca7): each fix with its control ---------------------------------------------

test('run #73: a failed or hook-fault row that has ended is kept above the cap (DB-69, DB-98; control: ended unprotected)', () => {
  const live = Array.from({ length: 20 }, (_, n) => row({ id: sid(`a${String(n).padStart(7, '0')}`) }));
  const bad = row({ id: sid('0f0f0f0f'), state: 'ended', failed: true, firstLineAt: 0 });
  const hook = row({ id: sid('0e0e0e0e'), state: 'ended', hookFault: 'hooks failed to record', firstLineAt: 0 });
  const f = frame(view([...live, bad, hook]), 120, 80);
  assert.ok(f.stops.includes(bad.id) && f.stops.includes(hook.id));
  assert.match(f.lines[0] as string, /2 unknown/);
  assert.equal(f.lines.at(-1), `${' '.repeat(INDENT)}+2 older`, 'two live rows give way instead');
});

test('run #73: an expanded headless session that asks draws its own door line (DB-97, DB-107; control: headless rows draw none)', () => {
  const ask = row({ id: sid('d1d1d1d1'), headless: true, state: 'asking', ages: { agentBlocked: '9s' }, door: { ...NO_DOOR, asks: { main: false, agents: 1, agent: 'Explore' } } });
  assert.equal(doorLine(ask, 120), 'Explore asks · nothing working');
  const f = frame(view([ask], { headlessOpen: true }));
  assert.equal(f.lines[indexOf(f, ask.id) + 1], `${' '.repeat(INDENT)}Explore asks · nothing working`);
  const shut = frame(view([ask]));
  assert.ok(!shut.lines.some((l) => l.includes('Explore asks')), 'the summary row draws none');
});

test('run #73: the fold counts interactive sessions only; an expanded ended headless session is drawn inside it, never summed (DB-85, DB-113)', () => {
  const live = row({ id: sid('01010101') });
  const ghost = row({ id: sid('d9d9d9d9'), headless: true, state: 'ended', endedAt: 5, counts: { running: 0, finished: 7 } });
  const alone = frame(view([live, ghost], { headlessOpen: true }));
  assert.ok(!alone.lines.some((l) => / \d+ ended/.test(l)), 'no interactive row ended: no fold');
  assert.ok(indexOf(alone, ghost.id) > indexOf(alone, live.id), 'it sits in the ended group');
  const ended = row({ id: sid('e1e1e1e1'), state: 'ended', endedAt: 9, counts: { running: 0, finished: 3 } });
  const shut = frame(view([live, ghost, ended], { headlessOpen: true }));
  assert.match(shut.lines.find((l) => l.slice(INDENT).startsWith('+ 1 ended')) as string, / 0 running · 3 finished /);
  assert.equal(indexOf(shut, ghost.id), -1, 'hidden behind the shut fold');
  assert.equal(shut.holders.get(ghost.id), FOLD_STOP);
  const open = frame(view([live, ghost, ended], { headlessOpen: true, foldOpen: true }));
  const fold = open.lines.findIndex((l) => l.slice(INDENT).startsWith('− 1 ended'));
  assert.deepEqual([indexOf(open, ended.id), indexOf(open, ghost.id)], [fold + 1, fold + 2]);
});

test('run #73: the headless row leads with its worst need, then a failure, whatever the input order (DB-21)', () => {
  const ask = row({ id: sid('d1d1d1d1'), headless: true, state: 'asking', ages: { agentBlocked: '9s' } });
  const bad = row({ id: sid('d2d2d2d2'), headless: true, state: 'open', failed: true });
  const work = row({ id: sid('d3d3d3d3'), headless: true, state: 'live', door: { ...NO_DOOR, working: { titles: ['Explore'], count: 1 }, newest: 'Explore' } });
  const lineFor = (rows: ListRow[]) => frame(view(rows)).lines.find((l) => /\d headless/.test(l)) as string;
  for (const rows of [[ask, bad], [bad, ask]]) assert.match(lineFor(rows), /⏸ BLOCKED 9s/);
  for (const rows of [[work, bad], [bad, work]]) assert.match(lineFor(rows), /⚠ failed to read/);
});

test('run #73: counts take ~ only from a short sum, a sum of one included; spend from a meter, or a short sum (DB-58, §5.1 Spend)', () => {
  const est = row({ id: sid('d1d1d1d1'), headless: true, state: 'open', spend: { total: 9000, estimated: true, available: true } });
  assert.match(frame(view([est, { ...est, id: sid('d2d2d2d2') }])).lines.find((l) => l.includes('2 headless')) as string, / 2 running · 4 finished +~18k agent tok/);
  const staleOne = row({ id: sid('e1e1e1e1'), state: 'ended', stale: true });
  assert.match(frame(view([staleOne])).lines.find((l) => l.includes('1 ended')) as string, /~1 running · ~2 finished +~12k agent tok/);
  const released = row({ id: sid('01010101'), stale: true });
  assert.match(lineOf(frame(view([released])), released.id) as string, / 1 running · 2 finished +12k agent tok/, 'a row\'s own spend: a meter only');
});

test('run #73: the cursor\'s row stays in view above the fold at any height (control: the fold line read as a door line)', () => {
  const live = row({ id: sid('01010101') });
  const ended = row({ id: sid('e1e1e1e1'), state: 'ended' });
  for (const height of [2, 3, 4]) {
    const f = frame(view([live, ended], { cursor: live.id }), 80, height);
    assert.ok(f.lines.some((l) => l.startsWith('▸')), `${height}: ${f.lines.join(' | ')}`);
  }
});

test('run #73: the list key fits 80 columns', () => {
  for (const line of LIST_KEY) assert.ok(cells(line) <= 80, `${cells(line)}: ${line}`);
});

test('run #73: header notices take the view line\'s rank (§5.2; control: input order)', () => {
  const f = frame(view([row()], { notices: [{ kind: 'report', text: 'report unreadable' }, { kind: 'source', text: 'source unknown' }] }));
  assert.match(f.lines[0] as string, /⚠ source unknown \(1\/2\)/);
});

test('run #73: clock forms are taken by meaning: one form is the time, kept before the strip goes (DB-103)', () => {
  const rows = sheet();
  for (const clock of [['08:54'], ['', '08:54']]) {
    for (let w = 120; w >= 40; w -= 1) {
      const l = frame(view(rows, { clock }), w).lines[0] as string;
      if (/⏸››◌/.test(l) || /⏸\+\d/.test(l)) assert.ok(l.endsWith('08:54'), `${JSON.stringify(clock)} at ${w}: ${l}`);
    }
  }
});

test('run #73: a cut never ends on a + standing alone (control: main +…)', () => {
  const r = ASK({ main: true, agents: 2, agent: null }, []);
  for (let room = 4; room <= 26; room += 1) {
    const line = doorLine(r, INDENT + room) as string;
    assert.doesNotMatch(line, /\+\s*…$/, `${room}: ${line}`);
    assert.ok(cells(line) <= room, `${room}: ${line}`);
  }
});

test('run #73: a NaN or negative scroll or turn draws as 0 (control: NaN blanks the list)', () => {
  const f = frame(view(sheet(), { scroll: Number.NaN, turn: Number.NaN, notices: [{ kind: 'drift', text: 'hooks refused' }] }), 120, 10);
  assert.equal(f.scroll, 0);
  assert.equal(f.lines.length, 10);
  assert.match(f.lines[0] as string, /hooks refused/);
  assert.equal(frame(view(sheet(), { scroll: -4 }), 120, 10).scroll, 0);
});

test('run #73: holders name the stop that holds each folded session, for DA-5 (DB-98)', () => {
  const rows = sheet();
  const f = frame(view(rows));
  for (const r of rows.filter((x) => x.headless)) assert.equal(f.holders.get(r.id), HEADLESS_STOP);
  for (const r of rows.filter((x) => x.state === 'ended')) assert.equal(f.holders.get(r.id), FOLD_STOP);
  assert.equal(f.holders.size, 5);
  assert.equal(frame(view(rows, { headlessOpen: true, foldOpen: true })).holders.size, 0);
});

test('PC-5: an empty list says what to do next, each on its own line and whole at 80 columns', () => {
  const HOUR = 3_600_000;
  const said = (empty: EmptyList | undefined, since = '1h', cols = 80) => frame(view([], { since, ...(empty === undefined ? {} : { empty }) }), cols).lines.slice(4).filter((l) => l.trim() !== '').map((l) => l.trim());
  assert.deepEqual(said({ older: false, windowMs: HOUR, offer: false }), ['no Claude Code sessions yet', 'start claude in another terminal and it shows here']);
  assert.deepEqual(said({ older: true, windowMs: HOUR, offer: false }), ['no sessions in the last 1h', 'agent-pane --since 1d looks further back']);
  // A window of a day or more already: naming 1d would send them back the way they came.
  for (const [since, days] of [['24h', 1], ['3d', 3]] as const) {
    assert.deepEqual(said({ older: true, windowMs: days * 24 * HOUR, offer: false }, since), [`no sessions in the last ${since}`, 'a longer --since looks further back']);
  }
  const offer = 'h installs the hooks that show a session asking you';
  assert.equal(said({ older: false, windowMs: HOUR, offer: true }).at(-1), offer);
  assert.equal(said({ older: true, windowMs: HOUR, offer: true }, '1h', 60).at(-1), offer, 'on a terminal too narrow for the header to offer it');
  assert.deepEqual(said(undefined), ['no sessions in the last 1h']);
  // PC-8: the folder is why, and `h` has nowhere to install.
  assert.deepEqual(said({ older: false, windowMs: HOUR, offer: true, configGone: true }), ['CLAUDE_CONFIG_DIR names a folder that does not exist', 'check it, or start claude with it set']);
});

test('ship run #70: the header says a notice was drawn only when it is on the line whole', () => {
  const text = 'hooks refused: if you just upgraded, h re-pins hooks';
  const at = (cols: number) => listFrame({ ...view([row()]), notices: [{ kind: 'drift', text }] }, cols, 20);
  assert.ok((at(160).lines[0] as string).includes(text));
  assert.deepEqual(at(160).said, [text]);
  // A fault stays in the header however narrow it is. Cut to the edge, it is not said (ship run #85: it ran past the
  // edge, where the terminal cut what it says to do); under INFO_FLOOR cells left it still does, its start on the line.
  assert.ok(cells(at(40).lines[0] as string) <= 40 && (at(40).lines[0] as string).includes('⚠ hooks refused'), at(40).lines[0]);
  assert.ok(cells(at(24).lines[0] as string) > 24, 'control: past the edge with no room for a cut');
  assert.deepEqual(at(40).said, []);
  // At every width it says so exactly when the notice is on the line whole, once the screen has cut the line.
  for (let cols = 20; cols <= 120; cols += 1) {
    const f = at(cols);
    const line = textOf(composeList(f.lines, f.spans, { cols, rows: 1 }))[0] as string;
    assert.deepEqual(f.said, line.includes(text) ? [text] : [], `${cols}: ${line}`);
  }
  const none = listFrame({ ...view([row()]), notices: [{ kind: 'drift', text }] }, 160, 0);
  assert.deepEqual(none.said, [], 'a screen of no rows drew nothing');
});

test('ship run #71: the empty list says its offer was drawn only when it is on its line whole', () => {
  const offer = 'h installs the hooks that show a session asking you';
  const at = (cols: number) => frame(view([], { empty: { older: false, windowMs: 3_600_000, offer: true } }), cols).said;
  assert.deepEqual(at(80), [offer]);
  assert.deepEqual(at(40), [], 'cut: h would act on words nobody could read');
});

test('ship run #71: only an open interactive session known not to be a terminal one cannot show your turn', () => {
  const unseen = (over: Partial<Found>, turn: TurnFacts = NO_TURN) => listRowOf(new Row(foundOf(over)), settledOf(needs({ turn })), NOW, OK).turnUnseen;
  assert.equal(unseen({ entrypoint: 'cli' }, { ...NO_TURN, endedAt: 1, endLost: true }), true, 'a terminal session whose turn-end line is gone (ship run #74)');
  assert.equal(unseen({ entrypoint: 'cli', headless: true }, { ...NO_TURN, endLost: true }), false);
  // Lens run #90: a turn's end whose line is long overdue says so while the session waits, not only after a prompt.
  const due = (ms: number): TurnFacts => ({ ...NO_TURN, endDueAt: NOW - ms });
  assert.equal(unseen({ entrypoint: 'cli' }, due(TURN_LINE_GRACE_MS + 1)), true, 'overdue');
  assert.equal(unseen({ entrypoint: 'cli' }, due(TURN_LINE_GRACE_MS)), false, 'at the grace, not yet');
  assert.equal(unseen({ entrypoint: 'cli' }, due(5_700)), false, 'the slowest line measured');
  assert.equal(unseen({ entrypoint: 'cli', headless: true }, due(TURN_LINE_GRACE_MS + 1)), false);
  assert.equal(unseen({ entrypoint: 'claude-desktop' }), true);
  assert.equal(unseen({ entrypoint: 'cli' }), false, 'a terminal session writes its turn ends');
  assert.equal(unseen({ entrypoint: null }), false, 'not found: nothing is claimed of it');
  assert.equal(unseen({ entrypoint: undefined }), false, 'not read yet');
  assert.equal(unseen({ entrypoint: 'sdk-cli', headless: true }), false, 'a headless one has nobody whose turn it is');
  assert.equal(unseen({ entrypoint: 'claude-desktop' }, { ...NO_TURN, endedAt: NOW - 60_000 }), false, 'it did write one');
});

test('ship run #79: project folders not read take the place of nothing waiting, with what names them', () => {
  const said = (over: object, rows = [row({ id: sid('01010101') })]) => frame({ ...view(rows), ...over }).lines[2]?.trim();
  assert.equal(said({ foldersUnread: 0 }), 'nothing waiting in the last 1h');
  assert.equal(said({ foldersUnread: 1, promptsEarlier: true }), 'nobody seen asking · 1 project folder not read: agent-pane sessions');
  assert.equal(said({ foldersUnread: 2 }, []), 'nobody seen asking · 2 project folders not read: agent-pane sessions');
  assert.equal(said({ foldersUnread: 1, promptsUnseen: true }), "can't see who is asking: hooks are off");
});

test('ship run #83: a reply stopped with esc is a turn the list cannot show', () => {
  const unseen = (turn: Partial<TurnFacts>, over: Partial<Found> = {}) => listRowOf(new Row(foundOf(over)), settledOf(needs({ turn: { ...NO_TURN, ...turn } })), NOW, OK).turnUnseen;
  assert.equal(unseen({ interrupted: true }), true);
  assert.equal(unseen({}), false, 'control');
  assert.equal(unseen({ interrupted: true }, { headless: true }), false, 'a headless one has no turn of yours');
});
