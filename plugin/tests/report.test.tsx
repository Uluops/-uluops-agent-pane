// R3-5 exit (main spec §11.1), reports, the half only the hooks runtime can show: a live agent's report is its
// `turn.complete` result text, a caught-up agent's is its transcript's, read over `$.fs`; both reach the open
// pane through `cleanBody` (src/body.ts's `heldView`), and an over-cap transcript says so and names the shell.
// That `bodyOf` and `reportReady` give the follower's body and `report_ready` from the same bytes is
// `test/body.test.ts`'s. Run with `claude plugin test plugin` after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

import type { AgentLog, ReportBody } from '../types'

const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac'
const ROOT = '/home/u/.claude/projects'
const FOLDER = `${ROOT}/-repo/${SID}/subagents`
const T0 = 1_800_000_000_000

/** A report whose last block lists one finding and a verdict (`findings.ts`). */
const REPORT = ['The fold is sound.', '```json', JSON.stringify({ decision: 'PASS', summary: 'sound', issues: [{ title: 'one gap', severity: 'low' }] }), '```'].join('\n')

type Node = { kind: 'file' | 'dir'; text?: string; size?: number; mtimeMs?: number }

/** The engine beneath the plugin: a planted disk for catch-up, and what the plugin writes to `$.state`. */
function engine(on: On, disk: Record<string, Node> = {}, refuseReport: () => boolean = () => false) {
  const written = new Map<string, unknown>()
  on('state.get', (_, e, next) => (refuseReport() && e.key === 'report' ? { deny: 'state refused' } : next(e)))
  on('state.set', (_, e, next) => {
    written.set(`${e.key}:${e.id ?? ''}`, (e.value as { value: unknown }).value)
    return next(e)
  })
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }))
  on('session.id', () => ({ value: SID }))
  on('session.root', () => ({ value: '/repo' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'aaaaaaaa01' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('clock.now', () => ({ value: T0 }))
  const all: Record<string, Node> = { [ROOT]: { kind: 'dir' }, [`${ROOT}/-repo`]: { kind: 'dir' }, [`${ROOT}/-repo/${SID}`]: { kind: 'dir' }, [FOLDER]: { kind: 'dir' }, ...disk }
  const size = (n: Node) => n.size ?? n.text?.length ?? 0
  on('fs.stat', (_, e) => {
    const node = all[e.path]
    if (node === undefined) return { deny: 'stat failed: ENOENT' }
    return { value: { kind: node.kind, size: size(node), mtimeMs: node.mtimeMs ?? 1, isLink: false, ...(e.resolve ? { realPath: e.path } : {}) } }
  })
  on('fs.list', (_, e) => ({
    value: Object.entries(all)
      .filter(([p]) => p.slice(0, p.lastIndexOf('/')) === e.path)
      .map(([p, n]) => ({ name: p.slice(p.lastIndexOf('/') + 1), kind: n.kind, size: size(n), mtimeMs: n.mtimeMs ?? 1, isLink: false })),
  }))
  on('fs.read', (_, e) => {
    const node = all[e.path]
    if (node?.text === undefined) throw new Error(`cannot read ${e.path}`)
    return { value: node.text }
  })
  return {
    log: (id: string) => written.get(`agent:${id}`) as AgentLog | undefined,
    body: (id: string) => written.get(`report:${id}`) as ReportBody | undefined,
  }
}

const SPAWN = { tool_use_id: 't', prompt: 'p', description: 'Audit the fold', subagentType: 'code-auditor', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as Parameters<Engine['agent']['spawn']>[0]
const open = ($: Engine) => $.command.run({ command: 'agent-pane', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })
const complete = ($: Engine, answer: string) => $.turn.complete({ answer, durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })

/** The pane with its one agent opened (`o`): every row's text. */
async function opened($: Engine, cols = 96): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'agent-pane', component: 'Pane', requestId: 'agent-pane', props: { title: 'Agents', isFocused: false, bodyColumns: cols, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, surface: 'terminal' })
  await ui.press({ key: 'open' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}
const says = (texts: readonly string[], words: string) => texts.some(t => t.includes(words))

test('a live agent\'s report is its turn.complete text: held for the open pane, and its report_ready made', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  await $.turn.start({ text: 'go', turnId: 'T1', agentId: 'aaaaaaaa01' })
  await complete($, REPORT)

  const ready = (w.log('aaaaaaaa01')?.events ?? []).filter(e => e.type === 'report_ready')
  expect(ready.length).toBe(1)
  const data = ready[0]?.data as Record<string, unknown>
  expect([data['source'], data['locator'], data['findings'], data['verdict_summary']]).toEqual(['final_text', `${SID}/aaaaaaaa01`, 'known', 'PASS: sound'])
  expect(w.body('aaaaaaaa01')?.body?.text).toBe(REPORT)
  const texts = await opened($)
  expect(says(texts, 'The fold is sound.')).toBe(true)
})

test('a live agent\'s turn with no text makes no report, and the open pane says there is none', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  await complete($, '')
  expect((w.log('aaaaaaaa01')?.events ?? []).some(e => e.type === 'report_ready')).toBe(false)
  expect(says(await opened($), 'report unavailable: no report text')).toBe(true)
})

test('a running agent\'s pane shows no report, whatever is held', async ($, on) => {
  engine(on)
  await $.agent.spawn(SPAWN)
  await $.turn.start({ text: 'go', turnId: 'T1', agentId: 'aaaaaaaa01' })
  const texts = await opened($)
  expect(says(texts, 'report unavailable')).toBe(false)
  expect(says(texts, 'no report')).toBe(false)
})

test('a caught-up agent that finished: its report from its transcript, as the follower reads it', async ($, on) => {
  const lines = [
    { type: 'user', uuid: 'u1', timestamp: '2026-11-08T17:27:12.649Z', version: '2.1.316', message: { content: 'go' } },
    { type: 'assistant', uuid: 'u2', timestamp: '2026-11-08T17:27:16.563Z', version: '2.1.316', message: { id: 'msg_1', usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 9 }, content: [{ type: 'text', text: REPORT }] } },
  ]
  const w = engine(on, {
    [`${FOLDER}/agent-aaaaaaaa01.jsonl`]: { kind: 'file', text: lines.map(l => JSON.stringify(l)).join('\n').concat('\n') },
    // meta.json's `finished` flip is timed by its mtime, after the last line, as the engine writes it.
    [`${FOLDER}/agent-aaaaaaaa01.meta.json`]: { kind: 'file', text: JSON.stringify({ agentType: 'code-auditor', finished: true }), mtimeMs: Date.parse('2026-11-08T17:27:20.000Z') },
  })
  await open($)
  const ready = (w.log('aaaaaaaa01')?.events ?? []).filter(e => e.type === 'report_ready')
  expect(ready.map(e => (e.data as Record<string, unknown>)['source'])).toEqual(['final_text'])
  expect(says(await opened($), 'The fold is sound.')).toBe(true)
})

test('a caught-up agent whose transcript is over 4 MiB: the open pane says so and names agent-pane', async ($, on) => {
  engine(on, { [`${FOLDER}/agent-aaaaaaaa01.jsonl`]: { kind: 'file', size: 4 * 1024 * 1024 + 1 } })
  await open($)
  // An over-cap agent is drawn from a spawn alone, with no stop: R1 shows a body only once it has stopped or
  // stalled, and with no events it reads STALLED from its file's time (R3-4).
  const texts = await opened($)
  expect(says(texts, 'transcript over 4 MiB: agent-pane in a shell reads it')).toBe(true)
})

test('ship run #72: a report that is held and cannot be read says so, never that there is none', async ($, on) => {
  engine(on, {}, () => true)
  await $.agent.spawn(SPAWN)
  await complete($, REPORT)
  await open($)

  const texts = await opened($)
  expect(says(texts, 'the report could not be read')).toBe(true)
  expect(says(texts, 'no report text')).toBe(false)
})

test('ship run #77: a body that cannot be read says so for an agent with no report told of', async ($, on) => {
  let refusing = false
  engine(on, {}, () => refusing)
  await $.agent.spawn(SPAWN)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })
  refusing = true
  await open($)
  const texts = await opened($)
  expect(says(texts, 'the report could not be read')).toBe(true)
  expect(says(texts, 'no report text')).toBe(false)
})
