// R3-5 exit (main spec §11.1) and review run #48's fixes, `⏸`, the half only the hooks runtime can show: an ask raised
// while its call runs (the engine runs the permission prompt inside `tool.call`) draws `⏸` on the right agent and
// clears at that call's end or the agent's next request, never at another call's end (D319, F5); an ask a settings
// hook decides is no ask (F7); no `PermissionRequest`, no `⏸`; a lost ask is said apart (P4); and nothing is written to
// disk. That the asks fold to R1's facts is `test/asks.test.ts`'s. Run with `claude plugin test plugin` after
// `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

import type { AgentLog, HeldAsks } from '../types'

const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac'
const AGENT = 'aaaaaaaa01'
const T0 = 1_800_000_000_000

type Setup = {
  /** What the chain beneath answers a `PermissionRequest` with: a settings hook's decision, or none. */
  decide?: () => Record<string, unknown>
  /** Holds every tool call open until released, so an ask can be raised while it runs, as the engine raises it. */
  hold?: Promise<void>
  /** The clock refuses this many reads, then answers: the first is the one an ask is held at. */
  clockFails?: number
  /** The step or the turn beneath fails. */
  fails?: boolean
}

/** The engine beneath the plugin: a clock the test moves, every state write kept, every file write counted. */
function engine(on: On, setup: Setup = {}) {
  let now = T0
  const written = new Map<string, unknown>()
  let sets = 0
  let writes = 0
  on('state.set', (_, e, next) => {
    if (e.key === 'asks') sets += 1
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
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'x' }
    if (setup.fails === true) throw new Error('step failed')
    return { turnId: e.turnId, index: e.index, answer: 'x', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, model: 'claude-sonnet-5-5' } }
  })
  on('turn.complete', (_, e) => {
    if (setup.fails === true) throw new Error('turn failed')
    return { text: e.answer }
  })
  on('tool.call', async () => {
    if (setup.hold !== undefined) await setup.hold
    return { result: {} }
  })
  on('classic.PermissionRequest', () => (setup.decide === undefined ? {} : setup.decide()))
  let refusals = setup.clockFails ?? 0
  on('clock.now', () => {
    if (refusals > 0) {
      refusals -= 1
      throw new Error('clock refused')
    }
    return { value: now }
  })
  on('fs.write', () => {
    writes += 1
    return { value: undefined }
  })
  return {
    /** Files the plugin wrote: none, ever. */
    writes: () => writes,
    /** Writes of the asks held. */
    sets: () => sets,
    asks: () => written.get('asks:') as HeldAsks | undefined,
    log: (id: string) => written.get(`agent:${id}`) as AgentLog | undefined,
    at: (t: number) => {
      now = T0 + t
    },
  }
}

/** A gate a test opens: tool calls wait on it, so an ask can come while one runs. */
function gate() {
  let open = () => {}
  const held = new Promise<void>(resolve => {
    open = resolve
  })
  return { held, open }
}

const SPAWN = { tool_use_id: 't', prompt: 'p', description: 'Audit the fold', subagentType: 'code-auditor', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as Parameters<Engine['agent']['spawn']>[0]
const ask = ($: Engine, agent_id: string | undefined, command = 'make') => $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command }, ...(agent_id === undefined ? {} : { agent_id }) })
const bash = ($: Engine, command = 'make') => $.tool.call({ tool: 'Bash', command, agentId: AGENT, tool_use_id: `c-${command}` } as Parameters<Engine['tool']['call']>[0])
/** The main loop's call: no `agentId` (a separate helper: `undefined` given to a defaulted parameter takes the default). */
const mainBash = ($: Engine, command: string) => $.tool.call({ tool: 'Bash', command, tool_use_id: `c-${command}` } as Parameters<Engine['tool']['call']>[0])

/** Every row the pane draws, at 96 columns. */
async function rows($: Engine): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'agent-pane', component: 'Pane', requestId: 'agent-pane', props: { title: 'Agents', isFocused: false, bodyColumns: 96, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} }, surface: 'terminal' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}
const blocked = (texts: readonly string[]) => texts.some(t => t.includes('⏸') && t.includes('BLOCKED'))

test('an ask raised while its call runs draws ⏸ on that agent; the call\'s end clears it, another call\'s end does not', async ($, on) => {
  const g = gate()
  const w = engine(on, { hold: g.held })
  await $.agent.spawn(SPAWN)
  // The engine's order: the call starts, then its prompt is raised inside it.
  w.at(100)
  const asked = bash($, 'make')
  w.at(200)
  await ask($, AGENT, 'make')
  expect(blocked(await rows($))).toBe(true)
  // The person answers; the calls run to their end. Another call with another input (`ls`) ends too, and only the
  // asked call's digest ends the ask, at its own end (another call's end alone: the next test).
  w.at(300)
  const other = bash($, 'ls')
  g.open()
  await other
  await asked
  expect(w.asks()?.agents[AGENT]?.map(a => a.cleared)).toEqual([T0 + 300])
  // No longer blocked; the band's waits lane keeps its `⏸ held` mark for the wait that was.
  expect(blocked(await rows($))).toBe(false)
})

test('another call\'s end alone leaves the ⏸ standing', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  w.at(200)
  await bash($, 'ls')
  expect(blocked(await rows($))).toBe(true)
  expect(w.asks()?.agents[AGENT]?.map(a => a.cleared)).toEqual([null])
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

test('an ask a settings hook decides is no ask: nothing is drawn or held (F7)', async ($, on) => {
  const w = engine(on, { decide: () => ({ decision: { behavior: 'allow' } }) })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(blocked(await rows($))).toBe(false)
  expect(w.asks()).toBe(undefined)
})

test('no PermissionRequest, no ⏸: a call the auto-mode classifier allows is never drawn as asked', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  await bash($, 'make')
  expect(blocked(await rows($))).toBe(false)
  expect(w.asks()?.agents[AGENT]).toBe(undefined)
})

test('an ask that cannot be held is said apart, as an ask lost (P4)', async ($, on) => {
  const w = engine(on, { clockFails: 1 })
  await ask($, AGENT)
  expect(w.asks()?.lost).toBe(1)
  const texts = await rows($)
  expect(texts.some(t => t.includes('1 ask lost'))).toBe(true)
})

test('run #64: an ask is dated when it is raised, not when a slow hook beneath has run', async ($, on) => {
  const w = engine(on, {
    decide: () => {
      w.at(5000) // Another permission hook takes 4.9 s and decides nothing.
      return {}
    },
  })
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  expect(w.asks()?.agents[AGENT]?.map(a => a.t)).toEqual([T0 + 100])
})

const end = ($: Engine, reason: string) => $.session.end({ sessionId: SID, reason, resume: { id: SID } } as Parameters<Engine['session']['end']>[0])

test('the main thread\'s prompts are not held, and its calls write no state; nothing is ever written to disk', async ($, on) => {
  const w = engine(on)
  await ask($, undefined, 'git push')
  await mainBash($, 'git push')
  expect(w.sets()).toBe(0)
  // Control: an agent's prompt is held, and its call's end is a write.
  await $.agent.spawn(SPAWN)
  await ask($, AGENT, 'make')
  await bash($, 'make')
  expect(w.sets()).toBe(2)
  await end($, 'other')
  expect(w.writes()).toBe(0)
})

test('run #69: turning the plugin off ends no session and leaves no prompt standing; turned on again, the session\'s real end is recorded', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  w.at(200)
  await end($, 'unload')
  expect(w.log('session')).toBe(undefined)
  expect(w.asks()?.agents[AGENT]?.map(a => a.cleared)).toEqual([T0 + 200])
  // No new ask between: until run #69 the end read as another `unload`.
  w.at(300)
  await end($, 'prompt_input_exit')
  expect(w.log('session')?.events.map(e => [e.type, e.t_ms, e.data['reason']])).toEqual([['session_ended', T0 + 300, 'prompt_input_exit']])
})

const step = async ($: Engine) => {
  const stream = $.turn.step({ turnId: 'T1', index: 1, model: 'claude-sonnet-5-5', messageCount: 1, agentId: AGENT })
  for await (const _ of stream) { /* drained */ }
  await stream.result
}
const complete = ($: Engine) => $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: AGENT, reason: 'answer' })

for (const [name, act] of [['step', step], ['turn end', complete]] as const) {
  for (const fails of [false, true]) {
    test(`ship run #70: an agent's ${name} clears its ask${fails ? ', though it failed' : ''}`, async ($, on) => {
      const w = engine(on, { fails })
      await $.agent.spawn(SPAWN)
      await ask($, AGENT)
      expect(w.asks()?.agents[AGENT]?.[0]?.cleared).toBe(null)
      w.at(500)
      await act($).catch(() => {})
      expect(w.asks()?.agents[AGENT]?.[0]?.cleared).toBe(T0 + 500)
    })
  }
}

test('ship run #78: a call with no id still ends the ask it raised', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  expect(blocked(await rows($))).toBe(true)
  w.at(200)
  await $.tool.call({ tool: 'Bash', command: 'make', agentId: AGENT, tool_use_id: '' } as Parameters<Engine['tool']['call']>[0])
  expect(w.asks()?.agents[AGENT]?.map(a => a.cleared)).toEqual([T0 + 200])
  expect(blocked(await rows($))).toBe(false)
})
