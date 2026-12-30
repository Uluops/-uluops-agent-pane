// R3-2 exit (main spec §11.1, D316), the half only the hooks runtime can show: the engine's own events about a
// subagent reach `$.state` as event-0.3 events through the copied `adapt`, a `session.start` mid-session (what a
// hot reload runs again) keeps every agent, and a fault never fails the call it came from. What each event says
// and the M1 equality are `test/adapter-a.test.ts`'s, over the same `adapt`. Run with `claude plugin test plugin`
// after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

import type { AgentLog, AgentPage, Roster } from '../types'
import { foldAll, NO_FACTS } from '../hooks/core/fold.js'

const T0 = 1_800_000_000_000
const USAGE = { input_tokens: 3, output_tokens: 40, cache_read_input_tokens: 100, cache_creation_input_tokens: 7, model: 'claude-sonnet-5-5' }

/** What the plugin wrote to `$.state`, last write per value: the test's `state.set` hook, above the kit's store. */
type Written = Map<string, unknown>

/**
 * The engine beneath the plugin: a spawn answers with `agentId`, a step streams one piece and reports usage.
 * The test's `$` has no `state` noun, so what the plugin keeps is read as it is written.
 */
function engine(on: On, agentId: string, hold?: () => Promise<void>, result: Record<string, unknown> | null = {}, refuse: (key: string, value: unknown) => boolean = () => false): Written {
  const written: Written = new Map()
  on('state.set', async (_, e, next) => {
    if (hold !== undefined && e.key === 'agent') await hold()
    if (refuse(e.key, (e.value as { value: unknown }).value)) return { deny: 'state refused' }
    written.set(`${e.key}:${e.id ?? ''}`, (e.value as { value: unknown }).value)
    if (e.key === 'tick') written.set('redraws', redraws(written) + 1)
    return next(e)
  })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac' }))
  on('session.cwd', () => ({ value: '/repo' }))
  // No projects folder: the catch-up from transcripts (R3-3) finds no store and writes nothing.
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }))
  on('fs.stat', () => ({ deny: 'stat failed: ENOENT' }))
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'ok' }
    return { turnId: e.turnId, index: e.index, answer: 'ok', toolUses: [], stopReason: 'end_turn', usage: USAGE }
  })
  on('tool.call', () => {
    ran.push('tool')
    return { result: {} }
  })
  on('turn.complete', (_, e) => {
    if (result === null) throw new Error('the chain failed') // The engine skips it, and nothing beneath answers.
    return { text: e.answer, ...result }
  })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  return written
}

/** What ran beneath the plugin, in order (the tool's own run). */
const ran: string[] = []

/** How many times the pane was asked to draw again for the time alone. */
const redraws = (w: Written) => (w.get('redraws') as number | undefined) ?? 0
const log = (w: Written, id: string) => w.get(`agent:${id}`) as AgentLog | undefined
const roster = (w: Written) => w.get('roster:') as Roster | undefined

async function spawn($: Engine, more: { cwd?: string } = {}) {
  return $.agent.spawn({
    tool_use_id: 'toolu_parent',
    prompt: 'Audit the fold',
    description: 'Audit the fold',
    subagentType: 'code-auditor',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
    ...more,
  } as Parameters<Engine['agent']['spawn']>[0])
}

async function step($: Engine, agentId: string, index: number) {
  const stream = $.turn.step({ turnId: 'T1', index, model: 'claude-sonnet-5-5', messageCount: 1, agentId })
  for await (const _ of stream) {
    // read to its end, as the engine does
  }
  return stream.result
}

test('a subagent run reaches $.state as event-0.3 events, and a session.start mid-run keeps it', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

  await spawn($)
  await $.turn.start({ text: 'Audit the fold', turnId: 'T1', agentId: 'a1' })
  await clock.set(T0 + 500)
  await step($, 'a1', 0)
  await $.tool.call({ tool: 'Read', file_path: '/repo/src/fold.ts', agentId: 'a1' })

  // What a hot reload runs again; the module's own variables would start over, `$.state` does not.
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

  await clock.set(T0 + 900)
  await step($, 'a1', 1)
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: { ...USAGE, input_tokens: 6, output_tokens: 80 } })
  // The main loop's own work is not an agent's.
  await $.tool.call({ tool: 'Bash', command: 'ls' })

  expect((roster(w))?.ids).toEqual(['a1'])
  const held = log(w, 'a1')
  const types = (held?.events ?? []).map(e => e.type)
  // R3-5: the turn's result text is the agent's report, made as the follower makes one.
  expect(types).toEqual(['agent_spawned', 'token_delta', 'tool_call', 'file_touched', 'tool_call', 'token_delta', 'agent_done', 'report_ready'])
  const facts = foldAll(NO_FACTS, held?.events ?? []).instances.get('a1')
  // Both steps counted, and the turn's end added nothing: its usage is what they reported.
  expect([facts?.tokens.input, facts?.tokens.output, facts?.tools.count, facts?.files[0]?.path]).toEqual([6, 80, 1, 'src/fold.ts'])
  expect(facts?.life.done_t).toBe(T0 + 900)
  expect((roster(w))?.faults).toBe(0)
})

test('an agent spawned before the pane loaded is left to the transcript: what is heard of it is held apart, drawn nowhere', async ($, on) => {
  mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await step($, 'old', 0)
  await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'old' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'old', reason: 'answer' })

  expect([log(w, 'old')?.carry, log(w, 'old')?.events]).toEqual([null, []])
  expect(roster(w)).toBe(undefined)
  for (let n = 0; n < 40; n += 1) await $.tool.call({ tool: 'Read', file_path: '/x', agentId: 'old' })
  expect([log(w, 'old')?.early?.heard, log(w, 'old')?.early?.events]).toEqual([65, []]) // Past 64, none is held.
})

test('ship run #75: events before the spawn is answered are kept, after it', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await $.turn.start({ text: 'Audit the fold', turnId: 'T1', agentId: 'a1' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/src/fold.ts', agentId: 'a1' })
  expect(roster(w)).toBe(undefined) // Not listed, so not drawn, until the spawn names it.
  await clock.set(T0 + 500)
  await spawn($)
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: USAGE })

  const held = log(w, 'a1')
  expect((held?.events ?? []).map(e => e.type)).toEqual(['agent_spawned', 'tool_call', 'file_touched', 'tool_call', 'token_delta', 'agent_done', 'report_ready'])
  expect(held?.events[0]?.t_ms).toBe(T0) // No later than what it did first.
  expect(held?.early).toBe(undefined)
  expect(roster(w)?.ids).toEqual(['a1'])
  expect(roster(w)?.faults ?? 0).toBe(0)
  const facts = foldAll(NO_FACTS, held?.events ?? []).instances.get('a1')
  expect([facts?.tokens.output, facts?.tools.count]).toEqual([40, 1])
})

test('a fault is counted and never fails the spawn or the tool call it came from', async ($, on) => {
  const w = engine(on, 'a1')
  on('clock.now', () => {
    throw new Error('clock refused')
  })

  const spawned = await spawn($)
  const ran = await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' })

  expect(spawned.agentId).toBe('a1')
  expect(ran.result).toEqual({})
  // Each step that needed the clock faulted: the spawn, the call's start and end, and the call's end settling any ask
  // it raised (review run #48: a call settles through `update`, which needs the time).
  expect((roster(w))?.faults).toBe(4)
})

test('session.end is kept as the session member', async ($, on) => {
  mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 's', resume: { id: 's' } } as Parameters<Engine['session']['end']>[0])

  const held = log(w, 'session')
  expect((held?.events ?? []).map(e => [e.type, e.agent_instance_id, e.data])).toEqual([['session_ended', 'session', { reason: 'prompt_input_exit' }]])
})

test('a tool call runs before its start is recorded: a slow state write never holds it (run #47)', async ($, on) => {
  mock.clock(on, { now: T0 })
  ran.length = 0
  let holding = false
  let release = (): void => {}
  const gate = new Promise<void>(resolve => (release = resolve))
  const w = engine(on, 'a1', async () => {
    if (holding) await gate
  })
  await spawn($)
  holding = true

  // The start's state write is held until the tool has run: had the hook waited for it first, this would hang.
  const call = $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1', tool_use_id: 'toolu_slow' } as Parameters<Engine['tool']['call']>[0])
  for (let n = 0; n < 10_000 && ran.length === 0; n += 1) await Promise.resolve()
  const before = [...ran]
  release() // before asserting, so a regression fails here rather than hanging
  await call

  expect(before).toEqual(['tool'])
  // And the record is whole, start before end.
  const calls = (log(w, 'a1')?.events ?? []).filter(e => e.type === 'tool_call').map(e => e.data['phase'])
  expect(calls).toEqual(['start', 'end'])
})

test('ship run #78: a step heard before the spawn answer is not counted again at the turn\'s end', async ($, on) => {
  mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await $.turn.start({ text: 'x', turnId: 'T1', agentId: 'a1' })
  await step($, 'a1', 0)
  await spawn($)
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: USAGE })
  expect(foldAll(NO_FACTS, log(w, 'a1')?.events ?? []).instances.get('a1')?.tokens.output).toBe(40)
})

test('ship run #78: an agent with a folder of its own has its paths read from there', async ($, on) => {
  mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await spawn($, { cwd: '/elsewhere/tree' })
  await $.tool.call({ tool: 'Read', file_path: '/elsewhere/tree/one/two/three/four/a.ts', agentId: 'a1' })
  expect(foldAll(NO_FACTS, log(w, 'a1')?.events ?? []).instances.get('a1')?.files[0]?.path).toBe('one/two/three/four/a.ts')
})

test('ship run #78: usage only the turn\'s result carries is counted', async ($, on) => {
  mock.clock(on, { now: T0 })
  const w = engine(on, 'a1', undefined, { usage: USAGE })
  await spawn($)
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer' })
  expect(foldAll(NO_FACTS, log(w, 'a1')?.events ?? []).instances.get('a1')?.tokens.output).toBe(40)
})

test('ship run #79: a turn whose chain fails still ends its agent, and the failure goes on', async ($, on) => {
  mock.clock(on, { now: T0 })
  const w = engine(on, 'a1', undefined, null)
  await spawn($)
  const end = $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: USAGE })
  expect(await end.then(() => 'went on', () => 'refused')).toBe('refused')
  const agent = foldAll(NO_FACTS, log(w, 'a1')?.events ?? []).instances.get('a1')
  expect([log(w, 'a1')?.events.at(-1)?.type, agent?.tokens.output]).toEqual(['agent_done', 40])
  expect(roster(w)?.faults).toBe(0)
})

/** A long run: `calls` reads of long paths, ten at once, under an engine that refuses the writes `refuse` picks. */
async function longRun($: Engine, on: On, calls: number, refuse: (key: string, value: unknown) => boolean) {
  on('clock.now', () => ({ value: T0 })) // Not the mock clock: a retry's wait would never end.
  const w = engine(on, 'a1', undefined, {}, refuse)
  await spawn($)
  for (let i = 0; i < calls; i += 10) {
    await Promise.all(Array.from({ length: 10 }, (_, k) => $.tool.call({ tool: 'Read', file_path: `/repo/${i + k}/${'d'.repeat(1000)}`, agentId: 'a1', tool_use_id: `c${i + k}` } as unknown as Parameters<Engine['tool']['call']>[0])))
  }
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: USAGE })
  return w
}

test('ship run #80: a long agent is recorded to its end, no value growing with it, and nothing kept twice', { timeoutMs: 60_000 }, async ($, on) => {
  // Its record was one value: past the engine's 4 MiB nothing more was recorded, its end included.
  const w = await longRun($, on, 400, (_, value) => JSON.stringify(value).length > 400_000)
  const pages = [...w.keys()].filter(key => key.startsWith('page:a1/'))
  const events = [...pages.flatMap((_, n) => (w.get(`page:a1/${n}`) as AgentPage).events), ...(log(w, 'a1')?.events ?? [])]
  expect(roster(w)?.faults).toBe(0)
  expect([log(w, 'a1')?.pages, pages.length]).toEqual([6, 6])
  expect(events.length).toBe(1 + 400 * 3 + 3) // its spawn; each call's start, file and end; its spend, end and report
  expect(new Set(events.map(e => e.event_id)).size).toBe(events.length)
  expect([events[0]?.type, events.at(-2)?.type, events.at(-1)?.type]).toEqual(['agent_spawned', 'agent_done', 'report_ready'])
})

test('ship run #80: pages that cannot be written lose nothing: later events move them, several at once', { timeoutMs: 60_000 }, async ($, on) => {
  // Refused until four pages' worth waits, then ten calls at a time move it: two that move one page must let go of its
  // events once, with another page's worth behind them.
  let open = false
  const w = await longRun($, on, 320, (key, value) => {
    open ||= key === 'agent' && (value as AgentLog).events.length >= 800
    return key === 'page' && !open
  })
  const pages = Array.from({ length: log(w, 'a1')?.pages ?? 0 }, (_, n) => (w.get(`page:a1/${n}`) as AgentPage).events)
  expect(pages.length).toBeGreaterThan(1)
  expect(new Set([...pages.flat(), ...(log(w, 'a1')?.events ?? [])].map(e => e.event_id)).size).toBe(1 + 320 * 3 + 3)
  expect(roster(w)?.faults).toBe(0)
})

const PANE = { plugin: 'agent-pane', component: 'Pane', requestId: 'agent-pane', props: { title: 'Agents', isFocused: false, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} }, surface: 'terminal' } as const

test('ship run #83: the pane draws again as time passes while an agent runs, and not once all have ended', { timeoutMs: 60_000 }, async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  const ticked = () => (w.get('tick:') as { at: number } | undefined)?.at
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.advance(30_000)
  expect(ticked()).toBe(undefined) // No agent: nothing to draw again for.
  await spawn($)
  const ui = await $.ui.mount(PANE)
  const drawn = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  const first = await drawn()
  // Not one event comes: the agent hangs.
  await clock.advance(20 * 60_000)
  const later = await drawn()
  expect(first).toContain('WORKING')
  expect(later).not.toContain('WORKING')
  expect(ticked()).toBe(T0 + 30_000 + 20 * 60_000)
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: USAGE })
  const at = ticked()
  await clock.advance(60_000)
  expect(ticked()).toBe(at)
  await ui.unmount()
})

const command = { command: 'agent-pane', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as const

test('ship run #84: one timer runs, however often a session starts or the pane is opened', { timeoutMs: 60_000 }, async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const w = engine(on, 'a1')
  await spawn($)
  // No session.start reached the plugin (it was loaded mid-session): opening the pane starts the timer.
  await clock.advance(60_000)
  expect(redraws(w)).toBe(0)
  await $.command.run(command)
  await clock.advance(60_000)
  expect(redraws(w)).toBe(6)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run(command)
  await clock.advance(60_000)
  expect(redraws(w)).toBe(12)
})

test('ship run #84: an agent whose end filled its last page is not drawn for again', { timeoutMs: 60_000 }, async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await spawn($)
  for (let i = 0; i < 98; i += 1) await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1', tool_use_id: `c${i}` } as unknown as Parameters<Engine['tool']['call']>[0])
  await $.turn.complete({ answer: 'done', durationMs: 900, isAborted: false, turnId: 'T1', agentId: 'a1', reason: 'answer', usage: USAGE })
  expect([log(w, 'a1')?.events.length, log(w, 'a1')?.pages]).toEqual([0, 1]) // The case: nothing held outside a page.
  const before = redraws(w)
  await clock.advance(60_000)
  expect(redraws(w)).toBe(before)
})

test('ship run #85: a running agent whose page just filled is still drawn again', { timeoutMs: 60_000 }, async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const w = engine(on, 'a1')
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await spawn($)
  await step($, 'a1', 0)
  for (let i = 0; i < 150 && !(log(w, 'a1')?.pages === 1 && log(w, 'a1')?.events.length === 0); i += 1) await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1', tool_use_id: `c${i}` } as unknown as Parameters<Engine['tool']['call']>[0])
  expect([log(w, 'a1')?.events.length, log(w, 'a1')?.pages]).toEqual([0, 1]) // Its last event is in the page.
  const before = redraws(w)
  await clock.advance(60_000)
  expect(redraws(w)).toBe(before + 6)
})

test('ship run #84: /agent-pane says so when the pane cannot be opened', async ($, on) => {
  on('ui.open', () => ({ deny: 'no panes here' }))
  engine(on, 'a1')
  expect((await $.command.run(command)).text).toContain('could not be opened')
})

test('ship run #83: an agent with a page missing is said to be unread, never drawn short', { timeoutMs: 60_000 }, async ($, on) => {
  let gone = false
  // Never written, as the engine answers one: read as a page with no events.
  on('state.get', (_, e, next) => (gone && e.key === 'page' ? { value: { value: undefined, version: 0 } } : next(e)))
  await longRun($, on, 200, () => false)
  const ui = await $.ui.mount(PANE)
  const drawn = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(await drawn()).not.toContain('could not be read')
  await ui.unmount()
  gone = true
  const short = await $.ui.mount(PANE)
  const text = (await short.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).toContain('1 agent could not be read')
  await short.unmount()
})
