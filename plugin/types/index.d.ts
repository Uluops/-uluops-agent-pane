// The values agent-pane keeps in `$.state` (main spec §11.1, R3-2; D316): what a hot reload, which resets
// module variables, must not lose (R3-0). Each is shaped, so a change of its meaning is a new tag and an
// older build's value is declined rather than misread.
//
// The engine takes a contract only self-contained (no import), so the core's two shapes are restated here:
// `AgentCarry` from `src/adapter_a.ts` and `PaneEvent` from `src/normalize.ts`. `register.tsx` writes what
// `adapt` returns into these types, so `tsc -p plugin` fails when the core's shapes move and these do not.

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

/** One agent's carry and the events Adapter A made for it, in the order made. The `session` member holds
 *  `session_ended` and no carry. Folding a member's events gives its facts. */
export type AgentLog = { carry: AgentCarry | null; events: PaneEvent[] }

/** The agents Adapter A has seen spawn, in spawn order, and how many engine events it failed to take. */
export type Roster = { ids: string[]; faults: number }

declare module 'claude-code' {
  interface PluginState {
    'agent-pane': {
      roster: Shaped<Roster>
      agent: StateFamily<Shaped<AgentLog>>
    }
  }
}
