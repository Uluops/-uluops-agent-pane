// Catch-up from a transcript for the in-session pane (main spec §11.1, R3-3; D316). An agent that started
// before the pane loaded (a session that ran before the plugin, or before a hot reload) was never seen
// spawning, so Adapter A holds nothing for it; its transcript is read instead, once, whole, through the same
// shape gate and `normalize` the follower uses. Pure: the plugin reads the files over `$.fs` and hands the
// text here, so this module has no Node in it and is copied into the plugin by `build:plugin`.
//
// It follows `Ingest`'s path for one agent file read to its end (`src/ingest.ts`: `takeLine`, `pass`,
// `readMeta`), so the events it makes are the events the follower makes from the same bytes, and the test
// holds the two equal. What differs, and why:
//   - The file comes whole, in one `$.fs.read`. There is no tail to hold back: every line up to
//     the last newline is passed on, marked with its message's last stamp (D279) over the whole read.
//   - meta.json is read first, so the start line is named when it is read and no late start is sent.
//   - A file over `TRANSCRIPT_CAP` is never read (`$.fs.read` rejects it): the plugin draws that agent `~`
//     with a notice, and nothing here is called. Never a partial read.
import { bodyOf, capped } from './body.js';
import { atEnd, finished as stoppedLife, stoppedAt } from './derive.js';
import { foldAll, NO_FACTS } from './fold.js';
import { carriesUsage, isDoc, isRead, lostBlocks, ShapeGate } from './gate.js';
import { FORK_PROMPT, forkStep, isStart, marked, opensFork } from './lines.js';
import { collapse, EMPTY_CARRY, normalize } from './normalize.js';
import { clean } from './sanitize.js';
/** One `$.fs.read` takes at most 4 MiB. 2.1.354 can read a larger file by ranges; this reads none, so a larger transcript is
 *  not caught up. */
export const TRANSCRIPT_CAP = 4 * 1024 * 1024;
function parse(text) {
    try {
        const value = JSON.parse(text);
        return isDoc(value) ? value : undefined;
    }
    catch {
        return undefined;
    }
}
/**
 * The agent's name from meta.json, as it may be drawn: collapsed, cleaned (§7.4) and capped as `normalize` caps
 * `agent_spawned`'s name, or null when meta.json gives none (run #47: the raw name was kept in `$.state`).
 */
export function nameOf(meta) {
    if (!isDoc(meta) || typeof meta['agentType'] !== 'string')
        return null;
    const name = meta['agentType'];
    return clean(name === '' ? 'unknown' : collapse(name), 128); // `normalize`'s `spawned` rule, exactly.
}
/** meta.json as `Ingest.readMeta` reads it: the name and task, and whether the agent has finished. */
function joinedOf(meta, gate) {
    if (meta === undefined)
        return { finished: false };
    gate.checkMeta(meta);
    if (!isDoc(meta))
        return { finished: false };
    const { agentType, description, finished } = meta;
    const joined = typeof agentType === 'string' ? { agent: { name: agentType }, ...(typeof description === 'string' ? { task_summary: description } : {}) } : undefined;
    return { ...(joined === undefined ? {} : { joined }), finished: finished === true };
}
/**
 * One agent's transcript, read whole, to event-0.3 events. A line counts only at its newline, as `Tail`
 * reads it, so a half-written last line waits. Never throws: what cannot be read is counted.
 */
export function catchUp(input) {
    const gate = new ShapeGate();
    const { joined, finished } = joinedOf(input.meta, gate);
    const end = input.text.lastIndexOf('\n');
    const whole = end === -1 ? '' : input.text.slice(0, end);
    const unfinished = input.text.length - (end + 1);
    const records = [];
    const lost = {};
    let skipped = 0;
    // A fork's inherited lines are its parent's (D298, D355): they make nothing here, its body included.
    // With no meta.json to say so, its own prompt does (ship run #77).
    const opens = (text) => {
        const line = text.includes(FORK_PROMPT) ? parse(text) : undefined;
        return line !== undefined && opensFork(line);
    };
    const isFork = isDoc(input.meta) ? input.meta['isFork'] === true : whole.split('\n').some(opens);
    let fork = 'unread';
    const own = [];
    // A split on the newline character is a split on its byte: 0x0A never occurs inside a UTF-8 sequence.
    for (const text of whole === '' ? [] : whole.split('\n')) {
        if (text === '')
            continue; // A blank line says nothing, so it costs nothing (`Tail`).
        let parsed = parse(text);
        if (parsed !== undefined) {
            const step = forkStep(fork, parsed, isFork);
            fork = step.state;
            if (step.line === undefined)
                continue;
            parsed = step.line;
        }
        own.push(text);
        const line = gate.admit(input.agent, parsed);
        if (parsed !== undefined && !isRead(parsed)) {
            if (carriesUsage(parsed))
                skipped += 1;
            continue;
        }
        const kinds = parsed === undefined ? [] : lostBlocks(parsed);
        for (const kind of kinds)
            lost[kind] = (lost[kind] ?? 0) + 1;
        if (line === undefined) {
            if (kinds.length === 0)
                skipped += 1;
            continue;
        }
        const base = { event: 'line', session_id: input.session, agent: input.agent, line };
        records.push(isStart(line) && joined !== undefined ? { ...base, joined } : base);
    }
    // The `finished` flip first, where `Ingest.poll` puts it: meta.json is read before the agent's lines. Then
    // the lines, each assistant line carrying its message's last stamp over the whole read (D279).
    const stages = finished && input.metaMtimeMs !== undefined
        ? [{ event: 'Finished', t_recv: input.metaMtimeMs / 1000, payload: { session_id: input.session, agent_id: input.agent } }]
        : [];
    for (const record of marked(records))
        stages.push(record);
    let carry = EMPTY_CARRY;
    const events = [];
    for (const record of stages) {
        const next = normalize(record, carry);
        carry = next.carry;
        for (const event of next.events)
            events.push(event); // A loop: a spread of a long agent's events can overflow the stack.
    }
    // The body from the lines read (R3-5): the follower reads it only once a stop has landed, but the pane
    // shows a stalled agent's too (D100), so it is kept whatever the agent's state; `report_ready` is made for a
    // stopped agent only, by the plugin (it measures with `crypto.subtle`, which is async).
    const read = bodyOf(own);
    const body = read.ok ? { ...read.body, ...capped(read.body.text) } : null;
    const facts = foldAll(NO_FACTS, events);
    const raw = facts.instances.get(input.agent);
    const life = raw === undefined ? undefined : atEnd(raw, facts.ends).life;
    return {
        events,
        body,
        bodyText: read.ok ? read.body.text : null,
        done: life !== undefined && stoppedLife(life),
        reportAt: (read.ok ? read.body.lastMs : null) ?? (life === undefined ? null : stoppedAt(life)) ?? 0,
        name: nameOf(input.meta),
        skipped,
        lostBlocks: lost,
        // `lost` too, as `Ingest.health` counts it: lines that are read as nothing stop no source by themselves (ship run #76).
        stopped: { ...(gate.lost === undefined ? {} : { lines: gate.lost }), ...Object.fromEntries(gate.stopped) },
        unfinished,
    };
}
