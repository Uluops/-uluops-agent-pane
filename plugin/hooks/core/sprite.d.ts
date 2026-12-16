/** A palette role (§8.6). */
export type Role = 'accent' | 'alert' | 'ink' | 'muted';
export interface Emblem {
    readonly rows: readonly string[];
    /** Each emblem character to a role, or `transparent`. */
    readonly legend: Readonly<Record<string, string>>;
}
export interface SpriteCell {
    readonly char: ' ' | '▀' | '▄' | '█';
    readonly top: Role | null;
    readonly bottom: Role | null;
}
export interface Sprite {
    readonly rows: readonly string[];
    readonly cells: readonly (readonly SpriteCell[])[];
}
/** The body's role for a mood at a second. An unknown mood draws `ink`, the working body. */
export declare function bodyRole(mood: string, second: number): Role;
/**
 * The 12×6 sprite. `body` is 12 rows of 12, `.` empty and any other character a body pixel; a body of
 * another size is read inside 12×12 and no further. Emblem pixels outside 6×6, characters missing from
 * the legend and `transparent` ones draw nothing, so a malformed theme loses pixels, never throws.
 */
export declare function sprite(body: readonly string[], emblem: Emblem | null, mood: string, second?: number): Sprite;
