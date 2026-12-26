// `⏸` in the in-session pane (main spec §11.1, R3-5; D319) and the lines R3 writes to its own spool (D317,
// D318). Pure, with no Node in it: `build:plugin` copies it into the plugin, and the terminal's tests hold it to
// what the follower makes of a settings hook's lines.
//
// An ask comes from `classic.PermissionRequest`, which fires only when a person is asked (R3-0: an auto-mode call
// the classifier allows raises none), with the agent's id whatever source holds the agent. It is held apart from
// the agent's events (D319): a caught-up agent's events are its transcript's alone (D316), and an ask is not in a
// transcript. What ends one, in the order tried:
//   - the asked call itself, at its `tool.call` end, found by agent, tool and a digest of its input (the R3-5 row's
//     join "by agent and input"; `tool.call` carries the input whatever source holds the agent). Never at its
//     start: the engine runs the permission prompt inside `tool.call` (`next(e)` runs "the permission prompt, the
//     tool itself"), so the call starts before it is asked about (security review run #48, F5);
//   - else the agent's next step, turn start or turn end: a new request means the prompt is over (D319).
// Another call's end does not end it: a parallel call's result can land during the prompt (`fold.ts`, P0b),
// and D319 holds a stuck `⏸` the lesser fault than a hidden prompt. No timer (D319).
//
// The view folds a held ask as R1 folds a settings hook's: a `blocked` at the ask, and, once ended, an answered
// `tool_call` end at the end (event-0.3: "a person answered this call's prompt"), so `blockSpans` pairs them as
// it pairs R1's, and `waited` counts the span. Both time an answer by the call's result, so both waits hold the
// tool's run as well as the person's (until run #48 this said R3's were the shorter; they never were).
//
// What the spool carries (`spoolText`): the open asks only, and the session's end. An ask that ended is left out of
// the next rewrite, so the dashboard, which keeps a prompt standing until its asker writes again or the hold runs
// out (`dashboard_rows.ts`), does not hold a row for an answered prompt (run #48, P6; Alex 2026-12-15). Each
// rewrite can then change the file's start, so the follower reads this file whole at each look (`whole.ts`).
import { digestOf } from './body.js';
import type { PaneEvent } from './normalize.js';
import { toolKey } from './sanitize.js';
import { spoolRecord } from './spool_record.js';

/** One person-asked prompt: when, about which tool, the digest of the call it asked about, and when it ended. */
export interface Ask {
  readonly id: string;
  readonly t: number;
  readonly tool: string;
  readonly key: string;
  readonly cleared: number | null;
}

/** Every ask of the session: by agent id, and the main thread's apart (written to the spool, not drawn). */
export interface Asks {
  readonly agents: Readonly<Record<string, readonly Ask[]>>;
  readonly main: readonly Ask[];
  /** Asks past `ASKS_CAP`, not held. */
  readonly dropped: number;
}

export const NO_ASKS: Asks = { agents: {}, main: [], dropped: 0 };

/** The most the pane's spool may hold: past it the pane writes nothing more and says so, and the follower refuses it. */
export const SPOOL_R3_CAP = 1024 * 1024;
/** How the last write of the pane's spool went. `no-data`: there is no data root to write into, and the pane makes no
 *  folder. `failed`: every try was refused by the file system or beaten by another write. */
export type SpoolOutcome = 'written' | 'refused' | 'over' | 'no-home' | 'no-data' | 'failed';
/** The reason on the spool's `SessionEnd` when the plugin alone was turned off: the session goes on, so the reader
 *  ends nothing by it, and takes it that the pane records this session no longer (run #68). */
export const PANE_OFF = 'unload';
/** The most asks a session holds, main thread included: each is a spool line, rewritten whole on every ask. */
export const ASKS_CAP = 4096;
/** How deep `stable` walks an input before it stops: a call's input is flat, and a cycle cannot reach here. */
const DEPTH = 8;

/** `who`'s asks, read as an own property only: an id such as `constructor` or `__proto__` is an agent like any
 *  other, never a member of `Object.prototype` (run #48, F9). */
function listOf(asks: Asks, who: string): readonly Ask[] | undefined {
  return Object.hasOwn(asks.agents, who) ? asks.agents[who] : undefined;
}

function count(asks: Asks): number {
  return asks.main.length + Object.values(asks.agents).reduce((n, list) => n + list.length, 0);
}

/** JSON with each object's keys sorted, so two spellings of one input give one digest. */
export function stable(value: unknown, depth = 0): string {
  if (depth > DEPTH) return 'null';
  if (Array.isArray(value)) return `[${value.map((v) => stable(v, depth + 1)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const doc = value as Record<string, unknown>;
    return `{${Object.keys(doc)
      .filter((k) => doc[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(doc[k], depth + 1)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** The digest a call is joined by: its tool and its input, as `PermissionRequest` and `tool.call` both carry. */
export async function askKey(tool: string, input: unknown): Promise<string> {
  return (await digestOf(`${tool}\u0000${stable(input)}`)).sha256;
}

/** `asks` without the ended ones: a prompt that stands is worth more than the wait a past one counted. */
function standing<A extends Asks>(asks: A): A {
  const open = (list: readonly Ask[]) => list.filter((ask) => ask.cleared === null);
  return { ...asks, main: open(asks.main), agents: Object.fromEntries(Object.entries(asks.agents).map(([who, list]) => [who, open(list)])) };
}

/** `asks` with one more, for an agent (`who`) or the main thread (null). At the cap the ended ones are let go, and
 *  with none ended it is counted, not held. What else the caller keeps beside the asks rides through. */
export function withAsk<A extends Asks>(held: A, who: string | null, t: number, tool: string, key: string): A {
  const asks = count(held) >= ASKS_CAP ? standing(held) : held;
  if (count(asks) >= ASKS_CAP) return { ...asks, dropped: asks.dropped + 1 };
  const ask: Ask = { id: `r3-ask:${who ?? 'main'}:${t}:${count(asks)}`, t, tool: toolKey(tool), key, cleared: null };
  if (who === null) return { ...asks, main: [...asks.main, ask] };
  return { ...asks, agents: { ...asks.agents, [who]: [...(listOf(asks, who) ?? []), ask] } };
}

/** What ended an agent's ask: its own call (by digest), or any new request. */
export type Settle = { readonly kind: 'call'; readonly key: string } | { readonly kind: 'request' };

/**
 * `asks` with `who`'s open asks (null: the main thread's) ended at `t` by `how`: a call ends the oldest open ask it matches, asked no later
 * than `t`; a request ends every open ask asked no later than `t`. The same object back when nothing ended, so
 * the caller writes nothing.
 */
export function settled<A extends Asks>(asks: A, who: string | null, t: number, how: Settle): A {
  const list = who === null ? asks.main : listOf(asks, who);
  if (list === undefined) return asks;
  let ended = false;
  const next = list.map((ask) => {
    if (ask.cleared !== null || ask.t > t) return ask;
    if (how.kind === 'call' && (ended || ask.key !== how.key)) return ask;
    ended = true;
    return { ...ask, cleared: t };
  });
  if (!ended) return asks;
  return who === null ? { ...asks, main: next } : { ...asks, agents: { ...asks.agents, [who]: next } };
}

/** `asks` with every open one ended at `t`: the plugin is going, and nothing will be there to end them. */
export function allSettled<A extends Asks>(asks: A, t: number): A {
  const ended = (list: readonly Ask[]) => list.map((ask) => (ask.cleared === null ? { ...ask, cleared: Math.max(t, ask.t) } : ask));
  return { ...asks, main: ended(asks.main), agents: Object.fromEntries(Object.entries(asks.agents).map(([who, list]) => [who, ended(list)])) };
}

/** Whether `who` has an ask open: the hooks read this before an `update`, so an agent with none costs no write. */
export function hasOpen(asks: Asks, who: string | null): boolean {
  return ((who === null ? asks.main : listOf(asks, who)) ?? []).some((ask) => ask.cleared === null);
}

/** The events the view folds for the held asks: a `blocked` at each, an answered call end at each one ended. */
export function askEvents(asks: Asks, session: string): PaneEvent[] {
  const out: PaneEvent[] = [];
  for (const [agent, list] of Object.entries(asks.agents)) {
    for (const ask of list) {
      const base = { spec: 'agent-pane-event/0.3' as const, session_id: session, agent_instance_id: agent };
      out.push({ ...base, event_id: ask.id, t_ms: ask.t, type: 'blocked', data: { block_id: ask.id, ...(ask.tool === '' ? {} : { subject: ask.tool }) } });
      // `blockSpans` pairs an answer only when it comes after its block (`t > block.t`): one in the ask's own
      // millisecond is dated a millisecond on, or the ⏸ would stand after it was answered.
      if (ask.cleared !== null) out.push({ ...base, event_id: `${ask.id}:answered`, t_ms: Math.max(ask.cleared, ask.t + 1), type: 'tool_call', data: { call_id: `${ask.id}:answered`, phase: 'end', answered: true } });
    }
  }
  return out;
}

/** The session's end as R3 holds it (`session_ended`), for the spool's `SessionEnd`. */
export interface Ended {
  readonly t: number;
  readonly reason: string;
}

/**
 * `spool-r3.jsonl`'s whole text, rebuilt from what is held (D317: one writer, so no lost lines): a
 * `PermissionRequest` per ask, the main thread's included, and the `SessionEnd`, in time order. Each line is made
 * by `spoolRecord`, the settings hook's own allow-list, from the held values as if R3 had not written them (D318):
 * a value it refuses is left out and counted. `agentTypes` names each agent's type where it is known.
 */
export function spoolText(asks: Asks, ended: Ended | null, session: string, agentTypes: ReadonlyMap<string, string>): { readonly text: string; readonly refused: number } {
  const payloads: { t: number; payload: Record<string, unknown> }[] = [];
  const ask = (who: string | null, a: Ask) => {
    const type = who === null ? undefined : agentTypes.get(who);
    payloads.push({ t: a.t, payload: { hook_event_name: 'PermissionRequest', session_id: session, ...(who === null ? {} : { agent_id: who }), tool_name: a.tool, ...(type === undefined ? {} : { agent_type: type }) } });
  };
  // Open asks only (see the header): an answered prompt left in the file would stand on the dashboard.
  for (const a of asks.main) if (a.cleared === null) ask(null, a);
  for (const [who, list] of Object.entries(asks.agents)) for (const a of list) if (a.cleared === null) ask(who, a);
  if (ended !== null) payloads.push({ t: ended.t, payload: { hook_event_name: 'SessionEnd', session_id: session, reason: ended.reason } });
  payloads.sort((a, b) => a.t - b.t);
  let refused = 0;
  let text = '';
  for (const { t, payload } of payloads) {
    const line = Number.isFinite(t) && t > 0 ? spoolRecord(payload, t) : undefined;
    if (line === undefined) refused += 1;
    else text += line;
  }
  return { text, refused };
}
