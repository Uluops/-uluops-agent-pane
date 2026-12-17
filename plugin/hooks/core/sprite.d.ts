/** A palette role (§8.6). */
export type Role = 'accent' | 'alert' | 'ink' | 'muted';
declare const SIZE = 12;
/** A role an emblem or icon cell may paint (§8.6, D161). */
export type ArtRole = Exclude<Role, 'alert'>;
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
/** The icon's authored size, in pixels each way (§8.7, D332). */
export declare const ICON_SIZE = 24;
/** The two sizes an icon draws at, in cells across: the sprite's own 12, or the icon as authored, 24 (D331). */
export type SpriteSize = typeof SIZE | typeof ICON_SIZE;
/** A theme's icon: rows through the theme's legend, the emblem's (D333). */
export type Icon = Emblem;
/**
 * The icon's 12×12 (D332), equal to the studio engine's `occ(rows, 12)`: each 2×2 block takes its most
 * frequent role, empty counting as a role of its own, a tie going to a role over empty and, between roles, to
 * the later in the engine's order (muted over ink over accent).
 */
export declare function iconSmall(icon: Icon): (ArtRole | null)[][];
/**
 * The icon as half-block cells: at 12, the derived 12×12 in the sprite's own 12 cells by 6 rows (D331, D332);
 * at 24, as authored, 24 cells by 12 rows (the open pane where it fits). A malformed icon loses pixels, never
 * throws, as the emblem does.
 */
export declare function iconSprite(icon: Icon, size?: SpriteSize): Sprite;
/** The body's role for a mood at a second. An unknown mood draws `ink`, the working body. */
export declare function bodyRole(mood: string, second: number): Role;
/**
 * The 12×6 sprite. `body` is 12 rows of 12, `.` empty and any other character a body pixel; a body of
 * another size is read inside 12×12 and no further. Emblem pixels outside 6×6, characters missing from
 * the legend and `transparent` ones draw nothing, so a malformed theme loses pixels, never throws.
 */
export declare function sprite(body: readonly string[], emblem: Emblem | null, mood: string, second?: number): Sprite;
export {};
