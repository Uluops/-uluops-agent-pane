// The values agent-pane keeps in `$.state` (main spec §11.1, R3-2; D316): what a hot reload, which resets
// module variables, must not lose (R3-0). Each is shaped, so a change of its meaning is a new tag and an
// older build's value is declined rather than misread.
//
// The engine takes a contract only self-contained (no import), so the core's shapes are restated here:
// `AgentCarry`, `Early` and `PaneEvent`, the held body, the asks and the pane's view. `register.tsx` writes what
// the core returns into these types, so `tsc -p plugin` fails when the core's shapes move and these do not.

/** `AgentCarry` (src/adapter_a.ts): what one agent's later engine events need. */
export type AgentCarry = {
  readonly name: string
  readonly task: string
  readonly cwd: string
  readonly turns: readonly string[]
  readonly spent: Readonly<Record<string, { readonly input: number; readonly cache_creation: number; readonly cache_read: number; readonly output: number }>>
}

/** `PaneEvent` (src/normalize.ts): one event-0.3 event. */
export type PaneEvent = {
  readonly spec: 'agent-pane-event/0.3'
  readonly event_id: string
  readonly t_ms: number
  readonly session_id: string
  readonly agent_instance_id: string
  readonly type: string
  readonly data: Record<string, unknown>
  readonly source?: { readonly inferred: true }
}

/** `Early` (src/adapter_a.ts): what was heard of an agent before its spawn was answered. */
export type Early = { readonly carry: AgentCarry; readonly events: PaneEvent[]; readonly since: number; readonly heard: number }

/** The size and times of the file a catch-up read was made from (meta.json's time null: none). */
export type ReadAt = { readonly size: number; readonly mtimeMs: number; readonly metaMs: number | null }

/** One agent's carry and the events Adapter A made for it, in the order made. The `session` member holds
 *  `session_ended` and no carry. An agent caught up from its transcript (R3-3) has no carry either, and its
 *  events are `catchUp`'s. Folding a member's events gives its facts. `early`: not drawn, and only until the spawn is
 *  answered (`agent-log-2`, ship run #75). `read`: the file its caught-up events came from, so an older read never
 *  replaces a newer one (`agent-log-3`, ship run #77). `pages`: how many full pages of Adapter A's events were moved out,
 *  all older than `events` (`agent-log-4`, ship run #80). */
export type AgentLog = { carry: AgentCarry | null; events: PaneEvent[]; early?: Early; read?: ReadAt; pages?: number }

/** One page of an agent's older events, keyed `<agent>/<page>`: written once, before the log lets go of them. */
export type AgentPage = { events: PaneEvent[] }

/** The agents Adapter A has seen spawn, in spawn order, and how many engine events it failed to take. */
export type Roster = { ids: string[]; faults: number }

/** One agent caught up from its transcript (R3-3, D316), at the size and time it was read, and its meta.json's
 *  time then (null: none), since that file alone may tell its end. `over`: the file
 *  was over 4 MiB and was not read, so its facts are unknown and it is drawn `~` with a notice. `skipped` lines and
 *  `lost` tool blocks, and each source the shape gate `stopped` with the field that stopped it: its totals are short. */
export type Caught = {
  name: string | null
  size: number
  mtimeMs: number
  metaMs: number | null
  over: boolean
  skipped: number
  lost: number
  stopped: Readonly<Record<string, string>>
}

/** The agents caught up from transcripts, by id; the session's `subagents` folder they were read from; at the
 *  last pass, how many were refused (agent files that are a link, not a regular file or not at their own
 *  path, plus 1 when the session folder itself was refused); and how many agent files the pass's bounds left
 *  for a later pass. `transcripts-3` (`unread` added, run #47; `metaMs`, run #73). `transcripts-4`: what a read left out (ship run #75). */
export type Transcripts = { agents: Record<string, Caught>; folder: string | null; refused: number; unread: number }

/** `HeldBody` (src/body.ts): a report's body as held, cut to 1 MiB on a character's edge, with its whole size. */
export type HeldBody = {
  readonly source: 'handback' | 'final_text' | 'transcript_tail'
  readonly text: string
  readonly bytes: number
  readonly lastMs: number | null
}

/** One agent's report body (R3-5): a live agent's from its `turn.complete` text, a caught-up agent's from its
 *  transcript. Read only for the open pane. `report`: the id of the report the body is, null when no report was told of.
 *  `report-2`. `read`, as `AgentLog`'s: `report-3`. */
export type ReportBody = { body: HeldBody | null; report: string | null; read?: ReadAt }

/** `Ask` (src/asks.ts): one person-asked prompt, and when it ended (null: open). */
export type Ask = { readonly id: string; readonly t: number; readonly tool: string; readonly key: string; readonly cleared: number | null }

/** Every subagent's asks of the session (`Asks`, src/asks.ts), held apart from the agents' events (R3-5, D319), and the
 *  asks that could not be held (`lost`, run #48 P4). `asks-4`. */
export type HeldAsks = {
  agents: Record<string, readonly Ask[]>
  dropped: number
  lost: number
}

/** `Ui` (src/interact.ts): what the cursor is on, the open pane and its scroll, and whether the grid's key shows. */
export type PaneUi = { readonly cursor?: string | null; readonly selected?: string | null; readonly scroll?: number; readonly key?: boolean }

/** The pane's cursor, open pane and scroll (R3-4, D321): written by its Buttons and its scroll hook, read when
 *  it draws. `view-1`. */
export type PaneView = { ui: PaneUi }

/** When the pane was last asked to draw again for the time alone. `tick-1`. */
export type Tick = { at: number }

declare module 'claude-code' {
  interface PluginState {
    'agent-pane': {
      roster: Shaped<Roster>
      agent: StateFamily<Shaped<AgentLog>>
      page: StateFamily<Shaped<AgentPage>>
      transcripts: Shaped<Transcripts>
      view: Shaped<PaneView>
      tick: Shaped<Tick>
      report: StateFamily<Shaped<ReportBody>>
      asks: Shaped<HeldAsks>
    }
  }
}
