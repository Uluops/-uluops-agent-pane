// The theme validator (spec §8.3, §8.8). It runs at load, so a bad file is skipped before anything reads
// it (D157, moved here from U19, which keeps `agent-pane validate` and the `./validate` export). The schema
// part is the closed shape of `schemas/theme-0.3.schema.json`, written out by hand because the package
// carries no runtime dependency: a test holds it to ajv over planted themes, and the differential holds
// it to the reviewed `validate_0_3.py`. The rest is what a schema can't say: legend coverage, one visible
// letter, digit or ASCII mark for the glyph, data-only strings, honest words, and the contrast floor at
// three depths.
// It reads values and returns problems. Nothing here prints: `at` and `detail` can carry a file's own
// keys, so a caller that shows them cleans them first, and a notice names only the rule.
import { cells } from './cells.js';
import { hasHidden } from './sanitize.js';
import { ANSI16, colourOf, STATE_STYLE, XTERM16, xterm256, type Colour, type WrittenColour } from './style.js';

export { xterm256 };

/** Which check a problem broke: the closed shape (`schema`), the sprite's legend, the one-character
 *  glyph, data-only strings (no URL or control character), a theme word that spells a state
 *  (`status word`), or the contrast floor (`legibility`). */
export type Rule = 'schema' | 'legend' | 'glyph' | 'data-only' | 'status word' | 'legibility';

/** One thing wrong with a theme file. */
export interface Problem {
  readonly rule: Rule;
  /** A JSON pointer into the file. Its keys are the file's own: clean before showing. */
  readonly at: string;
  /** What is wrong, in words. It can quote the file's own keys: clean before showing. */
  readonly detail: string;
}

type Doc = Record<string, unknown>;
type Check = (value: unknown, at: string, out: Problem[]) => void;

const isDoc = (value: unknown): value is Doc => typeof value === 'object' && value !== null && !Array.isArray(value);
/** JSON Schema counts code points, not UTF-16 units: a pair is one character, as ajv and Python count. */
const length = (text: string): number => Array.from(text).length;
const schema = (out: Problem[], at: string, detail: string): void => {
  out.push({ rule: 'schema', at: at === '' ? '/' : at, detail });
};

function text(min: number, max: number, pattern?: RegExp): Check {
  return (value, at, out) => {
    if (typeof value !== 'string') return schema(out, at, 'must be a string');
    const n = length(value);
    if (n < min) schema(out, at, `must be at least ${min} characters`);
    if (n > max) schema(out, at, `must be at most ${max} characters`);
    if (pattern !== undefined && !pattern.test(value)) schema(out, at, 'does not match its pattern');
  };
}

function integer(min: number, max: number): Check {
  return (value, at, out) => {
    if (typeof value !== 'number' || !Number.isInteger(value)) return schema(out, at, 'must be an integer');
    if (value < min || value > max) schema(out, at, `must be ${min} to ${max}`);
  };
}

function oneOf(values: readonly unknown[]): Check {
  return (value, at, out) => {
    if (!values.includes(value)) schema(out, at, 'is not one of the allowed values');
  };
}

/** A closed object: unknown keys refused, required keys present, each known key checked. Lookups are own
 *  properties only, so a key called `__proto__` is just an unknown key. */
function closed(properties: Readonly<Record<string, Check>>, required: readonly string[], extra?: Check): Check {
  return (value, at, out) => {
    if (!isDoc(value)) return schema(out, at, 'must be an object');
    for (const key of required) if (!Object.hasOwn(value, key)) schema(out, at, `needs ${key}`);
    for (const [key, item] of Object.entries(value)) {
      const check = Object.hasOwn(properties, key) ? properties[key] : undefined;
      if (check === undefined) schema(out, `${at}/${key}`, 'is not a key this schema has');
      else check(item, `${at}/${key}`, out);
    }
    extra?.(value, at, out);
  };
}

/** An emblem cell's role. No `alert`: that hue is the body's error mood only (§8.6, D161). */
const ROLES = ['ink', 'accent', 'muted', 'transparent'] as const;

const colour = closed(
  { truecolor: text(0, Infinity, /^#[0-9a-fA-F]{6}$/), ansi256: integer(0, 255), ansi16: oneOf(ANSI16) },
  // ansi256 may be left out: it is derived from the hex (D166). ansi16 is the author's to choose.
  ['truecolor', 'ansi16'],
);

const legend: Check = (value, at, out) => {
  if (!isDoc(value)) return schema(out, at, 'must be an object');
  const entries = Object.entries(value);
  if (entries.length < 2) schema(out, at, 'needs at least 2 characters');
  for (const [key, role] of entries) {
    if (length(key) !== 1) schema(out, `${at}/${key}`, 'a legend key is one character');
    oneOf(ROLES)(role, `${at}/${key}`, out);
  }
};

const emblem: Check = (value, at, out) => {
  if (!Array.isArray(value)) return schema(out, at, 'must be an array');
  if (value.length !== 6) schema(out, at, 'must have 6 rows');
  // An index loop, not forEach, which skips a hole: JSON makes none, but a hand-built value can.
  for (let index = 0; index < value.length; index += 1) text(6, 6)(value[index], `${at}/${index}`, out);
};

const label = text(1, 20);

const THEME = closed(
  {
    spec: oneOf(['agent-pane-theme/0.3']),
    theme_id: text(0, 64, /^[a-z0-9][a-z0-9._-]*$/),
    theme_version: text(0, 32, /^\d+\.\d+\.\d+$/),
    agent: closed(
      {
        name: text(0, 128, /^[A-Za-z0-9][A-Za-z0-9_-]*(:[A-Za-z0-9][A-Za-z0-9_-]*)?$/),
        profile: text(0, 48, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/),
      },
      [],
      (value, at, out) => {
        const agent = value as Doc;
        const has = [Object.hasOwn(agent, 'name'), Object.hasOwn(agent, 'profile')].filter(Boolean).length;
        if (has !== 1) schema(out, at, has === 0 ? 'needs name or profile' : 'names both a name and a profile (D160)');
      },
    ),
    // An empty title or epigraph read as absent, which leaving the key out already says (run #10).
    display: closed({ title: text(1, 32), epigraph: text(1, 60) }, ['title']),
    voice: closed(
      {
        labels: closed({ file_ledger: label, findings: label, counters: label, report: label }, []),
        closing: text(1, 120),
      },
      [],
    ),
    palette: closed({ ground: colour, ink: colour, accent: colour, alert: colour, muted: colour }, ['ground', 'ink', 'accent', 'alert', 'muted']),
    sprite: closed({ glyph: text(1, 1), legend, emblem }, ['glyph', 'legend', 'emblem']),
    // Either word alone draws; the other keeps the pane's own (run #10).
    status_words: closed({ working: text(1, 24), done: text(1, 24) }, []),
  },
  ['spec', 'theme_id', 'theme_version', 'agent', 'display', 'palette', 'sprite'],
);

// §8.8.3, data-only: as `validate_0_3.py` has it, and wider. Its `\b` is ASCII here, so a scheme behind a
// non-ASCII letter is caught where Python lets it pass; nothing Python catches is let through. Its
// character class was a hand-copied subset of the sanitizer's hidden set, which let hidden combining
// marks (U+034F, U+180B, U+FE0F, …) through: they measure 0 cells and draw as a 1-cell `�`, so a
// title could push a pane's state cell out of view (recorder spec D229, review run #33). Every
// character `clean` replaces is now refused, from the sanitizer's own table, so the two cannot drift.
const NOT_DATA = /(\b[a-z][a-z0-9+.-]*:\/\/|javascript:|\bdata:[a-z]+\/|<\s*script)/i;
const notData = (text: string): boolean => NOT_DATA.test(text) || hasHidden(text);

/**
 * §8.2, §8.8.4: a `working` or `done` word may not spell a state the spec owns. The prototype's five,
 * plus the words D136 and D137 made spec-owned since: `in tool` on a long call, `interrupted` and
 * `session ended` on a stop that wasn't a hand-back. Without them `done: interrupted` would draw every
 * clean hand-back as a cut one. A word list catches accidents, not intent (D88).
 */
const SPEC_WORDS = /\b(blocked|stalled|error|failed|failing|interrupted|in\s+tool|session\s+ended)\b/i;

/**
 * §8.8.2, D162: a glyph is one letter, one decimal digit, or one ASCII mark other than `~`. Every mark the
 * pane draws with a fixed meaning is outside that set: the states' glyphs, severity, `—` unknown, `›` the
 * latest action, `↓` and `…` are not ASCII, and `~` is "estimated". A list of the pane's marks would have
 * to grow with each new one, inside a frozen format; this set doesn't, and keeps `? # o Z`. A base and a
 * combining mark are two characters, so they fail here too.
 */
const GLYPH = /^[\p{L}\p{Nd}!-}]$/u;

function* strings(value: unknown, at: string): Generator<readonly [string, string]> {
  if (typeof value === 'string') yield [at, value];
  else if (Array.isArray(value)) for (const [index, item] of value.entries()) yield* strings(item, `${at}/${index}`);
  else if (isDoc(value)) {
    for (const [key, item] of Object.entries(value)) {
      yield [`${at}/<key>`, key];
      yield* strings(item, `${at}/${key}`);
    }
  }
}

/** The contrast floor (§8.8.1): the least ratio each palette role must reach against the ground, at
 *  every depth in {@link DEPTHS}. The sixteen are read as xterm's defaults (`XTERM16`): terminal themes
 *  remap them, so this is a floor. */
export const FLOOR = { ink: 4.5, accent: 3.0, alert: 3.0, muted: 3.0 } as const;
/** The colour depths the floor is checked at. */
export const DEPTHS = ['truecolor', 'ansi256', 'ansi16'] as const;
/** One of {@link DEPTHS}. */
export type CheckedDepth = (typeof DEPTHS)[number];

function luminance(hex: string): number {
  const channel = (at: number): number => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * WCAG's contrast ratio of two colours, lighter over darker.
 *
 * @param a A colour as `#rrggbb`.
 * @param b Another, in the same form. The order does not matter.
 * @returns The ratio, from 1 (the same luminance) to 21 (black on white).
 */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The colour a palette entry draws as at a depth.
 *
 * @param c A palette colour with all three depths written or derived.
 * @param depth The depth to read it at.
 * @returns `#rrggbb`: the truecolor value, the ansi256 index through xterm's palette, or the ansi16
 *   name through xterm's sixteen.
 */
export function hexAt(c: Colour, depth: CheckedDepth): string {
  if (depth === 'truecolor') return c.truecolor;
  return depth === 'ansi256' ? xterm256(c.ansi256) : (XTERM16[ANSI16.indexOf(c.ansi16)] as string);
}

/** A colour the schema would take, so the floor reads only what it can measure. */
function measurable(value: unknown): value is WrittenColour {
  const problems: Problem[] = [];
  colour(value, '', problems);
  return problems.length === 0;
}

/** One role's ratio against the ground at one depth, as {@link floorOf} reports it. */
export interface FloorRatio {
  readonly depth: CheckedDepth;
  readonly role: keyof typeof FLOOR;
  readonly ratio: number;
  /** The role's or the ground's ansi256 was derived (D166), so writing one is how to change this ratio. */
  readonly derived: boolean;
}

/**
 * Every role against the ground at every depth, derived values included: the worst is what a summary
 * prints.
 *
 * @param palette A theme's `palette` value, unchecked.
 * @returns One ratio per role and depth. Empty when the palette, its ground or a role is not a
 *   colour the schema takes.
 */
export function floorOf(palette: unknown): FloorRatio[] {
  if (!isDoc(palette)) return [];
  const written = palette['ground'];
  const roles = Object.keys(FLOOR) as (keyof typeof FLOOR)[];
  if (!measurable(written) || !roles.every((role) => measurable(palette[role]))) return [];
  const ground = colourOf(written);
  const unwritten = (value: unknown): boolean => !Object.hasOwn(value as Doc, 'ansi256');
  return DEPTHS.flatMap((depth) =>
    roles.map((role) => ({
      depth,
      role,
      ratio: contrast(hexAt(colourOf(palette[role] as WrittenColour), depth), hexAt(ground, depth)),
      derived: depth === 'ansi256' && (unwritten(palette[role]) || unwritten(written)),
    })),
  );
}

/**
 * The package's own state colours against the contrast floor (§8.8): each tone must clear 4.5:1 at
 * every depth. It reads no theme; a theme cannot change these colours.
 *
 * @returns A `legibility` problem for each tone and depth under 4.5:1. Empty in a sound build.
 */
export function toneProblems(): Problem[] {
  const out: Problem[] = [];
  for (const [tone, { fg, bg }] of Object.entries(STATE_STYLE)) {
    for (const depth of DEPTHS) {
      const ratio = fg === undefined || bg === undefined ? 0 : contrast(hexAt(fg, depth), hexAt(bg, depth));
      if (ratio < 4.5) out.push({ rule: 'legibility', at: `tone/${tone}`, detail: `${ratio.toFixed(2)}:1 at ${depth}, needs 4.5:1` });
    }
  }
  return out;
}

/**
 * Everything wrong with a parsed theme file; none means it loads.
 *
 * @param value The file's parsed JSON. Anything is accepted: a non-object is a `schema` problem.
 * @returns Every problem found, in no promised order. Empty when the theme loads.
 * @example
 * const problems = validateTheme(JSON.parse(text));
 * if (problems.length === 0) console.log('loads');
 * // A glyph of two letters breaks two rules at one pointer:
 * // [{ rule: 'schema', at: '/sprite/glyph', … }, { rule: 'glyph', at: '/sprite/glyph', … }]
 */
export function validateTheme(value: unknown): Problem[] {
  const out: Problem[] = [];
  THEME(value, '', out);
  if (!isDoc(value)) return out;
  const sprite = isDoc(value['sprite']) ? value['sprite'] : {};
  const keys = isDoc(sprite['legend']) ? sprite['legend'] : {};
  if (!Object.values(keys).includes('transparent')) out.push({ rule: 'legend', at: '/sprite/legend', detail: 'needs a transparent character' });
  if (Array.isArray(sprite['emblem'])) {
    for (const [index, row] of (sprite['emblem'] as unknown[]).entries()) {
      if (typeof row !== 'string') continue;
      for (const char of row) if (!Object.hasOwn(keys, char)) out.push({ rule: 'legend', at: `/sprite/emblem/${index}`, detail: 'uses a character not in the legend' });
    }
  }
  const glyph = sprite['glyph'];
  if (typeof glyph === 'string' && glyph !== '') {
    if (cells(glyph) !== 1 || !GLYPH.test(glyph)) out.push({ rule: 'glyph', at: '/sprite/glyph', detail: 'must be one cell: a letter, a digit, or an ASCII mark other than ~ (D162)' });
  }
  const words = isDoc(value['status_words']) ? value['status_words'] : {};
  for (const key of ['working', 'done']) {
    const word = words[key];
    if (typeof word === 'string' && SPEC_WORDS.test(word)) out.push({ rule: 'status word', at: `/status_words/${key}`, detail: 'spells a spec-owned state' });
  }
  for (const [at, found] of strings(value, '')) {
    if (notData(found)) out.push({ rule: 'data-only', at, detail: 'reads as a URL, script or control character' });
  }
  for (const { depth, role, ratio, derived } of floorOf(value['palette'])) {
    const how = derived ? ' (derived from truecolor: write an ansi256 to choose one, D166)' : '';
    if (ratio < FLOOR[role]) out.push({ rule: 'legibility', at: `/palette/${role}`, detail: `${ratio.toFixed(2)}:1 on ground at ${depth}${how}, needs ${FLOOR[role]}:1` });
  }
  return out;
}
