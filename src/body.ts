// A subagent's report from its transcript's lines (spec §5.2.5, §7.1), and what the open pane shows of it.
// Pure, with no Node in it: the follower reads the file through `Tail` (`report.ts`), and the in-session pane
// (main spec §11.1, R3-5) reads it over `$.fs` or takes it from `turn.complete`, and both come here, so the
// two front ends choose and label a body by one rule. `build:plugin` copies this module.
import { blockOf, reportEvents } from './findings.js';
import { blocksOf, isDoc, lineTime, type Doc } from './gate.js';
import type { PaneEvent } from './normalize.js';
import { BODY_CAP, cleanBody, truncatedNote } from './sanitize.js';
import { BODY_HEADS, SOURCE_WORDS, type Source } from '@uluops/agent-pane-theme/words';
import { SOURCES } from './words.js';
import type { ReportView } from './regions.js';

const HANDBACK = 'SubagentHandback';
/** The tail, when there is neither: the last entries that carry text, each cut. A tail isn't a
 *  report, and the view says so (§5.2.5). */
const TAIL_ENTRIES = 20;
const TAIL_ENTRY_CAP = 2000;

export interface Body {
  readonly source: Source;
  readonly text: string;
  /** The last line's time, so a read made in replay is the read made live. Null with no timed line. */
  readonly lastMs: number | null;
}

/** `gone`: the file can't be opened. `changed_shape`: it opened, and nothing in it reads as text.
 *  `source not found`: a source was asked for and the transcript holds none of it (recorder spec §6.6). */
export type BodyRead =
  | { readonly ok: true; readonly body: Body }
  | { readonly ok: false; readonly reason: 'gone' | 'changed_shape' | 'source not found' };

function texts(line: Doc): string[] {
  const content = (line['message'] as Doc | undefined)?.['content'];
  if (typeof content === 'string') return [content];
  const out: string[] = [];
  for (const block of blocksOf(line)) {
    if (block['type'] === 'text' && typeof block['text'] === 'string') out.push(block['text']);
    if (block['type'] === 'tool_result') {
      const inner = block['content'];
      if (typeof inner === 'string') out.push(inner);
      else if (Array.isArray(inner)) for (const part of inner) if (isDoc(part) && typeof part['text'] === 'string') out.push(part['text']);
    }
  }
  return out.filter((text) => text !== '');
}

/** The body, by §5.2.5's order, or, given a source, that source's text and no other (recorder spec §6.6):
 *  the pane draws a fact's verdict under its source's word, and another source's text under it would make
 *  the label false. Pure: `readBody` hands it a file's lines, the plugin a transcript's (R3-5). */
export function bodyOf(lines: Iterable<string>, source?: Source): BodyRead {
  let handback: string | undefined;
  let final: string | undefined;
  let lastMs: number | null = null;
  const tail: string[] = [];
  for (const text of lines) {
    let line: unknown;
    try {
      line = JSON.parse(text);
    } catch {
      continue;
    }
    if (!isDoc(line)) continue;
    const time = lineTime(line);
    if (Number.isFinite(time)) lastMs = time;
    if (line['type'] === 'assistant') {
      for (const block of blocksOf(line)) {
        const input = block['input'];
        if (block['type'] === 'tool_use' && block['name'] === HANDBACK && isDoc(input) && typeof input['message'] === 'string' && input['message'] !== '')
          handback = input['message'];
        if (block['type'] === 'text' && typeof block['text'] === 'string' && block['text'] !== '') final = block['text'];
      }
    }
    if (line['type'] === 'assistant' || line['type'] === 'user') {
      for (const text of texts(line)) tail.push(text.length > TAIL_ENTRY_CAP ? `${text.slice(0, TAIL_ENTRY_CAP)}…` : text);
      tail.splice(0, Math.max(0, tail.length - TAIL_ENTRIES));
    }
  }
  // `SOURCES` is §5.2.5's order: with no source asked for, the first found is the body.
  const found: Readonly<Record<Source, string | undefined>> = {
    handback,
    final_text: final,
    transcript_tail: tail.length > 0 ? tail.join('\n\n') : undefined,
  };
  const chosen = source ?? SOURCES.find((s) => found[s] !== undefined);
  const text = chosen === undefined ? undefined : found[chosen];
  if (chosen !== undefined && text !== undefined) return { ok: true, body: { source: chosen, text, lastMs } };
  return { ok: false, reason: source === undefined ? 'changed_shape' : 'source not found' };
}


export const UNREAD: Readonly<Record<Exclude<BodyRead, { ok: true }>['reason'], string>> = {
  gone: 'transcript gone',
  changed_shape: 'transcript changed shape',
  'source not found': 'source not found',
};

/** The body's label for a source: a tail says it isn't a report (§5.2.5). */
const sourceLabel = (source: Source) => (source === 'transcript_tail' ? `${BODY_HEADS.none}: ${SOURCE_WORDS.transcript_tail}` : SOURCE_WORDS[source]);

/** What a read gives the view (§5.2.5, §7.1): a tail says it isn't a report, and a read with no stop
 *  says so; a read that failed says why, never a blank pane. With a fact (`asked`), the label is the
 *  fact's source, so it says what the verdict's prefix says (recorder spec §6.6); with none, the label
 *  says what was read, and a stopped agent's handback or final text needs none. */
export function viewOf(read: BodyRead, stopped: boolean, asked?: Source): ReportView {
  if (!read.ok) return { label: `${BODY_HEADS.unavailable}: ${UNREAD[read.reason]}`, lines: [] };
  const { source, text } = read.body;
  const label =
    asked !== undefined ? sourceLabel(asked) : !stopped ? `${BODY_HEADS.unstopped}: ${SOURCE_WORDS[source]}` : source === 'transcript_tail' ? sourceLabel(source) : null;
  return { label, lines: cleanBody(text) };
}


/** A body as the in-session pane holds it (R3-5): its text cut to `BODY_CAP` bytes on a character's edge, and
 *  the whole text's size, so the cut is said as `cleanBody` says it. */
export interface HeldBody {
  readonly source: Source;
  readonly text: string;
  readonly bytes: number;
  readonly lastMs: number | null;
}

/** `text` in at most `cap` bytes of UTF-8, never half a character, and its whole size. */
export function capped(text: string, cap = BODY_CAP): { readonly text: string; readonly bytes: number } {
  const encoded = new TextEncoder().encode(text);
  if (encoded.length <= cap) return { text, bytes: encoded.length };
  // A cut inside a sequence decodes to U+FFFD: step back to the sequence's lead byte (not 10xxxxxx).
  let end = cap;
  while (end > 0 && ((encoded[end] as number) & 0xc0) === 0x80) end -= 1;
  return { text: new TextDecoder().decode(encoded.subarray(0, end)), bytes: encoded.length };
}

/** A held body as a read: the source asked for, or the held one; another source is `source not found`, since
 *  only one source's text is held (recorder spec §6.6). */
export function heldRead(held: HeldBody, asked?: Source): BodyRead {
  if (asked !== undefined && asked !== held.source) return { ok: false, reason: 'source not found' };
  return { ok: true, body: { source: held.source, text: held.text, lastMs: held.lastMs } };
}

/** `viewOf` over a held body: the cut it was held at is said in R1's words. */
export function heldView(held: HeldBody, stopped: boolean, asked?: Source): ReportView {
  const view = viewOf(heldRead(held, asked), stopped, asked);
  // Held cut exactly when the whole was over the cap (`capped`): said as `cleanBody` says it, under a body only.
  return held.bytes > BODY_CAP && view.lines.length > 0 ? { ...view, lines: [...view.lines, truncatedNote(BODY_CAP, held.bytes)] } : view;
}

/** `measure` (`report.ts`) without Node: the bytes and sha256 of the body as read, before it is cleaned or cut. */
export async function digestOf(text: string): Promise<{ readonly bytes: number; readonly sha256: string }> {
  const encoded = new TextEncoder().encode(text);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoded));
  return { bytes: encoded.length, sha256: Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') };
}

/** The `report_ready` a body makes, as the follower makes it (`pipeline.ts`'s `readReports`): measured whole,
 *  before it is cleaned or cut, its findings from its last block (`findings.ts`). */
export async function reportReady(session: string, agent: string, source: Source, text: string, t: number): Promise<PaneEvent[]> {
  const { bytes, sha256 } = await digestOf(text);
  const report = { t_ms: t, session_id: session, agent, report_id: `${agent}-${sha256.slice(0, 12)}`, bytes, sha256, locator: `${session}/${agent}`, source };
  return reportEvents(report, blockOf(text));
}
