// The CLI on a real terminal (ship run #74): `follow` and the dashboard take the screen and give it back, whichever way
// they are stopped. Every other test drives `run` with a screen of its own, so the wiring in `cli.ts` (the signals, the
// exit codes, `--no-mouse`, the sweep at start) was held by nothing. Python's `pty` makes the terminal: Node has none.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const CLI = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
const SID = 'aaaaaaaa-0000-4000-8000-000000000074';
const OLD = 'bbbbbbbb-0000-4000-8000-000000000074';
const ENTER = '\u001b[?1049h';
const LEAVE = '\u001b[?1049l';
const MOUSE = '\u001b[?1000h';

/** Runs argv on a new terminal; once `until` is on it, sends the keys or the signal (`later:` waits 3 s, some ticks, first); then waits for the end. */
const DRIVER = `
import fcntl, json, os, pty, select, signal, struct, sys, termios, time
until, act, argv = sys.argv[1].encode(), sys.argv[2], sys.argv[3:]
pid, fd = pty.fork()
if pid == 0:
    os.execv(argv[0], argv)
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 30, 100, 0, 0))
out, sent, ended, end = b'', False, None, time.time() + 30
while time.time() < end:
    ready, _, _ = select.select([fd], [], [], 0.05)
    if ready:
        try:
            got = os.read(fd, 65536)
        except OSError:
            got = b''
        out += got
        if not got:
            ready = []
            time.sleep(0.01)
    if ended is not None and not ready:
        break
    if not sent and until in out:
        sent = True
        if act.startswith('later:'):
            act, held = act[6:], time.time() + 3
            while time.time() < held:
                if select.select([fd], [], [], 0.05)[0]:
                    out += os.read(fd, 65536)
        if act.startswith('SIG'):
            os.kill(pid, getattr(signal, act))
        else:
            os.write(fd, act.encode())
    if ended is None:
        done, status = os.waitpid(pid, os.WNOHANG)
        if done:
            ended = os.waitstatus_to_exitcode(status)
if ended is None:
    os.kill(pid, signal.SIGKILL)
print(json.dumps({'code': ended, 'out': out.decode('utf-8', 'replace')}))
`;

const python = spawnSync('python3', ['-c', 'import pty, os; os.waitstatus_to_exitcode'], { encoding: 'utf8' }).status === 0;
const skip = python ? false : 'needs python3.9 or later, for a terminal';

function home() {
  const dir = realpathSync(tempDir('agent-pane-terminal-'));
  const project = join(dir, '.claude', 'projects', '-w');
  mkdirSync(join(project, SID, 'subagents'), { recursive: true });
  const at = new Date().toISOString();
  writeFileSync(join(project, `${SID}.jsonl`), `${JSON.stringify({ type: 'user', uuid: 'u', sessionId: SID, cwd: '/w', entrypoint: 'cli', timestamp: at, message: { content: 'hello' } })}\n`);
  const spool = join(dir, '.uluops', 'panes', 'data', OLD, 'spool.jsonl');
  mkdirSync(join(spool, '..'), { recursive: true, mode: 0o700 });
  writeFileSync(spool, '{}\n', { mode: 0o600 });
  const old = Date.now() / 1000 - 8 * 86_400;
  for (const path of [spool, join(spool, '..')]) utimesSync(path, old, old);
  return { dir, spool };
}

function on(args: string[], act: string, until = ENTER, prepare: (dir: string) => void = () => undefined) {
  const { dir, spool } = home();
  prepare(dir);
  const env = { HOME: dir, CLAUDE_CONFIG_DIR: join(dir, '.claude'), PATH: '/usr/bin:/bin', TERM: 'xterm-256color' };
  const r = spawnSync('python3', ['-c', DRIVER, until, act, process.execPath, CLI, ...args], { env: { ...process.env, ...env, PATH: process.env['PATH'] ?? '', CLAUDE_CODE_SESSION_ID: '' }, encoding: 'utf8', timeout: 45_000 });
  assert.equal(r.status, 0, r.stderr);
  return { ...(JSON.parse(r.stdout) as { code: number | null; out: string }), swept: !existsSync(spool) };
}

const VIEWS: [string, string[], string][] = [
  ['the dashboard', [], 'WAITING ON YOU'],
  ['follow', ['follow', '--session', SID], 'aaaaaaaa'],
];

for (const [name, args, drawn] of VIEWS) {
  test(`${name} takes the terminal, and gives it back on q and on each signal, with that signal's code`, { skip }, () => {
    for (const [act, code] of [['q', 0], ['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const) {
      const r = on(args, act, drawn);
      assert.equal(r.code, code, `${act}: ${r.out.slice(-300)}`);
      assert.ok(r.out.indexOf(ENTER) >= 0 && r.out.lastIndexOf(LEAVE) > r.out.indexOf(drawn), `${act}: the screen is given back after the last frame`);
      assert.equal(r.swept, true, `${act}: the week-old spool was cleared at the start`);
    }
  });

  test(`${name} asks for the mouse, and not under --no-mouse`, { skip }, () => {
    assert.ok(on(args, 'q', drawn).out.includes(MOUSE));
    assert.ok(!on([...args, '--no-mouse'], 'q', drawn).out.includes(MOUSE));
  });
}

test('ship run #77: hook typed at a terminal is refused, with the command that was meant', { skip }, () => {
  const r = on(['hook'], 'q', 'hooks install');
  assert.equal(r.code, 2, r.out);
  assert.ok(r.out.includes('run agent-pane hooks install'));
});

test('ship run #83: a hook line with a time no clock reaches does not hang follow, which still quits', { skip }, () => {
  const agent = 'a16c5fbf1e4addb07';
  // Ticks have passed: the line has been read.
  const r = on(['follow', '--session', SID], 'later:q', ENTER, (dir) => {
    // A call and its spend, so the pane has a strip to draw: with none, nothing measured its span.
    const at = (ago: number) => ({ agentId: agent, isSidechain: true, sessionId: SID, timestamp: new Date(Date.now() - ago).toISOString() });
    const usage = { input_tokens: 1, output_tokens: 5, cache_read_input_tokens: 1, cache_creation_input_tokens: 1 };
    const lines = [
      { type: 'user', uuid: 'p', ...at(9000), message: { content: 'look at the fold' } },
      { type: 'assistant', uuid: 'q', ...at(8000), message: { id: 'm', usage, content: [{ type: 'tool_use', id: 'c', name: 'Read', input: { file_path: '/w/a' } }] } },
      { type: 'user', uuid: 'r', ...at(7000), message: { content: [{ type: 'tool_result', tool_use_id: 'c', content: 'ok' }] } },
    ];
    writeFileSync(join(dir, '.claude', 'projects', '-w', SID, 'subagents', `agent-${agent}.jsonl`), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    const spool = join(dir, '.uluops', 'panes', 'data', SID);
    mkdirSync(spool, { recursive: true, mode: 0o700 });
    // 1e306 is a number JSON holds; in ms it is Infinity. The session's end is what a strip's span is drawn to.
    writeFileSync(join(spool, 'spool.jsonl'), `{"event":"SessionEnd","t_recv":1e306,"payload":{"session_id":"${SID}","reason":"exit"}}\n`, { mode: 0o600 });
  });
  assert.equal(r.code, 0, `${String(r.code)}: ${r.out.slice(-300)}`);
});

test('ship run #83: a view that lost its terminal says nothing after it; one that quit says what it could not clear', { skip: skip !== false ? skip : process.getuid?.() === 0 ? 'root clears anything' : false }, () => {
  for (const [name, args, drawn] of VIEWS) {
    const said = (act: string) => {
      let data = '';
      const r = on(args, act, drawn, (dir) => {
        data = join(dir, '.uluops', 'panes', 'data');
        chmodSync(data, 0o000);
      });
      chmodSync(data, 0o700);
      return r.out.slice(r.out.lastIndexOf(LEAVE));
    };
    assert.match(said('q'), /agent-pane: .*EACCES/, `control: ${name}`);
    assert.doesNotMatch(said('SIGHUP'), /agent-pane: /, name);
  }
});
