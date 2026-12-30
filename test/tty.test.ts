import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { bind, bindingNotices } from '../src/binding.js';
import { resolveRoots } from '../src/sessions.js';
import type { Action } from '../src/interact.js';
import { cells } from '@uluops/agent-pane-theme/width';
import { compose, type PaintedPane } from '../src/compose.js';
import { loadThemes, noticesOf } from '../src/themes.js';
import { agentsRoot, spawnsPath, SpawnVersions } from '../src/versions.js';
import type { Facts } from '../src/fold.js';
import { Ingest, type IngestRead } from '../src/ingest.js';
import { mainActiveAt } from '../src/derive.js';
import type { HookFailures } from '../src/spool.js';
import { Pipeline } from '../src/pipeline.js';
import { CUT_KEY_MS, descriptorScreen, DRAW_MS, FLUSH_MS, Follower, KEY_DRAW_MS, machineNotices, paintScreen, POLL_MS, run, HOOKS_ON_MS, Surround, terminalGone, TURN_MS, viewOf, type FollowerSeed, type FollowOptions, type HookOffer, type Io, type View } from '../src/tty.js';

const LEAVE = '\u001b[?25h\u001b[?1049l';

const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const AGENT = 'a16c5fbf1e4addb06';
const at = (s: number) => new Date(Date.UTC(2026, 10, 7, 0, 0, s)).toISOString();
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

const agentFile = (home: string) => join(home, 'projects', '-w', SID, 'subagents', `agent-${AGENT}.jsonl`);

/** A projects root holding one session with one agent, as Claude Code lays it out. */
function session(lines: object[] = []): string {
  const home = realpathSync(tempDir('agent-pane-tty-'));
  const folder = join(home, 'projects', '-w');
  mkdirSync(join(folder, SID, 'subagents'), { recursive: true });
  writeFileSync(join(folder, `${SID}.jsonl`), `${JSON.stringify({ type: 'user', uuid: 'm0', timestamp: at(0), message: { content: 'go' } })}\n`);
  writeFileSync(join(folder, SID, 'subagents', `agent-${AGENT}.meta.json`), JSON.stringify({ agentType: 'scout' }));
  const body = [
    { type: 'user', uuid: 'u0', timestamp: at(1), message: { content: 'look around' } },
    { type: 'assistant', uuid: 'a1', timestamp: at(2), message: { id: 'm1', usage, content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/w/a.ts' } }] } },
    ...lines,
  ];
  writeFileSync(join(folder, SID, 'subagents', `agent-${AGENT}.jsonl`), body.map((l) => `${JSON.stringify(l)}\n`).join(''));
  return home;
}

/** The session at `home`, bound as `follow` binds it. */
function bound(home: string) {
  const result = bind({ roots: resolveRoots({ CLAUDE_CONFIG_DIR: home }, home), cwd: '/nowhere', session: SID });
  assert.ok(result.ok, JSON.stringify(result));
  return result;
}

/** A view over a pipeline of the session at `home`, as `follow` builds one: the spool goes to the pipeline. */
function follower(home: string, options: FollowOptions & { readonly spool?: string } = {}, seed: FollowerSeed = {}) {
  const result = bind({ roots: resolveRoots({ CLAUDE_CONFIG_DIR: home }, home), cwd: '/nowhere', session: SID });
  assert.ok(result.ok, JSON.stringify(result));
  const { spool, ...rest } = options;
  return new Follower(new Pipeline(result.binding, spool), bindingNotices(result), rest, seed);
}

test('a follower replays a session to its end, then draws it', () => {
  const f = follower(session());
  assert.equal(f.replaying, true);
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  assert.equal(f.replaying, false);
  const rows = f.draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.equal(rows.length, 10);
  assert.ok(rows[0]?.startsWith('aaaaaaaa -w · '), rows[0]);
  assert.ok(rows.some((row) => row.includes('scout')), rows.join('\n'));
  assert.ok(!rows[0]?.includes('catching up'));
});

test('no hooks is said whenever no signature is installed, before any agent and with none ever (D151)', () => {
  const f = follower(session());
  // Before the first step nothing has been read, so no agent has been seen: the notice shows all the same.
  assert.equal(f.notices(0, 0).filter((n) => n.kind === 'hooks').length, 1);
  f.step();
  assert.equal(f.notices(0, 0).filter((n) => n.kind === 'hooks').length, 1);
  assert.equal(f.health().hooks, false);
  // A session with no subagent at all: the hooks speak for the main thread too (D147).
  const home = session();
  rmSync(agentFile(home));
  const bare = follower(home);
  settle(bare);
  assert.equal(bare.pipeline.facts.instances.size, 0, 'no subagent was seen');
  assert.deepEqual(bare.notices(0, 0).filter((n) => n.kind === 'hooks').map((n) => n.text), ['no hooks']);
});

test('the notice slot on the view line turns with the wall clock, every four seconds (D131)', () => {
  const f = follower(session());
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  f.pipeline.notices = () => [
    { kind: 'file', text: '1 file can\'t be read' },
    { kind: 'skipped', text: '3 transcript lines skipped' },
    { kind: 'session', text: 'transcript gone · showing what was read' },
  ];
  const line = (wall: number) => f.draw({ cols: 120, rows: 3 }, wall)[0] ?? '';
  assert.ok(line(0).includes('⚠ 3 transcript lines skipped (1/3)'), line(0));
  assert.ok(line(2000).includes('(1/3)') && line(3999).includes('(1/3)'), 'one notice holds the whole four seconds');
  assert.ok(line(4000).includes('⚠ transcript gone · showing what was read (2/3)'), line(4000));
  assert.ok(line(8000).includes('⚠ 1 file can\'t be read (3/3)'), line(8000));
  assert.ok(line(12000).includes('(1/3)'));
  for (const wall of [0, 4000, 8000]) assert.ok(!line(wall).includes('no hooks'), 'information takes no turn from a fault (D135)');
});

test('the live view line ends with the clock of its own now', () => {
  const f = follower(session(), { plain: true });
  f.step();
  const line = f.draw({ cols: 120, rows: 4 }, Date.UTC(2026, 10, 20, 16, 42))[0] ?? '';
  assert.match(line, / \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, line);
});

test('a label replaces the slug, cleaned (plain is observable from U13)', () => {
  const f = follower(session(), { label: 'my\u001bview', plain: true });
  f.step();
  const line = f.draw({ cols: 80, rows: 4 }, 0)[0] ?? '';
  assert.ok(line.startsWith('aaaaaaaa my'), line);
  assert.ok(!line.includes('\u001b'));
});

/** A reader that gives the records it is handed once, after its own files are read: a kind no file can hold. */
class HandedIngest extends Ingest {
  handed: readonly unknown[] = [];
  override poll(budget?: number): IngestRead {
    const read = super.poll(budget);
    if (this.handed.length === 0) return read;
    const records = this.handed as IngestRead['records'];
    this.handed = [];
    return { ...read, records };
  }
}

/** A pipeline whose fold skipped 2 records of the agent's, besides what the reader and `normalize` skip. */
class FoldSkips extends Pipeline {
  override get facts(): Facts {
    return { ...super.facts, skipped: new Map([[AGENT, 2]]) };
  }
}

test('a record normalize throws on is skipped and counted, never fatal, even one that names no agent', () => {
  const result = bound(session());
  const reader = new HandedIngest(result.binding);
  const f = new Follower(new Pipeline(result.binding, undefined, reader), bindingNotices(result));
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  reader.handed = [
    { event: 'line', agent: AGENT, session_id: SID, line: null },
    { event: 'Finished', t_recv: 1, payload: null },
  ];
  assert.doesNotThrow(() => f.step());
  const { skipped } = f.health();
  assert.equal(skipped.get(AGENT), 1);
  assert.equal(skipped.get('unknown'), 1);
  assert.ok(f.notices(0, 0).some((n) => n.text === '2 records failed to read'));
  assert.ok(f.draw({ cols: 80, rows: 6 }, 0).length === 6, 'and the view still draws');
});

test('a record the fold skips adds to the ones that failed to read: one total for the agent (D81)', () => {
  const result = bound(session());
  const reader = new HandedIngest(result.binding);
  const f = new Follower(new FoldSkips(result.binding, undefined, reader), bindingNotices(result));
  f.step();
  reader.handed = [{ event: 'line', agent: AGENT, session_id: SID, line: null }];
  f.step();
  assert.equal(f.health().skipped.get(AGENT), 3);
});

/** A terminal, a keyboard and a clock that a test moves by hand. */
/** The session's own time, three seconds after its first line, so a live frame's ages are real ones. */
const T0 = Date.UTC(2026, 10, 7, 0, 0, 3);

function fakeIo(cols = 80, rows = 8, start = T0) {
  const screen = Object.assign(new EventEmitter(), { isTTY: true, columns: cols, rows, written: [] as string[], write(text: string) { this.written.push(text); return true; } });
  const keyboard = Object.assign(new EventEmitter(), { isTTY: true, raw: false, paused: true, setRawMode(raw: boolean) { this.raw = raw; }, resume() { this.paused = false; }, pause() { this.paused = true; } });
  let clock = start;
  const queue: { run: () => void; ms: number; live: boolean }[] = [];
  const io: Io = {
    screen,
    keyboard,
    now: () => clock,
    later: (next, ms) => {
      const item = { run: next, ms, live: true };
      queue.push(item);
      return { cancel: () => { item.live = false; } };
    },
  };
  const advance = (ms: number) => {
    clock += ms;
    const item = queue.shift();
    if (item?.live) item.run();
    return item;
  };
  /** Moves the clock and runs nothing: time passing between keys. */
  const wait = (ms: number) => {
    clock += ms;
  };
  /** Runs the live callbacks due by now, in order, leaving the rest queued. */
  const due = (ms: number) => {
    clock += ms;
    for (const item of [...queue]) if (item.live && item.ms <= ms) item.run();
  };
  return { io, screen, keyboard, advance, queue, wait, due };
}

test('the driver takes the terminal, and gives it back on q', async () => {
  const { io, screen, keyboard } = fakeIo();
  const view = run(io, follower(session()));
  assert.equal(screen.written[0], '\u001b[?1049h\u001b[?25l', 'the alternate screen, cursor hidden');
  assert.equal(keyboard.raw, true);
  assert.equal(keyboard.paused, false);
  keyboard.emit('data', 'q');
  assert.equal(await view.done, 0);
  assert.equal(screen.written.at(-1), '\u001b[?25h\u001b[?1049l');
  assert.equal(keyboard.raw, false);
  assert.equal(keyboard.paused, true);
  assert.equal(screen.listenerCount('resize'), 0);
  assert.equal(keyboard.listenerCount('data'), 0);
});

test('with the mouse on, reporting starts after the alternate screen and ends before it is given back (D177)', async () => {
  const { io, screen, keyboard } = fakeIo();
  const view = run({ ...io, mouse: true }, follower(session()));
  assert.equal(screen.written[0], '\u001b[?1049h\u001b[?25l\u001b[?1000h\u001b[?1006h');
  keyboard.emit('data', '\u001b[<65;1;1M');
  keyboard.emit('data', 'q');
  assert.equal(await view.done, 0);
  assert.equal(screen.written.at(-1), '\u001b[?1006l\u001b[?1000l\u001b[?25h\u001b[?1049l', 'off first, so the shell is sent no reports');
  // Off, the default for a test's io and what `--no-mouse` gives: no reporting asked for, none ended.
  const off = fakeIo();
  const plain = run(off.io, follower(session()));
  off.keyboard.emit('data', 'q');
  await plain.done;
  assert.ok(!off.screen.written.join('').includes('?1000'), 'no mouse');
});

test('the view ends when its terminal goes away: the keyboard ends or fails (exit 129, as SIGHUP)', async () => {
  // Live, 2026-11-10: a follower whose tmux server was killed outlived its terminal under launchd.
  for (const event of ['end', 'error'] as const) {
    const { io, screen, keyboard } = fakeIo();
    const view = run(io, follower(session()));
    keyboard.emit(event, ...(event === 'error' ? [Object.assign(new Error('read EIO'), { code: 'EIO' })] : []));
    assert.equal(await view.done, 129, event);
    assert.equal(keyboard.raw, false, `${event}: raw mode given back`);
    assert.equal(keyboard.listenerCount('end') + keyboard.listenerCount('error') + keyboard.listenerCount('data'), 0, `${event}: listeners off`);
    assert.equal(screen.written.filter((w) => w.includes('\u001b[?1049l')).length, 1, `${event}: the screen given back once`);
  }
});

test('a write to a hung-up terminal ends the view as SIGHUP does: 129, and no failure (2026-11-10)', async () => {
  for (const code of ['EIO', 'ENXIO', 'EBADF']) {
    const { io, screen } = fakeIo();
    const view = run(io, follower(session()));
    // The terminal hangs up: every write fails. A resize draws at once, and meets it.
    screen.write = () => {
      throw Object.assign(new Error(code), { code });
    };
    screen.emit('resize');
    assert.equal(await view.done, 129, code);
    assert.equal(view.failure(), undefined, `${code}: a hang-up is not a failure`);
  }
  const { io, screen } = fakeIo();
  const view = run(io, follower(session()));
  screen.write = () => {
    throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
  };
  screen.emit('resize');
  assert.equal(await view.done, 1, 'any other write error still fails the view');
  assert.equal(terminalGone(Object.assign(new Error('x'), { code: 'EACCES' })), false);
});

test('the descriptor screen keeps what the terminal could not take yet and finishes it first; the newest frame goes next', () => {
  const out: string[] = [];
  let room = Number.POSITIVE_INFINITY;
  const put = (_fd: number, bytes: Buffer, at: number) => {
    if (room === 0) throw Object.assign(new Error('EAGAIN'), { code: 'EAGAIN' });
    const take = Math.min(room, bytes.length - at);
    out.push(bytes.subarray(at, at + take).toString('utf8'));
    room -= take;
    return take;
  };
  const source = Object.assign(new EventEmitter(), { isTTY: true, columns: 80, rows: 24 });
  const s = descriptorScreen(source, 3, put);
  assert.equal(s.columns, 80);
  room = 4;
  assert.equal(s.write('frame-one'), false, 'the terminal took 4 bytes, the rest waits');
  assert.equal(out.join(''), 'fram');
  assert.equal(s.write('frame-two'), false, 'still no room: frame two is dropped whole');
  room = Number.POSITIVE_INFINITY;
  assert.equal(s.write('frame-three'), true);
  assert.equal(out.join(''), 'frame-oneframe-three', 'frame one finished before frame three; frame two never started');
});

/** A terminal that takes `room` bytes, then says EAGAIN until it is given more, as a real one does with a
 *  frame over about 1 KB (2026-11-12). With `drip`, each EAGAIN is followed by that much room, as if it had
 *  drained meanwhile; `drain` makes it take everything from then on. */
function slowTerminal(room: number) {
  const out: Buffer[] = []; // Bytes, decoded once: a frame cut mid-character would decode as U+FFFD.
  const state = { room, drip: 0, gone: undefined as string | undefined };
  const put = (_fd: number, bytes: Buffer, at: number) => {
    if (state.gone !== undefined) throw Object.assign(new Error(state.gone), { code: state.gone });
    if (state.room === 0) {
      state.room = state.drip; // What it drains before the next try.
      throw Object.assign(new Error('EAGAIN'), { code: 'EAGAIN' });
    }
    const take = Math.min(state.room, bytes.length - at);
    out.push(Buffer.from(bytes.subarray(at, at + take)));
    state.room -= take;
    return take;
  };
  return { out, state, put, text: () => Buffer.concat(out).toString('utf8'), drain: () => void (state.room = Number.POSITIVE_INFINITY) };
}

/** Whether written text ends on a whole frame: its last frame has every row, and its last row every cell.
 *  Frames end on their last row's text, not on an erase (the last column). */
function endsWhole(text: string, cols = 80, rows = 8): boolean {
  if (!text.endsWith('\u001b[?2026l')) return false; // A frame still held by the terminal isn't shown.
  const frame = text.slice(text.lastIndexOf('\u001b[H') + 3, -'\u001b[?2026l'.length);
  const lines = frame.split('\r\n');
  return lines.length === rows && cells((lines.at(-1) as string).replace(/\u001b\[[0-9;]*m/gu, '')) === cols;
}

function slowView(room: number) {
  const fake = fakeIo();
  const term = slowTerminal(room);
  const io = { ...fake.io, screen: descriptorScreen(fake.screen, 3, term.put) };
  const view = run(io, follower(session()));
  // The poll tick is the only other thing scheduled: set it aside, so what is left are retries.
  for (const item of fake.queue) if (item.ms !== FLUSH_MS) item.live = false;
  const retries = () => fake.queue.filter((item) => item.live);
  /** Runs the one retry waiting, as its timer would. */
  const fire = () => {
    const [retry] = retries();
    if (retry === undefined) return undefined;
    retry.live = false;
    retry.run();
    return retry.ms;
  };
  return { ...fake, term, view, retries, fire };
}

test('a frame the terminal could not take whole is finished within milliseconds, with no key and no tick (2026-11-12)', () => {
  const { term, retries, fire } = slowView(40);
  assert.ok(!endsWhole(term.text()), 'the first frame is cut where the terminal stopped taking it');
  term.drain();
  assert.equal(fire(), FLUSH_MS, 'the rest is tried again in milliseconds, not at the next draw');
  assert.ok(endsWhole(term.text()), 'the frame is out whole');
  assert.equal(retries().length, 0, 'and nothing more is scheduled');
});

test('a terminal that has stopped reading is tried less often, down to a poll apart', () => {
  const { fire } = slowView(40);
  const waits: (number | undefined)[] = [];
  for (let n = 0; n < 10; n++) waits.push(fire());
  assert.deepEqual(waits, [2, 4, 8, 16, 32, 64, 128, 250, 250, 250]);
});

test('a terminal that drains, however slowly, is tried again at once; only one that took nothing waits longer', () => {
  // Alex, 2026-11-12, iTerm at 190×40: the first version backed off whenever a frame was still held, so a
  // terminal taking a little on every try fell to a chunk every 250 ms while keys came, further behind
  // the longer they came.
  const { term, fire, screen } = slowView(40);
  term.state.drip = 16;
  const waits: (number | undefined)[] = [];
  for (let n = 0; n < 8; n++) {
    screen.emit('resize'); // a new frame keeps arriving, as keys do
    waits.push(fire());
  }
  assert.deepEqual(waits, Array(8).fill(FLUSH_MS), 'every try wrote something, so none waited longer');
  term.state.drip = 0;
  term.state.room = 0; // and what it had drained already is spent
  const stuck = [fire(), fire(), fire()];
  assert.deepEqual(stuck, [FLUSH_MS, 4, 8], 'a terminal that took nothing is tried less often from there');
});

test('a frame that arrives behind an unfinished one waits whole and goes next; an older one waiting is dropped', () => {
  const term = slowTerminal(4);
  const source = Object.assign(new EventEmitter(), { isTTY: true, columns: 80, rows: 24 });
  const s = descriptorScreen(source, 3, term.put);
  assert.equal(s.write('frame-one'), false);
  assert.equal(s.write('frame-two'), false);
  assert.equal(s.write('frame-three'), false);
  assert.equal(term.text(), 'fram');
  term.drain();
  assert.equal(s.flush?.(), 'done', 'flush alone finishes what is held, with no new frame');
  assert.equal(term.text(), 'frame-oneframe-three', 'frame one whole, then the newest; frame two never started');
  assert.equal(s.flush?.(), 'done', 'and nothing is left');
  // A terminal whose write takes nothing, without EAGAIN, is stuck: said once, not tried in a loop.
  let calls = 0;
  const none = descriptorScreen(source, 3, () => (calls += 1, 0));
  assert.equal(none.write('frame'), false);
  assert.equal(none.flush?.(), 'stuck');
  assert.equal(calls, 2, 'one try per write or flush');
});

test('q behind an unfinished frame still gives the terminal back: the frame, then the way out', async () => {
  const { term, keyboard, view } = slowView(40);
  assert.ok(!endsWhole(term.text()), 'a frame is held');
  // From here the terminal drains a little between tries, as a real one does.
  term.state.drip = 64;
  keyboard.emit('data', 'q');
  assert.equal(await view.done, 0);
  const text = term.text();
  assert.ok(text.endsWith('\u001b[?25h\u001b[?1049l'), 'the cursor and the main screen are given back');
  const shown = text.slice(0, -'\u001b[?25h\u001b[?1049l'.length);
  assert.ok(endsWhole(shown), 'after the held frame, whole');
});

test('a hang-up met while finishing a frame ends the view as SIGHUP does', async () => {
  const { term, view, fire } = slowView(40);
  term.state.gone = 'EIO';
  fire();
  assert.equal(await view.done, 129);
  assert.equal(view.failure(), undefined);
});

test('ctrl-c quits, and stop gives the terminal back once however often it is called', async () => {
  const { io, screen, keyboard } = fakeIo();
  const view = run(io, follower(session()));
  keyboard.emit('data', '\u0003');
  view.stop(143);
  assert.equal(await view.done, 0);
  assert.equal(screen.written.filter((w) => w.includes('\u001b[?1049l')).length, 1);
});

/** A view whose frame is the count of keys pressed, so every key changes it: what `run` draws is all a test reads. */
function countingView(): View & { presses: number; draws: number } {
  const v = {
    presses: 0,
    draws: 0,
    step: () => ({ more: false, changed: false }),
    replaying: false,
    draw: ({ rows }: { cols: number; rows: number }) => {
      v.draws += 1;
      return Array.from({ length: rows }, () => `pressed ${v.presses}`);
    },
    press: () => {
      v.presses += 1;
    },
  };
  return v;
}

test('a key that acts draws at once; one that means nothing draws nothing (U14)', () => {
  const { io, screen, keyboard, wait } = fakeIo();
  const view = run(io, countingView());
  const before = screen.written.length;
  for (const key of ['x', '\u001b[1;5q', '\u001bx']) keyboard.emit('data', key);
  assert.equal(screen.written.length, before, 'nothing known: no draw, no leave');
  wait(KEY_DRAW_MS); // Past the frame budget since the first frame, so the next key draws at once.
  keyboard.emit('data', '\u001b[C');
  assert.equal(screen.written.length, before + 1, 'an arrow draws once');
  wait(KEY_DRAW_MS);
  keyboard.emit('data', '\r\u001b[B\u001b[B');
  assert.equal(screen.written.length, before + 2, 'three keys in a chunk draw once');
  assert.equal(keyboard.raw, true);
  view.stop(0);
});

test('keys reach the follower through the view, and a quit ends it', async () => {
  const { io, screen, keyboard } = fakeIo();
  const f = follower(session());
  const view = run(io, f);
  keyboard.emit('data', '\r');
  assert.equal(f.selection.selected, AGENT, 'enter opened the pane');
  keyboard.emit('data', '\u001b');
  assert.equal(f.selection.selected, null, 'esc closed it');
  const before = screen.written.length;
  keyboard.emit('data', '\rq\u001b[C');
  assert.equal(f.selection.selected, AGENT, 'a key before the quit acted');
  assert.equal(await view.done, 0);
  assert.ok(screen.written.slice(before).at(-1)?.endsWith(LEAVE), 'the terminal is given back');
  assert.equal(keyboard.raw, false);
});

test('ship run #77: a key sequence cut between two reads is one key, and an esc left alone still closes', () => {
  const { io, keyboard, queue, due } = fakeIo();
  const f = follower(session());
  let installs = 0;
  const press = f.press.bind(f);
  Object.defineProperty(f, 'press', { value: (key: Parameters<typeof press>[0]) => { if (key === 'hooks') installs += 1; else press(key); } });
  const view = run(io, f);
  keyboard.emit('data', '\r');
  keyboard.emit('data', '\u001b[<65;1;1M\u001b');
  keyboard.emit('data', '[<65;1;1M');
  assert.equal(f.selection.selected, AGENT, 'the wheel closed nothing');
  keyboard.emit('data', '\u001b[M');
  keyboard.emit('data', ' q!');
  due(CUT_KEY_MS);
  assert.equal(f.selection.selected, AGENT, 'nor did the time for one that was completed, and a click is no quit');
  keyboard.emit('data', 'h\u001b');
  assert.equal(installs, 0, 'an h among other bytes installs nothing');
  assert.equal(f.selection.selected, AGENT, 'it may be a cut sequence');
  due(CUT_KEY_MS);
  assert.equal(f.selection.selected, null, 'nothing followed, so it was the key');
  keyboard.emit('data', 'h');
  assert.equal(installs, 1, 'control');
  const from = queue.length;
  keyboard.emit('data', '\u001b[<65;1');
  keyboard.emit('data', ';1M\u001b[<65;1');
  assert.equal(queue.slice(from).filter((item) => item.live && item.ms === CUT_KEY_MS).length, 1, 'the wait for a cut that was completed does not run out on the next one');
  view.stop(0);
});

test('ship run #77: quitting waits for a terminal that has stopped reading, and not forever', async () => {
  for (const [name, takes] of [['reads again after 50 waits', 50], ['never reads', Infinity]] as const) {
    const { io, screen, keyboard } = fakeIo();
    let waits = 0;
    let given = false;
    const slow = Object.assign(screen, { flush: () => { given = waits >= takes; return given ? 'done' as const : 'stuck' as const; } });
    const view = run({ ...io, screen: slow, block: () => { waits += 1; if (waits > 5_000) throw new Error('waited forever'); } }, follower(session()));
    keyboard.emit('data', 'q');
    assert.equal(await view.done, 0, name);
    assert.deepEqual([given, waits], takes === 50 ? [true, 50] : [false, 200], name);
  }
});

test('a resize draws at once, at the new size', () => {
  const { io, screen } = fakeIo(80, 8);
  const view = run(io, follower(session()));
  const before = screen.written.length;
  Object.assign(screen, { columns: 40, rows: 5 });
  screen.emit('resize');
  const frame = screen.written.at(-1) ?? '';
  assert.equal(screen.written.length, before + 1);
  assert.equal(frame.split('\r\n').length, 5);
  view.stop(0);
});

test('live, the screen draws on each arrival and at least once a second; it polls every quarter second', () => {
  const { io, screen, advance, queue } = fakeIo();
  const view = run(io, follower(session()));
  for (let n = 0; n < 5 && queue[0]?.ms === 0; n += 1) advance(0); // finish replay
  const drawn = () => screen.written.filter((w) => w.startsWith('\u001b[?2026h\u001b[H')).length;
  assert.equal(queue[0]?.ms, POLL_MS);
  const settled = drawn();
  advance(POLL_MS);
  assert.equal(drawn(), settled, 'nothing new, and under a second');
  advance(DRAW_MS);
  assert.equal(drawn(), settled + 1, 'a second gone: draw, so ages move');
  view.stop(0);
});

test('replaying, the screen draws at most once a second, and polls again at once', () => {
  const { io, screen, advance, queue } = fakeIo();
  const f = follower(session());
  // Never caught up: every poll says there is more.
  const step = f.step.bind(f);
  Object.defineProperty(f, 'replaying', { get: () => true });
  f.step = () => ({ ...step(), more: true, changed: true });
  const view = run(io, f);
  const drawn = () => screen.written.filter((w) => w.startsWith('\u001b[?2026h\u001b[H')).length;
  const first = drawn();
  assert.equal(queue[0]?.ms, 0, 'more to read: no wait');
  for (let n = 0; n < 9; n += 1) advance(100);
  assert.equal(drawn(), first, '900 ms of replay: no second draw');
  advance(100);
  assert.equal(drawn(), first + 1);
  view.stop(0);
});

test('a failure in a tick gives the terminal back and ends with 1, keeping what failed', async () => {
  const { io, screen } = fakeIo();
  const f = follower(session());
  f.step = () => { throw new Error('boom'); };
  const view = run(io, f);
  assert.equal(await view.done, 1);
  assert.match(String(view.failure()), /boom/);
  assert.equal(screen.written.at(-1), '\u001b[?25h\u001b[?1049l');
});

test('a frame overwrites the last: home, each row drawn in full width with no erase, all in one synchronized update', () => {
  assert.equal(paintScreen(['a', 'b'], 3), '\u001b[?2026h\u001b[Ha  \r\nb  \u001b[?2026l');
  assert.equal(paintScreen([], 3), '\u001b[?2026h\u001b[H\u001b[?2026l');
  assert.equal(paintScreen(['a'], 3, 2), '\u001b[?2026h\u001b[Ha  \r\n   \u001b[?2026l', 'a frame shorter than the screen is padded with blank rows');
});

/**
 * A screen as xterm keeps it, enough to read a frame back: printable characters one cell each, SGR
 * ignored, and the pending wrap: after a character lands in the last column the cursor stays there, and
 * an erase then starts at it (`ESC[K`, `ESC[J`), as in xterm, iTerm2 and Ghostty. CR clears the wait.
 */
function screenOf(cols: number, rows: number, written: string, before?: readonly string[]): string[] {
  const grid = Array.from({ length: rows }, (_, r) => [...(before?.[r] ?? '').padEnd(cols, ' ').slice(0, cols)]);
  let r = 0;
  let c = 0;
  let wrapping = false;
  const erase = (row: number, from: number) => {
    for (let k = from; k < cols; k += 1) (grid[row] as string[])[k] = ' ';
  };
  for (const token of written.match(/\u001b\[[0-9;?]*[@-~]|[^]/gu) ?? []) {
    if (token === '\u001b[H') [r, c, wrapping] = [0, 0, false];
    else if (token === '\u001b[K') erase(r, c);
    else if (token === '\u001b[2K') erase(r, 0);
    else if (token === '\u001b[J') for (let k = r; k < rows; k += 1) erase(k, k === r ? c : 0);
    else if (token.startsWith('\u001b[')) continue; // SGR
    else if (token === '\r') [c, wrapping] = [0, false];
    else if (token === '\n') r = Math.min(rows - 1, r + 1);
    else {
      // A wide character takes two cells: the right one is '' (as `compose` keeps it), and one that
      // wouldn't fit wraps first, as a terminal does.
      const size = cells(token);
      if (wrapping || (size === 2 && c === cols - 1)) [r, c, wrapping] = [Math.min(rows - 1, r + 1), 0, false];
      (grid[r] as string[])[c] = token;
      if (size === 2) (grid[r] as string[])[c + 1] = '';
      c += size;
      if (c >= cols) [c, wrapping] = [cols - 1, true];
    }
  }
  return grid.map((row) => row.join(''));
}

test('a full-width frame keeps its last column (Alex 2026-11-30: the clock and the right borders were cut)', () => {
  const rows = ['view line 08:43', '┌─ pane ──────┐', '│ DONE       │', '└─────────────┘'].map((row) => row.padEnd(15, '·').slice(0, 15));
  assert.deepEqual(screenOf(15, 4, paintScreen(rows, 15)), rows);
  // The control: the painter before the fix erased after each row, and the model shows the cut.
  const before = `\u001b[H${rows.map((row) => `${row}\u001b[K`).join('\r\n')}\u001b[J`;
  assert.deepEqual(screenOf(15, 4, before).map((row) => row.at(-1)), [' ', ' ', ' ', ' ']);
});

/**
 * Every state a terminal may present while a frame is written, as the screen model reads it. A terminal
 * can paint between any two bytes, except inside a synchronized update (`ESC[?2026h` to `ESC[?2026l`),
 * which it holds until the update ends. Cut points are between tokens, so an escape is never split.
 */
function presentable(cols: number, rows: number, written: string, before: readonly string[]): string[][] {
  const tokens = written.match(/\u001b\[[0-9;?]*[@-~]|[^]/gu) ?? [];
  const states: string[][] = [];
  let held = false;
  for (let n = 0; n <= tokens.length; n += 1) {
    if (!held) states.push(screenOf(cols, rows, tokens.slice(0, n).join(''), before));
    const token = tokens[n];
    if (token === '\u001b[?2026h') held = true;
    if (token === '\u001b[?2026l') held = false;
  }
  return states;
}

test('a redrawn frame never shows a row half-drawn (Alex 2026-12-02: rows flickered at random)', () => {
  // The same frame drawn over itself: every state the terminal may show must be that frame. Unsynchronized,
  // each row is blank between its erase and its text, and iTerm2 3.7.7 showed that blank on a random row.
  const rows = ['view line 08:43', '┌─ pane ──────┐', '│ DONE       │', '└─────────────┘'].map((row) => row.padEnd(15, '·').slice(0, 15));
  const states = presentable(15, 4, paintScreen(rows, 15, 4), rows);
  assert.ok(states.length >= 2, 'the states before and after the frame are both presentable');
  for (const state of states) assert.deepEqual(state, rows);
});

/** The painter before 2026-12-21: each row erased, then drawn, and everything below the last row erased. */
const erasingPaint = (rows: readonly string[]) => `\u001b[?2026h\u001b[H${rows.slice(0, -1).map((row) => `\u001b[2K${row}\r\n`).join('')}\u001b[J${rows.at(-1) ?? ''}\u001b[?2026l`;
const unsynchronized = (written: string) => written.replaceAll('\u001b[?2026h', '').replaceAll('\u001b[?2026l', '');
const blankRows = (state: readonly string[]) => state.flatMap((row, n) => (row.trim() === '' ? [n] : []));

test('with synchronized output ignored (tmux without `sync`), no state between two frames has a blank row (Alex 2026-12-21)', () => {
  const a = ['view line 08:43', '┌─ pane ──────┐', '│ one        │', '└─────────────┘'].map((row) => row.padEnd(15, '·').slice(0, 15));
  const b = ['view line 08:44', '┌─ pane ──────┐', '│ two        │', '└─────────────┘'].map((row) => row.padEnd(15, '·').slice(0, 15));
  const seen = (paint: (rows: readonly string[]) => string) => presentable(15, 4, unsynchronized(paint(b)), a).flatMap(blankRows);
  assert.deepEqual(seen((rows) => paintScreen(rows, 15, 4)), [], 'no row is ever blank');
  // The control: the erasing painter shows a blank row at every row, so the check can fail.
  assert.ok(seen(erasingPaint).length >= 3, `the erasing painter blanks rows: ${seen(erasingPaint)}`);
});

test('a frame of shorter rows over a longer one leaves no residue of it, and none of its states shows a blank row', () => {
  const a = ['x'.repeat(12), 'y'.repeat(12), 'z'.repeat(12), 'w'.repeat(12)];
  // What `screenRows` gives: trailing blanks dropped, so rows of different lengths.
  const b = ['ab', 'cdef', '', 'g'];
  const painted = unsynchronized(paintScreen(b, 12, 4));
  assert.deepEqual(screenOf(12, 4, painted, a), b.map((row) => row.padEnd(12)));
  assert.deepEqual(presentable(12, 4, painted, a).flatMap(blankRows).filter((n) => n !== 2), [], 'only the row that is blank in the frame is ever blank');
  // The control: without the pad the residue shows.
  const unpadded = `\u001b[H${b.join('\r\n')}`;
  assert.deepEqual(screenOf(12, 4, unpadded, a)[0], 'abxxxxxxxxxx');
  // And a frame of fewer rows than the screen has: the rows below are drawn blank, not left.
  assert.deepEqual(screenOf(12, 4, paintScreen(['ab'], 12, 4), a), ['ab'.padEnd(12), ' '.repeat(12), ' '.repeat(12), ' '.repeat(12)]);
});

test('the last column survives with no erase: a border, a wide character at the edge, and a styled last cell', () => {
  const cols = 10;
  const stale = Array.from({ length: 4 }, () => 'x'.repeat(cols));
  const red = (text: string) => `\u001b[31m${text}\u001b[0m`;
  const rows = ['┌────────┐', `${'ab'}${'c'.repeat(6)}世`, `${red('abcdefghi')}${red('Z')}`, `abc${red('  ')}`];
  const shown = screenOf(cols, 4, paintScreen(rows, cols, 4), stale);
  assert.equal(shown[0], '┌────────┐', 'the corners');
  assert.equal(shown[1], `abcccccc世`, 'a wide character ending exactly at the edge');
  assert.equal(shown[2], 'abcdefghiZ', 'a styled last cell');
  assert.equal(shown[3], 'abc       ', 'a short row ending in styled blanks, padded');
  // A row's pad is measured in cells: a wide character counts two, and the SGR counts none.
  assert.equal(paintScreen([`世${red('a')}`], 6), `\u001b[?2026h\u001b[H世${red('a')}   \u001b[?2026l`);
  // A style left open is closed before the pad, so the pad isn't drawn in it.
  assert.equal(paintScreen(['\u001b[31mab'], 4), '\u001b[?2026h\u001b[H\u001b[31mab\u001b[0m  \u001b[?2026l');
});

test('a real frame reads back whole, last column included', () => {
  const rows = replayed(session(), { depth: 'none' }).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.ok(rows.length === 10 && rows.every((row) => [...row].length === 80), 'one cell a code point, so the model can read it');
  assert.ok(rows.some((row) => row.at(-1) !== ' '), 'something is drawn in the last column');
  assert.deepEqual(screenOf(80, 10, paintScreen(rows, 80, 10)), rows);
});

test('a frame leaves nothing of the last behind it: a shorter row, and the rows below a shorter frame', () => {
  const stale = ['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(10), 'x'.repeat(10)];
  assert.deepEqual(screenOf(10, 4, paintScreen(['ab', 'cd'], 10, 4), stale), ['ab'.padEnd(10), 'cd'.padEnd(10), ' '.repeat(10), ' '.repeat(10)]);
});

const frames = (written: readonly string[]) => written.filter((w) => w.startsWith('\u001b[?2026h\u001b[H'));
const caughtUp = (advance: (ms: number) => unknown, queue: readonly { ms: number }[]) => {
  for (let n = 0; n < 10 && queue[0]?.ms === 0; n += 1) advance(0);
};

test('live, a line that arrives is drawn at the next poll', () => {
  const home = session();
  // A lone agent takes `focus`; the terminal is tall enough to show its action without scrolling (U14).
  const { io, screen, advance, queue } = fakeIo(80, 30);
  const view = run(io, follower(home));
  caughtUp(advance, queue);
  const before = frames(screen.written).length;
  const line = { type: 'assistant', uuid: 'a2', timestamp: at(3), message: { id: 'm2', usage, content: [{ type: 'tool_use', id: 't2', name: 'Grep', input: { pattern: 'x' } }] } };
  appendFileSync(agentFile(home), `${JSON.stringify(line)}\n`);
  advance(POLL_MS);
  assert.equal(frames(screen.written).length, before + 1, 'drawn on arrival, not a second later');
  assert.ok(frames(screen.written).at(-1)?.includes('Grep'), 'and the frame shows it');
  view.stop(0);
});

test('a live frame shows time passing: an open call reads in tool, with its age (D136)', () => {
  const { io, screen, advance, queue } = fakeIo(80, 8);
  const view = run(io, follower(session()));
  caughtUp(advance, queue);
  advance(30_000); // the Read opened at 2 s; now 33 s
  assert.ok(frames(screen.written).at(-1)?.includes('◷ IN TOOL 31s'), frames(screen.written).at(-1));
  advance(30_000);
  assert.ok(frames(screen.written).at(-1)?.includes('◷ IN TOOL 1m'), frames(screen.written).at(-1));
  view.stop(0);
});

test('nothing runs after stop: the next poll is cancelled', () => {
  const { io, screen, advance, queue } = fakeIo();
  const view = run(io, follower(session()));
  assert.ok(queue.some((item) => item.live), 'a poll is waiting, or this proves nothing');
  view.stop(0);
  assert.equal(queue.filter((item) => item.live).length, 0, 'stop cancels it');
  const written = screen.written.length;
  for (let n = 0; n < 5; n += 1) advance(POLL_MS);
  assert.equal(screen.written.length, written);
});

test('nothing runs after stop even when a timer cannot be cancelled', () => {
  const { io, screen, advance } = fakeIo();
  const stubborn: Io = { ...io, later: (next, ms) => io.later(next, ms) && { cancel: () => undefined } };
  const view = run(stubborn, follower(session()));
  view.stop(0);
  const written = screen.written.length;
  for (let n = 0; n < 5; n += 1) advance(POLL_MS);
  assert.equal(screen.written.length, written, 'a tick after stop draws nothing');
});

test('a terminal that refuses writes still ends the view, once, with 1, keyboard released', async () => {
  const { io, screen, keyboard } = fakeIo();
  let calls = 0;
  screen.write = (text: string) => {
    calls += 1;
    if (calls > 1) throw new Error('EIO');
    screen.written.push(text);
    return true;
  };
  const view = run(io, follower(session()));
  assert.equal(await view.done, 1);
  assert.match(String(view.failure()), /EIO/);
  assert.equal(keyboard.raw, false);
  assert.equal(keyboard.paused, true);
  assert.equal(keyboard.listenerCount('data'), 0);
  assert.equal(screen.listenerCount('resize'), 0);
});

test('a keyboard that refuses to leave raw mode still gets the screen back', async () => {
  const { io, screen, keyboard } = fakeIo();
  const view = run(io, follower(session()));
  keyboard.setRawMode = (raw: boolean) => {
    if (!raw) throw new Error('gone');
    keyboard.raw = raw;
  };
  keyboard.emit('data', 'q');
  assert.equal(await view.done, 0);
  assert.equal(screen.written.at(-1), LEAVE);
});

test('a resize that fails to draw ends the view with 1 and gives the terminal back', async () => {
  const { io, screen } = fakeIo();
  const f = follower(session());
  const view = run(io, f);
  f.draw = () => {
    throw new Error('bad frame');
  };
  screen.emit('resize');
  assert.equal(await view.done, 1);
  assert.match(String(view.failure()), /bad frame/);
  assert.equal(screen.written.at(-1), LEAVE);
});

test('a keyboard that is not a terminal is never put in raw mode', async () => {
  const { io, keyboard } = fakeIo();
  Object.assign(keyboard, { isTTY: false, setRawMode: undefined });
  const view = run(io, follower(session()));
  keyboard.emit('data', 'q');
  assert.equal(await view.done, 0, 'no throw from a missing setRawMode');
});

test('Q quits like q', async () => {
  const { io, keyboard } = fakeIo();
  const view = run(io, follower(session()));
  keyboard.emit('data', 'Q');
  assert.equal(await view.done, 0);
});

test('with nothing wrong the view line says no hooks, in those words and without a warning (D132, D135)', () => {
  const f = follower(session());
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  const line = f.draw({ cols: 120, rows: 3 }, T0)[0] ?? '';
  assert.ok(line.includes(' · no hooks · '), line);
  assert.ok(!line.includes('⚠'), line);
});

test('live, a backlog that needs more polls draws once it is read, not every poll', () => {
  const { io, screen, advance, queue } = fakeIo();
  const f = follower(session());
  const view = run(io, f);
  caughtUp(advance, queue);
  const settled = frames(screen.written).length;
  // Draws are counted where the view is asked for one: a frame equal to the last is not written again.
  let draws = 0;
  const drawn = f.draw.bind(f);
  f.draw = (viewport, wallMs) => ((draws += 1), drawn(viewport, wallMs));
  f.step = () => ({ more: true, changed: true });
  for (let n = 0; n < 5; n += 1) advance(0);
  assert.equal(draws, 0, 'mid-backlog, under a second: no frame per poll');
  assert.equal(frames(screen.written).length, settled);
  f.step = () => ({ more: false, changed: true });
  advance(0);
  assert.equal(draws, 1, 'the backlog read: one frame');
  view.stop(0);
});

test('a terminal that refuses the first write ends the view with 1 instead of throwing', async () => {
  const { io, screen, keyboard } = fakeIo();
  screen.write = () => {
    throw new Error('EBADF');
  };
  let view: ReturnType<typeof run> | undefined;
  assert.doesNotThrow(() => {
    view = run(io, follower(session()));
  });
  assert.equal(await view?.done, 1);
  assert.match(String(view?.failure()), /EBADF/);
  assert.equal(keyboard.listenerCount('data'), 0);
});

// The shapes `sgr` writes, and no other: a foreground (truecolor, 256 or one of the sixteen), optionally
// followed by a ground of the same kind. A ground alone is never written (run #29).
const FG = '(?:38;2;\\d{1,3};\\d{1,3};\\d{1,3}|38;5;\\d{1,3}|3[0-7]|9[0-7])';
const BG = '(?:48;2;\\d{1,3};\\d{1,3};\\d{1,3}|48;5;\\d{1,3}|4[0-7]|10[0-7])';
const SGR = new RegExp(`^\\u001b\\[${FG}(?:;${BG})?m$`);

// U13b. The only escape codes on screen are the painter's: the screen's own, and SGR from `sgr`: the state
// table's foreground-and-ground pairs, a grounded pane's pairs, and a lone foreground for the grey and a kept
// accent on the terminal's background (recorder spec §7.3).
const SCREEN_CODES = new Set(['\u001b[?2026h', '\u001b[?2026l', '\u001b[H', '\u001b[2K', '\u001b[J', '\u001b[0m']);
const escapes = (text: string) => text.match(/\u001b(\[[0-9;?]*[ -/]*[@-~]|.)/gu) ?? [];

function replayed(home: string, options = {}) {
  const f = follower(home, options);
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  return f;
}

test('with no depth the follower draws plain text, and with one it colours the state cell', () => {
  const plainRows = replayed(session()).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.ok(plainRows.every((row) => !row.includes('\u001b')), plainRows.join('\n'));
  const none = replayed(session(), { depth: 'none' }).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.deepEqual(none, plainRows);
  const rows = replayed(session(), { depth: 'ansi16' }).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.ok(rows.some((row) => row.includes('\u001b[37;40m● ')), rows.join('\n'));
  // Every row ends in the default style, so clearing to its end paints no ground.
  for (const row of rows) assert.equal(escapes(row).at(-1) ?? '\u001b[0m', '\u001b[0m', `a row ends plain: ${JSON.stringify(row)}`);
  // Uncoloured, the rows are the plain ones.
  assert.deepEqual(rows.map((row) => row.replace(/\u001b\[[0-9;]*m/g, '').trimEnd()), plainRows);
});

test('--plain keeps colour: a plain shell at 16 colours still draws a themed pane on its ground (D251)', () => {
  const socrates = JSON.parse(readFileSync(new URL('../../test/fixtures/socrates.theme.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  // Bound to the session's one agent by its name, so the lone agent opens on Socrates' ground.
  const theme = { ...socrates, agent: { name: 'scout' } } as never;
  const rows = replayed(session(), { plain: true, depth: 'ansi16', themes: [{ source: 'user', theme }] }).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  // Socrates' ink on its ground at 16 colours: white on black.
  assert.ok(rows.some((row) => row.includes('\u001b[37;40m')), rows.join('\n'));
  // `plain` is words, not colour: the same frame at `none` has no escape at all.
  const none = replayed(session(), { plain: true, depth: 'none', themes: [{ source: 'user', theme }] }).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.ok(none.every((row) => !row.includes('\u001b')));
});

test('no escape reaches the screen but the painter’s, whatever an agent names itself', () => {
  const home = session();
  const meta = join(home, 'projects', '-w', SID, 'subagents', `agent-${AGENT}.meta.json`);
  writeFileSync(meta, JSON.stringify({ agentType: 'x\u001b[2J\u001b]0;pwn\u0007\u009b31my' }));
  for (const depth of ['truecolor', 'ansi256', 'ansi16', 'none'] as const) {
    const out = paintScreen(replayed(home, { depth }).draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 3)), 80, 10);
    assert.ok(!out.includes('\u009b') && !out.includes('\u0007'), depth);
    const strays = escapes(out).filter((code) => !SCREEN_CODES.has(code) && !SGR.test(code));
    assert.deepEqual(strays, [], depth);
    assert.ok(escapes(out).some((code) => code.endsWith('m')) === (depth !== 'none'), `${depth} colours iff it has a depth`);
  }
  // The SGR shapes admit what sgr writes and nothing near it.
  for (const code of ['\u001b[38;2;1;2;3m', '\u001b[38;5;245m', '\u001b[90m', '\u001b[37;40m', '\u001b[38;2;1;2;3;48;2;4;5;6m', '\u001b[38;5;1;48;5;2m']) assert.ok(SGR.test(code), JSON.stringify(code));
  for (const code of ['\u001b[22m', '\u001b[39m', '\u001b[48;5;16m', '\u001b[38;2;1m', '\u001b[38;5;1;2;3;4;5m', '\u001b[1m', '\u001b[40m']) assert.ok(!SGR.test(code), JSON.stringify(code));
  // The audit can fail: a planted code is caught.
  assert.deepEqual(
    escapes(`a\u001b[2Jb`).filter((code) => !SCREEN_CODES.has(code)),
    ['\u001b[2J'],
  );
});

// U14 (D82): reach and scroll, through the follower, against the frame it last drew.
function fleet(n: number): { home: string; ids: string[] } {
  const home = session();
  const dir = join(home, 'projects', '-w', SID, 'subagents');
  const ids = [AGENT];
  for (let k = 1; k < n; k += 1) {
    const id = `a16c5fbf1e4add${String(k).padStart(3, '0')}`;
    ids.push(id);
    writeFileSync(join(dir, `agent-${id}.meta.json`), JSON.stringify({ agentType: `scout-${k}` }));
    const body = [
      { type: 'user', uuid: `u${k}`, timestamp: at(1), message: { content: 'look around' } },
      { type: 'assistant', uuid: `a${k}`, timestamp: at(2), message: { id: `m${k}`, usage, content: [{ type: 'tool_use', id: `t${k}`, name: 'Read', input: { file_path: '/w/a.ts' } }] } },
    ];
    writeFileSync(join(dir, `agent-${id}.jsonl`), body.map((l) => `${JSON.stringify(l)}\n`).join(''));
  }
  return { home, ids };
}
const WALL = Date.UTC(2026, 10, 7, 0, 0, 3);

test('a key before any frame has nothing to act on', () => {
  const f = replayed(session());
  f.press('next');
  f.press('open');
  assert.deepEqual(f.selection, {});
});

test('the grid cursor starts on the first drawn pane and walks only drawn panes', () => {
  const { home, ids } = fleet(30);
  const f = replayed(home);
  const rows = f.draw({ cols: 80, rows: 10 }, WALL);
  assert.ok(rows[0]?.includes('off screen'), rows[0]);
  assert.ok(rows.some((row) => row.startsWith('▸ ')), 'the cursor is drawn before any key');
  const drawn = new Set<string>();
  for (let k = 0; k < 40; k += 1) {
    f.press('next');
    f.draw({ cols: 80, rows: 10 }, WALL);
    drawn.add(f.selection.cursor as string);
  }
  assert.ok(drawn.size > 1 && drawn.size < ids.length, `walked ${drawn.size} of ${ids.length}`);
});

test('in an open pane, next reaches every agent, the off-screen ones too', () => {
  const { home, ids } = fleet(30);
  const f = replayed(home);
  f.draw({ cols: 80, rows: 10 }, WALL);
  f.press('open');
  const reached = new Set<string>();
  for (let k = 0; k < ids.length; k += 1) {
    f.draw({ cols: 80, rows: 10 }, WALL);
    reached.add(f.selection.selected as string);
    f.press('next');
  }
  assert.deepEqual([...reached].sort(), [...ids].sort());
  f.press('close');
  assert.equal(f.selection.selected, null);
});

test('an open pane scrolls no further than paint drew, and says what is below', () => {
  const { home } = fleet(3);
  const f = replayed(home);
  const size = { cols: 80, rows: 8 };
  f.draw(size, WALL);
  f.press('open');
  const first = f.draw(size, WALL);
  assert.ok(first.some((row) => /↓ \d+ more/.test(row)), first.join('\n'));
  for (let k = 0; k < 50; k += 1) {
    f.press('page_down');
    f.draw(size, WALL);
  }
  const end = f.selection.scroll as number;
  assert.ok(end > 0 && end < 50, `stopped at ${end}`);
  f.press('down');
  assert.equal(f.selection.scroll, end, 'no further');
  const atEnd = f.draw(size, WALL);
  assert.ok(!atEnd.some((row) => /↓/.test(row)), 'nothing below at the end');
  // D143: the last page is a full one, so no row inside the box is blank.
  const top = atEnd.findIndex((row) => row.startsWith('┌') || row.startsWith('┏'));
  const bottom = atEnd.findIndex((row, k) => k > top && (row.startsWith('└') || row.startsWith('┗')));
  const inside = atEnd.slice(top + 1, bottom).map((row) => row.slice(1, -1).trim());
  assert.ok(inside.length > 0 && inside.every((row) => row !== ''), JSON.stringify(inside));
  f.press('page_up');
  assert.ok((f.selection.scroll as number) < end);
});

test('a page is the open pane’s inside, and a scroll left past a shrunken pane starts from its end', () => {
  const { home } = fleet(3);
  const f = replayed(home);
  const wide = { cols: 80, rows: 8 };
  f.draw(wide, WALL);
  f.press('open');
  f.draw(wide, WALL);
  f.press('page_down');
  // 7 rows below the view line; the other two agents take a strip of 2 under its heading (D180); the
  // box keeps 4, so 2 inside.
  assert.equal(f.selection.scroll, 2);
  const endAt = (size: { cols: number; rows: number }) => {
    for (let k = 0; k < 50; k += 1) {
      f.press('page_down');
      f.draw(size, WALL);
    }
    return f.selection.scroll as number;
  };
  // At 11 columns the tally can't print whole, so it drops (D128), and the token legend has no room for its
  // names on two lines (D175; at 12 it has, since the legend starts under the caption, D182), so the pane
  // draws fewer lines.
  const narrow = { cols: 11, rows: 8 };
  f.draw(narrow, WALL);
  const short = endAt(narrow);
  const long = endAt(wide);
  assert.ok(long > short, `the precondition: a wide pane draws more lines (${long} > ${short})`);
  f.draw(narrow, WALL);
  f.press('up');
  assert.equal(f.selection.scroll, short - 1, 'one up from the narrow pane’s end, not from the wide one’s');
});

test('a cursor left on a pane the grid no longer draws falls back to the first', () => {
  const { home } = fleet(30);
  const f = replayed(home);
  const size = { cols: 80, rows: 10 };
  f.draw(size, WALL);
  f.press('open');
  f.draw(size, WALL);
  f.press('prev');
  f.draw(size, WALL);
  f.press('close');
  const rows = f.draw(size, WALL);
  assert.equal(rows.filter((row) => row.startsWith('▸ ') || row.includes('━')).length, 1, rows.join('\n'));
});

test('keys in one chunk land where the same keys drawn one by one land', () => {
  const { home } = fleet(30);
  const size = { cols: 80, rows: 10 };
  const keysFor: Action[] = ['next', 'next', 'open', 'next', 'page_down', 'close', 'prev'];
  const stepped = replayed(home);
  stepped.draw(size, WALL);
  const together = replayed(home);
  together.draw(size, WALL);
  for (const key of keysFor) {
    stepped.press(key);
    stepped.draw(size, WALL);
    together.press(key);
  }
  together.draw(size, WALL);
  assert.deepEqual(together.selection, stepped.selection);
  assert.notEqual(stepped.selection.cursor, undefined);
});

// U15: reports, read through the follower from real transcript files (spec §5.2.5, §7.1, D93, D100).
const say = (s: number, ...content: object[]) => ({ type: 'assistant', uuid: `r${s}`, timestamp: at(s), message: { id: `mr${s}`, usage, content } });
/** A handback stops the agent at its result, as a real transcript records it. */
const handedBack = (s: number, message: string) => [
  say(s, { type: 'tool_use', id: `hb${s}`, name: 'SubagentHandback', input: { message } }),
  { type: 'user', uuid: `hr${s}`, timestamp: at(s + 1), message: { content: [{ type: 'tool_result', tool_use_id: `hb${s}`, content: 'ok' }] } },
];
const REPORT = 'All checked.\n\n```json\n{"result":{"decision":"REVISE","summary":"two gaps"},"issues":[{"title":"first gap","severity":"high"},{"title":"second gap"}]}\n```';
// 32 rows, not 24: the open pane's band takes 8 (recorder spec §3.3), and these read the report, not the fit
// at 80×24, which the band's own tests hold, scrolled.
const bigView = { cols: 80, rows: 32 };

test('a stopped agent’s report is read once the poll catches up: findings, verdict and body', () => {
  const f = replayed(session(handedBack(3, REPORT)));
  const rows = f.draw(bigView, WALL + 60_000);
  const text = rows.join('\n');
  assert.ok(text.includes('2 reported'), text);
  assert.ok(text.includes('— REPORT —'), text);
  // The verdict carries the source its fact names, and the body's label says the same (recorder spec §6.6).
  assert.ok(text.includes('(handback) REVISE: two gaps'), text);
  const label = rows.findIndex((row) => /^│handback\s*│$/.test(row));
  assert.ok(label > 0 && rows.slice(label).some((row) => row.includes('All checked.')), 'the body, under its source, in the open pane');
});

test('a running agent’s text is never read as a report', () => {
  const f = replayed(session([say(3, { type: 'text', text: 'halfway there' })]));
  const text = f.draw(bigView, Date.UTC(2026, 10, 7, 0, 0, 4)).join('\n');
  assert.ok(text.includes('FINDINGS pending   REPORT pending') && !text.includes('ready'), text);
  assert.ok(!text.includes('halfway there'), 'no body for a working agent');
});

test('a stalled agent with no stop opens to its final text, labelled, and makes no report (D100)', () => {
  const f = replayed(session([say(3, { type: 'text', text: 'last words before the silence' })]));
  const text = f.draw(bigView, Date.UTC(2026, 10, 7, 0, 30, 0)).join('\n');
  assert.ok(text.includes('STALLED'), text);
  assert.ok(text.includes('read with no stop: final text'), text);
  assert.ok(text.includes('last words before the silence'), text);
  // The tail takes the states line's place (§6.6 live 2); no report was made, so no rule and no count.
  assert.ok(!text.includes('— REPORT —') && !text.includes('reported') && !text.includes('REPORT ready'), 'no report_ready');
});

test('a report is read again when the file grows after the stop, and the new one replaces it', () => {
  const home = session(handedBack(3, REPORT));
  const f = replayed(home);
  const first = f.draw(bigView, WALL + 60_000).join('\n');
  assert.ok(first.includes('2 reported') && first.includes('REVISE: two gaps'), first);
  const second = 'Done again.\n\n```json\n{"decision":"PASS","issues":[{"title":"one left"}]}\n```';
  appendFileSync(agentFile(home), handedBack(5, second).map((l) => `${JSON.stringify(l)}\n`).join(''));
  for (let k = 0; k < 3; k += 1) f.step();
  const text = f.draw(bigView, WALL + 120_000).join('\n');
  // The facts, not only the view: the open pane reads its body fresh, so this checks the new report_ready.
  assert.ok(text.includes('1 reported') && !text.includes('2 reported'), text);
  assert.ok(text.includes('PASS') && !text.includes('REVISE'), text);
});

test('a report whose read was refused is read once the file can be read, nothing new written (ce06b9a4)', () => {
  const home = session([say(3, { type: 'text', text: REPORT })]);
  const f = replayed(home);
  const file = agentFile(home);
  const aside = `${file}.aside`;
  // The stop lands while the transcript's path is a link: O_NOFOLLOW refuses it (a refusal, 'gone'), as root too.
  renameSync(file, aside);
  symlinkSync(aside, file);
  const meta = join(home, 'projects', '-w', SID, 'subagents', `agent-${AGENT}.meta.json`);
  writeFileSync(meta, JSON.stringify({ agentType: 'scout', finished: true }));
  utimesSync(meta, sec(4), sec(4));
  for (let k = 0; k < 3; k += 1) f.step();
  const pending = f.draw(bigView, WALL + 60_000).join('\n');
  assert.ok(/FINDINGS\s+pending/.test(pending) && !pending.includes('reported'), pending);
  // The file can be read again and nothing was written to it: the next idle polls read the report.
  unlinkSync(file);
  renameSync(aside, file);
  for (let k = 0; k < 3; k += 1) f.step();
  const text = f.draw(bigView, WALL + 61_000).join('\n');
  assert.ok(text.includes('2 reported') && text.includes('REVISE: two gaps'), text);
});

test('ship run #87, I-1: a subagents/ folder swapped for a link is read through by neither the report read nor the open pane', () => {
  const home = session([say(3, { type: 'text', text: REPORT })]);
  const f = replayed(home);
  const file = agentFile(home);
  const aside = `${file}.aside`;
  // The first read is refused (a link at the leaf), so the next idle poll reads the report again, as ce06b9a4 does.
  renameSync(file, aside);
  symlinkSync(aside, file);
  const meta = join(dirname(file), `agent-${AGENT}.meta.json`);
  writeFileSync(meta, JSON.stringify({ agentType: 'scout', finished: true }));
  utimesSync(meta, sec(4), sec(4));
  for (let k = 0; k < 3; k += 1) f.step();
  assert.ok(/FINDINGS\s+pending/.test(f.draw(bigView, WALL + 60_000).join('\n')), 'the precondition: no report yet');
  // Now the folder itself: a static link below the projects root, to a folder holding the same agent file name.
  const planted = 'Planted.\n\n```json\n{"result":{"decision":"PLANTED","summary":"from outside"},"issues":[{"title":"outside gap"}]}\n```';
  const outside = dirname(agentFile(session([say(3, { type: 'text', text: planted })])));
  writeFileSync(join(outside, `agent-${AGENT}.meta.json`), JSON.stringify({ agentType: 'scout', finished: true }));
  rmSync(dirname(file), { recursive: true });
  symlinkSync(outside, dirname(file));
  for (let k = 0; k < 3; k += 1) f.step();
  const text = f.draw(bigView, WALL + 61_000).join('\n');
  assert.ok(!text.includes('PLANTED') && !text.includes('Planted.') && !text.includes('outside gap'), text);
  assert.ok(/FINDINGS\s+pending/.test(text) && !text.includes('reported'), 'the report read was refused');
  assert.ok(text.includes('report unavailable: transcript gone'), 'the open pane says why, from its own refused read');
});

test('a report String() would throw on is still read, and the follower never throws (ship run #23)', () => {
  const poisoned = 'Done.\n\n```json\n{"issues":[{"title":"odd one","severity":{"toString":1}}]}\n```';
  const f = replayed(session(handedBack(3, poisoned)));
  const text = f.draw(bigView, WALL + 60_000).join('\n');
  assert.ok(text.includes('1 reported') && text.includes('— REPORT —'), text);
  assert.ok(!f.notices(WALL, WALL).some((n) => n.kind === 'skipped'), 'nothing failed to read');
});

test('a finished agent’s transcript that is gone says so, never a blank pane', () => {
  const home = session(handedBack(3, REPORT));
  const f = replayed(home);
  f.draw(bigView, WALL + 60_000);
  rmSync(agentFile(home));
  const text = f.draw(bigView, WALL + 61_000).join('\n');
  assert.ok(text.includes('report unavailable: transcript gone'), text);
  assert.ok(text.includes('— REPORT —') && text.includes('(handback) REVISE: two gaps'), 'the report read at the stop still stands');
});

test('d9: the verdict\'s prefix and the body\'s label are one value, as the transcript grows (recorder spec §6.6)', () => {
  // Stopped by its meta file, with only a final text: the fact names `final_text`.
  const home = session([say(3, { type: 'text', text: REPORT })]);
  writeFileSync(join(home, 'projects', '-w', SID, 'subagents', `agent-${AGENT}.meta.json`), JSON.stringify({ agentType: 'scout', finished: true }));
  const f = replayed(home);
  const first = f.draw(bigView, WALL + 60_000);
  assert.ok(first.join('\n').includes('(final text) REVISE: two gaps'), first.join('\n'));
  assert.ok(first.some((row) => /^│final text\s*│$/.test(row)), 'the body under the fact\'s source');
  // A handback lands after the stop (a sibling could write one, run #35 A1): a new fact, and both say it.
  appendFileSync(agentFile(home), handedBack(5, 'Done.\n\n```json\n{"decision":"PASS"}\n```').map((l) => `${JSON.stringify(l)}\n`).join(''));
  for (let k = 0; k < 3; k += 1) f.step();
  const second = f.draw(bigView, WALL + 120_000);
  assert.ok(second.join('\n').includes('(handback) PASS'), second.join('\n'));
  assert.ok(second.some((row) => /^│handback\s*│$/.test(row)) && !second.some((row) => /^│final text\s*│$/.test(row)), second.join('\n'));
});

test('d9: a fact naming a handback over a transcript with none draws its verdict and `report unavailable: source not found`', () => {
  const home = session(handedBack(3, REPORT));
  const f = replayed(home);
  assert.ok(f.draw(bigView, WALL + 60_000).join('\n').includes('(handback) REVISE: two gaps'));
  // The file rewritten in place, the handback gone, its size kept: no new bytes, so no new fact.
  const file = agentFile(home);
  const before = readFileSync(file, 'utf8');
  const lines = before.split('\n');
  const at3 = lines.findIndex((l) => l.includes('SubagentHandback'));
  const stub = (pad: number) => JSON.stringify({ type: 'assistant', uuid: 'x', timestamp: at(3), message: { content: [{ type: 'text', text: `the final text${' '.repeat(pad)}` }] } });
  lines[at3] = stub(Math.max(0, (lines[at3] as string).length - stub(0).length));
  writeFileSync(file, lines.join('\n'));
  assert.equal(readFileSync(file).length, Buffer.byteLength(before), 'same size');
  const text = f.draw(bigView, WALL + 61_000).join('\n');
  assert.ok(text.includes('(handback) REVISE: two gaps'), 'the fact\'s verdict stands');
  assert.ok(text.includes('report unavailable: source not found'), text);
  assert.ok(!text.includes('the final text'), 'never the final text under the handback\'s verdict');
});

test('d9: the body\'s label: the fact\'s source when there is one, else what the read found (recorder spec §6.6)', () => {
  const read = (source: 'handback' | 'final_text' | 'transcript_tail') => ({ ok: true as const, body: { source, text: 'body', lastMs: null } });
  const label = (...args: Parameters<typeof viewOf>) => viewOf(...args).label;
  // With a fact: its source's word, a tail saying it is not a report.
  assert.equal(label(read('handback'), true, 'handback'), 'handback');
  assert.equal(label(read('final_text'), true, 'final_text'), 'final text');
  assert.equal(label(read('transcript_tail'), true, 'transcript_tail'), 'no report: transcript tail');
  // A fact with no source takes the read's own choice and label: a tail says so, a handback needs none.
  assert.equal(label(read('transcript_tail'), true), 'no report: transcript tail');
  assert.equal(label(read('handback'), true), null);
  // No stop: what was read, said as read with no stop.
  assert.equal(label(read('final_text'), false), 'read with no stop: final text');
  // A failed read says why, never a blank pane.
  assert.equal(label({ ok: false, reason: 'source not found' }, true, 'handback'), 'report unavailable: source not found');
  assert.equal(label({ ok: false, reason: 'gone' }, true), 'report unavailable: transcript gone');
  assert.equal(label({ ok: false, reason: 'changed_shape' }, true), 'report unavailable: transcript changed shape');
});

test('a finished agent with neither a handback nor text opens to its tail, which says it is not a report', () => {
  const home = session([{ type: 'user', uuid: 'tr', timestamp: at(3), message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'file contents here' }] } }]);
  const meta = join(home, 'projects', '-w', SID, 'subagents', `agent-${AGENT}.meta.json`);
  writeFileSync(meta, JSON.stringify({ agentType: 'scout', finished: true }));
  const f = replayed(home);
  const text = f.draw(bigView, WALL + 60_000).join('\n');
  assert.ok(text.includes('no report: transcript tail'), text);
  assert.ok(text.includes('file contents here'));
});

test('an off-screen agent’s report is reached by keys alone (D84)', () => {
  const { home, ids } = fleet(30);
  const last = ids.at(-1) as string;
  const file = join(home, 'projects', '-w', SID, 'subagents', `agent-${last}.jsonl`);
  appendFileSync(file, handedBack(3, REPORT).map((l) => `${JSON.stringify(l)}\n`).join(''));
  const f = replayed(home);
  const size = { cols: 80, rows: 10 };
  const grid = f.draw(size, WALL + 60_000);
  assert.ok(!grid.join('\n').includes('scout-29'), 'the reporting agent is off screen');
  f.press('open');
  for (let k = 0; k < ids.length && f.selection.selected !== last; k += 1) {
    f.draw(size, WALL + 60_000);
    f.press('next');
  }
  assert.equal(f.selection.selected, last, 'next walked the open pane to it');
  // The pane is a few lines tall here: the body is below, and the page key reaches it.
  let reached = false;
  for (let k = 0; k < 20 && !reached; k += 1) {
    reached = f.draw(size, WALL + 60_000).some((row) => row.includes('All checked.'));
    if (!reached) f.press('page_down');
  }
  assert.ok(reached, 'paging the open pane reached its report');
});

test('an open pane walks the list’s order: working agents first, then finished ones newest first (D173)', () => {
  // Alex, 2026-11-12: from dx-validator, next opened wittgenstein, which sat two rows further down. The walk
  // went by spawn order while the list below the pane reads attention first and finished newest first.
  const { home, ids } = fleet(6);
  const dir = join(home, 'projects', '-w', SID, 'subagents');
  // Finished out of spawn order: the third at 5 s, the second at 7 s, the fifth at 9 s.
  for (const [k, s] of [[2, 5], [1, 7], [4, 9]] as const) {
    appendFileSync(join(dir, `agent-${ids[k]}.jsonl`), handedBack(s, 'done').map((l) => `${JSON.stringify(l)}\n`).join(''));
  }
  const f = replayed(home);
  const size = { cols: 80, rows: 24 };
  f.draw(size, WALL + 60_000);
  f.press('open');
  const walked: string[] = [];
  for (let k = 0; k < ids.length; k += 1) {
    f.draw(size, WALL + 60_000);
    walked.push(f.selection.selected as string);
    f.press('next');
  }
  // Working ones in spawn order, where equal times go by id (the session's own agent ends `b06`, after `003`
  // and `005`); then the finished ones newest first: the fifth, the second, the third.
  const expected = [ids[3], ids[5], ids[0], ids[4], ids[1], ids[2]] as string[];
  const start = expected.indexOf(walked[0] as string);
  assert.deepEqual(walked, [...expected.slice(start), ...expected.slice(0, start)], 'the list’s order, from wherever it opened');
});

// --- U17: the spool, and what the install looks like -------------------------------------------

const spoolOf = (home: string, ...lines: (object | string)[]) => {
  const path = join(home, 'spool.jsonl');
  appendFileSync(path, lines.map((l) => `${typeof l === 'string' ? l : JSON.stringify(l)}\n`).join(''));
  return path;
};
const sec = (s: number) => Date.UTC(2026, 10, 7, 0, 0, s) / 1000;
const hooksAre = (state: 'none' | 'ok' | 'dead' | 'drift' | 'outdated' | 'refused' | 'unreadable' | 'disabled') => ({ state: () => state });
const settle = (f: Follower) => {
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
};

test('a PermissionRequest from the spool blocks its agent, and a SessionEnd ends the session', () => {
  const home = session();
  const spool = spoolOf(home, { event: 'PermissionRequest', t_recv: sec(3), payload: { session_id: SID, agent_id: AGENT, tool_name: 'Bash' } });
  const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f);
  const rows = f.draw({ cols: 80, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 9));
  assert.ok(rows.some((r) => /blocked/i.test(r)), rows.join('\n'));
  assert.equal(f.health().hooks, true);
  assert.deepEqual(f.notices(0, 0).filter((n) => n.kind === 'hooks'), [], 'a live install says nothing');
  appendFileSync(spool, `${JSON.stringify({ event: 'SessionEnd', t_recv: sec(10), payload: { session_id: SID, reason: 'prompt_input_exit' } })}\n`);
  f.step();
  const after = f.draw({ cols: 120, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 11))[0] ?? '';
  assert.ok(after.includes('session ended: prompt_input_exit'), after);
});

test('an agent stopped only by the session end reports at the end, not at 0, and born_t stays (tracker run #21)', () => {
  const home = session();
  // No line of this agent's transcript carries a time, and nothing but the session end stops it.
  writeFileSync(agentFile(home), `${JSON.stringify({ type: 'assistant', uuid: 'x1', message: { id: 'mx', usage, content: [{ type: 'text', text: 'all done' }] } })}\n`);
  const spool = spoolOf(home, { event: 'PermissionRequest', t_recv: sec(3), payload: { session_id: SID, agent_id: AGENT, tool_name: 'Bash' } }, { event: 'SessionEnd', t_recv: sec(10), payload: { session_id: SID, reason: 'other' } });
  const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f);
  const { facts } = f.pipeline;
  assert.ok(facts.ends.length > 0, 'the precondition: the session has ended');
  const life = facts.instances.get(AGENT)?.life;
  assert.equal(life?.born_t, sec(3) * 1000, 'born at its first event, not folded down to 0');
});

test('a spool line that is not what the hook writes is skipped and counted, never read', () => {
  const home = session();
  const OTHER_SID = 'bbbbbbbb-0000-4000-8000-000000000002';
  const spool = spoolOf(
    home,
    'not json',
    { event: 'PreToolUse', t_recv: sec(3), payload: { session_id: SID, agent_id: AGENT } },
    { event: 'PermissionRequest', t_recv: 'soon', payload: { session_id: SID, agent_id: AGENT } },
    // A hook writes a real time: zero and a negative one are not, and must not become a BLOCKED at 1970.
    { event: 'PermissionRequest', t_recv: 0, payload: { session_id: SID, agent_id: AGENT } },
    { event: 'PermissionRequest', t_recv: -5, payload: { session_id: SID, agent_id: AGENT } },
    // Nor is one past the last time a `Date` holds (ship run #83).
    { event: 'PermissionRequest', t_recv: 8.65e12, payload: { session_id: SID, agent_id: AGENT } },
    { event: 'PermissionRequest', t_recv: sec(3), payload: { session_id: OTHER_SID, agent_id: AGENT } },
    { event: 'PermissionRequest', t_recv: sec(3), payload: { session_id: SID, agent_id: '../x' } },
  );
  const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f);
  const rows = f.draw({ cols: 120, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 9));
  assert.ok(!rows.some((r) => /blocked/i.test(r)), rows.join('\n'));
  assert.ok(f.notices(0, 0).some((n) => n.text === '8 transcript lines skipped'), JSON.stringify(f.notices(0, 0)));
});

test('the hook state speaks: none and dead say no hooks; drift is a fault that outranks the guess', () => {
  for (const [state, hooks, notice] of [
    ['none', false, 'no hooks'],
    ['dead', false, 'no hooks'],
    ['ok', true, undefined],
    ['drift', true, 'hooks changed · if that was you, run agent-pane hooks install'],
    ['outdated', true, 'hooks outdated: run agent-pane hooks install'],
    ['unreadable', false, "hooks unknown: can't read Claude Code's settings.json"],
    ['refused', false, 'hooks refused: code changed · if that was you, run agent-pane hooks install'],
  ] as const) {
    const f = follower(session(), { hooks: hooksAre(state) });
    f.step();
    const said = f.notices(0, 0).filter((n) => n.kind === 'hooks' || n.kind === 'drift').map((n) => n.text);
    assert.deepEqual(said, notice === undefined ? [] : [notice], state);
    assert.equal(f.health().hooks, hooks, state);
  }
  const f = follower(session(), { hooks: hooksAre('drift') });
  settle(f);
  const line = f.draw({ cols: 120, rows: 3 }, 0)[0] ?? '';
  assert.ok(line.includes('⚠ hooks changed · if that was you'), line);
});

test('PC-7: a follower whose agents’ files are gone says so in the empty view, from what its reader saw', () => {
  const home = session();
  const main = join(home, 'projects', '-w', `${SID}.jsonl`);
  const at = (second: number) => new Date(sec(second) * 1000).toISOString();
  const base = { sessionId: SID, version: '2.1.316' };
  writeFileSync(main, `${[
    { ...base, type: 'assistant', uuid: 'pc7-a', timestamp: at(1), message: { role: 'assistant', content: [{ type: 'tool_use', id: 'pc7', name: 'Agent', input: {} }] } },
    { ...base, type: 'user', uuid: 'pc7-b', timestamp: at(2), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'pc7', content: 'done' }] } },
  ].map((line) => JSON.stringify(line)).join('\n')}\n`);
  rmSync(agentFile(home));
  const f = follower(home);
  settle(f);
  const rows = f.draw({ cols: 120, rows: 5 }, 0).map((row) => row.trim());
  assert.ok(rows.includes("subagents ran, but their files can't be found"), rows.join('\n'));
});

test('while replaying, a spool line moves now, but never past the spool file own time (D111)', () => {
  const home = session();
  const future = { event: 'PermissionRequest', t_recv: sec(3) + 365 * 86_400, payload: { session_id: SID, agent_id: AGENT } };
  const padding = { event: 'SessionEnd', t_recv: sec(4), payload: { session_id: SID, reason: 'x'.repeat(2 * 1024 * 1024) } }; // Past one 1 MiB read.
  const spool = spoolOf(home, future, padding);
  // The agent file is old, so only the spool's own mtime can lift now past its lines.
  utimesSync(agentFile(home), sec(2), sec(2));
  const f = follower(home, { spool });
  const { pipeline } = f;
  const main = join(home, 'projects', '-w', `${SID}.jsonl`);
  // One chunk left for the spool reads 1 MiB: the future line, not all of the padding (DA-2: a read stops at its budget).
  const budget = statSync(main).size + statSync(agentFile(home)).size + 1024 * 1024;
  assert.equal(pipeline.step(budget).more, true);
  const now = pipeline.now(0);
  assert.ok(now > Date.UTC(2026, 10, 7, 0, 0, 2) + 1000, 'the spool line counts as a source time');
  assert.ok(now <= statSync(spool).mtimeMs, 'the file caps it: a year-on line moves now no further');
});

// --- D147, D149: the main thread's prompt ------------------------------------------------------

const mainFile = (home: string) => join(home, 'projects', '-w', `${SID}.jsonl`);
const mainSays = (home: string, ...lines: object[]) => appendFileSync(mainFile(home), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
const mainCall = (s: number, msg: string, id: string) => ({ type: 'assistant', uuid: `ma${s}${id}`, timestamp: at(s), message: { id: msg, usage, content: [{ type: 'tool_use', id, name: 'Write', input: {} }] } });
const mainText = (s: number, msg: string) => ({ type: 'assistant', uuid: `mt${s}`, timestamp: at(s), message: { id: msg, usage, content: [{ type: 'text', text: 'ok' }] } });
/** A Yes carries its source; a No or an Esc writes an is_error result with none (measured 2026-11-09). */
const mainResult = (s: number, id: string, source?: string) => ({
  type: 'user',
  uuid: `mr${s}${id}`,
  timestamp: at(s),
  ...(source === undefined ? {} : { permissionDecision: { decision: 'accept', source } }),
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: source === undefined ? 'rejected' : 'done', ...(source === undefined ? { is_error: true } : {}) }] },
});
const mainInterrupt = (s: number) => ({ type: 'user', uuid: `mi${s}`, timestamp: at(s), message: { content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } });

test('a resume where only the main thread works clears the session-ended notice; no main work after the end leaves it (spec 6.2)', () => {
  const ended = { event: 'SessionEnd', t_recv: sec(10), payload: { session_id: SID, reason: 'prompt_input_exit' } };
  const line = (home: string, say: object[]) => {
    const spool = spoolOf(home, ended);
    const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
    settle(f);
    mainSays(home, ...say);
    f.step();
    return f.draw({ cols: 120, rows: 10 }, Date.UTC(2026, 10, 7, 0, 2, 0))[0] ?? '';
  };
  assert.ok(line(session(), []).includes('session ended: prompt_input_exit'), 'no main activity after the end: it stands');
  assert.ok(line(session(), [mainText(5, 'before')]).includes('session ended: prompt_input_exit'), 'main activity before the end: it stands');
  assert.ok(line(session(), [mainText(10, 'at')]).includes('session ended: prompt_input_exit'), 'at the end is not after it');
  const after = line(session(), [mainText(70, 'resumed')]);
  assert.ok(!after.includes('session ended'), `only the main thread acted, a minute after the end: ${after}`);
  const call = line(session(), [mainCall(70, 'resumed', 'w1')]);
  assert.ok(!call.includes('session ended'), `a main call after the end resumes it too: ${call}`);
  // A later line of a message already seen is no new request, so no tick: only its call dates it. The case above
  // starts a message, whose tick resumes it alone, so it held with the calls never kept (full mutant pass, 12-20).
  const sameMessage = line(session(), [mainText(5, 'm'), mainCall(70, 'm', 'w1')]);
  assert.ok(!sameMessage.includes('session ended'), `a call on a message begun before the end resumes it: ${sameMessage}`);
});
const mainPrompt = (s: number) => ({ event: 'PermissionRequest', t_recv: sec(s), payload: { session_id: SID, tool_name: 'Write' } });

// DA-2 (D311, DB-39): `follow` gains the transcript end, and a spool prompt after an end as activity.
const costState = { type: 'cost-state', sessionId: SID, startTime: at(0), totalCostUSD: 0, totalAPIDuration: 0, totalAPIDurationWithoutRetries: 0, totalDuration: 0, totalToolDuration: 0, totalLinesAdded: 0, totalLinesRemoved: 0, hasUnknownModelCost: false, modelUsage: {} };

test('DA-2: a session closed with no hooks reads session ended: exit, dated by the file, after its agent', () => {
  // Fails on bc7f159: an end came only from the spool.
  const home = session();
  mainSays(home, costState);
  utimesSync(mainFile(home), sec(10), sec(10));
  const f = follower(home, { plain: true });
  settle(f);
  const line = f.draw({ cols: 120, rows: 10 }, Date.UTC(2026, 10, 7, 0, 1, 0))[0] ?? '';
  assert.ok(line.includes('session ended: exit'), line);
  assert.equal(f.pipeline.mainThread.ended, sec(10) * 1000);
});

test('DA-2: a spool prompt after the transcript end clears session ended in follow (DB-39)', () => {
  const home = session();
  mainSays(home, costState);
  utimesSync(mainFile(home), sec(10), sec(10));
  const f = follower(home, { plain: true, spool: spoolOf(home, mainPrompt(20)), hooks: hooksAre('ok') });
  settle(f);
  const line = f.draw({ cols: 120, rows: 10 }, Date.UTC(2026, 10, 7, 0, 1, 0))[0] ?? '';
  assert.ok(!line.includes('session ended'), line);
  assert.ok(line.includes('main ⏸ BLOCKED'), `the prompt after the end stands: ${line}`);
});
const head = (f: Follower, s: number, cols = 160) => f.draw({ cols, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, s))[0] ?? '';

test('a main-thread prompt shows with its call not yet on disk, and goes when a Yes lands (D147, D149)', () => {
  // The order measured live on Claude Code 2.1.316: the spool has the prompt, and the main transcript
  // has no line of the call until the prompt is answered.
  const home = session();
  const spool = spoolOf(home, mainPrompt(3));
  const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.ok(head(f, 9).includes('main ⏸ BLOCKED 6s'), head(f, 9));
  // Still no line of the call, and it stands: a result is what answers it here (the call is D152's case, below).
  f.step();
  assert.ok(head(f, 10).includes('main ⏸ BLOCKED 7s'), head(f, 10));
  mainSays(home, mainResult(12, 'w1', 'user_temporary'));
  f.step();
  assert.ok(!head(f, 13).includes('BLOCKED'), head(f, 13));
});

/** The call's line, stamped at a millisecond offset into the minute: P-W2 had it 36 ms before the prompt. */
const mainCallMs = (ms: number, msg: string, id: string) => ({
  ...mainCall(0, msg, id),
  uuid: `mc${ms}${id}`,
  timestamp: new Date(Date.UTC(2026, 10, 7, 0, 0, 0, ms)).toISOString(),
});

test('a main prompt whose call is on disk before it shows BLOCKED until its result (DB-74, C-9)', () => {
  const home = session();
  // C-9's order: the asking call is written 36 ms before the PermissionRequest, before the prompt shows.
  mainSays(home, mainCallMs(2964, 'mA', 'w1'));
  const f = follower(home, { spool: spoolOf(home, mainPrompt(3)), plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.ok(head(f, 9).includes('main ⏸ BLOCKED 6s'), `the call on disk does not answer it: ${head(f, 9)}`);
  // Nothing is written at a Yes: an approved command still running reads BLOCKED (the stated limit).
  assert.ok(head(f, 40).includes('main ⏸ BLOCKED 37s'), head(f, 40));
  mainSays(home, mainResult(60, 'w1', 'user_temporary'));
  f.step();
  assert.ok(!head(f, 61).includes('BLOCKED'), `its result closes it: ${head(f, 61)}`);
});

test('a call and its own result close one prompt, not two (D152, DB-74: the result closes it)', () => {
  const home = session();
  // Prompt A at 3, whose call is stamped 36 ms before; prompt B at 50; w1's result at 60 answers A only.
  const f = follower(home, { spool: spoolOf(home, mainPrompt(3), mainPrompt(50)), plain: true, hooks: hooksAre('ok') });
  settle(f);
  mainSays(home, mainCallMs(2964, 'mA', 'w1'), mainResult(60, 'w1', 'user_temporary'));
  f.step();
  assert.ok(head(f, 61).includes('main ⏸ BLOCKED 11s'), `B stands: w1 answered A only: ${head(f, 61)}`);
  // B's own call and result then close it.
  mainSays(home, mainCallMs(49970, 'mB', 'w2'), mainResult(70, 'w2', 'user_temporary'));
  f.step();
  assert.ok(!head(f, 71).includes('BLOCKED'), head(f, 71));
});

test('a call stamped 6 s before the prompt, or one already answered before it, closes nothing (D152, DB-74)', () => {
  const early = session();
  const f1 = follower(early, { spool: spoolOf(early, mainPrompt(9)), plain: true, hooks: hooksAre('ok') });
  settle(f1);
  mainSays(early, mainCall(3, 'mA', 'w1')); // An earlier message's call, 6 s before the prompt.
  f1.step();
  assert.ok(head(f1, 10).includes('main ⏸ BLOCKED'), head(f1, 10));
  const answered = session();
  const f2 = follower(answered, { spool: spoolOf(answered, mainPrompt(4)), plain: true, hooks: hooksAre('ok') });
  settle(f2);
  mainSays(answered, mainCallMs(2000, 'mA', 'w1'), mainResult(3, 'w1', 'user_temporary')); // Within 5 s, but its result came first.
  f2.step();
  assert.ok(head(f2, 5).includes('main ⏸ BLOCKED'), head(f2, 5));
});

test('a No or an Esc ends a main prompt: no source on the result, then the marker (D149)', () => {
  const rejected = session();
  const f1 = follower(rejected, { spool: spoolOf(rejected, mainPrompt(3)), plain: true, hooks: hooksAre('ok') });
  settle(f1);
  assert.ok(head(f1, 4).includes('main ⏸ BLOCKED'), head(f1, 4));
  mainSays(rejected, mainCall(2, 'mA', 'w1'), mainResult(8, 'w1'), mainInterrupt(8));
  f1.step();
  assert.ok(!head(f1, 9).includes('BLOCKED'), head(f1, 9));

  // The marker on its own is read: it carries no tool and no usage, and still ends the prompt.
  const marker = session();
  const f2 = follower(marker, { spool: spoolOf(marker, mainPrompt(3)), plain: true, hooks: hooksAre('ok') });
  settle(f2);
  mainSays(marker, mainInterrupt(5));
  f2.step();
  assert.ok(!head(f2, 6).includes('BLOCKED'), head(f2, 6));
  // One from before the prompt stopped something else.
  const earlier = session();
  mainSays(earlier, mainInterrupt(1));
  const f3 = follower(earlier, { spool: spoolOf(earlier, mainPrompt(3)), plain: true, hooks: hooksAre('ok') });
  settle(f3);
  assert.ok(head(f3, 6).includes('main ⏸ BLOCKED'), head(f3, 6));
});

test('a result with no source ends a main prompt alone, and a later line of the asking message does not (D149)', () => {
  // The measured No writes the marker too, so the earlier test passes on the marker alone. This one
  // has no marker: the rule is that any result answers, not only one a person's source is on.
  const home = session();
  mainSays(home, mainText(2, 'mA'));
  const f = follower(home, { spool: spoolOf(home, mainPrompt(3)), plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.ok(head(f, 4).includes('main ⏸ BLOCKED'), head(f, 4));
  // Another line of the message already seen, stamped after the prompt: the same request, not a new one.
  mainSays(home, mainCall(5, 'mA', 'w1'));
  f.step();
  assert.ok(head(f, 6).includes('main ⏸ BLOCKED'), head(f, 6));
  mainSays(home, mainResult(7, 'w1'));
  f.step();
  assert.ok(!head(f, 8).includes('BLOCKED'), head(f, 8));
});

test('a main-thread prompt ends at a new request or the session end', () => {
  const byRequest = session();
  const f1 = follower(byRequest, { spool: spoolOf(byRequest, mainPrompt(3)), plain: true, hooks: hooksAre('ok') });
  settle(f1);
  assert.ok(head(f1, 4).includes('main ⏸ BLOCKED'), head(f1, 4));
  // A new message with no tool in it is still a new request.
  mainSays(byRequest, mainText(6, 'mB'));
  f1.step();
  assert.ok(!head(f1, 7).includes('BLOCKED'), head(f1, 7));

  const byEnd = session();
  const spool = spoolOf(byEnd, mainPrompt(3));
  const f2 = follower(byEnd, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f2);
  appendFileSync(spool, `${JSON.stringify({ event: 'SessionEnd', t_recv: sec(8), payload: { session_id: SID, reason: 'other' } })}\n`);
  f2.step();
  assert.ok(!head(f2, 9).includes('BLOCKED'), head(f2, 9));

  // A prompt stamped after its own result (no hook writes one; a skewed spool could) stands only
  // until the next request: D149's bound, once D147's open-call guard was gone.
  const late = session();
  mainSays(late, mainCall(2, 'mA', 'w1'), mainResult(3, 'w1', 'user_temporary'));
  const f3 = follower(late, { spool: spoolOf(late, mainPrompt(4)), plain: true, hooks: hooksAre('ok') });
  settle(f3);
  mainSays(late, mainText(5, 'mB'));
  f3.step();
  assert.ok(!head(f3, 9).includes('BLOCKED'), head(f3, 9));
});

test('a main transcript or spool that starts over forgets the main prompt it held (D149)', () => {
  const home = session();
  mainSays(home, mainText(1, 'm1'));
  const spool = spoolOf(home, mainPrompt(3));
  const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.ok(head(f, 4).includes('main ⏸ BLOCKED'), head(f, 4));
  writeFileSync(spool, '');
  f.step();
  assert.ok(!head(f, 5).includes('BLOCKED'), head(f, 5));
  appendFileSync(spool, `${JSON.stringify(mainPrompt(6))}\n`);
  f.step();
  assert.ok(head(f, 7).includes('main ⏸ BLOCKED'), head(f, 7));
  // The main transcript replaced: the answers it held are gone, so the prompts go with them.
  mainSays(home, mainCall(7, 'm1', 'w9')); // A line of a message already seen, after the prompt at 6: no new request, closes nothing yet.
  f.step();
  assert.ok(head(f, 7).includes('main ⏸ BLOCKED'), head(f, 7));
  writeFileSync(mainFile(home), `${JSON.stringify({ type: 'user', uuid: 'm0', timestamp: at(0), message: { content: 'go' } })}\n`);
  f.step();
  assert.ok(!head(f, 8).includes('BLOCKED'), head(f, 8));
  // A later prompt stands. (This said the stale call w9 must not close it, D152's rule; DB-74 retired that rule,
  // so no call closes a prompt and that half could not fail. What the calls still date is below.)
  appendFileSync(spool, `${JSON.stringify(mainPrompt(8))}\n`);
  f.step();
  assert.ok(head(f, 9).includes('main ⏸ BLOCKED'), head(f, 9));
  // The calls went with the file: w9's time no longer counts as main activity (mainActiveAt), which a session end
  // or a turn's end is judged against (full mutant pass, 12-20).
  assert.equal(f.pipeline.mainThread.calls.length, 0, 'the replaced transcript held no call');
  assert.equal(mainActiveAt(f.pipeline.mainThread), null);
});

test('a broken main line with no tool in it stops no source: only tool lines are gated (D147)', () => {
  const home = session();
  appendFileSync(mainFile(home), '{"type":"assistant","message":{"usage": broken\n');
  const f = follower(home, { plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.deepEqual(f.notices(0, 0).filter((n) => n.kind === 'source'), []);
  assert.equal(f.health().tokens, true);
});

test('a subagent prompt blocks its pane and never the main segment', () => {
  const home = session();
  // The main call is 7 s before the prompt: inside D152's 5 s window it would close a main prompt
  // on its own, and this test would pass with the subagent's prompt counted as the main thread's.
  mainSays(home, mainCall(2, 'mA', 'w1'));
  const spool = spoolOf(home, { event: 'PermissionRequest', t_recv: sec(9), payload: { session_id: SID, agent_id: AGENT, tool_name: 'Bash' } });
  const f = follower(home, { spool, plain: true, hooks: hooksAre('ok') });
  settle(f);
  const rows = f.draw({ cols: 160, rows: 10 }, Date.UTC(2026, 10, 7, 0, 0, 12));
  assert.ok(!(rows[0] ?? '').includes('main ⏸'), rows[0]);
  assert.ok(rows.slice(1).some((r) => /blocked/i.test(r)), rows.join('\n'));
});

// --- D151: a hook that ran leaves a prompt in the spool; an answer with none says it was silent --------

const silentText = "hooks silent: a question you answered wasn't recorded";
const silentAt = (f: Follower, s: number) => f.notices(Date.UTC(2026, 10, 7, 0, 0, 0) + s * 1000, Date.UTC(2026, 10, 7, 0, 0, 0) + s * 1000).filter((n) => n.text === silentText);
/** A subagent's result with a person's source on it, as the agent file holds it. */
const agentAnswer = (s: number, source?: string, id = 't1') => ({
  type: 'user',
  uuid: `aa${s}`,
  timestamp: at(s),
  ...(source === undefined ? {} : { permissionDecision: { decision: 'accept', source } }),
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] },
});

test('a main answer with a source and no spool prompt reads silent after 5 s, and not before (D151)', () => {
  const home = session();
  mainSays(home, mainCall(2, 'mA', 'w1'), mainResult(5, 'w1', 'user_temporary'));
  const f = follower(home, { spool: spoolOf(home), plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.equal(silentAt(f, 5).length, 0, 'at the answer');
  assert.equal(silentAt(f, 10).length, 0, 'exactly 5 s on: not yet');
  assert.equal(silentAt(f, 10.001).length, 1, 'past 5 s: silent');
  assert.equal(silentAt(f, 600).length, 1);
  const line = f.draw({ cols: 160, rows: 6 }, Date.UTC(2026, 10, 7, 0, 0, 30))[0] ?? '';
  assert.ok(line.includes(silentText), line);
  assert.ok(line.includes('⚠'), 'a fault, like refused: a BLOCKED can be lost');
});

test('a matching spool prompt at or before the answer keeps it from reading silent, as does one recorded just after it; one long after does not (D151, D299)', () => {
  const matched = session();
  mainSays(matched, mainResult(5, 'w1', 'user_temporary'));
  const f1 = follower(matched, { spool: spoolOf(matched, mainPrompt(4)), plain: true, hooks: hooksAre('ok') });
  settle(f1);
  assert.equal(silentAt(f1, 600).length, 0);
  const same = session();
  mainSays(same, mainResult(5, 'w1', 'user_temporary'));
  const f2 = follower(same, { spool: spoolOf(same, mainPrompt(5)), plain: true, hooks: hooksAre('ok') });
  settle(f2);
  assert.equal(silentAt(f2, 600).length, 0, 'at the same instant counts');
  // The dialog doesn't wait for the hook, so the prompt can be recorded a moment after its answer (T-4).
  const late = session();
  mainSays(late, mainResult(5, 'w1', 'user_temporary'));
  const f5 = follower(late, { spool: spoolOf(late, mainPrompt(6)), plain: true, hooks: hooksAre('ok') });
  settle(f5);
  assert.equal(silentAt(f5, 600).length, 0, 'inside the slack');
  // A prompt stamped long after the answer can't have been what was answered.
  const after = session();
  mainSays(after, mainResult(5, 'w1', 'user_temporary'));
  const f3 = follower(after, { spool: spoolOf(after, mainPrompt(11)), plain: true, hooks: hooksAre('ok') });
  settle(f3);
  assert.equal(silentAt(f3, 600).length, 1);
  // One prompt, two answers: one-to-one, so one answer is unaccounted for.
  const two = session();
  mainSays(two, mainResult(5, 'w1', 'user_temporary'), mainResult(8, 'w2', 'user_temporary'));
  const f4 = follower(two, { spool: spoolOf(two, mainPrompt(4)), plain: true, hooks: hooksAre('ok') });
  settle(f4);
  assert.equal(silentAt(f4, 600).length, 1);
});

test('ship run #75: a swept spool or a transcript read again does not make a recorded prompt read as silent', () => {
  const week = 7 * 24 * 60 * 60;
  const swept = session();
  mainSays(swept, mainResult(5, 'w1', 'user_temporary'));
  const f1 = follower(swept, { spool: spoolOf(swept), plain: true, hooks: hooksAre('ok') });
  settle(f1);
  assert.equal(silentAt(f1, 5 + week).length, 1, 'control: inside the retention its prompt would still be there');
  assert.equal(silentAt(f1, 5 + week + 1).length, 0, 'past it, the sweep may have taken the prompt');
  const again = session();
  mainSays(again, mainResult(5, 'w1', 'user_temporary'), mainResult(9, 'w9', undefined));
  const f2 = follower(again, { spool: spoolOf(again, mainPrompt(4)), plain: true, hooks: hooksAre('ok') });
  settle(f2);
  assert.equal(silentAt(f2, 600).length, 0);
  writeFileSync(mainFile(again), `${JSON.stringify(mainResult(5, 'w1', 'user_temporary'))}\n`); // Shorter: read from its start.
  f2.step();
  assert.equal(silentAt(f2, 600).length, 0, 'the prompt is still in the spool');
});

test('only a measured answer counts: a source that merely starts with user is no prompt (D151)', () => {
  // A decision a rule made fires no PermissionRequest, so its result has no prompt to pair with.
  for (const source of ['user_reject', 'userSettings', 'user']) {
    const home = session();
    mainSays(home, mainResult(5, 'w1', source));
    const f = follower(home, { spool: spoolOf(home), plain: true, hooks: hooksAre('ok') });
    settle(f);
    assert.equal(silentAt(f, 600).length, 0, source);
  }
});

test('an answer from before the hooks were installed is no sign of a silent hook (D151)', () => {
  const installed = Date.UTC(2026, 10, 7, 0, 0, 6);
  const hooks = { state: () => 'ok' as const, installedAt: () => installed };
  const before = session();
  mainSays(before, mainResult(5, 'w1', 'user_temporary'));
  const f1 = follower(before, { spool: spoolOf(before), plain: true, hooks });
  settle(f1);
  assert.equal(silentAt(f1, 600).length, 0, 'answered at 5, installed at 6');
  const after = session();
  mainSays(after, mainResult(5, 'w1', 'user_temporary'), mainResult(7, 'w2', 'user_temporary'));
  const f2 = follower(after, { spool: spoolOf(after), plain: true, hooks });
  settle(f2);
  assert.equal(silentAt(f2, 600).length, 1, 'answered at 7, after the install, with no prompt recorded');
});

test('a result with no source (a No or an Esc) never counts as an answer, and the notice needs hooks that read ok (D151)', () => {
  const home = session();
  mainSays(home, mainResult(5, 'w1'), mainInterrupt(5));
  const f = follower(home, { spool: spoolOf(home), plain: true, hooks: hooksAre('ok') });
  settle(f);
  assert.equal(silentAt(f, 600).length, 0);
  const other = session();
  mainSays(other, mainResult(5, 'w1', 'config'));
  const fc = follower(other, { spool: spoolOf(other), plain: true, hooks: hooksAre('ok') });
  settle(fc);
  assert.equal(silentAt(fc, 600).length, 0, 'a source that is not a person: config');
  for (const state of ['none', 'dead', 'drift', 'refused', 'outdated'] as const) {
    const bare = session();
    mainSays(bare, mainResult(5, 'w1', 'user_temporary'));
    const g = follower(bare, { spool: spoolOf(bare), plain: true, hooks: hooksAre(state) });
    settle(g);
    assert.equal(silentAt(g, 600).length, 0, `${state}: another notice already says what is wrong`);
  }
});

test('a subagent answer is paired with its own agent prompt, never the main thread (D151)', () => {
  const unrecorded = session([agentAnswer(5, 'user_temporary')]);
  // A main prompt is not this agent's prompt.
  const f1 = follower(unrecorded, { spool: spoolOf(unrecorded, mainPrompt(4)), plain: true, hooks: hooksAre('ok') });
  settle(f1);
  assert.equal(silentAt(f1, 600).length, 1);
  const recorded = session([agentAnswer(5, 'user_temporary')]);
  const own = { event: 'PermissionRequest', t_recv: sec(4), payload: { session_id: SID, agent_id: AGENT, tool_name: 'Bash' } };
  const f2 = follower(recorded, { spool: spoolOf(recorded, own), plain: true, hooks: hooksAre('ok') });
  settle(f2);
  assert.equal(silentAt(f2, 600).length, 0);
  const unsourced = session([agentAnswer(5)]);
  const f3 = follower(unsourced, { spool: spoolOf(unsourced), plain: true, hooks: hooksAre('ok') });
  settle(f3);
  assert.equal(silentAt(f3, 600).length, 0);
});

// U18: a theme a person made reaches a pane, by the harness's name for the agent (§8.4.4), and only
// its text draws (D156). The version comes from the shell's source, never the transcript (D74).
const SCOUT = JSON.parse(readFileSync(new URL('../../test/fixtures/socrates.theme.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const scoutTheme = { ...SCOUT, theme_id: 'scout', agent: { name: 'scout' }, display: { title: 'Scout Prime', epigraph: 'Look before you leap.' }, status_words: { working: 'scouting', done: 'scouted' } };

test('a theme bound by name draws its title, epigraph and working word, and a version prints from its source (U18)', () => {
  // The source answers only once polled, so a follower that never polls it prints nothing.
  let polled = false;
  const versions = { poll: () => void (polled = true), versionOf: (id: string) => (polled && id === AGENT ? '1.2.0' : null) };
  const f = follower(session(), { themes: [{ source: 'user', theme: scoutTheme }], versions });
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  const screen = f.draw({ cols: 80, rows: 24 }, Date.UTC(2026, 10, 7, 0, 0, 3)).join('\n');
  // The full header sets the status word in capitals.
  // H (recorder spec §6.3): the sprite in its space (U20a-2), then row 1's title, name and version.
  assert.match(screen, /│[ ▀▄█]{12} {2}Scout Prime {2}scout {2}1\.2\.0/, screen);
  for (const want of ['Look before you leap.', 'SCOUTING', '— LOOK — scout · by name · your file —']) assert.ok(screen.includes(want), `${want}\n${screen}`);
  assert.equal(f.health().versions.get(AGENT), '1.2.0');
  // Voice off: plain words, the theme's title still names it.
  const plain = follower(session(), { themes: [{ source: 'user', theme: scoutTheme }], plain: true });
  for (let n = 0; n < 10 && plain.replaying; n += 1) plain.step();
  const plainScreen = plain.draw({ cols: 80, rows: 24 }, Date.UTC(2026, 10, 7, 0, 0, 3)).join('\n');
  assert.ok(plainScreen.includes('Scout Prime') && !/scouting/i.test(plainScreen), plainScreen);
  assert.ok(!plainScreen.includes('1.2.0'), 'no version source, no version');
});

test("a bound theme's captions replace the plain ones where a tier carries voice, and --plain keeps them plain (D156)", () => {
  const LABELS = { file_ledger: 'SCROLLS', findings: 'VERDICTS', counters: 'DOINGS', report: 'TESTIMONY' } as const;
  const PLAIN = { file_ledger: 'FILES', findings: 'FINDINGS', counters: 'ACTIVITY', report: 'REPORT' } as const;
  const theme = { ...scoutTheme, voice: { labels: LABELS, closing: 'So it was seen.' } };
  const screenOf = (plain: boolean) => {
    const f = follower(session(), { themes: [{ source: 'user', theme }], plain });
    for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
    return f.draw({ cols: 80, rows: 24 }, Date.UTC(2026, 10, 7, 0, 0, 3)).join('\n');
  };
  const voiced = screenOf(false);
  const plain = screenOf(true);
  // Whichever labelled regions this frame shows, each carries the theme's caption, never the plain one.
  const shown = (Object.keys(PLAIN) as (keyof typeof PLAIN)[]).filter((k) => plain.includes(PLAIN[k]));
  assert.ok(shown.length > 0, `no labelled region on screen\n${plain}`);
  for (const k of shown) {
    assert.ok(voiced.includes(LABELS[k]) && !voiced.includes(PLAIN[k]), `${k}\n${voiced}`);
    assert.ok(!plain.includes(LABELS[k]), `--plain drew ${LABELS[k]}`);
  }
});

test('a theme bound to another name changes nothing, and a skipped theme is on the view line', () => {
  const other = { ...scoutTheme, agent: { name: 'not-scout' } };
  const notice = { kind: 'theme', text: 'theme not used: x.theme.json (symlink)' };
  const f = follower(session(), { themes: [{ source: 'user', theme: other }], themeNotices: [notice] });
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  const rows = f.draw({ cols: 120, rows: 24 }, Date.UTC(2026, 10, 7, 0, 0, 3));
  assert.ok(!rows.join('\n').includes('Scout Prime'));
  assert.ok(f.notices(0, 0).some((n) => n.text === notice.text));
  // The only fault, so it takes the slot with ⚠.
  assert.ok(rows[0]?.includes('⚠ theme not used: x.theme.json (symlink)'), rows[0]);
});

const NOTICE = / hooks failed to record (\d+[smh]) ago: a BLOCKED or the end may be missing$/;
/** The hook-failure notice a view shows, or undefined; its clock opens at `opened`. */
const hookNotice = (failures: HookFailures, opened = Date.now(), wall = Date.now()) => {
  const f = follower(session(), { plain: true, clock: () => opened, hooks: { state: () => 'ok' as const, failures: (s: string) => (s === SID ? failures : { session: undefined, machine: undefined }) } });
  settle(f);
  return f.notices(wall, wall).find((n) => NOTICE.test(` ${n.text}`))?.text;
};

test('this session\'s own hook failure shows whenever it happened (Q4); a machine-wide one only since the view started', () => {
  assert.ok(hookNotice({ session: 0, machine: undefined }), "this session's, long before the view: the replay draws that history");
  assert.ok(hookNotice({ session: undefined, machine: Date.now() + 1000 }), 'a machine-wide one since the start');
  assert.equal(hookNotice({ session: undefined, machine: 0 }), undefined, 'a machine-wide one from before it');
  assert.equal(hookNotice({ session: undefined, machine: undefined }), undefined);
});

test('a machine-wide marker stamped at the very instant the view opened is shown', () => {
  assert.ok(hookNotice({ session: undefined, machine: 50_000 }, 50_000, 60_000), 'at the start: since it, inclusive');
  assert.equal(hookNotice({ session: undefined, machine: 49_999 }, 50_000, 60_000), undefined, 'a ms before');
});

test('the notice ages by the wall clock, not the transcript clock a replay draws by', () => {
  const wall = Date.UTC(2026, 10, 20, 12, 0, 0);
  const f = follower(session(), { plain: true, clock: () => wall - 600_000, hooks: { state: () => 'ok' as const, failures: () => ({ session: wall - 120_000, machine: undefined }) } });
  assert.equal(f.replaying, true, 'still replaying: the view clock is not the wall clock');
  const row = f.draw({ cols: 200, rows: 10 }, wall)[0] ?? '';
  assert.ok(row.includes('hooks failed to record 2m ago'), row);
});

test('the notice says how long ago the latest failure was, so a fresh loss reads as fresh', () => {
  const wall = 10_000_000;
  assert.equal(hookNotice({ session: wall - 3 * 60_000, machine: undefined }, wall, wall), 'hooks failed to record 3m ago: a BLOCKED or the end may be missing');
  assert.equal(hookNotice({ session: wall - 3 * 60_000, machine: wall - 2_000 }, wall - 5_000, wall), 'hooks failed to record 2s ago: a BLOCKED or the end may be missing', 'the later of the two');
});

// --- D291: a prompt counts by when its call began, not when its answer came --------------------------
const INSTALLED = Date.UTC(2026, 10, 7, 0, 0, 0) + 1800 * 1000; // 30 min in
const installed = { state: () => 'ok' as const, installedAt: () => INSTALLED };
const silentFor = (home: string) => {
  const f = follower(home, { spool: spoolOf(home), plain: true, hooks: installed });
  settle(f);
  return f;
};
/** Two lines for the agent: a call and a person's answer to it, each named. */
const agentCall = (s: number, id: string) => ({ type: 'assistant', uuid: `ac${s}${id}`, timestamp: at(s), message: { id: `m${s}${id}`, usage, content: [{ type: 'tool_use', id, name: 'Read', input: { file_path: '/w/a.ts' } }] } });

test('D291: a main call begun before the install and answered after is no sign of a silent hook', () => {
  const home = session();
  mainSays(home, mainCall(0, 'mA', 'w1'), mainResult(2400, 'w1', 'user_temporary'));
  assert.equal(silentAt(silentFor(home), 4000).length, 0);
});

test('D291: a main call begun after the install and answered with no prompt recorded is silent', () => {
  const home = session();
  mainSays(home, mainCall(1860, 'mA', 'w1'), mainResult(2400, 'w1', 'user_temporary'));
  assert.equal(silentAt(silentFor(home), 4000).length, 1);
});

test('D291: a call begun exactly at the install counts, so the boundary is inclusive', () => {
  const home = session();
  mainSays(home, mainCall(1800, 'mA', 'w1'), mainResult(2400, 'w1', 'user_temporary'));
  assert.equal(silentAt(silentFor(home), 4000).length, 1);
  const before = session();
  mainSays(before, mainCall(1799, 'mA', 'w1'), mainResult(2400, 'w1', 'user_temporary'));
  assert.equal(silentAt(silentFor(before), 4000).length, 0, 'a second before it does not');
});

test('D291: an answer whose call line was never read is dated by the answer, as before', () => {
  const home = session();
  mainSays(home, mainResult(2400, 'w9', 'user_temporary'));
  assert.equal(silentAt(silentFor(home), 4000).length, 1);
});

test('D291: a subagent call begun before the install, answered after, is no sign of a silent hook', () => {
  // `session` already holds the agent's call `t1` at 2 s, which `agentAnswer` answers.
  assert.equal(silentAt(silentFor(session([agentAnswer(2400, 'user_temporary')])), 4000).length, 0);
});

test('D291: a subagent call begun after the install, answered with no record, is silent', () => {
  const home = session([agentCall(1860, 't2'), agentAnswer(2400, 'user_temporary', 't2')]);
  assert.equal(silentAt(silentFor(home), 4000).length, 1);
});

test('D291: two agents using one tool_use id keep their own call times; the second\'s line cannot re-date the first\'s call', () => {
  const home = session([agentAnswer(2400, 'user_temporary')]); // AGENT: call t1 at 2 s, answered at 2400 s
  const other = join(home, 'projects', '-w', SID, 'subagents', 'agent-b2c5fbf1e4addb06');
  writeFileSync(`${other}.meta.json`, JSON.stringify({ agentType: 'scout' }));
  // Sorts after AGENT, so it is read after it. Same id `t1`, begun after the install, never answered.
  writeFileSync(`${other}.jsonl`, `${JSON.stringify({ type: 'user', uuid: 'bu0', timestamp: at(1850), message: { content: 'go' } })}\n${JSON.stringify(agentCall(1860, 't1'))}\n`);
  assert.equal(silentAt(silentFor(home), 4000).length, 0, 'the first agent called t1 at 2 s, before the install');
});

test('D291: an agent file that restarts forgets its call times, so a stale one dates no later answer', () => {
  const home = session([agentAnswer(2400, 'user_temporary')]);
  const f = silentFor(home);
  assert.equal(silentAt(f, 4000).length, 0, 'the call at 2 s is known');
  // The file starts over holding only the answer: its call line is gone, so the answer's own time decides.
  writeFileSync(agentFile(home), `${JSON.stringify(agentAnswer(2400, 'user_temporary'))}\n`);
  f.step();
  assert.equal(silentAt(f, 4000).length, 1, 'no call line is known after the restart');
});

test('D291: a main transcript that restarts forgets its call times', () => {
  const home = session();
  mainSays(home, mainCall(0, 'mA', 'w1'), mainResult(2400, 'w1', 'user_temporary'));
  const f = silentFor(home);
  assert.equal(silentAt(f, 4000).length, 0);
  writeFileSync(mainFile(home), `${JSON.stringify(mainResult(2400, 'w1', 'user_temporary'))}\n`);
  f.step();
  assert.equal(silentAt(f, 4000).length, 1);
});

// --- The escape audit (issue 1bc93aaa) ----------------------------------------------------------------
// Every string a source can hand the screen is poisoned in turn, and no frame may carry anything but the
// painter's own codes. It replaces a check that poisoned one field (`agentType`): that held for the field it
// named and said nothing of the rest, and a table of the fields that draw is what makes a new one fail here
// until someone has looked at it.

/** CSI clear, OSC 0 ending BEL, an OSC 8 link, OSC 52, C1 CSI, a C1 DCS, NEL, bidi overrides, zero-width marks, U+2028. */
const HOSTILE =
  '\u001b[2J\u001b]0;pwn\u0007\u001b]8;;http:evil\u0007link\u001b]8;;\u0007\u001b]52;c;cHdu\u0007\u009b31m\u0090dcs\u009c\u0085\u202e\u2066\u200b\ufeff\u2028';

// Listed literally, not read from the code's own set (`HIDDEN`): an audit that borrowed it would pass when it lost a member.
const FORBIDDEN = /[\u0007\u0080-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/gu;

/** What on a frame is neither the painter's code nor in the clear: stray escapes, then hidden characters. */
function strays(out: string): string[] {
  const codes = escapes(out).filter((code) => !SCREEN_CODES.has(code) && !SGR.test(code));
  const hidden = [...out.matchAll(FORBIDDEN)].map((m) => `U+${(m[0].codePointAt(0) as number).toString(16).padStart(4, '0')}`);
  return [...codes.map((code) => JSON.stringify(code)), ...hidden];
}

/** Keys whose value is how a record is read, not a thing drawn. Poisoned alone, one at a time, in the structural pass. */
const STRUCTURAL = new Set(['type', 'uuid', 'timestamp', 'id', 'tool_use_id', 'session_id', 'agent_id', 'hook_event_name', 'event', 'source']);
/** A tool's name picks what the tool is; these two values select a path the poisoned names can't reach. */
const SELECTORS = new Set(['Read', 'SubagentHandback']);

class Raw {
  constructor(readonly value: unknown) {}
}
const raw = (value: unknown) => new Raw(value);

/** Replaces string leaves with `tag + HOSTILE + tag`, so a cap that keeps the head or the tail (a label keeps its tail) still shows one, and remembers which path each tag stands for. */
class Poison {
  readonly tags = new Map<string, string>();
  readonly structural = new Set<string>();
  /** `only` poisons the structural key of that name and nothing else; absent, every other string. */
  constructor(readonly only?: string) {}

  str(path: string, value: string): string {
    const key = path.split('.').at(-1) as string;
    const selector = key === 'name' && SELECTORS.has(value);
    const label = selector ? 'name(selector)' : STRUCTURAL.has(key) ? key : undefined;
    if (label !== undefined) this.structural.add(label);
    if (this.only === undefined ? label !== undefined : label !== this.only) return value;
    const tag = `~${this.tags.size.toString(36)}~`;
    this.tags.set(tag, path);
    return `${tag}${HOSTILE}${tag}`;
  }

  deep<T>(path: string, doc: T): T {
    if (doc instanceof Raw) return doc.value as T;
    if (typeof doc === 'string') return this.str(path, doc) as T;
    if (Array.isArray(doc)) return doc.map((item, n) => this.deep(`${path}.${n}`, item)) as T;
    if (typeof doc === 'object' && doc !== null) return Object.fromEntries(Object.entries(doc).map(([key, item]) => [key, this.deep(`${path}.${key}`, item)])) as T;
    return doc;
  }

  /** The paths whose tag shows in these rows. */
  seen(rows: readonly string[]): string[] {
    return [...new Set([...rows.join('\n').matchAll(/~[0-9a-z]+~/g)].flatMap((m) => this.tags.get(m[0]) ?? []))];
  }
}

interface Variant {
  readonly depth: 'truecolor' | 'ansi256' | 'ansi16' | 'none';
  readonly plain: boolean;
}
const VARIANTS: readonly Variant[] = [
  { depth: 'truecolor', plain: false },
  { depth: 'ansi256', plain: false },
  { depth: 'ansi16', plain: false },
  { depth: 'none', plain: false },
  { depth: 'ansi16', plain: true },
];
const AUDIT_SIZE = { cols: 140, rows: 40 };
const AUDIT_NOW = WALL + 60_000;
const AGENT_B = 'a16c5fbf1e4addb07';

interface LabAgent {
  readonly id: string;
  readonly meta: object;
  readonly lines: object[];
}

/** A session of its own with these agents, every string in it poisoned as `p` says. */
function lab(p: Poison, scene: string, agents: readonly LabAgent[], main: object[] = [{ type: 'user', uuid: 'm0', timestamp: at(0), message: { content: 'go' } }]): string {
  const home = realpathSync(tempDir('agent-pane-audit-'));
  const folder = join(home, 'projects', '-w');
  const dir = join(folder, SID, 'subagents');
  mkdirSync(dir, { recursive: true });
  const write = (file: string, lines: object[]) => writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  write(join(folder, `${SID}.jsonl`), p.deep(`${scene}.main`, main));
  for (const [n, agent] of agents.entries()) {
    writeFileSync(join(dir, `agent-${agent.id}.meta.json`), JSON.stringify(p.deep(`${scene}.meta.${n}`, agent.meta)));
    write(join(dir, `agent-${agent.id}.jsonl`), p.deep(`${scene}.agent.${n}`, agent.lines));
  }
  return home;
}

const prompt = (s: number) => ({ type: 'user', uuid: `u${s}`, timestamp: at(s), message: { content: 'look around' } });
const working = (s: number) => ({
  type: 'assistant',
  uuid: `a${s}`,
  timestamp: at(s),
  cwd: '/w',
  message: {
    id: `m${s}`,
    model: 'claude-opus-5',
    usage,
    content: [
      { type: 'text', text: 'thinking aloud' },
      { type: 'tool_use', id: `r${s}`, name: 'Read', input: { file_path: '/w/a.ts' } },
      { type: 'tool_use', id: `b${s}`, name: 'Bash', input: { command: 'ls /w', description: 'list it' } },
    ],
  },
});

/** A person answered the Read call (`permissionDecision.source`, D151), and the result carries what the tool said. */
const answered = (s: number) => ({
  type: 'user',
  uuid: `x${s}`,
  timestamp: at(s),
  permissionDecision: { decision: 'accept', source: 'user_temporary' },
  message: { content: [{ type: 'tool_result', tool_use_id: `r${s - 1}`, content: 'file contents' }] },
});

/** One scene: builds its sources under `p`, drives the real follower, returns every frame it drew. */
type Scene = (p: Poison, v: Variant) => (readonly string[])[];

const SCENES: Readonly<Record<string, Scene>> = {
  // (a) a grid of two running agents, then one open
  running: (p, v) => {
    const home = lab(p, 'running', [
      { id: AGENT, meta: { agentType: 'scout', description: 'survey the tree' }, lines: [prompt(1), working(2), answered(3)] },
      { id: AGENT_B, meta: { agentType: 'mapper', description: 'draw the map' }, lines: [prompt(1), working(2)] },
    ]);
    const f = replayed(home, v);
    const grid = f.draw(AUDIT_SIZE, AUDIT_NOW);
    f.press('open');
    return [grid, f.draw(AUDIT_SIZE, AUDIT_NOW)];
  },
  // (b) a stopped agent's handback: titles, verdict and body
  handback: (p, v) => {
    const report = p.deep('handback.report', {
      prose: 'All checked.',
      result: { decision: 'REVISE', summary: 'two gaps' },
      issues: [{ title: 'first gap', severity: 'high' }, { title: 'second gap' }],
    });
    const message = `${report.prose}\n\n\`\`\`json\n${JSON.stringify({ result: report.result, issues: report.issues })}\n\`\`\``;
    const home = lab(p, 'handback', [
      {
        id: AGENT,
        meta: { agentType: 'scout' },
        lines: [
          prompt(1),
          working(2),
          { type: 'assistant', uuid: 'h3', timestamp: at(3), message: { id: 'mh', usage, content: [{ type: 'tool_use', id: 'hb', name: 'SubagentHandback', input: raw({ message }) }] } },
          { type: 'user', uuid: 'h4', timestamp: at(4), message: { content: [{ type: 'tool_result', tool_use_id: 'hb', content: 'ok' }] } },
        ],
      },
    ]);
    return [replayed(home, v).draw(AUDIT_SIZE, AUDIT_NOW)];
  },
  // (c) an API error line
  error: (p, v) => {
    const home = lab(p, 'error', [
      {
        id: AGENT,
        meta: { agentType: 'scout' },
        lines: [prompt(1), working(2), { type: 'assistant', uuid: 'e3', timestamp: at(3), isApiErrorMessage: true, error: 'rate_limit', message: { id: 'me', usage, content: [{ type: 'text', text: 'API Error: overloaded' }] } }],
      },
    ]);
    return [replayed(home, v).draw(AUDIT_SIZE, AUDIT_NOW)];
  },
  // (d) a subagent's PermissionRequest, then the session's end
  spool: (p, v) => {
    const home = lab(p, 'spool', [{ id: AGENT, meta: { agentType: 'scout' }, lines: [prompt(1), working(2)] }]);
    const blocked = p.deep('spool.0', { event: 'PermissionRequest', t_recv: sec(3), payload: { session_id: SID, agent_id: AGENT, hook_event_name: 'PermissionRequest', agent_type: 'scout', tool_name: 'Bash' } });
    const spool = spoolOf(home, blocked);
    const f = replayed(home, { ...v, spool, hooks: hooksAre('ok') });
    const first = f.draw(AUDIT_SIZE, AUDIT_NOW);
    appendFileSync(spool, `${JSON.stringify(p.deep('spool.1', { event: 'SessionEnd', t_recv: sec(10), payload: { session_id: SID, hook_event_name: 'SessionEnd', reason: 'other' } }))}\n`);
    f.step();
    return [first, f.draw(AUDIT_SIZE, AUDIT_NOW + 5000)];
  },
  // (e) a theme bound by name, hostile in its name and in everything it holds
  theme: (p, v) => {
    const home = lab(p, 'theme', [{ id: AGENT, meta: { agentType: 'scout' }, lines: [prompt(1), working(2)] }]);
    const folder = join(home, 'themes');
    mkdirSync(folder);
    const socrates = JSON.parse(readFileSync(new URL('../../test/fixtures/socrates.theme.json', import.meta.url), 'utf8')) as Record<string, unknown>;
    const body = p.deep('theme.body', { ...socrates, agent: { name: 'scout' } });
    writeFileSync(join(folder, `${p.str('theme.file', 'x')}.theme.json`), JSON.stringify(body));
    const loaded = loadThemes(folder, { source: 'user', uid: process.getuid?.() ?? -1 });
    const f = replayed(home, { ...v, themes: loaded.themes, themeNotices: noticesOf([loaded]) });
    return [f.draw(AUDIT_SIZE, AUDIT_NOW)];
  },
  // (f) --label
  label: (p, v) => {
    const home = lab(p, 'label', [{ id: AGENT, meta: { agentType: 'scout' }, lines: [prompt(1), working(2)] }]);
    return [replayed(home, { ...v, label: p.str('label', 'my view') }).draw(AUDIT_SIZE, AUDIT_NOW)];
  },
  // (g) a version from agent-metrics' spawn record, resolved the way `follow` resolves it
  version: (p, v) => {
    const home = lab(p, 'version', [{ id: AGENT, meta: { agentType: 'scout' }, lines: [prompt(1), working(2)] }]);
    mkdirSync(agentsRoot(home), { recursive: true });
    writeFileSync(join(agentsRoot(home), 'scout.md'), 'definition');
    const record = p.deep('version.spawn', { agent_id: AGENT, definition: { path: raw(join(agentsRoot(home), 'scout.md')), version: '1.2.0' } });
    mkdirSync(dirname(spawnsPath(home)), { recursive: true });
    writeFileSync(spawnsPath(home), `${JSON.stringify(record)}\n`);
    return [replayed(home, { ...v, versions: new SpawnVersions(spawnsPath(home), agentsRoot(home)) }).draw(AUDIT_SIZE, AUDIT_NOW)];
  },
};

/** Fields the scenes draw, as `scene.source.path`: the table that makes a field start or stop rendering a decision. */
const RENDERED_FIELDS: readonly string[] = [
  'error.agent.0.1.message.content.1.input.file_path',
  'error.agent.0.1.message.content.2.name',
  'error.agent.0.1.message.model',
  'error.agent.0.2.error',
  'error.meta.0.agentType',
  'handback.agent.0.1.message.content.1.input.file_path',
  'handback.agent.0.1.message.model',
  'handback.meta.0.agentType',
  'handback.report.issues.0.severity',
  'handback.report.issues.0.title',
  'handback.report.issues.1.title',
  'handback.report.prose',
  'handback.report.result.decision',
  'handback.report.result.summary',
  'label',
  'label.agent.0.1.message.content.1.input.file_path',
  'label.agent.0.1.message.content.2.name',
  'label.agent.0.1.message.model',
  'label.meta.0.agentType',
  'running.agent.0.1.message.content.1.input.file_path',
  'running.agent.0.1.message.content.2.name',
  'running.agent.0.1.message.model',
  'running.agent.1.1.message.content.1.input.file_path',
  'running.agent.1.1.message.content.2.name',
  'running.meta.0.agentType',
  'running.meta.0.description',
  'running.meta.1.agentType',
  'running.meta.1.description',
  'spool.0.payload.tool_name',
  'spool.1.payload.reason',
  'spool.agent.0.1.message.content.0.text',
  'spool.agent.0.1.message.content.1.input.file_path',
  'spool.agent.0.1.message.model',
  'spool.meta.0.agentType',
  'theme.agent.0.1.message.content.1.input.file_path',
  'theme.agent.0.1.message.content.2.name',
  'theme.agent.0.1.message.model',
  'theme.file',
  'theme.meta.0.agentType',
  'version.agent.0.1.message.content.1.input.file_path',
  'version.agent.0.1.message.content.2.name',
  'version.meta.0.agentType',
  'version.spawn.definition.version',
];

test('no frame carries an escape or a hidden character, whichever string an agent, a spool line, a theme or a flag poisoned (1bc93aaa)', () => {
  for (const [name, scene] of Object.entries(SCENES)) {
    for (const v of VARIANTS) {
      const frames = scene(new Poison(), v);
      assert.ok(frames.length > 0 && frames.every((rows) => rows.length > 0), name);
      for (const rows of frames) assert.deepEqual(strays(paintScreen(rows, AUDIT_SIZE.cols, AUDIT_SIZE.rows)), [], `${name} ${v.depth}${v.plain ? ' plain' : ''}`);
    }
  }
});

test('the fields that reach a frame are the fields the table lists (1bc93aaa)', () => {
  const seen = new Set<string>();
  for (const scene of Object.values(SCENES)) {
    const p = new Poison();
    for (const rows of scene(p, { depth: 'none', plain: false })) for (const path of p.seen(rows)) seen.add(path);
  }
  assert.ok(seen.size > 0, 'the census sees something');
  assert.deepEqual([...seen].sort(), [...RENDERED_FIELDS].sort());
});

test('a structural key poisoned alone breaks nothing and leaves nothing on a frame (1bc93aaa)', () => {
  const keys = new Set<string>();
  for (const scene of Object.values(SCENES)) {
    const probe = new Poison();
    scene(probe, VARIANTS[0] as Variant);
    for (const key of probe.structural) keys.add(key);
  }
  for (const key of ['type', 'uuid', 'timestamp', 'id', 'tool_use_id', 'session_id', 'agent_id', 'hook_event_name', 'event', 'source', 'name(selector)']) assert.ok(keys.has(key), `${key} is met by some scene`);
  for (const key of keys) {
    for (const [name, scene] of Object.entries(SCENES)) {
      for (const rows of scene(new Poison(key), VARIANTS[0] as Variant)) assert.deepEqual(strays(paintScreen(rows, AUDIT_SIZE.cols, AUDIT_SIZE.rows)), [], `${name} with ${key} poisoned`);
    }
  }
});

test('compose clears what a pane and the view line carry, with every source bypassed (1bc93aaa)', () => {
  const pane: PaintedPane = { id: 'a', tier: 'tile', x: 0, y: 0, w: 70, h: 5, lines: [HOSTILE, `ok ${HOSTILE} ok`] };
  const rows = compose([pane], `view ${HOSTILE}`, { cols: 80, rows: 8 });
  assert.ok(rows.some((row) => row.includes('ok')), 'the frame drew the pane');
  assert.deepEqual(strays(paintScreen(rows, 80, 8)), []);
});

test('the audit can fail: it names everything a frame with a raw row carries (1bc93aaa)', () => {
  const rows = replayed(session(), { depth: 'none' }).draw({ cols: 80, rows: 10 }, WALL);
  assert.deepEqual(strays(paintScreen(rows, 80, 10)), [], 'the clean frame has none');
  const found = strays(paintScreen([...rows, `x${HOSTILE}`], 80));
  // Codes the screen has no use for, then each hidden character the hostile string holds.
  const expected = ['"\\u001b[2J"', '"\\u001b]"', 'U+0007', 'U+0085', 'U+009b', 'U+0090', 'U+009c', 'U+202e', 'U+2066', 'U+200b', 'U+feff', 'U+2028'];
  for (const stray of expected) assert.ok(found.includes(stray), `${stray} in ${found.join(' ')}`);
});

// --- DA-1: a view over a pipeline it is handed (dashboard spec §3, DB-14) -----------------------

/** A pipeline of the session at `home`, read to its end, with no view over it yet. */
function readPipeline(home: string, spool?: string): { pipeline: Pipeline; notices: ReturnType<typeof bindingNotices> } {
  const result = bind({ roots: resolveRoots({ CLAUDE_CONFIG_DIR: home }, home), cwd: '/nowhere', session: SID });
  assert.ok(result.ok, JSON.stringify(result));
  const pipeline = new Pipeline(result.binding, spool);
  for (let n = 0; n < 10 && pipeline.replaying; n += 1) pipeline.step();
  assert.equal(pipeline.caughtUp, true, 'the precondition: read to its end');
  return { pipeline, notices: bindingNotices(result) };
}

test('DA-1: a Follower over a pipeline read before it existed draws and counts what that pipeline read, with no step of its own', () => {
  const result = bound(session());
  const reader = new HandedIngest(result.binding);
  const pipeline = new Pipeline(result.binding, undefined, reader);
  const notices = bindingNotices(result);
  pipeline.step();
  // A record that fails to normalize, read by the pipeline before any view is built over it.
  reader.handed = [{ event: 'line', agent: AGENT, session_id: SID, line: null }];
  pipeline.step();
  assert.equal(pipeline.caughtUp, true, 'the precondition: read to its end');
  assert.equal(pipeline.failed.get(AGENT), 1, 'the precondition: the pipeline counted it');
  const f = new Follower(pipeline, notices, { plain: true });
  // No step: what the view shows is what the pipeline handed over.
  assert.equal(f.replaying, false);
  assert.equal(f.health().skipped.get(AGENT), 1, 'the failed count crosses the hand-over');
  assert.ok(f.notices(0, 0).some((n) => n.text === '1 records failed to read'), JSON.stringify(f.notices(0, 0)));
  const rows = f.draw({ cols: 80, rows: 10 }, T0);
  assert.ok(rows.some((row) => row.includes('scout')), rows.join('\n'));
  assert.ok(!rows[0]?.includes('catching up'), rows[0]);
});

test('DA-1: two views over one pipeline read it once: the second is built caught up', () => {
  const { pipeline, notices } = readPipeline(session());
  const first = new Follower(pipeline, notices, { plain: true });
  first.step();
  const second = new Follower(pipeline, notices, { plain: true });
  assert.equal(second.replaying, false);
  assert.equal(second.pipeline, first.pipeline, 'the same instance, not a copy');
});

test('DA-1: a seed ui is where the view starts', () => {
  const { pipeline, notices } = readPipeline(session());
  const f = new Follower(pipeline, notices, { plain: true }, { ui: { selected: AGENT, cursor: AGENT } });
  assert.deepEqual(f.selection, { selected: AGENT, cursor: AGENT });
  f.draw({ cols: 80, rows: 12 }, T0);
  f.press('close');
  assert.deepEqual(f.selection, { selected: null, cursor: AGENT, scroll: 0 }, 'a key acts from the seed');
  // Unseeded, a view starts with nothing selected.
  assert.deepEqual(new Follower(pipeline, notices).selection, {});
});

test('DA-1: a view given a Surround reads what its owner ticked and never ticks it', () => {
  let reads = 0;
  const hooks = { state: () => { reads += 1; return 'ok' as const; } };
  const surround = new Surround(hooks, undefined, 0);
  surround.tick();
  const { pipeline, notices } = readPipeline(session());
  const f = new Follower(pipeline, notices, {}, { surround });
  for (let n = 0; n < 3; n += 1) f.step();
  assert.equal(reads, 1, "the owner's one tick is the only read");
  assert.equal(f.health().hooks, true, "the owner's read is the view's");
  assert.ok(!f.notices(0, 0).some((n) => n.text === 'no hooks'));
  // Without one, the view ticks its own on each step, as `follow` has it.
  reads = 0;
  const own = new Follower(readPipeline(session()).pipeline, notices, { hooks });
  own.step();
  own.step();
  assert.equal(reads, 2);
});

test('DA-1: run drives any View, not only a Follower', async () => {
  const { io, screen, keyboard } = fakeIo();
  const pressed: Action[] = [];
  let steps = 0;
  const view: View = {
    step: () => {
      steps += 1;
      return { more: false, changed: false };
    },
    replaying: false,
    draw: ({ cols, rows }) => Array.from({ length: rows }, () => 'x'.repeat(cols)),
    press: (action) => {
      pressed.push(action);
    },
  };
  const running = run(io, view);
  assert.equal(steps, 1, 'the first tick steps it');
  assert.ok(screen.written.some((w) => w.includes('x'.repeat(80))), 'and draws it');
  keyboard.emit('data', '\u001b[B');
  keyboard.emit('data', 'q');
  assert.equal(await running.done, 0);
  assert.deepEqual(pressed, ['down']);
});

// Alex 2026-12-12, the third scroll lag: a trackpad's wheel reports each drew a whole frame, and iTerm2 queued
// every one. Keys act at once; frames are held to one per KEY_DRAW_MS, and the newest state is drawn last.
test('a wheel burst acts on every report but draws at most one frame per KEY_DRAW_MS, and the last frame is the newest state', () => {
  const { io, screen, keyboard, wait, due } = fakeIo(80, 12);
  const f = countingView();
  const view = run(io, f);
  wait(KEY_DRAW_MS);
  const before = frames(screen.written).length;
  // 40 wheel reports, 2 ms apart (a trackpad's rate): 80 ms of input, each changing the frame.
  for (let n = 0; n < 40; n += 1) {
    keyboard.emit('data', '\u001b[<65;10;10M');
    due(2);
  }
  due(KEY_DRAW_MS);
  const drawnFrames = frames(screen.written).length - before;
  assert.equal(f.presses, 40, 'every report acted');
  assert.ok(drawnFrames >= 2 && drawnFrames <= Math.ceil(80 / KEY_DRAW_MS) + 1, `frames held to the budget: ${drawnFrames}`);
  // The last frame drawn is the state after the last report (control: drop the held draw and the tail is lost).
  const last = screen.written.filter((w) => w.startsWith('\u001b[?2026h\u001b[H')).at(-1) as string;
  assert.equal(last, paintScreen(f.draw({ cols: 80, rows: 12 }, io.now()), 80, 12));
  view.stop(0);
});

test('a frame equal to the last one handed over is not written again; a resize repaints whole regardless', () => {
  const { io, screen, keyboard, wait } = fakeIo(80, 12);
  const f = countingView();
  f.press = () => undefined; // Keys that change nothing: the wheel past a pane's end.
  const view = run(io, f);
  const before = screen.written.length;
  wait(KEY_DRAW_MS);
  keyboard.emit('data', '\u001b[B');
  assert.equal(f.draws, 2, 'the view was asked for a frame');
  assert.equal(screen.written.length, before, 'the same frame: nothing written');
  screen.emit('resize');
  assert.equal(screen.written.length, before + 1, 'a resize writes the frame even when its rows read the same');
  view.stop(0);
});

test('a held key draw is cancelled when the view stops: nothing is written after the terminal is given back', async () => {
  const { io, screen, keyboard, wait, due } = fakeIo();
  const view = run(io, countingView());
  wait(KEY_DRAW_MS);
  keyboard.emit('data', '\r');
  keyboard.emit('data', '\r'); // Within the budget: held.
  view.stop(0);
  await view.done;
  const after = screen.written.length;
  due(KEY_DRAW_MS * 2);
  assert.equal(screen.written.length, after);
  assert.ok(screen.written.at(-1)?.endsWith(LEAVE));
});

/** A hook watch whose state the test sets, and an offer that counts its installs (D314). */
function offered(start: 'none' | 'dead' | 'ok' | 'drift' | 'refused' | 'outdated', outcome: () => { ok: true } | { ok: false; text: string } = () => ({ ok: true }), upgrade?: string) {
  let state = start;
  let installs = 0;
  const hooks = { state: () => state };
  const offer: HookOffer = {
    kind: 'ready',
    ...(upgrade === undefined ? {} : { upgrade: () => (state === 'refused' ? upgrade : undefined) }),
    install: () => {
      installs += 1;
      const done = outcome();
      if (done.ok) state = 'ok';
      return done;
    },
  };
  return { hooks, offer, installs: () => installs, set: (next: typeof state) => (state = next) };
}

/** Draws until the view is caught up and has shown each notice in its slot, ending on the frame that shows `text`. */
const sees = (f: Follower, text: string) => {
  for (let n = 0; n < 10 && f.replaying; n += 1) f.step();
  for (let n = 0; n < 6; n += 1) if ((f.draw({ cols: 160, rows: 10 }, T0 + n * TURN_MS)[0] ?? '').includes(text)) return;
  assert.fail(`never drawn: ${text}`);
};
const OFFER = 'hooks: off · h installs them';
const REPIN = 'if you just upgraded, h re-pins hooks';

const hookTexts = (f: Follower) => f.notices(0, 0).filter((n) => n.kind === 'hooks').map((n) => n.text);

test('D314: with no hooks and a copy that can install them, the line offers h; h installs once and the line turns at once', () => {
  const o = offered('none');
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  f.step();
  assert.deepEqual(hookTexts(f), ['hooks: off · h installs them']);
  f.press('hooks'); // Before any frame nothing has offered it.
  assert.equal(o.installs(), 0);
  sees(f, OFFER);
  f.press('hooks');
  assert.equal(o.installs(), 1);
  assert.deepEqual(hookTexts(f), ['hooks on · the next question a session asks you shows ⏸'], 'read again on the press, not a tick later');
  assert.equal(f.health().hooks, true);
  f.press('hooks');
  assert.equal(o.installs(), 1, 'with hooks of ours, h does nothing');
  assert.equal(f.installRefused, null);
  // Drawn, the offer is on the view line in its own words (control: no offer, `no hooks`).
  const g = follower(session(), { hooks: offered('none').hooks, hookOffer: offered('none').offer });
  for (let n = 0; n < 10 && g.replaying; n += 1) g.step();
  assert.match(g.draw({ cols: 80, rows: 10 }, T0)[0] ?? '', /hooks: off · h installs them/);
  const bare = follower(session(), { hooks: offered('none').hooks });
  bare.step();
  assert.deepEqual(hookTexts(bare), ['no hooks']);
});

test('D314: dead entries are no hooks too and get the offer; drift, refused and outdated keep their words and h leaves them', () => {
  const dead = offered('dead');
  const f = follower(session(), { hooks: dead.hooks, hookOffer: dead.offer });
  f.step();
  assert.deepEqual(hookTexts(f), ['hooks: off · h installs them']);
  for (const state of ['drift', 'refused', 'outdated', 'ok'] as const) {
    const o = offered(state);
    const v = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
    v.step();
    v.press('hooks');
    assert.equal(o.installs(), 0, `${state}: hooks install is the deliberate act there`);
    assert.ok(!v.notices(0, 0).some((n) => n.text.includes('h installs')), state);
  }
});

test('D314: an npx copy is not offered h, and the line says a global install is needed; h does nothing', () => {
  const o = offered('none');
  const f = follower(session(), { hooks: o.hooks, hookOffer: { kind: 'global' } });
  f.step();
  assert.deepEqual(hookTexts(f), ['no hooks · needs npm install -g @uluops/agent-pane']);
  f.press('hooks');
  assert.equal(o.installs(), 0);
  assert.equal(f.installRefused, null);
});

test('D314: a refused h says so on the line and keeps hooks install\'s words for after; a throw is a refusal, not an end', () => {
  const o = offered('none', () => ({ ok: false, text: 'not installed: the install path has a character that is not safe in a hook command' }));
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  sees(f, OFFER);
  f.press('hooks');
  assert.deepEqual(hookTexts(f), ['hooks not installed: the reason prints when you quit']);
  assert.equal(f.installRefused, 'not installed: the install path has a character that is not safe in a hook command');
  // Pressed again, it tries again: the cause may have been fixed meanwhile.
  f.press('hooks');
  assert.equal(o.installs(), 2);
  const boom = offered('none', () => {
    throw Object.assign(new Error('EACCES: /secret/path'), { syscall: 'open' });
  });
  const g = follower(session(), { hooks: boom.hooks, hookOffer: boom.offer });
  sees(g, OFFER);
  assert.doesNotThrow(() => g.press('hooks'));
  assert.match(g.installRefused ?? '', /^hooks not changed: a file could not be read or written\. Check that/);
  assert.doesNotMatch(g.installRefused ?? '', /secret/, 'the path is not echoed');
  // A later h that works clears it.
  let fail = true;
  const later = offered('none', () => (fail ? { ok: false, text: 'x' } : { ok: true }));
  const h = follower(session(), { hooks: later.hooks, hookOffer: later.offer });
  sees(h, OFFER);
  h.press('hooks');
  fail = false;
  h.press('hooks');
  assert.equal(h.installRefused, null);
  assert.deepEqual(hookTexts(h), ['hooks on · the next question a session asks you shows ⏸']);
});

test('D314: the header\'s machine notices carry the offer too', () => {
  const o = offered('none');
  const surround = new Surround(o.hooks, undefined, 0, o.offer);
  surround.tick();
  assert.deepEqual(machineNotices(surround, 0).map((n) => n.text), ['hooks: off · h installs them']);
  surround.drew([OFFER]);
  surround.installHooks();
  assert.deepEqual(machineNotices(surround, 0).map((n) => n.text), ['hooks on · the next question a session asks you shows ⏸']);
  assert.deepEqual(machineNotices(surround, HOOKS_ON_MS), []);
});

test('review run #45: refused entries of this install at another version are offered a re-pin; h re-pins and the alarm goes', () => {
  const o = offered('refused', () => ({ ok: true }), '0.0.0+old.0123456789ab');
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  f.step();
  const drift = (v: Follower) => v.notices(0, 0).filter((n) => n.kind === 'drift').map((n) => n.text);
  assert.deepEqual(drift(f), [REPIN]);
  sees(f, REPIN);
  f.press('hooks');
  assert.equal(o.installs(), 1);
  assert.deepEqual(drift(f), [], 'read again on the press');
  // The same version with other code: D150's alarm, and no offer (control: an upgrade-less offer installs nothing).
  const same = offered('refused');
  const g = follower(session(), { hooks: same.hooks, hookOffer: same.offer });
  g.step();
  assert.deepEqual(drift(g), ['hooks refused: code changed · if that was you, run agent-pane hooks install']);
  g.press('hooks');
  assert.equal(same.installs(), 0);
  // A refused re-pin says so, and keeps install's words for after.
  const no = offered('refused', () => ({ ok: false, text: 'not installed: this package can be written by its group or by others' }), '0.0.0+old.0123456789ab');
  const h = follower(session(), { hooks: no.hooks, hookOffer: no.offer });
  sees(h, REPIN);
  h.press('hooks');
  assert.deepEqual(drift(h), ['hooks not re-pinned: the reason prints when you quit']);
  assert.equal(h.installRefused, 'not installed: this package can be written by its group or by others');
});

test('review run #45, L4: h reads the state first; hooks installed by another process since the last tick are left alone', () => {
  const o = offered('none');
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  sees(f, OFFER); // Ticked as `none`, and offered.
  o.set('ok'); // Another process installed since.
  f.press('hooks');
  assert.equal(o.installs(), 0);
});

test('review run #45, L5: a refusal kept from h is dropped once the hooks run, so no stale reason prints at quit', () => {
  const o = offered('none', () => ({ ok: false, text: 'settings.json is not valid JSON; nothing was changed' }));
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  sees(f, OFFER);
  f.press('hooks');
  assert.equal(f.installRefused, 'settings.json is not valid JSON; nothing was changed');
  o.set('ok'); // Installed some other way.
  f.step();
  assert.equal(f.installRefused, null);
});

test('run #46, A1: a copy install would refuse gets no offer; the line names the refusal, in place of code changed', () => {
  const offer: HookOffer = { kind: 'refused', reason: 'package writable by its group or others' };
  for (const [state, kind, text] of [
    ['refused', 'drift', 'hooks refused: package writable by its group or others'],
    ['none', 'hooks', 'no hooks · agent-pane hooks install says how to fix it'],
    ['dead', 'hooks', 'no hooks · agent-pane hooks install says how to fix it'],
  ] as const) {
    const f = follower(session(), { hooks: { state: () => state }, hookOffer: offer });
    f.step();
    const said = f.notices(0, 0).filter((n) => n.text.includes('hooks'));
    assert.deepEqual(said.map((n) => [n.kind, n.text]), [[kind, text]], state);
    assert.doesNotThrow(() => f.press('hooks'));
    assert.equal(f.installRefused, null, `${state}: h does nothing`);
  }
});

test('run #46, A5: h asks the upgrade again on the press, so entries rewritten while refused are judged as they are now', () => {
  let upgrade: string | undefined = '0.0.0+old.0123456789ab';
  let installs = 0;
  const offer: HookOffer = { kind: 'ready', install: () => ((installs += 1), { ok: true }), upgrade: () => upgrade };
  const f = follower(session(), { hooks: { state: () => 'refused' as const }, hookOffer: offer });
  sees(f, REPIN); // Cached: an upgrade, and offered.
  upgrade = undefined; // The entries were rewritten, and are no longer this install's at another version.
  f.press('hooks');
  assert.equal(installs, 0);
});

// --- PC-5: what a new user is told -----------------------------------------------------------------------------

test('PC-5: h that worked says so from the first draw after it, for HOOKS_ON_MS, and only while the hooks run', () => {
  const on = 'hooks on · the next question a session asks you shows ⏸';
  const said = (s: Surround, at: number) => s.justOn(at).map((n) => n.text);
  const o = offered('none');
  const s = new Surround(o.hooks, undefined, 0, o.offer);
  s.tick();
  assert.deepEqual(said(s, 0), [], 'nothing before a press');
  s.drew([OFFER]);
  s.installHooks();
  assert.deepEqual(said(s, 50_000), [on], 'counted from when a view first says it, not from the press');
  assert.deepEqual(said(s, 50_000 + HOOKS_ON_MS - 1), [on]);
  assert.deepEqual(said(s, 50_000 + HOOKS_ON_MS), []);
  assert.deepEqual(said(s, 50_001), [], 'gone for good, whatever the clock does');
  // Hooks that stopped running meanwhile are not on.
  const q = offered('none');
  const t = new Surround(q.hooks, undefined, 0, q.offer);
  t.drew([OFFER]);
  t.installHooks();
  q.set('drift');
  t.tick();
  assert.deepEqual(said(t, 0), []);
  // A refused h says nothing is on, and a clock stepped back ends it.
  const no = new Surround(offered('none').hooks, undefined, 0, offered('none', () => ({ ok: false, text: 'x' })).offer);
  no.drew([OFFER]);
  no.installHooks();
  assert.deepEqual(said(no, 0), []);
  const r = offered('none');
  const back = new Surround(r.hooks, undefined, 0, r.offer);
  back.drew([OFFER]);
  back.installHooks();
  assert.deepEqual(said(back, 9000), [on]);
  assert.deepEqual(said(back, 10), []);
});

test('PC-5: a refusal with words for the line shows them in place of `the reason prints`, and keeps the full text for after', () => {
  const o = offered('none', () => ({ ok: false, text: 'the full text', line: 'hooks not installed: run claude once, then press h again' }));
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  sees(f, OFFER);
  f.press('hooks');
  assert.deepEqual(hookTexts(f), ['hooks not installed: run claude once, then press h again']);
  assert.equal(f.installRefused, 'the full text');
});

test('PC-5: offered is no hooks of ours and a copy that can install them, nothing else', () => {
  const at = (state: Parameters<typeof offered>[0], offer?: HookOffer) => {
    const o = offered(state);
    const s = new Surround(o.hooks, undefined, 0, offer ?? o.offer);
    s.tick();
    return s.offered;
  };
  assert.deepEqual([at('none'), at('dead'), at('ok'), at('refused')], [true, true, false, false]);
  assert.deepEqual([at('none', { kind: 'global' }), at('none', { kind: 'refused', reason: 'x' })], [false, false]);
});

// --- review runs #55 to #57: what h acts on, and hooks turned off in settings ----------------------------------

test('run #55: h does only what the last frame offered: hidden, cut, or offered as something else, it does nothing', () => {
  const o = offered('none');
  const f = follower(session(), { hooks: o.hooks, hookOffer: o.offer });
  sees(f, OFFER);
  // Too narrow for the offer's words: the frame on screen no longer says what h does.
  assert.ok(!(f.draw({ cols: 24, rows: 10 }, T0)[0] ?? '').includes(OFFER));
  f.press('hooks');
  assert.equal(o.installs(), 0);
  sees(f, OFFER);
  f.press('hooks');
  assert.equal(o.installs(), 1, 'control: on screen, it installs');
  // Offered an install; by the press the entries are another version's. A re-pin vouches for code, and was not offered.
  const p = offered('none', () => ({ ok: true }), '0.0.0+old.0123456789ab');
  const g = follower(session(), { hooks: p.hooks, hookOffer: p.offer });
  sees(g, OFFER);
  p.set('refused');
  g.press('hooks');
  assert.equal(p.installs(), 0);
  sees(g, REPIN);
  g.press('hooks');
  assert.equal(p.installs(), 1, 'control: offered as a re-pin, it re-pins');
  // Drift: an install there vouches for changed code, so h is not its key, whatever the frame says.
  const d = offered('drift');
  const e = new Surround(d.hooks, undefined, 0, d.offer);
  e.tick();
  e.drew(['h turns on alerts'], 'h turns on alerts');
  e.installHooks();
  assert.equal(d.installs(), 0);
  // The list's own offer counts when it is given, and words that only hold an offer do not (ship run #70).
  const q = offered('none');
  const s = new Surround(q.hooks, undefined, 0, q.offer);
  s.tick();
  s.drew(['h turns on alerts']);
  s.installHooks();
  assert.equal(q.installs(), 0, 'words nobody named as an offer');
  s.drew(['a session named: h turns on alerts'], 'h turns on alerts');
  s.installHooks();
  assert.equal(q.installs(), 0, 'a longer text that spells it');
  s.drew(['h turns on alerts'], 'h turns on alerts');
  s.installHooks();
  assert.equal(q.installs(), 1);
});

test('run #56: disableAllHooks is said in both views, no prompt is claimed seen, and h is not offered', () => {
  const o = offered('ok');
  const hooks = { state: () => 'disabled' as const };
  const f = follower(session(), { hooks, hookOffer: o.offer });
  f.step();
  assert.deepEqual(hookTexts(f), ['hooks off: disableAllHooks is set in settings.json']);
  assert.equal(f.health().hooks, false, 'the grid says no hooks');
  const s = new Surround(hooks, undefined, 0, o.offer);
  s.tick();
  assert.deepEqual(machineNotices(s, 0).map((n) => n.text), ['hooks off: disableAllHooks is set in settings.json']);
  s.drew([OFFER]);
  s.installHooks();
  assert.equal(o.installs(), 0);
});

test('run #57: promptsUnseen is the states in which no hook of ours runs, and never a guess', () => {
  for (const [state, unseen] of [['none', true], ['dead', true], ['refused', true], ['disabled', true], ['ok', false], ['drift', false], ['outdated', false], ['unreadable', false]] as const) {
    const s = new Surround({ state: () => state }, undefined, 0);
    s.tick();
    assert.equal(s.promptsUnseen, unseen, state);
  }
  assert.equal(new Surround(undefined, undefined, 0).promptsUnseen, false, 'no hook state to read');
});

test('ship run #78: a clock set back an hour freezes neither the keys nor the ages', () => {
  const { io, screen, keyboard, wait, due } = fakeIo(80, 12);
  const f = countingView();
  const view = run(io, f);
  wait(KEY_DRAW_MS);
  keyboard.emit('data', '\u001b[<65;10;10M');
  let before = frames(screen.written).length;
  wait(-3_600_000);
  keyboard.emit('data', '\u001b[<65;10;10M');
  assert.equal(frames(screen.written).length, before + 1, 'the key draws at once');
  keyboard.emit('data', '\u001b[<65;10;10M');
  due(KEY_DRAW_MS);
  assert.equal(frames(screen.written).length, before + 2, 'and the next one within the budget');
  view.stop(0);

  const quiet = fakeIo();
  const ages = run(quiet.io, follower(session()));
  for (let n = 0; n < 5 && quiet.queue[0]?.ms === 0; n += 1) quiet.advance(0); // finish replay
  quiet.wait(-3_600_000);
  before = quiet.screen.written.length;
  quiet.screen.columns = 81; // So a draw paints other rows.
  quiet.advance(POLL_MS);
  assert.ok(quiet.screen.written.length > before, 'the next poll draws');
  ages.stop(0);
});
