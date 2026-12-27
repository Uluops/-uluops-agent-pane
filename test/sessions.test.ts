import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import {
  agentCount,
  byActivity,
  configDirGone,
  folderSlug,
  formatSessions,
  listSessions,
  parseSince,
  resolveRoots,
  selectSessions,
  SESSIONS_SHOWN,
  slugOf,
  type ReadFault,
  type Session,
} from '../src/sessions.js';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const cli = new URL('../../dist/cli.js', import.meta.url).pathname;

function fixture() {
  const claude = realpathSync(tempDir('agent-pane-sessions-'));
  const roots = resolveRoots({ CLAUDE_CONFIG_DIR: claude }, '/nonexistent');
  mkdirSync(join(roots.projects, '-one', A, 'subagents'), { recursive: true });
  mkdirSync(join(roots.projects, '-two'));
  writeFileSync(join(roots.projects, '-one', `${A}.jsonl`), '');
  writeFileSync(join(roots.projects, '-two', `${B}.jsonl`), '');
  writeFileSync(join(roots.projects, '-one', A, 'subagents', 'agent-a16c5fbf.jsonl'), '');
  writeFileSync(join(roots.projects, '-one', A, 'subagents', 'agent-a16c5fbf.meta.json'), '');
  writeFileSync(join(roots.projects, '-one', A, 'subagents', 'agent-x.jsonl'), ''); // A name `ingest` refuses.
  utimesSync(join(roots.projects, '-one', `${A}.jsonl`), 100, 100);
  utimesSync(join(roots.projects, '-two', `${B}.jsonl`), 200, 200);
  return { claude, roots };
}

test('CLAUDE_CONFIG_DIR moves the root, and sessions list newest first', () => {
  const { claude, roots } = fixture();
  assert.equal(roots.projects, join(claude, 'projects'));
  assert.deepEqual(listSessions(roots).map((s) => s.id), [B, A]);
});

test('a name failing its pattern is never listed, nor is a linked transcript', () => {
  const { roots } = fixture();
  writeFileSync(join(roots.projects, '-one', 'bad name!.jsonl'), '');
  writeFileSync(join(roots.projects, '-one', 'notes.txt'), '');
  symlinkSync(join(roots.projects, '-two', `${B}.jsonl`), join(roots.projects, '-one', 'linked-00.jsonl'));
  mkdirSync(join(roots.projects, 'bad.slug'));
  writeFileSync(join(roots.projects, 'bad.slug', 'cccccccc-0.jsonl'), '');
  assert.deepEqual(listSessions(roots).map((s) => s.id), [B, A]);
});

test('agents are counted from subagents/agent-*.jsonl alone', () => {
  const { roots } = fixture();
  const [b, a] = listSessions(roots);
  assert.ok(a && b);
  assert.deepEqual([agentCount(a), agentCount(b)], [1, 0]);
});

test('a line carries the prefix, age, agents and folder', () => {
  const { roots } = fixture();
  const [b, a] = listSessions(roots);
  assert.ok(a && b);
  const now = 200_000 + 90 * 60_000;
  assert.equal(formatSessions([b], now), `bbbbbbbb    1h     0  -two\n`);
  assert.equal(formatSessions([a], 100_000 + 3 * 86_400_000), `aaaaaaaa    3d     1  -one\n`);
  assert.equal(formatSessions([a], 100_000 + 5 * 60_000), `aaaaaaaa    5m     1  -one\n`);
});

test('`agent-pane sessions` prints the store and survives a missing one', () => {
  const { claude } = fixture();
  const env = { ...process.env, CLAUDE_CONFIG_DIR: claude };
  const listed = spawnSync(process.execPath, [cli, 'sessions'], { encoding: 'utf8', env });
  assert.equal(listed.status, 0);
  // `A`'s transcript is the older, and its agent wrote last: it leads, as on the dashboard (review run #55).
  assert.deepEqual(listed.stdout.trim().split('\n').map((line) => line.slice(0, 8)), ['aaaaaaaa', 'bbbbbbbb']);

  // A config folder with no store in it yet; one that is not there at all is PC-8's, below.
  const missing = { ...process.env, CLAUDE_CONFIG_DIR: realpathSync(tempDir('agent-pane-no-store-')) };
  const empty = spawnSync(process.execPath, [cli, 'sessions'], { encoding: 'utf8', env: missing });
  assert.deepEqual([empty.status, empty.stdout], [0, '']);
});

test('age changes unit exactly at the hour and at two days, and a future file reads 0m', () => {
  const { roots } = fixture();
  const [b] = listSessions(roots);
  assert.ok(b);
  const age = (minutes: number) => formatSessions([b], 200_000 + minutes * 60_000).slice(9, 15).trim();
  assert.deepEqual([59, 60, 47 * 60 + 59, 48 * 60].map(age), ['59m', '1h', '47h', '2d']);
  assert.equal(age(-5), '0m');
});

test('equal times list by id, whichever the folders give first', () => {
  const { roots } = fixture();
  utimesSync(join(roots.projects, '-two', `${B}.jsonl`), 100, 100);
  assert.deepEqual(listSessions(roots).map((s) => s.id), [A, B]);
});

test('an empty CLAUDE_CONFIG_DIR means the default, not the current folder', () => {
  assert.equal(resolveRoots({ CLAUDE_CONFIG_DIR: '' }, '/nonexistent').projects, '/nonexistent/.claude/projects');
});

test('a folder that lists but cannot be read into does not stop the listing', (t) => {
  const { roots } = fixture();
  const folder = join(roots.projects, '-one');
  chmodSync(folder, 0o400);
  t.after(() => chmodSync(folder, 0o755));
  assert.deepEqual(listSessions(roots).map((s) => s.id), [B]);
});

// D178: --since, --folder, and the newest 20 unless --all.

test('--since N is the first age the column prints past N, in its own units, and nothing else', () => {
  assert.deepEqual(['1m', '30m', '2h', '3d', '99999d'].map(parseSince), [120_000, 1_860_000, 10_800_000, 345_600_000, 100_000 * 86_400_000]);
  for (const bad of ['', '0m', '05m', '3', 'd', '3D', '3s', ' 3d', '3d ', '3dd', '-3d', '+3d', '1.5h', '100000d', '３d'])
    assert.equal(parseSince(bad), undefined, JSON.stringify(bad));
});

test('a folder name is the path with everything but ASCII letters and digits turned to -', () => {
  assert.equal(slugOf('/Users/me/work-himn'), '-Users-me-work-himn');
  assert.equal(slugOf('/private/tmp/a.b_c/é'), '-private-tmp-a-b-c--');
});

function at(id: string, slug: string, mtimeMs: number): Session {
  return { id, slug, transcript: `/x/${slug}/${id}.jsonl`, mtimeMs };
}

test('--folder matches the folder name exactly, never a part of it', () => {
  const list = [at('a', '-Users-me-uluops', 3), at('b', '-private-tmp-x--Users-me-uluops-scratchpad', 2), at('c', '-Users-me-uluops-web', 1)];
  assert.deepEqual(selectSessions(list, 10, { slug: '-Users-me-uluops' }).shown.map((s) => s.id), ['a']);
  assert.deepEqual(selectSessions(list, 10, {}).shown.map((s) => s.id), ['a', 'b', 'c']);
});

test('--since keeps every row the column prints as N or less, and a file from the future (D178, Alex 2026-11-15)', () => {
  const now = 100 * 3_600_000;
  const bound = parseSince('2h') as number;
  const list = [at('future', '-f', now + 5), at('2h59m59s', '-f', now - bound + 1), at('3h', '-f', now - bound)];
  assert.deepEqual(selectSessions(list, now, { sinceMs: bound }).shown.map((s) => s.id), ['future', '2h59m59s']);
  // The rows it keeps are the rows the column prints as 2h or less.
  const printed = (s: Session) => formatSessions([s], now).trim().split(/\s+/)[1];
  assert.deepEqual(list.map(printed), ['0m', '2h', '3h']);
});

test('the cut keeps the newest and counts what it left out after the filters, not before', () => {
  const list = Array.from({ length: 25 }, (_, n) => at(`s${String(n).padStart(2, '0')}`, n % 5 === 0 ? '-other' : '-here', 100 - n));
  const all = selectSessions(list, 100, { limit: SESSIONS_SHOWN });
  assert.equal(SESSIONS_SHOWN, 20);
  assert.deepEqual([all.shown.length, all.older, all.shown[0]?.id, all.shown[19]?.id], [20, 5, 's00', 's19']);
  const here = selectSessions(list, 100, { slug: '-here', limit: SESSIONS_SHOWN });
  assert.deepEqual([here.shown.length, here.older], [20, 0]);
  const few = selectSessions(list, 100, { slug: '-here', limit: 3 });
  assert.deepEqual([few.shown.map((s) => s.id), few.older], [['s01', 's02', 's03'], 17]);
  assert.deepEqual([selectSessions(list, 100, {}).shown.length, selectSessions(list, 100, {}).older], [25, 0]);
});

function store(count: number) {
  const claude = realpathSync(tempDir('agent-pane-sessions-cut-'));
  const here = realpathSync(tempDir('agent-pane-sessions-here-'));
  const projects = join(claude, 'projects');
  const now = Date.now() / 1000;
  for (let n = 0; n < count; n += 1) {
    const slug = n === 0 ? slugOf(here) : `-elsewhere-${n}`;
    mkdirSync(join(projects, slug), { recursive: true });
    const file = join(projects, slug, `${String(n).padStart(8, '0')}-0000.jsonl`);
    writeFileSync(file, '');
    utimesSync(file, now - n * 3600, now - n * 3600); // n hours old
  }
  return { env: { ...process.env, CLAUDE_CONFIG_DIR: claude }, here };
}

test('`sessions` prints the newest 20 and says on stderr how many older it left; --all prints them', () => {
  const { env } = store(23);
  const cut = spawnSync(process.execPath, [cli, 'sessions'], { encoding: 'utf8', env });
  assert.deepEqual([cut.status, cut.stdout.trim().split('\n').length, cut.stderr], [0, 20, '3 older: --all\n']);
  assert.equal(cut.stdout.split('\n')[0]?.slice(0, 8), '00000000');
  const all = spawnSync(process.execPath, [cli, 'sessions', '--all'], { encoding: 'utf8', env });
  assert.deepEqual([all.status, all.stdout.trim().split('\n').length, all.stderr], [0, 23, '']);
});

test('`sessions --since 2h` keeps the rows printed 2h or less', () => {
  const { env } = store(5);
  const r = spawnSync(process.execPath, [cli, 'sessions', '--since', '2h'], { encoding: 'utf8', env });
  assert.deepEqual([r.status, r.stdout.trim().split('\n').map((l) => l.slice(0, 8))], [0, ['00000000', '00000001', '00000002']]);
});

test('`sessions --folder` takes a path, and . is the folder it runs in', () => {
  const { env, here } = store(4);
  const byPath = spawnSync(process.execPath, [cli, 'sessions', '--folder', here], { encoding: 'utf8', env });
  assert.deepEqual([byPath.status, byPath.stdout.trim().split('\n').map((l) => l.slice(0, 8))], [0, ['00000000']]);
  const dot = spawnSync(process.execPath, [cli, 'sessions', '--folder', '.'], { encoding: 'utf8', env, cwd: here });
  assert.equal(dot.stdout, byPath.stdout);
  const none = spawnSync(process.execPath, [cli, 'sessions', '--folder', join(here, 'absent')], { encoding: 'utf8', env });
  assert.deepEqual([none.status, none.stdout, none.stderr], [0, '', 'agent-pane: no sessions found for that folder; leave out --folder to see every one\n'], 'stdout stays a list for a pipe');
});

test('`sessions` refuses a bad --since, a missing value and a repeated flag with 2, echoing nothing', () => {
  const { env } = store(1);
  for (const args of [['--since', '3x'], ['--since', '\u001b[31m3d'], ['--since'], ['--folder'], ['--all', '--all'], ['--since', '3d', '--since', '2d'], ['extra']]) {
    const r = spawnSync(process.execPath, [cli, 'sessions', ...args], { encoding: 'utf8', env });
    assert.equal(r.status, 2, args.join(' '));
    assert.equal(r.stdout, '');
    assert.ok(!r.stderr.includes('\u001b'), args.join(' '));
  }
});

test('a folder is matched by its real path: through a link, in the case on disk, and when it is gone', () => {
  const root = realpathSync(tempDir('agent-pane-folder-'));
  mkdirSync(join(root, 'Real', 'Sub'), { recursive: true });
  symlinkSync(join(root, 'Real'), join(root, 'link'));
  const real = slugOf(join(root, 'Real', 'Sub'));
  assert.equal(folderSlug(join(root, 'link', 'Sub'), '/'), real, 'through a link');
  assert.equal(folderSlug('Sub', join(root, 'link')), real, 'relative to the current folder');
  assert.equal(folderSlug(join(root, 'link', 'Sub', 'gone', 'deeper'), '/'), slugOf(join(root, 'Real', 'Sub', 'gone', 'deeper')), 'gone, under a link');
  // Only where the file system ignores case: elsewhere `real` is another folder.
  if (existsSync(join(root, 'real'))) assert.equal(folderSlug(join(root, 'real', 'sub'), '/'), real, 'the case on disk');
});

test('`sessions` with stderr closed still exits 0 when it has a note to write', () => {
  const { env } = store(23);
  const r = spawnSync('bash', ['-c', '"$0" "$1" sessions 2>&1 >/dev/null | true; echo "${PIPESTATUS[0]}"', process.execPath, cli], { encoding: 'utf8', env });
  assert.equal(r.stdout.trim(), '0');
});

test('`sessions --folder ""` is refused, so an unset variable is not this folder', () => {
  const { env } = store(1);
  const r = spawnSync(process.execPath, [cli, 'sessions', '--folder', ''], { encoding: 'utf8', env });
  assert.deepEqual([r.status, r.stdout], [2, '']);
});

test('run #55: byActivity dates a session by its newest agent file or spool, as the dashboard does', () => {
  const { claude, roots } = fixture();
  const agent = join(roots.projects, '-one', A, 'subagents', 'agent-a16c5fbf.jsonl');
  const ages = (spool?: string) => byActivity(listSessions(roots), (id) => (id === A ? spool : undefined)).map((s) => [s.id, s.mtimeMs]);
  utimesSync(agent, 300, 300);
  assert.deepEqual(ages(), [[A, 300_000], [B, 200_000]]);
  utimesSync(agent, 50, 50); // Older than its transcript: the transcript's time stands.
  assert.deepEqual(ages(), [[B, 200_000], [A, 100_000]]);
  const spool = join(claude, 'spool.jsonl');
  writeFileSync(spool, '');
  utimesSync(spool, 400, 400);
  assert.deepEqual(ages(join(claude, 'absent')), [[B, 200_000], [A, 100_000]], 'a spool not there');
  assert.deepEqual(ages(spool), [[A, 400_000], [B, 200_000]]);
  // The command: `--since` keeps a session whose agent wrote just now.
  utimesSync(agent, new Date(), new Date());
  const r = spawnSync(process.execPath, [cli, 'sessions', '--since', '5m'], { encoding: 'utf8', env: { ...process.env, HOME: claude, CLAUDE_CONFIG_DIR: claude } });
  assert.deepEqual([r.status, r.stdout.slice(0, 8), r.stdout.split('\n').length], [0, 'aaaaaaaa', 2]);
});

test('run #55: a folder that cannot be read is named with its reason, never `no sessions found`', () => {
  const { claude, roots } = fixture();
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, 'sessions', ...args], { encoding: 'utf8', env: { ...process.env, HOME: claude, CLAUDE_CONFIG_DIR: claude } });
  chmodSync(join(roots.projects, '-two'), 0);
  try {
    const faults: ReadFault[] = [];
    assert.deepEqual(listSessions(roots, faults).map((s) => s.id), [A]);
    assert.deepEqual(faults, [{ folder: '-two', code: 'EACCES' }]);
    const partly = run();
    assert.deepEqual([partly.status, partly.stdout.slice(0, 8)], [0, 'aaaaaaaa']);
    assert.equal(partly.stderr, "agent-pane: can't read $CLAUDE_CONFIG_DIR/projects/-two (EACCES); sessions there are not listed\n");
  } finally {
    chmodSync(join(roots.projects, '-two'), 0o700);
  }
  chmodSync(roots.projects, 0);
  try {
    const none = run();
    assert.deepEqual([none.status, none.stdout], [2, '']);
    assert.equal(none.stderr, "agent-pane: can't read $CLAUDE_CONFIG_DIR/projects (EACCES), so no sessions are listed\n");
  } finally {
    chmodSync(roots.projects, 0o700);
  }
  const faults: ReadFault[] = [];
  assert.deepEqual(listSessions({ projects: join(claude, 'absent') }, faults), []);
  assert.deepEqual(faults, [], 'control: not there yet is no fault');
});

test('PC-8: only a CLAUDE_CONFIG_DIR that is set and names nothing is gone', () => {
  const here = realpathSync(tempDir('agent-pane-config-'));
  assert.equal(configDirGone({}), false);
  assert.equal(configDirGone({ CLAUDE_CONFIG_DIR: '' }), false, 'empty falls back to ~/.claude, as resolveRoots does');
  assert.equal(configDirGone({ CLAUDE_CONFIG_DIR: here }), false);
  assert.equal(configDirGone({ CLAUDE_CONFIG_DIR: join(here, 'nope') }), true);
  writeFileSync(join(here, 'file'), '');
  assert.equal(configDirGone({ CLAUDE_CONFIG_DIR: join(here, 'file', 'under') }), true, 'nothing can be under a file');
  mkdirSync(join(here, 'shut', 'config'), { recursive: true });
  chmodSync(join(here, 'shut'), 0o000);
  try {
    assert.equal(configDirGone({ CLAUDE_CONFIG_DIR: join(here, 'shut', 'config') }), false, 'EACCES is the read to name');
  } finally {
    chmodSync(join(here, 'shut'), 0o700);
  }
  const r = spawnSync(process.execPath, [cli, 'sessions'], { cwd: here, env: { HOME: here, PATH: '/usr/bin:/bin', CLAUDE_CONFIG_DIR: join(here, 'nope') }, encoding: 'utf8' });
  assert.deepEqual([r.status, r.stderr], [2, 'agent-pane: CLAUDE_CONFIG_DIR names a folder that does not exist, so no sessions are listed\n']);
});

test('ship run #79: a linked project folder that hides sessions is named; one beside its target, or leading nowhere, is not', () => {
  const { claude, roots } = fixture();
  const away = join(claude, 'elsewhere');
  mkdirSync(away);
  writeFileSync(join(away, 'cccccccc-0000-4000-8000-000000000003.jsonl'), '');
  symlinkSync(away, join(roots.projects, '-away'));
  symlinkSync(join(roots.projects, '-one'), join(roots.projects, '-beside'));
  symlinkSync(join(claude, 'absent'), join(roots.projects, '-nowhere'));
  symlinkSync(join(roots.projects, '-two', `${B}.jsonl`), join(roots.projects, '-file'));
  const faults: { folder: string; code: string }[] = [];
  assert.deepEqual(listSessions(roots, faults).map((s) => s.id), [B, A]);
  assert.deepEqual(faults, [{ folder: '-away', code: 'a link' }]);
});

test('ship run #79: a session in two folders is listed once, as the copy still being written', () => {
  const { roots } = fixture();
  const copy = join(roots.projects, '-two', `${A}.jsonl`);
  writeFileSync(copy, '');
  for (const [at, slug] of [[300, '-two'], [50, '-one']] as const) {
    utimesSync(copy, at, at);
    assert.deepEqual(listSessions(roots).filter((s) => s.id === A).map((s) => s.slug), [slug]);
  }
});

test('ship run #79: no command asks the system for the home folder past homeFolder', () => {
  // HOME can be empty; `homeFolder` answers for it, and `homedir` in a command would not (run #78's fix, unpinned).
  const source = readFileSync(new URL('../../src/cli.ts', import.meta.url), 'utf8');
  assert.match(source, /homeFolder\(\)/);
  assert.doesNotMatch(source, /homedir|env\[?.?'?HOME/);
});
