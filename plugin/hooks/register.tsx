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
// transcript (`catch_up.ts`, D316), when the pane is opened and again at that agent's `turn.complete`. Not at
// `session.start`: the session's start waits for that hook, and a pass reads files (run #47). One source per
// agent: Adapter A's events for such an agent are dropped here, and an agent caught up and then seen spawning
// is Adapter A's from that spawn.
//
// What waits on the pane (run #47): `HookBudget` stops a hook's clock while its `$` calls are in flight, so
// nothing here bounds a slow state write. A tool call's start is recorded beside the call, not before it; a
// hook's `$` work after `next(e)` holds only that event's result, never the work itself.
// R3-4 draws the facts; until then the pane counts the agents it holds.
import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentLog, Caught, Roster, Transcripts } from '../types'
import { catchUpSession, type Keeper } from './catch_up.js'
import { adapt, type AdapterCarry, type EngineEvent, type EngineUsage } from './core/adapter_a.js'
import { fit } from './core/cells.js'

const PANE = 'agent-pane'
const TITLE = 'Agents'
/** The member that holds the session's own events (`session_ended`): `adapt` names it so. */
const SESSION = 'session'

/** The time now, or null when the clock refused: a step's send and first piece are not worth a failed step. */
const now = ($: EngineInterface): Promise<number | null> => $.clock.now().catch(() => null)

/** The engine's `TurnUsage` as the adapter reads it: each of the four counters a number, or the usage is not
 *  read. The list is made per call: a module-level array is state a reload would not keep (plugin-state test). */
function usageOf(usage: unknown): EngineUsage | null {
  if (usage === null || typeof usage !== 'object') return null
  const doc = usage as Record<string, unknown>
  const counters = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']
  if (!counters.every(key => typeof doc[key] === 'number')) return null
  const model = doc['model']
  return {
    input_tokens: doc['input_tokens'] as number,
    output_tokens: doc['output_tokens'] as number,
    cache_read_input_tokens: doc['cache_read_input_tokens'] as number,
    cache_creation_input_tokens: doc['cache_creation_input_tokens'] as number,
    ...(typeof model === 'string' ? { model } : {}),
  }
}

/** The agents Adapter A has seen spawn, and the faults counted. */
const roster = atom({ plugin: 'agent-pane', key: 'roster' } as const, { ids: [], faults: 0 }, { shape: 'roster-1' })
/** One member per agent, keyed by its id (`memberOf` keys a family by `requestId`; here, the agent's). */
const agentLog = atom({ plugin: 'agent-pane', key: 'agent' } as const, { carry: null, events: [] }, { shape: 'agent-log-1' })
/** The agents caught up from transcripts (R3-3), the folder they were read from, and refusals. */
const transcripts = atom({ plugin: 'agent-pane', key: 'transcripts' } as const, { agents: {}, folder: null, refused: 0, unread: 0 }, { shape: 'transcripts-2' })

/** `agents` without `id`. */
function dropped<V>(agents: Record<string, V>, id: string): Record<string, V> {
  const { [id]: _gone, ...rest } = agents
  return rest
}

/** The catch-up reader's view of the values kept here (`catch_up.ts` touches no `$.state` itself). */
function keeper($: EngineInterface): Keeper {
  return {
    held: async () => {
      const [r, t] = await Promise.all([read($, roster), read($, transcripts)])
      return { folder: t.folder, adapters: new Set(r.ids), prior: t.agents }
    },
    keep: async (id, events) => {
      // Adapter A may have seen it spawn during the read: then it is Adapter A's, and nothing here is kept.
      await update($, memberOf(agentLog, { requestId: id }), (log: AgentLog): AgentLog => (log.carry !== null ? log : { carry: null, events }))
    },
    done: async result => {
      // One write per pass. An agent Adapter A took during the pass is left out, and dropped if held before.
      const listed = new Set((await read($, roster)).ids)
      await update($, transcripts, (t: Transcripts): Transcripts => {
        const agents: Record<string, Caught> = {}
        for (const [id, caught] of [...Object.entries(t.agents), ...Object.entries(result.caught)]) {
          if (!listed.has(id)) agents[id] = caught
        }
        return { agents, folder: result.folder ?? t.folder, refused: result.refused, unread: result.unread }
      })
    },
  }
}

/** Catch-up, its faults counted with Adapter A's: it must never fail the event it runs in. */
async function catchUpQuietly($: EngineInterface): Promise<void> {
  try {
    await catchUpSession($, keeper($))
  } catch {
    await fault($)
  }
}

/** A fault counted, never thrown: the state itself refusing leaves nothing to tell. */
async function fault($: EngineInterface): Promise<void> {
  try {
    await update($, roster, (r: Roster) => ({ ...r, faults: r.faults + 1 }))
  } catch {
    // Nothing left to tell.
  }
}

/**
 * Takes one engine event: the roster first, so a reload between the two writes leaves an empty agent listed,
 * never a held agent unlisted. Each agent's carry and events are one value, written together, so a reload
 * never keeps one without the other (a step counted in the carry and lost from the events would be spend
 * the turn's end then holds back). `update` retries on a concurrent write, and `adapt` is pure, so a retry
 * is safe. A fault is counted and swallowed, the event's own making (`$.clock`, `$.session`) included: the
 * pane must never fail a spawn, a tool call, a step or a turn.
 */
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
    await update($, memberOf(agentLog, { requestId: id }), (current: AgentLog): AgentLog => {
      const carry: AdapterCarry = { agents: current.carry === null ? {} : { [id]: current.carry } }
      const made = adapt(carry, event, session)
      // A spawn starts the agent's events over: anything held before it was caught up from the transcript
      // (R3-3), and two sources for one agent would count its tokens twice (D316).
      const before = event.kind === 'spawn' && current.carry === null ? [] : current.events
      return { carry: made.carry.agents[id] ?? current.carry, events: [...before, ...made.events] }
    })
    if (spawned) await update($, transcripts, (t: Transcripts) => (Object.hasOwn(t.agents, id) ? { ...t, agents: dropped(t.agents, id) } : t))
  } catch {
    await fault($)
  }
}

/**
 * What the pane says until R3-4 draws the agents, each line at most 28 cells so the narrowest docked body
 * (VS Code, §11.1) shows it whole (run #47). Words lead, so a screen reader reads a sentence, not a mark. What
 * was counted and not shown is said: faults, refused files, files left for a later pass, and transcripts over
 * 4 MiB, which the terminal's `agent-pane` reads by offset.
 */
export function paneLines(held: Roster | null, caught: Transcripts | null): string[] {
  if (held === null || caught === null) return ['Agents could not be read.']
  const listed = new Set(held.ids)
  const count = held.ids.length + Object.keys(caught.agents).filter(id => !listed.has(id)).length
  const over = Object.values(caught.agents).filter(c => c.over).length
  const lines = [count === 0 ? 'No agents in this session.' : `${count} agent${count === 1 ? '' : 's'} in this session.`]
  if (over > 0) lines.push(`${over} over 4 MiB, not read.`, 'Run agent-pane in a shell.')
  if (caught.unread > 0) lines.push(`${caught.unread} more not read yet.`)
  if (caught.refused > 0) lines.push(`${caught.refused} file${caught.refused === 1 ? '' : 's'} refused.`)
  if (held.faults > 0) lines.push(`${held.faults} event${held.faults === 1 ? '' : 's'} not recorded.`)
  return lines
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'agent-pane', description: "Show this session's subagents in a pane" })
    } catch {
      await fault($)
    }

    return next(e)
  })

  on('command.run', { command: 'agent-pane' }, async $ => {
    // `isPlaced: false` is never final (§11.1, R3-0): the pane is drawn whenever a render comes.
    await $.ui.open({ id: PANE, title: TITLE })
    // Agents already running were not seen spawning (a session from before the load or a reload): their
    // transcripts are read now, when someone asks to see them, never at the session's start.
    await catchUpQuietly($)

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
    // Recorded beside the call, not before it: the tool runs at once, and the end is taken after the start.
    const started = take($, id, async () => ({ kind: 'tool', t: await $.clock.now(), agentId: id, toolUseId: call, tool, phase: 'start', input }))
    try {
      return await next(e)
    } finally {
      await started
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
    const columns = e.props.bodyColumns
    const width = Number.isFinite(columns) ? Math.max(1, Math.floor(columns)) : 1
    const lines = paneLines(await read($, roster).catch(() => null), await read($, transcripts).catch(() => null))

    return (
      <Box flexDirection="column">
        {lines.map((line, at) => (
          <Text key={String(at)} dimColor>
            {fit(line, width)}
          </Text>
        ))}
      </Box>
    )
  })
}
