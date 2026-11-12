// Loading themes (spec §8.4.2): the package's own and the person's folder, once, when the follower starts,
// so nothing written mid-run takes effect in that view. Every file is opened through `safe_open`, so a
// symlink, a FIFO or a folder named like a theme is refused; a person's file must be theirs; files and
// bytes are capped; and every file is validated (D157) before `resolve` can bind it. A file that fails any
// of these is skipped and named, with the rule it broke, on the view line. The folder itself is resolved
// once by the caller, so a dotfile-managed `~/.uluops/panes` works (D91).
//
// Within one folder the first file in name order wins (D169, spec §8.4.4): the name is how the folder's
// owner chooses, as in `conf.d`. A later loaded file that binds the same key and value is overridden. It
// stays loaded, since `resolve` already takes the first, and is reported as a `{file, by}` pair, which the
// view line counts as information, never a fault.
import { readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import type { Candidate, Theme } from './resolve.js';
import { closeQuietly, safeOpen } from './safe_open.js';
import { clean } from './sanitize.js';
import { validateTheme, type Rule } from './validate.js';
import type { ViewNotice } from './view_line.js';

/** §8.4.2: at most this many files load from one folder, and each is at most this many bytes. */
export const THEME_FILES = 64;
export const THEME_BYTES = 256 * 1024;
/** A file name on the view line is cut like an agent's name. */
const NAME_CAP = 128;
/** Past this many, the rest share one notice, so a folder of bad files can't take every turn (D131). */
const NAMED = 3;

export type SkipRule = 'symlink' | 'not a file' | 'unreadable' | 'not yours' | 'over 256 KiB' | 'over 64 files' | 'not JSON' | Rule;

export interface Skip {
  /** The file's name, cleaned. Never a path: the folder is the person's own. */
  readonly file: string;
  readonly rule: SkipRule;
}

/** D169: a loaded file that an earlier one in its folder overrides, and the file that wins. Both cleaned. */
export interface Override {
  readonly file: string;
  readonly by: string;
}

export interface Loaded {
  readonly themes: readonly Candidate[];
  readonly skipped: readonly Skip[];
  /** In name order. Every overridden file is also in `themes`: this reports, it doesn't filter. */
  readonly overridden: readonly Override[];
}

export interface LoadOptions {
  readonly source: Candidate['source'];
  /** Files must belong to this user (§8.4.2). Absent, ownership isn't checked: the package's own
   *  files belong to whoever installed it. */
  readonly uid?: number;
}

const SUFFIX = '.theme.json';
const STRICT = new TextDecoder('utf-8', { fatal: true });

/** D169: NFC, then UTF-16 code units, as JavaScript compares strings, and the raw name breaks a tie, so
 *  a folder sorts the same on every machine whatever form its file system kept. Never the locale. */
export function compareNames(a: string, b: string): number {
  const [x, y] = [a.normalize('NFC'), b.normalize('NFC')];
  if (x !== y) return x < y ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The order a folder's files are read in, tested here rather than through what a file system lists. */
export function inNameOrder(names: readonly string[]): string[] {
  return [...names].sort(compareNames);
}

function names(folder: string): string[] {
  try {
    return inNameOrder(readdirSync(folder).filter((name) => name.endsWith(SUFFIX)));
  } catch {
    return []; // No folder is no themes, and says nothing: most people have none.
  }
}

/** The file's bytes, or why not. Reads one byte past the cap, so a file that grew after `fstat` is caught. */
function read(path: string, uid: number | undefined): { readonly bytes: Buffer } | { readonly rule: SkipRule } {
  const opened = safeOpen(path);
  if (!opened.ok) {
    if (opened.refusal === 'symlink') return { rule: 'symlink' };
    return { rule: opened.refusal === 'not_regular' ? 'not a file' : 'unreadable' };
  }
  const { fd, stat } = opened;
  try {
    if (uid !== undefined && stat.uid !== uid) return { rule: 'not yours' };
    if (stat.size > THEME_BYTES) return { rule: 'over 256 KiB' };
    const buffer = Buffer.alloc(THEME_BYTES + 1);
    let filled = 0;
    for (;;) {
      const n = readSync(fd, buffer, filled, buffer.length - filled, null);
      if (n === 0) break;
      filled += n;
      if (filled === buffer.length) return { rule: 'over 256 KiB' };
    }
    return { bytes: buffer.subarray(0, filled) };
  } catch {
    return { rule: 'unreadable' };
  } finally {
    closeQuietly(fd);
  }
}

function parse(bytes: Buffer): unknown {
  try {
    return JSON.parse(STRICT.decode(bytes)) as unknown;
  } catch {
    return undefined;
  }
}

/** Never throws: a folder the follower can't read loads nothing, and one bad file costs only itself. */
export function loadThemes(folder: string, { source, uid }: LoadOptions): Loaded {
  const themes: Candidate[] = [];
  const skipped: Skip[] = [];
  const overridden: Override[] = [];
  // The first loaded file per key and value. A name and a profile never override each other (D169).
  const first = { name: new Map<string, string>(), profile: new Map<string, string>() };
  for (const [index, name] of names(folder).entries()) {
    const file = clean(name, NAME_CAP);
    if (index >= THEME_FILES) {
      skipped.push({ file, rule: 'over 64 files' });
      continue;
    }
    const got = read(join(folder, name), uid);
    if ('rule' in got) {
      skipped.push({ file, rule: got.rule });
      continue;
    }
    const value = parse(got.bytes);
    if (value === undefined) {
      skipped.push({ file, rule: 'not JSON' });
      continue;
    }
    const [broken] = validateTheme(value);
    if (broken !== undefined) {
      skipped.push({ file, rule: broken.rule });
      continue;
    }
    const theme = value as Theme;
    themes.push({ source, theme });
    // The validator holds exactly one key, a string (D160).
    const [key, bound] = theme.agent?.name !== undefined ? (['name', theme.agent.name] as const) : (['profile', theme.agent?.profile ?? ''] as const);
    const by = first[key].get(bound);
    if (by !== undefined) overridden.push({ file, by });
    else first[key].set(bound, file);
  }
  return { themes, skipped, overridden };
}

/** §7.5: a theme skipped, naming the file and the rule. Fixed text around a cleaned name. */
export function themeNotices(skipped: readonly Skip[]): ViewNotice[] {
  const named = skipped.length > NAMED ? skipped.slice(0, NAMED - 1) : skipped;
  const notices = named.map(({ file, rule }) => ({ kind: 'theme', text: `theme skipped: ${file} (${rule})` }));
  const rest = skipped.length - named.length;
  return rest > 0 ? [...notices, { kind: 'theme', text: `${rest} more themes skipped` }] : notices;
}

/** The view line's theme notices for every source loaded: the skipped files, then a count of the
 *  overridden ones across all of them (D169). */
export function noticesOf(loads: readonly Loaded[]): ViewNotice[] {
  return [...themeNotices(loads.flatMap((l) => l.skipped)), ...overriddenNotices(loads.flatMap((l) => l.overridden))];
}

/** D169: a count of every source's overridden files, as information (D135). Names are `validate`'s: two
 *  would run past the room the counts need at 80 columns. */
export function overriddenNotices(overridden: readonly Override[]): ViewNotice[] {
  const n = overridden.length;
  if (n === 0) return [];
  return [{ kind: 'overridden', text: n === 1 ? '1 theme overridden' : `${n} themes overridden` }];
}
