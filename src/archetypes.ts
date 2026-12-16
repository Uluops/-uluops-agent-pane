// The archetype rung (spec §8.4.4, rungs 4 and 5): one theme per archetype body the package ships (D326), so an
// agent no theme binds still says what kind of agent it is. Its own module, with no Node in it, so the terminal's
// shell and the in-session pane (R3-4) bind agents to one map, not two copies. An archetype theme carries no
// emblem: its sprite is the body alone (§8.7, D328).
import type { Theme } from './resolve.js';
import { BODIES } from './shipped.js';

export const ARCHETYPES: ReadonlyMap<unknown, Theme> = new Map<unknown, Theme>(
  [...BODIES.keys()].map((type) => [type, Object.freeze({ theme_id: `archetype/${type}`, sprite: Object.freeze({ glyph: 'o' }) })]),
);
