// Reads one growing file as lines. A line counts only at its newline byte, so a half-written last
// line waits and a session killed mid-write costs nothing (§5.3). The split is on the byte, not
// through `readline`, which also ends a line at U+2028, U+2029 and a bare CR, all of which JSON
// allows inside a string. Held bytes stay under the cap, whatever a file does.
import { readSync } from 'node:fs';
import { closeQuietly, safeOpen, type OpenOptions, type OpenRefusal } from './safe_open.js';

/** D79: the largest real line is 1.3 MB. */
export const LINE_CAP = 4 * 1024 * 1024;
/** Per read, so a cold start hands lines to the screen as it goes (§5.3). */
export const READ_BUDGET = 8 * 1024 * 1024;

const NEWLINE = 0x0a;
/** No inode: a file that vanished comes back as a new one, even on the same number. */
const GONE = -1;
const chunk = Buffer.allocUnsafe(1024 * 1024); // Shared: every read here is synchronous.

export interface TailRead {
  readonly lines: string[];
  /** Lines over the cap, each counted once at its newline. */
  readonly skipped: number;
  readonly bytes: number;
  /** The file holds more than this read's budget took. */
  readonly more: boolean;
  /**
   * The file shrank or was replaced, so it is read again from the top. A rewrite in place that
   * doesn't shrink reads as an append (D117), and so does a delete and recreate that lands on the
   * same inode with no read between: ext4 reuses the number at once, APFS doesn't.
   */
  readonly restarted: boolean;
  readonly mtimeMs: number;
  readonly refusal?: OpenRefusal;
}

export class Tail {
  private offset = 0;
  private inode: number | undefined;
  private held: Buffer[] = [];
  private heldBytes = 0;
  private overflowed = false;

  /** `open` goes to every `safeOpen`: `canonical` for a file spelled under a resolved root. */
  constructor(
    readonly path: string,
    private readonly open: OpenOptions = {},
  ) {}

  /** Bytes read so far, through the last whole line. */
  get consumed(): number {
    return this.offset;
  }

  /**
   * Reads on from the last offset, at most `budget` bytes: the last chunk is cut to what the budget
   * leaves, so a read never passes it (dashboard DB-31; it once read whole 1 MiB chunks, up to a chunk
   * over). A line the budget cuts waits in `held` for the next read. Never throws: a file that can't be
   * opened comes back as a `refusal`, and one that fails partway returns the lines it had with `refusal` set.
   */
  read(budget: number = READ_BUDGET): TailRead {
    const opened = safeOpen(this.path, this.open);
    if (!opened.ok) {
      const { refusal } = opened;
      // Something else may stand here now. An unreadable file is the same file, so it picks up where it was.
      if (refusal !== 'unreadable' && this.inode !== undefined) this.inode = GONE;
      return { lines: [], skipped: 0, bytes: 0, more: false, restarted: false, mtimeMs: 0, refusal };
    }
    const { fd, stat } = opened;
    const lines: string[] = [];
    let skipped = 0;
    let bytes = 0;
    try {
      const restarted = stat.size < this.offset || (this.inode !== undefined && stat.ino !== this.inode);
      if (restarted) this.restart();
      this.inode = stat.ino;
      const done = { restarted, mtimeMs: stat.mtimeMs };
      try {
        while (this.offset < stat.size && bytes < budget) {
          const length = Math.min(chunk.length, stat.size - this.offset, budget - bytes);
          const count = readSync(fd, chunk, 0, length, this.offset);
          if (count === 0) break;
          this.offset += count;
          bytes += count;
          skipped += this.take(chunk.subarray(0, count), lines);
        }
      } catch {
        // The offset has moved past these lines, so they go back with the failure, not down with it.
        // `more` holds replay open while reads make progress; one that makes none can't spin.
        return { lines, skipped, bytes, more: bytes > 0, ...done, refusal: 'unreadable' };
      }
      return { lines, skipped, bytes, more: this.offset < stat.size, ...done };
    } finally {
      closeQuietly(fd);
    }
  }

  private restart(): void {
    this.offset = 0;
    this.drop();
    this.overflowed = false;
  }

  private drop(): void {
    this.held = [];
    this.heldBytes = 0;
  }

  /** Moves whole lines out of one chunk and returns how many were over the cap. */
  private take(bytes: Buffer, lines: string[]): number {
    let skipped = 0;
    let start = 0;
    for (let end = bytes.indexOf(NEWLINE); end !== -1; end = bytes.indexOf(NEWLINE, start)) {
      const piece = bytes.subarray(start, end);
      if (this.overflowed || this.heldBytes + piece.length > LINE_CAP) {
        skipped += 1;
      } else if (this.heldBytes + piece.length > 0) { // A blank line says nothing, so it costs nothing.
        lines.push(Buffer.concat([...this.held, piece]).toString('utf8'));
      }
      this.drop();
      this.overflowed = false;
      start = end + 1;
    }
    const rest = bytes.subarray(start);
    if (this.heldBytes + rest.length > LINE_CAP) {
      this.drop();
      this.overflowed = true;
    } else if (!this.overflowed && rest.length > 0) {
      this.held.push(Buffer.from(rest)); // A copy: the chunk is reused.
      this.heldBytes += rest.length;
    }
    return skipped;
  }
}
