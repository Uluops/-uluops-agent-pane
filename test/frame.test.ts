import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cells } from '@uluops/agent-pane-theme/width';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import { foldAll, NO_FACTS, type AgentFacts, type Facts } from '../src/fold.js';
import { frame, lookOf, type Looks, type Status } from '../src/frame.js';
import { PLAIN_LOOK } from '../src/paint.js';
import { cleanBody } from '../src/sanitize.js';
import type { PaneEvent } from '../src/normalize.js';
import type { ViewHealth } from '../src/project.js';
import type { Theme } from '../src/resolve.js';

const root = new URL('../../', import.meta.url);
const events = readFileSync(new URL('test/fixtures/fleet-run.events.jsonl', root), 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '')
  .map((line) => JSON.parse(line) as PaneEvent);
const facts: Facts = foldAll(NO_FACTS, events);
const end = Math.max(...events.map((e) => e.t_ms));
const HEALTH: ViewHealth = { tokens: true, hooks: false, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
const ARCHE: ReadonlyMap<unknown, Theme> = new Map([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]);
const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: ARCHE };
const draw = (vp = { cols: 80, rows: 24 }, more: Partial<Status> = {}, f: Facts = facts, looks: Looks = LOOKS) =>
  frame(f, HEALTH, end, vp, {}, { ...STATUS, ...more }, looks);

test('the shipped layout is the reviewed document, byte for byte in meaning', () => {
  assert.deepEqual(DEFAULT_LAYOUT, JSON.parse(readFileSync(new URL('test/fixtures/default.layout.json', root), 'utf8')));
});

test('a frame fills the viewport: the view line, then every agent placed', () => {
  const { rows, plan, painted } = draw();
  assert.equal(rows.length, 24);
  for (const row of rows) assert.ok(cells(row) <= 80, row);
  assert.ok(rows[0]?.startsWith('abcdef01 demo · '), rows[0]);
  assert.equal(plan.placements.length + plan.overflow, facts.instances.size);
  assert.deepEqual([...painted.keys()].sort(), plan.placements.map((p) => p.id).sort());
  for (const n of painted.values()) assert.ok(n >= 1);
});

test('the view line counts running and finished by the stop rule', () => {
  const { rows } = draw({ cols: 200, rows: 40 });
  assert.match(rows[0] ?? '', / · \d+ running · \d+ finished/);
  const [, running, done] = /(\d+) running · (\d+) finished/.exec(rows[0] ?? '') ?? [];
  assert.equal(Number(running) + Number(done), facts.instances.size);
});

test('notices reach the view line, and a standing session end speaks for itself', () => {
  assert.ok(draw({ cols: 120, rows: 30 }, { notices: [{ kind: 'skipped', text: '3 transcript lines skipped' }] }).rows[0]?.includes('⚠ 3 transcript lines skipped'));
  const ended: Facts = { ...facts, ends: [{ t: end + 1, reason: 'exit' }] };
  assert.ok(draw({ cols: 120, rows: 30 }, {}, ended).rows[0]?.includes('session ended: exit'));
  assert.ok(draw({ cols: 120, rows: 30 }, { replaying: true }).rows[0]?.includes('catching up'));
});

test('a pane that fails to draw says so, alone, and the others draw', () => {
  const broken: Looks = { ...LOOKS, archetypes: new Map() };
  const { rows } = draw({ cols: 200, rows: 40 }, {}, facts, broken);
  assert.ok(rows.some((row) => row.includes('pane failed')), rows.join('\n'));
  assert.equal(rows.length, 40);
});

test('ship run #71: a screen of no rows drew no notice', () => {
  const more = { notices: [{ kind: 'hooks', text: 'hooks: off · h installs them' }] };
  assert.equal(draw({ cols: 120, rows: 5 }, more).said, 'hooks: off · h installs them', 'control: drawn on one with rows');
  assert.equal(draw({ cols: 120, rows: 0 }, more).said, null);
});

test('PC-5: a session with no subagents says so under its line; the screen used to be blank', () => {
  const { rows, plan } = draw({ cols: 80, rows: 24 }, {}, NO_FACTS);
  assert.equal(plan.placements.length, 0);
  assert.match(rows[0] ?? '', /0 running · 0 finished/);
  const said = (vp: { cols: number; rows: number }, more: Partial<Status> = {}, f: Facts = NO_FACTS) => draw(vp, more, f).rows.slice(1).filter((row) => row.trim() !== '').map((row) => row.trim());
  assert.deepEqual(said({ cols: 80, rows: 24 }), ['no subagents yet · each gets a pane here when the session starts one']);
  assert.deepEqual(said({ cols: 60, rows: 24 }), ['no subagents yet'], 'the short form where the long one would be cut');
  assert.deepEqual(said({ cols: 80, rows: 2 }), ['no subagents yet · each gets a pane here when the session starts one'], 'two rows are enough');
  assert.equal(draw({ cols: 80, rows: 1 }, {}, NO_FACTS).rows.length, 1);
  assert.deepEqual(said({ cols: 80, rows: 24 }, {}, { ...NO_FACTS, ends: [{ t: end + 1, reason: 'exit' }] }), ['no subagents: this session started none'], 'an ended one starts no more');
  assert.deepEqual(said({ cols: 80, rows: 24 }, { replaying: true }), [], 'not while catching up: they may be further on');
  assert.ok(!draw().rows.some((row) => row.includes('no subagents')), 'nor with agents');
  // PC-7: some ran, and their files are missing: `no subagents yet` under that fault was untrue.
  assert.deepEqual(said({ cols: 80, rows: 24 }, { agentsUnfound: true }), ["subagents ran, but their files can't be found"]);
  assert.deepEqual(said({ cols: 40, rows: 24 }, { agentsUnfound: true }), ['subagent files not found']);
  assert.deepEqual(said({ cols: 80, rows: 24 }, { agentsUnfound: true }, { ...NO_FACTS, ends: [{ t: end + 1, reason: 'exit' }] }), ["subagents ran, but their files can't be found"], 'ended or not');
});

const renamed = (names: (id: string, n: number) => string): Facts => ({
  ...facts,
  instances: new Map([...facts.instances].map(([id, agent], n) => [id, { ...agent, identity: { ...agent.identity, name: names(id, n) } } as AgentFacts])),
});

test('a session end stops every agent idle since, and the counts follow', () => {
  // Every fixture agent has stopped by its last event, so make them all still running at `end`.
  const running: Facts = {
    ...facts,
    instances: new Map([...facts.instances].map(([id, agent]) => [id, { ...agent, life: { ...agent.life, done_t: null, flag_t: null, interrupt_t: null, end_t: null, last_t: end } } as AgentFacts])),
  };
  const live = /(\d+) running · (\d+) finished/.exec(draw({ cols: 200, rows: 40 }, {}, running).rows[0] ?? '') ?? [];
  assert.ok(Number(live[1]) > 0, 'running agents, or this proves nothing');
  const ended: Facts = { ...running, ends: [{ t: end + 1, reason: 'exit' }] };
  const after = /(\d+) running · (\d+) finished/.exec(draw({ cols: 200, rows: 40 }, {}, ended).rows[0] ?? '') ?? [];
  assert.deepEqual([Number(after[1]), Number(after[2])], [0, facts.instances.size]);
});

test('panes start below the view line and stay inside the screen', () => {
  for (const vp of [{ cols: 80, rows: 24 }, { cols: 120, rows: 5 }, { cols: 60, rows: 12 }]) {
    const { plan } = draw(vp);
    for (const p of plan.placements) assert.ok(p.y + p.h <= vp.rows - 1, `${JSON.stringify(vp)}: ${JSON.stringify(p)}`);
  }
});

test('a strip paints to its inside, so compose cuts nothing it chose (D129)', () => {
  const long = renamed(() => 'x'.repeat(100));
  for (const cols of [60, 80, 120]) {
    const { rows, plan } = draw({ cols, rows: 4 }, {}, long);
    assert.ok(plan.placements.length > 0 && plan.placements.every((p) => p.h === 1), 'strips, or this proves nothing');
    for (const row of rows.slice(1, 1 + plan.placements.length)) assert.ok(!row.endsWith('…'), `${cols}: ${row}`);
  }
});

test('agents sharing a definition are numbered on screen', () => {
  const twins = renamed(() => 'twin');
  assert.ok(draw({ cols: 120, rows: 30 }, {}, twins).rows.some((row) => row.includes('twin #2')));
});

test('what did not fit is counted on the view line', () => {
  const line = draw({ cols: 120, rows: 3 }).rows[0] ?? '';
  assert.match(line, /\+\d+ off screen/);
});

test('a pane that fails names itself Agent when its name is not a string', () => {
  const odd = renamed(() => 42 as unknown as string);
  const broken: Looks = { ...LOOKS, archetypes: new Map() };
  const { rows } = draw({ cols: 200, rows: 40 }, {}, odd, broken);
  assert.ok(rows.some((row) => row.includes('Agent  pane failed')), rows.join('\n'));
});

test("lookOf carries a theme's captions and closing line, and reads anything else as plain (D156)", () => {
  const theme = { theme_id: 't', voice: { labels: { report: 'TESTIMONY', findings: 'VERDICTS' }, closing: 'So it was seen.' } };
  assert.deepEqual(lookOf(theme), { labels: { report: 'TESTIMONY', findings: 'VERDICTS' }, closing: 'So it was seen.' });
  assert.equal(lookOf({ theme_id: 't' }), PLAIN_LOOK);
  assert.equal(lookOf({ theme_id: 't', voice: null }), PLAIN_LOOK);
  // A hand-built theme with the wrong shapes: nothing that isn't a string reaches paint.
  assert.deepEqual(lookOf({ theme_id: 't', voice: { labels: { report: 5, findings: 'OK' }, closing: 7 } }), { labels: { findings: 'OK' }, closing: null });
  assert.deepEqual(lookOf({ theme_id: 't', voice: { labels: 'x' } }), { labels: {}, closing: null });
});

test('a strip of rows has a heading over it, and its columns line up (D180)', () => {
  const first = [...facts.instances.keys()][0] as string;
  const open = frame(facts, HEALTH, end, { cols: 100, rows: 24 }, { selected: first }, STATUS, LOOKS);
  assert.ok(open.plan.heading !== undefined, 'an open pane with others has a strip');
  const heading = open.rows[(open.plan.heading as number) + 1] as string;
  assert.ok(heading.trimStart().startsWith('agent'), heading);
  const strip = open.plan.placements.filter((p) => p.tier === 'row').map((p) => open.rows[p.y + 1] as string);
  assert.ok(strip.length >= 2, 'more than one row to align');
  const at = heading.indexOf('status');
  for (const line of strip) assert.match(line.slice(at, at + 1), /[^ ]/, line);
  assert.ok(!open.painted.has(''), 'the heading is not a pane');
  const ys = open.plan.placements.filter((p) => p.tier === 'row').map((p) => p.y);
  assert.equal(Math.min(...ys), (open.plan.heading as number) + 1, 'the rows start under the heading, none under it');
});

test('a strip\'s columns hold still when fewer of its rows fit: every agent in the view sizes them (D180)', () => {
  for (const selected of facts.instances.keys()) {
    const at = (rows: number) => {
      const f = frame(facts, HEALTH, end, { cols: 100, rows }, { selected }, STATUS, LOOKS);
      return { shown: f.plan.placements.length - 1, column: (f.rows[(f.plan.heading as number) + 1] as string).indexOf('status') };
    };
    const all = at(24);
    const few = at(7);
    assert.ok(few.shown < all.shown, `${selected}: the small view shows fewer rows`);
    assert.equal(few.column, all.column, selected);
  }
});

// f8 (recorder spec §3.7, D271): the frame's spend top over a seeded sequence of frames, read from the grid
// key, moves only in a frame with one of §3.7's causes.
test('f8: the frame\'s top moves only with new spend, the placed panes, a rise, a wave start or a display level', async () => {
  const { drawnLength } = await import('../src/recorder.js');
  const t0 = 1_794_873_600_000;
  let id = 0;
  const ev = (agent: string, type: string, t: number, data: object): PaneEvent => ({
    spec: 'agent-pane-event/0.3', event_id: `f8-${(id += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'],
  });
  const spawn = (agent: string, t: number) => ev(agent, 'agent_spawned', t, { agent: { name: `scout-${agent}`, agent_type: 'explorer' }, task_summary: 'look' });
  const call = (agent: string, t: number) => [ev(agent, 'tool_call', t, { call_id: `${agent}${t}`, tool: 'Read', phase: 'start' }), ev(agent, 'tool_call', t + 1500, { call_id: `${agent}${t}`, phase: 'end' })];
  const spend = (agent: string, t: number, input: number) => ev(agent, 'token_delta', t, { input, cached_input: 0, cache_creation: 0, cache_read: 0, output: 0, thinking: 0, accuracy: 'exact' });
  const all: PaneEvent[] = [
    // a: calls to 60 s, a 3,000-token spike at 20.3 s, then quiet and alive, so its strip only re-fits.
    spawn('a', t0), ...[1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57].flatMap((s) => call('a', t0 + s * 1000)), spend('a', t0 + 20_300, 3000), spend('a', t0 + 44_000, 50),
    // b: small spend every 8 s; its calls keep the wave live.
    spawn('b', t0 + 300), ...Array.from({ length: 15 }, (_, k) => [...call('b', t0 + 2000 + k * 8000), spend('b', t0 + 3700 + k * 8000, 40)]).flat(),
    // c: spawned 1.7 s before a, so its band holds the wave's start 1.7 s back from the first frame (D281).
    spawn('c', t0 - 1700), ...call('c', t0 + 30_000),
    // d: spawned at 90.9 s, which narrows every pane to display level 1, and a burst 1.05 s later in the 2 s
    // bucket its spawn cuts to a 1.1 s sliver: 8,000 over the bucket. A frame apart, so the frame at 91 s
    // shows a's spike at level 1 before d's burst (D281: d's band, and its spend, show from its spawn).
    spawn('d', t0 + 90_900), ...call('d', t0 + 91_200), spend('d', t0 + 91_950, 8000),
  ].sort((x, y) => x.t_ms - y.t_ms);
  const vp = { cols: 160, rows: 48 };
  const frames = Array.from({ length: 118 }, (_, k) => t0 + 2000 + k * 1000).map((now) => {
    const seen = all.filter((e) => e.t_ms <= now);
    const f = foldAll(NO_FACTS, seen);
    const f8 = frame(f, { ...HEALTH, hooks: true }, now, vp, { key: true }, STATUS, LOOKS);
    const top = f8.rows.map((r) => /▇ ~?([\d.]+k?)\/s/.exec(r)?.[1]).find((x) => x !== undefined) ?? '';
    const levels = [...f.instances.values()].map((a) => a.trace.level).join();
    const placed = f8.plan.placements.map((p) => `${p.id}:${p.tier}:${p.w}`).join();
    // The display level of each placed width on either possible start (§3.7: a re-fit that crosses one).
    const display = f8.plan.placements.flatMap((p) => [t0 - 1700, t0].map((s) => Math.floor(Math.log2(drawnLength(s, now, p.w - 2, true) / (p.w - 2) / 1000)))).join();
    // An agent has a band from its first transcript line (D281).
    const lines = ['agent_spawned', 'token_delta', 'tool_call', 'file_touched'];
    return { now, top, levels, placed, display, bands: seen.filter((e) => lines.includes(e.type)).map((e) => e.agent_instance_id).filter((x, i, xs) => xs.indexOf(x) === i).join() };
  });
  let refits = 0;
  for (let k = 1; k < frames.length; k += 1) {
    const [p, q] = [frames[k - 1], frames[k]] as [(typeof frames)[number], (typeof frames)[number]];
    const spent = all.some((e) => e.type === 'token_delta' && e.t_ms > p.now && e.t_ms <= q.now);
    const cause = spent || p.levels !== q.levels || p.placed !== q.placed || p.display !== q.display || p.bands !== q.bands;
    if (!cause) {
      assert.equal(q.top, p.top, `at ${(q.now - t0) / 1000} s the top moved with no cause`);
      if ((q.now - t0) / 1000 > 61 && (q.now - t0) / 1000 < 90) refits += 1;
    }
  }
  assert.ok(frames.at(-1)?.placed.split(',').every((p) => !p.includes(':tile:')), frames.at(-1)?.placed);
  assert.ok(refits >= 10, `${refits} quiet frames between 61 s and 90 s, where a's strip re-fits`);
  assert.ok(frames.some((f) => f.top === '1.5k'), `a's spike at display level 1, 3,000 over 2 s: ${frames.map((f) => f.top).join(' ')}`);
  assert.equal(frames.at(-1)?.top, '4.0k', 'd\'s burst over the 2 s bucket, not 8,000 over its 1.1 s sliver');
});

// D293 at frame level (run #50): the look rule is the open pane's last line, inside its border, counted in the
// scroll extent (`painted`), so scrolling to the end shows it as the last visible row and not before.
test('D293: scrolled to its end, the open pane\'s last visible row is the look rule; at the top it is below the page', () => {
  const selected = [...facts.instances.keys()][0] as string;
  for (const rows of [10, 14, 24]) {
    const at = (scroll: number) => {
      const f = frame(facts, HEALTH, end, { cols: 100, rows }, { selected, scroll }, STATUS, LOOKS);
      const open = f.plan.placements.find((p) => p.id === selected);
      assert.ok(open !== undefined && open.scroll !== undefined, `${rows}: the open pane is placed`);
      // Inside the border: the frame's rows are one under the view line.
      const inside = f.rows.slice(open.y + 2, open.y + open.h).map((row) => row.slice(open.x + 1, open.x + open.w - 1));
      return { inside, lines: f.painted.get(selected) as number, page: open.h - 2 };
    };
    const top = at(0);
    assert.ok(top.lines > top.page, `${rows}: the pane scrolls`);
    assert.ok(!top.inside.some((row) => row.includes('— LOOK —')), `${rows}: not on the first page`);
    const last = top.lines - top.page;
    const atEnd = at(last);
    assert.match(atEnd.inside.at(-1) ?? '', /^— LOOK — default · no theme matched — *$/, `${rows}: ${atEnd.inside.join('\n')}`);
    assert.ok(!at(last - 1).inside.some((row) => row.includes('— LOOK —')), `${rows}: one line short of the end, not shown`);
    // Past the end changes nothing: the extent ends at the rule (D143).
    assert.deepEqual(at(last + 100).inside, atEnd.inside, `${rows}: clamped at the rule`);
  }
});

// U20b (D331) at frame level (run of U20b mutants: `Surface.open` from `frame` survived paint-level tests): only the
// open pane draws a theme's icon at 24×24; a grid's focus panes, however wide, draw the 12×12.
test('D331: frame tells the open pane it is open, so it alone draws the 24×24 icon', () => {
  const icon = Array.from({ length: 24 }, () => 'a'.repeat(24));
  const iconed: Theme = { theme_id: 'archetype/default', sprite: { glyph: 'o', legend: { '.': 'transparent', a: 'accent' }, emblem: [], icon } };
  const looks: Looks = { ...LOOKS, archetypes: new Map([['default', iconed]]) };
  const selected = [...facts.instances.keys()][0] as string;
  const f = frame(facts, HEALTH, end, { cols: 120, rows: 40 }, { selected, scroll: 0 }, STATUS, looks);
  const open = f.plan.placements.find((p) => p.id === selected);
  assert.ok(open !== undefined && open.scroll !== undefined && open.w - 2 >= 64, 'the open pane is placed, 64 or more inside');
  const inside = f.rows.slice(open.y + 2, open.y + 2 + 12).map((row) => row.slice(open.x + 1, open.x + 1 + 26));
  assert.deepEqual(inside.map((r) => r.slice(0, 24)), Array.from({ length: 12 }, () => '█'.repeat(24)), inside.join('\n'));
  // A grid of focus panes 118 wide inside, far past ICON_BESIDE: each draws the 12×12, the column at 14.
  const grid = frame(facts, HEALTH, end, { cols: 240, rows: 160 }, {}, STATUS, looks);
  const panes = grid.plan.placements.filter((p) => p.id !== '');
  assert.ok(panes.length > 1 && panes.every((p) => p.tier === 'focus' && p.scroll === undefined && p.w - 2 >= 64), panes.map((p) => `${p.tier} ${p.w}`).join(' '));
  for (const p of panes) {
    // Inside the border, one row under the view line, as the open pane's above.
    const head = grid.rows.slice(p.y + 2, p.y + 2 + 6).map((row) => row.slice(p.x + 1, p.x + 1 + 14));
    assert.deepEqual(head, Array.from({ length: 6 }, () => `${'█'.repeat(12)}  `), `${p.id}: the 12×12, then the gap\n${head.join('\n')}`);
  }
});

test('run #61: a report of any shape under the 1 MiB cap draws, with its last line reachable (control: `pane failed`)', () => {
  const MIB = 1024 * 1024;
  const id = [...facts.instances.values()].find((a) => a.life.done_t !== null)?.id as string;
  const shapes: Readonly<Record<string, string>> = {
    'short lines': 'ok\n'.repeat(MIB / 4),
    'empty lines': '\n'.repeat(MIB - 100),
    'one word': 'x'.repeat(MIB - 100),
    'a table too long to lay out': `a|b\n-|-\n${'1|2\n'.repeat(MIB / 5)}`,
  };
  for (const [name, text] of Object.entries(shapes)) {
    const body = { label: 'handback', lines: cleanBody(`${text}\nTHE LAST LINE`) };
    for (const cols of [100, 12]) {
      const f = frame(facts, HEALTH, end, { cols, rows: 24 }, { selected: id, scroll: Number.MAX_SAFE_INTEGER }, STATUS, LOOKS, new Map([[id, body]]));
      assert.ok(!f.rows.some((row) => row.includes('failed')), `${name} at ${cols}: ${f.rows.slice(0, 4).join(' / ')}`);
      if (cols === 100) assert.ok(f.rows.some((row) => row.includes('THE LAST LINE')), `${name}: ${f.rows.slice(-6).join(' / ')}`);
    }
  }
});

/** Three agents, spawned in the order given. */
const trio = (names: readonly string[], more: readonly PaneEvent[] = []): Facts =>
  foldAll(NO_FACTS, [
    ...names.map((name, k): PaneEvent => ({ spec: 'agent-pane-event/0.3', event_id: `n${k}`, t_ms: end - 5000 + k, session_id: 's', agent_instance_id: `id${k}`, type: 'agent_spawned', data: { agent: { name } } })),
    ...more,
  ]);

test('ship run #84: until a key moves it, the cursor is on a pane that asks', () => {
  const asks: PaneEvent = { spec: 'agent-pane-event/0.3', event_id: 'ask', t_ms: end - 1000, session_id: 's', agent_instance_id: 'id2', type: 'blocked', data: { block_id: 'b' } };
  const at = (f: Facts, ui = {}) => frame(f, HEALTH, end, { cols: 160, rows: 40 }, ui, STATUS, LOOKS).cursor;
  assert.equal(at(trio(['a', 'b', 'c'])), 'id0', 'with none asking, the first drawn');
  assert.equal(at(trio(['a', 'b', 'c'], [asks])), 'id2');
  assert.equal(at(trio(['a', 'b', 'c'], [asks]), { cursor: 'id1' }), 'id1', 'a cursor a person placed stays');
});

test('ship run #84: agents one theme titles alike are numbered, though their names differ', () => {
  const hume = { theme_id: 'hume', agent: { profile: 'hume' }, display: { title: 'Hume' } } as unknown as Theme;
  const looks: Looks = { ...LOOKS, themes: [{ source: 'shipped', theme: hume }] as unknown as Looks['themes'] };
  const text = draw({ cols: 160, rows: 40 }, {}, trio(['hume-analyst', 'scout', 'hume-explorer']), looks).rows.join('\n');
  assert.match(text, /Hume #2/);
  assert.equal(text.match(/Hume/g)?.length, 2);
  assert.doesNotMatch(draw({ cols: 160, rows: 40 }, {}, trio(['hume-analyst', 'scout', 'hume-explorer'])).rows.join('\n'), /#2/, 'control: untitled, their names tell them apart');
});
