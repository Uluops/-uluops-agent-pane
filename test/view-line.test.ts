import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells } from '@uluops/agent-pane-theme/width';
import { fit, fitNotice, fitTail } from '../src/cells.js';
import { viewLine, viewLineSaid, type ViewState } from '../src/view_line.js';

const view: ViewState = { session: 'abcdef012345', label: '', running: 3, finished: 40, hidden: 37, replaying: false, notices: [] };
const note = { kind: 'source', text: 'token meter unavailable for Claude Code 2.1.320' };
const other = { kind: 'ended', text: 'session ended: exit' };

test('a cell is what a terminal draws: wide takes two, a combining mark none', () => {
  assert.equal(cells('abc'), 3);
  assert.equal(cells('日本語'), 6);
  assert.equal(cells('🙂'), 2);
  assert.equal(cells('é'), 1);
  assert.equal(cells('⃝'), 0, 'an enclosing mark');
  assert.equal(cells('⚠'), 1, 'ambiguous and neutral count narrow');
  assert.equal(cells(''), 0);
  assert.equal(cells('Ａ'), 2, 'fullwidth');
  assert.equal(cells('\u{1f9ff}\u{20000}'), 4);
  assert.equal(cells('\u{30000}'), 2);
  assert.equal(cells('\u{323af}'), 2, 'the end of the table');
  assert.equal(cells('\u{323b0}'), 1, 'just past it');
  assert.equal(cells('ᄀ'), 2, 'the first wide range');
  assert.equal(cells('ჿ'), 1, 'just below it');
});

test('fit cuts by cells and never overruns, on a wide character or a tiny limit', () => {
  assert.equal(fit('hello', 5), 'hello');
  assert.equal(fit('hello', 4), 'hel…');
  assert.equal(fit('日本語', 4), '日…');
  assert.equal(fit('日本語', 5), '日本…');
  assert.equal(fit('hello', 1), '…');
  assert.equal(fit('hello', 0), '');
  assert.equal(fit('hello', -3), '');
  for (let limit = 0; limit < 8; limit += 1) assert.ok(cells(fit('日本語日本語', limit)) <= limit, `${limit}`);
});

test('fitTail keeps the end, the part that tells two slugs apart', () => {
  assert.equal(fitTail('-Users-me-work', 14), '-Users-me-work');
  assert.equal(fitTail('-Users-me-work', 5), '…work');
  assert.equal(fitTail('日本語', 5), '…本語');
  assert.equal(fitTail('hello', 1), '…');
  assert.equal(fitTail('hello', 0), '');
  for (let limit = 0; limit < 8; limit += 1) assert.ok(cells(fitTail('日本語日本語', limit)) <= limit, `${limit}`);
});

test('the line carries the session, the counts and what is off screen', () => {
  const line = viewLine(view, 120);
  assert.ok(line.startsWith('abcdef01 · 3 running · 40 finished · +37 off screen'), line);
  assert.ok(!line.includes('abcdef012'), 'eight characters');
  assert.ok(!viewLine({ ...view, hidden: 0 }, 120).includes('off screen'));
});

test('the keys that work show when there is room, quitting alone when they won’t fit (§7.5, U14)', () => {
  const text = 'abcdef01 · 3 running · 40 finished · +37 off screen';
  const all = '   ←→ pane  ⏎ open  esc back  q quit';
  assert.equal(viewLine(view, 120), `${text}${all}`);
  assert.equal(viewLine(view, cells(text) + cells(all)), `${text}${all}`, 'exactly enough');
  assert.equal(viewLine(view, cells(text) + cells(all) - 1), `${text}   q quit`, 'one cell short of them all');
  assert.equal(viewLine(view, cells(text) + 9), `${text}   q quit`, 'exactly enough to quit');
  assert.equal(viewLine(view, cells(text) + 8), text, 'one cell short of that');
});

test('where no key works, none is offered, however wide the line (D170)', () => {
  const text = 'abcdef01 · 3 running · 40 finished · +37 off screen';
  assert.equal(viewLine({ ...view, keys: false }, 200), text);
  assert.equal(viewLine({ ...view, keys: true }, 200), `${text}   ←→ pane  ⏎ open  esc back  q quit`);
});

test('the session and the worst notice survive a narrow terminal, and further notices are counted', () => {
  const narrow = viewLine({ ...view, notices: [other, note] }, 60);
  assert.ok(narrow.startsWith('abcdef01 · ⚠ token meter unavailable for Claude Code'), narrow);
  assert.ok(viewLine({ ...view, notices: [note, other] }, 120).includes('(1/2)'));
  assert.ok(!viewLine({ ...view, notices: [note] }, 120).includes('/1)'), 'a lone notice has no marker');
});

test('the slot turns through every fault, worst first, and wraps (D118, D131)', () => {
  const said = (kind: string) => ({ kind, text: `note-${kind}` });
  const notices = [said('session'), said('source'), said('file')];
  const at = (turn: number) => viewLine({ ...view, notices, turn }, 200);
  assert.ok(at(0).includes('⚠ note-source (1/3)'), at(0));
  assert.ok(at(1).includes('⚠ note-session (2/3)'), at(1));
  assert.ok(at(2).includes('⚠ note-file (3/3)'), at(2));
  assert.ok(at(3).includes('⚠ note-source (1/3)'), 'wraps to the worst');
  assert.ok(at(1000).includes('⚠ note-session (2/3)'), 'any turn, taken modulo the count: 1000 is 1 mod 3');
  assert.equal(viewLine({ ...view, notices: [], turn: 5 }, 200), viewLine({ ...view, notices: [] }, 200), 'no notices, nothing to turn');
  assert.equal(viewLine({ ...view, notices: [said('file')], turn: 7 }, 200), viewLine({ ...view, notices: [said('file')] }, 200));
  assert.ok(viewLine({ ...view, notices, turn: 1 }, 40).includes('note-session'), viewLine({ ...view, notices, turn: 1 }, 40));
});

test('information never takes a fault\'s turn, and alone it shows without a warning (D135)', () => {
  const hooks = { kind: 'hooks', text: 'no hooks' };
  const bind = { kind: 'bind', text: 'bound by guess: proj' };
  for (const turn of [0, 1, 2, 3, 7]) {
    const line = viewLine({ ...view, notices: [hooks, bind], turn }, 200);
    assert.ok(line.includes('⚠ bound by guess: proj ·'), `turn ${turn}: ${line}`);
    assert.ok(!line.includes('no hooks') && !line.includes('/'), `turn ${turn}: one fault holds the slot alone`);
  }
  const quiet = viewLine({ ...view, notices: [hooks] }, 200);
  assert.ok(quiet.startsWith('abcdef01 · no hooks · 3 running'), quiet);
  assert.ok(!quiet.includes('⚠'), 'nothing is wrong, so nothing warns');
});

test('overridden themes are information: no warning, never a fault\'s turn, after no hooks (D169)', () => {
  const hooks = { kind: 'hooks', text: 'no hooks' };
  const overridden = { kind: 'overridden', text: '1 theme overridden' };
  const bind = { kind: 'bind', text: 'bound by guess: proj' };
  const alone = viewLine({ ...view, notices: [overridden] }, 200);
  assert.ok(alone.startsWith('abcdef01 · 1 theme overridden · 3 running'), alone);
  assert.ok(!alone.includes('⚠'), alone);
  for (const turn of [0, 1, 2, 5]) {
    const line = viewLine({ ...view, notices: [overridden, bind], turn }, 200);
    assert.ok(line.includes('⚠ bound by guess: proj ·') && !line.includes('overridden'), `turn ${turn}: ${line}`);
  }
  // Listed second, so the rank, not the order given, puts `no hooks` first.
  assert.ok(viewLine({ ...view, notices: [overridden, hooks], turn: 0 }, 200).includes('· no hooks (1/2) ·'));
  const second = viewLine({ ...view, notices: [overridden, hooks], turn: 1 }, 200);
  assert.ok(second.includes('· 1 theme overridden (2/2) ·') && !second.includes('⚠'), second);
});

test('at 80 columns with no label, the counts and the off-screen count survive the overridden notice', () => {
  for (const text of ['1 theme overridden', '63 themes overridden']) {
    for (const turn of [0, 1]) {
      const line = viewLine({ ...view, notices: [{ kind: 'hooks', text: 'no hooks' }, { kind: 'overridden', text }], turn }, 80);
      assert.ok(line.includes('3 running · 40 finished · +37 off screen'), line);
    }
  }
});

test('the worst fault leads, in the spec\'s order, and an unknown or missing kind is a fault ranked last', () => {
  // Faults only: information never outranks one (D135), and is tested on its own above.
  const faults = ['source', 'drift', 'bind', 'skipped', 'ended', 'session', 'theme', 'file', 'report', 'mystery'];
  const said = (kind: string) => ({ kind, text: `note-${kind}` });
  faults.slice(0, -1).forEach((worse, n) => {
    const line = viewLine({ ...view, notices: [said(faults[n + 1] as string), said(worse)] }, 200);
    assert.ok(line.includes(`⚠ note-${worse} (1/2)`), line);
  });
  const both = viewLine({ ...view, notices: [said('mystery'), { text: 'no kind' }, said('hooks')] }, 200);
  assert.ok(both.includes('⚠ note-mystery (1/2)'), 'an unknown kind is a fault, and information takes no turn');
});

test('no line is wider than the terminal, in cells', () => {
  const wide = { kind: 'file', text: '日'.repeat(150) };
  for (const cols of [10, 24, 60, 80]) {
    assert.ok(cells(viewLine({ ...view, notices: [wide] }, cols)) <= cols, `${cols}`);
    assert.ok(cells(viewLine({ ...view, label: '日'.repeat(40), notices: [] }, cols)) <= cols, `${cols} label`);
  }
});

test('a label rides beside the id, its end kept, and can\'t cost the notice (D114)', () => {
  const slug = '-Users-aself-uluops-packages--uluops-agent-pane';
  const line = viewLine({ ...view, label: slug, notices: [note] }, 80);
  assert.ok(line.startsWith('abcdef01 …'), line);
  assert.ok(line.includes('agent-pane · ⚠ token meter'), line);
  assert.ok(viewLine({ ...view, label: 'demo' }, 120).startsWith('abcdef01 demo · '));
  assert.ok(cells(/^abcdef01 (\S+) ·/.exec(viewLine({ ...view, label: slug }, 200))?.[1] ?? '') <= 24, 'capped however wide the line');
  assert.ok(cells(/^abcdef01 (\S+) ·/.exec(viewLine({ ...view, label: slug }, 80))?.[1] ?? '') <= 20, 'a quarter of the line');
});

test('the label yields to the counts and the off-screen count, and goes under 8 cells (D294)', () => {
  const slug = '-Users-aself-uluops-packages--uluops-agent-pane';
  const hooks = { kind: 'hooks', text: 'no hooks' };
  const labelOf = (line: string) => /^abcdef01 (\S+) ·/.exec(line)?.[1] ?? '';
  // 9 + 20 (a quarter) + ` · no hooks` + the counts + ` · +37 off screen` came to 83 cells: the counts went.
  const crowded = viewLine({ ...view, label: slug, notices: [hooks] }, 80);
  assert.ok(crowded.includes('3 running · 40 finished · +37 off screen'), crowded);
  assert.equal(cells(labelOf(crowded)), 17, 'the label takes what the rest leaves');
  assert.ok(labelOf(crowded).endsWith('agent-pane'), 'its end, as before');
  const more = viewLine({ ...view, running: 12, label: slug, notices: [hooks] }, 80);
  assert.equal(cells(labelOf(more)), 16, 'one more cell of counts, one less of label');
  assert.ok(more.includes('12 running · 40 finished · +37 off screen'), more);
  // The floor: exactly 8 cells of room keeps an 8-cell tail; 7 leaves the label out, not a stub.
  assert.equal(cells(labelOf(viewLine({ ...view, label: slug, notices: [hooks] }, 71))), 8);
  const narrow = viewLine({ ...view, label: slug, notices: [hooks] }, 70);
  assert.ok(narrow.startsWith('abcdef01 · no hooks · '), narrow);
  // Two pieces of information taking turns: the line with no label is exactly 80 cells, so no label.
  const turns = viewLine({ ...view, label: slug, notices: [hooks, { kind: 'overridden', text: '63 themes overridden' }], turn: 1 }, 80);
  assert.ok(turns.startsWith('abcdef01 · 63 themes overridden (2/2) · '), turns);
  assert.ok(turns.includes('3 running · 40 finished · +37 off screen'), turns);
  // Room to spare: a short label is whole, and a slug keeps its quarter.
  assert.ok(viewLine({ ...view, label: 'demo', notices: [hooks] }, 80).startsWith('abcdef01 demo · no hooks · '));
  assert.equal(cells(labelOf(viewLine({ ...view, label: slug, notices: [hooks] }, 200))), 24);
});

test('the floor drops only a label that would be cut: one that fits whole stays under 8 cells of room (D310)', () => {
  const hooks = { kind: 'hooks', text: 'no hooks' };
  const labelOf = (line: string) => /^abcdef01 (\S+) ·/.exec(line)?.[1] ?? '';
  // At 70 columns the room is 7 cells (D294's test). A 3-cell label fits whole, so it stays.
  const short = viewLine({ ...view, label: 'web', notices: [hooks] }, 70);
  assert.ok(short.startsWith('abcdef01 web · no hooks · '), short);
  assert.ok(short.includes('3 running · 40 finished · +37 off screen'), 'the counts still whole');
  // Exactly the room: a 7-cell label is whole at 7.
  assert.equal(labelOf(viewLine({ ...view, label: 'uluops7', notices: [hooks] }, 70)), 'uluops7');
  // One cell over the room, under the floor: left out, not cut to a 7-cell stub.
  assert.ok(viewLine({ ...view, label: 'uluops-8', notices: [hooks] }, 70).startsWith('abcdef01 · no hooks · '));
  // At 66 the room is 3: still whole. At 65 it is 2: left out, not `…b`.
  assert.equal(labelOf(viewLine({ ...view, label: 'web', notices: [hooks] }, 66)), 'web');
  const tight = viewLine({ ...view, label: 'web', notices: [hooks] }, 65);
  assert.ok(tight.startsWith('abcdef01 · no hooks · '), tight);
});

test('while a fault holds the slot the label keeps its quarter and the counts give way (D294, D135)', () => {
  const slug = '-Users-aself-uluops-packages--uluops-agent-pane';
  const line = viewLine({ ...view, label: slug, notices: [note] }, 80);
  assert.equal(cells(/^abcdef01 (\S+) ·/.exec(line)?.[1] ?? ''), 20, 'a quarter, as before');
  assert.ok(line.includes('agent-pane · ⚠ token meter'), line);
  assert.ok(!line.includes('+37 off screen'), 'the fault outranks the counts');
});

test('catching up shows while replaying, after the notice, and is not one', () => {
  const line = viewLine({ ...view, replaying: true, notices: [note] }, 200);
  assert.ok(line.includes('(usage') === false && line.includes('2.1.320 · catching up · 3 running'), line);
  assert.ok(!viewLine(view, 200).includes('catching up'));
});

test('a main-thread prompt shows ahead of the notice, so a narrow line keeps it (D147)', () => {
  const guess = { kind: 'bind', text: `bound by guess: -private-tmp-claude-501--Users-me-uluops-${'x'.repeat(80)}-proj` };
  const line = viewLine({ ...view, notices: [guess], mainBlocked: '20s' }, 60);
  assert.ok(line.startsWith('abcdef01 · main ⏸ BLOCKED 20s · ⚠ bound by guess'), line);
  assert.equal(cells(line), 60);
  assert.ok(!viewLine({ ...view, mainBlocked: null }, 120).includes('BLOCKED'));
  assert.ok(!viewLine(view, 120).includes('BLOCKED'), 'absent is none');
});

test('D345: a guess carries no ⚠, takes turns with the hooks offer, and gives way to a fault', () => {
  const guess = { kind: 'guess', text: 'newest session here · --session picks another' };
  const offer = { kind: 'hooks', text: 'hooks: off · h installs them' };
  const at = (turn: number, notices = [guess, offer]) => viewLine({ ...view, notices, turn }, 100);
  assert.ok(at(0).includes('hooks: off · h installs them (1/2)') && at(1).includes('newest session here · --session picks another (2/2)'), `${at(0)}\n${at(1)}`);
  assert.ok(!at(0).includes('⚠') && !at(1).includes('⚠'));
  const faulty = at(0, [guess, offer, { kind: 'drift', text: 'hooks changed since install' }]);
  assert.ok(faulty.includes('⚠ hooks changed since install') && !faulty.includes('newest session'), faulty);
});

// Ship run #85, anxiety F1: a fault cut at 80 columns lost its command and its counter, which a cut from the end takes first.
const LONG_FAULTS = [
  { text: 'hooks refused: code changed · if that was you, run agent-pane hooks install' },
  { text: 'theme not used: my-very-long-agent-name.theme.json (nested too deep) · agent-pane validate says more' },
];

test('ship run #85: a fault too long for 80 columns keeps its command, its counter and its head, and is not said', () => {
  for (const turn of [0, 1]) {
    const v: ViewState = { ...view, label: '-Users-me-work-repo', notices: LONG_FAULTS, turn, clock: ['2026-12-30 16:42', '16:42'] };
    const { line, said } = viewLineSaid(v, 80);
    assert.ok(cells(line) <= 80, line);
    assert.ok(line.includes(`(${turn + 1}/2)`), `the counter: ${line}`);
    assert.match(line, turn === 0 ? /hooks install \(1\/2\)/ : /validate says more \(2\/2\)/, 'the command, to its end');
    assert.match(line, turn === 0 ? /⚠ hooks refused… · / : /⚠ theme not… · /, 'the head, to a whole word');
    assert.ok(line.includes('-Users-me-work-repo'), 'the label keeps its quarter (D135)');
    assert.equal(said, null, 'a cut notice is not said, so a key does not act on it');
  }
  // Control: with the room, it is whole and said, and the counts come back.
  const wide = viewLineSaid({ ...view, label: '-Users-me-work-repo', notices: LONG_FAULTS }, 160);
  assert.ok(wide.line.includes(`⚠ ${LONG_FAULTS[0]?.text} (1/2)`) && wide.line.includes('3 running'), wide.line);
  assert.equal(wide.said, LONG_FAULTS[0]?.text);
});

test('fitNotice keeps the counter whole, the command to its end and the head to a whole word', () => {
  const text = '⚠ hooks refused: code changed · if that was you, run agent-pane hooks install (1/2)';
  assert.equal(fitNotice(text, 200), text, 'whole when it fits');
  for (const limit of [37, 40, 49, 60, 79]) {
    const cut = fitNotice(text, limit);
    assert.ok(cells(cut) <= limit, `${limit}: ${cut}`);
    assert.ok(cut.endsWith('install (1/2)'), `${limit}: ${cut}`);
  }
  assert.ok(fitNotice(text, 40).includes(' · …hooks install'), 'a cut command starts at a character, not a space');
  assert.ok(fitNotice(text, 30).endsWith('… (1/2)'), 'under head, separator and a command worth keeping: cut from the right');
  assert.equal(fitNotice('⚠ no command here at all, only words that run on (3/4)', 30).endsWith(' (3/4)'), true);
  assert.equal(fitNotice(text, 20), `${fit('⚠ hooks refused: code changed · if that was you, run agent-pane hooks install', 14)} (1/2)`, 'no room for both: cut from the right, the counter kept');
  assert.equal(fitNotice(text, 3), fit(text, 3), 'no room for the counter either');
});
