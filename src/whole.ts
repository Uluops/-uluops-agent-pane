// Reads a small file that its writer replaces whole (`spool-r3.jsonl`, which the in-session pane rebuilds from what it
// holds, D317), as lines. `Tail` is for a file that only grows: it reads on from an offset, so it has to notice that
// what is behind the offset changed. Three reviews each found a rewrite it missed (runs #48, #65, #67), the last one
// landing between two reads of one look. Here there is one read a look, of the whole file, compared with the very
// bytes the last look delivered. Whatever was missed or caught half-written differs at the next look.
import { readSync } from 'node:fs';
import { SPOOL_R3_CAP } from './asks.js';
import { closeQuietly, safeOpen } from './safe_open.js';
import type { TailRead } from './tail.js';

const NEWLINE = 0x0a;
/** One over the cap, so a file past it shows. Shared: every read here is synchronous. */
const room = Buffer.allocUnsafe(SPOOL_R3_CAP + 1);

export class Whole {
  /** The bytes delivered, through the last whole line. */
  private last: Buffer = Buffer.alloc(0);

  constructor(readonly path: string) {}

  /**
   * The lines added since the last look, or, when what was read before is no longer how the file starts, all of them
   * with `restarted`. A last line with no newline yet waits. Takes no budget: the file is at most `SPOOL_R3_CAP`, and
   * a larger one is not the pane's, so it is refused. Never throws, and a look that is refused changes nothing.
   */
  read(): TailRead {
    const none = { lines: [], skipped: 0, bytes: 0, more: false, restarted: false };
    const opened = safeOpen(this.path);
    if (!opened.ok) return { ...none, mtimeMs: 0, refusal: opened.refusal };
    const { fd, stat: { mtimeMs } } = opened;
    let size = 0;
    try {
      for (let count = -1; count !== 0 && size < room.length; size += count) count = readSync(fd, room, size, room.length - size, size);
    } catch {
      return { ...none, mtimeMs, refusal: 'unreadable' };
    } finally {
      closeQuietly(fd);
    }
    if (size > SPOOL_R3_CAP) return { ...none, mtimeMs, refusal: 'unreadable' };
    const now = room.subarray(0, size);
    const whole = now.subarray(0, now.lastIndexOf(NEWLINE) + 1);
    const restarted = !whole.subarray(0, this.last.length).equals(this.last);
    const fresh = restarted ? whole : whole.subarray(this.last.length);
    this.last = Buffer.from(whole); // A copy: `room` is reused.
    const lines = fresh.toString('utf8').split('\n').filter((line) => line !== '');
    return { ...none, lines, bytes: fresh.length, restarted, mtimeMs };
  }
}
