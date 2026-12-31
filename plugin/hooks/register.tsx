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
// agent, the first to hold it: Adapter A's events for an agent caught up are dropped here, its spawn included.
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
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { AgentLog, AgentPage, Caught, HeldAsks, PaneUi, PaneView, ReportBody, Roster, Tick, Transcripts, ReadAt } from '../types'
import { catchUpSession, type Keeper } from './catch_up.js'
import { adapt, early, spawnedOver, tooEarly, type AdapterCarry, type EngineEvent, type EngineUsage } from './core/adapter_a.js'
import { allSettled, askKey, hasOpen, settled, withAsk, type Settle } from './core/asks.js'
import { capped, reportReady } from './core/body.js'
import { fit } from './core/cells.js'
import type { PaneEvent } from './core/normalize.js'
import type { Frame } from './core/frame.js'
import type { Action } from './core/interact.js'
import { buttonsFor, labelOf, pageOf, paneFrame, runCells, runsOf, scrollRoom, scrollUi, SESSION_MEMBER, shownRows, type Held, type HeldLog } from './core/pane_r3.js'
import { pressOn } from './core/press.js'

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
const agentLog = atom({ plugin: 'agent-pane', key: 'agent' } as const, { carry: null, events: [] }, { shape: 'agent-log-4' })
/** An agent's older events, `PAGE_EVENTS` to a member, keyed `<agent>/<page>` (ship run #80). */
const agentPage = atom({ plugin: 'agent-pane', key: 'page' } as const, { events: [] }, { shape: 'agent-page-1' })
/** The agents caught up from transcripts (R3-3), the folder they were read from, and refusals. */
const transcripts = atom({ plugin: 'agent-pane', key: 'transcripts' } as const, { agents: {}, folder: null, refused: 0, unread: 0 }, { shape: 'transcripts-4' })
/** One member per agent: its report body (R3-5), read only for the open pane. */
const reportBody = atom({ plugin: 'agent-pane', key: 'report' } as const, { body: null, report: null }, { shape: 'report-3' })
/** Every prompt a person was asked for a subagent, held apart from the agents' events (R3-5, D319). */
const asks = atom({ plugin: 'agent-pane', key: 'asks' } as const, { agents: {}, dropped: 0, lost: 0 }, { shape: 'asks-4' })
/** What the cursor is on, the open pane and its scroll (R3-4, D321). */
const paneView = atom({ plugin: 'agent-pane', key: 'view' } as const, { ui: {} }, { shape: 'view-1' })
/** When the pane was last asked to draw again for the time alone (ship run #83). */
const tick = atom({ plugin: 'agent-pane', key: 'tick' } as const, { at: 0 }, { shape: 'tick-1' })

/** `agents` without `id`. */
function dropped<V>(agents: Record<string, V>, id: string): Record<string, V> {
  const { [id]: _gone, ...rest } = agents
  return rest
}

/** Events in a page. The engine refuses a value over 4 MiB, and an agent's record was one value, written whole at every
 *  event: past some 3,000 calls nothing more of it was recorded, its end included (ship run #80). */
const PAGE_EVENTS = 200

/** How many times a refused state call is made in all. */
const TRIES = 8
/** How many of them follow the refusal before without a wait. */
const AT_ONCE = 3

/** A state call, made again when it is refused: `update` gives up after a bound of its own, which one agent's burst of
 *  parallel tool calls can pass (ship run #73: 36 of 100 starts lost). Every change handed to it is pure, so making it
 *  again is safe. The last refusal is the caller's. */
async function again<T>($: EngineInterface, call: () => Promise<T>): Promise<T> {
  for (let tried = 1; ; tried += 1) {
    try {
      return await call()
    } catch (error) {
      if (tried >= TRIES) throw error
      // At once at first, which a burst needs, then a little longer each time: 2, 4, 8, 16 ms (ship run #74).
      // AUDIT-OK(no_empty_catch): a wait that fails only makes the next try sooner; the call's own refusal is still thrown.
      if (tried > AT_ONCE) await $.clock.sleep(2 ** (tried - AT_ONCE)).catch(() => undefined)
    }
  }
}

/** Whether `a` was read from an older file than `b`: two passes can overlap, and the one that began first can end last. */
const older = (a: ReadAt, b: ReadAt | undefined): boolean =>
  b !== undefined && (a.mtimeMs - b.mtimeMs || a.size - b.size || (a.metaMs ?? 0) - (b.metaMs ?? 0)) < 0

/** The catch-up reader's view of the values kept here (`catch_up.ts` touches no `$.state` itself). */
function keeper($: EngineInterface): Keeper {
  return {
    held: async () => {
      const [r, t] = await Promise.all([again($, () => read($, roster)), again($, () => read($, transcripts))])
      return { folder: t.folder, adapters: new Set(r.ids), prior: t.agents }
    },
    keep: async (id, events, body, at) => {
      // Adapter A may have seen it spawn during the read: then it is Adapter A's, and nothing here is kept.
      let kept = false
      await again($, () => update($, memberOf(agentLog, { requestId: id }), (log: AgentLog): AgentLog => {
        kept = log.carry === null && !older(at, log.read)
        return kept ? { ...log, events, read: at } : log
      }))
      if (kept) await again($, () => update($, memberOf(reportBody, { requestId: id }), (b: ReportBody): ReportBody => (older(at, b.read) ? b : { body, report: reportOf(events), read: at })))
    },
    done: async result => {
      // One write per pass. An agent Adapter A took during the pass is left out, and dropped if held before.
      const listed = new Set((await again($, () => read($, roster))).ids)
      await again($, () => update($, transcripts, (t: Transcripts): Transcripts => {
        const agents: Record<string, Caught> = Object.create(null) as Record<string, Caught> // Ids may be prototype names (run #89, O-2).
        for (const [id, caught] of [...Object.entries(t.agents), ...Object.entries(result.caught)]) {
          if (!listed.has(id) && !older(caught, agents[id])) agents[id] = caught
        }
        return { agents, folder: result.folder ?? t.folder, refused: result.refused, unread: result.unread }
      }))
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

const UNRECORDED = 'agent-pane could not record an event: its pane may be out of date'

/** A fault counted, never thrown. When the count can't be kept either the pane would look quiet, so it is said by the
 *  prompt, which needs no state (ship run #73), and in the debug log, since the engine drops a toast it can't show
 *  without a throw (ship run #78). */
async function fault($: EngineInterface): Promise<void> {
  try {
    await again($, () => update($, roster, (r: Roster) => ({ ...r, faults: r.faults + 1 })))
  } catch {
    for (const say of [() => $.ui.log(UNRECORDED, { to: 'debug' }), () => $.ui.toast(UNRECORDED, { place: 'bar', key: PANE })]) {
      try {
        say()
      } catch {
        continue // One that can't be said leaves the other.
      }
    }
  }
}

/**
 * Moves the oldest `PAGE_EVENTS` events of an agent to a page of their own. Events are only added at the end, so while
 * the log says `pages` that page can hold nothing else: two hooks doing this at once write the same page, and the log
 * lets go of its events once. Refused, nothing is lost: they stay in the log, and the next event tries again.
 */
async function turnPage($: EngineInterface, id: string, { events, pages = 0 }: AgentLog): Promise<void> {
  try {
    const page: AgentPage = { events: events.slice(0, PAGE_EVENTS) }
    await again($, () => update($, memberOf(agentPage, { requestId: `${id}/${pages}` }), (): AgentPage => page))
    await again($, () => update($, memberOf(agentLog, { requestId: id }), (log: AgentLog): AgentLog =>
      (log.pages ?? 0) === pages && log.events.length >= PAGE_EVENTS ? { ...log, events: log.events.slice(PAGE_EVENTS), pages: pages + 1 } : log))
  } catch {
    return
  }
}

/** An agent's log with its pages put back before it. The log is read first: a page it counts is already written. */
async function wholeLog($: EngineInterface, id: string): Promise<AgentLog> {
  const log = await read($, memberOf(agentLog, { requestId: id }))
  if (log.pages === undefined) return log
  const older = await Promise.all(Array.from({ length: log.pages }, (_, n) => read($, memberOf(agentPage, { requestId: `${id}/${n}` }))))
  if (older.some(page => page.events.length === 0)) throw new Error('a page is missing') // Said as unread, never drawn short.
  return { ...log, events: [...older.flatMap(page => page.events), ...log.events] }
}

/**
 * Takes one engine event. An agent's carry and events are one value, written together, so a reload never keeps one
 * without the other (a step counted in the carry and lost from the events would be spend the turn's end then holds
 * back). It is Adapter A's from the write that gives it a carry, and that comes first: refused, nothing is held and
 * the agent is its transcript's; listed first, a refusal or a reload between the two left an agent that nothing drew
 * and nothing caught up (ship run #73). Every later event lists it if it is not. `adapt` is pure, so a retry is safe.
 * `after`: makes the events kept in the same write as this one, asked for an agent that is Adapter A's or may yet be. A fault is counted and swallowed, the event's own
 * making (`$.clock`, `$.session`) included: the pane must never fail a spawn, a tool call, a step or a turn.
 */
async function take($: EngineInterface, id: string, make: () => Promise<EngineEvent>, after?: (t: number) => Promise<readonly PaneEvent[]>): Promise<void> {
  try {
    const held = await again($, () => read($, memberOf(agentLog, { requestId: id })))
    const event = await make()
    // One source per agent (D316). One not seen spawning is its transcript's (R3-3), or its spawn is not answered yet:
    // its first events are held apart until then, `EARLY_CAP` at most. The first source
    // to hold an agent keeps it: a spawn answered after its transcript was read wiped what that had shown (ship run #76).
    if (held.carry === null && tooEarly(held.early)) return
    if (held.carry === null && id !== SESSION && Object.hasOwn((await again($, () => read($, transcripts))).agents, id)) return
    const session = await $.session.id()
    const cwd = held.carry === null && event.kind !== 'spawn' ? await $.session.cwd() : ''
    const beside = after === undefined ? [] : await after(event.t)
    let mine = true
    let full: AgentLog | null = null
    await again($, () => update($, memberOf(agentLog, { requestId: id }), (current: AgentLog): AgentLog => {
      mine = current.carry !== null || !tooEarly(current.early)
      if (!mine) return current
      if (current.carry === null && event.kind === 'spawn') {
        // Events held here are a catch-up pass's that has not listed the agent yet: with two sources its tokens would
        // count twice (D316), so they go, and `done` leaves it out. What was heard before the answer follows the spawn.
        return spawnedOver(current.early, event, session)
      }
      if (current.carry === null && event.kind !== 'spawn' && event.kind !== 'session_end') {
        mine = false
        const heard = early(current.early, event, session, cwd)
        return { ...current, early: tooEarly(heard) ? heard : { ...heard, events: [...heard.events, ...beside] } }
      }
      const carry: AdapterCarry = { agents: current.carry === null ? {} : { [id]: current.carry } }
      const made = adapt(carry, event, session)
      const events = [...current.events, ...made.events, ...beside]
      const next: AgentLog = { ...(current.pages === undefined ? {} : { pages: current.pages }), carry: made.carry.agents[id] ?? current.carry, events }
      full = events.length >= PAGE_EVENTS ? next : null
      return next
    }))
    if (!mine) return
    if (full !== null) await turnPage($, id, full)
    if (id === SESSION || (await again($, () => read($, roster))).ids.includes(id)) return
    await again($, () => update($, roster, r => (r.ids.includes(id) ? r : { ...r, ids: [...r.ids, id] })))
    await again($, () => update($, transcripts, (t: Transcripts) => (Object.hasOwn(t.agents, id) ? { ...t, agents: dropped(t.agents, id) } : t)))
  } catch {
    await fault($)
  }
}

/**
 * A live agent's report (R3-5): its turn's result text, held cut to `BODY_CAP` for the open pane under its report's id,
 * and the `report_ready` the follower would make from the same text, handed back for the write that ends the turn. The
 * body is written first and names its report, so a body that was refused is drawn as unreadable, never as an earlier
 * turn's text under this turn's report (ship run #73). Only for an agent Adapter A holds: `take` has asked. A later
 * turn's report replaces the earlier one, as `fold` replaces it. A fault is counted, never thrown.
 */
async function keepReport($: EngineInterface, id: string, text: string, t: number): Promise<readonly PaneEvent[]> {
  let events: readonly PaneEvent[] = []
  try {
    events = await reportReady(await $.session.id(), id, 'final_text', text, t)
    const held: ReportBody = { body: { source: 'final_text', ...capped(text), lastMs: t }, report: reportOf(events) }
    await again($, () => update($, memberOf(reportBody, { requestId: id }), (): ReportBody => held))
  } catch {
    await fault($)
  }
  return events
}

/** The id of the last report `events` tells of, or null. */
function reportOf(events: readonly PaneEvent[]): string | null {
  const id = events.findLast(e => e.type === 'report_ready')?.data['report_id']
  return typeof id === 'string' ? id : null
}

/** A person was asked at `t` (`classic.PermissionRequest`), for the agent `who`: held. With no time (the clock failed)
 *  it cannot be, and is counted lost. */
async function noteAsk($: EngineInterface, who: string, t: number | null, tool: string, input: unknown): Promise<void> {
  if (t === null) {
    await lostAsk($)
    return
  }
  try {
    const key = await askKey(tool, input)
    await again($, () => update($, asks, (a: HeldAsks) => withAsk(a, who, t, tool, key)))
  } catch {
    await lostAsk($)
  }
}

/**
 * An ask that could not be held: counted apart, as `N asks lost`, never in the generic `events not recorded`. It is
 * the fault D319 ranks worst, and a count people have learned to read past cannot carry it (run #48, P4; Alex
 * 2026-12-15). When even that count cannot be written, the generic one is all that is left.
 */
async function lostAsk($: EngineInterface): Promise<void> {
  try {
    await again($, () => update($, asks, (a: HeldAsks): HeldAsks => ({ ...a, lost: (a.lost ?? 0) + 1 })))
  } catch {
    await fault($)
  }
}

/**
 * Ends `who`'s open asks that `how` answers (D319; `src/asks.ts`). A turn hook with none open costs one read and no
 * write; a call's end (`within`) costs its digest and a write each time. Any agent, whatever source holds it: an ask comes from
 * `PermissionRequest`, never from the agent's events. A fault is counted, never thrown.
 */
async function settle($: EngineInterface, who: string, how: () => Promise<Settle>, at?: number, within = false): Promise<void> {
  try {
    // `within`: the ask may have been raised inside the hook settling it (a call's prompt runs inside `tool.call`).
    // There `read` answered the value from before the ask, and the ask never ended (found by review run #48's fix
    // tests), so the check is made inside `update`, which reads again; it costs a write each time. A turn hook raises
    // no ask inside itself, so it keeps the cheap check that costs no write.
    if (!within && !hasOpen(await read($, asks), who)) return
    const [answer, t] = await Promise.all([how(), at === undefined ? $.clock.now() : Promise.resolve(at)])
    await again($, () => update($, asks, (a: HeldAsks) => settled(a, who, t, answer)))
  } catch {
    await fault($)
  }
}

/** A new request: the prompt is over (D319). */
const REQUEST = async (): Promise<Settle> => ({ kind: 'request' })

/** What the view reads, every value the pane draws from. A value that cannot be read is null, and the view
 *  line says so. Each agent's member is read once per draw. */
async function heldOf($: EngineInterface, open: string | null | undefined): Promise<Held> {
  const [r, t] = await Promise.all([read($, roster).catch(() => null), read($, transcripts).catch(() => null)])
  const ids = [...(r?.ids ?? []), ...Object.keys(t?.agents ?? {}), SESSION_MEMBER]
  const logs = new Map<string, HeldLog>()
  const unread: string[] = []
  await Promise.all(
    ids.map(async id => {
      try {
        logs.set(id, await wholeLog($, id))
      } catch {
        unread.push(id)
      }
    }),
  )
  // Only the open pane's body is read: a body is up to 1 MiB, and no other pane shows one.
  const body = open === undefined || open === null ? { body: null, report: null } : await read($, memberOf(reportBody, { requestId: open })).catch(() => null)
  const bodies = body === null ? null : new Map(body.body === null || open == null ? [] : [[open, { ...body.body, report: body.report }] as const])
  const a = await read($, asks).catch(() => null)
  return { roster: r, logs, unread, transcripts: t, bodies, asks: a }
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

/** How often the pane draws again while an agent runs. The engine draws it when a value it read changes, and an agent that
 *  hangs changes none: its pane read `WORKING` for as long as it hung (ship run #83). Each draw folds every event held,
 *  so this is slower than the terminal's second. */
const TICK_MS = 10_000

/** How long an agent whose transcript was too large to read is still drawn again, counted from the transcript's mtime as
 *  catch-up last saw it, not from its last write: catch-up runs on `/agent-pane`, at the end of an agent that is not
 *  Adapter A's, and on a resume. So a running one stops being drawn an hour after the write catch-up last saw, whatever it
 *  has written since, and one that has ended may be drawn for up to an hour. Nothing held says whether it ended, so without
 *  a limit the pane would draw for it until the session closed (ship run #84). */
const UNREAD_MS = 60 * 60_000

/** The newest event but a report, which comes after the end. */
const newest = (events: AgentLog['events']): string | undefined => events.filter(e => e.type !== 'report_ready').at(-1)?.type

/** Whether an agent has events and the last is not its end. They are in its last page when that took all it held: read as
 *  none, an agent that ended as its page filled was drawn for until the session closed (ship run #84). */
async function unended($: EngineInterface, id: string): Promise<boolean> {
  const log = await read($, memberOf(agentLog, { requestId: id }))
  const last = newest(log.events) ?? (log.pages ? newest((await read($, memberOf(agentPage, { requestId: `${id}/${log.pages - 1}` }))).events) : undefined)
  return last !== undefined && last !== 'agent_done'
}

/** Has the pane drawn again when an agent runs, by a write of `tick`, which its render reads. */
async function redraw($: EngineInterface): Promise<void> {
  try {
    const [r, t] = await Promise.all([read($, roster), read($, transcripts)])
    const at = await $.clock.now()
    const unread = Object.values(t.agents).some(c => c.over && at - c.mtimeMs < UNREAD_MS)
    if (!unread && !(await Promise.all([...r.ids, ...Object.keys(t.agents)].map(id => unended($, id)))).includes(true)) return
    await update($, tick, (): Tick => ({ at }))
  } catch {
    return // Nothing is lost: the next one asks again.
  }
}

/** Starts the timer over, `held` stopped first, so one runs however often a session starts. Where the engine gives none the
 *  pane still draws at each event, and a fault is counted, so the view line says something was missed. */
function keepTime($: EngineInterface, held: Timer | undefined): Timer | undefined {
  try {
    held?.cancel()
    // AUDIT-OK(no_empty_catch): redraw never rejects (each await is inside its own try); the handler keeps a later
    // await outside one from rejecting in an engine timer with nothing observing it (ship run #87).
    return $.clock.every(TICK_MS, () => void redraw($).catch(() => undefined))
  } catch {
    // AUDIT-OK(no_empty_catch): fault never rejects (its await is inside a try, its log and toast return void, each in
    // its own try); the handler is there for a later change that breaks that (ship run #89, I-3).
    void fault($).catch(() => undefined)
    return undefined
  }
}

/** A change to what the pane shows, from a Button or a scroll. A fault is counted, never thrown: a key must not
 *  fail the pane. */
async function move($: EngineInterface, fn: (ui: PaneUi) => PaneUi): Promise<void> {
  try {
    await again($, () => update($, paneView, (v: PaneView): PaneView => ({ ...v, ui: fn(v.ui) })))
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

/** An agent's turn has ended: its end and its report. `result` is null when the chain beneath failed. */
async function ended($: EngineInterface, id: string, e: { readonly turnId: string; readonly reason: Extract<EngineEvent, { kind: 'complete' }>['reason']; readonly usage?: unknown }, result: { readonly text?: unknown; readonly usage?: unknown } | null): Promise<void> {
  // `unread`: the state refused the question, which is not "not Adapter A's" (ship run #72: taken for that, the
  // agent's end was lost, uncounted). `take` asks again and counts its own fault, and catch-up skips an agent that
  // is Adapter A's.
  const held = await again($, () => read($, memberOf(agentLog, { requestId: id }))).catch((): 'unread' => 'unread')
  if (held === 'unread' || held.carry !== null || held.early !== undefined) {
    const usage = usageOf(e.usage) ?? usageOf(result?.usage)
    // The subagent's report is its result `text` (R3-0: the field is `answer` on the input, `text` here). The end and
    // its report are one write, so the report never stands without the end (ship run #73).
    const text = typeof result?.text === 'string' ? result.text : ''
    await take(
      $,
      id,
      async () => ({ kind: 'complete', t: await $.clock.now(), agentId: id, turnId: e.turnId, reason: e.reason, ...(usage === null ? {} : { usage }) }),
      async t => (text === '' ? [] : keepReport($, id, text, t)),
    )
  }
  // Not Adapter A's: an agent caught up, or one from before the load. Its transcript now holds its end.
  if (held === 'unread' || held.carry === null) await catchUpQuietly($)
}

export const register: Register = on => {
  // Not state: a reload stops the timer and starts this over together, and `session.start` runs again.
  let ticking: Timer | undefined

  on('session.start', async ($, e, next) => {
    ticking = keepTime($, ticking)
    try {
      await $.command.register({ name: 'agent-pane', description: "Show this session's subagents in a pane" })
    } catch {
      await fault($)
    }

    return next(e)
  })

  on('command.run', { command: 'agent-pane' }, async $ => {
    // `isPlaced: false` is never final (§11.1, R3-0): the pane is drawn whenever a render comes.
    try {
      await $.ui.open({ id: PANE, title: TITLE })
    } catch {
      return { text: 'The pane could not be opened. Try /agent-pane again, or run agent-pane in a shell.' }
    }
    ticking = keepTime($, ticking)
    // Agents already running were not seen spawning (a session from before the load or a reload): their
    // transcripts are read now, when someone asks to see them, never at the session's start.
    await catchUpQuietly($)

    return { text: 'agent-pane opened.' }
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    const id = result.agentId
    // A resumed agent's history is where it was: Adapter A's, or its transcript, which holds the whole of it. Taken for a
    // new one, it lost all it had shown (ship run #75).
    const resumed = e.resume !== undefined && (await again($, () => read($, memberOf(agentLog, { requestId: String(id) }))).catch(() => null))?.carry == null
    if (resumed) {
      await catchUpQuietly($)
    } else if (typeof id === 'string' && id !== '') {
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
    if (id !== undefined) {
      await take($, id, async () => ({ kind: 'turn_start', t: await $.clock.now(), agentId: id, turnId: e.turnId }))
      await settle($, id, REQUEST) // A new request ends a prompt before it (D319).
    }

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    const id = e.agentId
    if (id === undefined) return yield* stream // The main thread's request makes no event here.
    const from = await now($)
    let first: number | null = null
    let result: Awaited<typeof stream.result>
    try {
      for await (const chunk of stream) {
        if (first === null) first = await now($)
        yield chunk
      }
      result = await stream.result
    } finally {
      // The step was a new request, sent at `from`: any prompt before it is over (D319), even if the step failed.
      await settle($, id, REQUEST, from ?? undefined)
    }
    await take($, id, async () => {
      const t = await $.clock.now()
      return { kind: 'step', t, from: from ?? t, first: first ?? t, agentId: id, turnId: e.turnId, index: e.index, usage: usageOf(result.usage) }
    })

    return result
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (id === undefined) return next(e) // The main thread's call: no event, and none of its asks is held.
    const call = e.tool_use_id
    const { tool, tool_use_id: _call, agentId: _id, requestMeta: _meta, ...input } = e as typeof e & { requestMeta?: unknown }
    // The asked call itself ends its ask, found by its tool and input (D319, R3-5's join), at its end: the engine runs
    // the permission prompt inside this call (`next(e)`), so its start always comes before its ask (run #48, F5).
    // Never another call's end with another input: a parallel result lands during a prompt.
    const asked = async (): Promise<Settle> => ({ kind: 'call', key: await askKey(tool, input) })
    if (call === undefined || call === '') {
      // A call with no id: no event here, but it ends the ask it raised.
      try {
        return await next(e)
      } finally {
        await settle($, id, asked, undefined, true)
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
    const id = e.agentId
    if (id === undefined) return next(e)
    let result: Awaited<ReturnType<typeof next>> | null = null
    try {
      result = await next(e)
      return result
    } finally {
      await settle($, id, REQUEST)
      // A chain that fails ends the turn too, so the end is recorded, without what its result would have carried
      // (ship run #79: the agent read as working for good, with nothing said).
      await ended($, id, e, result)
    }
  })

  // A person is about to be asked (R3-0: the event fires only then; an auto-mode call the classifier allows raises
  // none). The chain beneath runs first: a settings hook there may decide the ask itself, and then nobody is asked,
  // so nothing is held (run #48, F7/B4; Alex 2026-12-15). With no decision, the engine shows its prompt once this
  // hook returns, so the ask is held before the person sees it. Its time is taken before that chain runs, so a slow
  // hook there does not date it late (run #64). The main thread's is not drawn, so it is not held.
  on('classic.PermissionRequest', async ($, e, next) => {
    const who = e.agent_id
    if (typeof who !== 'string' || who === '') return next(e)
    const t = await now($)
    const result = await next(e)
    if (result.decision === undefined) {
      await noteAsk($, who, t, e.tool_name, e.tool_input)
    }

    return result
  })

  on('session.end', async ($, e, next) => {
    // `unload`: this plugin alone was turned off, and the session goes on (the engine's own word), so it is no end
    // (run #68). Nothing will end the open asks while it is off, so they end here.
    if (e.reason === 'unload') {
      try {
        const t = await $.clock.now()
        await again($, () => update($, asks, (a: HeldAsks): HeldAsks => allSettled(a, t)))
      } catch {
        await fault($)
      }
      return next(e)
    }
    await take($, SESSION, async () => ({ kind: 'session_end', t: await $.clock.now(), reason: e.reason }))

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
    // `tick` is read for its write alone, which draws this again as time passes.
    const [view] = await Promise.all([read($, paneView).catch(() => null), read($, tick).catch(() => null)])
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
    // AUDIT-OK(no_empty_catch): move counts its own fault and never rejects; the handler is for a later change (ship run #87).
    const press = (action: Action) => () => void move($, at => pressOn(at, action, last, has)).catch(() => undefined)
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
