import type { Theme } from './resolve.js';
/** profiles.json's row for one agent: its archetype and, where its definition has a thinker, its profile (D28). */
export interface Profile {
    readonly agent_type: string;
    readonly profile?: string;
}
/** Harness agent name to archetype and profile, from "uluops-agent-workflows" "a1fd5cb7" (D28, D328). */
export declare const PROFILES: ReadonlyMap<string, Profile>;
/** The archetype bodies, 12 rows of 12 (`.` empty, `b` body), keyed by archetype (D326). */
export declare const BODIES: ReadonlyMap<string, readonly string[]>;
/** The package's themes as `loadThemes` loads `themes/`, in its order (D169, D327). */
export declare const SHIPPED_THEMES: readonly Theme[];
