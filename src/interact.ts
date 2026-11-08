// Selection (layout spec §5.1, D82): a fold over key presses, held by the shell. `ids` are the drawn
// panes in the grid, and every agent once a pane is open, so `→` in an open pane reaches agents the grid
// had no room for. `view` is the open pane's painted line count and its page height: scroll is clamped
// by what `paint` drew, never by a guess. Pure; the shell reads the keyboard and calls this.

export type Action = 'next' | 'prev' | 'open' | 'close' | 'up' | 'down' | 'page_up' | 'page_down';

export interface Ui {
  /** The pane the cursor is on. Null or gone, it falls back to the first pane. */
  readonly cursor?: string | null;
  /** The open pane, if any. */
  readonly selected?: string | null;
  /** How many lines of the open pane are scrolled past. */
  readonly scroll?: number;
}

export interface PaneShape {
  /** Lines `paint` drew for the open pane. Absent, nothing can scroll. */
  readonly lines?: number;
  /** Lines it shows at once: a page. */
  readonly page?: number;
}

export function interact(ui: Ui, key: Action, ids: readonly string[], view: PaneShape = {}): Ui {
  const page = Math.max(1, view.page ?? 1);
  // The furthest scroll puts the last line on the bottom row, so the last page is a full one and
  // the keys stop when the more-below mark goes (D143).
  const last = Math.max(0, (view.lines ?? 0) - page);
  const scroll = ui.scroll ?? 0;
  const opened = ui.selected !== undefined && ui.selected !== null;
  // With no panes there is nothing to move to or open; scrolling and closing still mean what they say.
  if (ids.length === 0 && (key === 'next' || key === 'prev' || key === 'open')) return ui;
  const here = opened ? ui.selected : ui.cursor;
  const found = ids.indexOf(here as string);
  const at = found === -1 ? 0 : found;
  switch (key) {
    case 'next':
    case 'prev': {
      const to = ids[(at + (key === 'next' ? 1 : -1) + ids.length) % ids.length] as string;
      // An open pane moves with the cursor, and the new one starts at its top.
      return opened ? { ...ui, cursor: to, selected: to, scroll: 0 } : { ...ui, cursor: to };
    }
    case 'open':
      return { ...ui, cursor: ids[at] as string, selected: ids[at] as string, scroll: 0 };
    case 'close':
      return { ...ui, selected: null, scroll: 0 };
    case 'down':
    case 'page_down':
      return { ...ui, scroll: Math.min(scroll + (key === 'page_down' ? page : 1), last) };
    case 'up':
    case 'page_up':
      return { ...ui, scroll: Math.max(0, scroll - (key === 'page_up' ? page : 1)) };
    default:
      return ui;
  }
}

/** What a key press asks for: an action, quitting, or nothing. */
export type Press = Action | 'quit';

/** Sequences by what they ask for. `ESC [` (CSI) and `ESC O` (SS3, application cursor mode) both name
 *  the arrows; page keys are `ESC [5~` and `ESC [6~`. */
const SEQUENCES: Readonly<Record<string, Press>> = {
  '\u001b[C': 'next',
  '\u001bOC': 'next',
  '\u001b[D': 'prev',
  '\u001bOD': 'prev',
  '\u001b[A': 'up',
  '\u001bOA': 'up',
  '\u001b[B': 'down',
  '\u001bOB': 'down',
  '\u001b[5~': 'page_up',
  '\u001b[6~': 'page_down',
};

const SINGLE: Readonly<Record<string, Press>> = {
  '\r': 'open',
  '\n': 'open',
  ' ': 'page_down',
  q: 'quit',
  Q: 'quit',
  '\u0003': 'quit',
};

/** The end of a CSI sequence: its final byte (ECMA-48 §5.4), or the chunk's end if it is cut short. */
function csiEnd(chunk: string, from: number): number {
  for (let n = from; n < chunk.length; n += 1) {
    const code = chunk.charCodeAt(n);
    if (code >= 0x40 && code <= 0x7e) return n + 1;
  }
  return chunk.length;
}

/**
 * A chunk of raw-mode input, key by key. Every sequence is read whole, so a key this doesn't know is
 * skipped as one key, and its bytes can't be read as others: `ESC [ 1 ; 5 q` is ctrl-something, not a
 * quit. An `ESC` alone, or before another `ESC`, is `esc`; `ESC` before any other character is an alt
 * chord, skipped with that character. A pasted `q` still quits: it is a key like any other.
 */
export function keys(chunk: string): Press[] {
  const out: Press[] = [];
  let n = 0;
  while (n < chunk.length) {
    const char = chunk[n] as string;
    if (char !== '\u001b') {
      const press = Object.hasOwn(SINGLE, char) ? SINGLE[char] : undefined;
      if (press !== undefined) out.push(press);
      n += 1;
      continue;
    }
    const next = chunk[n + 1];
    if (next === undefined || next === '\u001b') {
      out.push('close');
      n += 1;
      continue;
    }
    const end = next === '[' ? csiEnd(chunk, n + 2) : next === 'O' ? Math.min(chunk.length, n + 3) : n + 2;
    const sequence = chunk.slice(n, end);
    const press = Object.hasOwn(SEQUENCES, sequence) ? SEQUENCES[sequence] : undefined;
    if (press !== undefined) out.push(press);
    n = end;
  }
  return out;
}
