// The one string contract (spec §7.4): controls, escapes, bidi overrides and invisibles never pass.
// `normalize` puts every event through here, so nothing past it needs to ask. `test/sanitize.test.ts`
// is the suite: every sequence §7.4 names, run first through a stub that passes them, which must fail.
// The hidden-character table, `HIDDEN`, lives in `@uluops/agent-pane-theme/hidden` (D340), so the validator
// refuses exactly what this replaces: `clean` calls its `replaceHidden`. The table's ranges are tested there.
import { replaceHidden } from '@uluops/agent-pane-theme/hidden';

/** D125: a run of combining marks past four after its base. Not stripped, since scripts need them;
 *  four covers the stacks real scripts use, and is a judgment, not a measurement. */
const STACKED = /([\p{Mn}\p{Me}]{4})[\p{Mn}\p{Me}]+/gu;

/** Cuts to `limit` code points, not UTF-16 units, so a cut can't split a pair. Hidden characters go
 *  first, so a mark that is also hidden (a variation selector) can't hold a stack together. */
export function clean(text: string, limit = 512): string {
  const cut = text.length > limit ? Array.from(text).slice(0, limit).join('') : text;
  return replaceHidden(cut).replace(STACKED, '$1');
}

/** event-0.3's cap on a block's subject, and the most of a tool name any comparison reads. */
export const SUBJECT_CAP = 120;

/**
 * A tool's name as it is compared. The pane's own spool holds it cut at `SUBJECT_CAP`, a settings hook's at
 * `NAME_CELLS` (`spool_record.ts`), and a transcript whole, so two of them are the same tool when these are equal, never the names
 * themselves: a name of 121 characters or more read as two tools, and `BLOCKED` stood after a Yes (run #60).
 */
export const toolKey = (tool: string): string => clean(tool, SUBJECT_CAP);

/** For plain JSON. Keys pass as they are, and a Map or class instance would come back flattened. */
export function cleanAll<T>(value: T): T;
export function cleanAll(value: unknown): unknown {
  if (typeof value === 'string') return clean(value);
  if (Array.isArray(value)) return value.map((item) => cleanAll(item));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cleanAll(item)]));
}

/** A report body's display cap (§7.4): past it, a visible line says so. */
export const BODY_CAP = 1024 * 1024;
const TAB = '  ';
/** What a body keeps (§7.4, an allowlist): letters, marks, numbers, punctuation, symbols and spaces.
 *  Anything else is replaced: a control, a format, private-use or unassigned code point, a line or
 *  paragraph separator. `clean` then takes what an allowlist can't see, such as a hidden letter. */
const UNPRINTABLE = /[^\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}]/gu;

/** The line a body cut at `cap` of `total` bytes ends with. */
export function truncatedNote(cap: number, total: number): string {
  return `— truncated: ${cap} of ${total} B shown —`;
}

/**
 * A report body as lines for the screen (§7.4). Newlines split it and tabs become spaces, the two
 * layout characters it keeps; every other character passes only if it is printable, and then `clean`.
 * Past `cap` bytes the body is cut, and a last line says how much was.
 */
export function cleanBody(text: string, cap = BODY_CAP): string[] {
  const encoded = new TextEncoder().encode(text);
  const shown = encoded.length > cap ? new TextDecoder().decode(encoded.subarray(0, cap)) : text;
  const lines = shown.split(/\r?\n/).map((line) => clean(line.replaceAll('\t', TAB).replace(UNPRINTABLE, '�'), Number.MAX_SAFE_INTEGER));
  return encoded.length > cap ? [...lines, truncatedNote(cap, encoded.length)] : lines;
}
