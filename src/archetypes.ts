// The archetype every unthemed agent binds to until the shipped set lands (U20). Its own module, with no Node
// in it, so the terminal's shell and the in-session pane (R3-4) bind agents to one map, not two copies.
import type { Theme } from './resolve.js';

export const ARCHETYPES: ReadonlyMap<unknown, Theme> = new Map([['default', { theme_id: 'archetype/default', sprite: { glyph: 'o' } }]]);
