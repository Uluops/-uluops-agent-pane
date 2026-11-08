// The one string contract (spec §7.4): controls, escapes, bidi overrides and invisibles never pass.
// `normalize` puts every event through here, so nothing past it needs to ask. U16 adds the suite.

/** Every format character (Cf), surrogate (Cs) and Default_Ignorable_Code_Point, as of Unicode 16.0. */
const HIDDEN: readonly (readonly [number, number])[] = [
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

/** Cuts to `limit` code points, not UTF-16 units, so a cut can't split a pair. */
export function clean(text: string, limit = 512): string {
  const cut = text.length > limit ? Array.from(text).slice(0, limit).join('') : text;
  return cut.replace(UNSAFE, '�');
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

/**
 * A report body as lines for the screen (§7.4). Newlines split it and tabs become spaces, the two
 * layout characters it keeps; every other control, escape, bidi or invisible character is replaced,
 * line by line, as `clean` does. Past `cap` bytes the body is cut, and a last line says how much was.
 */
export function cleanBody(text: string, cap = BODY_CAP): string[] {
  const encoded = new TextEncoder().encode(text);
  const shown = encoded.length > cap ? new TextDecoder().decode(encoded.subarray(0, cap)) : text;
  const lines = shown.split(/\r?\n/).map((line) => clean(line.replaceAll('\t', TAB), Number.MAX_SAFE_INTEGER));
  return encoded.length > cap ? [...lines, `— truncated: ${cap} of ${encoded.length} B shown —`] : lines;
}
