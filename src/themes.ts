// Loading themes (spec §8.4.2): the package's own and the person's folder, once, when the follower starts,
// so nothing written mid-run takes effect in that view. Every file is opened through `safe_open`, so a
// symlink, a FIFO or a folder named like a theme is refused; a person's file must be theirs; files and
// bytes are capped; and every file is validated (D157) before `resolve` can bind it. A file that fails any
// of these is skipped and named, with the rule it broke, on the view line. The one exception is the word
// fence (recorder spec §6.5): a field it refuses is dropped and the rest of the theme loads, with an
// information notice naming the field. The folder itself is resolved once by the caller, so a
// dotfile-managed `~/.uluops/panes` works (D91).
//
// Within one folder the first file in name order wins (D169, spec §8.4.4): the name is how the folder's
// owner chooses, as in `conf.d`. A later loaded file that binds the same key and value is overridden. It
// stays loaded, since `resolve` already takes the first, and is reported as a `{file, by}` pair, which the
// view line counts as information, never a fault.
import { readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import type { Candidate, Theme } from './resolve.js';
import { closeQuietly, safeOpen } from './safe_open.js';
import { clean, cleanAll } from './sanitize.js';
import { validateTheme, type FenceKind, type Problem, type Rule } from '@uluops/agent-pane-theme';
import type { ViewNotice } from './view_line.js';

/** §8.4.2: at most this many files load from one folder, and each is at most this many bytes. */
export const THEME_FILES = 64;
export const THEME_BYTES = 256 * 1024;
/** A file name on the view line is cut like an agent's name. */
const NAME_CAP = 128;
/** Past this many, the rest share one notice, so a folder of bad files can't take every turn (D131). */
const NAMED = 3;

export type SkipRule = 'symlink' | 'not a file' | 'unreadable' | 'not yours' | 'over 256 KiB' | 'over 64 files' | 'not JSON' | 'nested too deep' | Rule;

export interface Skip {
  /** The file's name, cleaned. Never a path: the folder is the person's own. */
  readonly file: string;
  /** The name as listed, for matching only, never for printing: two names can clean to one string. */
  readonly raw: string;
  readonly rule: SkipRule;
}

/** D169: a loaded file that an earlier one in its folder overrides, and the file that wins. `file` and
 *  `by` are cleaned for printing; `rawFile` and `rawBy` are the names as listed, for matching. */
export interface Override {
  readonly file: string;
  readonly by: string;
  readonly rawFile: string;
  readonly rawBy: string;
}

/** A field the fence dropped from a loaded file (§6.5): the file's name, cleaned, the field's pointer,
 *  and what the fence matched there. */
export interface Dropped {
  readonly file: string;
  readonly at: string;
  readonly kind: FenceKind;
}

export interface Loaded {
  /** The folder exists and couldn't be listed (D172). A missing folder is not this: it says nothing. */
  readonly unreadable?: Candidate['source'];
  readonly themes: readonly Candidate[];
  readonly skipped: readonly Skip[];
  /** In name order. Every overridden file is also in `themes`: this reports, it doesn't filter. */
  readonly overridden: readonly Override[];
  /** Fields the fence dropped from loaded files, in name order. */
  readonly dropped: readonly Dropped[];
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

/** The folder's theme files in name order, or why not. No folder is no themes, and says nothing: most
 *  people have none. Any other failure (a file where the folder should be, no permission) is said (D172). */
function names(folder: string): string[] | 'unreadable' {
  try {
    return inNameOrder(readdirSync(folder).filter((name) => name.endsWith(SUFFIX)));
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? [] : 'unreadable';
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

/** The value, or what stopped it, for `validate` to print under `not JSON`. The parser's message is the
 *  engine's wording, which changes between Node versions, and can quote the file: clean it before showing. */
function parse(bytes: Buffer): { readonly value: unknown } | { readonly detail: string } {
  if (bytes.length === 0) return { detail: 'the file is empty' };
  let text: string;
  try {
    text = STRICT.decode(bytes);
  } catch {
    return { detail: 'not UTF-8' };
  }
  try {
    return { value: JSON.parse(text) as unknown };
  } catch (error) {
    return { detail: error instanceof Error ? error.message : 'not JSON' };
  }
}

/** One file through the load rules after the cap, in §8.4.4's order: refusal, then JSON, then validation.
 *  Every problem is kept for `validate` to print; a notice names only the first rule. A theme that loads
 *  carries the fence's problems, one per field it dropped (§6.5). */
export type Checked =
  | { readonly rule: SkipRule; readonly problems: readonly Problem[]; readonly detail?: string }
  | { readonly theme: Theme; readonly dropped: readonly Problem[] };

/** The value with each pointer's key removed, so the field draws as the pane's own: no epigraph, the
 *  default caption, the spec's word, no closing, the harness name for the title (§6.5). A copy: the
 *  parsed value is not changed. */
function without(value: unknown, pointers: readonly string[]): unknown {
  const copy = structuredClone(value) as Record<string, unknown>;
  for (const at of pointers) {
    const keys = at.split('/').slice(1);
    const last = keys.pop() as string;
    let here: unknown = copy;
    for (const key of keys) here = typeof here === 'object' && here !== null ? (here as Record<string, unknown>)[key] : undefined;
    if (typeof here === 'object' && here !== null) delete (here as Record<string, unknown>)[last];
  }
  return copy;
}

/** The most levels a theme file may nest. The format uses under ten. */
const THEME_DEPTH = 32;

/** Whether `value` nests past `limit` levels: an object or array, even an empty one, at level `limit` (the root is
 * level 0). That is where the theme validator's own limit starts (theme 0.3.0), so a file at the edge is skipped
 * under this name, not as a `schema` problem. A level at a time, not by recursion, so no depth can overflow it. */
function deeperThan(value: unknown, limit: number): boolean {
  const objects = (items: readonly unknown[]) => items.filter((item): item is object => typeof item === 'object' && item !== null);
  let level = objects([value]);
  for (let depth = 0; level.length > 0; depth += 1) {
    if (depth >= limit) return true;
    level = objects(level.flatMap((item) => Object.values(item)));
  }
  return false;
}

export function checkFile(path: string, uid: number | undefined): Checked {
  const got = read(path, uid);
  if ('rule' in got) return { rule: got.rule, problems: [] };
  const parsed = parse(got.bytes);
  if ('detail' in parsed) return { rule: 'not JSON', problems: [], detail: parsed.detail };
  const { value } = parsed;
  // Before the validator, which walks by recursion: 120 KB of brackets overflowed the stack there, and one bad file
  // stopped every view (ship run #74).
  if (deeperThan(value, THEME_DEPTH)) return { rule: 'nested too deep', problems: [] };
  const problems = validateTheme(value);
  // Every rule but the fence skips the theme, so a value that trips both is skipped (§6.5).
  const broken = problems.find(({ rule }) => rule !== 'fence');
  if (broken !== undefined) return { rule: broken.rule, problems };
  // Only fence problems are left, one per field: the fence names the first thing it matched in each.
  const dropped = problems;
  // Cleaned at load (recorder spec D229), as `normalize` cleans every event: paint measures a theme's
  // text, and compose cleans what it draws, so text paint measured uncleaned could draw wider than it
  // measured. Validation already refuses every hidden character; this also caps stacked marks (D125).
  return { theme: cleanAll(without(value, dropped.map(({ at }) => at))) as Theme, dropped };
}

/** Never throws: a folder the follower can't read loads nothing and says so (D172), and one bad file
 *  costs only itself. */
export function loadThemes(folder: string, { source, uid }: LoadOptions): Loaded {
  const listed = names(folder);
  if (listed === 'unreadable') return { unreadable: source, themes: [], skipped: [], overridden: [], dropped: [] };
  const themes: Candidate[] = [];
  const skipped: Skip[] = [];
  const overridden: Override[] = [];
  const dropped: Dropped[] = [];
  // The first loaded file per key and value. A name and a profile never override each other (D169).
  const first = { name: new Map<string, { file: string; raw: string }>(), profile: new Map<string, { file: string; raw: string }>() };
  for (const [index, raw] of listed.entries()) {
    const file = clean(raw, NAME_CAP);
    if (index >= THEME_FILES) {
      skipped.push({ file, raw, rule: 'over 64 files' });
      continue;
    }
    const checked = checkFile(join(folder, raw), uid);
    if ('rule' in checked) {
      skipped.push({ file, raw, rule: checked.rule });
      continue;
    }
    const { theme } = checked;
    themes.push({ source, theme });
    // Every fence problem names its kind (`@uluops/agent-pane-theme`'s validator).
    for (const { at, kind } of checked.dropped) dropped.push({ file, at, kind: kind as FenceKind });
    // The validator holds exactly one key, a string (D160).
    const [key, bound] = theme.agent?.name !== undefined ? (['name', theme.agent.name] as const) : (['profile', theme.agent?.profile ?? ''] as const);
    const by = first[key].get(bound);
    if (by !== undefined) overridden.push({ file, by: by.file, rawFile: raw, rawBy: by.raw });
    else first[key].set(bound, { file, raw });
  }
  return { themes, skipped, overridden, dropped };
}

/** §7.5: a theme skipped, naming the file and the rule. Fixed text around a cleaned name. */
export function themeNotices(skipped: readonly Skip[]): ViewNotice[] {
  const named = skipped.length > NAMED ? skipped.slice(0, NAMED - 1) : skipped;
  const notices = named.map(({ file, rule }) => ({ kind: 'theme', text: `theme not used: ${file} (${rule}) · agent-pane validate says more` }));
  const rest = skipped.length - named.length;
  return rest > 0 ? [...notices, { kind: 'theme', text: `${rest} more themes not used` }] : notices;
}

/** D172: whose folder couldn't be listed. Fixed text: no path is echoed. */
const UNREADABLE: Readonly<Record<Candidate['source'], string>> = {
  user: "your themes folder can't be read",
  injected: "the injected themes folder can't be read",
  shipped: "the package's themes folder can't be read",
};

/** The view line's theme notices for every source loaded: a folder that couldn't be read (D172), the
 *  skipped files, then a count of the overridden ones across all of them (D169). */
export function noticesOf(loads: readonly Loaded[]): ViewNotice[] {
  const folders = loads.flatMap((l) => (l.unreadable === undefined ? [] : [{ kind: 'theme', text: UNREADABLE[l.unreadable] }]));
  return [
    ...folders,
    ...themeNotices(loads.flatMap((l) => l.skipped)),
    ...droppedNotices(loads.flatMap((l) => l.dropped)),
    ...overriddenNotices(loads.flatMap((l) => l.overridden)),
  ];
}

/** §6.5: a field the fence dropped, as information: the theme loaded, and the field draws as the pane's
 *  own. One is named, `theme field dropped: socrates.theme.json voice.labels.findings (pane word)`; more
 *  are counted, as overridden files are (D135). A fault hides it, as it hides every piece of information
 *  (`view_line.ts`), so `validate` is where an author is sent. Fixed text around a cleaned name. */
export function droppedNotices(dropped: readonly Dropped[]): ViewNotice[] {
  const [one] = dropped;
  if (one === undefined) return [];
  if (dropped.length > 1) return [{ kind: 'dropped', text: `${dropped.length} theme fields dropped` }];
  return [{ kind: 'dropped', text: `theme field dropped: ${one.file} ${one.at.slice(1).replaceAll('/', '.')} (${one.kind})` }];
}

/** D169: a count of every source's overridden files, as information (D135). Names are `validate`'s: two
 *  would run past the room the counts need at 80 columns. */
export function overriddenNotices(overridden: readonly Override[]): ViewNotice[] {
  const n = overridden.length;
  if (n === 0) return [];
  return [{ kind: 'overridden', text: n === 1 ? '1 theme overridden' : `${n} themes overridden` }];
}
