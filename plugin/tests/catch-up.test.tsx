// R3-3 exit (main spec §11.1, D316), the half only the hooks runtime can show: a session with agents from
// before the load shows them, read over `$.fs`; a 4 MiB + 1 file gives the notice and is never read; a link
// and a FIFO are refused; an agent seen by both sources is counted once. That `catchUp` makes the follower's
// events from the same bytes is `test/catch-up.test.ts`'s. The disk here is planted: `$.fs` and `$.env` are
// answered by hooks, so every read the plugin makes is seen. Catch-up runs when the pane is opened and at an
// unheld agent's `turn.complete`, never at `session.start` (run #47). Run with `claude plugin test plugin`
// after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

import type { AgentLog, AgentPage, ReportBody, Roster, Transcripts } from '../types'
import { cells } from '../hooks/core/agent-pane-theme/width.js'
import { foldAll, NO_FACTS } from '../hooks/core/fold.js'

const SID = '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac'
const ROOT = '/home/u/.claude/projects'
const FOLDER = `${ROOT}/-repo/${SID}/subagents`
const CAP = 4 * 1024 * 1024

/** One agent's transcript: its prompt, a message that spent and called a tool, the result. */
function transcript(output: number): string {
  return [
    { type: 'user', uuid: 'u1', timestamp: '2026-11-08T17:27:12.649Z', version: '2.1.316', message: { content: 'go' } },
    {
      type: 'assistant',
      uuid: 'u2',
      timestamp: '2026-11-08T17:27:16.563Z',
      version: '2.1.316',
      message: { id: 'msg_1', usage: { input_tokens: 2, cache_creation_input_tokens: 10, cache_read_input_tokens: 20, output_tokens: output }, content: [{ type: 'tool_use', id: 'toolu_1', name: 'Bash', input: {} }] },
    },
    { type: 'user', uuid: 'u3', timestamp: '2026-11-08T17:27:17.223Z', version: '2.1.316', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_1' }] } },
  ]
    .map(line => JSON.stringify(line))
    .join('\n')
    .concat('\n')
}

/** A planted path. `stat` answers `kind`/`isLink`/`realPath`; `list` answers the same unless `listed` says
 *  otherwise, so a test can make exactly one of the two checks see a link or a non-file. */
type Node = {
  kind: 'file' | 'dir' | 'other'
  isLink?: boolean
  text?: string
  size?: number
  mtimeMs?: number
  realPath?: string
  listed?: { kind: 'file' | 'dir' | 'other'; isLink: boolean }
}
type Disk = Record<string, Node>

const meta = (agentType: string, extra: Record<string, unknown> = {}) => ({ kind: 'file' as const, text: JSON.stringify({ agentType, description: 'a task', ...extra }) })

function baseDisk(root = ROOT): Disk {
  return {
    [root]: { kind: 'dir' },
    [`${root}/-repo`]: { kind: 'dir' },
    [`${root}/-repo/${SID}`]: { kind: 'dir' },
    [`${root}/-repo/${SID}/subagents`]: { kind: 'dir' },
  }
}

/** A stat's size is in bytes, as the engine's is: sized in characters, a check that counts bytes could count anything
 *  on an ASCII fixture and pass (ship run #87, test-architect I-1). */
const bytesOf = (text: string) => new TextEncoder().encode(text).length
const sizeOf = (node: Node) => node.size ?? (node.text === undefined ? 0 : bytesOf(node.text))
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'))
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

type Setup = {
  env?: Record<string, string>
  /** The session id, or null for a `$.session.id()` that refuses. */
  session?: string | null
  root?: string
  cwd?: string
  beforeRead?: (path: string) => Promise<void>
  /** Run once the read has its text, before the plugin looks again: a swap undone after the read. */
  afterRead?: (path: string) => void
  /** Reads and writes of `$.state` to refuse, by `key:id`; asked at each one. A refusal is a `deny`: a test hook
   *  that throws is skipped, and the read beneath it answers. */
  refuseRead?: (name: string) => boolean
  refuseWrite?: (name: string, value: unknown) => boolean
  beforeWrite?: (name: string) => Promise<void>
  refuseToast?: boolean
  /** Paths `$.fs.stat` fails for, with the code. A path not on the disk is ENOENT. */
  statFails?: Record<string, string>
  /** The test has its own clock (`mock.clock`), so `clock.now` is not answered here. */
  noClock?: boolean
}

/** Answers `$.fs` and `$.env` from `disk`, records each file read, and keeps what the plugin writes to `$.state`. */
function engine(on: On, disk: Disk, setup: Setup = {}) {
  const reads: string[] = []
  const toasts: string[] = []
  const logs: string[] = []
  const written = new Map<string, unknown>()
  const env = setup.env ?? { HOME: '/home/u' }
  on('state.get', (_, e, next) => (setup.refuseRead?.(`${e.key}:${e.id ?? ''}`) === true ? { deny: 'state refused' } : next(e)))
  on('state.set', async (_, e, next) => {
    if (setup.beforeWrite !== undefined) await setup.beforeWrite(`${e.key}:${e.id ?? ''}`)
    const value = (e.value as { value: unknown }).value
    if (setup.refuseWrite?.(`${e.key}:${e.id ?? ''}`, value) === true) return { deny: 'state refused' }
    written.set(`${e.key}:${e.id ?? ''}`, value)
    return next(e)
  })
  on('env.get', (_, e) => ({ value: env[e.name] }))
  on('session.id', () => {
    if (setup.session === null) throw new Error('session refused')
    return { value: setup.session ?? SID }
  })
  on('session.root', () => ({ value: setup.root ?? '/repo' }))
  on('session.cwd', () => ({ value: setup.cwd ?? '/repo' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.log', (_, e) => {
    logs.push(`${e.to}: ${e.text}`)
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    if (setup.refuseToast === true) return { deny: 'no screen' }
    toasts.push(e.text ?? '')
    return { value: undefined }
  })
  on('tool.call', () => ({ result: {} }))
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'aaaaaaaa01' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  if (setup.noClock !== true) on('clock.now', () => ({ value: 1_800_000_000_000 }))
  on('fs.stat', (_, e) => {
    const node = disk[e.path]
    const code = setup.statFails?.[e.path] ?? (node === undefined ? 'ENOENT' : undefined)
    if (node === undefined || code !== undefined) return { deny: `stat failed: ${code}` }
    const realPath = node.realPath ?? e.path
    return { value: { kind: node.kind, size: sizeOf(node), mtimeMs: node.mtimeMs ?? 1, isLink: node.isLink === true, ...(e.resolve ? { realPath } : {}) } }
  })
  on('fs.list', (_, e) => ({
    value: Object.entries(disk)
      .filter(([path]) => parentOf(path) === e.path)
      .map(([path, node]) => {
        const listed = node.listed ?? { kind: node.isLink === true ? 'other' : node.kind, isLink: node.isLink === true }
        const file = listed.kind === 'file'
        return { name: nameOf(path), kind: listed.kind, size: file ? sizeOf(node) : 0, mtimeMs: file ? (node.mtimeMs ?? 1) : 0, isLink: listed.isLink }
      }),
  }))
  on('fs.read', async (_, e) => {
    if (setup.beforeRead !== undefined) await setup.beforeRead(e.path)
    reads.push(e.path)
    const node = disk[e.path]
    if (node === undefined || node.kind !== 'file' || node.text === undefined) throw new Error(`cannot read ${e.path}`)
    if (sizeOf(node) > CAP) throw new Error('over 4 MiB')
    const text = node.text
    setup.afterRead?.(e.path)
    return { value: text }
  })
  return {
    reads,
    toasts,
    logs,
    roster: () => written.get('roster:') as Roster | undefined,
    caught: () => written.get('transcripts:') as Transcripts | undefined,
    /** Its pages put back before it. */
    log: (id: string): AgentLog | undefined => {
      const log = written.get(`agent:${id}`) as AgentLog | undefined
      if (log === undefined) return undefined
      const older = Array.from({ length: log.pages ?? 0 }, (_, n) => (written.get(`page:${id}/${n}`) as AgentPage).events)
      return { ...log, events: [...older.flat(), ...log.events] }
    },
    body: (id: string) => written.get(`report:${id}`) as ReportBody | undefined,
  }
}

const SPAWN = { tool_use_id: 't', prompt: 'p', description: 'd', subagentType: 'code-auditor', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as Parameters<Engine['agent']['spawn']>[0]

const start = ($: Engine) => $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
/** `/agent-pane`: opens the pane, and catches up what the pane did not see spawn. */
const open = ($: Engine) => $.command.run({ command: 'agent-pane', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })
const facts = (w: ReturnType<typeof engine>, id: string) => foldAll(NO_FACTS, w.log(id)?.events ?? []).instances.get(id)

/** Every text the pane draws, each row whole: a row is one `Text` of runs, and a Button's label is its own. */
async function paneText($: Engine, bodyColumns = 96): Promise<string[]> {
  const ui = await $.ui.mount({
    plugin: 'agent-pane',
    component: 'Pane',
    requestId: 'agent-pane',
    props: { title: 'Agents', isFocused: false, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
    surface: 'vscode',
  })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}
const says = (texts: readonly string[], words: string) => texts.some(t => t.includes(words))

test('a session with agents from before the load shows them, caught up from their transcripts', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) }
  disk[`${FOLDER}/agent-aaaaaaaa01.meta.json`] = meta('code-optimizer', { finished: true })
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: transcript(7) }
  const w = engine(on, disk)

  await start($)
  expect(w.reads).toEqual([]) // Not at the session's start: it waits on that hook (run #47).
  await open($)

  const caught = w.caught()
  expect(Object.keys(caught?.agents ?? {}).sort()).toEqual(['aaaaaaaa01', 'bbbbbbbb02'])
  expect([caught?.agents['aaaaaaaa01']?.name, caught?.agents['bbbbbbbb02']?.name, caught?.folder, caught?.refused, caught?.unread]).toEqual(['code-optimizer', null, FOLDER, 0, 0])
  const a = facts(w, 'aaaaaaaa01')
  expect([a?.tokens.output, a?.tools.count]).toEqual([146, 1])
  // meta.json's `finished` reaches the events through the plugin, timed by meta.json's mtime (`metaMtimeMs`,
  // 1 ms here): an inferred stop, which `fold` keeps apart from a line's.
  const stop = (id: string) => (w.log(id)?.events ?? []).filter(e => e.type === 'agent_done' && e.source?.inferred === true).map(e => e.t_ms)
  expect([stop('aaaaaaaa01'), stop('bbbbbbbb02')]).toEqual([[1], []])
  expect(w.roster()).toBe(undefined) // Adapter A holds none of them.
  expect(says(await paneText($), '· 2 running · 0 finished')).toBe(true)
})

test('an unheld agent is read again at its turn.complete, and its new spend counts', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  const w = engine(on, disk)
  await open($)
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(5)

  disk[path] = { kind: 'file', text: transcript(500), mtimeMs: 20 }
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })

  expect(w.reads.filter(p => p === path).length).toBe(2)
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(500)
})

test('a 4 MiB + 1 file is never read: its agent is kept as over, and the pane says so in words', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', size: CAP + 1 }
  disk[`${FOLDER}/agent-cccccccc03.meta.json`] = meta('security\u001b[31m-analyst')
  disk[`${FOLDER}/agent-dddddddd04.jsonl`] = { kind: 'file', text: 'x'.repeat(CAP - 1).concat('\n') } // At the cap: read.
  const w = engine(on, disk)

  await open($)

  expect(w.reads.includes(`${FOLDER}/agent-cccccccc03.jsonl`)).toBe(false)
  expect(w.reads.includes(`${FOLDER}/agent-dddddddd04.jsonl`)).toBe(true)
  const over = w.caught()?.agents['cccccccc03']
  expect([over?.size, over?.over]).toEqual([CAP + 1, true])
  // The name is cleaned before it is kept (run #47): no escape survives into `$.state`.
  expect(over?.name?.includes('\u001b')).toBe(false)
  expect(over?.name?.endsWith('-analyst')).toBe(true)
  expect(w.caught()?.agents['dddddddd04']?.over).toBe(false)
  expect(w.log('cccccccc03')?.events).toEqual([])
  expect(says(await paneText($), '⚠ 1 over 4 MiB: agent-pane in a shell reads them')).toBe(true)
})

test('every row the pane draws fits a 28-column body, measured in cells', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', size: CAP + 1 }
  disk[`${FOLDER}/agent-eeeeeeee05.jsonl`] = { kind: 'other' } // refused: a line for it too
  engine(on, disk)
  await open($)

  const narrow = await paneText($, 28)
  expect(narrow.length > 2).toBe(true)
  for (const line of narrow) expect(cells(line) <= 28).toBe(true)
})

test('a link and a FIFO are refused and never read; so is a file that resolves elsewhere', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-eeeeeeee05.jsonl`] = { kind: 'file', isLink: true, text: transcript(1) }
  disk[`${FOLDER}/agent-ffffffff06.jsonl`] = { kind: 'other' } // A FIFO lists as `other`.
  disk[`${FOLDER}/agent-gggggggg07.jsonl`] = { kind: 'file', text: transcript(1), realPath: '/etc/elsewhere.jsonl' }
  disk[`${FOLDER}/agent-hhhhhhhh08.jsonl`] = { kind: 'file', text: transcript(9) } // The control: read.
  const w = engine(on, disk)

  await open($)

  expect(w.reads).toEqual([`${FOLDER}/agent-hhhhhhhh08.jsonl`])
  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['hhhhhhhh08'])
  expect(w.caught()?.refused).toBe(3)
})

test('each refusal holds on its own: a link only stat sees, a non-file only stat sees', async ($, on) => {
  const disk = baseDisk()
  const listedAsFile = { kind: 'file' as const, isLink: false }
  // The listing says a plain file; only `stat`'s isLink can refuse it (its realPath is its own spelling).
  disk[`${FOLDER}/agent-iiiiiiii09.jsonl`] = { kind: 'file', isLink: true, text: transcript(1), listed: listedAsFile }
  // The listing says a plain file; only `stat`'s kind can refuse it.
  disk[`${FOLDER}/agent-jjjjjjjj10.jsonl`] = { kind: 'other', text: transcript(1), listed: listedAsFile }
  const w = engine(on, disk)

  await open($)

  expect(w.reads).toEqual([])
  expect(w.caught()?.refused).toBe(2)
})

test('a session folder that is a link is refused, even when it resolves to its own spelling', async ($, on) => {
  const disk = baseDisk()
  disk[FOLDER] = { kind: 'dir', isLink: true }
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk)

  await open($)

  expect(w.reads).toEqual([])
  expect(w.caught()?.refused).toBe(1)
})

test('a session folder that resolves anywhere but its own spelling is not read', async ($, on) => {
  const disk = baseDisk()
  disk[FOLDER] = { kind: 'dir', realPath: '/tmp/planted/subagents' }
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk)

  await open($)

  expect(w.reads).toEqual([])
  expect(w.caught()?.refused).toBe(1)
})

test('a session id that fails its pattern reads nothing', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk, { session: '../x' })

  await open($)

  expect(w.reads).toEqual([])
  expect(w.caught()).toBe(undefined)
})

test('$CLAUDE_CONFIG_DIR is the store when set, and a linked projects root is read at its resolved path', async ($, on) => {
  const real = '/data/claude/projects'
  const disk = baseDisk(real)
  disk['/cfg/projects'] = { kind: 'dir', isLink: true, realPath: real } // the store itself is a link (D91)
  disk[`${real}/-repo/${SID}/subagents/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(3) }
  disk[`${FOLDER}/agent-zzzzzzzz99.jsonl`] = { kind: 'file', text: transcript(3) } // under HOME: not the store
  const w = engine(on, disk, { env: { HOME: '/home/u', CLAUDE_CONFIG_DIR: '/cfg' } })

  await open($)

  expect(w.reads).toEqual([`${real}/-repo/${SID}/subagents/agent-aaaaaaaa01.jsonl`])
  expect(w.caught()?.folder).toBe(`${real}/-repo/${SID}/subagents`)
})

test('an empty $CLAUDE_CONFIG_DIR is no folder: the home one is read', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(3) }
  const w = engine(on, disk, { env: { HOME: '/home/u', CLAUDE_CONFIG_DIR: '' } })
  await open($)
  expect(w.caught()?.folder).toBe(FOLDER)
})

test('a project entry whose name fails the slug pattern is never searched', async ($, on) => {
  const disk: Disk = { [ROOT]: { kind: 'dir' }, [`${ROOT}/a.b`]: { kind: 'dir' }, [`${ROOT}/a.b/${SID}`]: { kind: 'dir' }, [`${ROOT}/a.b/${SID}/subagents`]: { kind: 'dir' } }
  disk[`${ROOT}/a.b/${SID}/subagents/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(3) }
  const w = engine(on, disk, { root: '/elsewhere', cwd: '/elsewhere' })

  await open($)

  expect(w.reads).toEqual([])
})

test('an agent Adapter A saw spawn is never read from its file: counted once', async ($, on) => {
  const disk = baseDisk()
  const w = engine(on, disk)
  await start($)
  await $.agent.spawn(SPAWN)
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) }

  await open($)

  expect(w.reads).toEqual([])
  expect(w.roster()?.ids).toEqual(['aaaaaaaa01'])
  expect(w.caught()?.agents['aaaaaaaa01']).toBe(undefined)
  expect(says(await paneText($), '· 1 running · 0 finished')).toBe(true)
})

test('ship run #76: an agent read from its transcript while its spawn was unanswered stays its transcript\'s', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(146), mtimeMs: 10 }
  const w = engine(on, disk)
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'aaaaaaaa01' }) // Heard before the answer.
  await open($)

  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'aaaaaaaa01' })

  // Its history stands, and is counted once.
  expect([facts(w, 'aaaaaaaa01')?.tokens.output, facts(w, 'aaaaaaaa01')?.tools.count]).toEqual([146, 1])
  expect(w.caught()?.agents['aaaaaaaa01']?.over).toBe(false)
  expect(w.roster()).toBe(undefined)
  expect(says(await paneText($), '· 1 running · 0 finished')).toBe(true)

  disk[path] = { kind: 'file', text: transcript(500), mtimeMs: 20 }
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(500)
})

test('ship run #76: a transcript whose user lines were renamed says it can\'t be read', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146).replaceAll('"type":"user"', '"type":"user_v2"') }
  const w = engine(on, disk)

  await open($)

  expect(w.caught()?.agents['aaaaaaaa01']?.stopped).toEqual({ lines: 'no user line' })
  expect(says(await paneText($), "can't read transcript lines")).toBe(true)
})

test('ship run #76: past 64 events before its spawn, an agent is left to its transcript', async ($, on) => {
  const w = engine(on, baseDisk())
  for (let n = 0; n < 32; n += 1) await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'aaaaaaaa01' })
  expect([w.log('aaaaaaaa01')?.early?.heard, w.log('aaaaaaaa01')?.early?.events.length]).toEqual([64, 64])
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'aaaaaaaa01' })
  await $.agent.spawn(SPAWN)
  expect([w.log('aaaaaaaa01')?.carry, w.log('aaaaaaaa01')?.events, w.log('aaaaaaaa01')?.early?.events]).toEqual([null, [], []])
  expect(w.roster()).toBe(undefined)
})

const FORKED = [
  { type: 'user', uuid: 'f1', timestamp: '2026-11-08T17:28:00.000Z', version: '2.1.316', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_2' }, { type: 'text', text: '<fork-boilerplate>go' }] } },
  { type: 'assistant', uuid: 'f2', timestamp: '2026-11-08T17:28:01.000Z', version: '2.1.316', attributionAgent: 'fork', message: { id: 'msg_f', usage: { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 20 }, content: [{ type: 'text', text: 'y' }] } },
].map(line => JSON.stringify(line)).join('\n').concat('\n')

test('ship run #77: a fork whose meta.json can\'t be read is not counted with its parent\'s tokens, and it is said', async ($, on) => {
  const whole = JSON.stringify({ agentType: 'fork', isFork: true })
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) + FORKED }
  disk[`${FOLDER}/agent-aaaaaaaa01.meta.json`] = { kind: 'file', text: whole.slice(0, 12) }
  const w = engine(on, disk)
  await open($)
  expect([facts(w, 'aaaaaaaa01')?.tokens.output, facts(w, 'aaaaaaaa01')?.tools.count]).toEqual([20, 0])
  expect(w.caught()?.agents['aaaaaaaa01']?.stopped).toEqual({ names: 'meta.json shape' })
  expect(says(await paneText($), "can't read")).toBe(true)
})

test('ship run #77: a pass that read an older file never replaces a newer read', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  const told = `${FOLDER}/agent-aaaaaaaa01.meta.json`
  disk[path] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  disk[told] = meta('code-auditor')
  let release = () => {}
  let reached = () => {}
  const held = new Promise<void>(done => { release = done })
  const waiting = new Promise<void>(done => { reached = done })
  let first = true
  const w = engine(on, disk, {
    beforeRead: async at => {
      if (at !== told || !first) return
      first = false
      reached()
      await held // The first pass has read the transcript, and stops here.
    },
  })
  const slow = open($)
  await waiting
  disk[path] = { kind: 'file', text: transcript(905), mtimeMs: 20 }
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(905)
  release()
  await slow
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(905)
  expect(w.caught()?.agents['aaaaaaaa01']?.mtimeMs).toBe(20)
})

test('ship run #77: a transcript that grows past 4 MiB as it is read is over, not refused', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(5) }
  const w = engine(on, disk, { beforeRead: async at => { if (at === path) disk[path] = { kind: 'file', text: transcript(5), size: CAP + 1 } } })
  await open($)
  expect([w.caught()?.agents['aaaaaaaa01']?.over, w.caught()?.refused]).toEqual([true, 0])
})

test('ship run #77: a resume whose state can\'t be read is not taken for a new spawn', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) }
  let refusals = 8 // Every try of the first read, and none after.
  const w = engine(on, disk, { refuseRead: name => name === 'agent:aaaaaaaa01' && refusals-- > 0 })
  await $.agent.spawn({ ...SPAWN, resume: { agentId: 'aaaaaaaa01' } })
  expect(refusals < 0).toBe(true)
  expect([facts(w, 'aaaaaaaa01')?.tokens.output, w.roster()?.ids ?? []]).toEqual([146, []])
})

test('ship run #77: a body kept late by an older pass never replaces a newer one', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  let release = () => {}
  let reached = () => {}
  const held = new Promise<void>(done => { release = done })
  const waiting = new Promise<void>(done => { reached = done })
  let first = true
  const w = engine(on, disk, {
    beforeWrite: async name => {
      if (name !== 'report:aaaaaaaa01' || !first) return
      first = false
      reached()
      await held // The first pass has kept its events, and stops at its body.
    },
  })
  const slow = open($)
  await waiting
  disk[path] = { kind: 'file', text: transcript(905), mtimeMs: 20 }
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })
  release()
  await slow
  expect([w.log('aaaaaaaa01')?.read?.mtimeMs, w.body('aaaaaaaa01')?.read?.mtimeMs]).toEqual([20, 20])
})

test('ship run #75: an agent resumed keeps what its transcript showed, and is read again', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(146), mtimeMs: 10 }
  const w = engine(on, disk)
  await open($)

  await $.agent.spawn({ ...SPAWN, resume: { agentId: 'aaaaaaaa01' } })

  expect([facts(w, 'aaaaaaaa01')?.tokens.output, facts(w, 'aaaaaaaa01')?.tools.count]).toEqual([146, 1])
  expect(w.roster()).toBe(undefined)
  disk[path] = { kind: 'file', text: transcript(500), mtimeMs: 20 }
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T2', agentId: 'aaaaaaaa01', reason: 'answer' })
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(500)
})

test('ship run #75: an agent of the pane\'s own keeps its events when it is resumed', async ($, on) => {
  const w = engine(on, baseDisk())
  await $.agent.spawn(SPAWN)
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'aaaaaaaa01' })
  const before = (w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)
  expect(before).toEqual(['agent_spawned', 'tool_call', 'tool_call'])

  await $.agent.spawn({ ...SPAWN, resume: { agentId: 'aaaaaaaa01' } })

  expect((w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)).toEqual(before)
})

test('ship run #75: a transcript line that can\'t be read, and a renamed counter, are said', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) + '{"broken\n' }
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: transcript(7).replaceAll('output_tokens', 'tokens_out') }
  const w = engine(on, disk)

  await open($)

  expect([w.caught()?.agents['aaaaaaaa01']?.skipped, w.caught()?.agents['bbbbbbbb02']?.skipped]).toEqual([1, 0])
  expect(Object.keys(w.caught()?.agents['bbbbbbbb02']?.stopped ?? {})).toEqual(['tokens'])
  expect(says(await paneText($), "can't read token counts")).toBe(true)
})

test('ship run #75: a state write is made eight times, and the eighth can still land', async ($, on) => {
  let left = 7
  let made = 0
  const w = engine(on, baseDisk(), {
    refuseWrite: name => {
      if (name !== 'agent:aaaaaaaa01') return false
      made += 1
      return made <= left
    },
  })
  await $.agent.spawn(SPAWN)
  expect([made, w.log('aaaaaaaa01')?.events.length, w.roster()?.faults]).toEqual([8, 1, 0])

  made = 0
  left = 8
  await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'aaaaaaaa01' })
  expect(w.roster()?.faults).toBe(1) // The start gave up at eight; the end landed.
  expect(w.log('aaaaaaaa01')?.events.length).toBe(2)
})

test('a file is read again when its size moves, or its time moves; not when neither does', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  const reads = () => w.reads.filter(p => p === path).length
  disk[path] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  const w = engine(on, disk)
  await open($)
  await open($)
  expect(reads()).toBe(1)

  disk[path] = { kind: 'file', text: transcript(6), mtimeMs: 10 } // the same size, a new time
  disk[path] = { ...disk[path], mtimeMs: 20 }
  await open($)
  expect(reads()).toBe(2)

  disk[path] = { kind: 'file', text: transcript(500), mtimeMs: 20 } // a new size, the same time
  await open($)
  expect(reads()).toBe(3)
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(500)
})

test('a pass reads at most 64 files, newest first; the rest are counted and read by the next pass', async ($, on) => {
  const disk = baseDisk()
  for (let n = 0; n < 70; n += 1) {
    const id = `agent${String(n).padStart(4, '0')}x`
    disk[`${FOLDER}/agent-${id}.jsonl`] = { kind: 'file', text: transcript(1), mtimeMs: 1000 + n }
  }
  const w = engine(on, disk)

  await open($)

  expect(w.reads.length).toBe(64)
  // Newest first: the six oldest wait.
  expect(w.reads.some(p => p.includes('agent0005x'))).toBe(false)
  expect(w.reads.some(p => p.includes('agent0069x'))).toBe(true)
  expect(w.caught()?.unread).toBe(6)
  expect(says(await paneText($), '⚠ 6 transcripts not read yet')).toBe(true)

  await open($)

  expect(w.reads.length).toBe(70)
  expect(w.caught()?.unread).toBe(0)
  expect(Object.keys(w.caught()?.agents ?? {}).length).toBe(70)
})

test('a pass reads at most 32 MiB of transcript', async ($, on) => {
  const disk = baseDisk()
  const big = 'x'.repeat(CAP - 1).concat('\n')
  for (let n = 0; n < 9; n += 1) disk[`${FOLDER}/agent-big${n}xxxxx.jsonl`] = { kind: 'file', text: big, mtimeMs: 100 + n }
  const w = engine(on, disk)

  await open($)

  expect(w.reads.length).toBe(8)
  expect(w.caught()?.unread).toBe(1)
})

test('the root and cwd are tried before a folder a listing found earlier', async ($, on) => {
  const disk = baseDisk()
  const other = `${ROOT}/-planted/${SID}/subagents`
  disk[`${ROOT}/-planted`] = { kind: 'dir' }
  disk[`${ROOT}/-planted/${SID}`] = { kind: 'dir' }
  disk[other] = { kind: 'dir' }
  disk[`${other}/agent-pppppppp01.jsonl`] = { kind: 'file', text: transcript(1) }
  // The session's own folder has no subagents yet, so the listing finds the planted one first.
  delete disk[FOLDER]
  const w = engine(on, disk)
  await open($)
  expect(w.caught()?.folder).toBe(other)

  disk[FOLDER] = { kind: 'dir' }
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(1) }
  await open($)

  expect(w.caught()?.folder).toBe(FOLDER)
})

test('an agent that spawns while its file is being read stays Adapter A\'s: the read is dropped', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(146) }
  // The read is held open while the agent spawns, so the spawn lands between the catch-up's read and its write.
  // (A test's own hooks cannot call `$`: the spawn comes from the test body.)
  let reading = (): void => {}
  const started = new Promise<void>(resolve => (reading = resolve))
  let release = (): void => {}
  const held = new Promise<void>(resolve => (release = resolve))
  const w = engine(on, disk, {
    beforeRead: async at => {
      if (at !== path) return
      reading()
      await held
    },
  })

  const opening = open($)
  await started
  await $.agent.spawn(SPAWN)
  release()
  await opening

  expect(w.reads).toEqual([path]) // Not inert: the file was read.
  expect((w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)).toEqual(['agent_spawned'])
  expect(w.caught()?.agents['aaaaaaaa01']).toBe(undefined)
  expect(w.roster()?.ids).toEqual(['aaaaaaaa01'])
})

test('the pane says what it counted and could not show: faults', async ($, on) => {
  const disk = baseDisk()
  engine(on, disk, { session: null })

  await open($) // the catch-up faults on the session id, and is counted

  expect(says(await paneText($), '⚠ 1 event not recorded')).toBe(true)
})

/** Refuses the next `times` reads of `name` in `$.state`. */
function refusing(name: string) {
  const refused = { times: 0, refuseRead: (asked: string) => asked === name && refused.times > 0 && refused.times-- > 0 }
  return refused
}

test('ship run #72: an agent\'s end and report are kept when the first read of its log at its end is refused', async ($, on) => {
  const refused = refusing('agent:aaaaaaaa01')
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)

  refused.times = 1
  await $.turn.complete({ answer: 'All sound.', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })

  expect(refused.times).toBe(0) // The control: the read was refused.
  expect((w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)).toEqual(['agent_spawned', 'agent_done', 'report_ready'])
})

test('ship run #72: an unheld agent is still caught up when the read of its log at its end is refused', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(5) }
  const refused = refusing('agent:aaaaaaaa01')
  refused.times = 1
  const w = engine(on, disk, refused)

  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })

  expect(refused.times).toBe(0)
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(5)
  expect((w.log('aaaaaaaa01')?.events ?? []).some(e => e.type === 'report_ready')).toBe(false)
})

test('ship run #72: an agent whose log cannot be read is said, never left out in silence', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(5) }
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: transcript(7) }
  const refused = refusing('agent:aaaaaaaa01')
  engine(on, disk, refused)
  await open($)
  expect(says(await paneText($), 'could not be read')).toBe(false) // The control.

  refused.times = Infinity
  expect(says(await paneText($), '⚠ 1 agent could not be read')).toBe(true)
})

test('ship run #72: a file that is there and cannot be looked at is refused by count; a missing one is not', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(5) }
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: transcript(7) }
  disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', text: transcript(9) }
  const w = engine(on, disk, { statFails: { [`${FOLDER}/agent-aaaaaaaa01.jsonl`]: 'EACCES', [`${FOLDER}/agent-bbbbbbbb02.jsonl`]: 'ENOENT' } })
  await open($)

  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['cccccccc03'])
  expect(w.caught()?.refused).toBe(1)
})

test('ship run #72: a session folder that cannot be looked at is refused by count, and a projects root is a fault', async ($, on) => {
  const setup: Setup = { statFails: { [FOLDER]: 'EIO' } }
  const w = engine(on, baseDisk(), setup)
  await open($)
  expect([w.caught()?.refused, w.roster()?.faults]).toEqual([1, undefined])
  setup.statFails = { [ROOT]: 'EIO' }
  await open($)
  expect(w.roster()?.faults).toBe(1)
})

test('ship run #72: a pass that fails partway lists the agents it read, and counts the rest unread', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(5), mtimeMs: 30 }
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: transcript(7), mtimeMs: 20 }
  disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', text: transcript(9), mtimeMs: 10 }
  const w = engine(on, disk, { refuseWrite: name => name === 'agent:bbbbbbbb02' })
  await open($)

  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['aaaaaaaa01'])
  expect([w.caught()?.unread, w.roster()?.faults]).toEqual([2, 1])
})

test('ship run #72: a usage short of a counter is not read at all', async ($, on) => {
  const w = engine(on, baseDisk())
  await $.agent.spawn(SPAWN)
  const spent = () => (w.log('aaaaaaaa01')?.events ?? []).filter(e => e.type === 'token_delta').length
  const end = (turnId: string, usage: unknown) => $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId, agentId: 'aaaaaaaa01', reason: 'answer', usage } as Parameters<Engine['turn']['complete']>[0])

  await end('T1', { input_tokens: 3 })
  expect(spent()).toBe(0)
  await end('T2', { input_tokens: 3, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })
  expect(spent()).toBe(1) // The control: a whole one is.
})

/** Refuses the writes `which` picks, `times` of them. */
function refusingWrites(times: number, which: (name: string, value: unknown) => boolean) {
  const refused = { times, refuseWrite: (name: string, value: unknown) => refused.times > 0 && which(name, value) && refused.times-- > 0 }
  return refused
}
const end = ($: Engine, answer: string, turnId = 'T1') => $.turn.complete({ answer, durationMs: 1, isAborted: false, turnId, agentId: 'aaaaaaaa01', reason: 'answer' })
/** The pane's rows with its one agent open: `press` opens it, and it stays open. */
async function openedText($: Engine, press = false): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'agent-pane', component: 'Pane', requestId: 'agent-pane', props: { title: 'Agents', isFocused: false, bodyColumns: 96, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, surface: 'terminal' })
  if (press) await ui.press({ key: 'open' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}
const kinds = (w: ReturnType<typeof engine>) => (w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)

test('ship run #73: one refused write costs nothing: the call is made again', async ($, on) => {
  const refused = refusingWrites(1, name => name === 'agent:aaaaaaaa01')
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  refused.times = 1
  await end($, 'All sound.')
  expect(refused.times).toBe(0) // The control: both were refused once.
  expect(kinds(w)).toEqual(['agent_spawned', 'agent_done', 'report_ready'])
  expect(w.roster()?.faults).toBe(0)
})

test('ship run #73: an agent whose spawn could not be kept is its transcript\'s, never listed and empty', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(5) }
  const refused = refusingWrites(Infinity, name => name === 'agent:aaaaaaaa01')
  const w = engine(on, disk, refused)
  await $.agent.spawn(SPAWN)
  expect([w.log('aaaaaaaa01'), w.roster()?.ids, w.roster()?.faults]).toEqual([undefined, [], 1])

  refused.times = 0
  await open($)
  expect(facts(w, 'aaaaaaaa01')?.tokens.output).toBe(5)
  expect(says(await paneText($), 'no subagents yet')).toBe(false)
})

test('ship run #73: an agent kept but not listed is listed by its next event', async ($, on) => {
  const refused = refusingWrites(Infinity, (name, value) => name === 'roster:' && (value as Roster).ids.length > 0)
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  expect(w.roster()?.ids).toEqual([])
  refused.times = 0
  await end($, 'All sound.')
  expect(w.roster()?.ids).toEqual(['aaaaaaaa01'])
})

test('ship run #73: an end that cannot be kept leaves no report without it, and is counted', async ($, on) => {
  const refused = refusingWrites(Infinity, (name, value) => name === 'agent:aaaaaaaa01' && (value as AgentLog).events.some(e => e.type === 'agent_done'))
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  await end($, 'All sound.')
  expect(kinds(w)).toEqual(['agent_spawned'])
  expect(says(await paneText($), '1 event not recorded')).toBe(true)
})

test('ship run #73: a report whose text could not be kept says so, never an earlier one or none', async ($, on) => {
  const refused = refusingWrites(0, name => name === 'report:aaaaaaaa01')
  engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  refused.times = Infinity
  await end($, 'The first report.')
  const none = await openedText($, true)
  expect([says(none, 'the report could not be read'), says(none, 'no report text')]).toEqual([true, false])

  refused.times = 0
  await end($, 'The second report.', 'T2')
  expect(says(await openedText($), 'The second report.')).toBe(true) // The control.
  refused.times = Infinity
  await end($, 'The third report.', 'T3')
  const stale = await openedText($)
  expect([says(stale, 'the report could not be read'), says(stale, 'The second report.')]).toEqual([true, false])
})

test('ship run #73: an end whose first question stays refused is kept with its report', async ($, on) => {
  const refused = refusing('agent:aaaaaaaa01')
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  refused.times = 8 // Every try of the first question.
  await end($, 'All sound.')
  expect(refused.times).toBe(0)
  expect(kinds(w)).toEqual(['agent_spawned', 'agent_done', 'report_ready'])
})

test('ship run #74: a state call refused again and again is made at once at first, then after a growing wait', async ($, on) => {
  const waits: number[] = []
  on('clock.sleep', (_, e) => {
    waits.push(e.ms)
    return { value: undefined }
  })
  const refused = refusingWrites(3, name => name === 'agent:aaaaaaaa01')
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  expect([kinds(w), waits]).toEqual([['agent_spawned'], []])
  refused.times = 6
  await end($, 'All sound.')
  expect([kinds(w), waits]).toEqual([['agent_spawned', 'agent_done', 'report_ready'], [2, 4, 8]])
})

test('ship run #73: a burst of parallel calls by one agent loses none', { timeoutMs: 60_000 }, async ($, on) => {
  const w = engine(on, baseDisk())
  await $.agent.spawn(SPAWN)
  await Promise.all(Array.from({ length: 70 }, (_, n) => $.tool.call({ tool: 'Read', file_path: `/repo/${n}`, agentId: 'aaaaaaaa01', tool_use_id: `c${n}` } as unknown as Parameters<Engine['tool']['call']>[0])))
  const phases = (w.log('aaaaaaaa01')?.events ?? []).filter(e => e.type === 'tool_call').map(e => (e.data as Record<string, unknown>)['phase'])
  expect([phases.filter(p => p === 'start').length, phases.filter(p => p === 'end').length, w.roster()?.faults]).toEqual([70, 70, 0])
  // More events than a page holds: the pane draws them all (ship run #80).
  expect(w.log('aaaaaaaa01')?.pages).toBe(1)
  expect(says(await paneText($), '70 tools')).toBe(true)
})

test('ship run #73: when not even the count can be kept, it is said by the prompt', async ($, on) => {
  const refused = refusingWrites(Infinity, () => true)
  const w = engine(on, baseDisk(), refused)
  await $.agent.spawn(SPAWN)
  expect(w.toasts).toEqual(['agent-pane could not record an event: its pane may be out of date'])
})

test('ship run #73: a caught-up agent whose meta.json alone tells its end is read again', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  disk[`${FOLDER}/agent-aaaaaaaa01.meta.json`] = { ...meta('code-auditor'), mtimeMs: 10 }
  const w = engine(on, disk)
  await open($)
  expect(kinds(w).includes('agent_done')).toBe(false)
  const read = w.reads.length
  await open($)
  expect(w.reads.length).toBe(read) // The control: nothing changed, nothing read.
  disk[`${FOLDER}/agent-aaaaaaaa01.meta.json`] = { ...meta('code-auditor', { finished: true }), mtimeMs: Date.parse('2027-01-01T00:00:00Z') }
  await open($)
  expect(kinds(w).includes('agent_done')).toBe(true)
})

test('ship run #78: of two passes over one transcript, the one that saw the older meta.json never wins', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  const told = `${FOLDER}/agent-aaaaaaaa01.meta.json`
  disk[path] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  disk[told] = { ...meta('code-auditor'), mtimeMs: 1 }
  let release = () => {}
  let reached = () => {}
  const held = new Promise<void>(done => { release = done })
  const waiting = new Promise<void>(done => { reached = done })
  let first = true
  const w = engine(on, disk, {
    beforeRead: async at => {
      if (at !== path || !first) return
      first = false
      reached()
      await held
    },
  })
  const slow = open($)
  await waiting
  disk[told] = { ...meta('code-auditor', { finished: true }), mtimeMs: 2 }
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 'T1', agentId: 'aaaaaaaa01', reason: 'answer' })
  expect(w.caught()?.agents['aaaaaaaa01']?.metaMs).toBe(2)
  release()
  await slow
  expect([w.caught()?.agents['aaaaaaaa01']?.metaMs, w.log('aaaaaaaa01')?.read?.metaMs]).toEqual([2, 2])
})

test('ship run #78: blocks a transcript lost are counted against its agent', async ($, on) => {
  const disk = baseDisk()
  const bad = { type: 'assistant', uuid: 'x9', timestamp: '2026-11-08T17:27:20.000Z', version: '2.1.316', message: { id: 'msg_9', content: [{ type: 'tool_use', id: '', name: 'Bash', input: {} }] } }
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: `${transcript(5)}${JSON.stringify(bad)}\n` }
  const w = engine(on, disk)
  await open($)
  expect(w.caught()?.agents['aaaaaaaa01']?.lost).toBe(1)
})

test('ship run #78: a lost event is in the debug log, whether or not the prompt could say it', async ($, on) => {
  const setup: Setup = { refuseWrite: () => true, refuseToast: true }
  const w = engine(on, baseDisk(), setup)
  const said = 'agent-pane could not record an event: its pane may be out of date'
  await $.agent.spawn(SPAWN)
  expect([w.toasts, w.logs]).toEqual([[], [`debug: ${said}`]])
  setup.refuseToast = false
  await $.agent.spawn(SPAWN)
  expect([w.toasts, w.logs.length]).toEqual([[said], 2])
})

test('ship run #79: with no home set the pane says something was not recorded', async ($, on) => {
  const w = engine(on, {}, { env: {} })
  await open($)
  expect(w.roster()?.faults).toBe(1)
})

test('ship run #79: a store that is not there yet is no fault', async ($, on) => {
  const w = engine(on, {}, { env: { HOME: '/home/u' } })
  await open($)
  expect(w.roster()?.faults ?? 0).toBe(0)
})

test('ship run #80: a transcript whose events are too many to hold is drawn as one too large to read, and older ones are read', { timeoutMs: 60_000 }, async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: manyCalls(), mtimeMs: 50 }
  disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', text: transcript(7), mtimeMs: 10 }
  const w = engine(on, disk)
  await open($)
  expect(Object.entries(w.caught()?.agents ?? {}).map(([id, c]) => [id, c.over]).sort()).toEqual([['bbbbbbbb02', true], ['cccccccc03', false]])
  expect([w.caught()?.unread, w.roster()?.faults ?? 0]).toEqual([0, 0])
  expect(says(await paneText($), 'over 4 MiB')).toBe(true)
})

/** Short calls to just under the read cap: their events come to more text than the file. */
function manyCalls(): string {
  const at = { timestamp: '2026-11-08T17:27:16.000Z', version: '2.1.316' }
  const lines = [JSON.stringify({ type: 'user', uuid: 'u', ...at, message: { content: 'go' } })]
  for (let i = 1, size = 0; size < 4 * 1024 * 1024 - 3000; i += 1) {
    const usage = { input_tokens: 1, cache_creation_input_tokens: 1, cache_read_input_tokens: 1, output_tokens: 1 }
    lines.push(
      JSON.stringify({ type: 'assistant', uuid: `a${i}`, ...at, message: { id: `msg_${i}`, usage, content: [{ type: 'tool_use', id: `toolu_${i}`, name: 'Read', input: { file_path: `/repo/f${i}` } }] } }),
      JSON.stringify({ type: 'user', uuid: `r${i}`, ...at, message: { content: [{ type: 'tool_result', tool_use_id: `toolu_${i}` }] } }),
    )
    size += (lines.at(-1)?.length ?? 0) + (lines.at(-2)?.length ?? 0) + 2
  }
  return `${lines.join('\n')}\n`
}

for (const [name, age, want] of [['lately written', 60_000, 6], ['untouched for over an hour', 2 * 3_600_000, 0]] as const) {
  test(`ship run #85: an over-size agent ${name} is drawn again ${want} times a minute`, async ($, on) => {
    const now = 1_800_000_000_000
    const clock = mock.clock(on, { now })
    let ticks = 0
    const disk = baseDisk()
    disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', size: CAP + 1, mtimeMs: now - age }
    const w = engine(on, disk, { noClock: true, beforeWrite: async n => { if (n.startsWith('tick:')) ticks += 1 } })
    await start($)
    await open($)
    expect(w.caught()?.agents['cccccccc03']?.over).toBe(true)
    await clock.advance(60_000)
    expect(ticks).toBe(want)
  })
}

// Ship run #85, F-4: the stat and the read are separate calls, so the file is looked at again after the read.
test('a link left in place for the read is refused, and so is a file of another size swapped in and back', async ($, on) => {
  const disk = baseDisk()
  const linked = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  const swapped = `${FOLDER}/agent-bbbbbbbb02.jsonl`
  const grown = `${FOLDER}/agent-cccccccc03.jsonl`
  disk[linked] = { kind: 'file', text: transcript(1) }
  disk[swapped] = { kind: 'file', text: transcript(1) }
  disk[grown] = { kind: 'file', text: transcript(1) }
  const kept: Record<string, Node> = {}
  const w = engine(on, disk, {
    beforeRead: async at => {
      kept[at] = disk[at] as Node
      if (at === linked) disk[at] = { kind: 'file', text: transcript(777), realPath: '/etc/planted.jsonl' } // A link above it: isLink is false.
      if (at === swapped) disk[at] = { kind: 'file', text: transcript(777777) }
      if (at === grown) disk[at] = { kind: 'file', text: `${transcript(1)}${transcript(2)}` } // The control: appended.
    },
    afterRead: at => {
      if (at === swapped) disk[at] = kept[at] as Node
    },
  })

  await open($)

  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['cccccccc03'])
  expect(w.caught()?.refused).toBe(2)
})

// Ship run #87 (test-architect I-5): the kind is looked at again after the read, not only the spelling and size.
test('a file that is no longer a regular file after the read is refused, with its size and spelling unchanged', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk, {
    afterRead: at => {
      if (at === path) disk[at] = { kind: 'other', text: transcript(1) } // Same bytes, same spelling, not a file (a FIFO).
    },
  })

  await open($)

  expect(Object.keys(w.caught()?.agents ?? {})).toEqual([])
  expect(w.caught()?.refused).toBe(1)
})

test('ship run #89 O-2: an agent whose id is an Object.prototype name is listed like any other', async ($, on) => {
  // The pass keys plain objects by agent id. In Node, `caught['__proto__'] = v` sets the prototype and makes no
  // entry, which is what run #89 read. The engine runs hooks with `Object.prototype` frozen, and there the
  // assignment makes an own property (probed 2026-12-30: keys ["__proto__","constructor"]), so both agents are
  // listed, and the old code passed this test. The pass and its merge now key by objects with no prototype, so the
  // ids are listed whatever the engine does; this test cannot tell the two apart here, and holds the outcome.
  const disk = baseDisk()
  for (const id of ['__proto__', 'constructor', 'aaaaaaaa01']) disk[`${FOLDER}/agent-${id}.jsonl`] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk)

  await open($)

  const agents = w.caught()?.agents ?? {}
  expect(Object.keys(agents).sort()).toEqual(['__proto__', 'aaaaaaaa01', 'constructor'])
  expect(Object.hasOwn(agents, '__proto__') && Object.hasOwn(agents, 'constructor')).toBe(true)
})

test('the size check counts bytes: a non-ASCII transcript is read, and one appended to after the read is kept', async ($, on) => {
  const disk = baseDisk()
  const wide = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  const growing = `${FOLDER}/agent-bbbbbbbb02.jsonl`
  disk[wide] = { kind: 'file', text: transcript(1).replace('"go"', '"gé 日本 — go"') }
  disk[growing] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk, {
    afterRead: at => {
      if (at === growing) disk[at] = { kind: 'file', text: `${transcript(1)}${transcript(2)}` } // The live case: it grew after the read.
    },
  })

  await open($)

  expect(Object.keys(w.caught()?.agents ?? {}).sort()).toEqual(['aaaaaaaa01', 'bbbbbbbb02'])
  expect(w.caught()?.refused).toBe(0)
})

test('text holding U+FFFD skips the size check: bytes that are not UTF-8 read as more than the file holds', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  const text = transcript(1).replace('"go"', '"g\uFFFD go"')
  disk[path] = { kind: 'file', text, size: bytesOf(text) - 2 } // One byte on disk read as three.
  const w = engine(on, disk)

  await open($)

  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['aaaaaaaa01'])
  expect(w.caught()?.refused).toBe(0)
})
