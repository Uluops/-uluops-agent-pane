// The one way the follower opens a file (spec §5.3, D80, D98). O_NOFOLLOW refuses a symlinked
// final component, O_NONBLOCK keeps a FIFO from hanging the open, and fstat refuses anything
// that isn't a regular file. Components above the leaf aren't walked: Node has no openat, and a
// same-user swap there is conceded by §9.1.
import { closeSync, constants, fstatSync, openSync, type Stats } from 'node:fs';

export type OpenRefusal = 'missing' | 'symlink' | 'not_regular' | 'unreadable';

export type Opened =
  | { readonly ok: true; readonly fd: number; readonly stat: Stats }
  | { readonly ok: false; readonly refusal: OpenRefusal };

const FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

function refusalFor(code: string | undefined): OpenRefusal {
  if (code === 'ENOENT' || code === 'ENOTDIR') return 'missing';
  if (code === 'ELOOP') return 'symlink';
  if (code === 'ENXIO') return 'not_regular'; // A socket.
  return 'unreadable';
}

export function safeOpen(path: string): Opened {
  let fd: number;
  try {
    fd = openSync(path, FLAGS);
  } catch (error) {
    return { ok: false, refusal: refusalFor((error as NodeJS.ErrnoException).code) };
  }
  const stat = fstatSync(fd);
  if (stat.isFile()) return { ok: true, fd, stat };
  closeSync(fd);
  return { ok: false, refusal: 'not_regular' };
}
