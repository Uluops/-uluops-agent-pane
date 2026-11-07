// Stage 4: an agent's identity and the themes on offer in, one theme out (spec §8.4.4). It reads three
// fields of the identity and nothing about what the agent did, so a look can't track behaviour.
// Archetypes are a Map, so an agent called `__proto__` binds nothing.
export interface Theme {
  readonly theme_id: string;
  readonly agent?: { readonly name?: string; readonly profile?: string };
  readonly display?: { readonly title?: string; readonly epigraph?: string };
  readonly sprite?: { readonly glyph?: string };
  /** `working` and `done` only, by schema. Keyed loosely so a hand-built theme is still a test of `applyLayout`. */
  readonly status_words?: Readonly<Record<string, string>>;
  readonly [key: string]: unknown;
}

export interface Candidate {
  readonly source: 'user' | 'shipped';
  readonly theme: Theme;
}

export interface IdentitySlice {
  readonly name?: unknown;
  readonly profile?: unknown;
  readonly agent_type?: unknown;
}

export function resolve(
  { name, profile, agent_type: agentType }: IdentitySlice,
  candidates: readonly Candidate[],
  archetypes: ReadonlyMap<unknown, Theme>,
): Theme {
  const ranked = [...candidates.filter((c) => c.source === 'user'), ...candidates.filter((c) => c.source !== 'user')];
  const byName = ranked.find(({ theme }) => Boolean(name) && theme.agent?.name === name);
  if (byName !== undefined) return byName.theme;
  const byProfile = ranked.find(({ theme }) => Boolean(profile) && theme.agent?.profile === profile);
  if (byProfile !== undefined) return byProfile.theme;
  return archetypes.get(agentType) ?? (archetypes.get('default') as Theme);
}
