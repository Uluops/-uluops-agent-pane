// agent-pane's in-session pane (main spec §11.1, R3; D313). `/agent-pane` opens the pane, drawn through the core
// copied into `./core` by `npm run build:plugin`.
//
// R3-2: Adapter A (§5.1, D316). The engine's own events about subagents are turned into event-0.3 events by the
// copied `adapt`, the same seam `normalize` feeds (§4), and kept per agent in `$.state`, never in a module
// variable: a hot reload resets those (R3-0), and `$.state` outlives it. What each event is taken from:
//   agent.spawn    -> agent_spawned, once its result names the agent (`$.agent.list()` drops finished agents)
//   turn.start     -> a wake, for a run after the spawn's own
//   turn.step      -> token_delta, per request, sent / first piece / complete as `normalize` draws a message
//   tool.call      -> tool_call start and end, file_touched for a file tool
//   turn.complete  -> agent_done (interrupted when aborted), agent_error first on an API error, and whatever
//                     the turn spent that no step reported. Never the Agent tool's own call: it ends at the spawn.
//   session.end    -> session_ended
//
// R3-3: an agent whose spawn was not seen (it started before the load or a reload) is caught up from its
// transcript (`catch_up.ts`, D316), at `session.start` and again at its `turn.complete`. One source per agent:
// Adapter A's events for such an agent are dropped here, and an agent caught up and then seen spawning is
// Adapter A's from that spawn.
// R3-4 draws the facts; until then the pane counts the agents it holds.
import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentLog, Roster, Transcripts } from '../types'
import { catchUpSession, type Keeper } from './catch_up.js'
import { adapt, type AdapterCarry, type EngineEvent, type EngineUsage } from './core/adapter_a.js'
import { fit } from './core/cells.js'

const PANE = 'agent-pane'
const TITLE = 'Agents'
/** The member that holds the session's own events (`session_ended`): `adapt` names it so. */
const SESSION = 'session'

/** The time now, or null when the clock refused: a step's send and first piece are not worth a failed step. */
const now = ($: EngineInterface): Promise<number | null> => $.clock.now().catch(() => null)

/** The usage as the adapter reads it: the engine's `TurnUsage`, numbers only. */
const usageOf = (usage: unknown): EngineUsage | null => (usage !== null && typeof usage === 'object' ? (usage as EngineUsage) : null)

/**
 * Takes one engine event: the roster first, so a reload between the two writes leaves an empty agent listed,
 * never a held agent unlisted. Each agent's carry and events are one value, written together, so a reload
 * never keeps one without the other (a step counted in the carry and lost from the events would be spend
 * the turn's end then holds back). `update` retries on a concurrent write, and `adapt` is pure, so a retry
 * is safe. A fault is counted and swallowed, the event's own making (`$.clock`, `$.session`) included: the
 * pane must never fail a spawn, a tool call, a step or a turn.
 */
const roster = atom({ plugin: 'agent-pane', key: 'roster' } as const, { ids: [], faults: 0 }, { shape: 'roster-1' })
/** One member per agent, keyed by its id (`memberOf` keys a family by `requestId`; here, the agent's). */
const agentLog = atom({ plugin: 'agent-pane', key: 'agent' } as const, { carry: null, events: [] }, { shape: 'agent-log-1' })
/** The agents caught up from transcripts (R3-3), the folder they were read from, and refusals. */
const transcripts = atom({ plugin: 'agent-pane', key: 'transcripts' } as const, { agents: {}, folder: null, refused: 0 }, { shape: 'transcripts-1' })

/** `agents` without `id`. */
function dropped<V>(agents: Record<string, V>, id: string): Record<string, V> {
  const { [id]: _gone, ...rest } = agents
  return rest
}

/** The catch-up reader's view of the values kept here (`catch_up.ts` touches no `$.state` itself). */
function keeper($: EngineInterface): Keeper {
  return {
    folder: async () => (await read($, transcripts)).folder,
    isAdapters: async id => (await read($, roster)).ids.includes(id),
    prior: async id => (await read($, transcripts)).agents[id],
    keep: async (id, caught, events) => {
      // Adapter A may have seen it spawn during the read: then it is Adapter A's, and nothing here is kept.
      await update($, memberOf(agentLog, { requestId: id }), (log: AgentLog): AgentLog => (log.carry !== null ? log : { carry: null, events }))
      const listed = (await read($, roster)).ids.includes(id)
      await update($, transcripts, (t: Transcripts): Transcripts => (listed ? { ...t, agents: dropped(t.agents, id) } : { ...t, agents: { ...t.agents, [id]: caught } }))
    },
    done: async (folder, refused) => {
      await update($, transcripts, (t: Transcripts): Transcripts => ({ ...t, folder: folder ?? t.folder, refused }))
    },
  }
}

/** Catch-up, its faults counted with Adapter A's: it must never fail the event it runs in. */
async function catchUpQuietly($: EngineInterface): Promise<void> {
  try {
    await catchUpSession($, keeper($))
  } catch {
    try {
      await update($, roster, (r: Roster) => ({ ...r, faults: r.faults + 1 }))
    } catch {
      // Nothing left to tell.
    }
  }
}

async function take($: EngineInterface, id: string, make: () => Promise<EngineEvent>): Promise<void> {
  try {
    const held = await read($, memberOf(agentLog, { requestId: id }))
    const event = await make()
    // One source per agent (D316): an agent whose spawn was not seen is the transcript's (R3-3), so it costs
    // no more than this read.
    if (held.carry === null && event.kind !== 'spawn' && id !== SESSION) return
    const session = await $.session.id()
    const spawned = event.kind === 'spawn' && held.carry === null
    if (spawned) {
      await update($, roster, r => (r.ids.includes(id) ? r : { ...r, ids: [...r.ids, id] }))
    }
    await update($, memberOf(agentLog, { requestId: id }), (now: AgentLog): AgentLog => {
      const carry: AdapterCarry = { agents: now.carry === null ? {} : { [id]: now.carry } }
      const made = adapt(carry, event, session)
      // A spawn starts the agent's events over: anything held before it was caught up from the transcript
      // (R3-3), and two sources for one agent would count its tokens twice (D316).
      const before = event.kind === 'spawn' && now.carry === null ? [] : now.events
      return { carry: made.carry.agents[id] ?? now.carry, events: [...before, ...made.events] }
    })
    if (spawned) await update($, transcripts, (t: Transcripts) => (t.agents[id] === undefined ? t : { ...t, agents: dropped(t.agents, id) }))
  } catch {
    try {
      await update($, roster, (r: Roster) => ({ ...r, faults: r.faults + 1 }))
    } catch {
      // Nothing left to tell: the state itself refused.
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'agent-pane', description: "Show this session's subagents in a pane" })
    // A load or a reload: agents already running were not seen spawning, so their transcripts are read.
    const result = await next(e)
    await catchUpQuietly($)

    return result
  })

  on('command.run', { command: 'agent-pane' }, async $ => {
    // `isPlaced: false` is never final (§11.1, R3-0): the pane is drawn whenever a render comes.
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'agent-pane opened.' }
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    const id = result.agentId
    if (typeof id === 'string' && id !== '') {
      await take($, id, async () => ({
        kind: 'spawn',
        t: await $.clock.now(),
        agentId: id,
        toolUseId: e.tool_use_id,
        subagentType: e.subagentType,
        description: e.description,
        cwd: e.cwd ?? (await $.session.cwd()),
      }))
    }

    return result
  })

  on('turn.start', async ($, e, next) => {
    const id = e.agentId
    if (id !== undefined) await take($, id, async () => ({ kind: 'turn_start', t: await $.clock.now(), agentId: id, turnId: e.turnId }))

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    const id = e.agentId
    if (id === undefined) return yield* stream
    const from = await now($)
    let first: number | null = null
    for await (const chunk of stream) {
      if (first === null) first = await now($)
      yield chunk
    }
    const result = await stream.result
    await take($, id, async () => {
      const t = await $.clock.now()
      return { kind: 'step', t, from: from ?? t, first: first ?? t, agentId: id, turnId: e.turnId, index: e.index, usage: usageOf(result.usage) }
    })

    return result
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    const call = e.tool_use_id
    if (id === undefined || call === undefined || call === '') return next(e)
    const { tool, tool_use_id: _call, agentId: _id, ...input } = e
    await take($, id, async () => ({ kind: 'tool', t: await $.clock.now(), agentId: id, toolUseId: call, tool, phase: 'start', input }))
    try {
      return await next(e)
    } finally {
      await take($, id, async () => ({ kind: 'tool', t: await $.clock.now(), agentId: id, toolUseId: call, tool, phase: 'end' }))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const id = e.agentId
    const held = id === undefined ? null : await read($, memberOf(agentLog, { requestId: id })).catch(() => null)
    if (id !== undefined && held?.carry == null) {
      // Not Adapter A's: an agent caught up, or one from before the load. Its transcript now holds its end.
      await catchUpQuietly($)
    } else if (id !== undefined) {
      const usage = usageOf(e.usage) ?? usageOf(result.usage)
      await take($, id, async () => ({ kind: 'complete', t: await $.clock.now(), agentId: id, turnId: e.turnId, reason: e.reason, ...(usage === null ? {} : { usage }) }))
    }

    return result
  })

  on('session.end', async ($, e, next) => {
    await take($, SESSION, async () => ({ kind: 'session_end', t: await $.clock.now(), reason: e.reason }))

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const width = Math.max(1, e.props.bodyColumns)
    const { ids } = await read($, roster)
    const caught = await read($, transcripts)
    const count = ids.length + Object.keys(caught.agents).filter(id => !ids.includes(id)).length
    const over = Object.values(caught.agents).filter(c => c.over).length
    const line = count === 0 ? 'No agents in this session yet.' : `${count} agent${count === 1 ? '' : 's'} in this session.`
    // The notice for a transcript too large to read here (§11.1): its agent is `~`, and the terminal's
    // `agent-pane` reads it by offset.
    const notice = over === 0 ? null : `~ ${over} over 4 MiB, not read here: \`agent-pane\` in a terminal reads ${over === 1 ? 'it' : 'them'}.`

    return (
      <Box flexDirection="column">
        <Text dimColor>{fit(line, width)}</Text>
        {notice === null ? null : <Text dimColor>{fit(notice, width)}</Text>}
      </Box>
    )
  })
}
