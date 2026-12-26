// Stage 5: facts and signals in, the pane's view out (pipeline §1). The layout's main input, not its only
// one: the wave and life spans read the raw `Life` beside `PaneView`, for time across agents. Totals are
// worked out here, once, and the sprite's mood is read off the signal. Pure, and takes no `now`: time
// reached it through `derive`.
//
// `atEnd` runs first, so a session's end shows here as the stop it is.
import { blockSpans, blockState, finished, stopCause, stoppedAt } from './derive.js';
import { HANDBACK } from './normalize.js';
import { TAPE } from './agent-pane-theme/words.js';
const READ_OPS = ['read', 'search', 'glob'];
const WRITE_OPS = ['edit', 'write'];
const TAPE_CELLS = 16;
const THRASHING_EDITS = 8;
/** What the sprite shows for a signal. A theme can't change it, so state reads the same on every pane. */
const DEFAULT_MOOD = {
    error: 'error',
    blocked: 'waiting',
    done: 'done',
    stalled: 'working',
    long_tool: 'working',
    working: 'working',
};
const FINDINGS = ['pending', 'known', 'unavailable'];
const isFindingsState = (value) => FINDINGS.includes(value);
function tally(rows, ops) {
    return rows.filter((row) => row.ops.some((op) => ops.includes(op))).length;
}
function fileRow({ path, ops }) {
    return {
        path,
        tape: ops
            .slice(-TAPE_CELLS)
            .map((op) => TAPE[op] ?? '')
            .join(''),
        thrashing: ops.filter((op) => WRITE_OPS.includes(op)).length >= THRASHING_EDITS,
    };
}
/** D281: from the agent's first transcript line, so its first request, and an agent that never calls a
 *  tool, have a band. `signals` says whether it is working, for `writing` (D277), rather than restating it. */
function recorder(agent, signals) {
    const { trace, tools, life } = agent;
    if (life.line_t === null)
        return null;
    const opens = [...tools.open.values()].filter(({ tool }) => tool !== HANDBACK).map(({ t }) => t);
    const { user_t: asked, assistant_t: answered } = life;
    const open = asked !== null && (answered === null || asked > answered);
    return {
        trace,
        open: opens.length > 0 ? opens.reduce((least, t) => Math.min(least, t)) : null,
        spans: blockSpans(agent).map(({ from, to, end }) => ({ from, to, end })),
        born: life.born_t ?? life.line_t, // Every event sets `born_t`, a line's included, so this is `born_t`.
        stop: finished(life) ? stoppedAt(life) : null,
        writing: open && signals.active.includes('working') && tools.open.size === 0 ? asked : null,
    };
}
export function project(agent, signals, health) {
    const { id, tokens: k, life, report, tools } = agent;
    const fresh = k.input - k.cached_input;
    const promptSide = fresh + k.cache_creation + k.cache_read;
    const skipped = health.skipped.get(id) ?? 0;
    const lostBlocks = [...(health.lostBlocks.get(id)?.values() ?? [])].reduce((sum, n) => sum + n, 0);
    const blocks = blockState(agent);
    const version = health.versions.get(id);
    const { version: _transcriptVersion, ...identity } = agent.identity;
    // Pending until the report is read, which is after the stop, and again if the agent wakes.
    const said = report?.findings;
    // A report's own word for its findings, if it is one of ours; anything else reads unavailable, never pending.
    const state = report === null || !finished(life) ? 'pending' : isFindingsState(said) ? said : 'unavailable';
    const shown = state === 'known' ? agent.findings : [];
    return {
        identity: { ...identity, version: typeof version === 'string' ? version : null, model: agent.model?.id ?? null },
        status: {
            signal: signals.signal,
            mood: DEFAULT_MOOD[signals.signal],
            block_s: signals.block_s,
            error_kind: agent.error_kind,
            stop: stopCause(life),
            // The `in tool` age is the oldest open call's, not the quiet time: a second call's event resets quiet,
            // and D136 says a call open that long (e564b54c). A stall keeps the quiet time.
            quiet_s: signals.signal === 'long_tool' ? signals.tool_s : signals.age_s,
        },
        tokens: {
            available: health.tokens,
            accuracy: skipped > 0 ? 'estimated' : k.accuracy,
            uncached_input: fresh,
            cache_creation: k.cache_creation,
            cache_read: k.cache_read,
            output: k.output,
            thinking: k.thinking,
            total_effective: fresh + k.cache_creation + k.output,
            cache_share: promptSide > 0 ? k.cache_read / promptSide : 0,
        },
        files: agent.files.map(fileRow),
        findings: {
            state,
            trust: state === 'known' ? 'agent-reported' : null,
            count: shown.length,
            cut: state === 'known' && report?.cut === true,
            items: shown.map(({ severity, title }) => ({ severity, title })),
        },
        activity: {
            tool_calls: tools.count,
            files: agent.files.length,
            reads: tally(agent.files, READ_OPS),
            writes: tally(agent.files, WRITE_OPS),
            bash: tools.bash,
            mcp: tools.mcp,
            other: tools.other,
            waited_ms: health.hooks ? blocks.waited_ms : null,
            waited_estimated: blocks.inferred,
            tally_estimated: skipped > 0 || lostBlocks > 0,
            open_block: blocks.open[0]?.subject ?? null,
            block_s: signals.block_s,
            latest: agent.latest,
            age_s: signals.age_s,
        },
        report,
        recorder: recorder(agent, signals),
    };
}
