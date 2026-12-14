// R3-3 exit (main spec §11.1, D316), the half only the hooks runtime can show: a session with agents from
// before the load shows them, read over `$.fs`; a 4 MiB + 1 file gives `~` and the notice and is never read; a
// link and a FIFO are refused; an agent seen by both sources is counted once. That `catchUp` makes the
// follower's events from the same bytes is `test/catch-up.test.ts`'s. The disk here is planted: `$.fs` and
// `$.env` are answered by hooks, so every read the plugin makes is seen. Run with `claude plugin test plugin`
// after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

import type { AgentLog, Roster, Transcripts } from '../types'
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

type Node = { kind: 'file' | 'dir' | 'other'; isLink?: boolean; text?: string; size?: number; mtimeMs?: number; realPath?: string }
type Disk = Record<string, Node>

const meta = (agentType: string) => ({ kind: 'file' as const, text: JSON.stringify({ agentType, description: 'a task' }) })

function baseDisk(): Disk {
  return {
    '/home/u/.claude/projects': { kind: 'dir' },
    [`${ROOT}/-repo`]: { kind: 'dir' },
    [`${ROOT}/-repo/${SID}`]: { kind: 'dir' },
    [FOLDER]: { kind: 'dir' },
  }
}

const SPAWN = { tool_use_id: 't', prompt: 'p', description: 'd', subagentType: 'code-auditor', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as Parameters<Engine['agent']['spawn']>[0]

const sizeOf = (node: Node) => node.size ?? node.text?.length ?? 0
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'))
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Answers `$.fs` and `$.env` from `disk`, records each file read, and keeps what the plugin writes to `$.state`. */
function engine(on: On, disk: Disk, beforeRead?: (path: string) => Promise<void>) {
  const reads: string[] = []
  const written = new Map<string, unknown>()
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
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'aaaaaaaa01' }))
  on('clock.now', () => ({ value: 1_800_000_000_000 }))
  on('fs.stat', (_, e) => {
    const node = disk[e.path]
    if (node === undefined) throw new Error(`ENOENT: ${e.path}`)
    const realPath = node.realPath ?? e.path
    return { value: { kind: node.kind, size: sizeOf(node), mtimeMs: node.mtimeMs ?? 1, isLink: node.isLink === true, ...(e.resolve ? { realPath } : {}) } }
  })
  on('fs.list', (_, e) => ({
    value: Object.entries(disk)
      .filter(([path]) => parentOf(path) === e.path)
      .map(([path, node]) => ({ name: nameOf(path), kind: node.isLink === true ? 'other' : node.kind, size: node.kind === 'file' ? sizeOf(node) : 0, mtimeMs: node.kind === 'file' ? (node.mtimeMs ?? 1) : 0, isLink: node.isLink === true })),
  }))
  on('fs.read', async (_, e) => {
    if (beforeRead !== undefined) await beforeRead(e.path)
    reads.push(e.path)
    const node = disk[e.path]
    if (node === undefined || node.kind !== 'file' || node.text === undefined) throw new Error(`cannot read ${e.path}`)
    if (sizeOf(node) > CAP) throw new Error('over 4 MiB')
    return { value: node.text }
  })
  return {
    reads,
    roster: () => written.get('roster:') as Roster | undefined,
    caught: () => written.get('transcripts:') as Transcripts | undefined,
    log: (id: string) => written.get(`agent:${id}`) as AgentLog | undefined,
  }
}

const start = ($: Engine) => $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

async function paneText($: Engine): Promise<string[]> {
  const ui = await $.ui.mount({
    plugin: 'agent-pane',
    component: 'Pane',
    requestId: 'agent-pane',
    props: { title: 'Agents', isFocused: false, bodyColumns: 96, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
    surface: 'terminal',
  })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts
}

test('a session with agents from before the load shows them, caught up from their transcripts', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) }
  disk[`${FOLDER}/agent-aaaaaaaa01.meta.json`] = meta('code-optimizer')
  disk[`${FOLDER}/agent-bbbbbbbb02.jsonl`] = { kind: 'file', text: transcript(7) }
  const w = engine(on, disk)

  await start($)

  const caught = w.caught()
  expect(Object.keys(caught?.agents ?? {}).sort()).toEqual(['aaaaaaaa01', 'bbbbbbbb02'])
  expect([caught?.agents['aaaaaaaa01']?.name, caught?.agents['bbbbbbbb02']?.name, caught?.folder, caught?.refused]).toEqual(['code-optimizer', null, FOLDER, 0])
  const facts = foldAll(NO_FACTS, w.log('aaaaaaaa01')?.events ?? []).instances.get('aaaaaaaa01')
  expect([facts?.tokens.output, facts?.tools.count]).toEqual([146, 1])
  expect(w.roster()).toBe(undefined) // Adapter A holds none of them.
  expect(await paneText($)).toEqual(['2 agents in this session.'])
})

test('a 4 MiB + 1 file is never read: its agent is kept as over, and the pane says so', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-cccccccc03.jsonl`] = { kind: 'file', size: CAP + 1 }
  disk[`${FOLDER}/agent-cccccccc03.meta.json`] = meta('security-analyst')
  disk[`${FOLDER}/agent-dddddddd04.jsonl`] = { kind: 'file', text: 'x'.repeat(CAP - 1).concat('\n') } // At the cap: read.
  const w = engine(on, disk)

  await start($)

  expect(w.reads.includes(`${FOLDER}/agent-cccccccc03.jsonl`)).toBe(false)
  expect(w.reads.includes(`${FOLDER}/agent-dddddddd04.jsonl`)).toBe(true)
  expect(w.caught()?.agents['cccccccc03']).toEqual({ name: 'security-analyst', size: CAP + 1, mtimeMs: 1, over: true })
  expect(w.caught()?.agents['dddddddd04']?.over).toBe(false)
  expect(w.log('cccccccc03')?.events).toEqual([])
  const texts = await paneText($)
  expect(texts[0]).toBe('2 agents in this session.')
  expect(texts[1]?.startsWith('~ 1 over 4 MiB, not read here')).toBe(true)
})

test('a link and a FIFO are refused and never read; so is a file that resolves elsewhere', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-eeeeeeee05.jsonl`] = { kind: 'file', isLink: true, text: transcript(1) }
  disk[`${FOLDER}/agent-ffffffff06.jsonl`] = { kind: 'other' } // A FIFO lists as `other`.
  disk[`${FOLDER}/agent-gggggggg07.jsonl`] = { kind: 'file', text: transcript(1), realPath: '/etc/elsewhere.jsonl' } // A hard spelling check.
  disk[`${FOLDER}/agent-hhhhhhhh08.jsonl`] = { kind: 'file', text: transcript(9) } // The control: read.
  const w = engine(on, disk)

  await start($)

  expect(w.reads).toEqual([`${FOLDER}/agent-hhhhhhhh08.jsonl`])
  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['hhhhhhhh08'])
  expect(w.caught()?.refused).toBe(3)
})

test('a session folder that resolves anywhere but its own spelling is not read', async ($, on) => {
  const disk = baseDisk()
  disk[FOLDER] = { kind: 'dir', isLink: true, realPath: '/tmp/planted/subagents' }
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(1) }
  const w = engine(on, disk)

  await start($)

  expect(w.reads).toEqual([])
  expect(w.caught()?.refused).toBe(1)
})

test('an agent Adapter A saw spawn is never read from its file: counted once', async ($, on) => {
  const disk = baseDisk()
  const w = engine(on, disk)
  await start($)
  await $.agent.spawn(SPAWN)
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) }

  await start($) // A reload: the file is there now, and the agent is Adapter A's.

  expect(w.reads).toEqual([])
  expect(w.roster()?.ids).toEqual(['aaaaaaaa01'])
  expect(w.caught()?.agents['aaaaaaaa01']).toBe(undefined)
  expect(await paneText($)).toEqual(['1 agent in this session.'])
})

test('an agent caught up and then seen spawning is Adapter A\'s from the spawn: its transcript events are dropped', async ($, on) => {
  const disk = baseDisk()
  disk[`${FOLDER}/agent-aaaaaaaa01.jsonl`] = { kind: 'file', text: transcript(146) }
  const w = engine(on, disk)
  await start($)
  expect((w.log('aaaaaaaa01')?.events ?? []).some(e => e.type === 'token_delta')).toBe(true)

  await $.agent.spawn(SPAWN)

  expect((w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)).toEqual(['agent_spawned'])
  expect(w.caught()?.agents['aaaaaaaa01']).toBe(undefined)
  expect(await paneText($)).toEqual(['1 agent in this session.'])
})

test('a reload reads a file again only when its size or time moved', async ($, on) => {
  const disk = baseDisk()
  const path = `${FOLDER}/agent-aaaaaaaa01.jsonl`
  disk[path] = { kind: 'file', text: transcript(5), mtimeMs: 10 }
  const w = engine(on, disk)
  await start($)
  await start($)
  expect(w.reads.filter(p => p === path).length).toBe(1)

  disk[path] = { kind: 'file', text: transcript(500), mtimeMs: 20 }
  await start($)

  expect(w.reads.filter(p => p === path).length).toBe(2)
  const facts = foldAll(NO_FACTS, w.log('aaaaaaaa01')?.events ?? []).instances.get('aaaaaaaa01')
  expect(facts?.tokens.output).toBe(500)
})

test('a session whose folder is under another slug (a /cd moved the root) is still found', async ($, on) => {
  const disk: Disk = {
    '/home/u/.claude/projects': { kind: 'dir' },
    [`${ROOT}/-elsewhere`]: { kind: 'dir' },
    [`${ROOT}/-elsewhere/${SID}`]: { kind: 'dir' },
    [`${ROOT}/-elsewhere/${SID}/subagents`]: { kind: 'dir' },
    [`${ROOT}/-elsewhere/${SID}/subagents/agent-aaaaaaaa01.jsonl`]: { kind: 'file', text: transcript(3) },
  }
  const w = engine(on, disk)

  await start($)

  expect(w.caught()?.folder).toBe(`${ROOT}/-elsewhere/${SID}/subagents`)
  expect(Object.keys(w.caught()?.agents ?? {})).toEqual(['aaaaaaaa01'])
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
  const w = engine(on, disk, async at => {
    if (at !== path) return
    reading()
    await held
  })

  const loading = start($)
  await started
  await $.agent.spawn(SPAWN)
  release()
  await loading

  expect(w.reads).toEqual([path]) // Not inert: the file was read.
  expect((w.log('aaaaaaaa01')?.events ?? []).map(e => e.type)).toEqual(['agent_spawned'])
  expect(w.caught()?.agents['aaaaaaaa01']).toBe(undefined)
  expect(w.roster()?.ids).toEqual(['aaaaaaaa01'])
})
