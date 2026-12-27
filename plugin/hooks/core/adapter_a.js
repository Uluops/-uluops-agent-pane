// Adapter A (main spec §5.1, §11.1 R3-2; D316): the in-session pane's engine events in, event-0.3 events out,
// at the seam between `normalize` and `fold` (§4). Pure, like `normalize`: no clock, no I/O, it never changes
// what it is given, and it runs in a Claude Code hooks module, so it reaches no Node (the plugin's copy of the
// core is checked for that by `scripts/build-plugin.mjs`).
//
// The plugin turns each engine event into an `EngineEvent` below, stamps it with `$.clock.now()`, and keeps
// the carry and the events in `$.state`, so a hot reload, which resets module variables, keeps them (R3-0).
//
// One source per agent (D316): an agent is this adapter's only when its `agent.spawn` was seen. Steps, tool
// calls and ends of any other agent (one that started before the pane loaded, or before a reload that lost
// its spawn) make nothing here; R3-3 catches those up from their transcripts. That rule is what keeps the
// two sources' events apart, since `fold`'s dedupe is by id (U5) and a mix for one agent would count twice.
// Event ids also carry `:A:`, but that alone is not a guarantee: the gate takes any non-empty tool id, so a
// transcript id spelled `A:toolu_x` makes the same id (run #47).
//
// The main loop (no `agentId`) makes nothing: R1 draws the main thread from its own signals (ingest D147),
// not as an event-0.3 agent.
import { collapse, FILE_TOOLS, modelOf, PATH_KEY, relative } from './normalize.js';
import { clean, cleanAll } from './sanitize.js';
export const EMPTY_ADAPTER = { agents: {} };
const NONE = { input: 0, cache_creation: 0, cache_read: 0, output: 0 };
const count = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
export function spentOf(usage) {
    return {
        input: count(usage.input_tokens),
        cache_creation: count(usage.cache_creation_input_tokens),
        cache_read: count(usage.cache_read_input_tokens),
        output: count(usage.output_tokens),
    };
}
const plus = (a, b) => ({
    input: a.input + b.input,
    cache_creation: a.cache_creation + b.cache_creation,
    cache_read: a.cache_read + b.cache_read,
    output: a.output + b.output,
});
const less = (a, b) => ({
    input: Math.max(0, a.input - b.input),
    cache_creation: Math.max(0, a.cache_creation - b.cache_creation),
    cache_read: Math.max(0, a.cache_read - b.cache_read),
    output: Math.max(0, a.output - b.output),
});
const anything = (s) => s.input + s.cache_creation + s.cache_read + s.output > 0;
/** The label `normalize` gives a spawn (`spawned`): the agent type as its name, the description as the task. */
function spawnedData(agent) {
    const task = agent.task !== '' ? { task_summary: clean(collapse(agent.task), 200) } : {};
    return { agent: { name: clean(agent.name, 128) }, ...task };
}
function tokenEvent(agent, key, spent, t, span, model) {
    // `exact`: per-step usage equals the deduped transcript sum (M1, §10), so nothing here is estimated.
    return { type: 'token_delta', agent, key, data: { ...spent, accuracy: 'exact', ...span, ...modelOf(model) }, t };
}
function toolEvents(agent, id, event) {
    const call = event.toolUseId;
    if (event.phase === 'end')
        return [{ type: 'tool_call', agent: id, key: `${call}:end`, data: { call_id: call, phase: 'end' }, t: event.t }];
    const made = [{ type: 'tool_call', agent: id, key: `${call}:start`, data: { call_id: call, tool: event.tool, phase: 'start' }, t: event.t }];
    const op = Object.hasOwn(FILE_TOOLS, event.tool) ? FILE_TOOLS[event.tool] : undefined;
    const key = (Object.hasOwn(PATH_KEY, event.tool) ? PATH_KEY[event.tool] : undefined) ?? 'file_path';
    const path = event.input?.[key];
    if (op !== undefined && typeof path === 'string' && path !== '') {
        made.push({ type: 'file_touched', agent: id, key: `${call}:file`, data: { path: relative(path, agent.cwd), op }, t: event.t });
    }
    return made;
}
/** A turn's end: its stop, an error before it when the API ended it, and whatever its steps did not emit. */
function completeEvents(agent, id, event) {
    const made = [];
    if (event.usage !== undefined) {
        const left = less(spentOf(event.usage), agent.spent[event.turnId] ?? NONE);
        if (anything(left))
            made.push(tokenEvent(id, `tok:${event.turnId}:end`, left, event.t, {}, event.usage.model));
    }
    if (event.reason === 'error')
        made.push({ type: 'agent_error', agent: id, key: `err:${event.turnId}`, data: { kind: 'api_error' }, t: event.t });
    const data = event.reason === 'aborted' ? { interrupted: true } : {};
    made.push({ type: 'agent_done', agent: id, key: `stop:${event.turnId}`, data, t: event.t });
    return made;
}
function withAgent(carry, id, agent) {
    return { agents: { ...carry.agents, [id]: agent } };
}
function step(carry, event) {
    if (event.kind === 'session_end') {
        return { carry, made: [{ type: 'session_ended', agent: 'session', key: `end:${event.t}`, data: { reason: clean(event.reason || 'unknown', 60) }, t: event.t }] };
    }
    const id = event.agentId;
    if (typeof id !== 'string' || id === '' || id === 'session')
        return { carry, made: [] };
    const known = Object.hasOwn(carry.agents, id) ? carry.agents[id] : undefined;
    if (event.kind === 'spawn') {
        if (known !== undefined)
            return { carry, made: [] };
        const name = collapse(event.subagentType).trim();
        const agent = { name: name === '' ? 'unknown' : name, task: event.description, cwd: event.cwd, turns: [], spent: {} };
        return { carry: withAgent(carry, id, agent), made: [{ type: 'agent_spawned', agent: id, key: `start:${event.toolUseId}`, data: spawnedData(agent), t: event.t }] };
    }
    if (known === undefined)
        return { carry, made: [] };
    switch (event.kind) {
        case 'turn_start': {
            if (known.turns.includes(event.turnId))
                return { carry, made: [] };
            const next = withAgent(carry, id, { ...known, turns: [...known.turns, event.turnId] });
            // A later run of the loop is a wake: `normalize` reads it from a second plain prompt line.
            const made = known.turns.length === 0 ? [] : [{ type: 'agent_spawned', agent: id, key: `start:${event.turnId}`, data: spawnedData(known), t: event.t }];
            return { carry: next, made };
        }
        case 'step': {
            if (event.usage === null)
                return { carry, made: [] };
            const spent = spentOf(event.usage);
            if (!anything(spent))
                return { carry, made: [] };
            const sum = plus(known.spent[event.turnId] ?? NONE, spent);
            const next = withAgent(carry, id, { ...known, spent: { ...known.spent, [event.turnId]: sum } });
            const at = Math.min(Math.max(event.first, event.from), event.t);
            const span = { from_ms: Math.min(event.from, at), to_ms: event.t };
            return { carry: next, made: [tokenEvent(id, `tok:${event.turnId}:${event.index}`, spent, at, span, event.usage.model)] };
        }
        case 'tool':
            return { carry, made: toolEvents(known, id, event) };
        case 'complete': {
            const { [event.turnId]: _done, ...open } = known.spent;
            return { carry: withAgent(carry, id, { ...known, spent: open }), made: completeEvents(known, id, event) };
        }
    }
}
/** How many events of one agent are held before its spawn is answered. An agent from before the load never has one, so
 *  this is also all it costs. */
export const EARLY_CAP = 64;
export const tooEarly = (held) => held !== undefined && held.heard > EARLY_CAP;
/** Holds one event of an agent not known yet. `cwd`: the session's, which a spawn that names none has too. */
export function early(held, event, session, cwd) {
    const before = held ?? { carry: { name: 'unknown', task: '', cwd, turns: [], spent: {} }, events: [], since: event.t, heard: 0 };
    const heard = Math.min(before.heard + 1, EARLY_CAP + 1);
    if (heard > EARLY_CAP)
        return { ...before, events: [], heard };
    const made = adapt({ agents: { [event.agentId]: before.carry } }, event, session);
    return { carry: made.carry.agents[event.agentId] ?? before.carry, events: [...before.events, ...made.events], since: Math.min(before.since, event.t), heard };
}
/** The spawn, then what was heard before its answer: dated no later than that, so it is still the agent's first event. */
export function spawnedOver(held, event, session) {
    const made = adapt(EMPTY_ADAPTER, held === undefined ? event : { ...event, t: Math.min(event.t, held.since) }, session);
    const carry = made.carry.agents[event.agentId] ?? null;
    if (held === undefined || carry === null)
        return { carry, events: made.events };
    return { carry: { ...carry, turns: held.carry.turns, spent: held.carry.spent }, events: [...made.events, ...held.events] };
}
/** One engine event and the carry in, the next carry and its event-0.3 events out. */
export function adapt(carry, event, session) {
    const result = step(carry, event);
    const events = result.made.map(({ type, agent, key, data, t }) => {
        const made = {
            spec: 'agent-pane-event/0.3',
            event_id: `${session.slice(0, 8)}:${agent}:A:${key}`,
            t_ms: Math.max(0, Math.round(t)),
            session_id: session,
            agent_instance_id: agent,
            type,
            data,
        };
        return cleanAll(made);
    });
    return { carry: result.carry, events };
}
