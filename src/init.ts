// `agent-pane init theme <name>` (spec §8.4.6, D171): a starter that loads as written, bound to the
// agent named `<name>`. The name is checked before anything is touched, so it is safe to put in a path,
// and the file is created with `O_EXCL | O_NOFOLLOW`: it never overwrites and never follows a link (D80).
import { closeSync, constants, mkdirSync, openSync, writeSync } from 'node:fs';
import { join } from 'node:path';

/**
 * D171: what both `theme_id` and an agent name accept, since the starter uses `<name>` as both. Lower
 * case, because `theme_id` is; no `.`, which an agent name refuses; no `:`, which `theme_id` refuses.
 */
export const INIT_NAME = /^[a-z0-9][a-z0-9_-]*$/;
export const INIT_NAME_MAX = 64;
/** The schema's cap on `display.title`. */
const TITLE_MAX = 32;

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
      glyph: name.charAt(0),
      legend: { '#': 'ink', '.': 'transparent' },
      emblem: ['..##..', '.#..#.', '#....#', '#....#', '.#..#.', '..##..'],
    },
  };
}

export type InitResult = 'written' | 'bad_name' | 'exists' | 'unwritable';

/** Writes `<folder>/<name>.theme.json`, making the folder 0700 if it is missing. Never overwrites. */
export function initTheme(folder: string, name: string): InitResult {
  if (!initName(name)) return 'bad_name';
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
  } catch {
    // EEXIST here is a file where the folder should be, not a theme: that is unwritable, not "exists".
    return 'unwritable';
  }
  let fd: number;
  try {
    fd = openSync(join(folder, `${name}.theme.json`), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  } catch (error) {
    // O_EXCL refuses a link too, file or dangling: whatever is there stays.
    return (error as NodeJS.ErrnoException).code === 'EEXIST' ? 'exists' : 'unwritable';
  }
  try {
    writeSync(fd, `${JSON.stringify(starterTheme(name), null, 2)}\n`);
    return 'written';
  } catch {
    return 'unwritable';
  } finally {
    closeSync(fd);
  }
}
