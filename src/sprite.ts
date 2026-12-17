// The small sprite (spec §8.7): a 12×12 body the spec owns, keyed by agent type, with the theme's 6×6
// emblem at (3,3), drawn as half-blocks, so 12 cells by 6 rows. The body says what kind of agent and the
// emblem says who. Built at U13b and drawn from U20a-2 (`open_pane.ts` `spriteLines`), once D139's
// condition held: `profiles.json` gives each agent its type (D328) and the seven bodies are the sprite
// studio's (D326). The studio's engine conforms to this file (studio SP15): change it and its check fails.
//
// Each half of each cell keeps its role, so a painter can colour the body by mood and the emblem by its
// legend. The cell's character is the shape alone, as the prototype draws it.
//
// The icon (§8.7 `icon`, U20b): a theme's `sprite.icon`, 24×24 through the same legend as the emblem (D333),
// drawn in place of body and emblem. The theme carries the 24×24 only; the 12×12 that fills the sprite's space
// is derived here by the studio engine's majority grid (`occ`, D332), and the studio's conformance check holds
// the two equal. The icon keeps its own roles in every mood (D331): the state cell says the mood.

/** A palette role (§8.6). */
export type Role = 'accent' | 'alert' | 'ink' | 'muted';

/** The body's role per mood (§8.7). `waiting` alternates once a second. */
const MOOD_ROLE: Readonly<Record<string, readonly Role[]>> = {
  working: ['ink'],
  waiting: ['ink', 'muted'],
  done: ['muted'],
  error: ['alert'],
};

const SIZE = 12;
const EMBLEM_AT = 3;
const EMBLEM_SIZE = 6;
/** The roles an emblem cell may paint. Not `alert`: that hue is the body's error mood only, and an emblem
 *  shows in every mood (§8.6, D161). */
const ROLES: ReadonlySet<string> = new Set(['accent', 'ink', 'muted']);

/** A role an emblem or icon cell may paint (§8.6, D161). */
export type ArtRole = Exclude<Role, 'alert'>;

/** Whether a legend's value is a role an emblem or icon may paint: never `alert`, never `transparent`. */
function isArtRole(role: string | undefined): role is ArtRole {
  return role !== undefined && ROLES.has(role);
}

/** The role a legend gives a character, or null: an own key only (a `__proto__` or `constructor` character
 *  finds nothing), and only a role an emblem or icon may paint. One rule for the emblem and the icon (D333). */
function roleAt(legend: Readonly<Record<string, string>>, char: string): ArtRole | null {
  const role = Object.hasOwn(legend, char) ? legend[char] : undefined;
  return isArtRole(role) ? role : null;
}

/** A row's characters up to `size`, read without materialising the rest: a row of `size` code points is at
 *  most `2 × size` UTF-16 units, so a hand-built row of any length costs no more than a valid one. */
function charsOf(line: string, size: number): string[] {
  return Array.from(line.slice(0, size * 2)).slice(0, size);
}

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

const HALF = { '00': ' ', '10': '▀', '01': '▄', '11': '█' } as const;

/** The icon's authored size, in pixels each way (§8.7, D332). */
export const ICON_SIZE = 24;

/** The two sizes an icon draws at, in cells across: the sprite's own 12, or the icon as authored, 24 (D331). */
export type SpriteSize = typeof SIZE | typeof ICON_SIZE;

/** A theme's icon: rows through the theme's legend, the emblem's (D333). */
export type Icon = Emblem;

/**
 * Each role's rank in the majority's tie (D332): the studio engine's `RC` order (`a` 1, `b` 2, `i` 3, `m` 4,
 * `x` 5), where a tie between two roles goes to the later. `b` folds to `a` and `x` is no emblem role, so the
 * pane meets three of the five. Empty is 0 and loses a tie to any role.
 */
const RANK: Readonly<Record<ArtRole, number>> = { accent: 1, ink: 3, muted: 4 };

/** Cells from a role grid of even height, two rows to a cell. */
function cellsOf(grid: readonly (readonly (Role | null)[])[]): Sprite {
  const cells: SpriteCell[][] = [];
  for (let y = 0; y < grid.length; y += 2) {
    const top = grid[y] ?? [];
    const under = grid[y + 1] ?? [];
    cells.push(
      top.map((t, x) => {
        const bottom = under[x] ?? null;
        return { char: HALF[`${t === null ? 0 : 1}${bottom === null ? 0 : 1}` as keyof typeof HALF], top: t, bottom };
      }),
    );
  }
  return { rows: cells.map((row) => row.map((cell) => cell.char).join('')), cells };
}

/** An emblem-shaped bitmap's roles in a `size` square: characters outside it, missing from the legend,
 *  `transparent` or naming a role an emblem may not paint are empty. */
function rolesOf(art: Emblem, size: number): (ArtRole | null)[][] {
  return Array.from({ length: size }, (_, y) => {
    const line = art.rows[y];
    const chars = typeof line === 'string' ? charsOf(line, size) : [];
    return Array.from({ length: size }, (__, x) => {
      const char = chars[x];
      return char === undefined ? null : roleAt(art.legend, char);
    });
  });
}

/**
 * The icon's 12×12 (D332), equal to the studio engine's `occ(rows, 12)`: each 2×2 block takes its most
 * frequent role, empty counting as a role of its own, a tie going to a role over empty and, between roles, to
 * the later in the engine's order (muted over ink over accent).
 */
export function iconSmall(icon: Icon): (ArtRole | null)[][] {
  const big = rolesOf(icon, ICON_SIZE);
  const step = ICON_SIZE / SIZE;
  return Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (__, x) => {
      const count = new Map<ArtRole | null, number>();
      for (let dy = 0; dy < step; dy += 1) for (let dx = 0; dx < step; dx += 1) {
        const role = big[y * step + dy]?.[x * step + dx] ?? null;
        count.set(role, (count.get(role) ?? 0) + 1);
      }
      let best: ArtRole | null = null;
      let most = -1;
      for (const [role, n] of count) {
        const rank = role === null ? 0 : RANK[role];
        const held = best === null ? 0 : RANK[best];
        if (n > most || (n === most && rank > held)) {
          best = role;
          most = n;
        }
      }
      return best;
    }),
  );
}

/**
 * The icon as half-block cells: at 12, the derived 12×12 in the sprite's own 12 cells by 6 rows (D331, D332);
 * at 24, as authored, 24 cells by 12 rows (the open pane where it fits). A malformed icon loses pixels, never
 * throws, as the emblem does.
 */
export function iconSprite(icon: Icon, size: SpriteSize = SIZE): Sprite {
  switch (size) {
    case ICON_SIZE:
      return cellsOf(rolesOf(icon, ICON_SIZE));
    case SIZE:
      return cellsOf(iconSmall(icon));
    default:
      return size satisfies never;
  }
}

/** The body's role for a mood at a second. An unknown mood draws `ink`, the working body. */
export function bodyRole(mood: string, second: number): Role {
  const roles = Object.hasOwn(MOOD_ROLE, mood) ? (MOOD_ROLE[mood] as readonly Role[]) : ['ink' as const];
  return roles[Math.abs(Math.trunc(second)) % roles.length] as Role;
}

/**
 * The 12×6 sprite. `body` is 12 rows of 12, `.` empty and any other character a body pixel; a body of
 * another size is read inside 12×12 and no further. Emblem pixels outside 6×6, characters missing from
 * the legend and `transparent` ones draw nothing, so a malformed theme loses pixels, never throws.
 */
export function sprite(body: readonly string[], emblem: Emblem | null, mood: string, second = 0): Sprite {
  const grid: (Role | null)[][] = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => null));
  const role = bodyRole(mood, second);
  body.slice(0, SIZE).forEach((line, y) => {
    Array.from(line)
      .slice(0, SIZE)
      .forEach((char, x) => {
        if (char !== '.') (grid[y] as (Role | null)[])[x] = role;
      });
  });
  (emblem?.rows ?? []).slice(0, EMBLEM_SIZE).forEach((line, y) => {
    Array.from(line)
      .slice(0, EMBLEM_SIZE)
      .forEach((char, x) => {
        const paint = roleAt(emblem?.legend ?? {}, char);
        if (paint !== null) (grid[y + EMBLEM_AT] as (Role | null)[])[x + EMBLEM_AT] = paint;
      });
  });
  return cellsOf(grid);
}
