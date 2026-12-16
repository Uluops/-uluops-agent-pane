/** D169, spec §8.4.4: the person's own, then injected, then the package's. */
const SOURCES = ['user', 'injected', 'shipped'];
export function resolve({ name, profile, agent_type: agentType }, candidates, archetypes) {
    for (const source of SOURCES) {
        const own = candidates.filter((c) => c.source === source);
        const byName = own.find(({ theme }) => Boolean(name) && theme.agent?.name === name);
        if (byName !== undefined)
            return byName.theme;
        const byProfile = own.find(({ theme }) => Boolean(profile) && theme.agent?.profile === profile);
        if (byProfile !== undefined)
            return byProfile.theme;
    }
    return archetypes.get(agentType) ?? archetypes.get('default');
}
