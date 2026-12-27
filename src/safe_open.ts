// The one way the follower opens a file (spec §5.3, D80, D98). O_NOFOLLOW refuses a symlinked
// final component, O_NONBLOCK keeps a FIFO from hanging the open, and fstat refuses anything
// that isn't a regular file. Components above the leaf aren't walked: Node has no openat, and a
// same-user swap there is conceded by §9.1.
import { closeSync, constants, fstatSync, lstatSync, openSync, type Stats } from 'node:fs';

export type OpenRefusal = 'missing' | 'symlink' | 'not_regular' | 'unreadable';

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

/** Never throws: `poll` reads every file through here, and one throw loses every record it holds. */
export function safeOpen(path: string): Opened {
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
  if (stat.isFile()) return { ok: true, fd, stat };
  closeQuietly(fd);
  return { ok: false, refusal: 'not_regular' };
}
