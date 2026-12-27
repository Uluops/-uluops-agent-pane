// R3-1 exit (main spec §11.1): the pane opens, on every surface, drawn through the copied core; and the
// whole core loads in the hooks runtime (no Node, no DOM), which importing `frame.js` shows, since that
// evaluates every module of its closure. R3-4, the half only the hooks runtime can show: the frame drawn as
// rows of runs fits the body on every surface; the Buttons and `ui.scroll` move the view through `pressOn`
// (D321). That the rows equal R1's canvas cell by cell is `test/pane-r3.test.ts`'s. Run with
// `claude plugin test plugin` after `npm run build:plugin`.
import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

import { cells } from '../hooks/core/agent-pane-theme/width.js'
import { frame } from '../hooks/core/frame.js'

const pane = (bodyColumns: number, bodyRows = 20) =>
  ({
    plugin: 'agent-pane',
    component: 'Pane',
    requestId: 'agent-pane',
    props: {
      title: 'Agents',
      isFocused: false,
      bodyColumns,
      placement: 'dock',
      scroll: { offset: 0, bodyRows },
      view: {},
    },
  }) as const

test('the core copy loads in the hooks runtime', () => {
  expect(typeof frame).toBe('function')
})

test('/agent-pane opens the pane', async ($, on) => {
  const opened: string[] = []
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ran = await $.command.run({
    command: 'agent-pane',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  })

  expect(opened).toEqual(['agent-pane'])
  expect(ran.text).toBe('agent-pane opened.')
})

/** The engine beneath the plugin: each spawn answers with the next id; no transcript store. */
function engine(on: On): void {
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `agent${(n += 1)}` }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: '5ce5fcb2-638e-4f47-8eee-b3a31d44f8ac' }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/u' : undefined }))
  on('fs.stat', () => ({ deny: 'stat failed: ENOENT' }))
  on('clock.now', () => ({ value: 1_800_000_000_000 }))
  on('command.register', () => ({ value: { command: 'agent-pane' } }))
}

const spawn = ($: Engine, description: string) =>
  $.agent.spawn({ tool_use_id: `t-${description}`, prompt: description, description, subagentType: 'code-auditor', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm', background: true, fork: false } as Parameters<Engine['agent']['spawn']>[0])

test('the pane fits its body on every surface, down to 28 columns, with its keys as Buttons (R3-0, D321)', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await spawn($, 'Audit the fold')
  await spawn($, 'Trace the gate')
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const cols of [96, 32, 28]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
      expect(texts.some(t => t.includes('2 running'))).toBe(true)
      for (const t of texts) expect(cells(t) <= cols).toBe(true)
      const keys = (await ui.findAll({ type: 'Button' })).map(b => b.key)
      expect(keys.slice(0, 3)).toEqual(['open', 'next', 'prev'])
      await ui.unmount()
    }
  }
})

test('no viewport yet: nothing is drawn, and the pane draws once one comes (isPlaced false is never final)', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const none = await $.ui.mount({ ...pane(0, 0), surface: 'terminal' })
  expect(await none.findAll({ type: 'Text' })).toEqual([])
  await none.unmount()
  const some = await $.ui.mount({ ...pane(40, 10), surface: 'terminal' })
  expect((await some.findAll({ type: 'Text' })).length > 0).toBe(true)
  await some.unmount()
})

test('n moves the cursor and o opens the agent under it, as R1 folds the arrows and Enter (D321)', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  for (const task of ['Audit the fold', 'Trace the gate', 'Read the spool', 'Check the pins', 'Walk the closure']) await spawn($, task)
  // 28 columns and a short body: the agents are rows, and the cursor's row starts `▸`.
  const ui = await $.ui.mount({ ...pane(28, 9), surface: 'terminal' })
  const cursorRow = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).find(t => t.startsWith('▸')) ?? ''
  const first = await cursorRow()
  expect(first).not.toBe('')
  await ui.press({ key: 'next' })
  const second = await cursorRow()
  expect(second).not.toBe(first)
  await ui.press({ key: 'open' })
  // Open: the Button row offers close, not open.
  expect((await ui.findAll({ type: 'Button' })).map(b => b.key)[0]).toBe('close')
  await ui.press({ key: 'close' })
  expect((await ui.findAll({ type: 'Button' })).map(b => b.key)[0]).toBe('open')
  await ui.unmount()
})

test('a scroll is taken by the hook and moves the open pane, never the engine\'s window (D321)', async ($, on) => {
  engine(on)
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.offset)
    return {}
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await spawn($, 'Audit the fold') // a lone agent: its pane is open, and scrolls
  const ui = await $.ui.mount({ ...pane(60, 8), surface: 'terminal' })
  // The tree's rows, as the engine counts them: one per child of the pane's column (a row, the Buttons, padding).
  const treeRows = async () => {
    const kids = ((await ui.drawn()) as { children?: unknown }).children
    return Array.isArray(kids) ? kids.length : 0
  }
  const contentRows = await treeRows()
  // Padded below the window by the open pane's scroll room: more rows than the body.
  expect(contentRows > 8).toBe(true)
  const before = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  // The person's PgDn over the body: a page of the window's rows.
  await $.ui.scroll({ component: 'Pane', requestId: 'agent-pane', offset: 8, by: 8, bodyRows: 8, contentRows, origin: { kind: 'person' } })
  const after = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(after).not.toEqual(before)
  // A second PgDn past the end changes nothing more, and the room is now 0 to go: the clamp held (D82).
  await $.ui.scroll({ component: 'Pane', requestId: 'agent-pane', offset: 8, by: 100, bodyRows: 8, contentRows, origin: { kind: 'person' } })
  const end = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await $.ui.scroll({ component: 'Pane', requestId: 'agent-pane', offset: 8, by: 100, bodyRows: 8, contentRows, origin: { kind: 'person' } })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toEqual(end)
  // One row up from the end moves at once: no overshoot was stored.
  await $.ui.scroll({ component: 'Pane', requestId: 'agent-pane', offset: 0, by: -1, bodyRows: 8, contentRows, origin: { kind: 'person' } })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).not.toEqual(end)
  // The plugin answered `{}`: the test's hook beneath it never ran, so the engine's window stayed.
  expect(moved).toEqual([])
  await ui.unmount()
})
