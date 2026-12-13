// agent-pane's in-session pane (main spec §11.1, R3; D313). R3-1: the scaffold. `/agent-pane` opens an
// empty pane, drawn through the core copied into `./core` by `npm run build:plugin`; Adapter A (R3-2)
// fills it. The pane opens only when asked: an unasked open is R3's optional second path (§11.1).
import type { Register } from 'claude-code'

import { fit } from './core/cells.js'

const PANE = 'agent-pane'
const TITLE = 'Agents'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'agent-pane', description: "Show this session's subagents in a pane" })

    return next(e)
  })

  on('command.run', { command: 'agent-pane' }, async $ => {
    // `isPlaced: false` is never final (§11.1, R3-0): the pane is drawn whenever a render comes.
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'agent-pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Text } = $.ui.resolve(e)
    const width = Math.max(1, e.props.bodyColumns)

    return <Text dimColor>{fit('No agents in this session yet.', width)}</Text>
  })
}
