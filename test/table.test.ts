import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { cells } from '@uluops/agent-pane-theme/width';
import { layoutBody, share, split } from '../src/table.js';

// D176 (Alex 2026-11-13): a report's pipe tables laid out to the pane, from the three he showed.
const inventory = [
  '| Agent | Type | Decision | Score | Focus |',
  '|---|---|---|---|---|',
  '| pre-implementation-architect | validator | REVISE | 78/80 | buildability, V-checks, key guard, signatures |',
  '| docs-validator | validator | DOCUMENTED | 83/75 | README, CHANGELOG, JSDoc, exports |',
  '| security-analyst | analyst | CONDITIONAL | 97 | body size, CWE-117, stamp deserialization, attribution |',
];
const counts = ['| Category | Count | Highest |', '|---|---:|:---:|', '| Environmental (ENV) | 3 | 8 |', '| Dependency (DEP) | 15 | 9 |'];
const verdicts = [
  '| Claim | Verdict | Evidence |',
  '|---|---|---|',
  '| A1: `submitResults` passes no `resolvedDefinition` | CONFIRMED | `UluOpsClient.ts:596-601`: the signature is `(project, workflowType, result)` and nothing else sets it |',
  '| A2: extraction runs only under one guard | CONFIRMED | `SubmissionClient.ts:690` guards both branches, and nothing warns |',
];

test('a row splits on its pipes, keeping an escaped pipe and one inside code in its cell', () => {
  assert.deepEqual(split('| a | b |'), ['a', 'b']);
  assert.deepEqual(split('a | b'), ['a', 'b'], 'the outer pipes are optional');
  assert.deepEqual(split('| a \\| b | c |'), ['a | b', 'c']);
  assert.deepEqual(split('| `x | y` | c |'), ['`x | y`', 'c']);
  assert.deepEqual(split('| ``a ` | b`` | c |'), ['``a ` | b``', 'c'], 'a span closes on a run of its own length');
  assert.deepEqual(split('| a | |'), ['a', ''], 'an empty cell is a cell');
  assert.equal(split('| `open | c |'), undefined, 'a code span left open is no row');
  assert.equal(split('no pipe here'), undefined);
});

test('a table that fits is padded into columns under a rule, aligned as its delimiter says', () => {
  assert.deepEqual(layoutBody(counts, 80), [
    'Category             Count  Highest',
    '───────────────────  ─────  ───────',
    'Environmental (ENV)      3     8',
    'Dependency (DEP)        15     9',
  ]);
  const out = layoutBody(inventory, 120);
  assert.equal(out.length, 5, 'no row wraps, so no blank lines between them');
  assert.equal(out[2], 'pre-implementation-architect  validator  REVISE       78/80  buildability, V-checks, key guard, signatures');
});

test('a table too wide wraps its widest columns inside themselves, the narrow ones whole', () => {
  const out = layoutBody(inventory, 90);
  assert.deepEqual(out.slice(0, 4), [
    'Agent                         Type       Decision     Score  Focus',
    '────────────────────────────  ─────────  ───────────  ─────  ─────────────────────────────',
    'pre-implementation-architect  validator  REVISE       78/80  buildability, V-checks, key',
    '                                                             guard, signatures',
  ]);
  assert.equal(out[4], '', 'a blank line between rows once any cell wraps');
  for (const line of out) assert.ok(cells(line) <= 90, line);
});

test('columns too narrow to read, or narrower than a word in them, become a record per row', () => {
  assert.deepEqual(layoutBody(inventory, 60).slice(0, 7), [
    'pre-implementation-architect',
    '  Type      validator',
    '  Decision  REVISE',
    '  Score     78/80',
    '  Focus     buildability, V-checks, key guard, signatures',
    '',
    'docs-validator',
  ]);
  // At 60 a share gives 23 cells a wide column, enough to read, but `UluOpsClient.ts:596-601`: is 26, and a
  // column that narrow would cut it in two: records. At 100 every column holds its longest word.
  assert.ok(share([51, 9, 100], 56) !== undefined, 'the share alone would allow columns');
  assert.ok(layoutBody(verdicts, 60)[0]?.startsWith('A1: '), layoutBody(verdicts, 60).join('\n'));
  assert.ok(layoutBody(verdicts, 100)[0]?.startsWith('Claim'), layoutBody(verdicts, 100).join('\n'));
});

test('a record puts a long field name over its value rather than beside it', () => {
  const long = ['| Item | A field name longer than sixteen |', '|---|---|', '| one | its value |'];
  assert.deepEqual(layoutBody(long, 20), ['one', '  A field name', '  longer than', '  sixteen', '    its value']);
  const value = 'v'.repeat(18) + ' ' + 'w'.repeat(21);
  const wide = ['| Item | A field name longer than sixteen | B | C |', '|---|---|---|---|', `| one | ${value} | ${value} | ${value} |`];
  const records = layoutBody(wide, 55);
  assert.deepEqual(records.slice(0, 3), ['one', '  A field name longer than sixteen', `    ${value}`], 'over its value, though the pane has room beside it');
  const short = ['| Item | Short | Other |', '|---|---|---|', '| one | a value of some thirty cells | and another one here |'];
  assert.deepEqual(layoutBody(short, 30), ['one', '  Short  a value of some', '         thirty cells', '  Other  and another one here'], 'a short name sits beside');
});

test('anything not plainly a table prints as written', () => {
  const extra = ['| a | b |', '|---|---|', '| 1 | 2 | 3 |'];
  assert.deepEqual(layoutBody(extra, 80), extra, 'a cell with nowhere to go: the whole table as written');
  const mismatch = ['| a | b |', '|---|---|---|', '| 1 | 2 |'];
  assert.deepEqual(layoutBody(mismatch, 80), mismatch);
  const single = ['| a |', '|---|', '| 1 |'];
  assert.deepEqual(layoutBody(single, 80), single, 'one column is a list, not a table');
  const fenced = ['```', ...counts, '```'];
  assert.deepEqual(layoutBody(fenced, 80), fenced, 'a table inside a code fence is code');
  assert.deepEqual(layoutBody(['```', 'x', '```', ...counts], 80).slice(3, 5), ['Category             Count  Highest', '───────────────────  ─────  ───────'], 'and one after the fence closes is a table');
  assert.deepEqual(layoutBody(['---', 'text'], 80), ['---', 'text'], 'a rule is not a delimiter');
});

test('a short row is padded, and a table ends at a blank line or a line with no pipe', () => {
  const out = layoutBody(['| a | b |', '|---|---|', '| 1 |', 'after', '| c | d |'], 80);
  assert.deepEqual(out, ['a  b', '─  ─', '1', 'after', '| c | d |']);
  assert.deepEqual(layoutBody(['| a | b |', '|---|---|', '', 'text'], 80), ['a  b', '─  ─', '', 'text']);
});

test('the widest columns give way first, to a common cap, and none goes under 16 cells', () => {
  assert.deepEqual(share([10, 40, 30], 80), [10, 40, 30], 'it fits');
  assert.deepEqual(share([10, 40, 30], 60), [10, 25, 25]);
  assert.deepEqual(share([10, 40, 30], 61), [10, 26, 25], 'a cell left over goes to the first capped column');
  assert.deepEqual(share([0, 5], 6), [1, 5], 'an empty column still takes a cell');
  assert.equal(share([40, 40, 40], 45), undefined, 'a cap of 15 is under 16');
  assert.deepEqual(share([40, 40, 40], 48), [16, 16, 16]);
});

test('at any width no line overruns and no cell text is lost', () => {
  const body = [...inventory, '', ...counts, '', ...verdicts];
  const tally = (text: string) => {
    const seen = new Map<string, number>();
    for (const char of text.replace(/[\s─]/g, '')) seen.set(char, (seen.get(char) ?? 0) + 1);
    return seen;
  };
  // The first header can go (a record's title stands in for it); every row cell must survive.
  const rows = [inventory, counts, verdicts].flatMap((table) => table.slice(2)).flatMap((line) => split(line) ?? []).join('');
  for (let width = 10; width <= 220; width += 1) {
    const out = layoutBody(body, width);
    for (const line of out) assert.ok(cells(line) <= width, `${width}: ${line}`);
    const have = tally(out.join(''));
    for (const [char, count] of tally(rows)) assert.ok((have.get(char) ?? 0) >= count, `${width}: lost ${char}`);
  }
});

test('ship run #58: a table past 64 columns, or past what a report\'s tables may add, prints as written, and a refused one is written whole', () => {
  const row = (n: number) => Array.from({ length: n }, () => 'a').join('|');
  const rule = (n: number) => Array.from({ length: n }, () => '-').join('|');
  assert.notDeepEqual(layoutBody([row(64), rule(64), row(64)], 1000), [row(64), rule(64), row(64)]);
  assert.deepEqual(layoutBody([row(65), rule(65), row(65)], 1000), [row(65), rule(65), row(65)]);
  const long = (rows: number) => ['a|b', '-|-', ...Array<string>(rows).fill('1|2')];
  assert.equal(layoutBody(long(33_332), 80)[0], 'a  b', 'its rows, heading and all, times a heading of 3 characters: 99,999');
  assert.equal(layoutBody(long(33_333), 80)[0], 'a|b');
  const nested = ['a|b', '-|-', 'a|b', '-|-', 'a|b|c'];
  assert.deepEqual(layoutBody(nested, 80), nested, 'no part of a refused table is a table');
  assert.deepEqual(layoutBody([...nested, '', 'a|b', '-|-'], 80).slice(-2), ['a  b', '─  ─'], 'the next one is');
});

test('ship run #58: no 1 MiB report holds the pane: each shape that froze it lays out in seconds (control: minutes)', () => {
  // In a child: a timer can't stop a synchronous loop, so only killing the process ends a hang.
  const table = new URL('../src/table.js', import.meta.url).href;
  const SIZE = 1024 * 1024;
  const shapes: Readonly<Record<string, string>> = {
    'repeated heads, the last row too wide': `[...Array.from({ length: ${SIZE / 8} }, () => ['a|b', '-|-']).flat(), 'a|b|c']`,
    'a long line of spaces under a head': `['a|b', ' '.repeat(${SIZE}) + 'x']`,
    'thousands of columns': `['a|'.repeat(${SIZE / 4}), '-|'.repeat(${SIZE / 4})]`,
    'one long cell': `['a|b', '-|-', 'x'.repeat(${SIZE}) + '|y']`,
    'one cell of many words': `['a|b', '-|-', 'x '.repeat(${SIZE / 2}) + '|y']`,
    'many rows': `['a|b', '-|-', ...Array(${SIZE / 4}).fill('1|2')]`,
  };
  for (const [name, lines] of Object.entries(shapes)) {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { layoutBody } from ${JSON.stringify(table)}; const lines = ${lines}; const t = performance.now(); layoutBody(lines, 80); process.stdout.write(String(Math.round(performance.now() - t)));`], { encoding: 'utf8', timeout: 10_000, killSignal: 'SIGKILL' });
    assert.equal(r.status, 0, `${name}: ${r.signal ?? r.stderr.slice(0, 300)}`);
  }
});

test('run #61: a 1 MiB word wraps at any width (control: its pieces as one call\'s arguments, a RangeError)', () => {
  assert.equal(layoutBody(['x'.repeat(1024 * 1024)], 4).join('').length, 1024 * 1024);
});

test('run #62: what a report\'s tables add is bounded over the whole report, however it is split up (control: a limit on each table)', () => {
  const MIB = 1024 * 1024;
  const table = (head: string, rule: string, row: string, rows: number) => [head, rule, ...Array<string>(rows).fill(row), ''];
  const many = (one: readonly string[]) => Array.from({ length: Math.floor(MIB / one.join('\n').length) }, () => one).flat();
  const shapes: Readonly<Record<string, readonly string[]>> = {
    'many tables of short rows, each padded to 64 columns': many(table('|' + 'h|'.repeat(64), '|' + '--|'.repeat(64), '|a', 310)),
    'a long heading, repeated by each record': table(`a|${'h'.repeat(5000)}`, '-|-', '1|2', Math.floor(MIB / 5)),
    'many tables with long headings': many(table(`a|${'h'.repeat(5000)}`, '-|-', '1|2', 19)),
  };
  for (const [name, lines] of Object.entries(shapes)) {
    // As written each line is one row or its own length over the width; the tables may add `MAX_REPEATED` to that.
    const written = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 60)), 0);
    const drawn = layoutBody(lines, 80).length;
    assert.ok(drawn <= written + 100_000, `${name}: ${drawn} lines from ${written}`);
  }
  // A table refused for what is left costs nothing, so a smaller one after it is still laid out.
  const small = ['a|b', '-|-', '1|2'];
  const refused = table('a|b', '-|-', '1|2', 40_000);
  assert.deepEqual(layoutBody([...refused, ...small], 80).slice(-3), ['a  b', '─  ─', '1  2']);
  // Two that fit alone and not together: the second prints as written.
  const half = table('a|b', '-|-', '1|2', 20_000);
  const both = layoutBody([...half, ...half], 80);
  assert.deepEqual([both[0], both[20_003]], ['a  b', 'a|b']);
});

test('run #64: a table with a heading and no rows prints its heading at every width', () => {
  const lines = ['| Critical findings outstanding | none_at_all_whatsoever_here |', '|---|---|'];
  // Control, records of no rows: nothing at all.
  assert.deepEqual(layoutBody(lines, 40), ['Critical findings outstanding', 'none_at_all_whatsoever_here']);
  assert.equal(layoutBody(lines, 80)[0], 'Critical findings outstanding  none_at_all_whatsoever_here');
});

test('no word of a table is lost at any width, but the name over a record\'s title', () => {
  let seed = 7;
  const pick = (most: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % most;
  };
  for (let n = 0; n < 400; n += 1) {
    let made = 0;
    const cell = () => Array.from({ length: pick(5) }, () => `w${n}x${(made += 1)}${'y'.repeat(pick(8))}`).join(' ');
    const width = 2 + pick(5);
    const head = Array.from({ length: width }, cell);
    const rows = Array.from({ length: pick(4) }, () => Array.from({ length: 1 + pick(width) }, cell));
    const line = (row: readonly string[]) => `| ${row.join(' | ')} |`;
    const lines = [line(head), line(head.map(() => '---')), ...rows.map(line)];
    for (const cols of [20, 34, 60, 120]) {
      const drawn = new Set(layoutBody(lines, cols).join(' ').split(/\s+/));
      const title = new Set((head[0] as string).split(' '));
      const lost = [...head, ...rows.flat()].flatMap((text) => text.split(' ')).filter((word) => word !== '' && !drawn.has(word));
      assert.deepEqual(rows.length === 0 ? lost : lost.filter((word) => !title.has(word)), [], `${cols} columns: ${lines.join('\n')}`);
    }
  }
});

test('run #65: a table that costs exactly what is left is laid out', () => {
  const table = (rows: number) => ['a|bb', '-|--', ...Array<string>(rows).fill('1|2')];
  assert.equal(layoutBody(table(24_999), 80)[0], 'a  bb', '25,000 rows with its heading, times 4 characters');
  assert.equal(layoutBody(table(25_000), 80)[0], 'a|bb');
});
