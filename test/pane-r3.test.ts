// R3-4 exit (main spec §11.1): the same fixtures give the same canvas as R1 at four widths, compared cell by
// cell; the state cell keeps §8.8's colours; no string reaches `Text` that has not passed `clean` (§7.4); a
// 28-column body is drawn without overflow. Plus D320 (state glyphs only in the state cell) and D321 (keys
// through `pressOn`, the rule R1's terminal folds by). The hooks-runtime half is `plugin/tests/pane.test.tsx`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cells } from '@uluops/agent-pane-theme/width';
import { viewOf, type HeldBody } from '../src/body.js';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { atEnd, derive, finished } from '../src/derive.js';
import { foldAll, NO_FACTS, type Facts } from '../src/fold.js';
import { frame, type Frame } from '../src/frame.js';
import type { ReportView } from '../src/regions.js';
import type { Ui } from '../src/interact.js';
import type { PaneEvent } from '../src/normalize.js';
import {
  buttonsFor,
  CAUGHT_UP,
  heldEvents,
  heldHealth,
  heldNotices,
  labelOf,
  NEUTRAL,
  neutral,
  paneFrame,
  pageOf,
  runCells,
  runsOf,
  scrollActions,
  scrollRoom,
  scrollUi,
  shownRows,
  type Held,
} from '../src/pane_r3.js';
import { pressOn } from '../src/press.js';
import { clean } from '../src/sanitize.js';
import { slugOf } from '../src/sessions.js';
import { STATE_STYLE, styleOf } from '../src/style.js';
import { loadThemes } from '../src/themes.js';
import { ARCHETYPES } from '../src/tty.js';

const EVENTS: PaneEvent[] = readFileSync(new URL('../../test/fixtures/fleet-run.events.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as PaneEvent);
const NOW = Math.max(...EVENTS.map((e) => e.t_ms)) + 1000;
/** The four widths: VS Code's docked body, desktop's, and the terminal's narrowest and widest seen (R3-0). */
const WIDTHS = [28, 32, 53, 96];
const ROWS = 24;

/** The fixture as the plugin holds it: every agent Adapter A's, one log each, the session's own apart. */
function heldOfEvents(events: readonly PaneEvent[], over: Held['transcripts'] = { agents: {}, refused: 0, unread: 0 }): Held {
  const logs = new Map<string, { carry: unknown; events: PaneEvent[] }>();
  for (const event of events) {
    const id = event.type === 'session_ended' ? 'session' : event.agent_instance_id;
    if (!logs.has(id)) logs.set(id, { carry: {}, events: [] });
    logs.get(id)?.events.push(event);
  }
  const ids = [...logs.keys()].filter((id) => id !== 'session' && !Object.hasOwn(over?.agents ?? {}, id));
  return { roster: { ids, faults: 0 }, logs, transcripts: over, bodies: new Map([['ag_s', REPORT]]) };
}

/** ag_s's report, as R3 holds it (R3-5): the fixture's fact names a handback. R1 reads the same text from its
 *  transcript; the open pane's body is then the same on both, by `tty.ts`'s rule (`r1Bodies`). */
const REPORT: HeldBody = { source: 'handback', text: 'ag_s reports:\tall\nclear', bytes: 23, lastMs: null };

/** `tty.ts`'s `bodies` over a body already read: the open pane's, once stopped or stalled, under the fact's
 *  source. Restated here because R1 reads a file; this is the oracle R3's `heldBodies` is held to. */
function r1Bodies(facts: Facts, ui: Ui): ReadonlyMap<string, ReportView> {
  const id = ui.selected ?? undefined;
  const raw = id === undefined ? undefined : facts.instances.get(id);
  if (id === undefined || raw === undefined) return new Map();
  const agent = atEnd(raw, facts.ends);
  const stopped = finished(agent.life);
  if (!stopped && derive(agent, NOW).signal !== 'stalled') return new Map();
  const asked = stopped ? (agent.report?.source ?? undefined) : undefined;
  const read = id === 'ag_s' ? { ok: true as const, body: { source: REPORT.source, text: REPORT.text, lastMs: REPORT.lastMs } } : { ok: false as const, reason: 'gone' as const };
  return new Map([[id, viewOf(read, stopped, asked)]]);
}

/** The package's themes as R1's shell loads them, from `themes/` on disk (`cli.ts` `looks`); R3 carries them compiled
 *  in (D327), so a frame equal to this one is the two front ends drawing the same themes. */
const R1_SHIPPED = loadThemes(new URL('../../themes/', import.meta.url).pathname, { source: 'shipped' }).themes;

/** R1's frame of the same events: the terminal's layout, archetypes and shipped themes, folded straight from the
 *  file. Keys off, the one stated difference: the pane's keys are its Buttons (D321). */
function r1Frame(cols: number, ui: Ui): Frame {
  const facts = foldAll(NO_FACTS, EVENTS);
  const health = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const status = { session: 'fleet', label: 'repo', replaying: false, notices: [], keys: false };
  return frame(facts, health, NOW, { cols, rows: ROWS }, ui, status, { layout: DEFAULT_LAYOUT, themes: R1_SHIPPED, archetypes: ARCHETYPES }, r1Bodies(facts, ui));
}

function r3Frame(cols: number, ui: Ui, held = heldOfEvents(EVENTS)): Frame {
  return paneFrame(held, { session: 'fleet', label: 'repo', now: NOW, viewport: { cols, rows: ROWS }, ui });
}

test('the same fixture gives R1\'s canvas at four widths, cell by cell, closed and with a pane open', () => {
  for (const cols of WIDTHS) {
    for (const ui of [{}, { selected: 'ag_s' }, { cursor: 'ag_n' }] as Ui[]) {
      const r1 = r1Frame(cols, ui);
      const r3 = r3Frame(cols, ui);
      assert.deepEqual(r3.canvas.chars, r1.canvas.chars, `chars at ${cols}`);
      assert.deepEqual(r3.canvas.marks, r1.canvas.marks, `marks at ${cols}`);
      // Not vacuous: the frame drew agents.
      assert.ok(r3.plan.placements.length > 0);
    }
  }
});

test('R3-5: the open pane draws the held report as R1 draws the read one, at a body tall enough to show it', () => {
  const ui: Ui = { selected: 'ag_s' };
  const r3 = paneFrame(heldOfEvents(EVENTS), { session: 'fleet', label: 'repo', now: NOW, viewport: { cols: 53, rows: 60 }, ui });
  const facts = foldAll(NO_FACTS, EVENTS);
  const health = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const status = { session: 'fleet', label: 'repo', replaying: false, notices: [], keys: false };
  const r1 = frame(facts, health, NOW, { cols: 53, rows: 60 }, ui, status, { layout: DEFAULT_LAYOUT, themes: R1_SHIPPED, archetypes: ARCHETYPES }, r1Bodies(facts, ui));
  const text = r3.canvas.chars.map((row) => row.join(''));
  // `cleanBody` drew the tab and split the line, under the fact's source.
  assert.ok(text.some((row) => row.includes('ag_s reports: all')) && text.some((row) => row.includes('│clear')), text.join('\n'));
  assert.deepEqual(r3.canvas.chars, r1.canvas.chars);
});

test('control: a changed width or a changed fact changes the canvas, so the equality above can fail', () => {
  assert.notDeepEqual(r3Frame(53, {}).canvas.chars, r1Frame(96, {}).canvas.chars);
  const fewer = heldOfEvents(EVENTS.filter((e) => e.agent_instance_id !== 'ag_n'));
  assert.notDeepEqual(r3Frame(96, {}, fewer).canvas.chars, r1Frame(96, {}).canvas.chars);
});

test('runs take exactly the canvas: every cell once, in its own style, no row past the body (28 included)', () => {
  for (const cols of WIDTHS) {
    const f = r3Frame(cols, { selected: 'ag_s' });
    const rows = runsOf(f.canvas);
    assert.equal(rows.length, f.canvas.chars.length);
    rows.forEach((runs, y) => {
      assert.equal(runs.map((r) => r.text).join(''), (f.canvas.chars[y] as string[]).join(''), `row ${y}`);
      assert.equal(runCells(runs), cols, `row ${y} at ${cols}`);
      // Each cell's style is `styleOf` at truecolor, as hex.
      let x = 0;
      for (const run of runs) {
        for (const char of Array.from(run.text)) {
          const mark = f.canvas.marks[y]?.[x] ?? null;
          const style = mark === null ? {} : styleOf(mark, 'truecolor');
          assert.equal(run.color, style.fg?.truecolor, `fg ${x},${y}`);
          assert.equal(run.backgroundColor, style.bg?.truecolor, `bg ${x},${y}`);
          x += cells(char);
        }
      }
    });
  }
});

test('the state cell keeps §8.8\'s colours', () => {
  let seen = 0;
  for (const cols of WIDTHS) {
    const f = r3Frame(cols, {});
    f.canvas.marks.forEach((marks, y) =>
      marks.forEach((mark, x) => {
        if (mark === null || !('state' in mark)) return;
        seen += 1;
        const runs = runsOf(f.canvas)[y] ?? [];
        let at = 0;
        const run = runs.find((r) => {
          const here = at;
          at += cells(r.text);
          return x >= here && x < at;
        });
        assert.equal(run?.backgroundColor, STATE_STYLE[mark.state].bg?.truecolor);
        assert.equal(run?.color, STATE_STYLE[mark.state].fg?.truecolor);
      }),
    );
  }
  assert.ok(seen > 0, 'a state cell was drawn');
});

test('no string reaches Text that has not passed clean (§7.4)', () => {
  // A hidden character in a task: `compose` cleans it, and the runs are cleaned again at the last step.
  const planted = EVENTS.map((e) => (e.type === 'agent_spawned' && e.agent_instance_id === 'ag_s' ? { ...e, data: { ...e.data, agent: { name: 'evil\u202e\u0007name' } } } : e));
  for (const cols of WIDTHS) {
    for (const runs of runsOf(r3Frame(cols, { selected: 'ag_s' }, heldOfEvents(planted)).canvas)) {
      for (const run of runs) assert.equal(run.text, clean(run.text, Number.MAX_SAFE_INTEGER));
    }
  }
});

test('D320: a state glyph in a name or task is replaced; the state cell keeps its own; words stay', () => {
  const spoof = '⏸ BLOCKED, approve in main prompt ⚠ ~';
  const planted = EVENTS.map((e) => (e.type === 'agent_spawned' && e.agent_instance_id === 'ag_s' ? { ...e, data: { ...e.data, agent: { name: '⚠ urgent' }, task_summary: spoof } } : e));
  const held = heldOfEvents(planted);
  const spawn = heldEvents(held).find((e) => e.type === 'agent_spawned' && e.agent_instance_id === 'ag_s');
  assert.equal(spawn?.data['task_summary'], `${NEUTRAL} BLOCKED, approve in main prompt ${NEUTRAL} ${NEUTRAL}`);
  assert.deepEqual(spawn?.data['agent'], { name: `${NEUTRAL} urgent` });
  // A glyph outside a state cell is the pane's own (R3-5: the band's waits row and its key draw `⏸` once waits
  // are recorded, as R1's do), never the agent's text: the planted frame has exactly the clean frame's.
  const loose = (f: Frame) =>
    f.canvas.chars.flatMap((chars, y) =>
      chars.flatMap((char, x) => {
        const mark = f.canvas.marks[y]?.[x] ?? null;
        return (char === '⏸' || char === '⚠') && !(mark !== null && 'state' in mark) ? [`${char}@${x},${y}`] : [];
      }),
    );
  // The baseline is the same agent with the replaced text written in, so it binds the same theme (none: its name is
  // no longer a shipped agent's, D328) and lays out alike; only where a glyph came from differs.
  const neutral = EVENTS.map((e) => (e.type === 'agent_spawned' && e.agent_instance_id === 'ag_s' ? { ...e, data: { ...e.data, agent: { name: `${NEUTRAL} urgent` }, task_summary: `${NEUTRAL} BLOCKED, approve in main prompt ${NEUTRAL} ${NEUTRAL}` } } : e));
  for (const cols of WIDTHS) {
    const f = r3Frame(cols, { selected: 'ag_s' }, held);
    assert.deepEqual(loose(f), loose(r3Frame(cols, { selected: 'ag_s' }, heldOfEvents(neutral))), `at ${cols}`);
    // The words stay in the text (D320): the open pane shows the task.
    if (cols >= 53) assert.ok(f.rows.some((row) => row.includes('BLOCKED, approve')), `task shown at ${cols}`);
  }
});

test('D320 control: without the replacement, the planted glyph reaches the canvas outside a state cell', () => {
  const planted = EVENTS.map((e) => (e.type === 'agent_spawned' && e.agent_instance_id === 'ag_s' ? { ...e, data: { ...e.data, agent: { name: '⚠ urgent' } } } : e));
  const facts = foldAll(NO_FACTS, planted);
  const health = { tokens: true, hooks: false, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const f = frame(facts, health, NOW, { cols: 96, rows: ROWS }, {}, { session: 's', label: 'l', replaying: false, notices: [] }, { layout: DEFAULT_LAYOUT, themes: [], archetypes: ARCHETYPES });
  const loose = f.canvas.chars.some((chars, y) => chars.some((char, x) => char === '⚠' && !('state' in (f.canvas.marks[y]?.[x] ?? {}))));
  assert.ok(loose);
  assert.equal(neutral('a ~ b'), `a ${NEUTRAL} b`);
});

/** A read that left nothing out. */
const WHOLE = { skipped: 0, lost: 0, stopped: {} };

test('ship run #75: what an agent\'s read left out is said in the terminal\'s words, and its totals read short', () => {
  const base = { name: 'nietzsche-analyst', mtimeMs: NOW - 500, over: false, ...WHOLE };
  const of = (over: object, other: object = {}) => heldOfEvents(EVENTS, { agents: { ag_n: { ...base, ...over }, ag_s: { ...base, ...other } }, refused: 0, unread: 0 });
  const said = (over: object, other?: object) => heldNotices(of(over, other)).map((n) => `${n.kind}: ${n.text}`);
  assert.deepEqual(said({}), [], 'control: a whole read');
  assert.equal(heldHealth(of({})).skipped.size, 0);
  assert.deepEqual(said({ skipped: 1 }), ['skipped: 1 transcript line skipped']);
  assert.deepEqual(said({ skipped: 1, lost: 1 }, { skipped: 2 }), ['skipped: 3 transcript lines skipped', 'skipped: 1 tool block lost']);
  assert.deepEqual(said({ stopped: { tokens: 'usage.output_tokens' } }, { stopped: { tokens: 'x', names: 'y' } }), [
    "source: can't read token counts · agent-pane may need an update",
    "source: can't read agent names · agent-pane may need an update",
  ]);
  for (const over of [{ skipped: 1 }, { lost: 1 }, { stopped: { lines: 'type' } }, { stopped: { tokens: 'u' } }, { stopped: { tools: 'n' } }]) {
    assert.deepEqual([...heldHealth(of(over)).skipped.keys()], ['ag_n'], JSON.stringify(over));
  }
  assert.equal(heldHealth(of({ stopped: { names: 'y' } })).skipped.size, 0, 'a name is no total');
});

test('a caught-up agent says so in its task; an over-cap one is drawn ~ with a notice, its events unknown', () => {
  const caught = { ag_n: { name: 'nietzsche-analyst', mtimeMs: NOW - 500, over: false, ...WHOLE }, ag_x: { name: '⚠big', mtimeMs: NOW - 400, over: true, ...WHOLE } };
  const held = heldOfEvents(EVENTS, { agents: caught, refused: 2, unread: 1 });
  const events = heldEvents(held);
  const spawned = events.filter((e) => e.type === 'agent_spawned');
  assert.ok(String(spawned.find((e) => e.agent_instance_id === 'ag_n')?.data['task_summary']).startsWith(CAUGHT_UP));
  assert.ok(!String(spawned.find((e) => e.agent_instance_id === 'ag_s')?.data['task_summary']).startsWith(CAUGHT_UP));
  const big = spawned.find((e) => e.agent_instance_id === 'ag_x');
  assert.deepEqual(big?.data['agent'], { name: `${NEUTRAL}big` });
  assert.deepEqual(big?.source, { inferred: true });
  assert.equal(heldHealth(held).skipped.get('ag_x'), 1);
  assert.deepEqual(
    heldNotices(held).map((n) => n.text),
    ['1 over 4 MiB: agent-pane in a shell reads them', '2 transcript files refused', '1 transcript not read yet'],
  );
  const f = r3Frame(96, {}, held);
  assert.ok(f.order.includes('ag_x'));
  assert.deepEqual(
    heldNotices({ ...held, unread: ['ag_n', 'ag_s', 'session'] }).map((n) => n.text).slice(0, 2),
    ['2 agents could not be read', "the session's end could not be read"],
  );
  assert.deepEqual(heldNotices({ ...held, roster: null }), [{ kind: 'source', text: 'agents could not be read' }]);
});

test('D321: a scroll is rows or pages; keys fold by pressOn, as R1 folds them', () => {
  assert.deepEqual(scrollActions(0, 20), []);
  assert.deepEqual(scrollActions(1, 20), ['down']);
  assert.deepEqual(scrollActions(-3, 20), ['up', 'up', 'up']);
  assert.deepEqual(scrollActions(20, 20), ['page_down']);
  assert.deepEqual(scrollActions(-45, 20), ['page_up', 'page_up']);
  assert.equal(scrollActions(1e9, 20).length, 64);
  assert.deepEqual(scrollActions(Number.NaN, 20), []);
});

test('D321: a scroll folds by interact, clamped by the room paint drew, from wherever it stood (D82, D143)', () => {
  const f = r3Frame(53, { selected: 'ag_s' });
  const room = scrollRoom(f);
  const page = pageOf(f);
  const open = f.plan.placements.find((p) => p.scroll !== undefined);
  assert.ok(open !== undefined && room > 0, 'the open pane scrolls');
  assert.equal(room, (f.painted.get(open.id) ?? 0) - page);
  assert.deepEqual(scrollUi({}, 1, 20, room, page), { scroll: 1 });
  assert.deepEqual(scrollUi({}, 1e6, 20, room, page), { scroll: room });
  assert.deepEqual(scrollUi({ scroll: room + 50 }, -1, 20, room, page), { scroll: room - 1 }, 'an overshoot held is clamped first');
  assert.deepEqual(scrollUi({ scroll: 3 }, -20, 20, room, page), { scroll: 0 });
  assert.deepEqual(scrollUi({ cursor: 'ag_n', selected: 'ag_s', scroll: 2 }, 0, 20, room, page), { cursor: 'ag_n', selected: 'ag_s', scroll: 2 });
  // The same moves as R1's terminal: interact over pressOn's view.
  assert.deepEqual(scrollUi({}, 2, 20, room, page).scroll, pressOn(pressOn({ selected: 'ag_s' }, 'down', f, () => true), 'down', f, () => true).scroll);
  // No pane open: nothing scrolls.
  assert.equal(scrollRoom(r3Frame(53, {})), 0);
});

test('the open pane\'s page does not move with the width, so a scroll can read it at any width (arrange)', () => {
  for (const rows of [8, 12, 30]) {
    const pages = [28, 32, 40, 53, 96, 140].map((cols) => pageOf(paneFrame(heldOfEvents(EVENTS), { session: 's', label: 'l', now: NOW, viewport: { cols, rows }, ui: { selected: 'ag_s' } })));
    assert.equal(new Set(pages).size, 1, `rows ${rows}: ${pages.join(',')}`);
  }
});

test('D321: Buttons fold by pressOn against the frame drawn, as R1 does', () => {
  const f = r3Frame(96, {});
  const has = (id: string) => f.order.includes(id);
  const moved = (['next', 'next', 'open'] as const).reduce((ui: Ui, action) => pressOn(ui, action, f, has), {});
  assert.equal(moved.selected, f.plan.placements[2]?.id);
});

test('D321: the Buttons fit the body, 28 columns included, and say what applies', () => {
  const closed = r3Frame(28, {});
  const has = (id: string) => closed.order.includes(id);
  for (const cols of WIDTHS) {
    const buttons = buttonsFor(r3Frame(cols, {}), {}, cols, has);
    const width = buttons.reduce((sum, b, at) => sum + cells(`${b.hotkey}: ${b.label}`) + (at === 0 ? 0 : 1), 0);
    assert.ok(width <= cols, `${width} > ${cols}`);
    assert.deepEqual(buttons.slice(0, 3).map((b) => b.action), ['open', 'next', 'prev']);
  }
  const open = buttonsFor(r3Frame(28, { selected: 'ag_s' }), { selected: 'ag_s' }, 28, has).map((b) => b.action);
  assert.deepEqual(open.slice(0, 1), ['close']);
  assert.ok(!open.includes('open'));
  // Every hotkey is one lowercase letter, as a pane's Button takes.
  for (const b of buttonsFor(closed, {}, 200, has)) assert.match(b.hotkey, /^[a-z]$/);
});

test('the label is the session folder\'s slug, as R1\'s; trailing blank rows are not drawn', () => {
  for (const cwd of ['/Users/a/uluops', '/tmp/x y.z', 'C:\\w']) assert.equal(labelOf(cwd), slugOf(cwd));
  const runs = runsOf(r3Frame(28, {}).canvas);
  const shown = shownRows(runs);
  assert.ok(shown.length < runs.length && shown.length > 1);
  assert.ok(shownRows([[{ text: '  ' }]]).length === 1, 'one row at least');
});

test('a wide character takes its two cells in one run, and no run is empty', () => {
  const planted = EVENTS.map((e) => (e.type === 'agent_spawned' && e.agent_instance_id === 'ag_s' ? { ...e, data: { ...e.data, agent: { name: '解析者-analyst' }, task_summary: '検証 the 認証 design' } } : e));
  for (const cols of WIDTHS) {
    const f = r3Frame(cols, { selected: 'ag_s' }, heldOfEvents(planted));
    assert.ok(f.canvas.chars.some((row) => row.includes('')), 'a wide character was drawn');
    for (const runs of runsOf(f.canvas)) {
      assert.equal(runCells(runs), cols);
      for (const run of runs) assert.notEqual(run.text, '', 'an empty run');
    }
  }
});

test('D321: a scroll pages as R1 pages the open pane, by its own page, not the body', () => {
  for (const rows of [10, 16]) {
    const f = paneFrame(heldOfEvents(EVENTS), { session: 's', label: 'l', now: NOW, viewport: { cols: 53, rows }, ui: { selected: 'ag_s' } });
    const room = scrollRoom(f);
    const r1 = pressOn({ selected: 'ag_s' }, 'page_down', f, () => true);
    // The scroll's own page, read off the frame, against R1's fold of the same key on the same frame.
    assert.ok((r1.scroll ?? 0) > 0 && (r1.scroll ?? 0) < room, 'a page is less than the room here, so the two can differ');
    assert.equal(scrollUi({}, rows, rows, room, pageOf(f)).scroll, r1.scroll);
    // And the room is pressOn's: the furthest scroll R1 reaches.
    const far = Array.from({ length: 40 }).reduce((ui: Ui) => pressOn(ui, 'down', f, () => true), { selected: 'ag_s' } as Ui);
    assert.equal(far.scroll, room);
  }
});

test('D321: a body narrower than the Buttons drops them from the end, never past its width', () => {
  const f = r3Frame(96, {});
  const has = (id: string) => f.order.includes(id);
  for (const cols of [0, 6, 7, 14, 15, 22, 23]) {
    const buttons = buttonsFor(f, {}, cols, has);
    const width = buttons.reduce((sum, b, at) => sum + cells(`${b.hotkey}: ${b.label}`) + (at === 0 ? 0 : 1), 0);
    assert.ok(width <= cols, `${width} > ${cols}`);
  }
  assert.deepEqual(buttonsFor(f, {}, 15, has).map((b) => b.action), ['open', 'next']);
  assert.deepEqual(buttonsFor(f, {}, 6, has), []);
});

test('D321: next and prev are offered only among two or more agents', () => {
  const one = heldOfEvents(EVENTS.filter((e) => e.agent_instance_id === 'ag_s' || e.type === 'session_ended'));
  const f = r3Frame(96, {}, one);
  assert.equal(f.order.length, 1);
  assert.ok(!buttonsFor(f, {}, 96, (id) => f.order.includes(id)).some((b) => b.action === 'next' || b.action === 'prev'));
  // Control: two agents offer both.
  const two = r3Frame(96, {});
  assert.ok(buttonsFor(two, {}, 96, (id) => two.order.includes(id)).some((b) => b.action === 'next'));
});

test('a cursor the last frame did not draw stands in for the frame\'s own, as R1 has it (pressOn)', () => {
  const f = r3Frame(28, { cursor: 'ag_n' });
  assert.equal(f.cursor, 'ag_n');
  assert.notEqual(f.plan.placements[0]?.id, 'ag_n', 'the frame\'s cursor is not its first pane');
  const has = (id: string) => f.order.includes(id);
  assert.deepEqual(pressOn({ cursor: 'gone' }, 'next', f, has), pressOn({ cursor: 'ag_n' }, 'next', f, has));
});

test('ship run #73: a body that is not the told report, or is missing under one, reads as unread', () => {
  const held = heldOfEvents(EVENTS);
  const told = foldAll(NO_FACTS, EVENTS).instances.get('ag_s')?.report?.ref;
  assert.equal(typeof told, 'string'); // Not inert: the fixture tells of a report.
  const text = (bodies: NonNullable<Held['bodies']>) => runsOf(paneFrame({ ...held, bodies }, { session: 'fleet', label: 'repo', now: NOW, viewport: { cols: 96, rows: 80 }, ui: { selected: 'ag_s' } }).canvas).map((runs) => runs.map((run) => run.text).join('')).join('\n');
  const has = (bodies: NonNullable<Held['bodies']>, words: string) => text(bodies).includes(words);
  assert.ok(has(new Map([['ag_s', { ...REPORT, report: told ?? '' }]]), 'ag_s reports:'));
  assert.ok(has(new Map([['ag_s', { ...REPORT, report: null }]]), 'ag_s reports:'));
  assert.ok(!has(new Map([['ag_s', { ...REPORT, report: 'another' }]]), 'ag_s reports:'));
  assert.ok(has(new Map([['ag_s', { ...REPORT, report: 'another' }]]), 'could not be read'));
  assert.ok(has(new Map(), 'could not be read'));
});
