// Selection (layout spec §5.1, D82): a fold over key presses, held by the shell. `ids` are the drawn
// panes in the grid, and every agent once a pane is open, so `→` in an open pane reaches agents the grid
// had no room for. `view` is the open pane's painted line count and its page height: scroll is clamped
// by what `paint` drew, never by a guess. Pure; the shell reads the keyboard and calls this.

/** `hooks` is `h`, the first-run install (D314): the views act on it, and the fold leaves the cursor where it is. */
export type Action = 'next' | 'prev' | 'open' | 'close' | 'up' | 'down' | 'page_up' | 'page_down' | 'key' | 'hooks';

export interface Ui {
  /** The pane the cursor is on. Null or gone, it falls back to the first pane. */
  readonly cursor?: string | null;
  /** The open pane, if any. */
  readonly selected?: string | null;
  /** How many lines of the open pane are scrolled past. */
  readonly scroll?: number;
  /** The grid's key shown over the top row, where no row is free for it (recorder spec §5.4). */
  readonly key?: boolean;
}

export interface PaneShape {
  /** Lines `paint` drew for the open pane. Absent, nothing can scroll. */
  readonly lines?: number;
  /** Lines it shows at once: a page. */
  readonly page?: number;
}

/** `?` flips the grid's key; any other action, the wheel's too, puts it away, except `h`, which acts on the
 *  machine's hooks and leaves the view as it was (recorder spec §5.4, D314). */
export function interact(ui: Ui, key: Action, ids: readonly string[], view: PaneShape = {}): Ui {
  if (key === 'key') return { ...ui, key: ui.key !== true };
  if (key === 'hooks') return ui;
  const { key: _shown, ...rest } = move(ui, key, ids, view);
  return rest;
}

function move(ui: Ui, key: Action, ids: readonly string[], view: PaneShape): Ui {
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

/** Mouse reporting's SGR form (spec D177): `ESC [ < b ; x ; y M` on a press, `m` on a release. The wheel is
 *  button 64 up and 65 down; 4, 8 and 16 add shift, meta and ctrl, so a modified wheel still scrolls. */
const SGR_MOUSE = /^\u001b\[<(\d+);\d+;\d+([Mm])$/;
const MODIFIERS = 4 | 8 | 16;
const WHEEL: Readonly<Record<number, Press>> = { 64: 'up', 65: 'down' };

const SINGLE: Readonly<Record<string, Press>> = {
  '\r': 'open',
  '\n': 'open',
  ' ': 'page_down',
  '?': 'key',
  h: 'hooks',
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

/** A sequence's opening, cut before it says what it is: `ESC`, `ESC O`, `ESC [` and its parameters, `ESC [ M` short of its three bytes. */
const CUT = /^\u001b(?:O?|\[(?:M[^]{0,2}|[^@-~]{0,64}))$/;

/** Where the chunk's last sequence starts if the chunk cuts it short, else the chunk's length. A read takes what the
 *  terminal's queue holds, so a fast wheel can be cut anywhere, and an `ESC` cut from its report read as `esc` (ship run #77). */
export function unfinishedAt(chunk: string): number {
  const at = chunk.lastIndexOf('\u001b');
  return at !== -1 && CUT.test(chunk.slice(at)) ? at : chunk.length;
}

/**
 * A chunk of raw-mode input, key by key. Every sequence is read whole, so a key this doesn't know is
 * skipped as one key, and its bytes can't be read as others: `ESC [ 1 ; 5 q` is ctrl-something, not a
 * quit. An `ESC` alone, or before another `ESC`, is `esc`; `ESC` before any other character is an alt
 * chord, skipped with that character. A pasted `q` still quits: it is a key like any other.
 *
 * A wheel turn is a line up or down, one per report, so a trackpad scrolls as far as it reports
 * (spec D177). A click is a key this doesn't know. A terminal that takes mouse reporting but not its
 * SGR form sends `ESC [ M` and three raw bytes, any of which can be a `q`; those are read with it, so a
 * click never quits.
 */
export function keys(chunk: string): Press[] {
  const out: Press[] = [];
  let n = 0;
  while (n < chunk.length) {
    const char = chunk[n] as string;
    if (char !== '\u001b') {
      const press = Object.hasOwn(SINGLE, char) ? SINGLE[char] : undefined;
      // `h` writes Claude Code's settings (D314), so it counts only pressed alone: an `h` in pasted text, or among
      // other bytes a terminal sends, does nothing (review run #45, L2/A6).
      if (press !== undefined && (press !== 'hooks' || chunk === 'h')) out.push(press);
      n += 1;
      continue;
    }
    const next = chunk[n + 1];
    if (next === undefined || next === '\u001b') {
      out.push('close');
      n += 1;
      continue;
    }
    if (next === '[' && chunk[n + 2] === 'M') {
      const wheel = WHEEL[((chunk.charCodeAt(n + 3) - 32) & ~MODIFIERS)];
      if (wheel !== undefined) out.push(wheel);
      n = Math.min(chunk.length, n + 6);
      continue;
    }
    const end = next === '[' ? csiEnd(chunk, n + 2) : next === 'O' ? Math.min(chunk.length, n + 3) : n + 2;
    const sequence = chunk.slice(n, end);
    const mouse = SGR_MOUSE.exec(sequence);
    const press = mouse !== null ? (mouse[2] === 'M' ? WHEEL[Number(mouse[1]) & ~MODIFIERS] : undefined) : Object.hasOwn(SEQUENCES, sequence) ? SEQUENCES[sequence] : undefined;
    if (press !== undefined) out.push(press);
    n = end;
  }
  return out;
}
