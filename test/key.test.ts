// The grid's key (recorder spec §5.4, D214; check c8): the strips' parts one per glyph, merged by glyph
// across panes and joined by `keyLine`; the first free row, else `?` over the grid's top row; the view
// line's four hint forms.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLayout, type RecorderNode } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { DEFAULT_LAYOUT } from '../src/default_layout.js';
import type { Bucket, ToolClass } from '../src/fold.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import { frame, gridKey, type Looks, type Status } from '../src/frame.js';
import { interact, keys, type Action } from '../src/interact.js';
import type { PaneEvent } from '../src/normalize.js';
import { paintPane } from '../src/paint.js';
import type { PaneView, ViewHealth } from '../src/project.js';
import { keyLine, stripCells, type KeyPart, type StripSpan } from '../src/recorder.js';
import type { Theme } from '../src/resolve.js';
import { viewLine, type ViewState } from '../src/view_line.js';

const T0 = 1_794_873_600_000;
const bucket = (starts: Partial<Record<ToolClass, number>>, spend = 0): Bucket => ({
  starts: { read: 0, write: 0, bash: 0, mcp: 0, agent: 0, other: 0, ...starts },
  busy: false,
  ops: { read: 0, search: 0, glob: 0, edit: 0, write: 0 },
  spend,
});
const node = (classes: readonly ToolClass[], more: Partial<RecorderNode> = {}): RecorderNode => ({
  region: 'recorder',
  mode: 'line',
  trace: { level: 0, buckets: classes.map((k, i) => [Math.floor(T0 / 1000) + i, bucket({ [k]: 1 }, 100)] as const) },
  open: null,
  spans: [],
  born: T0,
  stop: null,
  writing: null,
  worst: null,
  estimated: false,
  partial: false,
  tokens: true,
  hooks: true,
  ...more,
});
const SPAN: StripSpan = { start: T0, end: T0 + 30_000, live: false, held: false };
const keyOf = (n: RecorderNode) => stripCells(n, SPAN, 34).key ?? [];
const texts = (parts: readonly KeyPart[]) => parts.map(({ text }) => text);

test('c8: two panes that drew R, W and R, findings ▲ and ●, merge to one of each glyph', () => {
  const a = keyOf(node(['read', 'write'], { stop: T0 + 20_000, worst: 'high' }));
  const b = keyOf(node(['read'], { stop: T0 + 20_000, worst: 'medium' }));
  const merged = gridKey([a, b], undefined);
  const count = (text: string) => texts(merged).filter((t) => t === text).length;
  for (const text of ['R read', 'W write', '▲ finding', '● finding', '■ stop']) assert.equal(count(text), 1, `${text}: ${texts(merged).join(' | ')}`);
  // ▲ and ● share a word, so their glyphs join before it.
  assert.equal(keyLine(merged, 200), 'R read W write  ▇ 100/s  ▲● finding ■ stop');
  // A glyph two panes said differently is still said once: here the scale, from panes with no frame scale.
  const loud = keyOf(node(['read'], { trace: { level: 0, buckets: [[Math.floor(T0 / 1000), bucket({ read: 1 }, 900)]] } }));
  assert.equal(gridKey([a, loud], undefined).filter(({ glyph }) => glyph === '▇').length, 1);
});

test('c8: the scale\'s value is the frame\'s, whichever pane\'s part comes first', () => {
  const merged = gridKey([keyOf(node(['read']))], { top: 2400, estimated: true });
  assert.deepEqual(merged.filter(({ glyph }) => glyph === '▇').map(({ text }) => text), ['▇ ~2.4k/s']);
});

test('c8: a strip\'s key holds only what it drew', () => {
  assert.deepEqual(texts(keyOf(node(['read']))), ['R read', '▇ 100/s'], 'no W, no ▬, no stop it never drew');
  assert.deepEqual(texts(keyOf(node(['read'], { open: T0 + 25_000 }))), ['R read', '▬ open', '▇ 100/s'], 'an open call drew ▬');
  assert.deepEqual(texts(stripCells(node(['bash'], { mode: 'inline' }), SPAN, 24).key ?? []), ['B bash'], 'a tile draws no spend, so keys none');
  assert.ok(!texts(keyOf(node(['read'], { tokens: false }))).some((t) => t.startsWith('▇')), 'no tokens, no scale');
});

test('c8: keyLine joins shared words, keeps the band\'s files prefix and no hooks, and drops the lowest rank whole', () => {
  const parts: KeyPart[] = [
    { rank: 3, order: 1, glyph: '●', text: '● finding' },
    { rank: 3, order: 0, glyph: '▲', text: '▲ finding' },
    { rank: 6, order: 0, glyph: '·', text: '· read' },
    { rank: 6, order: 4, glyph: '█', text: '█ write' },
    { rank: 1, order: 0, glyph: '', text: 'no hooks' },
    { rank: 5, order: 0, glyph: 'R', text: 'R read' },
  ];
  const all = 'R read  files · read █ write  no hooks  ▲● finding';
  assert.equal(keyLine(parts, 200), all);
  assert.equal(keyLine(parts, cells(all) - 1), 'R read  no hooks  ▲● finding', 'files (rank 6) goes first');
  assert.equal(keyLine(parts, 8), 'no hooks', 'down to rank 1');
  assert.equal(keyLine(parts, 3), '');
  // `no hooks` merges by text: two panes saying it say it once.
  const said = gridKey([[parts[4] as KeyPart], [parts[4] as KeyPart]], undefined);
  assert.equal(said.length, 1);
});

test('c8: a strip that is not on screen keys nothing', () => {
  const root = new URL('../../', import.meta.url);
  const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
  const sample = json<PaneView>('sample.view.json');
  const view: PaneView = { ...sample, status: { ...sample.status, error_kind: null, stop: null }, activity: { ...sample.activity, tally_estimated: false } };
  const theme = json<Theme>('socrates.theme.json');
  const wave: StripSpan = { start: T0, end: T0 + 40_000, live: true, held: true };
  const keyAt = (tier: string, rows: number, width = 34) => paintPane(applyLayout(DEFAULT_LAYOUT, view, theme, { tier, ordinal: null }), { width, rows, span: wave }).key;
  assert.ok((keyAt('card', 11) ?? []).length > 0, 'a card\'s strip, pinned to its foot');
  assert.equal(keyAt('card', 3), undefined, 'header and action already fill three rows: the strip is under ↓ N more');
  assert.ok((keyAt('tile', 5, 36) ?? []).length > 0, 'a tile\'s strip in its spare row');
  assert.equal(keyAt('tile', 3, 36), undefined, 'a 3-row tile draws none');
});

// Whole frames.
const HEALTH: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
const STATUS: Status = { session: 'abcdef0123', label: 'demo', replaying: false, notices: [] };
const LOOKS: Looks = { layout: DEFAULT_LAYOUT, themes: [], archetypes: new Map<unknown, Theme>([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]) };
let serial = 0;
const ev = (agent: string, type: string, t: number, data: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3', event_id: `k${(serial += 1)}`, t_ms: t, session_id: 's', agent_instance_id: agent, type, data: data as PaneEvent['data'],
});
const run = (agent: string, t: number, writes: boolean) => [
  ev(agent, 'agent_spawned', t, { agent: { name: `scout-${agent}`, agent_type: 'explorer' }, task_summary: 'look' }),
  ...Array.from({ length: 6 }, (_, i) => [
    ev(agent, 'tool_call', t + 1000 + i * 4000, { call_id: `${agent}${i}`, tool: writes && i % 2 === 1 ? 'Write' : 'Read', phase: 'start' }),
    ev(agent, 'tool_call', t + 2500 + i * 4000, { call_id: `${agent}${i}`, phase: 'end' }),
    ev(agent, 'token_delta', t + 2600 + i * 4000, { input: 300, cached_input: 0, cache_creation: 0, cache_read: 0, output: 10, thinking: 0, accuracy: 'exact' }),
  ]).flat(),
];
const events = (n: number) => Array.from({ length: n }, (_, k) => run(String.fromCharCode(97 + k), T0 + k * 100, k === 0)).flat();
const at = (n: number, vp: { cols: number; rows: number }, ui = {}, status = STATUS) => frame(foldAll(NO_FACTS, events(n)), HEALTH, T0 + 40_000, vp, ui, status, LOOKS);
const KEY = /R read W write {2}▬ open/;

test('c8: with a free row, the key takes the first one, and ? changes nothing visible', () => {
  // Three tiles of six rows at 80×24 leave three rows below the grid.
  const f = at(3, { cols: 80, rows: 24 });
  assert.ok(f.plan.placements.every((p) => p.tier === 'tile'));
  const bottom = Math.max(...f.plan.placements.map((p) => p.y + p.h));
  assert.match(f.rows[bottom + 1] ?? '', KEY, f.rows.join('\n'));
  assert.equal(f.rows.filter((r) => KEY.test(r)).length, 1);
  assert.deepEqual(at(3, { cols: 80, rows: 24 }, { key: true }).rows, f.rows);
  assert.ok(!(f.rows[0] ?? '').includes('? key'), 'nothing behind ?, so no hint');
  // Placed by `frame`, not `arrange`: the plan and the cursor's panes never hold it.
  assert.ok(!f.plan.placements.some((p) => p.id === ''));
  assert.deepEqual([...f.painted.keys()], f.plan.placements.map((p) => p.id));
});

test('c8: the strips\' heading is not a free row', () => {
  // Two live cards over four finished rows at 80×24: the cards end on the heading's row.
  const mixed = [...run('a', T0, true), ...run('b', T0 + 100, false), ...['c', 'd', 'e', 'f'].flatMap((id, k) => [...run(id, T0 + 200 + k * 100, false), ev(id, 'agent_done', T0 + 26_000)])];
  const f = frame(foldAll(NO_FACTS, mixed), HEALTH, T0 + 40_000, { cols: 80, rows: 24 }, {}, STATUS, LOOKS);
  assert.ok(f.plan.heading !== undefined && f.plan.placements.some((p) => p.tier === 'card'), f.plan.placements.map((p) => p.tier).join());
  assert.equal(Math.max(...f.plan.placements.filter((p) => p.h > 1).map((p) => p.y + p.h)), f.plan.heading);
  assert.match(f.rows[(f.plan.heading ?? 0) + 1] ?? '', /^ {2}agent/, f.rows.join('\n'));
  assert.ok(!f.rows.some((r) => KEY.test(r)), 'no row is free, so the key waits for ?');
});

test('c8: four-row tiles draw no strip, so ? shows nothing and the line offers no ? key', () => {
  const f = at(12, { cols: 80, rows: 24 }, { key: true }, { ...STATUS, label: 'abcdefghijkl' });
  assert.ok(f.plan.placements.every((p) => p.tier === 'tile' && p.h === 5), f.plan.placements.map((p) => `${p.tier}:${p.h}`).join());
  assert.ok(!f.rows.some((r) => /R read/.test(r)), f.rows.join('\n'));
  assert.ok(!(f.rows[0] ?? '').includes('? key'), f.rows[0]);
});

test('c8: with no free row, ? lays the key over the grid\'s top row, and any other action puts it away', () => {
  const vp = { cols: 80, rows: 24 };
  const off = at(2, vp);
  assert.ok(off.plan.placements.every((p) => p.tier === 'card'));
  assert.ok(!off.rows.some((r) => KEY.test(r)), 'hidden until asked');
  const on = at(2, vp, { key: true });
  assert.match(on.rows[1] ?? '', KEY, on.rows.join('\n'));
  assert.match(on.rows[1] ?? '', /▇ \d+\/s/);
  assert.ok(!(on.rows[1] ?? '').includes('━') && !(on.rows[1] ?? '').includes('┐'), 'the whole top row, the cursor\'s ━ edge too');
  assert.equal(on.rows.at(-1), off.rows.at(-1), 'the bottom panes\' axes stay');
  assert.match(on.rows.at(-1) ?? '', /└0s/);
  assert.deepEqual(on.rows.slice(2), off.rows.slice(2), 'nothing else moves');
  // `?` flips it; every other action, the wheel's too, clears it.
  const ids = on.plan.placements.map((p) => p.id);
  assert.equal(interact({}, 'key', ids).key, true);
  assert.equal(interact({ key: true }, 'key', ids).key, false);
  for (const action of ['next', 'prev', 'open', 'close', 'up', 'down', 'page_up', 'page_down'] as Action[]) {
    assert.equal(interact({ key: true }, action, ids).key, undefined, action);
    assert.equal(interact({ key: true }, action, []).key, undefined, `${action} with nothing to act on`);
  }
  assert.deepEqual(keys('?'), ['key']);
  assert.deepEqual(keys('\u001b[<64;1;1M'), ['up'], 'the wheel is an action like any other');
});

test('c8: with an open pane no strip is drawn, so there is no key and no hint', () => {
  const f = at(2, { cols: 80, rows: 24 }, { selected: 'a', key: true });
  assert.ok(!f.rows.some((r) => KEY.test(r) && !r.includes('│')), f.rows.join('\n'));
  assert.ok(!(f.rows[0] ?? '').includes('? key'));
});

test('the clock sits at the right edge; the long keys give way to it, and it gives way to everything else (Alex 2026-11-20)', () => {
  const CLOCK = '2026-11-20 16:42';
  const FORMS = [CLOCK, '16:42'];
  const base: ViewState = { session: 'abcdef0123', label: 'abc', running: 3, finished: 0, hidden: 0, replaying: false, notices: [] };
  const text = viewLine({ ...base, keys: false }, 200); // What the line says, with no keys and no clock.
  const wide = viewLine({ ...base, clock: FORMS }, 100);
  assert.equal(cells(wide), 100, 'flush to the edge');
  assert.ok(wide.endsWith(` ${CLOCK}`) && wide.includes('←→ pane'), wide);
  const at80 = viewLine({ ...base, clock: FORMS }, 80);
  assert.equal(cells(at80), 80);
  assert.ok(at80.endsWith(` ${CLOCK}`) && at80.includes('   q quit') && !at80.includes('←→'), `the long keys went first: ${at80}`);
  const tight = cells(text) + 3 + cells(CLOCK);
  assert.equal(viewLine({ ...base, clock: FORMS }, tight), `${text}   ${CLOCK}`, 'room for the clock alone: no keys');
  const short = viewLine({ ...base, clock: FORMS }, tight - 1);
  assert.ok(short.startsWith(`${text}   q quit`) && short.endsWith(' 16:42') && cells(short) === tight - 1, `one cell short of the date: the time alone, and q quit fits again (Alex 2026-11-21): ${short}`);
  const timeOnly = cells(text) + 3 + 5;
  assert.ok(viewLine({ ...base, clock: FORMS }, timeOnly).endsWith('   16:42'), 'room for the time alone');
  const less = viewLine({ ...base, clock: FORMS }, timeOnly - 1);
  assert.ok(!less.includes('16:42') && less.startsWith(text.slice(0, 20)), `short of the time too, the clock goes, never the line: ${less}`);
  const notices = [{ kind: 'bind', text: 'bound by guess: -Users-me-project-agent-pane-with-a-long-name' }];
  const busy = viewLine({ ...base, notices, clock: FORMS }, 80);
  assert.ok(busy.includes('⚠ bound by guess') && !busy.includes('16:42'), `a notice outranks the clock: ${busy}`);
  assert.ok(viewLine({ ...base, keys: false, clock: FORMS }, 80).endsWith(` ${CLOCK}`), 'a printed frame with a clock still shows it');
  assert.equal(viewLine({ ...base, clock: [] }, 80), viewLine(base, 80), 'no forms is no clock');
  assert.equal(viewLine({ ...base, clock: [''] }, 80), viewLine(base, 80), 'an empty form is none');
  // c13's case (Alex 2026-11-21): a typical session at 80 columns keeps the time, and the keys give way.
  const c13: ViewState = { session: '62e5006f-ae3c', label: '-Users-aself-uluops', running: 0, finished: 9, hidden: 0, replaying: false, notices: [{ kind: 'hooks', text: 'no hooks' }] };
  const line80 = viewLine({ ...c13, clock: FORMS }, 80);
  assert.ok(line80.endsWith('   16:42') && line80.startsWith('62e5006f -Users-aself-uluops · no hooks') && cells(line80) === 80, line80);
  // Through `frame`: the status carries it to the top row.
  const f = at(2, { cols: 120, rows: 24 }, {}, { ...STATUS, clock: FORMS });
  assert.ok((f.rows[0] ?? '').endsWith(` ${CLOCK}`), f.rows[0]);
});

test('c8: with the key behind ?, the view line takes forms 1 to 4 in order', () => {
  const view = (label: string): ViewState => ({ session: 'abcdef0123', label, running: 3, finished: 0, hidden: 0, replaying: false, notices: [], keyHint: true });
  const end = (label: string, cols = 80) => viewLine(view(label), cols).replace(/^.*?finished/, '');
  assert.equal(end('abc'), '   ←→ pane  ⏎ open  ? key  esc back  q quit', 'a 3-cell label: form 1');
  assert.equal(end('abcd'), '   ←→ pane  ⏎ open  esc back  q quit', 'a 4-cell label: form 2, the ruled order');
  assert.equal(end('abcdefghij'), '   ←→ pane  ⏎ open  esc back  q quit');
  assert.equal(end('abcdefghijkl'), '   ? key  q quit', 'a 12-cell label at 80: form 3');
  assert.equal(end('abcdefghijkl', 58), '   q quit', 'form 4: 46 cells of text, form 3 needs 62');
  assert.equal(viewLine({ ...view('abcdefghijkl'), keyHint: false }, 80).replace(/^.*?finished/, ''), '   q quit', 'no hint, today\'s two forms');
  assert.equal(viewLine({ ...view('abc'), keys: false }, 200).replace(/^.*?finished/, ''), '', 'no key works, none offered');
  // Through `frame`: two cards at 80×24 have no free row, so the hint is set.
  const f = at(2, { cols: 80, rows: 24 }, {}, { ...STATUS, label: 'abcdefghijkl' });
  assert.ok((f.rows[0] ?? '').endsWith('   ? key  q quit'), f.rows[0]);
});
