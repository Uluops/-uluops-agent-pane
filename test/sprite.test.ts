import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cells } from '@uluops/agent-pane-theme/width';
import { bodyRole, iconSmall, iconSprite, sprite, type Emblem, type Icon } from '../src/sprite.js';

const root = new URL('../../', import.meta.url);
const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`test/fixtures/${path}`, root), 'utf8')) as T;
// Lab placeholders (OQ8), a fixture only: no body ships until they are drawn for real (D139).
const { bodies } = json<{ bodies: Record<string, string[]> }>('archetypes.json');
const emblemOf = (file: string): Emblem => {
  const { sprite: s } = json<{ sprite: { emblem: string[]; legend: Record<string, string> } }>(file);
  return { rows: s.emblem, legend: s.legend };
};
const EMBLEMS = [emblemOf('socrates.theme.json'), emblemOf('rams.theme.json')];
const BLANK = Array.from({ length: 12 }, () => '.'.repeat(12));

test('an icon row of any length costs what a valid one does: it is cut before it is read (run #52)', () => {
  // The cut is a cost bound, invisible in the output, so the clock holds it. 2^25 characters a row: read whole,
  // the two sizes took ~3 s (2026-12-20, ~0.7 s per call at 2^24); cut first, under 5 ms. Load only slows the
  // whole read further. Found by the full mutant pass: no test fed a long row.
  const row = 'a'.repeat(2 ** 25);
  const long: Icon = { rows: Array.from({ length: 24 }, () => row), legend: { '.': 'transparent', a: 'accent' } };
  const valid: Icon = { ...long, rows: Array.from({ length: 24 }, () => 'a'.repeat(24)) };
  const start = performance.now();
  const drawn = [iconSprite(long, 12), iconSprite(long, 24)];
  const took = performance.now() - start;
  assert.deepEqual(drawn, [iconSprite(valid, 12), iconSprite(valid, 24)], 'past its 24, a row draws as a valid one');
  assert.ok(took < 500, `${Math.round(took)} ms for two icons`);
});
const FULL: Emblem = { rows: Array.from({ length: 6 }, () => 'aaaaaa'), legend: { '.': 'transparent', a: 'accent' } };

test('a sprite is 12 cells by 6 rows for every body and emblem', () => {
  for (const body of Object.values(bodies)) {
    for (const emblem of [...EMBLEMS, null]) {
      const { rows } = sprite(body, emblem, 'working');
      assert.equal(rows.length, 6);
      for (const row of rows) assert.equal(cells(row), 12);
    }
  }
});

test('the emblem sits at (3,3), two pixels to a cell', () => {
  const { rows } = sprite(BLANK, FULL, 'working');
  assert.deepEqual(rows, [
    '            ',
    '   ▄▄▄▄▄▄   ',
    '   ██████   ',
    '   ██████   ',
    '   ▀▀▀▀▀▀   ',
    '            ',
  ]);
});

test('a body pixel is anything but `.`, drawn as the prototype draws it', () => {
  const body = ['b.' + '.'.repeat(10), '.b' + '.'.repeat(10), ...BLANK.slice(2)];
  assert.equal(sprite(body, null, 'done').rows[0], '▀▄' + ' '.repeat(10));
  const analyst = sprite(bodies['analyst'] as string[], null, 'working').rows;
  // Computed with the prototype's `_sprite` (pipeline-0.1/stages.py), not by hand.
  assert.equal(analyst[0], '  ▄▀▀▀▀▀▀▄  ');
});

test('the body takes its role from the mood, and the emblem from its legend', () => {
  const body = ['b'.repeat(12), ...BLANK.slice(1)];
  assert.equal(sprite(body, null, 'working').cells[0]?.[0]?.top, 'ink');
  assert.equal(sprite(body, null, 'done').cells[0]?.[0]?.top, 'muted');
  assert.equal(sprite(body, null, 'error').cells[0]?.[0]?.top, 'alert');
  const solid = Array.from({ length: 12 }, () => 'b'.repeat(12));
  const drawn = sprite(solid, FULL, 'done');
  assert.equal(drawn.cells[2]?.[3]?.top, 'accent', 'the emblem draws over the body');
  assert.equal(drawn.cells[2]?.[2]?.top, 'muted');
  assert.equal(drawn.cells[1]?.[3]?.top, 'muted', 'the half above the emblem stays body');
  assert.equal(drawn.cells[1]?.[3]?.bottom, 'accent');
  assert.equal(sprite(BLANK, null, 'done').cells[0]?.[0]?.top, null);
});

test('waiting alternates ink and muted once a second; an unknown mood is the working body', () => {
  assert.deepEqual([0, 1, 2, 3].map((s) => bodyRole('waiting', s)), ['ink', 'muted', 'ink', 'muted']);
  assert.equal(bodyRole('waiting', -1), 'muted');
  for (const mood of ['calm', '__proto__', 'toString', '']) assert.equal(bodyRole(mood, 0), 'ink');
});

test('transparent and unmapped emblem characters leave the body as it is', () => {
  const emblem: Emblem = { rows: ['.z' + 'a'.repeat(4), ...Array.from({ length: 5 }, () => '......')], legend: { '.': 'transparent', a: 'accent', z: 'gold' } };
  const drawn = sprite(BLANK, emblem, 'working');
  assert.equal(drawn.cells[1]?.[3]?.bottom, null, 'transparent draws nothing');
  assert.equal(drawn.cells[1]?.[4]?.bottom, null, 'a role outside the palette draws nothing');
  assert.equal(drawn.cells[1]?.[5]?.bottom, 'accent');
  const absent: Emblem = { rows: ['q'.repeat(6)], legend: { '.': 'transparent' } };
  assert.equal(sprite(BLANK, absent, 'working').cells[1]?.[3]?.bottom, null, 'a character missing from the legend draws nothing');
});

test('an emblem cell in alert draws nothing, in every mood: alert is the error body only (D161)', () => {
  const emblem: Emblem = { rows: Array.from({ length: 6 }, () => 'xxxxxx'), legend: { '.': 'transparent', x: 'alert' } };
  for (const mood of ['working', 'done', 'waiting', 'error']) assert.equal(sprite(BLANK, emblem, mood).cells[2]?.[3]?.top, null, mood);
});

test('a malformed body or emblem loses pixels and never throws', () => {
  const big = Array.from({ length: 20 }, () => 'b'.repeat(20));
  const wide: Emblem = { rows: Array.from({ length: 9 }, () => 'a'.repeat(9)), legend: { a: 'accent' } };
  const { rows } = sprite(big, wide, 'working');
  assert.equal(rows.length, 6);
  for (const row of rows) assert.equal(row, '█'.repeat(12));
  // A short body is read as far as it goes; the emblem keeps to its 6×6 at (3,3). Rows from the prototype.
  assert.deepEqual(sprite(['b'], wide, 'working').rows, ['▀' + ' '.repeat(11), '   ▄▄▄▄▄▄   ', '   ██████   ', '   ██████   ', '   ▀▀▀▀▀▀   ', ' '.repeat(12)]);
  assert.equal(sprite([], null, 'working').rows.join(''), ' '.repeat(72));
});

// ── The icon (§8.7 `icon`, U20b; D331-D333) ──

/** The studio engine's `occ`, transcribed as it stands (sprite-studio-0.1 `engine.js`, draft/sprite-studio
 *  83641847), so `iconSmall` is held to the rule itself here, and to the engine in the studio's own check. */
const RC: Record<string, number> = { a: 1, b: 2, i: 3, m: 4, x: 5 };
function occ(rows: readonly string[], k = 12): number[] {
  const n = rows.length;
  const cnt: Record<number, number>[] = Array.from({ length: k * k }, () => ({}));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = Math.floor((y * k) / n) * k + Math.floor((x * k) / n);
    const r = RC[(rows[y] as string)[x] as string] || 0;
    (cnt[c] as Record<number, number>)[r] = ((cnt[c] as Record<number, number>)[r] || 0) + 1;
  }
  return cnt.map((m) => {
    let best = 0;
    let bn = -1;
    for (const key in m) if ((m[key] as number) > bn || (m[key] === bn && +key > 0)) { bn = m[key] as number; best = +key; }
    return best;
  });
}
const CANON = { '.': 'transparent', a: 'accent', i: 'ink', m: 'muted' };
const CODE: Record<string, number> = { accent: 1, ink: 3, muted: 4 };
const icon = (rows: readonly string[]): Icon => ({ rows, legend: CANON });
const EMPTY24 = Array.from({ length: 24 }, () => '.'.repeat(24));
/** A 24×24 with one 2×2 block (the top-left) set to `block` read row-major. */
const block = (b: string): Icon => icon([b.slice(0, 2) + '.'.repeat(22), b.slice(2, 4) + '.'.repeat(22), ...EMPTY24.slice(2)]);

test('D331: the icon draws 12 cells by 6 rows in the sprite\'s space, and 24 by 12 as authored', () => {
  const full = icon(Array.from({ length: 24 }, () => 'i'.repeat(24)));
  const small = iconSprite(full);
  assert.equal(small.rows.length, 6);
  for (const row of small.rows) assert.equal(row, '█'.repeat(12));
  const big = iconSprite(full, 24);
  assert.equal(big.rows.length, 12);
  for (const row of big.rows) assert.equal(row, '█'.repeat(24));
});

test('D332: each 2×2 block takes its most frequent role; a tie goes to a role, and between roles to the later of a, i, m', () => {
  const role = (b: string) => iconSmall(block(b))[0]?.[0] ?? null;
  assert.equal(role('aaa.'), 'accent', 'majority');
  assert.equal(role('a...'), null, 'empty majority');
  assert.equal(role('aa..'), 'accent', 'a tie with empty goes to the role');
  assert.equal(role('aamm'), 'muted', 'muted over accent');
  assert.equal(role('iimm'), 'muted', 'muted over ink');
  assert.equal(role('aaii'), 'ink', 'ink over accent');
  assert.equal(role('ai..'), null, 'two empty of four is the majority');
  assert.equal(role('aim.'), 'muted', 'a four-way tie: the latest role');
});

test('D332: the 12×12 equals the engine\'s occ over random icons, through a legend that renames the characters', () => {
  // mulberry32: 32-bit integer arithmetic throughout, so the stream does not lose precision and cycle early, as a
  // float LCG past 2^53 did (run #52, ~10k draws).
  let seed = 7;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chars = ['.', 'a', 'i', 'm'];
  const renamed = { '.': '.', a: 'q', i: 'w', m: 'e' } as const;
  for (let n = 0; n < 300; n += 1) {
    // Sparse and dense icons both, so empty-majority blocks and role ties are both met.
    const fill = next();
    const rows = Array.from({ length: 24 }, () => Array.from({ length: 24 }, () => (next() < fill ? (chars[1 + Math.floor(next() * 3)] as string) : '.')).join(''));
    const want = occ(rows);
    const got = iconSmall(icon(rows)).flat().map((r) => (r === null ? 0 : (CODE[r] as number)));
    assert.deepEqual(got, want, `icon ${n}`);
    // The pane reads roles through the theme's legend, so other characters for the same roles draw the same.
    const other = rows.map((r) => Array.from(r).map((c) => renamed[c as keyof typeof renamed]).join(''));
    assert.deepEqual(iconSmall({ rows: other, legend: { '.': 'transparent', q: 'accent', w: 'ink', e: 'muted' } }), iconSmall(icon(rows)));
  }
});

test('the icon keeps to the emblem\'s rules: alert, unmapped and transparent characters are empty, a malformed icon loses pixels', () => {
  const rows = Array.from({ length: 24 }, () => 'x'.repeat(24));
  assert.equal(iconSprite({ rows, legend: { '.': 'transparent', x: 'alert' } }).rows.join(''), ' '.repeat(72), 'alert is the error body only (D161)');
  assert.equal(iconSprite({ rows, legend: { '.': 'transparent' } }).rows.join(''), ' '.repeat(72));
  const big = Array.from({ length: 30 }, () => 'a'.repeat(30));
  assert.deepEqual(iconSprite(icon(big), 24).rows, Array.from({ length: 12 }, () => '█'.repeat(24)));
  assert.equal(iconSprite(icon(['a'])).rows.join(''), ' '.repeat(72), 'one pixel of four is not a majority');
  assert.equal(iconSprite(icon([])).rows.length, 6);
});
