// R3-5 exit (main spec §11.1) and review run #48's fixes, `⏸` and the R3 spool, the half only the hooks runtime can
// show: an ask raised while its call runs (the engine runs the permission prompt inside `tool.call`) draws `⏸` on
// the right agent and clears at that call's end or the agent's next request, never at another call's end (D319,
// F5); an ask a settings hook decides is no ask (F7); no `PermissionRequest`, no `⏸`; a lost ask is said apart (P4);
// the spool is `data/<session>.spool-r3.jsonl`, written whole, only into a data root that is there, never making a
// folder (F2), holding open asks only (P6), the main thread's included. That the asks fold to R1's facts, and that
// the follower and the dashboard read the file, is `test/asks.test.ts`'s. Run with `claude plugin test plugin`
// after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

import type { HeldAsks } from '../types'
import { SPOOL_R3_CAP } from '../hooks/core/asks'
import { writeSpoolR3 } from '../hooks/spool_r3'

const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac'
const AGENT = 'aaaaaaaa01'
const PANES = '/home/u/.uluops/panes'
const DATA = `${PANES}/data`
const SPOOL = `${DATA}/${SID}.spool-r3.jsonl`
const T0 = 1_800_000_000_000

type Node = { kind: 'file' | 'dir'; isLink?: boolean; realPath?: string }
/** A panes root with its data root, as `ensureDataRoot` or the settings hooks leave it. */
const READY: Record<string, Node> = { [PANES]: { kind: 'dir' }, [DATA]: { kind: 'dir' } }

type Setup = {
  disk?: Record<string, Node>
  /** What the chain beneath answers a `PermissionRequest` with: a settings hook's decision, or none. */
  decide?: () => Record<string, unknown>
  /** Holds every tool call open until released, so an ask can be raised while it runs, as the engine raises it. */
  hold?: Promise<void>
  /** HOME as the engine answers it. */
  home?: string
  /** The session's id as the engine answers it. */
  session?: string
  /** This many file writes reject, each leaving the file empty. */
  writeFails?: number
  /** Once the session's end is held, this many further state writes of the session's log miss, as
   *  if another had got there first: `update` tries a miss again, and rejects when they keep coming. */
  logFails?: number
  /** Holds the first file write until released: `reached` is called as it starts. */
  slow?: { readonly reached: () => void; readonly held: Promise<void> }
  /** Holds the first look at the spool until released, so it answers what stands there then: `reached` is called as it starts. */
  slowStat?: { readonly reached: () => void; readonly held: Promise<void> }
  /** Looks at these paths fail, this many times each, for a reason that is not a missing file. */
  statFails?: Record<string, number>
  /** What the plugin holds is held by the harness, so `clear` empties it. */
  keeps?: boolean
  /** The host's looks carry no version, as one without conditional writes answers. */
  noVersions?: boolean
  /** The clock refuses this many reads, then answers: the first is the one an ask is held at. */
  clockFails?: number
}

/** The engine beneath the plugin: a clock the test moves, a planted disk, every file write and state write kept. */
function engine(on: On, setup: Setup = {}) {
  const disk = setup.disk ?? READY
  let now = T0
  const written = new Map<string, unknown>()
  const files = new Map<string, string>()
  const versions = new Map<string, number>()
  let writes = 0
  let looks = 0
  let logRefusals = setup.logFails ?? 0
  // With `keeps`, what is held is held here, so `clear` can empty it as `/clear` does.
  const store = new Map<string, { value: unknown; version: number }>()
  if (setup.keeps === true) on('state.get', (_, e) => ({ value: store.get(`${e.key}:${e.id ?? ''}`) ?? { value: undefined, version: 0 } }) as never)
  on('state.set', (_, e, next) => {
    const ended = JSON.stringify(written.get(`${e.key}:${e.id ?? ''}`) ?? '').includes('session_ended')
    if (ended && logRefusals > 0) {
      logRefusals -= 1
      return { value: { isSet: false, version: -1 } }
    }
    const key = `${e.key}:${e.id ?? ''}`
    if (setup.keeps === true) {
      const version = store.get(key)?.version ?? 0
      if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
      store.set(key, { value: e.value, version: version + 1 })
    }
    written.set(key, (e.value as { value: unknown }).value)
    return setup.keeps === true ? { value: { isSet: true, version: store.get(key)?.version ?? 0 } } : next(e)
  })
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? (setup.home ?? '/home/u') : undefined }))
  let session = setup.session ?? SID
  on('session.id', () => ({ value: session }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('session.root', () => ({ value: '/repo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: AGENT }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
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
  let slowStat = setup.slowStat
  const statFails = { ...setup.statFails }
  on('fs.stat', async (_, e) => {
    const left = statFails[e.path] ?? 0
    // As the engine words it (measured on 2.1.354): the code comes last, and only `ENOENT` means missing. Refused, never
    // thrown: a test hook that throws is skipped, and its words never reach the plugin.
    if (left > 0) {
      statFails[e.path] = left - 1
      return { deny: `${e.path} failed: EMFILE` } as never
    }
    if (e.path === SPOOL) looks += 1
    const first = e.path === SPOOL ? slowStat : undefined
    if (first !== undefined) {
      slowStat = undefined
      first.reached()
      await first.held
    }
    const version = versions.get(e.path)
    const node: Node | undefined = disk[e.path] ?? (version === undefined ? undefined : { kind: 'file' })
    if (node === undefined) return { deny: `${e.path} failed: ENOENT` } as never
    if (setup.noVersions === true) return { value: { kind: node.kind, size: 0, mtimeMs: 1, isLink: false, ...(e.resolve ? { realPath: node.realPath ?? e.path } : {}) } } as never
    return { value: { kind: node.kind, size: 0, mtimeMs: 1, version: version ?? 1, isLink: node.isLink === true, ...(e.resolve ? { realPath: node.realPath ?? e.path } : {}) } }
  })
  let slow = setup.slow
  let failing = setup.writeFails ?? 0
  on('fs.write', async (_, e) => {
    const first = slow
    slow = undefined
    if (first !== undefined) {
      first.reached()
      await first.held
    }
    writes += 1
    const at = versions.get(e.path) ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== at) return { value: { isSet: false, version: at } }
    versions.set(e.path, at + 1)
    if (failing > 0) {
      failing -= 1
      files.set(e.path, '') // As the engine's types say a rejected write can leave it.
      throw new Error('EIO')
    }
    files.set(e.path, e.text)
    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: at + 1 } }
  })
  return {
    files,
    writes: () => writes,
    looks: () => looks,
    /** Changes the asks held (`keeps`), as no hook would. */
    plant: (fn: (a: HeldAsks) => HeldAsks) => {
      const held = store.get('asks:') as { value: { value: HeldAsks }; version: number }
      store.set('asks:', { value: { ...held.value, value: fn(held.value.value) }, version: held.version + 1 })
    },
    asks: () => written.get('asks:') as HeldAsks | undefined,
    /** `/clear`: the session goes on under another id, with nothing held. */
    clear: (id: string) => {
      session = id
      store.clear()
      written.clear()
    },
    at: (t: number) => {
      now = T0 + t
    },
    lines: (path = SPOOL) => (files.get(path) ?? '').split('\n').filter(l => l !== '').map(l => JSON.parse(l) as { event: string; payload: Record<string, unknown> }),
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

test('an ask a settings hook decides is no ask: nothing is drawn, held or written (F7)', async ($, on) => {
  const w = engine(on, { decide: () => ({ decision: { behavior: 'allow' } }) })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(blocked(await rows($))).toBe(false)
  expect(w.asks()).toBe(undefined)
  expect(w.files.size).toBe(0)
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

test('the spool is data/<session>.spool-r3.jsonl, open asks only; an answered one leaves it (P6), the main thread\'s too', async ($, on) => {
  const w = engine(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  w.at(150)
  await ask($, undefined, 'git push') // The main thread's: written, never drawn on an agent.
  expect(w.lines().map(l => [l.event, l.payload['agent_id'] ?? null, l.payload['tool_name']])).toEqual([
    ['PermissionRequest', AGENT, 'Bash'],
    ['PermissionRequest', null, 'Bash'],
  ])
  // The agent's call ends: its ask leaves the file.
  w.at(300)
  await bash($, 'make')
  expect(w.lines().map(l => l.payload['agent_id'] ?? null)).toEqual([null])
  // The main thread's call ends: its ask leaves too.
  w.at(400)
  await mainBash($, 'git push')
  expect(w.lines()).toEqual([])
  w.at(900)
  await $.session.end({ sessionId: SID, reason: 'other', resume: { id: SID } } as Parameters<Engine['session']['end']>[0])
  expect(w.lines().map(l => l.event)).toEqual(['SessionEnd'])
  expect(w.asks()?.spool).toBe('written')
  // Never a session folder.
  expect([...w.files.keys()]).toEqual([SPOOL])
})

test('with no data root nothing is written and no folder is made; the pane says what makes one (F2)', async ($, on) => {
  const w = engine(on, { disk: { [PANES]: { kind: 'dir' } } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('no-data')
  expect((await rows($)).some(t => t.includes('prompts show here only, until agent-pane runs in a shell'))).toBe(true)
  // Still drawn: the ask is the pane's, whatever the file.
  expect(blocked(await rows($))).toBe(true)
})

test('a data root that is a link is refused, even when it resolves to its own spelling', async ($, on) => {
  const w = engine(on, { disk: { [PANES]: { kind: 'dir' }, [DATA]: { kind: 'dir', isLink: true, realPath: DATA } } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
  expect((await rows($)).some(t => t.includes('spool-r3 refused'))).toBe(true)
})

test('a linked panes root is followed (D91): the file is written at the resolved path', async ($, on) => {
  const w = engine(on, { disk: { [PANES]: { kind: 'dir', isLink: true, realPath: '/store/panes' }, '/store/panes/data': { kind: 'dir' } } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect([...w.files.keys()]).toEqual([`/store/panes/data/${SID}.spool-r3.jsonl`])
})

test('a spool file that is a link is refused', async ($, on) => {
  const w = engine(on, { disk: { ...READY, [SPOOL]: { kind: 'file', isLink: true, realPath: '/etc/x' } } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
})

test('a HOME that is not absolute, or climbs with .., is refused: nothing is written under the session\'s folder (F1)', async ($, on) => {
  const w = engine(on, { home: 'home/u', disk: { ...READY, 'home/u/.uluops/panes': { kind: 'dir' }, 'home/u/.uluops/panes/data': { kind: 'dir' } } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
})

test('a HOME with .. in it is refused', async ($, on) => {
  const w = engine(on, { home: '/home/u/../v', disk: { ...READY, '/home/u/../v/.uluops/panes': { kind: 'dir' }, '/home/u/../v/.uluops/panes/data': { kind: 'dir' } } })
  await $.agent.spawn(SPAWN)
  await ask($, AGENT)
  expect(w.files.size).toBe(0)
  expect(w.asks()?.spool).toBe('refused')
})

/** A session whose first spool write is held: `started` resolves as it begins, `release` lets it land. */
function slowly(on: On) {
  const started = gate()
  const landing = gate()
  const w = engine(on, { slow: { reached: started.open, held: landing.held } })
  return { w, started: started.held, release: landing.open }
}

test('run #63: an ask raised while an older write is on its way stands in the file, though the older write lands last', async ($, on) => {
  const { w, started, release } = slowly(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  const older = ask($, AGENT, 'make')
  await started
  w.at(150)
  await ask($, undefined, 'git push')
  expect(w.lines()).toHaveLength(2)
  release()
  await older
  // Control, the writer that never looked again: the older text, one line, was left.
  expect(w.lines().map(l => l.payload['agent_id'] ?? null)).toEqual([AGENT, null])
})

test('run #63: an ask answered while an older write is on its way stays out of the file', async ($, on) => {
  const { w, started, release } = slowly(on)
  await $.agent.spawn(SPAWN)
  w.at(100)
  const older = ask($, AGENT, 'make')
  await started
  w.at(300)
  await bash($, 'make')
  expect(w.lines()).toEqual([])
  release()
  await older
  expect(w.lines()).toEqual([])
  expect(w.asks()?.spool).toBe('written')
})

test('run #63: the session\'s end written while an older write is on its way stays in the file', async ($, on) => {
  const { w, started, release } = slowly(on)
  w.at(100)
  const older = ask($, undefined, 'make')
  await started
  w.at(900)
  await $.session.end({ sessionId: SID, reason: 'other', resume: { id: SID } } as Parameters<Engine['session']['end']>[0])
  release()
  await older
  expect(w.lines().map(l => l.event)).toEqual(['PermissionRequest', 'SessionEnd'])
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

test('run #65: a write that throws is tried again, and the open asks stand in the file', async ($, on) => {
  const w = engine(on, { writeFails: 1 })
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  expect(w.lines()).toHaveLength(1)
  expect(w.asks()?.spool).toBe('written')
})

test('run #65: writes that keep throwing are given up, and the pane says the write failed', async ($, on) => {
  const w = engine(on, { writeFails: 1000 })
  await $.agent.spawn(SPAWN)
  w.at(100)
  await ask($, AGENT, 'make')
  expect(w.writes()).toBe(16) // `SPOOL_TRIES`: a hooks module exports nothing a test can read.
  expect(w.asks()?.spool).toBe('failed')
  expect((await rows($)).some(t => t.includes('may miss these prompts: the write failed'))).toBe(true)
})

test('run #65: a session id that fails its pattern writes nothing', async ($, on) => {
  const w = engine(on, { session: '../../escape' })
  await ask($, undefined)
  expect(w.asks()?.spool).toBe('refused')
  expect(w.writes()).toBe(0)
})

test('run #65: a panes root that is a file is refused', async ($, on) => {
  const w = engine(on, { disk: { [PANES]: { kind: 'file' } } })
  await ask($, undefined)
  expect(w.asks()?.spool).toBe('refused')
  expect(w.writes()).toBe(0)
})

test('run #65: a spool past its cap is not written, and a write another one beat says so', async () => {
  // A stand-in for the engine's `$.fs`: a test's `$` has none, and a hook of the test's may not write.
  const wrote: number[] = []
  const host = {
    fs: {
      write: async (_: string, text: string, { ifVersion }: { ifVersion: number }) => {
        if (ifVersion !== wrote.length) return { isSet: false, version: wrote.length }
        wrote.push(text.length)
        return { isSet: true, version: wrote.length }
      },
    },
  } as unknown as Parameters<typeof writeSpoolR3>[0]
  const place = { file: SPOOL, version: 0 }
  expect(await writeSpoolR3(host, place, 'x'.repeat(SPOOL_R3_CAP + 1))).toBe('over')
  expect(await writeSpoolR3(host, place, 'é'.repeat(SPOOL_R3_CAP / 2 + 1))).toBe('over') // The cap is in bytes.
  expect(await writeSpoolR3(host, place, 'x'.repeat(SPOOL_R3_CAP))).toBe('written')
  expect(await writeSpoolR3(host, place, 'older')).toBe('beaten')
  expect(wrote).toEqual([SPOOL_R3_CAP])
})

const endSession = ($: Engine) => $.session.end({ sessionId: SID, reason: 'other', resume: { id: SID } } as Parameters<Engine['session']['end']>[0])

test('run #66: a session log that cannot be looked at at first is tried again, and the end stands in the file', async ($, on) => {
  const w = engine(on, { logFails: 1000 })
  await endSession($)
  expect(w.lines()).toHaveLength(1)
  expect(w.asks()?.spool).toBe('written')
})

test('run #66: while the session log cannot be looked at, nothing is written, and the pane says so', async ($, on) => {
  const w = engine(on, { logFails: Infinity })
  await endSession($)
  expect(w.writes()).toBe(0)
  expect(w.asks()?.spool).toBe('failed')
})

const end = ($: Engine, reason: string) => $.session.end({ sessionId: SID, reason, resume: { id: SID } } as Parameters<Engine['session']['end']>[0])

test('run #68: an ask raised while an older writer is looking at the file stands in it', async ($, on) => {
  const started = gate()
  const landing = gate()
  const w = engine(on, { slowStat: { reached: started.open, held: landing.held } })
  await $.agent.spawn(SPAWN)
  w.at(100)
  const older = ask($, AGENT, 'make')
  await started.held
  w.at(150)
  await ask($, undefined, 'git push')
  landing.open()
  await older
  // Control, what is held looked at before the file: the older text goes through at the newer file's version.
  expect(w.lines().map(l => l.payload['agent_id'] ?? null)).toEqual([AGENT, null])
})

test('run #68: turning the plugin off ends no session: its open asks leave the file, and the line says it was turned off', async ($, on) => {
  const w = engine(on)
  w.at(100)
  await ask($, undefined, 'make')
  expect(w.lines()).toHaveLength(1)
  w.at(200)
  await end($, 'unload')
  expect(w.lines().map(l => [l.event, l.payload['reason']])).toEqual([['SessionEnd', 'unload']])
  // The session's own log holds no end: the plugin turned on again writes none.
  w.at(300)
  await ask($, undefined, 'ls')
  expect(w.lines().map(l => l.event)).toEqual(['PermissionRequest'])
})

test('run #68: a write on its way across /clear leaves the old session its end, and puts nothing of the new one in its file', async ($, on) => {
  const started = gate()
  const landing = gate()
  const w = engine(on, { keeps: true, slow: { reached: started.open, held: landing.held } })
  w.at(100)
  const older = ask($, undefined, 'make')
  await started.held
  w.at(900)
  await end($, 'clear')
  const NEXT = '6ce5fcb2-638e-4f47-8eee-b3a31d44f8ac'
  w.clear(NEXT)
  w.at(5000)
  await ask($, undefined, 'ls')
  landing.open()
  await older
  expect(w.lines(`${DATA}/${NEXT}.spool-r3.jsonl`)).toHaveLength(1)
  expect(w.lines().map(l => l.event)).toEqual(['PermissionRequest', 'SessionEnd'])
})

for (const path of [PANES, DATA, SPOOL])
  test(`run #68: a look at ${path.split('/').at(-1)} that fails once is tried again, and is not a missing file`, async ($, on) => {
    const w = engine(on, { statFails: { [path]: 1 } })
    w.at(100)
    await ask($, undefined, 'make')
    expect(w.lines()).toHaveLength(1)
    expect(w.asks()?.spool).toBe('written')
  })

test('run #68: looks that keep failing are given up, and the pane says so, not that there is no data folder', async ($, on) => {
  const w = engine(on, { statFails: { [DATA]: Infinity } })
  await ask($, undefined, 'make')
  expect(w.writes()).toBe(0)
  expect(w.asks()?.spool).toBe('failed')
})

test('run #68: a host whose files carry no version is written to all the same', async ($, on) => {
  const w = engine(on, { noVersions: true })
  await ask($, undefined, 'make')
  await ask($, undefined, 'ls')
  expect(w.lines()).toHaveLength(2)
})

test('run #68: a spool past its cap is said to be full after one look, not tried again and called a failed write', async ($, on) => {
  const w = engine(on, { keeps: true })
  await ask($, undefined, 'make')
  // As many asks as pass the cap, planted: raising them would take one write each.
  const long = 'T'.repeat(128)
  w.plant(a => ({ ...a, main: Array.from({ length: 8000 }, (_, n) => ({ id: `r3-ask:main:${T0 + n}:${n}`, t: T0 + n, tool: long, key: 'k', cleared: null })) }))
  const before = w.writes()
  const looks = w.looks()
  await ask($, AGENT, 'ls')
  expect(w.writes()).toBe(before)
  expect(w.looks() - looks).toBe(1)
  expect(w.asks()?.spool).toBe('over')
})

test('run #68: the asks the allow-list refuses are counted as they are written', async ($, on) => {
  const w = engine(on, { keeps: true })
  await ask($, undefined, 'make')
  w.plant(a => ({ ...a, main: a.main.map(one => ({ ...one, t: -1 })) }))
  await ask($, AGENT, 'ls')
  expect(w.lines()).toHaveLength(1)
  expect(w.asks()?.unwritten).toBe(1)
})
