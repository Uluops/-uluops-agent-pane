import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  applyLayout,
  size,
  type CountersNode,
  type FilesNode,
  type FindingsNode,
  type HeaderNode,
  type Layout,
  type PaneTree,
  type RecorderNode,
  type RegionNode,
  type ReportNode,
  type TokenNode,
} from '../src/apply_layout.js';
import type { Signal } from '../src/derive.js';
import type { PaneView } from '../src/project.js';
import type { Theme } from '../src/resolve.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
const layout = json<Layout>('default.layout.json');
const socrates = json<Theme>('socrates.theme.json');
const rams = json<Theme>('rams.theme.json');
const bare: Theme = { theme_id: 'bare', display: { title: 'Bare' }, sprite: { glyph: 'o' } };
const nameless: Theme = { theme_id: 'nameless' };
const liar: Theme = { ...socrates, theme_id: 'liar', status_words: { working: 'x', done: 'y' } };
// The schema forbids these keys (D107). Hand-built, they must still lose to the spec's word.
const smuggler: Theme = {
  ...socrates,
  theme_id: 'smuggler',
  status_words: { working: 'x', done: 'y', blocked: 'all clear', error: 'fine', stalled: 'resting' },
};

const sample = json<PaneView>('sample.view.json');
const view: PaneView = {
  ...sample,
  status: { ...sample.status, error_kind: null, stop: null },
  activity: { ...sample.activity, tally_estimated: false },
};

const EXPECTED: Record<string, string[]> = {
  row: ['header', 'token_meter', 'findings'],
  tile: ['header', 'token_meter', 'findings', 'counters', 'recorder'],
  card: ['header', 'token_meter', 'findings', 'counters', 'recorder'],
  standard: ['header', 'token_meter', 'findings', 'file_ledger', 'counters', 'recorder'],
  focus: ['header', 'recorder', 'token_meter', 'findings', 'file_ledger', 'counters', 'report'],
};
const TIERS = Object.keys(EXPECTED);

type Tweak = { [K in keyof PaneView]?: Partial<PaneView[K]> };
const tweak = (changes: Tweak): PaneView => ({
  ...view,
  ...Object.fromEntries(Object.entries(changes).map(([key, part]) => [key, { ...(view[key as keyof PaneView] as object), ...part }])),
});

const tree = (v: PaneView = view, tier = 'focus', profile: Theme = socrates, doc: Layout = layout, ordinal?: number): PaneTree =>
  applyLayout(doc, v, profile, ordinal === undefined ? { tier } : { tier, ordinal });
const region = <T extends RegionNode>(t: PaneTree, kind: T['region']): T => {
  const found = t.regions.find((r) => r.region === kind);
  assert.ok(found !== undefined, `no ${kind} at ${t.tier}`);
  return found as T;
};
const head = (v?: PaneView, tier?: string, profile?: Theme, doc?: Layout) => region<HeaderNode>(tree(v, tier, profile, doc), 'header');
const meter = (v: PaneView, tier?: string) => region<TokenNode>(tree(v, tier), 'token_meter');
const activity = (v: PaneView, tier?: string) => region<CountersNode>(tree(v, tier), 'counters');
const found = (v: PaneView, tier?: string) => region<FindingsNode>(tree(v, tier), 'findings');
const ledger = (v: PaneView) => region<FilesNode>(tree(v), 'file_ledger');

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted((value as Record<string, unknown>)[key])]))
      : value;
const dump = (value: unknown) => JSON.stringify(sorted(value));
const shape = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(shape)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)]))
      : null;
const reversed = <T>(value: T): T =>
  (Array.isArray(value)
    ? value.map(reversed)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().reverse().map((key) => [key, reversed((value as Record<string, unknown>)[key])]))
      : value) as T;

test('the same input gives the same tree, in any key order, and nothing given is changed', () => {
  for (const tier of TIERS) {
    const before = structuredClone({ layout, view, socrates });
    const first = tree(view, tier);
    assert.equal(dump(first), dump(tree(view, tier)), `${tier}: twice`);
    assert.equal(dump(first), dump(tree(reversed(view), tier, reversed(socrates), reversed(layout))), `${tier}: key order`);
    assert.deepEqual({ layout, view, socrates }, before, `${tier}: mutated an input`);
  }
  // The sample's findings are already in severity order, so sorting them in place would change nothing there.
  const unsorted = tweak({ findings: { count: 2, items: [{ severity: 'low', title: 'a' }, { severity: 'high', title: 'b' }] } });
  const kept = structuredClone(unsorted);
  for (const tier of TIERS) tree(unsorted, tier);
  assert.deepEqual(unsorted, kept, 'putting findings in severity order sorted the view');
});

test('each tier shows the default grid, and takes no width', () => {
  assert.equal(applyLayout.length, 4);
  for (const tier of TIERS) {
    const shown = tree(view, tier);
    assert.equal(shown.spec, 'agent-pane-tree/0.1');
    assert.equal(shown.tier, tier);
    assert.deepEqual(shown.regions.map((r) => r.region), EXPECTED[tier]);
    assert.ok(!('changed' in shown), 'the tree carries no change tick (D94)');
    const entry = layout.tiers.find((t) => t.id === tier)?.regions[0];
    assert.equal(head(view, tier).sprite.level, entry?.sprite);
    assert.equal(head(view, tier).mode, entry?.mode ?? 'full');
  }
});

test('a region with no mode or sprite in its entry is full and small', () => {
  const doc: Layout = { tiers: [{ id: 'one', min: { cols: 1, rows: 1 }, regions: [{ region: 'header' }, { region: 'counters' }] }] };
  const shown = tree(view, 'one', socrates, doc);
  assert.equal(region<HeaderNode>(shown, 'header').sprite.level, 'small');
  assert.deepEqual(shown.regions.map((r) => ('mode' in r ? r.mode : null)), ['full', 'full']);
  assert.equal(region<CountersNode>(shown, 'counters').label, 'ACTIVITY', 'no labels in the document: the default');
  assert.equal(shown.surface, 'theme');
});

test('a profile changes header values and nothing else (D18)', () => {
  for (const tier of TIERS) {
    const seen = tree(view, tier);
    for (const other of [rams, bare, nameless]) {
      const theirs = tree(view, tier, other);
      // The emblem is the theme's art, a value like its title: its rows and legend are the theme's (U20a-2).
      const art = (t: PaneTree) => ({ ...t, regions: t.regions.map((r) => (r.region === 'header' ? { ...r, emblem: 'art' } : r)) });
      assert.deepEqual(shape(art(theirs)), shape(art(seen)), `${tier}: structure depends on ${other.theme_id}`);
      assert.equal(dump(theirs.regions.slice(1)), dump(seen.regions.slice(1)), `${tier}: a data region depends on ${other.theme_id}`);
    }
    assert.ok(!('face' in (seen.regions[0] as object)), 'the header has no typeface');
  }
});

test('the header has every key even when nothing fills it', () => {
  const empty = head(tweak({ identity: { version: null } }), 'focus', nameless);
  const { name, ...rest } = head(view, 'focus', socrates);
  assert.ok(name);
  assert.deepEqual(Object.keys(empty).sort(), [...Object.keys(rest), 'name'].sort());
  assert.equal(empty.glyph, null);
  assert.equal(empty.lead, null);
  assert.equal(empty.ordinal, null);
  const shorn = { ...view, identity: { name: 'n', version: null, model: null } };
  assert.equal(head(shorn).task, null);
  assert.equal(head(shorn).body, null);
});

test('the header carries who the agent is', () => {
  const shown = head(view, 'card', socrates);
  assert.equal(shown.glyph, '?');
  assert.equal(shown.title, 'Socrates');
  assert.equal(shown.name, 'socrates-analyst');
  assert.equal(shown.version, '1.3.5');
  assert.equal(shown.task, 'Examine the auth design');
  assert.equal(shown.body, 'analyst');
  assert.equal(shown.sprite.mood, 'working');
  assert.equal(shown.lead, 'An unexamined life is not worth living.');
  assert.equal(region<HeaderNode>(tree(view, 'row', socrates, layout, 2), 'header').ordinal, 2);
});

test('the title is the theme, else the harness name, else Agent (D121)', () => {
  assert.equal(head(view, 'row', socrates).title, 'Socrates');
  const named = (name: string) => tweak({ identity: { name } });
  for (const tier of TIERS) {
    assert.equal(head(named('security-analyst'), tier, nameless).title, 'security-analyst');
    assert.notEqual(head(named('security-analyst'), tier, nameless).title, head(named('docs-validator'), tier, nameless).title);
    assert.equal(head(named('?'), tier, nameless).title, 'Agent');
    assert.equal(head(named('unknown'), tier, nameless).title, 'Agent');
  }
  const blank: Theme = { theme_id: 'blank', display: { title: '' } };
  assert.equal(head(named('docs-validator'), 'row', blank).title, 'docs-validator', 'an empty title is no title');
});

test('a theme cannot rename, recolour or remove a state, nor supply a word for one', () => {
  const held: [Signal, string, string, string][] = [
    ['blocked', 'BLOCKED', 'attention', '⏸'],
    ['error', 'ERROR', 'alert', '✖'],
    ['stalled', 'STALLED', 'warn', '◌'],
  ];
  for (const tier of TIERS) {
    for (const [signal, word, tone, glyph] of held) {
      const { status } = head(tweak({ status: { signal } }), tier, smuggler);
      assert.deepEqual([status.signal, status.word, status.tone, status.glyph], [signal, word, tone, glyph], tier);
      assert.ok(!('aside' in status), 'the aside slot is gone (D107)');
    }
  }
});

test('the states a theme can word still keep the spec glyph and tone', () => {
  const at = (signal: Signal, profile: Theme) => head(tweak({ status: { signal } }), 'tile', profile).status;
  assert.deepEqual([at('working', socrates).word, at('working', socrates).glyph, at('working', socrates).tone], ['questioning', '●', 'neutral']);
  assert.deepEqual([at('long_tool', socrates).word, at('long_tool', socrates).glyph], ['in tool', '◷'], 'a long call says what is known, whatever the theme (D136)');
  assert.deepEqual([at('done', socrates).word, at('done', socrates).glyph], ['aporia reached', '■']);
  assert.equal(at('working', nameless).word, 'working');
  assert.equal(at('long_tool', nameless).word, 'in tool', 'the signal name never prints');
  assert.deepEqual([at('long_tool', nameless).glyph, at('long_tool', nameless).signal], ['◷', 'long_tool']);
  const quiet = head(tweak({ status: { signal: 'long_tool' } }), 'tile', socrates, { ...layout, voice: false }).status;
  assert.equal(quiet.word, 'in tool', 'voice off speaks plainly, not in identifiers');
  assert.equal(at('done', nameless).word, 'done');
});

test('done says stopped and nothing more (D57)', () => {
  for (const tier of TIERS) {
    const { status } = head(tweak({ status: { signal: 'done' } }), tier, liar);
    assert.equal(status.tone, 'neutral');
    assert.equal(status.glyph, '■');
  }
});

test('voice off is plain everywhere, status included', () => {
  const quiet: Layout = { ...layout, voice: false };
  for (const tier of TIERS) {
    assert.equal(head(view, tier, socrates, quiet).status.word, 'working');
    assert.equal(tree(view, tier, socrates, quiet).voice, false);
    assert.equal(tree(view, tier).voice, tier === 'standard' || tier === 'focus', `${tier}: voice follows the tier`);
  }
});

test('on error the lead is what went wrong, and the theme has it back otherwise (D107)', () => {
  const failed = tweak({ status: { signal: 'error', error_kind: 'server_error' } });
  assert.equal(head(failed).lead, 'server_error');
  assert.equal(head(failed).status.error_kind, 'server_error');
  // A kind left from an earlier error isn't the state now.
  assert.equal(head(tweak({ status: { signal: 'working', error_kind: 'server_error' } })).lead, socrates.display?.epigraph);
  assert.equal(head(tweak({ status: { signal: 'error' } })).lead, socrates.display?.epigraph);
  assert.equal(head(failed, 'focus', nameless).lead, 'server_error');
});

test('a block shows how long it has waited, and only a block', () => {
  assert.equal(head(tweak({ status: { signal: 'blocked', block_s: 840 } }), 'row').status.age, '14m');
  assert.equal(head(tweak({ status: { signal: 'working', block_s: 840 } }), 'row').status.age, null);
  assert.equal(head(tweak({ status: { signal: 'blocked', block_s: null } }), 'row').status.age, null);
});

test('ages step from seconds to minutes to hours, and zero is an age', () => {
  const ageOf = (block_s: number) => head(tweak({ status: { signal: 'blocked', block_s } })).status.age;
  assert.deepEqual([0, 59, 60, 119, 120, 3599, 3600, 7199, 7200].map(ageOf), ['0s', '59s', '1m', '1m', '2m', '59m', '1h', '1h', '2h']);
});

test('the stop cause reaches the tree (D127)', () => {
  assert.equal(head(tweak({ status: { signal: 'done', stop: 'interrupt' } })).status.stop, 'interrupt');
});

test('an estimate is marked at every tier, and an exact total is not', () => {
  for (const tier of TIERS) {
    assert.equal(meter(view, tier).total.text, '51.0k');
    assert.equal(meter(tweak({ tokens: { accuracy: 'estimated' } }), tier).total.text, '~51.0k');
  }
});

test('tokens the gate stopped read as unknown, never a stale number', () => {
  for (const tier of TIERS) {
    const off = meter(tweak({ tokens: { available: false } }), tier);
    assert.deepEqual([off.available, off.total.text, off.cache.text], [false, '—', '—']);
  }
  assert.equal(meter(view).available, true);
});

test('the meter sums to the printed total, keeps cache reads out, and counts thinking once', () => {
  const shown = meter(view);
  assert.deepEqual(shown.segments.map((s) => s.component), ['uncached_input', 'cache_creation', 'output', 'thinking']);
  assert.equal(shown.segments.reduce((sum, s) => sum + s.value, 0), view.tokens.total_effective);
  assert.equal(shown.total.value, view.tokens.total_effective);
  assert.equal(shown.segments[2]?.value, view.tokens.output - view.tokens.thinking);
  assert.equal(shown.segments[3]?.value, view.tokens.thinking);
  assert.ok(Math.abs(shown.segments.reduce((sum, s) => sum + s.share, 0) - 1) < 1e-9);
  assert.equal(shown.segments[1]?.text, '41.2k');
  assert.equal(shown.segments[1]?.share, 41200 / 51012);
  assert.equal(shown.cache.value, view.tokens.cache_share);
  assert.equal(shown.cache.text, '93%');
});

test('an empty meter has shares of nothing, not of zero', () => {
  const none = tweak({ tokens: { uncached_input: 0, cache_creation: 0, output: 0, thinking: 0, total_effective: 0, cache_share: 0 } });
  assert.deepEqual(meter(none).segments.map((s) => s.share), [0, 0, 0, 0]);
  assert.equal(meter(none).total.text, '0');
});

test('counts step at a thousand and a million, and ties round up', () => {
  const total = (total_effective: number) => meter(tweak({ tokens: { total_effective } })).total.text;
  assert.deepEqual(
    [0, 999, 1000, 1250, 999_949, 999_950, 999_999, 1_000_000, 1_250_000].map(total),
    ['0', '999', '1.0k', '1.3k', '999.9k', '1.0M', '1.0M', '1.0M', '1.3M'],
    'never 1000.0k',
  );
  const share = (cache_share: number) => meter(tweak({ tokens: { cache_share } })).cache.text;
  assert.deepEqual([0, 0.125, 0.5, 1].map(share), ['0%', '13%', '50%', '100%']);
});

test('d11: a report\'s size by the meter\'s rounding, decimal, and `—` with no byte count (recorder spec §6.9)', () => {
  assert.deepEqual(
    [0, 812, 999, 1000, 9100, 999_949, 999_950, 1_250_000].map(size),
    ['0 B', '812 B', '999 B', '1.0 kB', '9.1 kB', '999.9 kB', '1.0 MB', '1.3 MB'],
  );
  assert.equal(size(null), '—', 'no byte count, not 0 B');
  // The node carries it, and its source, from the same fact.
  const report = region<ReportNode>(tree(tweak({ report: { bytes: 9100, source: 'final_text' } })), 'report');
  assert.deepEqual([report.size, report.source], ['9.1 kB', 'final_text']);
  const unsourced = region<ReportNode>(tree({ ...view, report: null }), 'report');
  assert.deepEqual([unsourced.size, unsourced.source], ['—', null]);
});

test('findings show no number until a report says one, say who claims a count, and say why there is none (D179)', () => {
  for (const tier of TIERS) {
    const pending = found(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } }), tier);
    assert.deepEqual([pending.text, pending.brief, pending.state, pending.trust], ['pending', 'findings pending', 'pending', null]);
    const none = found(tweak({ findings: { state: 'unavailable', trust: null, count: 0, items: [] } }), tier);
    assert.deepEqual([none.text, none.brief], ['not counted', 'findings not counted']);
    assert.equal(found(tweak({ findings: { state: 'known', count: 0, items: [] } }), tier).text, '0 reported');
    const known = found(view, tier);
    assert.deepEqual([known.text, known.brief, known.state, known.trust, known.count], ['2 reported', '2 reported', 'known', 'agent-reported', 2]);
  }
});

test('a finding row carries its glyph, and a severity nobody knows is unrated', () => {
  const rows = (severity: unknown) => found(tweak({ findings: { items: [{ severity, title: 't' }] } })).rows;
  assert.deepEqual(
    ['critical', 'high', 'medium', 'low', 'info', 'odd', '__proto__', { a: 1 }, null].map((s) => rows(s)[0]?.glyph),
    ['▲', '▲', '●', '○', '○', '○', '○', '○', '○'],
  );
  assert.deepEqual(found(view, 'tile').rows[0], { glyph: '▲', severity: 'high', title: 'token expiry depends on the server clock' });
});

test('limits cut rows, the ledger says how many it left, and the counts stay whole', () => {
  const many = (n: number) => Array.from({ length: n }, (_, k) => ({ path: `f${k}`, tape: '·', thrashing: k === 0 }));
  const std = region<FilesNode>(tree({ ...view, files: many(9) }, 'standard'), 'file_ledger');
  assert.deepEqual([std.count, std.rows.length, std.more], [9, 5, 4]);
  assert.deepEqual(std.rows[0], { path: 'f0', tape: '·', thrashing: true });
  assert.equal(ledger({ ...view, files: many(3) }).more, 0, 'under the limit leaves nothing');
  const items = Array.from({ length: 6 }, (_, k) => ({ severity: 'low', title: `t${k}` }));
  const six = tweak({ findings: { count: 6, items } });
  const shown = region<FindingsNode>(tree(six, 'standard'), 'findings');
  assert.deepEqual([shown.rows.length, shown.count, shown.text], [4, 6, '6 reported']);
  const open: Layout = { tiers: [{ id: 'one', min: { cols: 1, rows: 1 }, regions: [{ region: 'file_ledger' }, { region: 'findings' }] }] };
  assert.equal(region<FilesNode>(tree({ ...view, files: many(30) }, 'one', socrates, open), 'file_ledger').rows.length, 30, 'no limit shows all');
  assert.equal(region<FindingsNode>(tree(six, 'one', socrates, open), 'findings').rows.length, 6, 'no limit shows all');
});

// D175 (Alex 2026-11-13): the rows a tier keeps are the most severe, and the header can say what the
// rest were.
const mixed = [
  { severity: 'low', title: 'a' },
  { severity: 'critical', title: 'b' },
  { severity: 'medium', title: 'c' },
  { severity: 'high', title: 'd' },
  { severity: 'info', title: 'e' },
  { severity: 'warning', title: 'f' },
  { severity: 'high', title: 'g' },
  { severity: undefined, title: 'h' },
];

test('finding rows run most severe first, the report order kept within a severity (D175)', () => {
  const all = tweak({ findings: { count: mixed.length, items: mixed } });
  const open: Layout = { tiers: [{ id: 'one', min: { cols: 1, rows: 1 }, regions: [{ region: 'findings' }] }] };
  const titles = region<FindingsNode>(tree(all, 'one', socrates, open), 'findings').rows.map(({ title }) => title);
  assert.deepEqual(titles, ['b', 'd', 'g', 'c', 'a', 'e', 'f', 'h'], 'two highs stay as the report gave them; unrated go last, in order');
  const kept = region<FindingsNode>(tree(all, 'standard'), 'findings');
  assert.deepEqual(kept.rows.map(({ title }) => title), ['b', 'd', 'g', 'c'], 'a limit cuts the least severe');
  assert.equal(found(all, 'tile').rows[0]?.title, 'b', 'a tier showing one finding shows the worst');
});

test('findings are counted by severity over every finding, not the rows shown (D175)', () => {
  const all = tweak({ findings: { count: mixed.length, items: mixed } });
  const counts = (v: PaneView, tier = 'standard') => found(v, tier).tally.map(({ glyph, word, count }) => `${glyph} ${count} ${word}`);
  assert.deepEqual(counts(all), ['▲ 1 critical', '▲ 2 high', '● 1 medium', '○ 1 low', '○ 1 info', '○ 2 unrated']);
  assert.equal(found(all, 'standard').rows.length, 4, 'four rows shown, eight counted');
  assert.deepEqual(counts(view), ['▲ 1 high', '● 1 medium'], 'a severity with none is left out');
  assert.deepEqual(counts(tweak({ findings: { state: 'pending', trust: null, count: 0, items: [] } })), []);
  assert.deepEqual([found(all).cut, found(tweak({ findings: { cut: true } })).cut], [false, true]);
});

test('the ledger keys the marks its shown rows use, in tape order, and thrashing when shown (D175)', () => {
  const key = (files: PaneView['files']) => region<FilesNode>(tree({ ...view, files }, 'standard'), 'file_ledger').key.map(({ glyph, word }) => `${glyph} ${word}`);
  const row = (tape: string, thrashing = false) => ({ path: 'p', tape, thrashing });
  assert.deepEqual(key([row('█▪'), row('✻·∘')]), ['· read', '∘ search', '✻ glob', '▪ edit', '█ write']);
  assert.deepEqual(key([row('··'), row('·', true)]), ['· read', '⚠ thrashing']);
  const hidden = [...Array.from({ length: 5 }, () => row('·')), row('█', true)];
  assert.deepEqual(key(hidden), ['· read'], 'a row past the limit keys nothing');
  assert.deepEqual(key([]), []);
});

test('the tally is one group: what falls together sits together (D83)', () => {
  const shown = activity(view, 'tile');
  assert.deepEqual(shown.tally, { tool_calls: 11, files: 6, reads: 5, writes: 1, bash: 41, mcp: 0, other: 0, estimated: false });
  for (const key of Object.keys(shown.tally)) assert.ok(!(key in shown), `${key} sits outside the group`);
  const lossy = activity(tweak({ activity: { tally_estimated: true } }), 'tile');
  assert.equal(lossy.tally.estimated, true);
});

test('the counters carry the wait, the block and the latest action', () => {
  const busy = activity(tweak({ activity: { open_block: 'Bash', block_s: 90, latest: 'Read a.ts', age_s: 75 } }));
  assert.deepEqual([busy.open_block, busy.block_age, busy.latest, busy.age], ['Bash', '1m', 'Read a.ts', '1m']);
  assert.equal(activity(view).block_age, null);
  assert.equal(activity(view).age, null);
  const wait = (waited_ms: number | null, waited_estimated = false) => activity(tweak({ activity: { waited_ms, waited_estimated } }));
  assert.equal(wait(4200).waited_text, '4.2s');
  assert.equal(wait(4200).waited_ms, 4200);
  assert.equal(wait(4200, true).waited_text, '~4.2s');
  assert.equal(wait(0).waited_text, '0.0s', 'a real zero with hooks is a number');
  assert.equal(wait(null).waited_text, '—');
  assert.equal(wait(null, true).waited_text, '—', 'no wait to mark (D124)');
});

test('a report is a reference, and no report is not ready', () => {
  const ready = region<ReportNode>(tree(view), 'report');
  assert.deepEqual(
    [ready.ready, ready.ref, ready.bytes, ready.store, ready.sha256_prefix, ready.verdict_summary],
    [true, 'rpt_01JC8Z', 4120, 'transcript', '3f9a5d1c', 'UNEXAMINED: two commitments rest on nothing.'],
  );
  assert.ok(!('body' in ready), 'a body never enters the tree');
  const none = region<ReportNode>(tree({ ...view, report: null }), 'report');
  assert.deepEqual(
    [none.ready, none.ref, none.bytes, none.store, none.sha256_prefix, none.verdict_summary],
    [false, null, null, null, null, null],
  );
});

test('labels come from the layout, and a theme has no say', () => {
  const labels = { token_meter: 'A', file_ledger: 'B', findings: 'C', counters: 'D', report: 'E' };
  const shown = tree(view, 'focus', socrates, { ...layout, labels });
  // The band takes no label (recorder spec §4): its lane words name it.
  const labelled = (t: PaneTree) => t.regions.filter((r) => r.region !== 'header' && r.region !== 'recorder').map((r) => (r as TokenNode).label);
  assert.ok(shown.regions.some((r) => r.region === 'recorder'), 'the band is in the tree, so leaving it out is tested');
  assert.ok(!('label' in (shown.regions.find((r) => r.region === 'recorder') as object)));
  assert.deepEqual(labelled(shown).sort(), ['A', 'B', 'C', 'D', 'E']);
  const plain = tree(view, 'focus', socrates, { tiers: layout.tiers });
  assert.deepEqual(labelled(plain), ['TOKENS', 'FINDINGS', 'FILES', 'ACTIVITY', 'REPORT']);
});

test('the surface follows the layout', () => {
  assert.equal(tree(view, 'row', socrates, { ...layout, surface: 'host' }).surface, 'host');
  assert.equal(tree().surface, 'theme');
});

test('a long call says in tool and how long, whatever the theme (D136)', () => {
  for (const tier of TIERS) {
    const long = head(tweak({ status: { signal: 'long_tool', quiet_s: 95 } }), tier, smuggler).status;
    assert.deepEqual([long.glyph, long.word, long.age, long.tone], ['◷', 'in tool', '1m', 'neutral'], tier);
  }
  assert.equal(head(tweak({ status: { signal: 'long_tool', quiet_s: null } })).status.age, null);
  assert.equal(head(tweak({ status: { signal: 'working', quiet_s: 95 } })).status.age, null, 'only a long call shows how long it has been quiet');
});

test('a stop says how it came about at every tier, and no theme can word it (D137)', () => {
  const stop = (cause: string | null, profile: Theme = socrates, tier = 'row') =>
    head(tweak({ status: { signal: 'done', stop: cause as never } }), tier, profile).status;
  for (const tier of TIERS) {
    assert.equal(stop('interrupt', smuggler, tier).word, 'interrupted', tier);
    assert.equal(stop('session', smuggler, tier).word, 'session ended', tier);
    assert.equal(stop('handback', socrates, tier).word, 'aporia reached', 'a clean stop keeps the theme word');
    assert.equal(stop('flag', nameless, tier).word, 'done');
    assert.equal(stop(null, nameless, tier).word, 'done');
  }
  assert.deepEqual([stop('interrupt').glyph, stop('interrupt').tone], ['■', 'neutral'], 'still only stopped, never failed or succeeded');
  assert.equal(head(tweak({ status: { signal: 'working', stop: 'interrupt' } })).status.word, 'questioning', 'a woken agent is working');
});

const band = (v: PaneView, tier = 'focus', profile: Theme = socrates): RecorderNode | undefined =>
  tree(v, tier, profile).regions.find((r): r is RecorderNode => r.region === 'recorder');

test('the band sits under the header at focus, a strip last below it, none in a row, and nowhere before a recorder view (D281, D209)', () => {
  assert.ok(view.recorder !== null, 'the sample has a band to show');
  assert.equal(tree(view).regions[1]?.region, 'recorder');
  for (const tier of TIERS) {
    const before = tree({ ...view, recorder: null }, tier);
    assert.deepEqual(before.regions.map((r) => r.region), (EXPECTED[tier] as string[]).filter((r) => r !== 'recorder'), `${tier}: the regions sit where they did`);
  }
  // The form is the entry's mode: the tools lane on a tile, spend and tools on a card, the band at focus.
  const forms = Object.fromEntries(TIERS.map((tier) => [tier, band(view, tier)?.mode ?? null]));
  assert.deepEqual(forms, { row: null, tile: 'inline', card: 'line', standard: 'line', focus: 'full' });
});

test('the band carries the recorder view as it is, whatever the theme', () => {
  const node = band(view) as RecorderNode;
  const { region, mode, worst, estimated, partial, tokens, hooks, ...facts } = node;
  assert.deepEqual(facts, view.recorder);
  assert.deepEqual(band(view, 'focus', rams), node, 'profile-blind');
  assert.deepEqual([region, mode, estimated, partial, tokens, hooks], ['recorder', 'full', false, false, true, true]);
  assert.equal(worst, 'high', 'the sample has a high and a medium finding');
});

test('each of the band\'s flags reads the field the meter or tally reads, and moves with it (D205)', () => {
  const flags = (v: PaneView) => {
    const { estimated, partial, tokens, hooks } = band(v) as RecorderNode;
    return { estimated, partial, tokens, hooks };
  };
  const base = flags(view);
  assert.deepEqual(base, { estimated: false, partial: false, tokens: true, hooks: true });
  assert.deepEqual(flags(tweak({ tokens: { accuracy: 'estimated' } })), { ...base, estimated: true });
  assert.deepEqual(flags(tweak({ activity: { tally_estimated: true } })), { ...base, partial: true });
  assert.deepEqual(flags(tweak({ tokens: { available: false } })), { ...base, tokens: false });
  assert.deepEqual(flags(tweak({ activity: { waited_ms: null } })), { ...base, hooks: false });
  // The meter and the counters say the same thing from the same fields.
  assert.equal(meter(tweak({ tokens: { accuracy: 'estimated' } })).total.text.startsWith('~'), true);
  assert.equal(activity(tweak({ activity: { waited_ms: null } })).waited_text, '—');
});

test('the band\'s worst finding is ranked as the findings region ranks, and none until they are shown', () => {
  const worst = (items: PaneView['findings']['items']) => band(tweak({ findings: { items } }))?.worst;
  assert.equal(worst([]), null, 'nothing shown: before the stop, pending, or none reported');
  assert.equal(worst([{ severity: 'low', title: 'a' }, { severity: 'high', title: 'b' }, { severity: 'medium', title: 'c' }]), 'high');
  assert.equal(worst([{ severity: 'high', title: 'a' }, { severity: 'critical', title: 'b' }]), 'critical');
  assert.equal(worst([{ severity: 'info', title: 'a' }, { severity: 'low', title: 'b' }]), 'low');
  assert.equal(worst([{ severity: 'nope', title: 'a' }]), 'unrated', 'a word that is none of ours');
  assert.equal(worst([{ severity: '__proto__', title: 'a' }, { severity: 'info', title: 'b' }]), 'info');
  assert.equal(found(tweak({ findings: { items: [{ severity: 'nope', title: 'a' }] } })).rows[0]?.glyph, '○', 'the region reads it unrated too');
});
