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
//
// R3-4: the pane draws R1's own frame (`paneFrame`, `src/pane_r3.ts`) over the facts held here, as runs of
// `Text` in `styleOf`'s hex colours, at the body's columns and rows from the render envelope. A pane gets no raw
// keys (D321): ↑ ↓ and the page keys come as `ui.scroll`, taken here and folded by `pressOn` as R1 folds them;
// next, prev, open, close and the grid's key are Buttons with hotkeys, on a row under the frame, each folded
// against the frame it was drawn with. A render cannot write `$.state`, and no event tells a handler the body's
// width, so a scroll's clamp rides in the tree: padded below the window by the open pane's scroll room, which
// `ui.scroll` hands back as `contentRows − bodyRows` (`scrollUi`). What the cursor is on lives in `$.state` (`view`).
import { atom, memberOf, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentLog, Caught, HeldAsks, PaneUi, PaneView, ReportBody, Roster, Transcripts } from '../types'
import { catchUpSession, type Keeper } from './catch_up.js'
import { adapt, type AdapterCarry, type EngineEvent, type EngineUsage } from './core/adapter_a.js'
import { allSettled, askKey, hasOpen, PANE_OFF, settled, spoolText, withAsk, type Ended, type Settle, type SpoolOutcome } from './core/asks.js'
import { capped, reportReady, type HeldBody } from './core/body.js'
import { fit } from './core/cells.js'
import type { Frame } from './core/frame.js'
import type { Action } from './core/interact.js'
import { buttonsFor, labelOf, pageOf, paneFrame, runCells, runsOf, scrollRoom, scrollUi, SESSION_MEMBER, shownRows, type Held, type HeldLog } from './core/pane_r3.js'
import { pressOn } from './core/press.js'
import { spoolPlace, writeSpoolR3 } from './spool_r3.js'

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
/** One member per agent: its report body (R3-5), read only for the open pane. */
const reportBody = atom({ plugin: 'agent-pane', key: 'report' } as const, { body: null }, { shape: 'report-1' })
/** Every person-asked prompt of the session, held apart from the agents' events (R3-5, D319), and how the last
 *  write of `spool-r3.jsonl` went (D317). */
const asks = atom({ plugin: 'agent-pane', key: 'asks' } as const, { agents: {}, main: [], dropped: 0, lost: 0, spool: 'none', unwritten: 0, off: null }, { shape: 'asks-3' })
/** What the cursor is on, the open pane and its scroll (R3-4, D321). */
const paneView = atom({ plugin: 'agent-pane', key: 'view' } as const, { ui: {} }, { shape: 'view-1' })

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
    keep: async (id, events, body) => {
      // Adapter A may have seen it spawn during the read: then it is Adapter A's, and nothing here is kept.
      let kept = false
      await update($, memberOf(agentLog, { requestId: id }), (log: AgentLog): AgentLog => {
        kept = log.carry === null
        return kept ? { carry: null, events } : log
      })
      if (kept) await update($, memberOf(reportBody, { requestId: id }), (): ReportBody => ({ body }))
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
 * A live agent's report (R3-5): its turn's result text, held cut to `BODY_CAP` for the open pane, and the
 * `report_ready` the follower would make from the same text, added to the agent's events. Only for an agent
 * Adapter A holds: a caught-up agent's report is its transcript's. A later turn's report replaces the earlier
 * one, as `fold` replaces it. A fault is counted, never thrown.
 */
async function keepReport($: EngineInterface, id: string, text: string): Promise<void> {
  try {
    const [session, t] = await Promise.all([$.session.id(), $.clock.now()])
    const events = await reportReady(session, id, 'final_text', text, t)
    const body: HeldBody = { source: 'final_text', ...capped(text), lastMs: t }
    let kept = false
    await update($, memberOf(agentLog, { requestId: id }), (log: AgentLog): AgentLog => {
      kept = log.carry !== null
      return kept ? { ...log, events: [...log.events, ...events] } : log
    })
    if (kept) await update($, memberOf(reportBody, { requestId: id }), (): ReportBody => ({ body }))
  } catch {
    await fault($)
  }
}

/**
 * Rewrites `spool-r3.jsonl` whole from what is held (D317): every ask and the session's end. Each line is the
 * settings hook's own record, made from the held values as if R3 had not written them (D318). How it went is
 * kept, so the pane can say so. A fault is counted, never thrown.
 *
 * Two hooks can be in here at once, and a plain write lands in any order (measured on 2.1.354: of six at once, the
 * first landed last). An older text landing last would lose the newer ask, or put back an answered one (run #63). So
 * the file's version is read first, then what is held, and the write goes through only while the file still stands at
 * that version: a writer another one beat looks again. Whatever changes what is held writes after it, so the last
 * write that goes through holds it all. The look is an `update`, never a `read`, which inside a hook can answer the
 * value from before another's change (see `settle`).
 *
 * A write that throws can leave the file empty or cut short, the open asks gone from it, so it is tried again. After
 * `SPOOL_TRIES` the pane says the write failed (run #65: it said only that an event was not recorded). So is a look
 * that throws: a session log that could not be read counted as an empty one until run #66, so the session's end could
 * be left out of a file noted as written (from the code; a read that fails was never seen). And so is a look at the
 * file that fails for any reason but a missing one (run #68).
 */
async function writeSpool($: EngineInterface): Promise<void> {
  try {
    const session = await $.session.id()
    for (let left = SPOOL_TRIES; left > 0; left -= 1) {
      const place = await spoolPlace($, session).catch(() => null)
      if (place === null) continue
      if (typeof place === 'string') return await noteSpool($, place)
      const held = await heldText($, session).catch(() => null)
      if (held === null) continue
      // After `/clear` what is held is the next session's, under the next id: this file has had its last write, the end's.
      if ((await $.session.id()) !== session) return
      const done = await writeSpoolR3($, place, held.text).catch(() => 'threw' as const)
      if (done === 'written' || done === 'over') return await noteSpool($, done, held.refused)
    }
    await noteSpool($, 'failed')
  } catch {
    await fault($)
  }
}

/** How often one change tries to write the spool. Each try another writer beats, that writer's went through. */
const SPOOL_TRIES = 16

/** The spool's text from what is held now. Throws when either half cannot be read. */
async function heldText($: EngineInterface, session: string): Promise<{ readonly text: string; readonly refused: number }> {
  let log: AgentLog = { carry: null, events: [] }
  await update($, memberOf(agentLog, { requestId: SESSION }), (l: AgentLog): AgentLog => (log = l))
  let held = null as HeldAsks | null
  await update($, asks, (a: HeldAsks): HeldAsks => (held = a))
  if (held === null) throw new Error('the asks were not read')
  const end = log.events.filter(e => e.type === 'session_ended').at(-1)
  const ended: Ended | null = end === undefined ? null : { t: end.t_ms, reason: typeof end.data['reason'] === 'string' ? end.data['reason'] : 'unknown' }
  return spoolText(held, held.off === null ? ended : { t: held.off, reason: PANE_OFF }, session, new Map())
}

/** Keeps how the write went, for the pane to say. */
async function noteSpool($: EngineInterface, spool: SpoolOutcome, unwritten?: number): Promise<void> {
  await update($, asks, (a: HeldAsks): HeldAsks => ({ ...a, spool, unwritten: unwritten ?? a.unwritten }))
}

/** A person was asked at `t` (`classic.PermissionRequest`): held for the agent, or the main thread, and written. With
 *  no time (the clock failed) it cannot be held, and is counted lost. */
async function noteAsk($: EngineInterface, who: string | null, t: number | null, tool: string, input: unknown): Promise<void> {
  if (t === null) {
    await lostAsk($)
    return
  }
  try {
    const key = await askKey(tool, input)
    await update($, asks, (a: HeldAsks) => withAsk({ ...a, off: null }, who, t, tool, key))
  } catch {
    await lostAsk($)
    return
  }
  await writeSpool($)
}

/**
 * An ask that could not be held: counted apart, as `N asks lost`, never in the generic `events not recorded`. It is
 * the fault D319 ranks worst, and a count people have learned to read past cannot carry it (run #48, P4; Alex
 * 2026-12-15). When even that count cannot be written, the generic one is all that is left.
 */
async function lostAsk($: EngineInterface): Promise<void> {
  try {
    await update($, asks, (a: HeldAsks): HeldAsks => ({ ...a, lost: (a.lost ?? 0) + 1 }))
  } catch {
    await fault($)
  }
}

/**
 * Ends `who`'s open asks that `how` answers (D319; `src/asks.ts`). A turn hook with none open costs one read and no
 * write; a call's end (`within`) costs its digest and a write each time. Any agent, whatever source holds it: an ask comes from
 * `PermissionRequest`, never from the agent's events. A fault is counted, never thrown.
 */
async function settle($: EngineInterface, who: string | null, how: () => Promise<Settle>, at?: number, within = false): Promise<void> {
  let ended = false
  try {
    // `within`: the ask may have been raised inside the hook settling it (a call's prompt runs inside `tool.call`).
    // There `read` answered the value from before the ask, and the ask never ended (found by review run #48's fix
    // tests), so the check is made inside `update`, which reads again; it costs a write each time. A turn hook raises
    // no ask inside itself, so it keeps the cheap check that costs no write.
    if (!within && !hasOpen(await read($, asks), who)) return
    const [answer, t] = await Promise.all([how(), at === undefined ? $.clock.now() : Promise.resolve(at)])
    await update($, asks, (a: HeldAsks) => {
      const next = settled(a, who, t, answer)
      ended = next !== a
      return next
    })
  } catch {
    await fault($)
    return
  }
  // An ended ask leaves the spool (`spoolText` writes open asks only), so the dashboard stops holding its row (P6).
  if (ended) await writeSpool($)
}

/** A new request: the prompt is over (D319). */
const REQUEST = async (): Promise<Settle> => ({ kind: 'request' })

/** What the view reads, every value the pane draws from. A value that cannot be read is null, and the view
 *  line says so. Each agent's member is read once per draw. */
async function heldOf($: EngineInterface, open: string | null | undefined): Promise<Held> {
  const [r, t] = await Promise.all([read($, roster).catch(() => null), read($, transcripts).catch(() => null)])
  const ids = [...(r?.ids ?? []), ...Object.keys(t?.agents ?? {}), SESSION_MEMBER]
  const logs = new Map<string, HeldLog>()
  await Promise.all(
    ids.map(async id => {
      const log = await read($, memberOf(agentLog, { requestId: id })).catch(() => null)
      if (log !== null) logs.set(id, log)
    }),
  )
  // Only the open pane's body is read: a body is up to 1 MiB, and no other pane shows one.
  const body = open === undefined || open === null ? null : await read($, memberOf(reportBody, { requestId: open })).catch(() => null)
  const bodies = new Map(body?.body == null || open == null ? [] : [[open, body.body] as const])
  const a = await read($, asks).catch(() => null)
  return { roster: r, logs, transcripts: t, bodies, asks: a }
}

/** The frame at the size given, over what is held now; null when it cannot be made. */
async function frameAt($: EngineInterface, ui: PaneUi, cols: number, rows: number): Promise<Frame | null> {
  try {
    // The session's id, folder and clock name the view line; one that fails costs its word, never the frame.
    const [held, session, cwd, now] = await Promise.all([heldOf($, ui.selected), $.session.id().catch(() => ''), $.session.cwd().catch(() => ''), $.clock.now()])
    return paneFrame(held, { session, label: labelOf(cwd), now, viewport: { cols, rows }, ui })
  } catch {
    return null
  }
}

/** A change to what the pane shows, from a Button or a scroll. A fault is counted, never thrown: a key must not
 *  fail the pane. */
async function move($: EngineInterface, fn: (ui: PaneUi) => PaneUi): Promise<void> {
  try {
    await update($, paneView, (v: PaneView): PaneView => ({ ...v, ui: fn(v.ui) }))
  } catch {
    await fault($)
  }
}

/** The width a scroll rebuilds the frame at to read the open pane's page, which no width changes (`pageOf`). */
const PAGE_COLS = 96

/** A body measure as a count of cells: a finite number, floored, else 0 (no viewport). */
function measure(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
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
    // A new request ends a prompt before it, the main thread's too (null): its asks are written, not drawn.
    await settle($, id ?? null, REQUEST)

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    const id = e.agentId
    const from = await now($)
    if (id === undefined) {
      // The main thread's request: it ends the main thread's earlier asks, and makes no event here.
      const result = yield* stream
      await settle($, null, REQUEST, from ?? undefined)
      return result
    }
    let first: number | null = null
    for await (const chunk of stream) {
      if (first === null) first = await now($)
      yield chunk
    }
    const result = await stream.result
    // The step was a new request, sent at `from`: any prompt before it is over (D319).
    await settle($, id, REQUEST, from ?? undefined)
    await take($, id, async () => {
      const t = await $.clock.now()
      return { kind: 'step', t, from: from ?? t, first: first ?? t, agentId: id, turnId: e.turnId, index: e.index, usage: usageOf(result.usage) }
    })

    return result
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    const call = e.tool_use_id
    const { tool, tool_use_id: _call, agentId: _id, requestMeta: _meta, ...input } = e as typeof e & { requestMeta?: unknown }
    // The asked call itself ends its ask, found by its tool and input (D319, R3-5's join), at its end: the engine runs
    // the permission prompt inside this call (`next(e)`), so its start always comes before its ask (run #48, F5).
    // Never another call's end with another input: a parallel result lands during a prompt.
    const asked = async (): Promise<Settle> => ({ kind: 'call', key: await askKey(tool, input) })
    if (id === undefined || call === undefined || call === '') {
      // The main thread's call (or one with no id): no event here, but it ends the ask it raised.
      try {
        return await next(e)
      } finally {
        await settle($, id ?? null, asked, undefined, true)
      }
    }
    // Recorded beside the call, not before it: the tool runs at once, and the end is taken after the start.
    const started = take($, id, async () => ({ kind: 'tool', t: await $.clock.now(), agentId: id, toolUseId: call, tool, phase: 'start', input }))
    try {
      return await next(e)
    } finally {
      await started
      await settle($, id, asked, undefined, true)
      await take($, id, async () => ({ kind: 'tool', t: await $.clock.now(), agentId: id, toolUseId: call, tool, phase: 'end' }))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const id = e.agentId
    await settle($, id ?? null, REQUEST)
    const held = id === undefined ? null : await read($, memberOf(agentLog, { requestId: id })).catch(() => null)
    if (id !== undefined && held?.carry == null) {
      // Not Adapter A's: an agent caught up, or one from before the load. Its transcript now holds its end.
      await catchUpQuietly($)
    } else if (id !== undefined) {
      const usage = usageOf(e.usage) ?? usageOf(result.usage)
      await take($, id, async () => ({ kind: 'complete', t: await $.clock.now(), agentId: id, turnId: e.turnId, reason: e.reason, ...(usage === null ? {} : { usage }) }))
      // The subagent's report is its result `text` (R3-0: the field is `answer` on the input, `text` here).
      if (typeof result.text === 'string' && result.text !== '') await keepReport($, id, result.text)
    }

    return result
  })

  // A person is about to be asked (R3-0: the event fires only then; an auto-mode call the classifier allows raises
  // none). The chain beneath runs first: a settings hook there may decide the ask itself, and then nobody is asked,
  // so nothing is held (run #48, F7/B4; Alex 2026-12-15). With no decision, the engine shows its prompt once this
  // hook returns, so the ask is held before the person sees it. Its time is taken before that chain runs, as the
  // settings hook takes its own: taken after, another plugin's or person's slow hook set the two copies of one
  // question more than `ASK_TWIN_MS` apart, and the terminal read two (run #64).
  on('classic.PermissionRequest', async ($, e, next) => {
    const t = await $.clock.now().catch(() => null)
    const result = await next(e)
    if (result.decision === undefined) {
      const who = typeof e.agent_id === 'string' && e.agent_id !== '' ? e.agent_id : null
      await noteAsk($, who, t, e.tool_name, e.tool_input)
    }

    return result
  })

  on('session.end', async ($, e, next) => {
    // `unload`: this plugin alone was turned off, and the session goes on (the engine's own word). An end here showed a
    // live session, and the question it stood on, as ended (run #68). Nothing will end its asks now, so they leave the
    // file, and its one line says the pane records no more. Turned on again, the next ask takes that line away.
    if (e.reason === 'unload') {
      try {
        const t = await $.clock.now()
        await update($, asks, (a: HeldAsks): HeldAsks => ({ ...allSettled(a, t), off: t }))
      } catch {
        await fault($)
      }
      await writeSpool($)
      return next(e)
    }
    await take($, SESSION, async () => ({ kind: 'session_end', t: await $.clock.now(), reason: e.reason }))
    // The session's end reaches the R1 dashboard through R3's spool, as a settings hook's would (D317).
    await writeSpool($)

    return next(e)
  })

  // ↑ ↓ and the page keys (D321): taken here and folded by `interact`; the engine's window never moves (`{}`),
  // since the frame scrolls itself. `contentRows − bodyRows` is the scroll room the render padded the tree by.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const view = await read($, paneView).catch(() => null)
    const rows = Math.max(1, measure(e.bodyRows) - 1)
    const last = view === null ? null : await frameAt($, view.ui, PAGE_COLS, rows)
    if (last !== null) {
      const room = Math.max(0, measure(e.contentRows) - measure(e.bodyRows))
      await move($, ui => scrollUi(ui, e.by, e.bodyRows, room, pageOf(last)))
    }

    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const cols = measure(e.props.bodyColumns)
    const body = measure(e.props.scroll.bodyRows)
    // No viewport yet (a pane not placed, `isPlaced` false, is never final, R3-0): nothing to draw at.
    if (cols < 1 || body < 1) return <Box />
    // The frame takes every row but the button row's; one row at least, so the view line shows.
    const rows = Math.max(1, body - 1)
    const view = await read($, paneView).catch(() => null)
    const ui = view?.ui ?? {}
    const last = await frameAt($, ui, cols, rows)
    if (last === null) {
      return (
        <Text dimColor wrap="truncate">
          {fit('Agents could not be drawn.', cols)}
        </Text>
      )
    }
    const has = (id: string) => last.order.includes(id)
    // Folded against this frame, as R1 folds a key against the frame last drawn.
    const press = (action: Action) => () => void move($, at => pressOn(at, action, last, has))
    // While a pane scrolls, every row is drawn (the window is the room) and the tree is padded below it by the
    // scroll room, which `ui.scroll` hands back; otherwise blank rows under the frame are left out.
    const room = scrollRoom(last)
    const runs = runsOf(last.canvas)

    return (
      <Box flexDirection="column">
        {(room > 0 ? runs : shownRows(runs)).map((row, y) => (
          <Text key={`r${y}`} wrap="truncate">
            {runCells(row) === 0 ? ' ' : row.map((run, at) => (
              <Text key={String(at)} {...(run.color === undefined ? {} : { color: run.color })} {...(run.backgroundColor === undefined ? {} : { backgroundColor: run.backgroundColor })} {...(run.bold === true ? { bold: true } : {})}>
                {run.text}
              </Text>
            ))}
          </Text>
        ))}
        <Box flexDirection="row" gap={1}>
          {buttonsFor(last, ui, cols, has).map(b => (
            <Button key={b.action} plain hotkey={b.hotkey} label={b.label} onPress={press(b.action)} />
          ))}
        </Box>
        {Array.from({ length: room }, (_, at) => (
          <Text key={`pad${at}`}> </Text>
        ))}
      </Box>
    )
  })
}
