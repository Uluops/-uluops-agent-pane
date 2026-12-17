// Stage 4: an agent's identity and the themes on offer in, one theme out (spec §8.4.4). It reads three
// fields of the identity and nothing about what the agent did, so a look can't track behaviour.
// Archetypes are a Map, so an agent called `__proto__` binds nothing. The source decides first, then the
// key (D169): no theme from elsewhere beats one of the person's own, whichever key either binds, so D19's
// "exact beats profile" holds within a source. Within one, candidates arrive in name order, so the first
// match is the file the folder's owner put first.
export interface Theme {
  readonly theme_id: string;
  readonly agent?: { readonly name?: string; readonly profile?: string };
  readonly display?: { readonly title?: string; readonly epigraph?: string };
  /** `emblem`, `icon` and `legend` are read by `applyLayout`'s `emblemOf` and `iconOf`, which check their shapes:
   *  a theme is data. */
  readonly sprite?: { readonly glyph?: string; readonly emblem?: unknown; readonly legend?: unknown; readonly icon?: unknown };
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

/** D169, spec §8.4.4: the person's own, then injected, then the package's. */
const SOURCES: readonly Candidate['source'][] = ['user', 'injected', 'shipped'];

/** How a theme was bound (D293): the rung and the source, or `null` for both where `archetype/default` was the
 *  fall-back and no theme matched. An archetype is the package's own. */
export interface Binding {
  readonly theme: Theme;
  readonly rung: 'name' | 'profile' | 'archetype' | null;
  readonly source: Candidate['source'] | null;
}

export function resolve(identity: IdentitySlice, candidates: readonly Candidate[], archetypes: ReadonlyMap<unknown, Theme>): Theme {
  return binding(identity, candidates, archetypes).theme;
}

/** `resolve`, saying which rung and source bound the theme, for the open pane's look rule (D293). */
export function binding(
  { name, profile, agent_type: agentType }: IdentitySlice,
  candidates: readonly Candidate[],
  archetypes: ReadonlyMap<unknown, Theme>,
): Binding {
  for (const source of SOURCES) {
    const own = candidates.filter((c) => c.source === source);
    const byName = own.find(({ theme }) => Boolean(name) && theme.agent?.name === name);
    if (byName !== undefined) return { theme: byName.theme, rung: 'name', source };
    const byProfile = own.find(({ theme }) => Boolean(profile) && theme.agent?.profile === profile);
    if (byProfile !== undefined) return { theme: byProfile.theme, rung: 'profile', source };
  }
  const typed = agentType === 'default' ? undefined : archetypes.get(agentType);
  if (typed !== undefined) return { theme: typed, rung: 'archetype', source: 'shipped' };
  return { theme: archetypes.get('default') as Theme, rung: null, source: null };
}
