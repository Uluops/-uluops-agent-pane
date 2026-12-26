// `⏸` in the in-session pane (main spec §11.1, R3-5; D319). Pure, with no Node in it: `build:plugin` copies it into
// the plugin, and the terminal's tests hold it to what the follower makes of a settings hook's lines. Subagents' asks
// only: the pane does not draw the main thread's.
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
import { digestOf } from './body.js';
import { toolKey } from './sanitize.js';
export const NO_ASKS = { agents: {}, dropped: 0 };
/** The most asks a session holds: they are one value, written whole on every ask. */
export const ASKS_CAP = 4096;
/** How deep `stable` walks an input before it stops: a call's input is flat, and a cycle cannot reach here. */
const DEPTH = 8;
/** `who`'s asks, read as an own property only: an id such as `constructor` or `__proto__` is an agent like any
 *  other, never a member of `Object.prototype` (run #48, F9). */
function listOf(asks, who) {
    return Object.hasOwn(asks.agents, who) ? asks.agents[who] : undefined;
}
function count(asks) {
    return Object.values(asks.agents).reduce((n, list) => n + list.length, 0);
}
/** JSON with each object's keys sorted, so two spellings of one input give one digest. */
export function stable(value, depth = 0) {
    if (depth > DEPTH)
        return 'null';
    if (Array.isArray(value))
        return `[${value.map((v) => stable(v, depth + 1)).join(',')}]`;
    if (value !== null && typeof value === 'object') {
        const doc = value;
        return `{${Object.keys(doc)
            .filter((k) => doc[k] !== undefined)
            .sort()
            .map((k) => `${JSON.stringify(k)}:${stable(doc[k], depth + 1)}`)
            .join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}
/** The digest a call is joined by: its tool and its input, as `PermissionRequest` and `tool.call` both carry. */
export async function askKey(tool, input) {
    return (await digestOf(`${tool}\u0000${stable(input)}`)).sha256;
}
/** `asks` without the ended ones: a prompt that stands is worth more than the wait a past one counted. */
function standing(asks) {
    const open = (list) => list.filter((ask) => ask.cleared === null);
    return { ...asks, agents: Object.fromEntries(Object.entries(asks.agents).map(([who, list]) => [who, open(list)])) };
}
/** `asks` with one more, for an agent (`who`). At the cap the ended ones are let go, and
 *  with none ended it is counted, not held. What else the caller keeps beside the asks rides through. */
export function withAsk(held, who, t, tool, key) {
    const asks = count(held) >= ASKS_CAP ? standing(held) : held;
    if (count(asks) >= ASKS_CAP)
        return { ...asks, dropped: asks.dropped + 1 };
    const ask = { id: `r3-ask:${who}:${t}:${count(asks)}`, t, tool: toolKey(tool), key, cleared: null };
    return { ...asks, agents: { ...asks.agents, [who]: [...(listOf(asks, who) ?? []), ask] } };
}
/**
 * `asks` with `who`'s open asks ended at `t` by `how`: a call ends the oldest open ask it matches;
 * a request ends every open ask asked no later than `t`. The same object back when nothing ended, so
 * the caller writes nothing.
 */
export function settled(asks, who, t, how) {
    const list = listOf(asks, who);
    if (list === undefined)
        return asks;
    let ended = false;
    const next = list.map((ask) => {
        if (ask.cleared !== null)
            return ask;
        // A call ends after its own ask whatever the clock says, so one stepped back does not keep the ask open (run #70).
        if (how.kind === 'call' ? ended || ask.key !== how.key : ask.t > t)
            return ask;
        ended = true;
        return { ...ask, cleared: Math.max(t, ask.t) };
    });
    if (!ended)
        return asks;
    return { ...asks, agents: { ...asks.agents, [who]: next } };
}
/** `asks` with every open one ended at `t`: the plugin is going, and nothing will be there to end them. */
export function allSettled(asks, t) {
    const ended = (list) => list.map((ask) => (ask.cleared === null ? { ...ask, cleared: Math.max(t, ask.t) } : ask));
    return { ...asks, agents: Object.fromEntries(Object.entries(asks.agents).map(([who, list]) => [who, ended(list)])) };
}
/** Whether `who` has an ask open: the hooks read this before an `update`, so an agent with none costs no write. */
export function hasOpen(asks, who) {
    return (listOf(asks, who) ?? []).some((ask) => ask.cleared === null);
}
/** The events the view folds for the held asks: a `blocked` at each, an answered call end at each one ended. */
export function askEvents(asks, session) {
    const out = [];
    for (const [agent, list] of Object.entries(asks.agents)) {
        for (const ask of list) {
            const base = { spec: 'agent-pane-event/0.3', session_id: session, agent_instance_id: agent };
            out.push({ ...base, event_id: ask.id, t_ms: ask.t, type: 'blocked', data: { block_id: ask.id, ...(ask.tool === '' ? {} : { subject: ask.tool }) } });
            // `blockSpans` pairs an answer only when it comes after its block (`t > block.t`): one in the ask's own
            // millisecond is dated a millisecond on, or the ⏸ would stand after it was answered.
            if (ask.cleared !== null)
                out.push({ ...base, event_id: `${ask.id}:answered`, t_ms: Math.max(ask.cleared, ask.t + 1), type: 'tool_call', data: { call_id: `${ask.id}:answered`, phase: 'end', answered: true } });
        }
    }
    return out;
}
