// The report reader (spec §5.2.5, §7.1), the body cleaner (§7.4) and prose wrapping.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { wrap } from '../src/cells.js';
import { locatorPath, measure, readBody } from '../src/report.js';
import { READ_BUDGET } from '../src/tail.js';
import { BODY_CAP, cleanBody } from '../src/sanitize.js';

const dir = realpathSync(tempDir('agent-pane-report-'));
let n = 0;
const at = (s: number) => new Date(Date.UTC(2026, 10, 8, 0, 0, s)).toISOString();
const assistant = (s: number, ...content: object[]) => ({ type: 'assistant', timestamp: at(s), message: { content } });
const user = (s: number, content: unknown) => ({ type: 'user', timestamp: at(s), message: { content } });
const text = (t: string) => ({ type: 'text', text: t });
const handback = (message: unknown) => ({ type: 'tool_use', id: 'h', name: 'SubagentHandback', input: { message } });
function transcript(lines: (object | string)[]): string {
  n += 1;
  const path = join(dir, `t${n}.jsonl`);
  writeFileSync(path, lines.map((l) => `${typeof l === 'string' ? l : JSON.stringify(l)}\n`).join(''));
  return path;
}
const body = (path: string) => {
  const read = readBody(path);
  assert.ok(read.ok, JSON.stringify(read));
  return read.body;
};

test('given a source, the body is that source\'s text or none, never another\'s (recorder spec §6.6)', () => {
  const all = transcript([assistant(1, text('a final word')), user(2, 'a tool said this'), assistant(3, handback('the report'))]);
  const asked = (path: string, source: 'handback' | 'final_text' | 'transcript_tail') => readBody(path, source);
  assert.deepEqual(asked(all, 'handback'), { ok: true, body: { source: 'handback', text: 'the report', lastMs: Date.parse(at(3)) } });
  assert.deepEqual(asked(all, 'final_text'), { ok: true, body: { source: 'final_text', text: 'a final word', lastMs: Date.parse(at(3)) } });
  const tail = asked(all, 'transcript_tail');
  assert.ok(tail.ok && tail.body.source === 'transcript_tail' && tail.body.text.includes('a tool said this'), JSON.stringify(tail));
  // A fact naming a handback over a transcript with none: no final text in its place.
  const noHandback = transcript([assistant(1, text('only a final text'))]);
  assert.deepEqual(asked(noHandback, 'handback'), { ok: false, reason: 'source not found' });
  assert.equal(body(noHandback).source, 'final_text', 'with no source asked for, it chooses as before');
  // A transcript with nothing readable: `changed_shape` with no source asked for, `source not found` with one.
  const empty = transcript([{ type: 'summary' }]);
  assert.deepEqual(readBody(empty), { ok: false, reason: 'changed_shape' });
  assert.deepEqual(asked(empty, 'transcript_tail'), { ok: false, reason: 'source not found' });
  // A file that can't be opened is gone, whatever was asked for.
  assert.deepEqual(asked(join(dir, 'nowhere.jsonl'), 'handback'), { ok: false, reason: 'gone' });
});

test('the handback’s message comes first, the last one if there are several', () => {
  const path = transcript([assistant(1, text('thinking aloud')), assistant(2, handback('first')), assistant(3, text('after')), assistant(4, handback('the report'))]);
  assert.deepEqual(body(path), { source: 'handback', text: 'the report', lastMs: Date.parse(at(4)) });
});

test('run #68: a transcript longer than one read is read to its end, a step at a time', () => {
  const pad = 'x'.repeat(200 * 1024);
  const many = Array.from({ length: Math.ceil((2.5 * READ_BUDGET) / pad.length) }, (_, k) => user(1, `${k} ${pad}`));
  const path = transcript([assistant(0, handback('an early one')), ...many, assistant(50, handback('the last word'))]);
  assert.deepEqual(body(path), { source: 'handback', text: 'the last word', lastMs: Date.parse(at(50)) });
});

test('with no handback, the final assistant text; a handback with no string message is none', () => {
  const path = transcript([assistant(1, text('early')), assistant(2, handback({ not: 'text' }), handback('')), user(3, 'a prompt'), assistant(4, text('the end'), text(''))]);
  assert.deepEqual(body(path), { source: 'final_text', text: 'the end', lastMs: Date.parse(at(4)) });
});

test('with neither, the tail: the last twenty texts, tool results included, each cut, labelled as a tail', () => {
  const results = Array.from({ length: 25 }, (_, k) => user(k + 1, [{ type: 'tool_result', content: k % 2 ? `result ${k}` : [{ type: 'text', text: `part ${k}` }] }]));
  const long = user(30, [{ type: 'tool_result', content: 'x'.repeat(5000) }]);
  const read = body(transcript([assistant(0, { type: 'tool_use', id: 't', name: 'Read', input: {} }), ...results, long]));
  assert.equal(read.source, 'transcript_tail');
  const parts = read.text.split('\n\n');
  assert.equal(parts.length, 20);
  assert.equal(parts[0], 'part 6', 'the oldest kept is the seventh of 26');
  assert.equal(parts.at(-1), `${'x'.repeat(2000)}…`);
  assert.equal(read.lastMs, Date.parse(at(30)));
});

test('a file that can’t be opened is gone; one with nothing to read changed shape', () => {
  assert.deepEqual(readBody(join(dir, 'missing.jsonl')), { ok: false, reason: 'gone' });
  const target = transcript([assistant(1, handback('x'))]);
  const link = join(dir, 'link.jsonl');
  symlinkSync(target, link);
  assert.deepEqual(readBody(link), { ok: false, reason: 'gone' }, 'a symlinked file is refused (D98)');
  mkdirSync(join(dir, 'a-dir.jsonl'));
  assert.deepEqual(readBody(join(dir, 'a-dir.jsonl')), { ok: false, reason: 'gone' });
  assert.deepEqual(readBody(transcript(['not json', '{"type":"system"}', '[1,2]', assistant(1)])), { ok: false, reason: 'changed_shape' });
});

test('a half-written last line isn’t read, and a broken line doesn’t stop the read', () => {
  const path = transcript([assistant(1, handback('whole')), '{"type":"assistant"', assistant(2, text('after the break'))]);
  writeFileSync(path, `${JSON.stringify(assistant(3, handback('half')))}`, { flag: 'a' });
  assert.equal(body(path).text, 'whole');
});

test('a locator resolves under the bound session only, and is never a path', () => {
  const sid = 'aaaaaaaa-0000-4000-8000-000000000001';
  assert.equal(locatorPath('/s/f', sid, `${sid}/a16c5fbf1e4addb06`), '/s/f/subagents/agent-a16c5fbf1e4addb06.jsonl');
  for (const bad of [`${sid}/a16c5fbf1e4addb06/x`, `${sid}/a16c5fbf1e4addb06/`, `bbbbbbbb-0000-4000-8000-000000000001/a16c5fbf1e4addb06`, `${sid}/../../etc`, `${sid}/a/b`, `${sid}/short`, `${sid}/`, sid, `${sid}/a16c5fbf.jsonl`, '']) {
    assert.equal(locatorPath('/s/f', sid, bad), undefined, bad);
  }
});

test('measure: bytes and sha256 of the body as read', () => {
  const t = 'résumé ✓';
  assert.deepEqual(measure(t), { bytes: Buffer.byteLength(t), sha256: createHash('sha256').update(t).digest('hex') });
  assert.equal(measure(t).bytes, 12);
});

test('cleanBody: lines kept, tabs spaced, every control and escape replaced', () => {
  assert.deepEqual(cleanBody('one\r\ntwo\n\tthree'), ['one', 'two', '  three']);
  const hostile = cleanBody('a\u001b]8;;http://x\u0007link\u001b]8;;\u0007 \u001b[2J\u009b31m\u202eevil\u200b');
  assert.equal(hostile.length, 1);
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u202e\u200b]/u.test(hostile[0] as string), JSON.stringify(hostile));
});

test('cleanBody: past the cap the body is cut, and a last line says so', () => {
  const big = `${'a'.repeat(BODY_CAP)}\nhidden`;
  const lines = cleanBody(big);
  assert.equal(lines.length, 2);
  assert.equal(lines.at(-1), `— truncated: ${BODY_CAP} of ${BODY_CAP + 7} B shown —`);
  assert.ok(!lines.join('').includes('hidden'));
  assert.deepEqual(cleanBody('é'.repeat(3), 3), ['é�', '— truncated: 3 of 6 B shown —'], 'a cut through a character shows as a replacement');
  assert.deepEqual(cleanBody('short', 5), ['short']);
});

test('wrap: lines of at most the width, broken at spaces, indent kept, long words split', () => {
  assert.deepEqual(wrap('the quick brown fox jumps', 10), ['the quick', 'brown fox', 'jumps']);
  assert.deepEqual(wrap('', 10), ['']);
  assert.deepEqual(wrap('   ', 10), ['']);
  assert.deepEqual(wrap('  - one two three four', 10), ['  - one', '  two', '  three', '  four']);
  assert.deepEqual(wrap('abcdefghijkl', 5), ['abcde', 'fghij', 'kl']);
  assert.deepEqual(wrap('検証検証検証', 5), ['検証', '検証', '検証'], 'cells, not characters');
  assert.deepEqual(wrap('      deep', 8), ['deep'], 'an indent over half the width is dropped');
  assert.deepEqual(wrap('x', 0), []);
  // A word longer than any line starts where it stands, not on a line of its own, so a list item keeps its mark.
  assert.deepEqual(wrap('- /a/very/long/path/name.ts', 10), ['- /a/very/', 'long/path/', 'name.ts']);
  assert.deepEqual(wrap('see abcdefghijkl', 8), ['see abcd', 'efghijkl']);
  assert.deepEqual(wrap('ab abcdefghij', 4), ['ab a', 'bcde', 'fghi', 'j'], 'one cell left on the line still takes a piece');
  assert.deepEqual(wrap('ab 検証検証検', 4), ['ab', '検証', '検証', '検'], 'a wide character never lands in one free cell, and none is lost');
  for (const width of [1, 3, 7, 20]) for (const line of wrap('a bb ccc dddd 検証 eeeee', width)) assert.ok(cells(line) <= width, `${width}: ${line}`);
});
