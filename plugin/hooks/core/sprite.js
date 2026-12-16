// The small sprite (spec §8.7): a 12×12 body the spec owns, keyed by agent type, with the theme's 6×6
// emblem at (3,3), drawn as half-blocks, so 12 cells by 6 rows. The body says what kind of agent and the
// emblem says who. Built at U13b and drawn from U20a-2 (`open_pane.ts` `spriteLines`), once D139's
// condition held: `profiles.json` gives each agent its type (D328) and the seven bodies are the sprite
// studio's (D326). The studio's engine conforms to this file (studio SP15): change it and its check fails.
//
// Each half of each cell keeps its role, so a painter can colour the body by mood and the emblem by its
// legend. The cell's character is the shape alone, as the prototype draws it.
/** The body's role per mood (§8.7). `waiting` alternates once a second. */
const MOOD_ROLE = {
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
const ROLES = new Set(['accent', 'ink', 'muted']);
const HALF = { '00': ' ', '10': '▀', '01': '▄', '11': '█' };
/** The body's role for a mood at a second. An unknown mood draws `ink`, the working body. */
export function bodyRole(mood, second) {
    const roles = Object.hasOwn(MOOD_ROLE, mood) ? MOOD_ROLE[mood] : ['ink'];
    return roles[Math.abs(Math.trunc(second)) % roles.length];
}
/**
 * The 12×6 sprite. `body` is 12 rows of 12, `.` empty and any other character a body pixel; a body of
 * another size is read inside 12×12 and no further. Emblem pixels outside 6×6, characters missing from
 * the legend and `transparent` ones draw nothing, so a malformed theme loses pixels, never throws.
 */
export function sprite(body, emblem, mood, second = 0) {
    const grid = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => null));
    const role = bodyRole(mood, second);
    body.slice(0, SIZE).forEach((line, y) => {
        Array.from(line)
            .slice(0, SIZE)
            .forEach((char, x) => {
            if (char !== '.')
                grid[y][x] = role;
        });
    });
    (emblem?.rows ?? []).slice(0, EMBLEM_SIZE).forEach((line, y) => {
        Array.from(line)
            .slice(0, EMBLEM_SIZE)
            .forEach((char, x) => {
            const paint = Object.hasOwn(emblem?.legend ?? {}, char) ? emblem?.legend[char] : undefined;
            if (paint !== undefined && ROLES.has(paint))
                grid[y + EMBLEM_AT][x + EMBLEM_AT] = paint;
        });
    });
    const cells = [];
    for (let y = 0; y < SIZE; y += 2) {
        const top = grid[y];
        const bottom = grid[y + 1];
        cells.push(top.map((t, x) => ({ char: HALF[`${t === null ? 0 : 1}${bottom[x] === null ? 0 : 1}`], top: t, bottom: bottom[x] ?? null })));
    }
    return { rows: cells.map((row) => row.map((cell) => cell.char).join('')), cells };
}
