// Which block of a report is its JSON block (spec §5.2.4; decided 2026-12-22, uluops-scripts-remediation
// decision 7). The last fenced span that parses as a JSON object, searched from the last fence back, so a code
// sample before the JSON doesn't unpair the fences. It runs on model-written text in a hook (the in-session
// pane) and in the follower, so only the last `FENCE_CAP` fences are searched and only spans that open with `{`
// are parsed (security review run #48, F11: the reader before this one was made linear for the same reason).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf } from '../src/findings.js';

const BLOCK = '```json\n{"a":1}\n```';
const found = { a: 1 };

test('a sample tagged with another language before the JSON leaves the JSON read', () => {
  assert.deepEqual(blockOf(`The query:\n\`\`\`sql\nSELECT 1;\n\`\`\`\n\nThe result:\n${BLOCK}\n`), found);
});

test('an indented sample before the JSON leaves the JSON read', () => {
  assert.deepEqual(blockOf(`1. Run:\n   \`\`\`\n   npm test\n   \`\`\`\n\nThe result:\n${BLOCK}\n`), found);
});

test('a fence inside a JSON string is stepped over, not paired', () => {
  assert.deepEqual(blockOf('```json\n{"code":"```sql\\nSELECT 1;\\n```"}\n```'), { code: '```sql\nSELECT 1;\n```' });
  assert.deepEqual(blockOf('```json\n{"code":"```"}\n```'), { code: '```' });
});

test('the json tag is read in any case', () => {
  assert.deepEqual(blockOf('```JSON\n{"a":1}\n```'), found);
  assert.deepEqual(blockOf('```Json {"a":1}```'), found);
});

test('only an object is a block: a later array, number or string is passed over', () => {
  for (const later of ['[1]', '7', '"x"', 'null']) assert.deepEqual(blockOf(`${BLOCK}\n\`\`\`json\n${later}\n\`\`\``), found, later);
});

test('the last object wins over an earlier one', () => {
  assert.deepEqual(blockOf(`${BLOCK}\nthen\n\`\`\`json\n{"b":2}\n\`\`\``), { b: 2 });
});

test('the last 32 fences are searched, and no more', () => {
  // The block's own two fences and 30 after it: its opener is the 32nd from the end. One more puts it past.
  assert.deepEqual(blockOf(`${BLOCK}\n${'```\n'.repeat(30)}`), found);
  assert.equal(blockOf(`${BLOCK}\n${'```\n'.repeat(31)}`), undefined);
});

/** What the rule finds with no cap and no `{` check, by trying every pair: the specification for a short body. */
function byEveryPair(body: string): unknown {
  const fences: number[] = [];
  for (let at = body.indexOf('```'); at !== -1; at = body.indexOf('```', at + 3)) fences.push(at);
  for (let i = fences.length - 1; i >= 0; i -= 1) {
    let start = (fences[i] as number) + 3;
    if (body.slice(start, start + 4).toLowerCase() === 'json') start += 4;
    for (let j = i + 1; j < fences.length; j += 1) {
      try {
        const value = JSON.parse(body.slice(start, fences[j])) as unknown;
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value;
      } catch {
        // Not this closer.
      }
    }
  }
  return undefined;
}

/** A small deterministic generator (mulberry32), so a failing body can be named by its seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = ['```', '```json', '```JSON', '```sql', '`', 'json', '\n', ' ', '\t', '\r\n', '\u00a0', '{', '}', '"', ':', '[1]', '{"a":1}', '{"b":2}', 'x'];

test('it finds what trying every pair of fences finds, over 20,000 bodies built from the pieces', () => {
  let blocks = 0;
  for (let seed = 1; seed <= 20_000; seed += 1) {
    const next = rng(seed);
    const length = Math.floor(next() * 24);
    let body = '';
    for (let n = 0; n < length; n += 1) body += PIECES[Math.floor(next() * PIECES.length)];
    const want = byEveryPair(body);
    if (want !== undefined) blocks += 1;
    assert.deepEqual(blockOf(body), want, `seed ${seed}: ${JSON.stringify(body)}`);
  }
  // Not vacuous: many of the bodies hold a block.
  assert.ok(blocks > 1_000, `${blocks} bodies held a block`);
});

test('a hostile body is read in linear time', () => {
  // Each body small first: with the cap gone the search is quadratic, and the small one fails in seconds where
  // the large one would run for hours. A synchronous loop can't be timed out from inside the same thread.
  const hostile: [string, string][] = [
    ['unclosed openers', '```\nx'],
    ['openers of objects that never close', '```\n{"a":1,\n'],
    ['openers of objects and 4,000 spaces', `\`\`\`\n{${' '.repeat(4000)}`],
  ];
  for (const [name, piece] of hostile) {
    for (const bytes of [8 * 1024, 256 * 1024]) {
      const body = piece.repeat(Math.ceil(bytes / piece.length));
      let ms = Infinity; // The best of up to eight: a busy machine only ever adds time.
      for (let round = 0; round < 8 && ms >= 100; round += 1) {
        const start = performance.now();
        assert.equal(blockOf(body), undefined, name);
        ms = Math.min(ms, performance.now() - start);
        if (ms > 2000) break; // Quadratic, not busy.
      }
      assert.ok(ms < 100, `${name}, ${body.length} chars: ${ms.toFixed(1)} ms`);
    }
  }
});
