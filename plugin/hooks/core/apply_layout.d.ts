import type { Tier } from './arrange.js';
import type { Signal, StopCause } from './derive.js';
import type { FindingsState, PaneView, RecorderView } from './project.js';
import type { Binding, Theme } from './resolve.js';
import type { Emblem, Icon } from './sprite.js';
import { type Source } from './agent-pane-theme/words.js';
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
    readonly sprite: {
        readonly level: string;
        readonly mood: string;
        readonly second: number;
    };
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
    readonly total: {
        readonly value: number;
        readonly text: string;
    };
    readonly cache: {
        readonly value: number;
        readonly text: string;
    };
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
    readonly tally: readonly (Key & {
        readonly count: number;
    })[];
    /** Most severe first, the report's order kept within a severity (D175). */
    readonly rows: readonly {
        readonly glyph: string;
        readonly severity: unknown;
        readonly title: string;
    }[];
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
/** The state's glyphs, which a theme's glyph may not copy (validator, aca98dfe). */
export declare const STATE_GLYPHS: readonly string[];
/** The spec's own word for a state, which row 1 falls back to when a themed word outgrows its reserve
 *  (recorder spec §6.5). The tree's `word` is the themed one; this is the one no theme reaches. */
export declare function specWord(signal: Signal, stop: StopCause | null): string;
/** Every spec-owned state cell, glyph and word, for row 1's state reserve (recorder spec §6.5). */
export declare const SPEC_STATES: readonly {
    readonly glyph: string;
    readonly word: string;
}[];
/** The captions a layout's labels replace; the open pane measures `BAR_BESIDE` from `token_meter`'s. */
export declare const DEFAULT_LABELS: Readonly<Record<Labelled, string>>;
/** Tokens as the meter prints them. Exported for the open pane's `BAR_BESIDE`, which measures the meter's
 *  widest row from this formatter rather than a hand-copied width (recorder spec §6.3). */
export declare function count(value: number): string;
/** A report's size by the meter's rounding, one copy (recorder spec §6.9): `999.9 kB` at 999,949 B and
 *  `1.0 MB` from 999,950. Decimal, as the meter's tokens are, so `1.0 kB` is 1,000 B. */
export declare function size(bytes: number | null): string;
export declare function age(seconds: number | null): string | null;
/** `claude-opus-5-5` as `opus-5.5`, `claude-haiku-4-5-20251001` as `haiku-4.5`; any other id whole, as
 *  `clean()` left it: the pane never cuts it (D284). */
export declare function shortModel(id: string): string;
/** D121: a theme's title, else the harness's name for the agent, so unthemed panes differ. */
export declare function titleOf(profile: Theme, name: unknown): string;
export declare function applyLayout(layout: Layout, view: PaneView, profile: Theme, ctx: PaneContext): PaneTree;
export {};
