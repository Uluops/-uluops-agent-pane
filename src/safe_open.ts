// The one way the follower opens a file (spec §5.3, D80, D98). O_NOFOLLOW refuses a symlinked
// final component, O_NONBLOCK keeps a FIFO from hanging the open, and fstat refuses anything
// that isn't a regular file. Components above the leaf can't be walked one at a time (Node has no
// openat), so the open is checked after it is made (ship run #85, F-4): the path, looked up again,
// must still lead to the file the descriptor holds, and with `canonical` it must still resolve to
// its own spelling, with no link anywhere on it. Stated limit: these are separate calls, so a writer
// that swaps a folder in and back again between each of them is not caught. That needs a same-user
// writer, which can write what the pane reads anyway (§9.1).
import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync, statSync, type Stats } from 'node:fs';

/** `changed`: the path no longer leads to what was opened, or no longer resolves to its own spelling. */
export type OpenRefusal = 'missing' | 'symlink' | 'not_regular' | 'unreadable' | 'changed';

export interface OpenOptions {
  /** The path is spelled under a root resolved at start, with no link on it: refuse it if it now resolves elsewhere.
   *  Only for paths whose root existed when it was resolved (transcripts, meta.json): a root that did not, under a
   *  home reached through a link, keeps its unresolved spelling, and every read would be refused. */
  readonly canonical?: boolean;
}

export type Opened =
  | { readonly ok: true; readonly fd: number; readonly stat: Stats }
  | { readonly ok: false; readonly refusal: OpenRefusal };

const FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** `throwIfNoEntry` only covers ENOENT, and a live store also answers EACCES and ENOTDIR. */
export function statOf(path: string): Stats | undefined {
  try {
    return lstatSync(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

function refusalFor(code: string | undefined): OpenRefusal {
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'missing';
  return code === 'ELOOP' ? 'symlink' : 'unreadable';
}

/** A failed close has nothing left to lose, and a throw here would take the read's lines with it. */
export function closeQuietly(fd: number): void {
  try {
    closeSync(fd);
    // AUDIT-OK(no_empty_catch): The descriptor is gone either way.
  } catch {}
}

/** Whether `path`, looked up now, leads to the file `stat` describes and, for a canonical path, resolves to itself.
 *  JS `realpathSync` keeps the spelling given where nothing is a link, so a case alias does not count as moved. */
function stillThere(path: string, stat: Stats, canonical: boolean): boolean {
  try {
    const now = statSync(path);
    if (now.dev !== stat.dev || now.ino !== stat.ino) return false;
    return !canonical || realpathSync(path) === path;
  } catch {
    return false; // Gone, or a link to nowhere, since the open: not the file that was opened.
  }
}

/** Never throws: `poll` reads every file through here, and one throw loses every record it holds. */
export function safeOpen(path: string, options: OpenOptions = {}): Opened {
  let fd: number;
  try {
    fd = openSync(path, FLAGS);
  } catch (error) {
    return { ok: false, refusal: refusalFor((error as NodeJS.ErrnoException).code) };
  }
  let stat: Stats;
  try {
    stat = fstatSync(fd);
  } catch {
    closeQuietly(fd);
    return { ok: false, refusal: 'unreadable' };
  }
  if (!stat.isFile()) {
    closeQuietly(fd);
    return { ok: false, refusal: 'not_regular' };
  }
  if (stillThere(path, stat, options.canonical === true)) return { ok: true, fd, stat };
  closeQuietly(fd);
  return { ok: false, refusal: 'changed' };
}
