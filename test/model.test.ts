// P-g: the model on the name line (recorder spec §3.10, D282-D285; checks i1-i6). i1 reads `normalize`'s
// `data.model`, i2 `fold`'s newest model in any order, i3 the short form, i4 row 1 of the open pane's
// header as it narrows, i5 `headLines`, and i6 the schema and the path from events to `HeaderNode`. Each
// check's controls are hand mutants in `test/mutants.ts` (named `P-g:`), except the schema's, which a
// mutant can't reach: those compile a copy of the schema with the keyword removed, here, and show it pass
// what the real one refuses.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { applyLayout, shortModel, type HeaderNode, type Layout } from '../src/apply_layout.js';
import { cells } from '@uluops/agent-pane-theme/width';
import type { Signals } from '../src/derive.js';
import { foldAll, NO_FACTS, type AgentFacts } from '../src/fold.js';
import { lookOf } from '../src/frame.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent, type StageRecord } from '../src/normalize.js';
import { paint, paintStyled, type Surface } from '../src/paint.js';
import { project, type PaneView } from '../src/project.js';
import { COLUMN_AT } from '../src/open_pane.js';
import { headLines } from '../src/regions.js';
import type { Theme } from '../src/resolve.js';
import type { StyledLine } from '../src/style.js';
import { roles } from './roles.js';
import { shuffled } from './shuffled.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;
const layout = json<Layout>('test/fixtures/default.layout.json');
const sample = json<PaneView>('test/fixtures/sample.view.json');
const plain: Theme = { theme_id: 'plain', sprite: { glyph: 'o' } };
const OPUS = 'claude-opus-5-5';

// ---- i1: the fact, in `normalize` (D282) ----

const SID = 'ssssssssssss';
const at = (second: number) => `2026-11-04T00:00:${String(second).padStart(2, '0')}.000Z`;
const assistant = (uuid: string, second: number, id: string, output: number, model?: unknown): StageRecord => ({
  event: 'line',
  agent: 'a',
  session_id: SID,
  line: {
    type: 'assistant',
    uuid,
    timestamp: at(second),
    message: { id, content: [], usage: { input_tokens: 10, output_tokens: output }, ...(model === undefined ? {} : { model }) },
  },
});

function eventsOf(records: readonly StageRecord[]): PaneEvent[] {
  let carry: Carry = EMPTY_CARRY;
  return records.flatMap((record) => {
    const next = normalize(record, carry);
    carry = next.carry;
    return next.events;
  });
}
const tokens = (events: readonly PaneEvent[]) => events.filter((e) => e.type === 'token_delta');

test('i1: a token_delta carries the message\'s model as data.model', () => {
  const [made] = tokens(eventsOf([assistant('u1', 1, 'm1', 5, OPUS)]));
  assert.equal(made?.data['model'], OPUS);
});

test('i1: <synthetic>, an empty or blank string, a number or no model: the token_delta is made, with its spend, and no data.model', () => {
  // Each line's usage moves, so each makes a token_delta: a <synthetic> line with a gain is the case the
  // control that copies <synthetic> fails on (with no gain there'd be no event to carry it).
  // A blank model (white space only) names nothing: it would draw an empty ` · ` (run #36).
  for (const model of ['<synthetic>', '', '   ', '\t\u00a0', 42, undefined]) {
    const made = tokens(eventsOf([assistant('u1', 1, 'm1', 5, model)]));
    assert.equal(made.length, 1, `${String(model)}: one token_delta`);
    const [event] = made;
    assert.equal(event?.data['output'], 5, `${String(model)}: its spend`);
    assert.equal(event?.data['input'], 10, `${String(model)}: its spend`);
    assert.ok(event !== undefined && !Object.hasOwn(event.data, 'model'), `${String(model)}: no model key`);
  }
});

test('i1: the model is cleaned: cut to 64 code points, a control character drawn as �', () => {
  const long = `claude-${'x'.repeat(58)}`;
  assert.equal(Array.from(long).length, 65);
  const [cut] = tokens(eventsOf([assistant('u1', 1, 'm1', 5, long)]));
  assert.equal(cut?.data['model'], long.slice(0, 64));
  const [hidden] = tokens(eventsOf([assistant('u1', 1, 'm1', 5, 'claude-\u001b[31mopus')]));
  assert.equal(hidden?.data['model'], 'claude-�[31mopus');
  // Code points, not UTF-16 units: 65 astral characters (130 units) cut to 64 whole ones (run #36).
  const wide = '\u{1F600}'.repeat(65);
  const [emoji] = tokens(eventsOf([assistant('u1', 1, 'm1', 5, wide)]));
  assert.equal(emoji?.data['model'], '\u{1F600}'.repeat(64));
});

// ---- i2: order-free, in `fold` (D283) ----

const T0 = 1_800_000_000_000;
let serial = 0;
const ev = (type: string, t: number, data: object = {}): PaneEvent => ({
  spec: 'agent-pane-event/0.3',
  event_id: `g${(serial += 1)}`,
  t_ms: T0 + t,
  session_id: 's',
  agent_instance_id: 'a',
  type,
  data: data as PaneEvent['data'],
});
const spend = (t: number, model?: unknown) => ev('token_delta', t, { input: 1, cache_creation: 0, cache_read: 0, output: 1, accuracy: 'exact', ...(model === undefined ? {} : { model }) });
const agentOf = (events: readonly PaneEvent[]) => foldAll(NO_FACTS, events).instances.get('a') as AgentFacts;

test('i2: a switch: the newer model, in any of twenty orders, a later model-less token_delta changing nothing', () => {
  const events = [ev('agent_spawned', 0, { agent: { name: 'n' } }), spend(1000, 'claude-sonnet-5-5'), spend(5000, OPUS), spend(9000)];
  for (let seed = 1; seed <= 20; seed += 1) {
    const agent = agentOf(shuffled(events, seed));
    assert.deepEqual(agent.model, { t: T0 + 5000, id: OPUS }, `seed ${seed}`);
    assert.equal(agent.tokens.output, 3, `seed ${seed}: every spend folded`);
  }
});

test('i2: a tie at the newest stamp: the larger id, in any of twenty orders', () => {
  // Two events at the agent's largest t_ms, distinct keys, two models: the tie rule decides, not arrival.
  const events = [ev('agent_spawned', 0, { agent: { name: 'n' } }), spend(1000, 'claude-haiku-5-5'), spend(7000, 'claude-opus-5-5'), spend(7000, 'claude-sonnet-5-5')];
  for (let seed = 1; seed <= 20; seed += 1) assert.equal(agentOf(shuffled(events, seed)).model?.id, 'claude-sonnet-5-5', `seed ${seed}`);
});

test('i2: null before the first token_delta with a model; a numeric data.model changes nothing and its spend folds', () => {
  assert.equal(agentOf([ev('agent_spawned', 0, { agent: { name: 'n' } })]).model, null);
  assert.equal(agentOf([ev('agent_spawned', 0, { agent: { name: 'n' } }), spend(1000)]).model, null, 'a token_delta with no model');
  const numeric = agentOf([spend(1000, OPUS), spend(2000, 7)]);
  assert.deepEqual(numeric.model, { t: T0 + 1000, id: OPUS });
  assert.equal(numeric.tokens.output, 2, 'the numeric case\'s spend is folded');
  assert.equal(foldAll(NO_FACTS, [spend(2000, 7)]).skipped.size, 0, 'and it is not a skipped event');
});

test('i2: an empty or blank data.model changes nothing in fold, even when newer, and its spend folds (run #36)', () => {
  // fold does not trust its producer (D283): another stream's blank model must not win the newest.
  for (const blank of ['', ' ', '\t']) {
    const agent = agentOf([spend(1000, OPUS), spend(2000, blank)]);
    assert.deepEqual(agent.model, { t: T0 + 1000, id: OPUS }, JSON.stringify(blank));
    assert.equal(agent.tokens.output, 2, `${JSON.stringify(blank)}: its spend folded`);
    assert.equal(agentOf([spend(2000, blank)]).model, null, `${JSON.stringify(blank)} alone`);
  }
});

// ---- i3: the short form (D284) ----

test('i3: the six store ids and two dated ones take the short form; five others are drawn whole', () => {
  const short: [string, string][] = [
    ['claude-opus-5-5', 'opus-5.5'],
    ['claude-sonnet-5-5', 'sonnet-5.5'],
    ['claude-haiku-5-5', 'haiku-5.5'],
    ['claude-opus-4-8', 'opus-4.8'],
    ['claude-sonnet-5', 'sonnet-5'],
    ['claude-fable-5-2', 'fable-5.2'],
    ['claude-haiku-4-5-20251001', 'haiku-4.5'],
    ['claude-opus-4-20250514', 'opus-4'],
  ];
  for (const [id, drawn] of short) assert.equal(shortModel(id), drawn, id);
  // The last three pin the clause widths: a date is exactly eight digits, a minor one or two (run #36).
  for (const id of ['anthropic.claude-opus-5-5', 'us.anthropic.claude-opus-5-5-v1:0', 'claude-opus-5-5@20260101', 'claude-3-5-sonnet-20241022', 'gpt-x', 'claude-opus-4-202505', 'claude-opus-4-2025051', 'claude-opus-5-123']) {
    assert.equal(shortModel(id), id, `${id}: whole`);
  }
});

// ---- i4: row 1 (D285, and D286 for a themed pane's harness name) ----

/** Row 1's left part, by hand: the terminal less its border (2), the header's column (`COLUMN_AT`, 14), the
 *  gap and the elapsed time's reserve (2 + 8), and the gap and the state cell's reserve (2 + 19). */
const leftOf = (terminal: number) => terminal - 2 - 14 - 2 - 8 - 2 - 19;
assert.equal(COLUMN_AT, 14, 'leftOf assumes the header column starts at 14');

interface Parts {
  readonly title: number;
  readonly version: number;
  readonly model: number;
  readonly name: number | null;
  readonly ordinal: number;
}
interface Row {
  readonly title: number;
  readonly version: boolean;
  readonly model: boolean;
  /** The harness name's cells on row 1, its `…` included; 0 when it is not drawn. */
  readonly name: number;
  /** Row 1 is one row: the next row is not the harness name (D286: there is no row 1a). */
  readonly oneRow: boolean;
}

/** What §3.10 and §3.11 say row 1 draws at a terminal width, from each part's cells: an independent
 *  statement of D285's and D286's rules, not the build's code. `name` is null on an unthemed pane. The
 *  version's part is its gap and word; the model's is ` · ` and its word, or the gap and its word with no
 *  version. The harness name gives way first: it takes what the whole title, a gap, the version and the
 *  model leave, and is dropped below 3 cells, or below its own width when shorter (D286, run #38). */
function predicted(terminal: number, p: Parts): Row {
  const left = leftOf(terminal);
  const V = p.version === 0 ? 0 : 2 + p.version;
  const M = p.model === 0 ? 0 : (p.version === 0 ? 2 : 3) + p.model;
  const spare = left - p.ordinal - p.title - 2 - V - M;
  const name = p.name !== null && spare >= Math.min(3, p.name) ? Math.min(p.name, spare) : 0;
  const n = name === 0 ? 0 : 2 + name;
  const floor3 = Math.min(p.title, 3);
  const floor8 = Math.min(p.title, 8);
  const model = M > 0 && left - p.ordinal - n - V - M >= floor8;
  const version = V > 0 && left - p.ordinal - n - V >= floor3;
  const room = left - p.ordinal - n - (version ? V : 0) - (model ? M : 0);
  return { title: Math.min(p.title, Math.max(floor3, room)), version, model, name, oneRow: true };
}

const withIdentity = (name: string, version: string | null, model: string | null): PaneView => ({
  ...sample,
  status: { ...sample.status, error_kind: null, stop: null },
  identity: { ...sample.identity, name, version, model },
});
/** The header column's first two rows at a terminal width: row 1 and the row after it. */
function header(v: PaneView, terminal: number, theme: Theme, ordinal: number | null = null, reserve?: number): [string, string] {
  const surface: Surface = { width: terminal - 2, life: { start: T0, end: T0 + 641_000, live: true, held: true }, ...(reserve === undefined ? {} : { ordinal: reserve }) };
  const lines = paint(applyLayout(layout, v, theme, { tier: 'focus', ordinal }), surface, lookOf(theme));
  return [(lines[0] ?? '').slice(COLUMN_AT), (lines[1] ?? '').slice(COLUMN_AT)];
}
/** What row 1 drew: the title's cells (to its ordinal or first gap), the harness name's cells (the segment
 *  after the title's, when it is the name or a cut of it from the right), and which parts are on it. */
function drawn(rows: [string, string], title: string, name: string | null, version: string, model: string): Row {
  const [top, next] = rows;
  const lead = top.split(/ #|  /)[0] ?? '';
  const second = top.split('  ')[1] ?? '';
  const isName = name !== null && (second === name || (second.endsWith('…') && second.length > 1 && name.startsWith(second.slice(0, -1))));
  const nextText = next.trim();
  return {
    title: cells(lead),
    version: top.includes(`  ${version}`),
    model: model !== '' && top.includes(model),
    name: isName ? cells(second) : 0,
    oneRow: name === null || (nextText !== name && !(nextText.startsWith('…') && name.endsWith(nextText.slice(1)))),
  };
}

/** Every width from `from` down to `to`: what row 1 drew against what D285 and D286 predict. */
function narrow(from: number, to: number, v: PaneView, theme: Theme, p: Parts, title: string, ordinal: number | null = null, reserve?: number) {
  const name = p.name === null ? null : (v.identity['name'] as string);
  const seen: Row[] = [];
  for (let terminal = from; terminal >= to; terminal -= 1) {
    const got = drawn(header(v, terminal, theme, ordinal, reserve), title, name, v.identity.version ?? '\u0000', v.identity.model === null ? '' : shortModel(v.identity.model));
    const want = predicted(terminal, p);
    assert.deepEqual(got, want, `${terminal} columns: ${header(v, terminal, theme, ordinal, reserve).join(' / ')}`);
    seen.push(got);
  }
  return seen;
}
/** The first terminal width, narrowing, at which `test` holds. */
const firstAt = (from: number, rows: readonly Row[], test: (row: Row) => boolean) => from - rows.findIndex(test);

// The sample's harness name is `socrates-analyst`, 16 cells; its version `1.3.5`, 5; opus-5.5 is 8.
const UNTHEMED: Parts = { title: 16, version: 5, model: 8, name: null, ordinal: 0 };

test('i4: unthemed, versioned: the title shrinks to 8, the model goes, the title shrinks to 3, the version goes', () => {
  const v = withIdentity('socrates-analyst', '1.3.5', OPUS);
  const rows = narrow(100, 54, v, plain, UNTHEMED, 'socrates-analyst');
  // By hand: everything fits while 16 + 7 + 11 <= T - 47, so from 81; the title is cut from 80; it reaches 8
  // at 73 (8 + 7 + 11 = 26); the model goes at 72; the title, whole again, is cut from 70 and reaches 3 at
  // 57; the version goes at 56.
  assert.equal(firstAt(100, rows, (r) => r.title < 16), 80);
  assert.equal(firstAt(100, rows, (r) => !r.model), 72);
  assert.equal(rows[100 - 72]?.title, 16, 'at 72 the title takes back the model\'s cells');
  assert.equal(firstAt(100, rows, (r) => !r.version), 56);
  // One row as drawn, at 76: left 29, so the title is cut to 29 - 7 - 11 = 11 cells, then the version and the model.
  assert.match(header(v, 76, plain)[0], /^socrates-a… {2}1\.3\.5 · opus-5\.5 +10m 41s {2}● WORKING$/);
});

test('i4: themed, versioned (j1): the name is cut from the right first and dropped below 3, then the title to 8, the model goes, the title to 3, the version goes', () => {
  const name = 'harness-name-15';
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  const v = withIdentity(name, '1.3.5', OPUS);
  const p: Parts = { title: 16, version: 5, model: 8, name: 15, ordinal: 0 };
  const rows = narrow(110, 54, v, theme, p, 'Themed-Title-16c');
  // By hand: the name is whole while 49 + 16 + 15 + 7 + 11 <= T, so from 98; cut from 97, a cell a column,
  // to 3 at 86; dropped at 85. Then the unthemed ladder: the title whole while 16 + 7 + 11 <= T - 47, to 81;
  // cut from 80, to 8 at 73; the model goes at 72; the title reaches 3 at 57 and the version goes at 56.
  assert.equal(firstAt(110, rows, (r) => r.name < 15), 97);
  assert.equal(rows[110 - 86]?.name, 3);
  assert.equal(firstAt(110, rows, (r) => r.name === 0), 85);
  assert.equal(firstAt(110, rows, (r) => r.title < 16), 80);
  assert.equal(firstAt(110, rows, (r) => !r.model), 72);
  assert.equal(firstAt(110, rows, (r) => !r.version), 56);
  // One row as drawn, at 90: the name gets 43 - 16 - 2 - 7 - 11 = 7 cells.
  assert.match(header(v, 90, theme)[0], /^Themed-Title-16c {2}harnes… {2}1\.3\.5 · opus-5\.5 +10m 41s/);
});

test('i4: two themes, one width, a model known: one row 1 each, and the same rows after it, 60 to 120 columns (d6)', () => {
  const name = 'harness-name-15';
  const v = withIdentity(name, '1.3.5', OPUS);
  const short: Theme = { theme_id: 's', display: { title: 'Abcd' } };
  const long: Theme = { theme_id: 'l', display: { title: 'Abcdefghi' } };
  for (let terminal = 60; terminal <= 120; terminal += 1) {
    const a = header(v, terminal, short);
    const b = header(v, terminal, long);
    assert.equal(a[1], b[1], `${terminal}: the row after row 1`);
    assert.ok(!a[1].includes('harness') && !b[1].includes('harness'), `${terminal}: no row 1a`);
  }
});

test('i4 (j2): one row 1 at every width, themed or not, with or without a model and a version', () => {
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  for (const [th, title, nm] of [[theme, 'Themed-Title-16c', 15], [plain, 'harness-name-15', null]] as const) {
    for (const version of ['1.3.5', null]) {
      for (const model of [OPUS, null]) {
        const p: Parts = { title: 16 - (th === plain ? 1 : 0), version: version === null ? 0 : 5, model: model === null ? 0 : 8, name: nm, ordinal: 0 };
        narrow(200, 54, withIdentity('harness-name-15', version, model), th, p, title);
        // The row after row 1 is the task at every width, themed or not (run #38: oneRow alone was vacuous
        // on an unthemed pane, where there is no name to look for).
        for (let terminal = 54; terminal <= 200; terminal += 1) {
          assert.equal(header(withIdentity('harness-name-15', version, model), terminal, th)[1].trim(), 'Examine the auth design', `${title} ${String(version)} ${String(model)} at ${terminal}`);
        }
      }
    }
  }
});

test('i4 (j1): a themed pane with ` #2` and ` #10` reserved: the name\'s steps move by their cells (run #38)', () => {
  const name = 'harness-name-15';
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  const v = withIdentity(name, '1.3.5', OPUS);
  const two = narrow(110, 57, v, theme, { title: 16, version: 5, model: 8, name: 15, ordinal: 3 }, 'Themed-Title-16c', 2, 2);
  const ten = narrow(110, 58, v, theme, { title: 16, version: 5, model: 8, name: 15, ordinal: 4 }, 'Themed-Title-16c', 10, 3);
  // By hand: 98 and 85 with no ordinal; 3 and 4 more.
  assert.equal(firstAt(110, two, (r) => r.name < 15), 100);
  assert.equal(firstAt(110, two, (r) => r.name === 0), 88);
  assert.equal(firstAt(110, ten, (r) => r.name < 15), 101);
  assert.equal(firstAt(110, ten, (r) => r.name === 0), 89);
});

test('i4 (j1): a wide-character name is cut by cells, a 2-cell character that would cross the limit left out (run #38)', () => {
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  const v = withIdentity('日本語の名前', '1.3.5', OPUS);
  // By hand: the name gets T - 47 - 16 - 2 - 7 - 11 = T - 83 cells. At 87, 4: `日` (2) and `…` (1), since `本`
  // would make 5. At 88, 5: `日本…`. At 85, 2: under 3, dropped. Whole (12 cells) from 95.
  const row = (t: number) => header(v, t, theme)[0];
  assert.match(row(87), /^Themed-Title-16c {2}日… {2}1\.3\.5 /, row(87));
  assert.match(row(88), /^Themed-Title-16c {2}日本… {2}1\.3\.5 /, row(88));
  assert.match(row(85), /^Themed-Title-16c {2}1\.3\.5 /, row(85));
  assert.match(row(95), /^Themed-Title-16c {2}日本語の名前 {2}1\.3\.5 /, row(95));
});

test('i4 (j4): a name shorter than NAME_MIN is drawn when it fits whole, and dropped only when it does not (run #38)', () => {
  // `?` under `Agent` (nameless): 1 cell. By hand the room is T - 47 - 5 - 2 - 7 - 11 = T - 72: drawn from 73.
  const v = withIdentity('?', '1.3.5', OPUS);
  assert.match(header(v, 73, plain)[0], /^Agent {2}\? {2}1\.3\.5 · opus-5\.5 /, header(v, 73, plain)[0]);
  assert.match(header(v, 72, plain)[0], /^Agent {2}1\.3\.5 · opus-5\.5 /, header(v, 72, plain)[0]);
});

test('i4: themed, no model yet: the name has more room; the model\'s arrival re-cuts it on row 1, and adds no row', () => {
  const name = 'harness-name-15';
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  const p: Parts = { title: 16, version: 5, model: 0, name: 15, ordinal: 0 };
  const rows = narrow(100, 54, withIdentity(name, '1.3.5', null), theme, p, 'Themed-Title-16c');
  // By hand: whole while 49 + 16 + 15 + 7 <= T, from 87; dropped below 52 + 16 + 7 = 75.
  assert.equal(firstAt(100, rows, (r) => r.name < 15), 86);
  assert.equal(firstAt(100, rows, (r) => r.name === 0), 74);
  // At 80: 8 cells of name before the model, none after it; the row after row 1 is the same.
  const before = header(withIdentity(name, '1.3.5', null), 80, theme);
  const after = header(withIdentity(name, '1.3.5', OPUS), 80, theme);
  assert.match(before[0], /^Themed-Title-16c {2}harness… {2}1\.3\.5 /, before[0]);
  assert.match(after[0], /^Themed-Title-1… {2}1\.3\.5 · opus-5\.5 /, after[0]);
  assert.equal(before[1], after[1]);
});

test('i4: no version: opus-5.5 alone after the gap, gone when the title would fall under 8', () => {
  const p: Parts = { title: 16, version: 0, model: 8, name: null, ordinal: 0 };
  const v = withIdentity('socrates-analyst', null, OPUS);
  const rows = narrow(100, 54, v, plain, p, 'socrates-analyst');
  // By hand: 8 + 2 + 8 <= T - 47 from 65; the model goes at 64.
  assert.equal(firstAt(100, rows, (r) => !r.model), 64);
  assert.match(header(v, 90, plain)[0], /^socrates-analyst {2}opus-5\.5 +10m/);
});

test('i4: a title under 8 cells keeps its own width as the floor: the model goes only when the whole title does not fit', () => {
  const p: Parts = { title: 5, version: 5, model: 8, name: null, ordinal: 0 };
  const rows = narrow(90, 54, withIdentity('scout', '1.3.5', OPUS), plain, p, 'scout');
  // By hand: 5 + 7 + 11 <= T - 47 from 70; at 69 the model goes, the title never cut before it.
  assert.equal(firstAt(90, rows, (r) => !r.model), 69);
  assert.ok(rows.slice(0, 90 - 69).every((r) => r.title === 5), 'the title whole while the model shows');
});

test('i4: an ordinal reserved, #2 and #10: every step moves by its cells', () => {
  const v = withIdentity('socrates-analyst', '1.3.5', OPUS);
  const two = narrow(100, 57, v, plain, { ...UNTHEMED, ordinal: 3 }, 'socrates-analyst', 2, 2);
  const ten = narrow(100, 58, v, plain, { ...UNTHEMED, ordinal: 4 }, 'socrates-analyst', 10, 3);
  // By hand: 72 and 56 without one; 3 and 4 more.
  assert.equal(firstAt(100, two, (r) => !r.model), 75);
  assert.equal(firstAt(100, ten, (r) => !r.model), 76);
  assert.equal(firstAt(100, two, (r) => !r.version), 59);
  assert.equal(firstAt(100, ten, (r) => !r.version), 60);
});

test('i4: a nameless agent with a model and a version: `unknown` is cut and dropped by the same rule', () => {
  const v = withIdentity('unknown', '1.3.5', OPUS);
  const p: Parts = { title: 5, version: 5, model: 8, name: 7, ordinal: 0 };
  const rows = narrow(95, 60, v, plain, p, 'Agent');
  // By hand: whole while 49 + 5 + 7 + 7 + 11 <= T, from 79; drawn cut from 52 + 5 + 7 + 11 = 75; gone at 74.
  assert.equal(firstAt(95, rows, (r) => r.name < 7), 78);
  assert.equal(firstAt(95, rows, (r) => r.name === 0), 74);
  assert.match(header(v, 79, plain)[0], /^Agent {2}unknown {2}1\.3\.5 · opus-5\.5 /);
  assert.match(header(v, 75, plain)[0], /^Agent {2}un… {2}1\.3\.5 · opus-5\.5 /);
});

test('i4: a long unknown id is drawn whole or not at all, at the widths its cells predict (run #36)', () => {
  const id = 'us.anthropic.claude-opus-5-5-v1:0';
  assert.equal(cells(id), 33);
  const rows = narrow(110, 54, withIdentity('socrates-analyst', '1.3.5', id), plain, { ...UNTHEMED, model: 33 }, 'socrates-analyst');
  // By hand: 8 + 7 + 36 <= T - 47 from 98; the id goes at 97 and the title takes back its 36 cells.
  assert.equal(firstAt(110, rows, (r) => !r.model), 97);
  for (let terminal = 98; terminal <= 110; terminal += 1) assert.ok(header(withIdentity('socrates-analyst', '1.3.5', id), terminal, plain)[0].includes(` · ${id}`), `${terminal}: whole`);
});

test('i4: no band without a version: a short themed name is cut and dropped on row 1, the model kept by the title\'s rule', () => {
  // By hand, a 5-cell name with no version and opus: whole while 49 + 16 + 5 + 10 <= T, from 80; drawn cut
  // from 52 + 16 + 10 = 78; gone at 77. The model then follows the unthemed ladder.
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  const rows = narrow(90, 54, withIdentity('scout', null, OPUS), theme, { title: 16, version: 0, model: 8, name: 5, ordinal: 0 }, 'Themed-Title-16c');
  assert.equal(firstAt(90, rows, (r) => r.name < 5), 79);
  assert.equal(firstAt(90, rows, (r) => r.name === 0), 77);
});

test('i4: a version arriving after the model re-cuts row 1 under the same tests', () => {
  const name = 'harness-name-15';
  const theme: Theme = { theme_id: 't', display: { title: 'Themed-Title-16c' } };
  // By hand at 85: with no version the name gets 38 - 16 - 2 - 10 = 10 cells; with a 5-cell version,
  // 38 - 16 - 2 - 7 - 11 = 2, under 3, so it goes. Either way one row 1.
  const before = header(withIdentity(name, null, OPUS), 85, theme);
  const after = header(withIdentity(name, '1.3.5', OPUS), 85, theme);
  assert.deepEqual(drawn(before, 'Themed-Title-16c', name, '\u0000', 'opus-5.5'), predicted(85, { title: 16, version: 0, model: 8, name: 15, ordinal: 0 }));
  assert.deepEqual(drawn(after, 'Themed-Title-16c', name, '1.3.5', 'opus-5.5'), predicted(85, { title: 16, version: 5, model: 8, name: 15, ordinal: 0 }));
  assert.equal(drawn(before, 'Themed-Title-16c', name, '\u0000', 'opus-5.5').name, 10);
  assert.equal(drawn(after, 'Themed-Title-16c', name, '1.3.5', 'opus-5.5').name, 0);
  assert.equal(before[1], after[1]);
});

test('i4: roles: the model, the dot and its spaces muted; the gap before the version or a lone model none; no model, no dot', () => {
  const styled = (v: PaneView): StyledLine => {
    const [top] = paintStyled(applyLayout(layout, v, plain, { tier: 'focus', ordinal: null }), { width: 118, life: { start: T0, end: T0 + 641_000, live: true, held: true } }, lookOf(plain));
    return top as StyledLine;
  };
  const both = styled(withIdentity('socrates-analyst', '1.3.5', OPUS));
  assert.equal(roles(both, '  1.3.5 · opus-5.5', COLUMN_AT), '..mmmmmmmmmmmmmmmm');
  const lone = styled(withIdentity('socrates-analyst', null, OPUS));
  assert.equal(roles(lone, '  opus-5.5', COLUMN_AT), '..mmmmmmmm');
  const none = styled(withIdentity('socrates-analyst', '1.3.5', null));
  assert.ok(!none.text.includes(' · '), none.text);
});

// ---- i5: headLines (D285) ----

test('i5: headLines keeps the version and the model, then the version alone, then neither; the model alone with no version', () => {
  const nodeOf = (v: PaneView): HeaderNode => {
    const tree = applyLayout(layout, v, plain, { tier: 'standard', ordinal: null });
    return tree.regions.find((r) => r.region === 'header') as HeaderNode;
  };
  const top = (v: PaneView, width: number, elapsed = '') => (headLines(nodeOf(v), width, elapsed)[0] as StyledLine).text;
  const versioned = withIdentity('socrates-analyst', '1.3.5', OPUS);
  // By hand. The model is tested against the state cell's reserve (19) and a gap (2), whatever the live state
  // (run #36): kept while width - 21 - 17 (` 1.3.5 · opus-5.5`) > 8, so from 47. The version keeps the live test:
  // the room is the width less `● WORKING` (9) and a gap, and the version is kept while room - 6 > 8, from 26.
  const shown = (width: number) => [top(versioned, width).includes('1.3.5'), top(versioned, width).includes('opus-5.5')];
  assert.deepEqual(shown(47), [true, true]);
  assert.deepEqual(shown(46), [true, false]);
  assert.deepEqual(shown(26), [true, false]);
  assert.deepEqual(shown(25), [false, false]);
  // With no version, ` opus-5.5` (9): kept while width - 21 - 9 > 8, from 39.
  const lone = withIdentity('socrates-analyst', null, OPUS);
  assert.ok(top(lone, 39).includes(' opus-5.5') && !top(lone, 39).includes('·'), top(lone, 39));
  assert.ok(!top(lone, 38).includes('opus'), top(lone, 38));
  // With the elapsed time drawn (a focus pane under H_FLOOR), its reserve (8) and gap (2) too: from 57.
  assert.ok(top(versioned, 57, '10m 41s').includes('opus-5.5') && !top(versioned, 56, '10m 41s').includes('opus-5.5'));
});

test('i5: headLines\' model holds still as the state changes and its age gains digits (run #36)', () => {
  // Before run #36 the model was tested against the live state cell: at 38 cells it showed while working, went
  // at `◷ IN TOOL 25s` and came back at `■ DONE`. Now each width draws it in every state, or in none.
  const states: Partial<PaneView['status']>[] = [
    { signal: 'working', quiet_s: 0 },
    { signal: 'long_tool', quiet_s: 25 },
    { signal: 'long_tool', quiet_s: 600 },
    { signal: 'stalled', quiet_s: 7200 },
    { signal: 'done', stop: 'handback', quiet_s: 0 },
  ];
  for (const model of [OPUS, 'claude-sonnet-5-5']) {
    for (let width = 30; width <= 70; width += 1) {
      const seen = states.map((status) => {
        const v: PaneView = { ...withIdentity('socrates-analyst', '1.3.5', model), status: { ...sample.status, error_kind: null, stop: null, ...status } };
        const tree = applyLayout(layout, v, plain, { tier: 'standard', ordinal: null });
        return (headLines(tree.regions.find((r) => r.region === 'header') as HeaderNode, width)[0] as StyledLine).text.includes(shortModel(model));
      });
      assert.ok(seen.every((s) => s === seen[0]), `${model} at ${width}: ${seen.join(' ')}`);
    }
  }
});

// ---- i6: the contract and the path ----

test('i6: event 0.3 takes token_delta with and without model, and refuses one of 65 characters or an empty one', () => {
  const schema = json<Record<string, unknown>>('schemas/event-0.3.schema.json');
  const compile = (s: object) => new Ajv2020({ strict: false, allErrors: true }).compile(s);
  const event = (model?: string) => ({ ...spend(1000, model), event_id: 'e' });
  const real = compile(schema);
  assert.ok(real(event()), 'no model');
  assert.ok(real(event(OPUS)), 'a model');
  assert.ok(real(event('m'.repeat(64))), '64 characters');
  assert.ok(!real(event('m'.repeat(65))), '65 characters');
  assert.ok(!real(event('')), 'empty');
  // Controls: the schema without each keyword passes the case it exists to refuse.
  const without = (keyword: string) => {
    const copy = structuredClone(schema) as { $defs?: unknown };
    const text = JSON.stringify(copy).replace(new RegExp(`"model":\\{"type":"string",([^}]*)\\}`), (_, inner: string) =>
      `"model":{"type":"string",${inner.split(/,(?=")/).filter((part) => !part.startsWith(`"${keyword}"`)).join(',')}}`);
    assert.notEqual(text, JSON.stringify(copy), `the control found ${keyword} to remove`);
    return compile(JSON.parse(text) as object);
  };
  assert.ok(without('maxLength')(event('m'.repeat(65))), 'control: no maxLength, 65 passes');
  assert.ok(without('minLength')(event('')), 'control: no minLength, empty passes');
});

test('i6: a view folded from a fixture reaches HeaderNode.model in its short form, and null, not undefined, with none', () => {
  const HEALTH = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const SIGNALS: Signals = { signal: 'working', active: ['working'], block_s: null, age_s: 0, tool_s: null };
  const nodeOf = (events: readonly PaneEvent[]): HeaderNode => {
    const view = project(agentOf(events), SIGNALS, HEALTH);
    return applyLayout(layout, view, plain, { tier: 'focus', ordinal: null }).regions.find((r) => r.region === 'header') as HeaderNode;
  };
  const spawn = ev('agent_spawned', 0, { agent: { name: 'scout' } });
  const named = nodeOf([spawn, spend(1000, 'claude-sonnet-5-5')]);
  assert.equal(named.model, 'sonnet-5.5');
  const view = project(agentOf([spawn, spend(1000, 'claude-sonnet-5-5')]), SIGNALS, HEALTH);
  assert.equal(view.identity.model, 'claude-sonnet-5-5', 'the view keeps the id the event carried');
  const none = nodeOf([spawn, spend(1000)]);
  assert.ok(Object.hasOwn(none, 'model'));
  assert.equal(none.model, null);
});

test('i6: project always writes identity.model, over one a spawn record\'s spread carried', () => {
  const HEALTH = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
  const SIGNALS: Signals = { signal: 'working', active: ['working'], block_s: null, age_s: 0, tool_s: null };
  const spawn = ev('agent_spawned', 0, { agent: { name: 'scout', model: 'claude-planted-1' } });
  const view = project(agentOf([spawn]), SIGNALS, HEALTH);
  assert.equal(view.identity.model, null);
});
