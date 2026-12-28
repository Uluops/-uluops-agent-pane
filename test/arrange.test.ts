import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { arrange, listOrder, ordinals, spawnOrder, type PaneRef, type Placement, type Tier } from '../src/arrange.js';
import type { Signal } from '../src/derive.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import type { PaneEvent } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const { tiers } = JSON.parse(readFileSync(new URL('test/fixtures/default.layout.json', root), 'utf8')) as { tiers: Tier[] };
const rank = new Map(tiers.map((tier, n) => [tier.id, n]));
const min = new Map(tiers.map((tier) => [tier.id, tier.min]));
const VIEWPORTS = [{ cols: 60, rows: 9 }, { cols: 80, rows: 23 }, { cols: 120, rows: 39 }, { cols: 200, rows: 49 }];
const COUNTS = [...Array.from({ length: 14 }, (_, n) => n + 1), 17, 48, 145];
const MIXES: Record<string, (k: number, n: number) => Signal> = {
  work: () => 'working',
  'half-done': (k) => (k % 2 === 1 ? 'done' : 'working'),
  blocked: (k, n) => (k === n - 1 ? 'blocked' : 'working'),
  'all-done': () => 'done',
};
const panesOf = (n: number, mix: string): PaneRef[] =>
  Array.from({ length: n }, (_, k) => {
    const signal = (MIXES[mix] as (k: number, n: number) => Signal)(k, n);
    return { id: `a${k}`, signal, finished_at: signal === 'done' ? k : null };
  });
const live = (n: number): PaneRef[] => Array.from({ length: n }, (_, k) => ({ id: `${k}`, signal: 'working', finished_at: null }));
const number = (id: string) => Number(id.slice(1));

test('across every viewport, count and mix, nothing is lost, doubled, off screen, undersized or overlapping', () => {
  for (const vp of VIEWPORTS) {
    for (const n of COUNTS) {
      for (const mix of Object.keys(MIXES)) {
        for (const ui of [{}, { selected: 'a0' }]) {
          const panes = panesOf(n, mix);
          const tag = `${vp.cols}x${vp.rows} n=${n} ${mix} ${JSON.stringify(ui)}`;
          const plan = arrange(panes, vp, ui, tiers);
          const { placements, overflow } = plan;
          assert.deepEqual(plan, arrange(panes, vp, ui, tiers), tag);
          assert.equal(placements.length + overflow, n, tag);
          assert.ok(overflow >= 0, tag);
          assert.equal(new Set(placements.map((p) => p.id)).size, placements.length, tag);
          const used = new Set<string>();
          for (const p of placements) {
            assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= vp.cols && p.y + p.h <= vp.rows, `off screen ${tag}`);
            const need = min.get(p.tier);
            if (p.scroll === undefined) assert.ok(p.w >= (need?.cols ?? 0) && p.h >= (need?.rows ?? 0), `too small ${tag}`);
            for (let x = p.x; x < p.x + p.w; x += 1) {
              for (let y = p.y; y < p.y + p.h; y += 1) {
                assert.ok(!used.has(`${x},${y}`), `overlap ${tag}`);
                used.add(`${x},${y}`);
              }
            }
          }
          // Only the open pane carries a scroll: the selected one, or the lone agent.
          assert.deepEqual(placements.filter((p) => p.scroll !== undefined).map((p) => p.id), n === 1 || 'selected' in ui ? ['a0'] : [], `scroll ${tag}`);
          if (overflow > 0 && mix === 'blocked') {
            assert.ok(placements.some((p) => p.id === `a${n - 1}`), `a blocked pane went off screen ${tag}`);
          }
          if ('selected' in ui) {
            assert.equal(placements[0]?.id, 'a0', tag);
            if (n > 1) {
              const top = Math.max(...placements.map((p) => rank.get(p.tier) ?? 0));
              assert.equal(rank.get(placements[0]?.tier ?? ''), top, tag);
            }
          }
          if (overflow > 0 && !('selected' in ui) && (mix === 'half-done' || mix === 'all-done')) {
            const isDone = (id: string) => panes.find((pane) => pane.id === id)?.signal === 'done';
            const shown = placements.map((p) => p.id).filter(isDone).map(number);
            const hidden = panes.filter((p) => p.signal === 'done' && !placements.some((q) => q.id === p.id)).map((p) => number(p.id));
            if (shown.length > 0 && hidden.length > 0) assert.ok(Math.min(...shown) > Math.max(...hidden), `an older finished pane won ${tag}`);
          }
        }
      }
    }
  }
});

test('more panes never make a bigger tier', () => {
  for (const vp of VIEWPORTS) {
    let last = 99;
    for (const n of COUNTS) {
      const got = rank.get(arrange(panesOf(n, 'work'), vp, {}, tiers).placements[0]?.tier ?? '') ?? 0;
      assert.ok(got <= last, `${vp.cols}x${vp.rows} n=${n}`);
      last = got;
    }
  }
});

test('the tier follows the room, per the layout table', () => {
  const cases: [number, number, number, string][] = [
    [2, 80, 24, 'card'], [2, 120, 40, 'standard'], [2, 200, 50, 'focus'], [3, 80, 24, 'tile'], [3, 120, 40, 'standard'],
    [4, 120, 40, 'card'], [4, 200, 50, 'standard'], [6, 200, 50, 'card'],
  ];
  for (const [n, cols, rows, want] of cases) {
    assert.equal(arrange(live(n), { cols, rows: rows - 1 }, {}, tiers).placements[0]?.tier, want, `${n} at ${cols}x${rows}`);
  }
});

test('three tiles take the full width when the height allows', () => {
  assert.equal(arrange(live(3), { cols: 80, rows: 23 }, {}, tiers).placements[0]?.w, 80);
});

test('panes tile the grid in rows, and don\'t stack', () => {
  const placed = arrange(live(4), { cols: 80, rows: 12 }, {}, tiers).placements;
  assert.deepEqual(placed.map((p) => [p.x, p.y]), [[0, 0], [40, 0], [0, 6], [40, 6]]);
});

test('a lone agent has the top tier and a scroll, selected or not', () => {
  const [one] = arrange(live(1), { cols: 80, rows: 23 }, {}, tiers).placements;
  assert.equal(one?.tier, tiers.at(-1)?.id);
  assert.equal(one?.scroll, 0);
});

test('a selected pane takes the top tier with its scroll, and an unknown selection is none', () => {
  const [pane] = arrange(live(2), { cols: 80, rows: 12 }, { selected: '0', scroll: 3 }, tiers).placements;
  assert.deepEqual([pane?.tier, pane?.scroll], [tiers.at(-1)?.id, 3]);
  assert.equal(arrange(live(2), { cols: 80, rows: 12 }, { selected: 'gone' }, tiers).placements[0]?.scroll, undefined);
});

test('beside a selected pane, attention leads the live and the newest lead the finished', () => {
  const rest: PaneRef[] = [
    { id: 'chosen', signal: 'working', finished_at: null },
    { id: 'old', signal: 'done', finished_at: 1000 },
    { id: 'flag', signal: 'done', finished_at: 9000 },
    { id: 'calm', signal: 'working', finished_at: null },
    { id: 'stuck', signal: 'blocked', finished_at: null },
  ];
  const plan = arrange(rest, { cols: 60, rows: 12 }, { selected: 'chosen' }, tiers);
  assert.deepEqual(plan.placements.map((p) => p.id), ['chosen', 'stuck', 'calm', 'flag', 'old']);
  assert.equal(plan.overflow, 0);
  const small = arrange(rest, { cols: 60, rows: 6 }, { selected: 'chosen' }, tiers);
  assert.deepEqual(small.placements.map((p) => p.id), ['chosen', 'stuck', 'calm']);
  assert.equal(small.overflow, 2);
});

test('a finished pane keeps its space until a live one would be smaller for it', () => {
  const two: PaneRef[] = [{ id: 'a', signal: 'working', finished_at: null }, { id: 'b', signal: 'done', finished_at: 1 }];
  const both = arrange(two, { cols: 120, rows: 39 }, {}, tiers).placements;
  assert.ok(both.every((p) => p.tier !== 'row'), 'nothing needed its room');
  const crowded = [...live(3), { id: 'd', signal: 'done', finished_at: 1 } as PaneRef];
  const shrunk = arrange(crowded, { cols: 120, rows: 39 }, {}, tiers).placements;
  assert.equal(shrunk.find((p) => p.id === 'd')?.tier, 'row', 'it steps down so the live panes keep their tier');
  assert.equal(shrunk.find((p) => p.id === '0')?.tier, 'standard');
  const roomy = arrange([...live(4), { id: 'd', signal: 'done', finished_at: 1 } as PaneRef], { cols: 120, rows: 39 }, {}, tiers).placements;
  assert.equal(roomy.find((p) => p.id === 'd')?.tier, 'card', 'at the tier the live panes get anyway, it keeps its room');
});

test('with no room for tiles everyone is a row, attention first, and what falls off is counted', () => {
  const panes: PaneRef[] = [...live(20), { id: 'stuck', signal: 'error', finished_at: null }, { id: 'd', signal: 'done', finished_at: 1 }];
  const plan = arrange(panes, { cols: 30, rows: 4 }, {}, tiers);
  assert.equal(plan.placements[0]?.id, 'stuck');
  // The first line names the columns (D180), so three rows fit under it.
  assert.deepEqual([plan.heading, plan.placements.map((p: Placement) => [p.tier, p.y])], [0, [['row', 1], ['row', 2], ['row', 3]]]);
  assert.equal(plan.overflow, panes.length - 3);
});

test('a stalled pane and an errored one need attention as a blocked one does', () => {
  for (const signal of ['stalled', 'error', 'blocked'] as const) {
    const panes: PaneRef[] = [...live(20), { id: 'needs', signal, finished_at: null }];
    assert.equal(arrange(panes, { cols: 30, rows: 4 }, {}, tiers).placements[0]?.id, 'needs', signal);
  }
});

test('finished panes take a third of the rows at most, and the rest are counted', () => {
  const panes: PaneRef[] = [...live(3), ...Array.from({ length: 10 }, (_, k) => ({ id: `d${k}`, signal: 'done' as const, finished_at: k }))];
  const plan = arrange(panes, { cols: 80, rows: 23 }, {}, tiers);
  assert.equal(plan.placements.filter((p) => p.id.startsWith('d')).length, 7);
  assert.equal(plan.overflow, 3);
});

test('no panes is an empty plan', () => {
  assert.deepEqual(arrange([], { cols: 80, rows: 23 }, {}, tiers), { placements: [], overflow: 0 });
});

test('arrange reads ids, signals and finish times only', () => {
  const pane = (id: string, signal: Signal) =>
    new Proxy({ id, signal, finished_at: null }, {
      get(target, key, receiver) {
        if (key !== 'id' && key !== 'signal' && key !== 'finished_at') throw new Error(`arrange read ${String(key)}`);
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
  assert.equal(arrange([pane('a', 'working'), pane('b', 'done')], { cols: 80, rows: 23 }, {}, tiers).placements.length, 2);
});

let serial = 0;
const spawned = (id: string, t: number, name: string): PaneEvent => ({
  spec: 'agent-pane-event/0.3',
  event_id: `s${(serial += 1)}`,
  t_ms: t,
  session_id: 's',
  agent_instance_id: id,
  type: 'agent_spawned',
  data: { agent: { name } },
});

test('spawn order is by source time, whichever arrived first, and ties go by id', () => {
  const facts = foldAll(NO_FACTS, [spawned('c', 3, 'x'), spawned('a', 1, 'x'), spawned('b', 2, 'y')]);
  assert.deepEqual(spawnOrder(facts.instances), ['a', 'b', 'c']);
  const tied = foldAll(NO_FACTS, [spawned('b', 1, 'x'), spawned('a', 1, 'x')]);
  assert.deepEqual(spawnOrder(tied.instances), ['a', 'b']);
});

test('agents sharing a definition are numbered from the second, in spawn order', () => {
  const facts = foldAll(NO_FACTS, [spawned('c', 3, 'x'), spawned('a', 1, 'x'), spawned('b', 2, 'y'), spawned('d', 4, 'x')]);
  assert.deepEqual([...ordinals(facts.instances, (id) => facts.instances.get(id)?.identity['name'] as string)], [['a', null], ['b', null], ['c', 2], ['d', 3]]);
});

test('the list order: attention first, then the rest working in spawn order, then finished newest first (D173)', () => {
  const panes: PaneRef[] = [
    { id: 'early-done', signal: 'done', finished_at: 5 },
    { id: 'working', signal: 'working', finished_at: null },
    { id: 'late-done', signal: 'done', finished_at: 9 },
    { id: 'stalled', signal: 'stalled', finished_at: null },
    { id: 'mid-done', signal: 'done', finished_at: 7 },
  ];
  assert.deepEqual(listOrder(panes), ['stalled', 'working', 'late-done', 'mid-done', 'early-done']);
  assert.deepEqual(listOrder([]), []);
});
