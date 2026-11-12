// `agent-pane validate <file>` (spec §8.4.4, §8.4.6): the load rules and the validator on one file, then,
// when the file sits in a folder `follow` reads, what it overrides there and what overrides it (D169). The
// folder is decided by real path, so a symlinked folder counts as itself (D91). Everything printed that
// came from the file or its name passes `clean` (§7.4); the rest is fixed text.
import { basename, dirname } from 'node:path';
import { realpathOrSelf } from './sessions.js';
import { statOf } from './safe_open.js';
import { clean } from './sanitize.js';
import { checkFile, loadThemes, type Checked } from './themes.js';
import type { Candidate } from './resolve.js';

/** A file name is cut as a loaded one is on the view line. */
const NAME_CAP = 128;
/** Past this many problems the rest are counted: a file made of bad keys can't flood a terminal. */
const PROBLEMS_SHOWN = 40;
const SUFFIX = '.theme.json';

/** The folders `follow` reads, by real path. The injected one has no path until P7 (D165). */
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
}

const FOLDER_WORDS: Readonly<Record<Exclude<Candidate['source'], 'injected'>, string>> = {
  user: 'your themes folder',
  shipped: "the package's themes folder",
};

export function checkTheme(path: string, folders: Folders): CheckReport {
  const name = clean(basename(path), NAME_CAP);
  if (statOf(path) === undefined) return { loads: false, lines: [`${name}: no such file`], checked: undefined };
  const folder = realpathOrSelf(dirname(path));
  const source = folder === folders.user ? 'user' : folder === folders.shipped ? 'shipped' : undefined;
  // The package's files are whoever installed it's; any other file is checked as one of the person's.
  const checked = checkFile(path, source === 'shipped' ? undefined : folders.uid);
  const lines: string[] = [];
  let loads = !('rule' in checked);
  if ('rule' in checked) {
    lines.push(`${name}: does not load (${checked.rule})`);
    for (const problem of checked.problems.slice(0, PROBLEMS_SHOWN)) {
      lines.push(`  ${problem.rule}: ${clean(problem.at, NAME_CAP)} ${clean(problem.detail)}`);
    }
    const more = checked.problems.length - PROBLEMS_SHOWN;
    if (more > 0) lines.push(`  and ${more} more`);
  } else {
    lines.push(`${name}: loads`);
  }
  if (source === undefined) {
    lines.push('not in a folder follow reads; checked alone');
    return { loads, lines, checked };
  }
  const where = FOLDER_WORDS[source];
  if (!basename(path).endsWith(SUFFIX)) {
    lines.push(`in ${where}, but only *${SUFFIX} files load there`);
    return { loads: false, lines, checked };
  }
  const load = loadThemes(folder, { source, ...(source === 'user' && folders.uid !== undefined ? { uid: folders.uid } : {}) });
  if (load.unreadable !== undefined) {
    lines.push(`in ${where}, which can't be read; checked alone`);
    return { loads, lines, checked };
  }
  lines.push(`in ${where}`);
  const capped = load.skipped.find((skip) => skip.file === name && skip.rule === 'over 64 files');
  if (capped !== undefined) {
    lines.push('  not loaded: past the first 64 files in name order');
    loads = false;
  }
  // A refused or invalid file overrides nothing (§8.4.4), so only a loaded one has relations to name.
  for (const { file, by } of load.overridden) {
    if (file === name) lines.push(`  overridden by ${by}`);
    if (by === name) lines.push(`  overrides ${file}`);
  }
  return { loads, lines, checked };
}
