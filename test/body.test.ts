// R3-5 (main spec §11.1): the in-session pane's reports, held to R1's. `bodyOf` is the follower's own choice of
// body (it moved out of `report.ts`, which reads the file with Node); `digestOf` is `measure` without Node;
// `reportReady` is the `report_ready` `pipeline.ts` makes; catch-up's body is `readBody`'s from the same bytes;
// and the open pane's body follows `tty.ts`'s rule (stopped, or stalled with no stop) through `cleanBody`.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { capped, digestOf, heldView, reportReady, viewOf, type HeldBody } from '../src/body.js';
import { catchUp } from '../src/catch_up.js';
import { blockOf, reportEvents } from '../src/findings.js';
import { foldAll, NO_FACTS } from '../src/fold.js';
import type { PaneEvent } from '../src/normalize.js';
import { heldBodies, NO_TEXT, OVER_CAP_BODY, type Held } from '../src/pane_r3.js';
import { measure, readBody } from '../src/report.js';
import { BODY_CAP, cleanBody } from '../src/sanitize.js';

const root = new URL('../../', import.meta.url);
const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac';
const AGENT = 'aceb2bcc760cccf99';
const FIXTURE = readFileSync(new URL('test/fixtures/code-optimizer-5ce5fcb2.jsonl', root), 'utf8');
const REPORT = ['Sound, with one gap.', '```json', JSON.stringify({ decision: 'PASS', summary: 'sound', issues: [{ title: 'one gap', failure_code: 'STR-OMI/L' }] }), '```'].join('\n');

test('digestOf is measure without Node: the same bytes and sha256, multi-byte text included', async () => {
  for (const text of ['', 'plain', 'naïve ⏸ 漢字 🧪', REPORT]) assert.deepEqual(await digestOf(text), measure(text));
});

test('reportReady is the report_ready the follower makes from the same text', async () => {
  const { bytes, sha256 } = measure(REPORT);
  const followed = reportEvents({ t_ms: 7, session_id: SID, agent: AGENT, report_id: `${AGENT}-${sha256.slice(0, 12)}`, bytes, sha256, locator: `${SID}/${AGENT}`, source: 'final_text' }, blockOf(REPORT));
  assert.deepEqual(await reportReady(SID, AGENT, 'final_text', REPORT, 7), followed);
  // Control: another text gives another event, so the equality can fail.
  assert.notDeepEqual(await reportReady(SID, AGENT, 'final_text', `${REPORT} `, 7), followed);
  const [event] = followed;
  assert.equal((event?.data as Record<string, unknown>)['verdict_summary'], 'PASS: sound');
});

test('capped cuts on a character\'s edge, never inside one, and keeps the whole size', () => {
  assert.deepEqual(capped('abc', 8), { text: 'abc', bytes: 3 });
  // '漢' is three bytes: a cap of 4 or 5 keeps one, never a broken second.
  assert.deepEqual(capped('漢漢', 4), { text: '漢', bytes: 6 });
  assert.deepEqual(capped('漢漢', 5), { text: '漢', bytes: 6 });
  assert.deepEqual(capped('漢漢', 6), { text: '漢漢', bytes: 6 });
  assert.equal(capped('🧪a', 3).text, '');
});

test('a held body is shown as R1 shows the read body: cleaned, and a cut says so in cleanBody\'s words', () => {
  const read = { ok: true as const, body: { source: 'final_text' as const, text: 'a\tb\u001b[31m', lastMs: 1 } };
  const held: HeldBody = { source: 'final_text', text: 'a\tb\u001b[31m', bytes: 8, lastMs: 1 };
  assert.deepEqual(heldView(held, true), viewOf(read, true));
  const big = 'x'.repeat(BODY_CAP + 10);
  const cut: HeldBody = { source: 'final_text', ...capped(big), lastMs: 1 };
  assert.deepEqual(heldView(cut, true).lines, cleanBody(big));
  assert.deepEqual([cleanBody('abcd', 4).length, cleanBody('abcde', 4).length], [1, 2], 'one byte over is cut, and says so');
  // A source the fact names that is not the one held: not found, never the held text under its word.
  assert.deepEqual(heldView(held, true, 'handback'), { label: 'report unavailable: source not found', lines: [] });
});

test('catch-up\'s body is readBody\'s from the same bytes, and a finished agent is done', () => {
  const dir = realpathSync(tempDir('agent-pane-body-'));
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'agent.jsonl');
  writeFileSync(path, FIXTURE);
  const read = readBody(path);
  assert.ok(read.ok);
  const caught = catchUp({ session: SID, agent: AGENT, text: FIXTURE, meta: { agentType: 'code-optimizer', finished: true }, metaMtimeMs: 1_765_000_000_000 });
  assert.deepEqual(caught.body, { ...read.body, ...capped(read.body.text) });
  assert.equal(caught.bodyText, read.body.text);
  assert.equal(caught.done, true);
  assert.equal(caught.reportAt, read.body.lastMs);
  // A report is timed by its body's last line, as the follower times it, not by a later stop: here the stop is
  // meta.json's `finished` flip, an hour after the last line read.
  const head = FIXTURE.split('\n').slice(0, 3).join('\n').concat('\n');
  const late = catchUp({ session: SID, agent: AGENT, text: head, meta: { agentType: 'code-optimizer', finished: true }, metaMtimeMs: Date.parse('2030-01-01T00:00:00Z') });
  const headRead = readBody((writeFileSync(path, head), path));
  assert.ok(late.done && headRead.ok);
  assert.equal(late.reportAt, headRead.body.lastMs);
  // Control: with no stop and no `finished`, not done.
  const running = catchUp({ session: SID, agent: AGENT, text: FIXTURE.split('\n').slice(0, 3).join('\n').concat('\n') });
  assert.equal(running.done, false);
});

/** One agent's events as the plugin holds them: a spawn, a step, and, `stopped`, its end. */
function events(stopped: boolean, t0: number): PaneEvent[] {
  const base = { spec: 'agent-pane-event/0.3' as const, session_id: SID, agent_instance_id: AGENT };
  return [
    { ...base, event_id: 's', t_ms: t0, type: 'agent_spawned', data: { agent: { name: 'code-auditor' }, task_summary: 'audit' } },
    { ...base, event_id: 'd', t_ms: t0 + 10, type: 'token_delta', data: { input: 1, cache_creation: 0, cache_read: 0, output: 1, request_id: 'r1', sent_t: t0 + 1, first_t: t0 + 5 } },
    ...(stopped ? [{ ...base, event_id: 'e', t_ms: t0 + 20, type: 'agent_done', data: {} }] : []),
  ];
}

function held(list: PaneEvent[], caught = false, over = false, body?: HeldBody): Held {
  return {
    roster: { ids: caught ? [] : [AGENT], faults: 0 },
    logs: new Map([[AGENT, { carry: caught ? null : {}, events: list }]]),
    transcripts: { agents: caught ? { [AGENT]: { name: 'code-auditor', mtimeMs: 1, over, skipped: 0, lost: 0, stopped: {} } } : {}, refused: 0, unread: 0 },
    ...(body === undefined ? {} : { bodies: new Map([[AGENT, body]]) }),
  };
}

test('the open pane\'s body: none while running, the report once stopped, a stalled agent\'s labelled, never another pane\'s', () => {
  const t0 = 1_800_000_000_000;
  const body: HeldBody = { source: 'final_text', text: 'the report', bytes: 10, lastMs: t0 + 20 };
  const at = (h: Held, now: number, open: string | null = AGENT) => heldBodies(h, foldAll(NO_FACTS, [...h.logs.values()].flatMap((l) => [...l.events])), open, now);
  // Running, just now: nothing shown.
  assert.equal(at(held(events(false, t0), false, false, body), t0 + 30).size, 0);
  // Stopped: the report, unlabelled.
  assert.deepEqual(at(held(events(true, t0), false, false, body), t0 + 30).get(AGENT), { label: null, lines: ['the report'] });
  // Stalled, no stop: labelled as read with no stop (D100). An hour on is stalled by any threshold.
  assert.deepEqual(at(held(events(false, t0), false, false, body), t0 + 3_600_000).get(AGENT)?.label, 'read with no stop: final text');
  // Stopped with nothing held.
  assert.deepEqual(at(held(events(true, t0)), t0 + 30).get(AGENT), { label: `report unavailable: ${NO_TEXT}`, lines: [] });
  // No pane open, or a pane of an agent not drawn: nothing.
  assert.equal(at(held(events(true, t0), false, false, body), t0 + 30, null).size, 0);
  assert.equal(at(held(events(true, t0), false, false, body), t0 + 30, 'someone-else').size, 0);
});

test('an over-cap caught-up agent\'s open pane says so and names agent-pane', () => {
  const t0 = 1_800_000_000_000;
  const h = held([], true, true);
  // Drawn from a spawn alone (R3-4): no stop, so it shows a body once it reads stalled.
  const facts = foldAll(NO_FACTS, [{ spec: 'agent-pane-event/0.3', event_id: 'o', t_ms: t0, session_id: '', agent_instance_id: AGENT, type: 'agent_spawned', data: { agent: { name: 'x' } }, source: { inferred: true } }]);
  assert.deepEqual(heldBodies(h, facts, AGENT, t0 + 3_600_000).get(AGENT), { label: `report unavailable: ${OVER_CAP_BODY}`, lines: [] });
});
