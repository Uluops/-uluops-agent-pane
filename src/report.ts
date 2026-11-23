// Reads one subagent's transcript for its report (spec §5.2.5, §7.1): the `message` of its last
// `SubagentHandback` call, else its final assistant text, else the transcript's tail. Shell I/O: the
// file opens through `safeOpen`, by way of `Tail`, so a symlinked or irregular file is refused and a
// line over 4 MiB is skipped. Nothing here decides when a report is read; the follower does (D93).
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { blocksOf, isDoc, lineTime, type Doc } from './gate.js';
import { Tail } from './tail.js';
import { SOURCES, type Source } from './words.js';

export type { Source } from './words.js';

const HANDBACK = 'SubagentHandback';
/** The tail, when there is neither: the last entries that carry text, each cut. A tail isn't a
 *  report, and the view says so (§5.2.5). */
const TAIL_ENTRIES = 20;
const TAIL_ENTRY_CAP = 2000;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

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
 *  the label false. Reads the whole file: the caller reads once a stop has landed. */
export function readBody(path: string, source?: Source): BodyRead {
  const read = new Tail(path).read(Number.MAX_SAFE_INTEGER);
  if (read.refusal !== undefined) return { ok: false, reason: 'gone' };
  let handback: string | undefined;
  let final: string | undefined;
  let lastMs: number | null = null;
  const tail: string[] = [];
  for (const text of read.lines) {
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

/** The file a locator names, under the bound session's own folder (§7.1). Undefined for any locator
 *  that isn't `<this session>/<an agent id>`: a locator is never a path. */
export function locatorPath(sessionFolder: string, sessionId: string, locator: string): string | undefined {
  const [session, agent, ...rest] = locator.split('/');
  if (rest.length > 0 || session !== sessionId || agent === undefined || !ID.test(session) || !ID.test(agent)) return undefined;
  return join(sessionFolder, 'subagents', `agent-${agent}.jsonl`);
}

/** The measurements a `report_ready` carries, taken off the body as read, before it is cleaned or cut. */
export function measure(text: string): { readonly bytes: number; readonly sha256: string } {
  return { bytes: Buffer.byteLength(text, 'utf8'), sha256: createHash('sha256').update(text, 'utf8').digest('hex') };
}
