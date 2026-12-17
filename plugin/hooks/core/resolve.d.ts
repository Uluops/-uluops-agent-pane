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
    /** `emblem`, `icon` and `legend` are read by `applyLayout`'s `emblemOf` and `iconOf`, which check their shapes:
     *  a theme is data. */
    readonly sprite?: {
        readonly glyph?: string;
        readonly emblem?: unknown;
        readonly legend?: unknown;
        readonly icon?: unknown;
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
/** How a theme was bound (D293): the rung and the source, or `null` for both where `archetype/default` was the
 *  fall-back and no theme matched. An archetype is the package's own. */
export interface Binding {
    readonly theme: Theme;
    readonly rung: 'name' | 'profile' | 'archetype' | null;
    readonly source: Candidate['source'] | null;
}
export declare function resolve(identity: IdentitySlice, candidates: readonly Candidate[], archetypes: ReadonlyMap<unknown, Theme>): Theme;
/** `resolve`, saying which rung and source bound the theme, for the open pane's look rule (D293). */
export declare function binding({ name, profile, agent_type: agentType }: IdentitySlice, candidates: readonly Candidate[], archetypes: ReadonlyMap<unknown, Theme>): Binding;
