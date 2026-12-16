import { BODIES } from './shipped.js';
export const ARCHETYPES = new Map([...BODIES.keys()].map((type) => [type, Object.freeze({ theme_id: `archetype/${type}`, sprite: Object.freeze({ glyph: 'o' }) })]));
