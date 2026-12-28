// Stage 7: a pane's view in, what it shows at its tier out (layout spec §2). Pure, and takes no width:
// the tier decides content, so a title's length can't decide whether a fact is in the tree. Width and
// name length do decide what is drawn of it (D285). The tree's shape is
// what a painter may truncate by (D83): `status` never clips, `tally` prints whole or not at all, and
// every other text may clip. Each region function sees only its own slice of the view, but for `band`
// and, for the card's verdict, `findings` (D228); only the header sees the profile, so no theme text
// enters a data region's node. A theme reaches a data region only in `paint`, as the caption over it or
// the report's closing (`regions.ts`, recorder spec §6.10).
//
// Rounding is JavaScript's, ties up: the Python prototype's printf rounds them to even, so `1250` is
// `1.3k` here and `1.2k` there. Every painter prints the tree's text, so this is the one rounding.
import type { Tier } from './arrange.js';
import type { Signal, StopCause } from './derive.js';
import type { FindingsState, PaneView, RecorderView } from './project.js';
import type { Binding, Theme } from './resolve.js';
import type { Emblem, Icon } from './sprite.js';
import { COUNT_WORDS, DEFAULT_LABELS as LABELS, SEVERITY_MARKS, STATE_MARKS, STATE_WORDS, STOPPED_WORDS, TAPE, type Source } from '@uluops/agent-pane-theme/words';

type Region = 'header' | 'token_meter' | 'file_ledger' | 'findings' | 'counters' | 'report' | 'recorder';
/** The band takes no caption: its lane words name it (recorder spec §4). */
type Labelled = Exclude<Region, 'header' | 'recorder'>;
export type Mode = 'inline' | 'line' | 'full';
export type Tone = 'neutral' | 'attention' | 'warn' | 'alert';

export interface RegionEntry {
  readonly region: Region;
  readonly mode?: Mode;
  readonly limit?: number;
  readonly sprite?: string;
}

export interface LayoutTier extends Tier {
  readonly voice?: boolean;
  readonly regions: readonly RegionEntry[];
}

export interface Layout {
  readonly tiers: readonly LayoutTier[];
  readonly labels?: Readonly<Partial<Record<Labelled, string>>>;
  readonly surface?: 'theme' | 'host';
  readonly voice?: boolean;
}

export interface PaneContext {
  readonly tier: string;
  /** `2`, `3` … when agents share a name, from `ordinals` (a look proves a name, not a definition). */
  readonly ordinal?: number | null;
  /** The whole second of the frame, for the `waiting` body's alternation (§8.7). Absent, 0. */
  readonly second?: number;
  /** How the theme was bound, for the open pane's look rule (D293). Absent, the rule says no theme matched. */
  readonly bound?: Omit<Binding, 'theme'>;
}

/** The open pane's look rule's facts (D293): the theme's id, and the rung and source that bound it, or null
 *  for both where no theme matched and `archetype/default` was the fall-back. */
export interface LookNode {
  readonly theme_id: string;
  readonly rung: Binding['rung'];
  readonly source: Binding['source'];
}

export interface HeaderNode {
  readonly region: 'header';
  readonly mode: Mode;
  readonly glyph: string | null;
  readonly title: string;
  readonly ordinal: number | null;
  /** The theme's epigraph, or on `error` what went wrong: a fact a person can act on (D107). */
  readonly lead: string | null;
  readonly name: string;
  readonly version: string | null;
  /** The model as drawn, the short form of `PaneView.identity.model` (`opus-5.5`), or that id whole when it
   *  has none (D284). Null before the first response names one. */
  readonly model: string | null;
  readonly task: string | null;
  readonly status: {
    readonly signal: Signal;
    readonly glyph: string;
    readonly tone: Tone;
    readonly word: string;
    readonly error_kind: string | null;
    readonly stop: StopCause | null;
    readonly age: string | null;
  };
  readonly sprite: { readonly level: string; readonly mood: string; readonly second: number };
  /** The archetype whose body draws (D328), from `agent_type`; null draws `default`'s. */
  readonly body: string | null;
  /** The bound theme's emblem with its legend (§8.7); empty rows where it has none, as an archetype has, so the
   *  header's shape never depends on the theme (D18). */
  readonly emblem: Emblem;
  /** The bound theme's `sprite.icon` through its legend (§8.7, U20b), drawn in place of body and emblem; null
   *  where the theme has none, so the archetype draws (D331). */
  readonly icon: Icon | null;
  readonly look: LookNode;
}

export interface TokenNode {
  readonly region: 'token_meter';
  readonly mode: Mode;
  readonly label: string;
  readonly available: boolean;
  readonly total: { readonly value: number; readonly text: string };
  readonly cache: { readonly value: number; readonly text: string };
  readonly segments: readonly {
    readonly component: string;
    readonly value: number;
    readonly share: number;
    readonly text: string;
  }[];
}

export interface FilesNode {
  readonly region: 'file_ledger';
  readonly mode: Mode;
  readonly label: string;
  readonly count: number;
  readonly rows: PaneView['files'];
  readonly more: number;
  /** The marks the shown rows use, each with its word, in a fixed order: the header's key (D175). */
  readonly key: readonly Key[];
}

/** A glyph and what it stands for, printed together so nobody has to guess (D175). */
export interface Key {
  readonly glyph: string;
  readonly word: string;
}

export interface FindingsNode {
  readonly region: 'findings';
  readonly mode: Mode;
  readonly label: string;
  readonly state: FindingsState;
  readonly count: number;
  /** Beside the `FINDINGS` caption: `2 reported`, `pending` or `not counted` (D179). */
  readonly text: string;
  /** Where no caption names the line, a card or a row: a count as is, else `findings pending` (D179). */
  readonly brief: string;
  readonly trust: PaneView['findings']['trust'];
  /** The count is a floor, so each severity's is too. */
  readonly cut: boolean;
  /** Every finding, counted by severity, most severe first, leaving out what has none: the header's key,
   *  and what the rows a tier cuts off were (D175). */
  readonly tally: readonly (Key & { readonly count: number })[];
  /** Most severe first, the report's order kept within a severity (D175). */
  readonly rows: readonly { readonly glyph: string; readonly severity: unknown; readonly title: string }[];
  /** The report's verdict and where it sits, for the card, which has no report region (recorder spec
   *  §6.8, D228): the same values the report node reads, from the same `PaneView.report`. */
  readonly verdict: string | null;
  readonly source: Source | null;
}

export interface CountersNode {
  readonly region: 'counters';
  readonly mode: Mode;
  readonly label: string;
  /** One group (D83): a `+n` cut off alone would make the counts beside it read as complete. */
  readonly tally: {
    readonly tool_calls: number;
    readonly files: number;
    readonly reads: number;
    readonly writes: number;
    readonly bash: number;
    readonly mcp: number;
    readonly other: number;
    readonly estimated: boolean;
  };
  readonly waited_ms: number | null;
  readonly waited_text: string;
  readonly open_block: unknown;
  readonly block_age: string | null;
  readonly latest: string | null;
  readonly age: string | null;
}

export interface ReportNode {
  readonly region: 'report';
  readonly mode: Mode;
  readonly label: string;
  readonly ready: boolean;
  readonly ref: string | null;
  readonly bytes: number | null;
  readonly store: string | null;
  readonly sha256_prefix: string | null;
  readonly verdict_summary: unknown;
  /** Where the verdict and the body sit (recorder spec §6.6): drawn before every verdict. */
  readonly source: Source | null;
  /** `812 B`, `9.1 kB`, `1.0 MB`, by the meter's rounding; `—` with no byte count (recorder spec §6.9). */
  readonly size: string;
}

/** Ranked as the findings region ranks them: what the band's worst-finding cell may say. */
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info' | 'unrated';

/** The open pane's band (recorder spec §4). The facts come from `PaneView.recorder`; the four flags and
 *  `worst` are read off the fields the meter, the tally and the findings already read, so the band can't
 *  disagree with them (D205). Profile-blind. */
export interface RecorderNode extends RecorderView {
  readonly region: 'recorder';
  /** The form (recorder spec D209): `full`, the band at `focus`; `line`, spend and tools pinned to a card's
   *  foot; `inline`, the tools lane alone on a tile. */
  readonly mode: Mode;
  /** Null until the stop and the findings gate. */
  readonly worst: Severity | null;
  readonly estimated: boolean;
  readonly partial: boolean;
  readonly tokens: boolean;
  readonly hooks: boolean;
}

export type RegionNode = HeaderNode | TokenNode | FilesNode | FindingsNode | CountersNode | ReportNode | RecorderNode;

export interface PaneTree {
  readonly spec: 'agent-pane-tree/0.1';
  readonly tier: string;
  readonly voice: boolean;
  readonly surface: 'theme' | 'host';
  readonly regions: readonly RegionNode[];
}

/** Severity comes off a report, so it can be anything: a Map, so `__proto__` is just unrated. */
const SEVERITY: ReadonlyMap<unknown, string> = new Map(Object.entries(SEVERITY_MARKS).filter(([word]) => word !== 'unrated'));
const UNRATED = SEVERITY_MARKS.unrated;
/** Most severe first. A report's word that isn't one of these is unrated, and goes last (D175). */
const RANKS: readonly string[] = ['critical', 'high', 'medium', 'low', 'info', 'unrated'];
const rank = (severity: unknown): number => {
  const at = RANKS.indexOf(severity as string);
  return at === -1 ? RANKS.length - 1 : at;
};
const THRASHING: Key = { glyph: '⚠', word: 'thrashing' };

/** Spec-owned (D38, §8.2): no theme key reaches this. `done` means stopped, and nothing here can say
 *  an agent succeeded, because no source can (D57). */
const STATE: Readonly<Record<Signal, { readonly glyph: string; readonly tone: Tone; readonly word: string | null }>> = {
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
export const STATE_GLYPHS: readonly string[] = Object.values(STATE).map(({ glyph }) => glyph);

/** How a stop came about, when it wasn't the agent handing back: said at every tier (D137). */
const STOPPED: ReadonlyMap<unknown, string> = new Map(Object.entries(STOPPED_WORDS));

/** The spec's own word for a state, which row 1 falls back to when a themed word outgrows its reserve
 *  (recorder spec §6.5). The tree's `word` is the themed one; this is the one no theme reaches. */
export function specWord(signal: Signal, stop: StopCause | null): string {
  return STATE[signal].word || (signal === 'done' ? STOPPED.get(stop) : undefined) || signal;
}

/** Every spec-owned state cell, glyph and word, for row 1's state reserve (recorder spec §6.5). */
export const SPEC_STATES: readonly { readonly glyph: string; readonly word: string }[] = [
  ...Object.entries(STATE).map(([signal, { glyph, word }]) => ({ glyph, word: word ?? signal })),
  ...[...STOPPED.values()].map((word) => ({ glyph: STATE.done.glyph, word })),
];

/** The captions a layout's labels replace; the open pane measures `BAR_BESIDE` from `token_meter`'s. */
export const DEFAULT_LABELS: Readonly<Record<Labelled, string>> = LABELS;

/** The harness's words for "no name": `fold`'s placeholder and `normalize`'s. */
const NAMELESS: readonly string[] = ['?', 'unknown'];

/** Tokens as the meter prints them. Exported for the open pane's `BAR_BESIDE`, which measures the meter's
 *  widest row from this formatter rather than a hand-copied width (recorder spec §6.3). */
export function count(value: number): string {
  if (value < 1000) return String(value);
  // 999,950 and up would round to `1000.0k`: it is `1.0M` from there.
  if (value < 999_950) return `${(value / 1000).toFixed(1)}k`;
  return `${(value / 1_000_000).toFixed(1)}M`;
}

/** A report's size by the meter's rounding, one copy (recorder spec §6.9): `999.9 kB` at 999,949 B and
 *  `1.0 MB` from 999,950. Decimal, as the meter's tokens are, so `1.0 kB` is 1,000 B. */
export function size(bytes: number | null): string {
  if (bytes === null) return '—';
  const text = count(bytes);
  const unit = text.at(-1);
  return unit === 'k' || unit === 'M' ? `${text.slice(0, -1)} ${unit}B` : `${text} B`;
}

export function age(seconds: number | null): string | null {
  if (seconds === null) return null;
  if (seconds < 60) return `${seconds}s`;
  return seconds < 3600 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds / 3600)}h`;
}

/** A Claude id, whole: family, major, an optional minor of one or two digits, an optional eight-digit date,
 *  which is never read as a minor (D284). */
const CLAUDE_ID = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?$/;

/** `claude-opus-5-5` as `opus-5.5`, `claude-haiku-4-5-20251001` as `haiku-4.5`; any other id whole, as
 *  `clean()` left it: the pane never cuts it (D284). */
export function shortModel(id: string): string {
  const parts = CLAUDE_ID.exec(id);
  if (parts === null) return id;
  const [, family, major, minor] = parts;
  return minor === undefined ? `${family}-${major}` : `${family}-${major}.${minor}`;
}

function label(layout: Layout, key: Labelled): string {
  return layout.labels?.[key] ?? DEFAULT_LABELS[key];
}

/** A theme's emblem rows and legend, when both are there in the shapes the validator admits (§8.7), else an
 *  empty emblem. The renderer keeps only legend roles an emblem may paint, so a stray entry loses pixels. */
const NO_EMBLEM: Emblem = Object.freeze({ rows: Object.freeze([]), legend: Object.freeze({}) });

/** A Doc value that is a string, else null: identity fields are data, never asserted (run #50). */
function stringOr(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** A bitmap key of the theme's sprite (`emblem` or `icon`) with the legend, or null where either is missing or
 *  not in the shape the validator admits. */
function bitmapOf(theme: Theme, key: 'emblem' | 'icon'): Emblem | null {
  const rows: unknown = theme.sprite?.[key];
  const legend: unknown = theme.sprite?.legend;
  if (!Array.isArray(rows) || !rows.every((row): row is string => typeof row === 'string')) return null;
  if (legend === null || typeof legend !== 'object' || Array.isArray(legend)) return null;
  const roles = Object.entries(legend).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  return { rows, legend: Object.fromEntries(roles) };
}

function emblemOf(theme: Theme): Emblem {
  return bitmapOf(theme, 'emblem') ?? NO_EMBLEM;
}

/** The theme's icon, or null: an empty `icon` is none, so the archetype draws rather than a blank. */
function iconOf(theme: Theme): Icon | null {
  const icon = bitmapOf(theme, 'icon');
  return icon === null || icon.rows.length === 0 ? null : icon;
}

/** D121: a theme's title, else the harness's name for the agent, so unthemed panes differ. */
export function titleOf(profile: Theme, name: unknown): string {
  return profile.display?.title || (typeof name !== 'string' || NAMELESS.includes(name) ? 'Agent' : name);
}

function header(
  entry: RegionEntry,
  identity: PaneView['identity'],
  status: PaneView['status'],
  profile: Theme,
  plain: boolean,
  ordinal: number | null,
  ctx: PaneContext,
): HeaderNode {
  const { signal } = status;
  const state = STATE[signal];
  // With voice off the pane speaks plainly everywhere, status included.
  const words = plain ? {} : (profile.status_words ?? {});
  const themed = words[signal];
  const stopped = signal === 'done' ? (STOPPED.get(status.stop) ?? null) : null;
  const display = profile.display ?? {};
  const name = identity['name'] as string;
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

function tokens(entry: RegionEntry, layout: Layout, t: PaneView['tokens']): TokenNode {
  const mark = t.accuracy === 'exact' ? '' : '~';
  const parts: readonly (readonly [string, number])[] = [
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

function files(entry: RegionEntry, layout: Layout, rows: PaneView['files']): FilesNode {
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
function findings(entry: RegionEntry, layout: Layout, f: PaneView['findings'], r: PaneView['report']): FindingsNode {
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

function counters(entry: RegionEntry, layout: Layout, a: PaneView['activity']): CountersNode {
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
function report(entry: RegionEntry, layout: Layout, r: PaneView['report']): ReportNode {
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

function band(entry: RegionEntry, r: RecorderView, view: PaneView): RecorderNode {
  // `items` is empty until the findings are known, which is after the stop (`project`): the gate.
  const [first] = [...view.findings.items].sort((a, b) => rank(a.severity) - rank(b.severity));
  return {
    region: 'recorder',
    mode: entry.mode ?? 'full',
    ...r,
    worst: first === undefined ? null : (RANKS[rank(first.severity)] as Severity),
    estimated: view.tokens.accuracy === 'estimated',
    partial: view.activity.tally_estimated,
    tokens: view.tokens.available,
    hooks: view.activity.waited_ms !== null,
  };
}

export function applyLayout(layout: Layout, view: PaneView, profile: Theme, ctx: PaneContext): PaneTree {
  const tier = layout.tiers.find(({ id }) => id === ctx.tier);
  if (tier === undefined) throw new Error(`the layout has no tier ${ctx.tier}`);
  // With no transcript line read yet there is no band (D281), and so no node: the regions below sit where they did.
  const entries = tier.regions.filter((entry) => entry.region !== 'recorder' || view.recorder !== null);
  const regions = entries.map((entry): RegionNode => {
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
        if (recorder === null) throw new Error('a recorder region with no recorder view');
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
