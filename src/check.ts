// `agent-pane validate <file>` (spec §8.4.4, §8.4.6): the load rules and the validator on one file, then,
// when the file sits in a folder `follow` reads, what it overrides there and what overrides it (D169). The
// folder and the file are known by device and inode, not by how the path is spelled: a symlinked folder
// counts as itself (D91), and so does one reached in another case or Unicode form on a file system that
// ignores both (run #16, F6). Everything printed that came from the file or its name passes `clean`
// (§7.4); the rest is fixed text.
import { lstatSync, readdirSync, statSync, type BigIntStats } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { clean } from './sanitize.js';
import type { Problem } from '@uluops/agent-pane-theme';
import { contrast, DEPTHS, FLOOR, hexAt, LIGHT, luminance, TERMINAL } from '@uluops/agent-pane-theme/colour';
import { paletteOf, STATE_STYLE } from './style.js';
import { checkFile, loadThemes, type Checked } from './themes.js';
import type { Candidate, Theme } from './resolve.js';
import { PROFILES } from './shipped.js';

/** A file name is cut as a loaded one is on the view line. */
const NAME_CAP = 128;
/** Past this many problems the rest are counted: a file made of bad keys can't flood a terminal. */
const PROBLEMS_SHOWN = 40;
const SUFFIX = '.theme.json';

/** The folders `follow` reads, as it reads them; a file is matched to one by device and inode. The injected
 *  one has no path until P7 (D165). */
export interface Folders {
  readonly user: string;
  readonly shipped: string;
  /** The person's uid: their own folder's files must be theirs (§8.4.2). */
  readonly uid: number | undefined;
}

export interface CheckReport {
  readonly loads: boolean;
  readonly lines: readonly string[];
  /** The file's theme when it loads, for `preview`. */
  readonly checked: Checked | undefined;
  /** When it doesn't load, the line that says why, for `preview` to refuse with. */
  readonly reason?: string;
}

const FOLDER_WORDS: Readonly<Record<Exclude<Candidate['source'], 'injected'>, string>> = {
  user: 'your themes folder',
  shipped: "the package's themes folder",
};

/** Why the file can't even be looked at, or undefined when it can. A path under a folder with no search
 *  permission is not a missing file. */
function absent(path: string): string | undefined {
  try {
    lstatSync(path);
    return undefined;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'no such file' : "can't be read";
  }
}

/** What the file system calls this path, following links, or undefined. Big, since an inode can pass
 *  2^53 on some file systems and two that round alike are not one. */
function idOf(path: string): BigIntStats | undefined {
  try {
    return statSync(path, { bigint: true, throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

function same(a: BigIntStats | undefined, b: BigIntStats | undefined): boolean {
  return a !== undefined && b !== undefined && a.dev === b.dev && a.ino === b.ino;
}

/** The file's name as its folder lists it, which is the name `loadThemes` reports: the name given when
 *  the folder has it, else the listed name that is the same file, as `SCOUT.theme.json` is
 *  `scout.theme.json` where case is ignored. The name given when neither is found. */
function listedName(folder: string, raw: string, path: string): string {
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return raw;
  }
  if (names.includes(raw)) return raw;
  const self = idOf(path);
  return names.find((entry) => same(idOf(join(folder, entry)), self)) ?? raw;
}

/**
 * What the palette leaves undrawn, under `loads` in D233's shape (recorder spec §7.4). Neither is a refusal:
 * the theme is valid and draws everywhere, so `validate` still exits 0. Every value printed is a number.
 * A drop is not a notice in `follow` (D259): it draws like an unthemed pane, so it is told to the theme's
 * author here, at every depth, where `preview` shows only the terminal's one.
 *
 * @param theme A loaded theme.
 * @returns An `accent:` line when the accent is dropped on the terminal at any depth (D243), with an `icon:` line
 *   when the theme's icon paints both accent and ink, which then draw alike; and a
 *   `ground:` line when the theme is light (D238, D261). Empty for a theme with neither.
 */
/** Whether a theme's icon paints both roles, read through its legend. No icon, or a malformed one, paints neither. */
function paintsBoth(theme: Theme, one: string, other: string): boolean {
  const rows: unknown = theme.sprite?.icon;
  const legend: unknown = theme.sprite?.legend;
  if (!Array.isArray(rows) || legend === null || typeof legend !== 'object') return false;
  const roles = new Set<unknown>();
  for (const row of rows) if (typeof row === 'string') for (const char of row) if (Object.hasOwn(legend, char)) roles.add((legend as Record<string, unknown>)[char]);
  return roles.has(one) && roles.has(other);
}

export function paletteLines(theme: Theme): string[] {
  const palette = paletteOf(theme);
  if (palette === null) return [];
  const lines: string[] = [];
  const dropped = DEPTHS.filter((depth) => !palette.kept[depth]);
  if (dropped.length > 0) {
    // The sixteen are read as xterm's defaults, which terminal themes remap, so the line names its basis.
    const ratios = dropped.map((depth) => `${palette.onTerminal[depth].toFixed(2)}:1${depth === 'ansi16' ? " on xterm's defaults" : ''}`);
    lines.push(`  accent: dropped on the terminal at ${dropped.join(', ')} (${ratios.join(', ')}; needs ${FLOOR.accent.toFixed(1)}:1 on ${TERMINAL})`);
    // A dropped accent draws as the sprite's ink, so an icon that paints both loses that edge inside the art
    // (D243 reaches the icon; a stated limit, D331): the author learns it here, as the studio's preview shows it.
    if (paintsBoth(theme, 'accent', 'ink')) lines.push(`  icon: its accent and ink cells draw alike at ${dropped.join(', ')}, where the accent is dropped`);
  }
  if (palette.light) {
    lines.push(`  ground: light (luminance ${luminance(palette.ground.truecolor).toFixed(2)}, over ${LIGHT}), so the pane is drawn in the terminal's own colours; ground, ink and muted not used`);
  }
  return lines;
}

/** D292: the rung the theme binds on, against the shipped `profiles.json`, as information: never a warning and
 *  never the exit code, since a correct theme for a person's own agent is unknown to `profiles.json` (G7). */
export function bindLine(theme: Theme): string {
  const name = theme.agent?.name;
  if (typeof name === 'string') {
    const row = PROFILES.get(name);
    return row === undefined
      ? `  binds by name: ${clean(name, NAME_CAP)} (not in the shipped profiles: your own agent, or a misspelled one)`
      : `  binds by name: ${clean(name, NAME_CAP)} (in the shipped profiles, archetype ${row.agent_type})`;
  }
  const profile = theme.agent?.profile;
  if (typeof profile !== 'string') return '  binds to nothing';
  const n = [...PROFILES.values()].filter((row) => row.profile === profile).length;
  return n === 0
    ? `  binds by profile: ${clean(profile, NAME_CAP)} (no agent in the shipped profiles carries it)`
    : `  binds by profile: ${clean(profile, NAME_CAP)} (${n} agent${n === 1 ? '' : 's'} in the shipped profiles)`;
}

export function checkTheme(path: string, folders: Folders): CheckReport {
  const raw = basename(path);
  const name = clean(raw, NAME_CAP);
  const missing = absent(path);
  if (missing !== undefined) {
    const line = `${name}: ${missing}`;
    return { loads: false, lines: [line], checked: undefined, reason: line };
  }
  const here = idOf(dirname(path));
  const source = same(here, idOf(folders.user)) ? 'user' : same(here, idOf(folders.shipped)) ? 'shipped' : undefined;
  // The package's files are whoever installed it's; any other file is checked as one of the person's.
  const checked = checkFile(path, source === 'shipped' ? undefined : folders.uid);
  const lines: string[] = [];
  const loads = !('rule' in checked);
  if ('rule' in checked) {
    lines.push(`${name}: does not load (${checked.rule})`);
    if (checked.detail !== undefined) lines.push(`  ${clean(checked.detail)}`);
    for (const problem of checked.problems.slice(0, PROBLEMS_SHOWN)) {
      lines.push(`  ${problem.rule}: ${clean(problem.at, NAME_CAP)} ${clean(problem.detail)}`);
    }
    const more = checked.problems.length - PROBLEMS_SHOWN;
    if (more > 0) lines.push(`  and ${more} more`);
  } else {
    lines.push(`${name}: loads`);
    // D233: a field the fence dropped is named under `loads`, with the entry it matched; the theme still
    // loads, so `validate` exits 0, and `preview` draws it as `follow` would, the field as the pane's own.
    for (const problem of checked.dropped) lines.push(`  fence: ${clean(problem.at, NAME_CAP)} ${clean(problem.detail)}`);
    lines.push(...paletteLines(checked.theme));
    lines.push(bindLine(checked.theme));
  }
  /** The theme is valid and its folder's rules keep it out: the first line can't say `loads` over that (PC-7). */
  const keptOut = () => {
    if (loads) lines[0] = `${name}: valid, but not loaded`;
  };
  // A file that doesn't load says so on its first line.
  const verdict = loads ? {} : { reason: lines[0] as string };
  if (source === undefined) {
    lines.push('not in ~/.uluops/panes, so it is checked but not used');
    return { loads, lines, checked, ...verdict };
  }
  const where = FOLDER_WORDS[source];
  // From here the folder is read as follow reads it, under its own path, and the file goes by its listed name.
  const folder = source === 'user' ? folders.user : folders.shipped;
  const listed = listedName(folder, raw, path);
  if (!listed.endsWith(SUFFIX)) {
    const line = `in ${where}, but only *${SUFFIX} files load there; rename it to end in ${SUFFIX}`;
    keptOut();
    lines.push(line);
    return { loads: false, lines, checked, reason: loads ? `${name}: ${line}` : (lines[0] as string) };
  }
  const load = loadThemes(folder, { source, ...(source === 'user' && folders.uid !== undefined ? { uid: folders.uid } : {}) });
  // F7 (run #16): `follow` loads nothing from a folder it can't list (D172), so neither does this, as a
  // file without the suffix doesn't load however valid. The file was still checked, above.
  if (load.unreadable !== undefined) {
    const line = `in ${where}, which can't be read, so follow loads nothing from it`;
    keptOut();
    lines.push(line);
    return { loads: false, lines, checked, reason: loads ? `${name}: ${line}` : (lines[0] as string) };
  }
  lines.push(`in ${where}`);
  // Matched on the names as listed: two names can clean to one string, and only one of them is this file.
  const capped = load.skipped.find((skip) => skip.raw === listed && skip.rule === 'over 64 files');
  if (capped !== undefined) {
    keptOut();
    lines.push('  not loaded: past the first 64 files in name order');
    return { loads: false, lines, checked, reason: `${name}: not loaded, past the first 64 files in name order` };
  }
  // A refused or invalid file overrides nothing (§8.4.4), so only a loaded one has relations to name.
  for (const { file, by, rawFile, rawBy } of load.overridden) {
    if (rawFile === listed) lines.push(`  overridden by ${by}`);
    if (rawBy === listed) lines.push(`  overrides ${file}`);
  }
  return { loads, lines, checked, ...verdict };
}

/** What `preview` says when it won't draw: why, and `validate` only when that would say more (PC-7: a missing file was sent
 *  there to be told it is missing). */
export function previewRefused(report: CheckReport): string {
  const { checked, reason = 'that theme does not load' } = report;
  const more = checked !== undefined && 'rule' in checked && (checked.detail !== undefined || checked.problems.length > 0);
  return more ? `${reason}; agent-pane validate says why` : reason;
}

/** D170: the theme `preview` may draw, or undefined. What wouldn't load isn't previewed, for any reason
 *  `validate` gives, the folder's rules included: a valid file is not enough. */
export function loadedTheme(report: CheckReport): Theme | undefined {
  return report.loads && report.checked !== undefined && 'theme' in report.checked ? report.checked.theme : undefined;
}

/**
 * The package's own state colours against the contrast floor (§8.8): each tone's ink must clear `FLOOR.ink`
 * on its ground at every depth. It reads no theme; a theme cannot change these colours. Moved here from
 * `validate.ts` when the validator moved to `@uluops/agent-pane-theme` (D336): it reads the pane's
 * `STATE_STYLE`, so it stays with the pane, and this module is neither a stage nor in the plugin's copy.
 *
 * @returns A `legibility` problem for each tone and depth under `FLOOR.ink`. Empty in a sound build.
 */
export function toneProblems(): Problem[] {
  const out: Problem[] = [];
  for (const [tone, { fg, bg }] of Object.entries(STATE_STYLE)) {
    for (const depth of DEPTHS) {
      const ratio = fg === undefined || bg === undefined ? 0 : contrast(hexAt(fg, depth), hexAt(bg, depth));
      if (!(ratio >= FLOOR.ink)) out.push({ rule: 'legibility', at: `tone/${tone}`, detail: `${ratio.toFixed(2)}:1 at ${depth}, needs ${FLOOR.ink}:1` });
    }
  }
  return out;
}
