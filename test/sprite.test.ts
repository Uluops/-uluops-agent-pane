import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cells } from '../src/cells.js';
import { bodyRole, sprite, type Emblem } from '../src/sprite.js';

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
