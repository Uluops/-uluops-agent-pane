export interface Theme {
    readonly theme_id: string;
    readonly agent?: {
        readonly name?: string;
        readonly profile?: string;
    };
    readonly display?: {
        readonly title?: string;
        readonly epigraph?: string;
    };
    readonly sprite?: {
        readonly glyph?: string;
    };
    /** `working` and `done` only, by schema. Keyed loosely so a hand-built theme is still a test of `applyLayout`. */
    readonly status_words?: Readonly<Record<string, string>>;
    readonly [key: string]: unknown;
}
export interface Candidate {
    /** `injected` is P7's folder (D165): no loader fills it yet. */
    readonly source: 'user' | 'injected' | 'shipped';
    readonly theme: Theme;
}
export interface IdentitySlice {
    readonly name?: unknown;
    readonly profile?: unknown;
    readonly agent_type?: unknown;
}
export declare function resolve({ name, profile, agent_type: agentType }: IdentitySlice, candidates: readonly Candidate[], archetypes: ReadonlyMap<unknown, Theme>): Theme;
