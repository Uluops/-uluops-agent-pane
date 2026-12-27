// `agent-pane init theme <name>` (spec §8.4.6, D171): a starter that loads as written, bound to the
// agent named `<name>`. The name is checked before anything is touched, so it is safe to put in a path,
// and the file is created with `O_EXCL | O_NOFOLLOW`: it never overwrites and never follows a link (D80).
import { closeSync, constants, mkdirSync, openSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';

/**
 * D171: what both `theme_id` and an agent name accept, since the starter uses `<name>` as both. Lower
 * case, because `theme_id` is; no `.`, which an agent name refuses; no `:`, which `theme_id` refuses.
 */
export const INIT_NAME = /^[a-z0-9][a-z0-9_-]*$/;
export const INIT_NAME_MAX = 64;
/** The schema's cap on `display.title`. */
const TITLE_MAX = 32;
/** The glyph for a name with no letter (`123`): the pane's own default glyph (`ARCHETYPES` in `tty.ts`,
 *  which `test/init.test.ts` holds equal), since a glyph is never a digit (D231). */
export const STARTER_GLYPH = 'o';

export function initName(name: string): boolean {
  return name.length <= INIT_NAME_MAX && INIT_NAME.test(name);
}

/** A neutral look that clears the floor at every depth (§8.8.1); a test holds that it validates. */
export function starterTheme(name: string): Record<string, unknown> {
  return {
    spec: 'agent-pane-theme/0.3',
    theme_id: name,
    theme_version: '0.1.0',
    agent: { name },
    display: { title: name.slice(0, TITLE_MAX) },
    palette: {
      ground: { truecolor: '#1c1c1c', ansi256: 234, ansi16: 'black' },
      ink: { truecolor: '#e4e4e4', ansi256: 254, ansi16: 'white' },
      accent: { truecolor: '#5fafd7', ansi256: 74, ansi16: 'cyan' },
      alert: { truecolor: '#d75f5f', ansi256: 167, ansi16: 'red' },
      muted: { truecolor: '#8a8a8a', ansi256: 245, ansi16: 'bright_black' },
    },
    sprite: {
      // The name's first letter (D231): `2fa-auditor` draws `f`, not a digit beside its title.
      glyph: /[a-z]/.exec(name)?.[0] ?? STARTER_GLYPH,
      legend: { '#': 'ink', '.': 'transparent' },
      emblem: ['..##..', '.#..#.', '#....#', '#....#', '.#..#.', '..##..'],
    },
  };
}

export type InitResult = 'written' | 'bad_name' | 'exists' | 'unwritable' | 'left_partial';

/** Writes `<folder>/<name>.theme.json`, making the folder 0700 if it is missing. Never overwrites. */
export function initTheme(folder: string, name: string): InitResult {
  if (!initName(name)) return 'bad_name';
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  } catch {
    // EEXIST here is a file where the folder should be, not a theme: that is unwritable, not "exists".
    return 'unwritable';
  }
  const path = join(folder, `${name}.theme.json`);
  let fd: number;
  try {
    fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  } catch (error) {
    // O_EXCL refuses a link too, file or dangling: whatever is there stays.
    return (error as NodeJS.ErrnoException).code === 'EEXIST' ? 'exists' : 'unwritable';
  }
  let written = false;
  try {
    const bytes = Buffer.from(`${JSON.stringify(starterTheme(name), null, 2)}\n`);
    // A write may take fewer bytes than offered; a starter cut short would be a file that doesn't load.
    for (let at = 0; at < bytes.length; ) {
      const took = writeSync(fd, bytes, at);
      if (took <= 0) throw new Error('a write took no bytes'); // Looping on it would never end.
      at += took;
    }
    written = true;
    // AUDIT-OK(no_empty_catch): Reported below.
  } catch {}
  try {
    closeSync(fd);
  } catch {
    // A close can be where a full disk or a lost network mount first says so: the bytes may not be there.
    written = false;
  }
  if (written) return 'written';
  // O_EXCL made this file for this call, so removing it removes nothing of the person's, and a second
  // `init` doesn't find a broken starter and call it theirs.
  try {
    unlinkSync(path);
  } catch {
    // The partial stays, and the next `init` would call it the person's own ('exists'): say so now.
    return 'left_partial';
  }
  return 'unwritable';
}
