import assert from 'node:assert/strict';
import {
  chmodSync,
  mkdirSync,
  realpathSync,
  renameSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { startedBySession } from '../src/ancestry.js';
import { bind, bindingNotices, ENGINE_IGNORED, REFUSAL_TEXT, type BindResult } from '../src/binding.js';
import { resolveRoots } from '../src/sessions.js';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const A2 = 'aaaaaaaa-0000-4000-8000-000000000003';
const PARENT = '/Users/me/repo';
const SLUG = '-Users-me-repo';

function store() {
  const home = realpathSync(tempDir('agent-pane-bind-'));
  const roots = resolveRoots({}, home);
  const touch = (slug: string, id: string, seconds: number) => {
    mkdirSync(join(roots.projects, slug), { recursive: true });
    const path = join(roots.projects, slug, `${id}.jsonl`);
    writeFileSync(path, '');
    utimesSync(path, seconds, seconds);
    return path;
  };
  return { home, roots, touch };
}

function bound(result: BindResult) {
  assert.ok(result.ok, `refused: ${JSON.stringify(result)}`);
  return result.binding;
}

const refusal = (result: BindResult) => (result.ok ? 'bound' : result.refusal);

test('--session binds a session filed under the launch cwd from inside a worktree (MS-2)', () => {
  const { roots, touch } = store();
  const transcript = touch(SLUG, A, 100);
  const cwd = `${PARENT}/_worktrees/feature`;
  assert.equal(refusal(bind({ roots, cwd })), 'no_session');
  assert.deepEqual(bound(bind({ roots, cwd, session: A })), {
    source: 'flag',
    sessionId: A,
    label: SLUG,
    transcript,
    present: true,
  });
});

test('with two live siblings, an id binds the older one and the guess takes the newer (MS-2)', () => {
  const { roots, touch } = store();
  touch(SLUG, A, 100);
  touch(SLUG, B, 101);
  assert.equal(bound(bind({ roots, cwd: PARENT, session: A })).sessionId, A);
  const path = join(roots.projects, SLUG, `${A}.jsonl`);
  assert.equal(bound(bind({ roots, cwd: PARENT, transcriptPath: path })).sessionId, A);
  const guess = bound(bind({ roots, cwd: PARENT }));
  assert.deepEqual([guess.sessionId, guess.source], [B, 'guess']);
});

test('--session outranks the engine, and the engine outranks the guess', () => {
  const { roots, touch } = store();
  const older = touch(SLUG, A, 100);
  touch(SLUG, B, 101);
  const both = bind({ roots, cwd: PARENT, session: B, transcriptPath: older });
  assert.deepEqual([bound(both).sessionId, bound(both).source], [B, 'flag']);
  assert.equal(bound(bind({ roots, cwd: PARENT, transcriptPath: older })).source, 'engine');
});

test('an 8-char prefix binds when unique, and is refused when it is not', () => {
  const { roots, touch } = store();
  touch(SLUG, A, 100);
  assert.equal(bound(bind({ roots, cwd: '/', session: A.slice(0, 8) })).sessionId, A);
  touch('-other', A2, 100);
  assert.equal(refusal(bind({ roots, cwd: '/', session: A.slice(0, 8) })), 'ambiguous');
  assert.equal(bound(bind({ roots, cwd: '/', session: A })).sessionId, A, 'an exact id still binds');
});

test('an exact id binds even when it is also a prefix of another id', () => {
  const { roots, touch } = store();
  touch(SLUG, 'cccccccc', 100);
  touch(SLUG, 'cccccccc-longer', 100);
  assert.equal(bound(bind({ roots, cwd: '/', session: 'cccccccc' })).sessionId, 'cccccccc');
});

test('--session refuses a bad id and reports an unknown one', () => {
  const { roots } = store();
  for (const session of ['', 'short', '../../etc/passwd', 'a'.repeat(65), 'aaaaaaaa/bbbb']) {
    assert.equal(refusal(bind({ roots, cwd: '/', session })), 'invalid_id', session);
  }
  assert.equal(refusal(bind({ roots, cwd: '/', session: B })), 'not_found');
});

test('the engine can name a session that has no file yet (MS-2)', () => {
  const { roots } = store();
  const transcriptPath = join(roots.projects, SLUG, `${A}.jsonl`);
  const binding = bound(bind({ roots, cwd: '/', transcriptPath }));
  assert.deepEqual([binding.present, binding.source, binding.label], [false, 'engine', SLUG]);
});

test('a transcript_path is refused unless it is <root>/<slug>/<id>.jsonl (D113)', () => {
  const { roots, touch } = store();
  const good = touch(SLUG, A, 100);
  const cases: [string, string][] = [
    [`${roots.projects}/../${SLUG}/${A}.jsonl`, 'invalid_path'],
    [`${SLUG}/${A}.jsonl`, 'invalid_path'],
    [`${roots.projects}/${SLUG}/${A}.txt`, 'invalid_path'],
    [`${roots.projects}/${SLUG}/bad.id!.jsonl`, 'invalid_path'],
    [`${roots.projects}/s.lug/${A}.jsonl`, 'invalid_path'],
    [`/tmp/elsewhere/${SLUG}/${A}.jsonl`, 'outside_root'],
    [`${roots.projects}/${SLUG}/deeper/${A}.jsonl`, 'outside_root'],
  ];
  for (const [transcriptPath, expected] of cases) {
    assert.equal(refusal(bind({ roots, cwd: '/', transcriptPath })), expected, transcriptPath);
  }
  assert.equal(bound(bind({ roots, cwd: '/', transcriptPath: good })).transcript, good);
});

test('a project folder linked out of the root is refused, and a linked transcript is not bound', () => {
  const { home, roots, touch } = store();
  const outside = join(home, 'outside');
  mkdirSync(outside);
  writeFileSync(join(outside, `${A}.jsonl`), '');
  mkdirSync(roots.projects, { recursive: true });
  symlinkSync(outside, join(roots.projects, 'linked'));
  const viaFolder = join(roots.projects, 'linked', `${A}.jsonl`);
  assert.equal(refusal(bind({ roots, cwd: '/', transcriptPath: viaFolder })), 'outside_root');
  assert.equal(refusal(bind({ roots, cwd: '/', session: A })), 'not_found');
  const noFileYet = join(roots.projects, 'linked', `${B}.jsonl`);
  assert.equal(refusal(bind({ roots, cwd: '/', transcriptPath: noFileYet })), 'outside_root');

  touch(SLUG, B, 100);
  const leaf = join(roots.projects, SLUG, `${A}.jsonl`);
  symlinkSync(join(outside, `${A}.jsonl`), leaf);
  assert.equal(refusal(bind({ roots, cwd: '/', transcriptPath: leaf })), 'not_a_file');
  assert.equal(refusal(bind({ roots, cwd: '/', session: A })), 'not_found');
});

test('only a guess or an empty cwd raises a notice; a guess is information, not a fault (D114, D345)', () => {
  const { roots, touch } = store();
  const path = touch(SLUG, A, 100);
  assert.deepEqual(bindingNotices(bind({ roots, cwd: PARENT })), [
    { kind: 'guess', text: 'newest session here · --session picks another' },
  ]);
  assert.deepEqual(bindingNotices(bind({ roots, cwd: '/nowhere' })), [
    { kind: 'session', text: 'no session found under cwd' },
  ]);
  assert.deepEqual(bindingNotices({ ok: false, refusal: 'outside_root' }), [
    { kind: 'session', text: 'session folder refused' },
  ]);
  assert.deepEqual(bindingNotices(bind({ roots, cwd: PARENT, session: A })), []);
  assert.deepEqual(bindingNotices(bind({ roots, cwd: PARENT, transcriptPath: path })), []);
});

test('a guess refuses a linked project folder, as the engine route does (D113)', () => {
  const { home, roots, touch } = store();
  touch('-outside', A, 100);
  renameSync(join(roots.projects, '-outside'), join(home, 'outside'));
  symlinkSync(join(home, 'outside'), join(roots.projects, SLUG));
  assert.equal(refusal(bind({ roots, cwd: PARENT })), 'outside_root');
});

test('a guess on equal times takes the lower id, whichever the folder lists first', () => {
  const { roots, touch } = store();
  touch(SLUG, B, 100);
  touch(SLUG, A, 100);
  assert.equal(bound(bind({ roots, cwd: PARENT })).sessionId, A);
});

test('an engine path through a file or a closed folder is refused, not thrown', (t) => {
  const { roots, touch } = store();
  const transcript = touch(SLUG, A, 100);
  const folder = join(roots.projects, SLUG);
  chmodSync(folder, 0o000);
  t.after(() => chmodSync(folder, 0o755));
  assert.equal(refusal(bind({ roots, cwd: PARENT, transcriptPath: transcript })), 'not_a_file');
  chmodSync(folder, 0o755);
  writeFileSync(join(roots.projects, '-plain'), '');
  const through = join(roots.projects, '-plain', `${A}.jsonl`);
  assert.equal(refusal(bind({ roots, cwd: PARENT, transcriptPath: through })), 'not_a_file');
});

test('the engine id binds by exact match, after --session and before the guess (U17)', () => {
  const { roots, touch } = store();
  touch(SLUG, A, 100);
  touch('-Users-me-other', B, 200); // Newer, and under another folder: a guess from PARENT would miss it.
  const vouched = { roots, cwd: PARENT, engineVouched: true } as const;
  const byEngine = bound(bind({ ...vouched, engineSession: B }));
  assert.equal(byEngine.source, 'engine');
  assert.equal(byEngine.sessionId, B);
  assert.equal(byEngine.label, '-Users-me-other');
  assert.deepEqual(bindingNotices(bind({ ...vouched, engineSession: B })), []);
  // --session wins over the variable a shell inherited.
  assert.equal(bound(bind({ ...vouched, session: A, engineSession: B })).sessionId, A);
  // A prefix is a guess: the engine gives the whole id.
  assert.equal(refusal(bind({ ...vouched, engineSession: B.slice(0, 8) })), 'engine_not_found');
  assert.equal(refusal(bind({ ...vouched, engineSession: '../../x' })), 'engine_invalid');
  // Empty is unset: the guess runs, and says so, and nothing was ignored.
  const empty = bind({ ...vouched, engineSession: '' });
  assert.equal(bound(empty).source, 'guess');
  assert.equal(empty.engineIgnored, undefined);
});

// Live acceptance 2026-11-08: a tmux server started from inside a session carried its id to a pane
// opened later, and the follower there bound to that session, though its folder held another live one.
test('the engine id binds only when a claude process started the follower; otherwise it is ignored, and says so (D146)', () => {
  const { roots, touch } = store();
  touch(SLUG, A, 100); // The session this folder holds: what the guess finds.
  touch('-Users-me-other', B, 200); // The session that started the multiplexer: what a stale id names.
  for (const engineVouched of [false, undefined]) {
    const result = bind({ roots, cwd: PARENT, engineSession: B, engineVouched });
    assert.equal(bound(result).sessionId, A, `vouched=${String(engineVouched)}: the stale id must not bind`);
    assert.equal(bound(result).source, 'guess');
    assert.equal(result.engineIgnored, true);
    const notices = bindingNotices(result);
    assert.deepEqual(notices.map((n) => n.text), ['newest session here · --session picks another', ENGINE_IGNORED.text]);
    assert.deepEqual(notices.map((n) => n.kind), ['guess', 'bind'], 'the ignored variable is still a fault');
  }
  // Ignored and nothing under cwd: the refusal stands, and still carries the flag the CLI names.
  const away = bind({ roots, cwd: '/Users/me/nowhere', engineSession: B, engineVouched: false });
  assert.equal(refusal(away), 'no_session');
  assert.equal(away.engineIgnored, true);
  // --session never consults the variable, vouched or not.
  assert.equal(bind({ roots, cwd: PARENT, session: B, engineSession: A, engineVouched: false }).engineIgnored, undefined);
});

// [VERIFY] CLAUDE_CODE_SESSION_ID is undocumented. Run inside a Claude Code session, this checks it still
// names that session's transcript; anywhere else it has nothing to check.
test('canary: inside Claude Code, CLAUDE_CODE_SESSION_ID names a transcript', { skip: process.env['CLAUDE_CODE_SESSION_ID'] === undefined }, () => {
  const roots = resolveRoots(process.env, process.env['HOME'] ?? '');
  // The ancestry check is canaried too: under a session's own Bash tool, a `claude` process is an ancestor.
  const engineVouched = startedBySession();
  assert.equal(engineVouched, true, 'no claude process found among this test run\'s ancestors');
  const result = bind({ roots, cwd: process.cwd(), engineSession: process.env['CLAUDE_CODE_SESSION_ID'], engineVouched });
  assert.equal(bound(result).source, 'engine');
});

test('a refused --session id says what an id is and where to find one', () => {
  assert.match(REFUSAL_TEXT.invalid_id, /`agent-pane sessions`/);
  assert.match(REFUSAL_TEXT.invalid_id, /\b8\b/);
  for (const [key, text] of Object.entries(REFUSAL_TEXT)) assert.ok(text.length > 0, key);
});

test('PC-5: a folder with no session says what to do, and asks for no id a new user can\'t have', () => {
  assert.match(REFUSAL_TEXT.no_session, /start one here, or run agent-pane/);
  assert.doesNotMatch(REFUSAL_TEXT.no_session, /<id>/);
});

test('ship run #58: from a deleted folder a guess is refused by name; a session named by its id still binds', () => {
  const s = store();
  s.touch(SLUG, A, 100);
  assert.deepEqual(bind({ roots: s.roots, cwd: undefined }), { ok: false, refusal: 'cwd_gone' });
  assert.match(REFUSAL_TEXT.cwd_gone, /has been deleted.*--session <id>/);
  assert.equal(bind({ roots: s.roots, cwd: undefined, session: A }).ok, true);
});

test('ship run #79: a session in two folders binds by its id, whole or a prefix, to the newest copy', () => {
  const { roots, touch } = store();
  touch(SLUG, A, 100);
  const newest = touch('-other', A, 200);
  for (const session of [A, A.slice(0, 8)]) assert.equal(bound(bind({ roots, cwd: '/', session })).transcript, newest);
});
