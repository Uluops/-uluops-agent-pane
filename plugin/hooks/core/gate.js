/** What a view can't do while a source is stopped, in the order both views say it. */
export const STOPPED_SOURCES = [
    ['lines', 'read transcript lines'],
    ['tokens', 'read token counts'],
    ['tools', 'read tool calls'],
    ['names', 'read agent names'],
];
const COUNTERS = [
    'input_tokens',
    'output_tokens',
    'cache_read_input_tokens',
    'cache_creation_input_tokens',
];
const VERSION = /^\d+\.\d+\.\d+$/;
/** A tool's name comes from a transcript, so it prints only if it can carry nothing else. */
const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/;
export function isDoc(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function blocksOf(line) {
    const content = isDoc(line['message']) ? line['message']['content'] : undefined;
    return Array.isArray(content) ? content.filter(isDoc) : [];
}
/** The only types `normalize` reads. */
export function isRead(line) {
    return line['type'] === 'user' || line['type'] === 'assistant';
}
/**
 * A line of another type that holds `usage` is a lost assistant line: 0 of 90,164 real ones
 * do. `message` alone proves nothing, since every real `api-request-blob` has one.
 */
export function carriesUsage(line) {
    return !isRead(line) && isDoc(line['message']) && isDoc(line['message']['usage']);
}
function isId(value) {
    return typeof value === 'string' && value !== '';
}
function isCount(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
export function lineTime(line) {
    return typeof line['timestamp'] === 'string' ? Date.parse(line['timestamp']) : NaN;
}
function contentOf(line) {
    return isDoc(line['message']) ? line['message']['content'] : undefined;
}
function hasContent(line) {
    const content = contentOf(line);
    return typeof content === 'string' || Array.isArray(content);
}
/** The field a tool block lacks, if any. */
function blockFault(block) {
    if (block['type'] === 'tool_use') {
        if (!isId(block['id']))
            return 'tool_use.id';
        return isId(block['name']) ? undefined : 'tool_use.name'; // The schema's `tool` can't be empty.
    }
    if (block['type'] === 'tool_result' && !isId(block['tool_use_id']))
        return 'tool_result.tool_use_id';
    return undefined;
}
function badBlocks(line) {
    return blocksOf(line).filter((block) => blockFault(block) !== undefined);
}
/** What each bad block was: a call by its tool's name where that's readable, or a result. */
export function lostBlocks(line) {
    return badBlocks(line).map((block) => {
        if (block['type'] === 'tool_result')
            return 'tool result';
        const { name } = block;
        return typeof name === 'string' && TOOL_NAME.test(name) ? name : 'unnamed tool';
    });
}
/** Each faulted source and the first field that did it. Fixed text from here, so it can print. */
export function faultsOf(line) {
    const faults = new Map();
    const note = (source, field) => {
        if (!faults.has(source))
            faults.set(source, field);
    };
    if (Number.isNaN(lineTime(line)))
        note('lines', 'timestamp');
    if (!isId(line['uuid']))
        note('lines', 'uuid');
    if (line['type'] === 'assistant') {
        const message = isDoc(line['message']) ? line['message'] : {};
        const usage = isDoc(message['usage']) ? message['usage'] : {};
        if (!isId(message['id']))
            note('tokens', 'message.id');
        const missing = COUNTERS.find((key) => !isCount(usage[key]));
        if (missing !== undefined)
            note('tokens', `usage.${missing}`);
    }
    // No content, no blocks: a renamed `content` would otherwise read as a line with no tool calls.
    if (!hasContent(line))
        note('tools', 'message.content');
    const [bad] = badBlocks(line);
    if (bad !== undefined)
        note('tools', blockFault(bad) ?? 'tool block');
    return faults;
}
/** The line with its bad parts off, or undefined if what's left can't be read for what it is. */
function shaped(line, faults) {
    if (faults.has('lines') || !hasContent(line))
        return undefined;
    const bad = new Set(badBlocks(line));
    if (bad.size === 0 && !faults.has('tokens'))
        return line;
    const content = contentOf(line);
    const kept = Array.isArray(content) ? content.filter((block) => !bad.has(block)) : content;
    // A user line left with no result would read as a plain one: a false wake.
    const isResult = (block) => isDoc(block) && block['type'] === 'tool_result';
    if (Array.isArray(content) && Array.isArray(kept) && content.some(isResult) && !kept.some(isResult))
        return undefined;
    const message = { ...line['message'], content: kept };
    if (faults.has('tokens'))
        delete message['usage']; // The meter has stopped; its counters aren't to be read.
    return { ...line, message };
}
export class ShapeGate {
    /** Each stopped source and the field that stopped it first. */
    stopped = new Map();
    /** Checked before it prints: it comes from a transcript. */
    version = 'unknown';
    /** By agent, because one that resumes on a changed format would hide behind the others. */
    seen = new Map();
    stop(source, field) {
        if (!this.stopped.has(source))
            this.stopped.set(source, field);
    }
    /** Takes one parsed line, or undefined for one that didn't parse. Returns what goes on to `normalize`. */
    admit(agent, line) {
        const seen = this.seen.get(agent) ?? { lines: 0, recognised: 0, users: 0, assistants: 0 };
        this.seen.set(agent, seen);
        seen.lines += 1;
        if (line === undefined)
            return undefined;
        this.noteVersion(line);
        if (!isRead(line)) {
            // `assistant` renamed alone would otherwise leave user lines recognised and the meter at zero.
            if (carriesUsage(line))
                this.stop('tokens', 'usage on another line type');
            return undefined;
        }
        if (line['type'] === 'user')
            seen.users += 1;
        else
            seen.assistants += 1;
        const faults = faultsOf(line);
        for (const [source, field] of faults)
            this.stop(source, field);
        const kept = shaped(line, faults);
        if (kept !== undefined)
            seen.recognised += 1;
        return kept;
    }
    /** Every real meta.json names its agent (1,945 of 1,945). `finished` is absent until true, so it isn't checked. */
    checkMeta(meta) {
        if (!isDoc(meta))
            this.stop('names', 'meta.json shape');
        else if (typeof meta['agentType'] !== 'string')
            this.stop('names', 'agentType');
    }
    /** A main-transcript line that may hold a tool call, or undefined if it didn't parse. It makes no record. */
    checkMain(line) {
        if (line === undefined) {
            this.stop('tools', 'main transcript line');
            return;
        }
        const [bad] = badBlocks(line);
        if (bad !== undefined)
            this.stop('tools', blockFault(bad) ?? 'tool block');
    }
    noteVersion(line) {
        if (typeof line['version'] === 'string' && VERSION.test(line['version']))
            this.version = line['version'];
    }
    /**
     * What an agent shows of a lost source, if any does: lines arrive and none can make an event, or
     * assistant lines arrive with no user line before them, since `user` renamed alone carries no
     * `usage` to trip `admit`. Every real agent opens on a user line (1,955 of 1,955 have one), so
     * neither can flicker.
     */
    get lost() {
        for (const { lines, recognised, users, assistants } of this.seen.values()) {
            if (lines > 0 && recognised === 0)
                return 'no line recognised';
            if (assistants > 0 && users === 0)
                return 'no user line';
        }
        return undefined;
    }
}
