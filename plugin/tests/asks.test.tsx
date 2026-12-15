// R3-5 exit (main spec §11.1), `⏸` and the R3 spool, the half only the hooks runtime can show: an ask draws `⏸`
// on the right agent and clears at its own call or the agent's next request, never at another call's end (D319);
// no `PermissionRequest`, no `⏸` (an auto-mode call the classifier allows raises none, R3-0); an agent caught up
// rather than seen spawning gets its `⏸` too; `spool-r3.jsonl` is written whole beside the settings hooks' spool,
// and a linked spool folder is refused (D317). That the asks fold to R1's facts, and that the follower and the
// dashboard read the file, is `test/asks.test.ts`'s. Run with `claude plugin test plugin` after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

import type { HeldAsks } from '../types'

const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac'
const AGENT = 'aaaaaaaa01'
const PANES = '/home/u/.uluops/panes'
const SPOOL = `${PANES}/data/${SID}/spool-r3.jsonl`

type Node = { kind: 'file' | 'dir'; isLink?: boolean; realPath?: string }

/** The engine beneath the plugin: a clock the test moves, a planted disk, every file write and state write kept. */
function engine(on: On, disk: Record<string, Node> = {}) {
  let now = 1_800_000_000_000
  const written = new Map<string, unknown>()
  const files = new Map<string, string>()
  on('state.set', (_, e, next) => {
    written.set(`${e.key}:${e.id ?? ''}`, (e.value as { value: unknown }).value)
    return next(e)
  })
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }))
  on('session.id', () => ({ value: SID }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.root', () => ({ value: '/repo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: AGENT }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  // The tool's own run takes 50 ms: an ask its call ends is ended at the call's start, not its end.
  on('tool.call', () => {
    now += 50
    return { result: {} }
  })
  on('classic.PermissionRequest', () => ({}))
  on('clock.now', () => ({ value: now }))
  on('fs.stat', (_, e) => {
    const node = disk[e.path]
    if (node === undefined) throw new Error(`ENOENT: ${e.path}`)
    return { value: { kind: node.kind, size: 0, mtimeMs: 1, isLink: node.isLink === true, ...(e.resolve ? { realPath: node.realPath ?? e.path } : {}) } }
  })
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  return {
    files,
    asks: () => written.get('asks:') as HeldAsks | undefined,
    at: (t: number) => {
      now = 1_800_000_000_000 + t
    },
  }
}

const SPAWN = { tool_use_id: 't', prompt: 'p', description: 'Audit the fold', subagentType: 'code-auditor', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as Parameters<Engine['agent']['spawn']>[0]
const ask = ($: Engine, agent_id: string | undefined, command = 'make') => $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command }, ...(agent_id === undefined ? {} : { agent_id }) })
const bash = ($: Engine, command = 'make') => $.tool.call({ tool: 'Bash', command, agentId: AGENT, tool_use_id: `c-${command}` } as Parameters<Engine['tool']['call']>[0])

/** Every row the pane draws, at 96 columns. */
async function rows($: Engine): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'agent-pane', component: 'Pane', requestId: 'agent-pane', props: { title: 'Agents', isFocused: false, bodyColumns: 96, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} }, surface: 'terminal' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}
const blocked = (texts: readonly string[]) => texts.some(t => t.includes('⏸') && t.includes('BLOCKED'))

test('an ask draws ⏸ on the agent asked about, and its own call clears it; another call\'s end does not', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  expect(blocked(await rows($))).toBe(true)
  // A different call (a parallel one) runs and ends during the prompt: the ⏸ stands.
  w.at(200)
  await bash($, 'ls')
  expect(blocked(await rows($))).toBe(true)
  // The asked call runs: the prompt was answered.
  w.at(300)
  await bash($, 'make')
  expect(blocked(await rows($))).toBe(false)
  expect(w.asks()?.agents[AGENT]?.map(a => a.cleared)).toEqual([1_800_000_000_300])
})

test('a denied ask is cleared by the agent\'s next request', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(blocked(await rows($))).toBe(true)
  w.at(500)
  await $.turn.start({ text: 'go on', turnId: 'T2', agentId: AGENT })
  expect(blocked(await rows($))).toBe(false)
})

test('no PermissionRequest, no ⏸: a call the auto-mode classifier allows is never drawn as asked', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  await bash($, 'make')
  expect(blocked(await rows($))).toBe(false)
  expect(w.asks()).toBe(undefined)
})

test('an ask is written to spool-r3.jsonl whole, beside the settings hooks\' spool; the session end follows it', async ($, on) => {
  const w = engine(on, { [PANES]: { kind: 'dir' } })
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT)
  w.at(150)
  await ask($, undefined) // The main thread's: written, never drawn on an agent.
  const lines = (w.files.get(SPOOL) ?? '').trim().split('\n').map(l => JSON.parse(l) as { event: string; payload: Record<string, unknown> })
  expect(lines.map(l => [l.event, l.payload['agent_id'] ?? null, l.payload['tool_name']])).toEqual([
    ['PermissionRequest', AGENT, 'Bash'],
    ['PermissionRequest', null, 'Bash'],
  ])
  w.at(900)
  await $.session.end({ sessionId: SID, reason: 'other', resume: { id: SID } } as Parameters<Engine['session']['end']>[0])
  const after = (w.files.get(SPOOL) ?? '').trim().split('\n')
  expect(after.length).toBe(3)
  expect((JSON.parse(after[2] as string) as { event: string }).event).toBe('SessionEnd')
  expect(w.asks()?.spool).toBe('written')
})

test('a linked spool folder is refused: nothing is written, and the pane says so', async ($, on) => {
  const w = engine(on, { [PANES]: { kind: 'dir' }, [`${PANES}/data`]: { kind: 'dir' }, [`${PANES}/data/${SID}`]: { kind: 'dir', isLink: true, realPath: '/elsewhere' } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
  expect((await rows($)).some(t => t.includes('spool-r3 refused'))).toBe(true)
  // Still drawn: the ask is the pane's, whatever the file.
  expect(blocked(await rows($))).toBe(true)
})

test('a session folder that is a link is refused even when it resolves to its own spelling', async ($, on) => {
  const folder = `${PANES}/data/${SID}`
  const w = engine(on, { [PANES]: { kind: 'dir' }, [`${PANES}/data`]: { kind: 'dir' }, [folder]: { kind: 'dir', isLink: true, realPath: folder } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
})

test('a linked panes root is followed (D91): the file is written at the resolved path', async ($, on) => {
  const w = engine(on, { [PANES]: { kind: 'dir', isLink: true, realPath: '/store/panes' } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect([...w.files.keys()]).toEqual([`/store/panes/data/${SID}/spool-r3.jsonl`])
})

test('a linked spool file under a followed root is refused', async ($, on) => {
  const w = engine(on, { [PANES]: { kind: 'dir', isLink: true, realPath: '/store/panes' }, [`/store/panes/data/${SID}/spool-r3.jsonl`]: { kind: 'file', isLink: true, realPath: '/etc/x' } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
})
