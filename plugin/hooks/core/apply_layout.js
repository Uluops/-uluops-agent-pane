import { COUNT_WORDS, DEFAULT_LABELS as LABELS, SEVERITY_MARKS, STATE_MARKS, STATE_WORDS, STOPPED_WORDS, TAPE } from './agent-pane-theme/words.js';
/** Severity comes off a report, so it can be anything: a Map, so `__proto__` is just unrated. */
const SEVERITY = new Map(Object.entries(SEVERITY_MARKS).filter(([word]) => word !== 'unrated'));
const UNRATED = SEVERITY_MARKS.unrated;
/** Most severe first. A report's word that isn't one of these is unrated, and goes last (D175). */
const RANKS = ['critical', 'high', 'medium', 'low', 'info', 'unrated'];
const rank = (severity) => {
    const at = RANKS.indexOf(severity);
    return at === -1 ? RANKS.length - 1 : at;
};
const THRASHING = { glyph: '⚠', word: 'thrashing' };
/** Spec-owned (D38, §8.2): no theme key reaches this. `done` means stopped, and nothing here can say
 *  an agent succeeded, because no source can (D57). */
const STATE = {
    working: { glyph: STATE_MARKS.working, tone: 'neutral', word: STATE_WORDS.working },
    // What is known, not a guess: a tool call has been open this long. A build and a waiting prompt
    // look alike with no hooks, so the word claims neither (D136).
    long_tool: { glyph: STATE_MARKS.long_tool, tone: 'neutral', word: STATE_WORDS.long_tool },
    done: { glyph: STATE_MARKS.done, tone: 'neutral', word: STATE_WORDS.done },
    blocked: { glyph: STATE_MARKS.blocked, tone: 'attention', word: STATE_WORDS.blocked },
    stalled: { glyph: STATE_MARKS.stalled, tone: 'warn', word: STATE_WORDS.stalled },
    error: { glyph: STATE_MARKS.error, tone: 'alert', word: STATE_WORDS.error },
};
/** The state's glyphs, which a theme's glyph may not copy (validator, aca98dfe). */
export const STATE_GLYPHS = Object.values(STATE).map(({ glyph }) => glyph);
/** How a stop came about, when it wasn't the agent handing back: said at every tier (D137). */
const STOPPED = new Map(Object.entries(STOPPED_WORDS));
/** The spec's own word for a state, which row 1 falls back to when a themed word outgrows its reserve
 *  (recorder spec §6.5). The tree's `word` is the themed one; this is the one no theme reaches. */
export function specWord(signal, stop) {
    return STATE[signal].word || (signal === 'done' ? STOPPED.get(stop) : undefined) || signal;
}
/** Every spec-owned state cell, glyph and word, for row 1's state reserve (recorder spec §6.5). */
export const SPEC_STATES = [
    ...Object.entries(STATE).map(([signal, { glyph, word }]) => ({ glyph, word: word ?? signal })),
    ...[...STOPPED.values()].map((word) => ({ glyph: STATE.done.glyph, word })),
];
/** The captions a layout's labels replace; the open pane measures `BAR_BESIDE` from `token_meter`'s. */
export const DEFAULT_LABELS = LABELS;
/** The harness's words for "no name": `fold`'s placeholder and `normalize`'s. */
const NAMELESS = ['?', 'unknown'];
/** Tokens as the meter prints them. Exported for the open pane's `BAR_BESIDE`, which measures the meter's
 *  widest row from this formatter rather than a hand-copied width (recorder spec §6.3). */
export function count(value) {
    if (value < 1000)
        return String(value);
    // 999,950 and up would round to `1000.0k`: it is `1.0M` from there.
    if (value < 999_950)
        return `${(value / 1000).toFixed(1)}k`;
    return `${(value / 1_000_000).toFixed(1)}M`;
}
/** A report's size by the meter's rounding, one copy (recorder spec §6.9): `999.9 kB` at 999,949 B and
 *  `1.0 MB` from 999,950. Decimal, as the meter's tokens are, so `1.0 kB` is 1,000 B. */
export function size(bytes) {
    if (bytes === null)
        return '—';
    const text = count(bytes);
    const unit = text.at(-1);
    return unit === 'k' || unit === 'M' ? `${text.slice(0, -1)} ${unit}B` : `${text} B`;
}
export function age(seconds) {
    if (seconds === null)
        return null;
    if (seconds < 60)
        return `${seconds}s`;
    return seconds < 3600 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds / 3600)}h`;
}
/** A Claude id, whole: family, major, an optional minor of one or two digits, an optional eight-digit date,
 *  which is never read as a minor (D284). */
const CLAUDE_ID = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?$/;
/** `claude-opus-5-5` as `opus-5.5`, `claude-haiku-4-5-20251001` as `haiku-4.5`; any other id whole, as
 *  `clean()` left it: the pane never cuts it (D284). */
export function shortModel(id) {
    const parts = CLAUDE_ID.exec(id);
    if (parts === null)
        return id;
    const [, family, major, minor] = parts;
    return minor === undefined ? `${family}-${major}` : `${family}-${major}.${minor}`;
}
function label(layout, key) {
    return layout.labels?.[key] ?? DEFAULT_LABELS[key];
}
/** A theme's emblem rows and legend, when both are there in the shapes the validator admits (§8.7), else an
 *  empty emblem. The renderer keeps only legend roles an emblem may paint, so a stray entry loses pixels. */
const NO_EMBLEM = Object.freeze({ rows: Object.freeze([]), legend: Object.freeze({}) });
/** A Doc value that is a string, else null: identity fields are data, never asserted (run #50). */
function stringOr(value) {
    return typeof value === 'string' ? value : null;
}
/** A bitmap key of the theme's sprite (`emblem` or `icon`) with the legend, or null where either is missing or
 *  not in the shape the validator admits. */
function bitmapOf(theme, key) {
    const rows = theme.sprite?.[key];
    const legend = theme.sprite?.legend;
    if (!Array.isArray(rows) || !rows.every((row) => typeof row === 'string'))
        return null;
    if (legend === null || typeof legend !== 'object' || Array.isArray(legend))
        return null;
    const roles = Object.entries(legend).filter((entry) => typeof entry[1] === 'string');
    return { rows, legend: Object.fromEntries(roles) };
}
function emblemOf(theme) {
    return bitmapOf(theme, 'emblem') ?? NO_EMBLEM;
}
/** The theme's icon, or null: an empty `icon` is none, so the archetype draws rather than a blank. */
function iconOf(theme) {
    const icon = bitmapOf(theme, 'icon');
    return icon === null || icon.rows.length === 0 ? null : icon;
}
/** D121: a theme's title, else the harness's name for the agent, so unthemed panes differ. */
export function titleOf(profile, name) {
    return profile.display?.title || (typeof name !== 'string' || NAMELESS.includes(name) ? 'Agent' : name);
}
function header(entry, identity, status, profile, plain, ordinal, ctx) {
    const { signal } = status;
    const state = STATE[signal];
    // With voice off the pane speaks plainly everywhere, status included.
    const words = plain ? {} : (profile.status_words ?? {});
    const themed = words[signal];
    const stopped = signal === 'done' ? (STOPPED.get(status.stop) ?? null) : null;
    const display = profile.display ?? {};
    const name = identity['name'];
    // Every key is always present. A profile changes values here, never the shape.
    return {
        region: 'header',
        mode: entry.mode ?? 'full',
        glyph: profile.sprite?.glyph ?? null,
        title: titleOf(profile, name),
        ordinal,
        lead: (signal === 'error' ? status.error_kind : null) || display.epigraph || null,
        name,
        version: identity.version,
        // A view with no model reads null, never undefined, whatever wrote it (run #52, A10).
        model: typeof identity.model === 'string' ? shortModel(identity.model) : null,
        task: stringOr(identity['task_summary']),
        status: {
            signal,
            glyph: state.glyph,
            tone: state.tone,
            word: state.word || stopped || themed || signal,
            error_kind: status.error_kind,
            stop: status.stop,
            // How long the state has held: a block from its prompt, an open call or a stall from the agent's last
            // event. A stall carries it so the open pane's time dropping back at the 6-hour cap says why beside it,
            // as `⏸ BLOCKED 7h` does (Alex 2026-11-23, d15).
            age: signal === 'blocked' ? age(status.block_s) : signal === 'long_tool' || signal === 'stalled' ? age(status.quiet_s) : null,
        },
        sprite: { level: entry.sprite ?? 'small', mood: status.mood, second: ctx.second ?? 0 },
        body: stringOr(identity['agent_type']),
        emblem: emblemOf(profile),
        icon: iconOf(profile),
        look: { theme_id: profile.theme_id, rung: ctx.bound?.rung ?? null, source: ctx.bound?.source ?? null },
    };
}
function tokens(entry, layout, t) {
    const mark = t.accuracy === 'exact' ? '' : '~';
    const parts = [
        ['uncached_input', t.uncached_input],
        ['cache_creation', t.cache_creation],
        ['output', t.output - t.thinking],
        ['thinking', t.thinking],
    ];
    const whole = parts.reduce((sum, [, value]) => sum + value, 0) || 1;
    return {
        region: 'token_meter',
        mode: entry.mode ?? 'full',
        label: label(layout, 'token_meter'),
        available: t.available,
        total: { value: t.total_effective, text: t.available ? mark + count(t.total_effective) : '—' },
        cache: { value: t.cache_share, text: t.available ? `${Math.round(t.cache_share * 100)}%` : '—' },
        segments: parts.map(([component, value]) => ({ component, value, share: value / whole, text: count(value) })),
    };
}
function files(entry, layout, rows) {
    const limit = entry.limit ?? rows.length;
    const shown = rows.slice(0, limit);
    const marks = Object.entries(TAPE).filter(([, glyph]) => shown.some(({ tape }) => tape.includes(glyph)));
    return {
        region: 'file_ledger',
        mode: entry.mode ?? 'full',
        label: label(layout, 'file_ledger'),
        count: rows.length,
        rows: shown,
        more: Math.max(0, rows.length - limit),
        key: [...marks.map(([word, glyph]) => ({ glyph, word })), ...(shown.some(({ thrashing }) => thrashing) ? [THRASHING] : [])],
    };
}
// D228: the one region function that reads a slice not its own, as `band()` does. The card draws its
// verdict from the findings region, since `report` belongs to the largest tier only (`layoutRules`).
function findings(entry, layout, f, r) {
    const limit = entry.limit ?? f.items.length;
    // A stable sort, so findings of one severity keep the order the report gave them.
    const sorted = [...f.items].sort((a, b) => rank(a.severity) - rank(b.severity));
    const tally = RANKS.map((word, at) => ({
        glyph: SEVERITY.get(word) ?? UNRATED,
        word,
        count: sorted.filter(({ severity }) => rank(severity) === at).length,
    })).filter(({ count }) => count > 0);
    const text = f.state === 'known' ? `${f.count}${f.cut ? '+' : ''} ${COUNT_WORDS.reported}` : f.state === 'pending' ? COUNT_WORDS.pending : COUNT_WORDS.uncounted;
    return {
        region: 'findings',
        mode: entry.mode ?? 'full',
        label: label(layout, 'findings'),
        state: f.state,
        count: f.count,
        // Findings exist only once an agent reports, so until then there is no number to show. `reported`
        // is the trust mark: it says who claims a count, at every tier, with no key to remove it. With no
        // count there is no claim to mark, so the word says why there is none (D179): not read yet, or
        // read with no block the pane knows, which is every built-in agent's report.
        text,
        brief: f.state === 'known' ? text : `findings ${text}`,
        trust: f.trust,
        cut: f.cut === true,
        tally,
        rows: sorted.slice(0, limit).map(({ severity, title }) => ({ glyph: SEVERITY.get(severity) ?? UNRATED, severity, title })),
        verdict: typeof r?.verdict_summary === 'string' && r.verdict_summary !== '' ? r.verdict_summary : null,
        source: r?.source ?? null,
    };
}
function counters(entry, layout, a) {
    const waited = a.waited_ms === null ? '—' : `${a.waited_estimated ? '~' : ''}${(a.waited_ms / 1000).toFixed(1)}s`;
    return {
        region: 'counters',
        mode: entry.mode ?? 'full',
        label: label(layout, 'counters'),
        tally: {
            tool_calls: a.tool_calls,
            files: a.files,
            reads: a.reads,
            writes: a.writes,
            bash: a.bash,
            mcp: a.mcp,
            other: a.other,
            estimated: a.tally_estimated,
        },
        waited_ms: a.waited_ms,
        waited_text: waited,
        open_block: a.open_block,
        block_age: age(a.block_s),
        latest: a.latest,
        age: age(a.age_s),
    };
}
/** A reference only. Reading it is I/O, so the shell does that and hands `paint` the body. */
function report(entry, layout, r) {
    return {
        region: 'report',
        mode: entry.mode ?? 'full',
        label: label(layout, 'report'),
        ready: r?.ready ?? false,
        ref: r?.ref ?? null,
        bytes: r?.bytes ?? null,
        store: r?.store ?? null,
        sha256_prefix: r?.sha256_prefix ?? null,
        verdict_summary: r?.verdict_summary ?? null,
        source: r?.source ?? null,
        size: size(r?.bytes ?? null),
    };
}
function band(entry, r, view) {
    // `items` is empty until the findings are known, which is after the stop (`project`): the gate.
    const [first] = [...view.findings.items].sort((a, b) => rank(a.severity) - rank(b.severity));
    return {
        region: 'recorder',
        mode: entry.mode ?? 'full',
        ...r,
        worst: first === undefined ? null : RANKS[rank(first.severity)],
        estimated: view.tokens.accuracy === 'estimated',
        partial: view.activity.tally_estimated,
        tokens: view.tokens.available,
        hooks: view.activity.waited_ms !== null,
    };
}
export function applyLayout(layout, view, profile, ctx) {
    const tier = layout.tiers.find(({ id }) => id === ctx.tier);
    if (tier === undefined)
        throw new Error(`the layout has no tier ${ctx.tier}`);
    // With no transcript line read yet there is no band (D281), and so no node: the regions below sit where they did.
    const entries = tier.regions.filter((entry) => entry.region !== 'recorder' || view.recorder !== null);
    const regions = entries.map((entry) => {
        switch (entry.region) {
            case 'header':
                return header(entry, view.identity, view.status, profile, layout.voice === false, ctx.ordinal ?? null, ctx);
            case 'token_meter':
                return tokens(entry, layout, view.tokens);
            case 'file_ledger':
                return files(entry, layout, view.files);
            case 'findings':
                return findings(entry, layout, view.findings, view.report);
            case 'counters':
                return counters(entry, layout, view.activity);
            case 'report':
                return report(entry, layout, view.report);
            case 'recorder': {
                // `entries` dropped the region when there is no band, so this never throws; it narrows the type.
                const recorder = view.recorder;
                if (recorder === null)
                    throw new Error('a recorder region with no recorder view');
                return band(entry, recorder, view);
            }
        }
    });
    return {
        spec: 'agent-pane-tree/0.1',
        tier: ctx.tier,
        voice: Boolean(tier.voice) && (layout.voice ?? true),
        surface: layout.surface ?? 'theme',
        regions,
    };
}
