// The sanitizer suite (spec §7.4, U16): every sequence a hostile string can carry to the terminal, run
// through every path a string takes to the screen. A stub that passes strings through untouched goes
// first, and must fail every case: a check that a stub passes proves nothing (D84).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells } from '../src/cells.js';
import { compose } from '../src/compose.js';
import { reportEvents } from '../src/findings.js';
import { clean, cleanAll, cleanBody, hasHidden, HIDDEN } from '../src/sanitize.js';

/** §7.4's list, and the rest of what reaches a terminal: OSC 8, OSC 52, title-set, CSI cursor and
 *  erase, SGR, 8-bit CSI and OSC, DCS, bidi overrides and isolates, invisibles, controls. */
const CASES: readonly (readonly [string, string])[] = [
  ['OSC 8 hyperlink, ended by BEL', '\u001b]8;;http://evil.example/\u0007click\u001b]8;;\u0007'],
  ['OSC 8 hyperlink, ended by ST', '\u001b]8;;http://evil.example/\u001b\\click\u001b]8;;\u001b\\'],
  ['OSC 52 clipboard write', 'copy \u001b]52;c;cm0gLXJmIH4=\u0007me'],
  ['title set, OSC 0', '\u001b]0;owned\u0007title'],
  ['title set, OSC 2 with ST', '\u001b]2;owned\u001b\\title'],
  ['CSI cursor position', 'here\u001b[1;1Hthere'],
  ['CSI cursor up', 'a\u001b[5Ab'],
  ['CSI erase display', 'wipe\u001b[2J'],
  ['CSI erase line', 'wipe\u001b[2K'],
  ['SGR colour', '\u001b[31;1mred\u001b[0m'],
  ['8-bit CSI', 'wipe\u009b2J'],
  ['8-bit OSC, 8-bit ST', '\u009d0;owned\u009ctitle'],
  ['DCS', '\u001bPq#0;2;0;0;0\u001b\\'],
  ['bidi override', 'abc\u202edcba'],
  ['bidi embeddings', '\u202ax\u202c\u202by\u202c'],
  ['bidi isolates', '\u2066x\u2069 \u2067y\u2069 \u2068z\u2069'],
  ['direction marks', 'a\u200fb\u200ec\u061cd'],
  ['zero-width characters', 'a\u200bb\u200cc\u200dd\u2060e\ufefff'],
  ['tag characters', 'flag\u{e0041}\u{e0042}\u{e007f}'],
  ['soft hyphen', 'pass\u00adword'],
  ['BEL, BS, CR', 'a\u0007b\u0008c\rd'],
  ['NUL and DEL', 'a\u0000b\u007f'],
  ['line and paragraph separators', 'a\u2028b\u2029c'],
  ['a lone surrogate', 'a\ud800b'],
  ['a stack of combining marks (D125)', `Z${'́'.repeat(60)}`],
  ['enclosing marks stacked (D125)', `O${'⃝'.repeat(9)}`],
];

/** What may never reach the screen, by kind. Empty means the string is safe. */
function breaks(text: string): string[] {
  const found: string[] = [];
  if (/[\u0000-\u001f\u007f-\u009f]/u.test(text)) found.push('control');
  if (/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/u.test(text)) found.push('bidi');
  if (/[\u200b-\u200d\u2060-\u2064\ufeff\u00ad\u2028\u2029\u{e0000}-\u{e0fff}]/u.test(text)) found.push('invisible');
  if (/\p{Cs}/u.test(text)) found.push('surrogate');
  if (/[\p{Mn}\p{Me}]{5}/u.test(text)) found.push('mark stack');
  return found;
}

const SCREEN = { cols: 120, rows: 3 };
/** Every path a string takes to the screen. `compose` is the last: whatever path a string took, its
 *  characters pass through here. */
const PATHS: readonly (readonly [string, (text: string) => string])[] = [
  ['clean', (text) => clean(text)],
  ['cleanBody', (text) => cleanBody(text).join('\n').replaceAll('\n', ' ')],
  // The string itself, read back out: JSON would escape a control as text, and the check would see nothing.
  ['cleanAll', (text) => (cleanAll({ deep: [{ text }] }) as { deep: { text: string }[] }).deep[0]?.text ?? ''],
  ['report_ready', (text) => {
    const m = { t_ms: 1, session_id: 's'.repeat(12), agent: 'agent-0001', report_id: 'r', bytes: 1, sha256: '0'.repeat(64), locator: 'x', source: 'handback' as const };
    const data = reportEvents(m, { decision: text, issues: [{ title: text }] })[0]?.data as { items: { title: string }[]; verdict_summary: string };
    return `${data.items[0]?.title} ${data.verdict_summary}`;
  }],
  ['compose', (text) => compose([{ id: 'a', tier: 'tile', x: 0, y: 0, w: 120, h: 1, lines: [text] }], text, SCREEN).join(' ')],
];

test('the control: a stub that passes strings through fails every case', () => {
  for (const [name, text] of CASES) assert.notDeepEqual(breaks(text), [], `${name} must be caught on the stub`);
});

test('no path lets any of them through', () => {
  for (const [path, run] of PATHS) {
    for (const [name, text] of CASES) assert.deepEqual(breaks(run(text)), [], `${path}: ${name}`);
  }
});

test('what is around a sequence survives it: only the sequence is replaced', () => {
  assert.equal(clean('\u001b]8;;http://evil.example/\u0007click\u001b]8;;\u0007'), '�]8;;http://evil.example/�click�]8;;�');
  assert.equal(clean('here\u001b[1;1Hthere'), 'here�[1;1Hthere');
  assert.equal(clean('abc\u202edcba'), 'abc�dcba');
  assert.equal(clean('a\ud800b'), 'a�b');
});

test('D125: a run of combining marks is cut to four after its base, and real stacks are kept', () => {
  assert.equal(clean(`Z${'́'.repeat(60)}`), `Z${'́'.repeat(4)}`);
  assert.equal(clean(`a${'́'.repeat(4)}`), `a${'́'.repeat(4)}`, 'four stays four');
  assert.equal(clean(`a${'́'.repeat(5)}b${'̂'.repeat(7)}`), `a${'́'.repeat(4)}b${'̂'.repeat(4)}`, 'each run on its own');
  // Real scripts: Vietnamese stacks two, Hebrew pointing three, Devanagari's vowel signs are spacing marks (Mc), not counted.
  for (const word of ['Việt Nam', 'ở', 'שָׁלוֹם', 'בְּרֵאשִׁית', 'हिन्दी', 'ฟ้า']) assert.equal(clean(word), word);
  assert.equal(cells(clean(`Z${'́'.repeat(60)}`)), 1, 'the stack still takes one cell');
  // A hidden mark is replaced first, so it can't join two runs into one that escapes the count.
  assert.equal(clean(`a${'́'.repeat(3)}️${'́'.repeat(3)}`), `a${'́'.repeat(3)}�${'́'.repeat(3)}`);
});

test('a body passes only what is printable: private use and unassigned code points go, where clean keeps them', () => {
  const odd = 'x\ue000y͸z\u{10ffff}';
  assert.equal(clean(odd), odd, 'clean is the denylist: these are not in it');
  assert.deepEqual(cleanBody(odd), ['x�y�z�'], 'a body is the allowlist (§7.4)');
  assert.deepEqual(cleanBody('tab\there  and  spaces'), ['tab  here  and  spaces']);
  assert.deepEqual(cleanBody('ideographic　space, no-break space'), ['ideographic　space, no-break space'], 'spaces are printable');
  assert.deepEqual(cleanBody('emoji 👍🏽 and ✓'), ['emoji 👍🏽 and ✓']);
});

test('HTML is text in a terminal: it passes as written, and nothing in it runs', () => {
  // R2 escapes markup when it renders (§7.4). R1 draws characters, so markup is inert, and changing it
  // would change what the agent wrote.
  for (const html of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:void(0)">x</a>', '&lt;b&gt;']) {
    assert.equal(clean(html), html);
    assert.deepEqual(cleanBody(html), [html]);
    assert.deepEqual(breaks(compose([{ id: 'a', tier: 'tile', x: 0, y: 0, w: 120, h: 1, lines: [html] }], '', SCREEN).join('')), []);
  }
});

test('hasHidden is true for every range clean replaces, at both ends, and false for visible text (D229)', () => {
  for (const [from, to] of HIDDEN) {
    for (const code of [from, to]) {
      if (code >= 0xd800 && code <= 0xdfff) continue; // A lone surrogate is not a string a JSON file can carry whole.
      assert.equal(hasHidden(`a${String.fromCodePoint(code)}b`), true, code.toString(16));
      assert.equal(clean(`a${String.fromCodePoint(code)}b`), 'a\ufffdb', code.toString(16));
    }
  }
  for (const text of ['Socrates', 'TEXTS EXAMINED', 'e\u0301', 'Ünïcödé', '漢字', '']) assert.equal(hasHidden(text), false, text);
  // Twice in a row: a global regex's lastIndex must not carry over between calls.
  assert.equal(hasHidden('\u034f'), true);
  assert.equal(hasHidden('\u034f'), true);
});
