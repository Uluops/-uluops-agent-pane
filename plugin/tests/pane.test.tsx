// R3-1 exit (main spec §11.1): the pane opens, on every surface, drawn through the copied core; and the
// whole core loads in the hooks runtime (no Node, no DOM), which importing `frame.js` shows, since that
// evaluates every module of its closure. Run with `claude plugin test plugin` after `npm run build:plugin`.
import { expect, test } from 'claude-code/testing'

import { frame } from '../hooks/core/frame.js'

const pane = (bodyColumns: number) =>
  ({
    plugin: 'agent-pane',
    component: 'Pane',
    requestId: 'agent-pane',
    props: {
      title: 'Agents',
      isFocused: false,
      bodyColumns,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 },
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

test('the empty pane fits its body on every surface, down to 28 columns (R3-0)', async $ => {
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const cols of [96, 28, 10]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      const line = await ui.find({ type: 'Text' })
      expect(line?.text.startsWith('No agents')).toBe(true)
      expect([...(line?.text ?? '')].length <= cols).toBe(true)
      await ui.unmount()
    }
  }
})
