// DA-3 part 2 (dashboard spec §5.1, §7): discovery, the shallow values, and the spool screen with its
// per-prompt dismissals. Each test names its control; those that need a code change are mutants in
// `test/mutants.ts` under the same words.
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, realpathSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { BLOCKED_HOLD_MS, DISCOVERY_SLACK_MS, Discovery, ENTRYPOINT_READ } from '../src/dashboard_rows.js';
import { LINE_CAP, Tail } from '../src/tail.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = Math.floor(Date.now() / 1000) * 1000;
const WINDOW = HOUR;

const SID = 'bbbbbbbb-0000-4000-8000-000000000001';
const OTHER = 'bbbbbbbb-0000-4000-8000-000000000002';
const AGENT = 'a1111111111111111';
const SIBLING = 'a2222222222222222';

function store() {
  const root = realpathSync(tempDir('agent-pane-disc-'));
  const projects = join(root, 'projects');
  const panes = join(root, 'panes');
  const slug = '-w';
  mkdirSync(join(projects, slug), { recursive: true });
  const main = (id: string) => join(projects, slug, `${id}.jsonl`);
  const agentFile = (id: string, agent: string) => join(projects, slug, id, 'subagents', `agent-${agent}.jsonl`);
  const spool = (id: string) => join(panes, 'data', id, 'spool.jsonl');
  const touch = (path: string, at: number) => utimesSync(path, at / 1000, at / 1000);
  return {
    discovery: () => new Discovery(projects, panes),
    /** A main transcript written at `at`. */
    session: (id: string, at: number, text = `${JSON.stringify({ type: 'user', timestamp: new Date(at).toISOString(), message: { content: 'go' } })}\n`) => {
      writeFileSync(main(id), text);
      touch(main(id), at);
    },
    agent: (id: string, agent: string, at: number) => {
      mkdirSync(join(projects, slug, id, 'subagents'), { recursive: true });
      writeFileSync(agentFile(id, agent), '{}\n');
      touch(agentFile(id, agent), at);
    },
    touchMain: (id: string, at: number) => touch(main(id), at),
    touchAgent: (id: string, agent: string, at: number) => touch(agentFile(id, agent), at),
    /** Spool lines, then the spool's mtime set to `at` (default: the newest line's time). */
    spool: (id: string, lines: { event: string; t: number; agent?: string }[], at?: number) => {
      mkdirSync(join(panes, 'data', id), { recursive: true });
      for (const { event, t, agent } of lines) {
        appendFileSync(spool(id), `${JSON.stringify({ event, t_recv: t / 1000, payload: { session_id: id, ...(agent === undefined ? {} : { agent_id: agent }) } })}\n`);
      }
      touch(spool(id), at ?? Math.max(...lines.map((l) => l.t)));
    },
    spoolPath: spool,
    mainPath: main,
    touch,
  };
}

const ids = (found: readonly { id: string }[]) => found.map((f) => f.id);
/** A prompt's time and asker, its identity (`recv`) left out: each test states what it compares. */
const tp = (prompts: readonly { t: number; agent: string | null }[] | undefined) => prompts?.map(({ t, agent }) => ({ t, agent }));

// --- which sessions, recency ----------------------------------------------------------------------

test('DA-3: a subagent newer than the main file sets recency, and 62 min of main silence past the window is found', () => {
  // Controls (mutants "recency is the main file's alone", "discovery has no slack").
  const s = store();
  s.session(SID, NOW - WINDOW - 62 * MIN);
  s.agent(SID, AGENT, NOW - MIN);
  s.session(OTHER, NOW - WINDOW - DISCOVERY_SLACK_MS - MIN);
  s.agent(OTHER, AGENT, NOW - MIN);
  const found = s.discovery().run(NOW, WINDOW);
  assert.deepEqual(ids(found), [SID], 'the second is past the slack: found once its main file writes again');
  assert.equal(found[0]?.recency, NOW - MIN);
  assert.equal(found[0]?.agents, 1);
  assert.equal(found[0]?.inWindow, true);
});

test('DA-3: a session quieter than the window with no prompt standing is not listed', () => {
  const s = store();
  s.session(SID, NOW - WINDOW - MIN);
  s.session(OTHER, NOW - MIN);
  assert.deepEqual(ids(s.discovery().run(NOW, WINDOW)), [OTHER]);
});

// --- shallow values -------------------------------------------------------------------------------

const line = (doc: object) => `${JSON.stringify(doc)}\n`;
const padTo = (offset: number, head: string) => line({ type: 'progress', pad: 'x'.repeat(Math.max(0, offset - head.length - 30)) });

test('DA-3: an entrypoint at byte 178,538 is found; one past 256 KB reads interactive, its first line by birthtime', () => {
  // Controls (mutants "the discovery read is half as long", "the discovery read has no bound").
  const s = store();
  const head = line({ type: 'mode', mode: 'default' });
  let text = head + padTo(178_538, head);
  const at = Buffer.byteLength(text);
  text += line({ type: 'user', entrypoint: 'sdk-cli', timestamp: new Date(NOW - 5 * MIN).toISOString() });
  assert.ok(at >= 178_000 && at <= 178_538, `entrypoint line at ${at}`);
  s.session(SID, NOW - MIN, text);
  const far = head + padTo(ENTRYPOINT_READ + 1, head) + line({ type: 'user', entrypoint: 'sdk-cli', timestamp: new Date(NOW).toISOString() });
  s.session(OTHER, NOW - MIN, far);
  const found = new Map(s.discovery().run(NOW, WINDOW).map((f) => [f.id, f]));
  assert.equal(found.get(SID)?.entrypoint, 'sdk-cli');
  assert.equal(found.get(SID)?.headless, true);
  assert.equal(found.get(SID)?.firstLineAt, NOW - 5 * MIN);
  assert.equal(found.get(OTHER)?.entrypoint, null);
  assert.equal(found.get(OTHER)?.headless, false);
  assert.equal(found.get(OTHER)?.firstLineAt, statSync(s.mainPath(OTHER)).birthtimeMs);
});

test('DA-3: a short file not yet holding the entrypoint is read again once it grows', () => {
  // Control (mutant "a short file is never read again").
  const s = store();
  s.session(SID, NOW - MIN, line({ type: 'mode', mode: 'default' }));
  const d = s.discovery();
  assert.equal(d.run(NOW, WINDOW)[0]?.entrypoint, undefined, 'not yet read to an answer');
  s.session(SID, NOW - MIN, line({ type: 'mode', mode: 'default' }) + line({ type: 'user', entrypoint: 'cli', timestamp: new Date(NOW - MIN).toISOString() }));
  const again = d.run(NOW, WINDOW)[0];
  assert.equal(again?.entrypoint, 'cli');
  assert.equal(again?.headless, false);
});

// --- the spool screen -----------------------------------------------------------------------------

test('DA-3: an unanswered agent prompt is a candidate while its siblings and the main thread keep writing', () => {
  // Control (mutant "a prompt is judged against the main file", 0.1.6's whole-session screen): the main file is newer.
  const s = store();
  s.agent(SID, AGENT, NOW - 3 * HOUR - MIN);
  s.session(SID, NOW - 3 * HOUR + MIN);
  s.agent(SID, SIBLING, NOW - 3 * HOUR + 2 * MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: NOW - 3 * HOUR, agent: AGENT }]);
  const found = s.discovery().run(NOW, WINDOW);
  assert.deepEqual(ids(found), [SID], 'held past the window by its prompt');
  assert.equal(found[0]?.inWindow, false);
  assert.deepEqual(tp(found[0]?.prompts), [{ t: NOW - 3 * HOUR, agent: AGENT }]);
});

test('DA-3: no candidate from a prompt its asker wrote past, from a spool ending in SessionEnd, or from an asker with no file', () => {
  // Controls (mutants "a prompt stands whatever its asker wrote", "the screen reads past a SessionEnd", "a missing asker asks").
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old + MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old }]);
  // The prompt stays on the screen's list, which a hold runs on; it is no candidate, since its asker wrote since.
  assert.deepEqual(s.discovery().run(NOW, WINDOW)[0]?.candidates, [], 'the main thread wrote after its prompt');
  const t = store();
  t.session(SID, old - MIN);
  t.spool(SID, [{ event: 'PermissionRequest', t: old }, { event: 'SessionEnd', t: old + MIN }]);
  assert.deepEqual(ids(t.discovery().run(NOW, WINDOW)), []);
  const u = store();
  u.session(SID, old - MIN);
  u.spool(SID, [{ event: 'PermissionRequest', t: old, agent: AGENT }]);
  assert.deepEqual(u.discovery().run(NOW, WINDOW)[0]?.candidates, [], 'no agent file');
  const v = store();
  v.session(SID, old - 2 * MIN);
  v.spool(SID, [{ event: 'SessionEnd', t: old - MIN }, { event: 'PermissionRequest', t: old }]);
  assert.deepEqual(tp(v.discovery().run(NOW, WINDOW)[0]?.prompts), [{ t: old, agent: null }], 'a prompt after the end stands');
});

test('DA-3: a dismissed prompt is not a candidate again while trailing writes change the session’s files; a new prompt is', () => {
  // Control (mutant "a dismissal is ignored"; keyed by file change it would rise again at each write).
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old - MIN);
  s.agent(SID, AGENT, old - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old, agent: AGENT }]);
  const d = s.discovery();
  const [first] = d.run(NOW, WINDOW);
  assert.ok(first !== undefined);
  d.dismiss(SID, first.prompts);
  assert.deepEqual(ids(d.run(NOW, WINDOW)), []);
  s.touchMain(SID, old + 5 * MIN);
  assert.deepEqual(ids(d.run(NOW, WINDOW)), [], 'a trailing main write raises nothing');
  s.spool(SID, [{ event: 'PermissionRequest', t: old + 10 * MIN, agent: AGENT }]);
  assert.deepEqual(tp(d.run(NOW, WINDOW)[0]?.prompts), [{ t: old + 10 * MIN, agent: AGENT }], 'a new prompt is a new candidate');
});

test('DA-3: with the spool unchanged, a prompt stops holding once it is 24 h old; with two, the newer keeps holding', () => {
  // Controls (mutants "a cached prompt is never aged", "the hold runs from the oldest prompt").
  const s = store();
  const t1 = NOW - 23 * HOUR;
  const t2 = NOW - HOUR;
  s.session(SID, t1 - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: t1 }, { event: 'PermissionRequest', t: t2 }]);
  const d = s.discovery();
  assert.deepEqual(d.run(NOW, WINDOW)[0]?.prompts.map((p) => p.t), [t1, t2]);
  assert.deepEqual(d.run(NOW + 2 * HOUR, WINDOW)[0]?.prompts.map((p) => p.t), [t2], 'the older passed 24 h, the newer holds');
  assert.deepEqual(ids(d.run(t2 + BLOCKED_HOLD_MS, WINDOW)), [], 'both passed: the hold ends');
});

test('DA-3: a hold is screened again after a restart; a spool untouched for 24 h is not screened at all', () => {
  // Control (mutant "every spool is screened"): the spool below holds a recent-looking prompt behind an old mtime.
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old }]);
  assert.deepEqual(ids(s.discovery().run(NOW, WINDOW)), [SID]);
  assert.deepEqual(ids(s.discovery().run(NOW, WINDOW)), [SID], 'a new Discovery screens it again');
  const t = store();
  t.session(SID, NOW - 30 * HOUR);
  t.spool(SID, [{ event: 'PermissionRequest', t: NOW - 2 * HOUR }], NOW - 25 * HOUR);
  assert.deepEqual(ids(t.discovery().run(NOW, WINDOW)), []);
});

test('R3-5: a spool untouched for the hold is not read at all: one that cannot be read leaves the session known', () => {
  // Control (mutant "every spool is screened"): a stale spool that would fail its read, beside a main file in the window.
  const s = store();
  s.session(SID, NOW - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: NOW - 2 * HOUR }], NOW - BLOCKED_HOLD_MS - HOUR);
  const path = s.spoolPath(SID);
  chmodSync(path, 0o000);
  try {
    const d = s.discovery();
    assert.deepEqual(ids(d.run(NOW, WINDOW)), [SID]);
    assert.deepEqual([...d.unknown], []);
  } finally {
    chmodSync(path, 0o600);
  }
});

test('DA-3: a spool whose size and mtime are unchanged is not read again; its prompts are judged again', () => {
  // Control (mutant "every pass reads the spool again").
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old }]);
  const d = s.discovery();
  assert.equal(d.run(NOW, WINDOW)[0]?.prompts.length, 1);
  const path = s.spoolPath(SID);
  const before = statSync(path);
  // Same length, same mtime, a SessionEnd in place of the prompt: a fresh read would drop it.
  writeFileSync(path, `${JSON.stringify({ event: 'SessionEnd', t_recv: old / 1000, payload: { session_id: SID } })}`.padEnd(before.size - 1, ' ') + '\n');
  assert.equal(statSync(path).size, before.size);
  s.touch(path, before.mtimeMs);
  assert.equal(d.run(NOW, WINDOW)[0]?.prompts.length, 1, 'the cached prompts');
  s.touchMain(SID, old + MIN);
  assert.deepEqual(d.run(NOW, WINDOW)[0]?.candidates, [], 'judged again against the asker’s file');
});

// --- run #71's fixes --------------------------------------------------------------------------------

test('DA-3: a spool that could not be read is screened again, not cached as empty', () => {
  // Control (mutant "a failed screen is cached"): with its size and mtime unchanged it would stay empty.
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old }]);
  const path = s.spoolPath(SID);
  const d = s.discovery();
  chmodSync(path, 0o000);
  try {
    assert.deepEqual(ids(d.run(NOW, WINDOW)), [], 'unreadable this run');
  } finally {
    chmodSync(path, 0o600);
  }
  assert.deepEqual(tp(d.run(NOW, WINDOW)[0]?.prompts), [{ t: old, agent: null }]);
});

test('DA-3: a prompt stamped after its spool’s mtime is taken at the mtime', () => {
  // Control (mutant "a prompt's time is not clamped"): a clock set back since would hold it 24 h past a future time.
  const s = store();
  const at = NOW - 3 * HOUR;
  s.session(SID, at - 2 * MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: NOW + 5 * HOUR }], at);
  assert.deepEqual(tp(s.discovery().run(NOW, WINDOW)[0]?.prompts), [{ t: at, agent: null }]);
});

test('DA-3: a session held past the slack counts its agents and its spool in its recency', () => {
  // Control (mutant "a held session's agents are not counted").
  const s = store();
  const old = NOW - WINDOW - DISCOVERY_SLACK_MS - 2 * HOUR;
  s.session(SID, old);
  s.agent(SID, AGENT, old + MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old + 2 * MIN, agent: AGENT }]);
  const [held] = s.discovery().run(NOW, WINDOW);
  assert.equal(held?.agents, 1);
  assert.equal(held?.recency, old + 2 * MIN);
  assert.deepEqual(tp(held?.candidates), [{ t: old + 2 * MIN, agent: AGENT }]);
});

test('DA-3: a listing that fails for a reason other than absence is reported, not read as no sessions', () => {
  // Control (mutant "a listing failure reads as empty").
  const s = store();
  s.session(SID, NOW - MIN);
  const slug = join(s.mainPath(SID), '..');
  const d = s.discovery();
  chmodSync(slug, 0o000);
  try {
    assert.deepEqual(ids(d.run(NOW, WINDOW)), []);
    assert.deepEqual([...d.failed], ['-w']);
  } finally {
    chmodSync(slug, 0o700);
  }
  assert.deepEqual(ids(d.run(NOW, WINDOW)), [SID]);
  assert.deepEqual([...d.failed], []);
});

test('DA-3: an entrypoint found with no timestamped line takes the birthtime past 256 KB', () => {
  // Control (mutant "an entrypoint read keeps a null first-line time").
  const s = store();
  const head = line({ type: 'mode', entrypoint: 'cli' });
  s.session(SID, NOW - MIN, head + padTo(ENTRYPOINT_READ + 10, head));
  const [one] = s.discovery().run(NOW, WINDOW);
  assert.equal(one?.entrypoint, 'cli');
  assert.equal(one?.firstLineAt, statSync(s.mainPath(SID)).birthtimeMs);
});

// --- run #72's fixes --------------------------------------------------------------------------------

test('DA-3: a dismissal holds by the prompt’s t_recv when a clamp moves its time with the spool’s mtime', () => {
  // Control (mutant "a dismissal is keyed by the clamped time"): the next spool write would make it new again.
  const s = store();
  const at = NOW - 3 * HOUR;
  s.session(SID, at - 2 * HOUR);
  s.spool(SID, [{ event: 'PermissionRequest', t: NOW + 5 * HOUR }], at);
  const d = s.discovery();
  const [first] = d.run(NOW, WINDOW);
  assert.ok(first !== undefined && first.candidates.length === 1);
  d.dismiss(SID, first.prompts);
  // Another prompt lands: the spool's mtime moves, so the first prompt clamps to a new time. The new prompt is older
  // than the main file, so it is no candidate; the first must stay dismissed.
  s.spool(SID, [{ event: 'PermissionRequest', t: at - 4 * HOUR }], at + MIN);
  const again = d.run(NOW, WINDOW)[0];
  assert.equal(again?.prompts.length, 1, 'only the new prompt is on the list');
  assert.deepEqual(again?.candidates, [], 'the dismissed one is not a candidate again');
});

test('DA-3: a spool that fails after a screen keeps the prompts known; with none known the session is unknown', () => {
  // Controls (mutants "a failed screen forgets what was known", "a failed first screen is not unknown").
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: old }]);
  const d = s.discovery();
  assert.equal(d.run(NOW, WINDOW)[0]?.prompts.length, 1);
  const path = s.spoolPath(SID);
  s.spool(SID, [{ event: 'PermissionRequest', t: old + MIN }]);
  chmodSync(path, 0o000);
  try {
    assert.equal(d.run(NOW, WINDOW)[0]?.prompts.length, 1, 'what was known stands');
    const fresh = s.discovery();
    assert.deepEqual(ids(fresh.run(NOW, WINDOW)), []);
    assert.deepEqual([...fresh.unknown], [SID], 'nothing known: unknown, not gone');
  } finally {
    chmodSync(path, 0o600);
  }
});

test('DA-3: a session whose subagents folder cannot be listed is unknown this run', () => {
  // Control (mutant "an unlistable subagents folder reads as none").
  const s = store();
  s.session(SID, NOW - MIN);
  s.agent(SID, AGENT, NOW - MIN);
  const folder = join(s.mainPath(SID), '..', SID, 'subagents');
  const d = s.discovery();
  chmodSync(folder, 0o000);
  try {
    d.run(NOW, WINDOW);
    assert.deepEqual([...d.unknown], [SID]);
  } finally {
    chmodSync(folder, 0o700);
  }
  d.run(NOW, WINDOW);
  assert.deepEqual([...d.unknown], []);
});

test('PC-5: any is false only when every folder was read and none held a session; one outside the window counts', () => {
  const s = store();
  const none = s.discovery();
  assert.equal(none.any, true, 'before a run nothing is known');
  assert.deepEqual([none.run(NOW, WINDOW), none.any], [[], false]);
  s.session(SID, NOW - 30 * 86_400_000);
  assert.deepEqual([none.run(NOW, WINDOW), none.any], [[], true], 'older than the window, and still a session');
  const absent = new Discovery(join(s.mainPath('x'), '..', '..', 'absent'), '/nowhere');
  absent.run(NOW, WINDOW);
  assert.equal(absent.any, false, 'no projects folder: Claude Code has never run');
  // A folder that can't be listed may hold one: no claim.
  const slug = join(s.mainPath(SID), '..');
  chmodSync(slug, 0o000);
  try {
    const shut = s.discovery();
    assert.deepEqual([shut.run(NOW, WINDOW), shut.failed.size, shut.any], [[], 1, true]);
  } finally {
    chmodSync(slug, 0o700);
  }
});

test('ship run #79: a session in two folders is found once, as the copy whose own transcript is newest', () => {
  // The spool dates both copies alike, so by recency they tie and the older one, first by path, won.
  const s = store();
  const line = (entrypoint: string) => `${JSON.stringify({ type: 'user', entrypoint, timestamp: new Date(NOW).toISOString() })}\n`;
  s.session(SID, NOW - 5 * MIN, line('cli'));
  const copy = join(s.mainPath(SID), '..', '..', '-x', `${SID}.jsonl`);
  mkdirSync(join(copy, '..'));
  writeFileSync(copy, line('sdk-ts'));
  s.touch(copy, NOW - 2 * MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: NOW - MIN }]);
  const d = s.discovery();
  assert.deepEqual(d.run(NOW, WINDOW).map((f) => [f.slug, f.entrypoint]), [['-x', 'sdk-ts']]);
  // The other copy is written to: it is the session now, with its own first lines.
  s.touchMain(SID, NOW);
  assert.deepEqual(d.run(NOW, WINDOW).map((f) => [f.slug, f.entrypoint]), [['-w', 'cli']]);
});

test('ship run #79: a linked project folder is told of, holds back the claim that there are none, and is no failed one', () => {
  const s = store();
  const projects = join(s.mainPath('x'), '..', '..');
  const d = s.discovery();
  d.run(NOW, WINDOW);
  assert.deepEqual([d.linked, d.any], [[], false]);
  mkdirSync(join(projects, '..', 'away'));
  symlinkSync(join(projects, '..', 'away'), join(projects, '-away'));
  d.run(NOW, WINDOW);
  assert.deepEqual([d.linked, d.any, d.failed.size], [['-away'], true, 0]);
});

// --- run #87's fixes --------------------------------------------------------------------------------

test('ship run #87, I-2: a spool line over LINE_CAP is skipped to its start, and the prompts on both sides of it stand', () => {
  // Control (mutants "#87 I-2: ..."): the old screen held and re-split the whole long line at each 64 KiB read.
  const s = store();
  const old = NOW - 3 * HOUR;
  s.session(SID, old - MIN);
  // Enough prompts before the long line that some cross a read's edge: those are read only once the skip has ended.
  const before = Array.from({ length: 2000 }, (_, n) => ({ event: 'PermissionRequest', t: old + n }));
  s.spool(SID, before);
  const path = s.spoolPath(SID);
  // Not a multiple of the read size, so the long line starts and ends inside a read.
  appendFileSync(path, `${'x'.repeat(LINE_CAP + 3 * 64 * 1024 + 123)}\n`);
  s.spool(SID, [{ event: 'PermissionRequest', t: old + MIN }]);
  const want = [...before.map(({ t }) => ({ t, agent: null })), { t: old + MIN, agent: null }];
  assert.deepEqual(tp(s.discovery().run(NOW, WINDOW)[0]?.prompts), want);
  // A long line at the file's start, with nothing before it, leaves the one after.
  const t = store();
  t.session(SID, old - MIN);
  mkdirSync(join(dirname(t.spoolPath(SID))), { recursive: true });
  writeFileSync(t.spoolPath(SID), `${'y'.repeat(LINE_CAP + 1)}\n`);
  t.spool(SID, [{ event: 'PermissionRequest', t: old }]);
  assert.deepEqual(tp(t.discovery().run(NOW, WINDOW)[0]?.prompts), [{ t: old, agent: null }]);
  // A prompt line padded to LINE_CAP reads; one character more is skipped, as Tail skips one. LINE_CAP is a whole number
  // of reads, so the longer line's first two bytes sit in the read before: the carry stays under the cap and only the
  // line's own length can refuse it.
  for (const [extra, kept] of [[0, true], [1, false]] as const) {
    const u = store();
    u.session(SID, old - MIN);
    u.spool(SID, [{ event: 'PermissionRequest', t: old }]);
    const line = JSON.stringify({ event: 'PermissionRequest', t_recv: (old + MIN) / 1000, payload: { session_id: SID } });
    appendFileSync(u.spoolPath(SID), `${line.padEnd(LINE_CAP + extra, ' ')}\n`);
    u.touch(u.spoolPath(SID), old + MIN);
    const want = kept ? [{ t: old, agent: null }, { t: old + MIN, agent: null }] : [{ t: old, agent: null }];
    assert.deepEqual(tp(u.discovery().run(NOW, WINDOW)[0]?.prompts), want, `LINE_CAP + ${extra}`);
  }
});

test('ship run #89, I-5: the screen measures a spool line in bytes, as Tail does, so the two keep the same lines', () => {
  // Control (old code; mutant "#89 I-5: the screen measures a line in characters"): a line of three-byte characters
  // over the cap in bytes and far under it in characters was a prompt on the list that the follower skipped.
  const old = NOW - 30 * MIN;
  for (const [over, kept] of [[0, true], [1, false]] as const) {
    const u = store();
    u.session(SID, old - MIN);
    u.spool(SID, [{ event: 'PermissionRequest', t: old }]);
    const at = (pad: string) => JSON.stringify({ event: 'PermissionRequest', t_recv: (old + MIN) / 1000, payload: { session_id: SID, pad } });
    const room = LINE_CAP + over - Buffer.byteLength(at(''));
    const line = at('\u20ac'.repeat(Math.floor(room / 3)) + 'x'.repeat(room % 3));
    assert.equal(Buffer.byteLength(line), LINE_CAP + over);
    assert.ok(line.length < LINE_CAP / 2, 'far under the cap in characters');
    appendFileSync(u.spoolPath(SID), `${line}\n`);
    u.touch(u.spoolPath(SID), old + MIN);
    const want = kept ? [{ t: old, agent: null }, { t: old + MIN, agent: null }] : [{ t: old, agent: null }];
    assert.deepEqual(tp(u.discovery().run(NOW, WINDOW)[0]?.prompts), want, `LINE_CAP + ${over} bytes`);
    assert.equal(new Tail(u.spoolPath(SID)).read().lines.length, kept ? 2 : 1, 'and Tail keeps the same lines');
  }
});

test('ship run #87, I-2: a 64 MiB spool, newline-free or of lines just under the cap, is screened in linear time', () => {
  // Controls (the old screen; mutant "#87 I-2: the carry is re-split at each read"): the old screen took 2.9 s on the first
  // spool (ship run #87). The bound is far under that and far over a linear read.
  const s = store();
  s.session(SID, NOW - 3 * HOUR - MIN);
  s.spool(SID, [{ event: 'PermissionRequest', t: NOW - 3 * HOUR }]);
  appendFileSync(s.spoolPath(SID), 'z'.repeat(64 * 1024 * 1024));
  const began = performance.now();
  const found = s.discovery().run(NOW, WINDOW);
  const took = performance.now() - began;
  assert.deepEqual(ids(found), [SID], 'the prompt before the long line still holds the session');
  assert.ok(took < 1000, `${Math.round(took)} ms`);
  // Lines just under the cap: each is read, and joined once, not split again at each of its 64 reads.
  const t = store();
  t.session(SID, NOW - 3 * HOUR - MIN);
  t.spool(SID, [{ event: 'PermissionRequest', t: NOW - 3 * HOUR }]);
  for (let n = 0; n < 16; n += 1) appendFileSync(t.spoolPath(SID), `${'z'.repeat(LINE_CAP - 100)}\n`);
  const from = performance.now();
  assert.deepEqual(ids(t.discovery().run(NOW, WINDOW)), [SID]);
  const near = performance.now() - from;
  assert.ok(near < 1000, `${Math.round(near)} ms`);
});
