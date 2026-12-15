// Security review run #48, F11: the fence regex is quadratic on a body of unclosed openers (256 KB took 1.56 s),
// and it ran on model-written text in a hook (the in-session pane) and in the follower. `lastFence` finds what the
// regex finds, in linear time. This file holds the two equal over fuzzed bodies built from the fence's own pieces,
// and holds the time down on the body that made the regex quadratic.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockOf, FENCE, lastFence } from '../src/findings.js';

/** What the regex itself finds: the specification. */
const byRegex = (body: string): string | undefined => [...body.matchAll(FENCE)].at(-1)?.[1];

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

const PIECES = ['```', '```json', '`', '``', 'json', '\n', '\n\n', ' ', '\t', '\r\n', ' ', 'x', '{"a":1}', 'text ', '\n```', '````'];

test('lastFence finds what the fence regex finds, over 20,000 bodies built from its own pieces', () => {
  for (let seed = 1; seed <= 20_000; seed += 1) {
    const next = rng(seed);
    const length = Math.floor(next() * 24);
    let body = '';
    for (let n = 0; n < length; n += 1) body += PIECES[Math.floor(next() * PIECES.length)];
    assert.equal(lastFence(body), byRegex(body), `seed ${seed}: ${JSON.stringify(body)}`);
  }
});

test('the regex\'s backtracking cases: a closer inside the opener\'s whitespace, json, four backticks, none', () => {
  const cases = ['```\n\n```', '```json\n{"a":1}\n```', '```jsonx\n1\n```', '````\n1\n```', '```\n1\n```\n```\n2\n```', '```  \n \n1\n```', '```\n1', 'no fence', ''];
  for (const body of cases) assert.equal(lastFence(body), byRegex(body), JSON.stringify(body));
  // Not vacuous: most of these do match.
  assert.equal(lastFence('```\n1\n```\n```\n2\n```'), '2');
});

test('a body of unclosed openers is read in linear time (the regex took 1.56 s on 256 KB)', () => {
  const body = '```\nx'.repeat((256 * 1024) / 5);
  const start = performance.now();
  assert.equal(blockOf(body), undefined);
  const ms = performance.now() - start;
  assert.ok(ms < 100, `${ms.toFixed(1)} ms`);
});
