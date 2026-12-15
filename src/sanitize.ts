// The one string contract (spec §7.4): controls, escapes, bidi overrides and invisibles never pass.
// `normalize` puts every event through here, so nothing past it needs to ask. `test/sanitize.test.ts`
// is the suite: every sequence §7.4 names, run first through a stub that passes them, which must fail.

/** Every format character (Cf), surrogate (Cs) and Default_Ignorable_Code_Point, as of Unicode 16.0.
 *  Exported so `validate` refuses exactly what this replaces (recorder spec D229): a copied subset there
 *  let hidden combining marks through, which measure 0 cells and are drawn as a 1-cell `�`. */
export const HIDDEN: readonly (readonly [number, number])[] = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x0600, 0x0605],
  [0x061c, 0x061c],
  [0x06dd, 0x06dd],
  [0x070f, 0x070f],
  [0x0890, 0x0891],
  [0x08e2, 0x08e2],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0x3164, 0x3164],
  [0xd800, 0xdfff],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfffb],
  [0x110bd, 0x110bd],
  [0x110cd, 0x110cd],
  [0x13430, 0x1343f],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe0fff],
];

const hex = (code: number) => `\\u{${code.toString(16)}}`;
const UNSAFE = new RegExp(`[${HIDDEN.map(([a, b]) => `${hex(a)}-${hex(b)}`).join('')}]`, 'gu');

/** Whether `text` holds a character `clean` would replace. */
export function hasHidden(text: string): boolean {
  UNSAFE.lastIndex = 0;
  return UNSAFE.test(text);
}

/** D125: a run of combining marks past four after its base. Not stripped, since scripts need them;
 *  four covers the stacks real scripts use, and is a judgment, not a measurement. */
const STACKED = /([\p{Mn}\p{Me}]{4})[\p{Mn}\p{Me}]+/gu;

/** Cuts to `limit` code points, not UTF-16 units, so a cut can't split a pair. Hidden characters go
 *  first, so a mark that is also hidden (a variation selector) can't hold a stack together. */
export function clean(text: string, limit = 512): string {
  const cut = text.length > limit ? Array.from(text).slice(0, limit).join('') : text;
  return cut.replace(UNSAFE, '�').replace(STACKED, '$1');
}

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

/**
 * A report body as lines for the screen (§7.4). Newlines split it and tabs become spaces, the two
 * layout characters it keeps; every other character passes only if it is printable, and then `clean`.
 * Past `cap` bytes the body is cut, and a last line says how much was.
 */
/** The line a body cut at `cap` of `total` bytes ends with. */
export function truncatedNote(cap: number, total: number): string {
  return `— truncated: ${cap} of ${total} B shown —`;
}

export function cleanBody(text: string, cap = BODY_CAP): string[] {
  const encoded = new TextEncoder().encode(text);
  const shown = encoded.length > cap ? new TextDecoder().decode(encoded.subarray(0, cap)) : text;
  const lines = shown.split(/\r?\n/).map((line) => clean(line.replaceAll('\t', TAB).replace(UNPRINTABLE, '�'), Number.MAX_SAFE_INTEGER));
  return encoded.length > cap ? [...lines, truncatedNote(cap, encoded.length)] : lines;
}
