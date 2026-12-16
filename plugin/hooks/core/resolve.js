/** D169, spec §8.4.4: the person's own, then injected, then the package's. */
const SOURCES = ['user', 'injected', 'shipped'];
export function resolve(identity, candidates, archetypes) {
    return binding(identity, candidates, archetypes).theme;
}
/** `resolve`, saying which rung and source bound the theme, for the open pane's look rule (D293). */
export function binding({ name, profile, agent_type: agentType }, candidates, archetypes) {
    for (const source of SOURCES) {
        const own = candidates.filter((c) => c.source === source);
        const byName = own.find(({ theme }) => Boolean(name) && theme.agent?.name === name);
        if (byName !== undefined)
            return { theme: byName.theme, rung: 'name', source };
        const byProfile = own.find(({ theme }) => Boolean(profile) && theme.agent?.profile === profile);
        if (byProfile !== undefined)
            return { theme: byProfile.theme, rung: 'profile', source };
    }
    const typed = agentType === 'default' ? undefined : archetypes.get(agentType);
    if (typed !== undefined)
        return { theme: typed, rung: 'archetype', source: 'shipped' };
    return { theme: archetypes.get('default'), rung: null, source: null };
}
