// The one line that speaks for the view: what is watched, what is wrong, what is off screen (spec §7.5).
// The session and the worst notice come first, so a narrow terminal keeps them, and counts give way.
import { cells, fit, fitTail } from './cells.js';

/** Most severe first. A kind this list doesn't know ranks last: a notice added later must not stop the line. */
const NOTICE_RANK: readonly string[] = ['source', 'bind', 'skipped', 'ended', 'session', 'file', 'report', 'hooks'];
const KEYS = '   ←→ pane  ⏎ open  esc back  q quit';
const LABEL_CELLS = 24;

export interface ViewNotice {
  readonly kind?: string;
  readonly text: string;
}

export interface ViewState {
  readonly session: string;
  /** The launch-cwd slug, or a `--label` (D114). Its end is what tells two apart. */
  readonly label: string;
  readonly running: number;
  readonly finished: number;
  readonly hidden: number;
  readonly replaying: boolean;
  readonly notices: readonly ViewNotice[];
  /** Which notice the slot shows, counting from the worst: the shell turns it every few seconds, so
   *  every notice can be read (D118, D131). Taken modulo the count. */
  readonly turn?: number;
}

function rank({ kind }: ViewNotice): number {
  const at = kind === undefined ? -1 : NOTICE_RANK.indexOf(kind);
  return at === -1 ? NOTICE_RANK.length : at;
}

export function viewLine(view: ViewState, cols: number): string {
  const notes = [...view.notices].sort((a, b) => rank(a) - rank(b));
  // A label gets a quarter of the line at most: it must not cost the notice D114 keeps it for.
  const label = fitTail(view.label, Math.min(LABEL_CELLS, Math.floor(cols / 4)));
  const parts = [label === '' ? view.session.slice(0, 8) : `${view.session.slice(0, 8)} ${label}`];
  const at = notes.length === 0 ? 0 : (view.turn ?? 0) % notes.length;
  const shown = notes[at];
  if (shown !== undefined) {
    parts.push(`⚠ ${shown.text}${notes.length > 1 ? ` (${at + 1}/${notes.length})` : ''}`);
  }
  if (view.replaying) parts.push('catching up');
  parts.push(`${view.running} running · ${view.finished} finished`);
  if (view.hidden > 0) parts.push(`+${view.hidden} off screen`);
  const text = parts.join(' · ');
  return fit(cells(text + KEYS) <= cols ? text + KEYS : text, cols);
}
