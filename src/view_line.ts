// The one line that speaks for the view: what is watched, what is wrong, what is off screen (spec §7.5).
// The session and the worst notice come first, so a narrow terminal keeps them, and counts give way.
import { cells } from '@uluops/agent-pane-theme/width';
import { fit, fitNotice, fitTail } from './cells.js';

/** Most severe first. A kind this list doesn't know ranks last: a notice added later must not stop the line. */
export const NOTICE_RANK: readonly string[] = ['source', 'drift', 'bind', 'skipped', 'ended', 'session', 'theme', 'file', 'report', 'hooks', 'guess', 'dropped', 'overridden'];
/** Information, not a fault: it takes the slot only when nothing is wrong, and carries no ⚠, so ⚠
 *  always means look (D135). Pieces of information take turns with each other, `hooks` first (D169).
 *  A theme field the fence dropped is information too: the theme loaded (recorder spec §6.5). */
export const INFO: readonly string[] = ['hooks', 'guess', 'dropped', 'overridden'];
/** The keys that work, when there is room (spec §7.5); quitting alone when there isn't, since that is
 *  the one a person must find. */
const KEYS = ['   ←→ pane  ⏎ open  esc back  q quit', '   q quit'];
/** With the grid's key behind `?` (recorder spec §5.4), in the ruled order: `? key` never pushes out the
 *  long form, and comes back short where the long form does not fit. */
const HINTED = ['   ←→ pane  ⏎ open  ? key  esc back  q quit', KEYS[0] as string, '   ? key  q quit', KEYS[1] as string];
export const LABEL_CELLS = 24;
/** Below this a label that would be cut is left out: a few cells of a slug's tail tell no two apart (D294).
 *  A label that fits whole is not a stub, and stays at any room (D310). */
export const LABEL_FLOOR = 8;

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
  /** The main thread's open prompt, by age (`20s`, `14m`), or null (D147). It has no pane, so this is
   *  the only place it can show. */
  readonly mainBlocked?: string | null;
  /** Other listed sessions asking, on a dashboard (dashboard §5.4, DB-24, DB-59): a fixed part after a main
   *  BLOCKED and ahead of the notice slot, shown only while it holds. No notice: nothing turns it out. */
  readonly elsewhere?: number;
  /** The session's title, on a dashboard (dashboard §5.1 Identity, DB-11): drawn in the label's place, cut from
   *  its end, as the list cuts it. Absent or empty, the label stands. */
  readonly title?: string | null;
  /** Which fault the slot shows, counting from the worst: the shell turns it every few seconds, so
   *  every fault can be read (D118, D131, D135). Taken modulo the count. */
  readonly turn?: number;
  /** Whether any key works here. A printed frame takes none, so it offers none (§7.5, D170). */
  readonly keys?: boolean;
  /** Strips are drawn and no row is free for their key, so `?` shows it (recorder spec §5.4). */
  readonly keyHint?: boolean;
  /** The date and time the screen describes, already formatted, widest form first (`2026-11-20 16:42`,
   *  then `16:42`), at the right edge. Absent or empty, no clock (a printed preview carries none). */
  readonly clock?: readonly string[];
}

/** The least space between what the line says and its clock. */
const CLOCK_GAP = 3;

/** A notice's place, worst first: the view line's and the dashboard header's one order (§5.2). */
export function noticeRank({ kind }: ViewNotice): number {
  const at = kind === undefined ? -1 : NOTICE_RANK.indexOf(kind);
  return at === -1 ? NOTICE_RANK.length : at;
}

export function viewLine(view: ViewState, cols: number): string {
  return viewLineSaid(view, cols).line;
}

/** The line, and the notice it drew whole, or null. The notice is placed, never searched for: a title or a report can
 *  hold the same words (ship run #70). */
export function viewLineSaid(view: ViewState, cols: number): { readonly line: string; readonly said: string | null } {
  const parts: string[] = [];
  // Before the notice: a prompt standing open now is what to act on, it is short, and it shows only
  // while it stands. A guess notice can run past a line on its own (D147).
  if (view.mainBlocked !== undefined && view.mainBlocked !== null) parts.push(`main ⏸ BLOCKED ${view.mainBlocked}`);
  // The session you are in comes first, then the others asking. The notice after it gives way first on a narrow line.
  if (view.elsewhere !== undefined && view.elsewhere > 0) parts.push(`⚠ ${view.elsewhere} asking elsewhere`);
  const notes = [...view.notices].sort((a, b) => noticeRank(a) - noticeRank(b));
  const faults = notes.filter((note) => note.kind === undefined || !INFO.includes(note.kind));
  const turning = faults.length > 0 ? faults : notes;
  const at = turning.length === 0 ? 0 : (view.turn ?? 0) % turning.length;
  const shown = turning[at];
  if (shown !== undefined) {
    const mark = faults.length > 0 ? '⚠ ' : '';
    parts.push(`${mark}${shown.text}${turning.length > 1 ? ` (${at + 1}/${turning.length})` : ''}`);
  }
  const upTo = parts.length;
  if (view.replaying) parts.push('catching up');
  parts.push(`${view.running} running · ${view.finished} finished`);
  if (view.hidden > 0) parts.push(`+${view.hidden} off screen`);
  // The session comes first, sized last. A label gets a quarter of the line at most: it must not cost the
  // notice D114 keeps it for. Nor may it cost the counts or `+n off screen` (D294, D132): it takes only
  // what everything after it leaves. Cut under LABEL_FLOOR cells it would be a stub, so it goes; whole, it
  // stays, however little room is left (D310). While a fault holds the slot it
  // keeps its quarter and the counts give way to the fault, as they do without a label (D135). The keys
  // and the clock yield to everything before them, so they leave it no less.
  const quarter = Math.min(LABEL_CELLS, Math.floor(cols / 4));
  const room = cols - cells(view.session.slice(0, 8)) - 1 - cells(` · ${parts.join(' · ')}`);
  const budget = faults.length > 0 ? quarter : Math.min(quarter, room);
  // A title, on a dashboard, stands in the label's place: cut from its end, where a slug keeps its tail, and by the
  // same floor (dashboard §5.1 Identity).
  const title = view.title ?? '';
  const titled = title === '' ? null : cells(title) <= budget ? title : budget < LABEL_FLOOR ? '' : fit(title, budget);
  const label = cells(view.label) <= budget ? view.label : budget < LABEL_FLOOR ? '' : fitTail(view.label, budget);
  if (titled !== null) parts.unshift(titled === '' ? view.session.slice(0, 8) : `${view.session.slice(0, 8)} ${titled}`);
  else parts.unshift(label === '' ? view.session.slice(0, 8) : `${view.session.slice(0, 8)} ${label}`);
  let text = parts.join(' · ');
  const lead = parts.slice(0, upTo + 1).join(' · '); // The session, put in front above, to the notice's end.
  if (faults.length > 0 && shown !== undefined && cells(text) > cols) {
    // A fault takes the room the counts had (D135). Cut, it keeps its command and its counter, which a cut from the
    // end took first (ship run #85, anxiety F1); a line that no longer starts with all of it says nothing (`out`).
    const before = parts.slice(0, upTo).join(' · ');
    text = `${before} · ${fitNotice(parts[upTo] as string, cols - cells(before) - cells(' · '))}`;
  }
  const out = (line: string) => ({ line, said: shown !== undefined && line.startsWith(lead) ? shown.text : null });
  const offers = view.keyHint === true ? HINTED : KEYS;
  const pick = (room: number) => (view.keys === false ? '' : (offers.find((offer) => cells(text + offer) <= room) ?? ''));
  // The clock sits at the right edge (Alex 2026-11-20). It yields to everything before it, the session,
  // a main BLOCKED, the notice and the counts: its widest form that fits whole beside them is drawn, the
  // time alone when the date won't fit (Alex 2026-11-21), and none when neither does. It stays ahead of
  // the keys, whose long form gives way to it first.
  const clock = (view.clock ?? []).find((form) => form !== '' && cells(text) + CLOCK_GAP + cells(form) <= cols);
  if (clock !== undefined) {
    const keys = pick(cols - CLOCK_GAP - cells(clock));
    return out(text + keys + ' '.repeat(cols - cells(text + keys) - cells(clock)) + clock);
  }
  return out(fit(text + pick(cols), cols));
}
