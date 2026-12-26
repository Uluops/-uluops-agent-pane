// A report's body, laid out for the pane (spec D176, layout §4.4). A Markdown pipe table becomes columns
// that fit the width; every other line wraps to it as before (D174). A table that fits is padded into
// columns under a rule. One that doesn't wraps its widest columns inside themselves, and one whose
// columns would then be too narrow to read becomes a record per row. Anything that isn't plainly a
// table, and anything inside a code fence, prints as written. No word is lost to a layout but one: a
// record's title stands without its column's name. Pure: the body's lines, already cleaned (§7.4), and a
// width in; lines out.
import { cells } from '@uluops/agent-pane-theme/width';
import { wrap } from './cells.js';

const GAP = '  ';
const INDENT = '  ';
/** Below this a wrapped column reads as a word a line, so the rows become records instead. */
const MIN_COLUMN = 16;
/** A record's field names sit beside their values up to this width; past it, each over its value. */
const NAME_BESIDE = 16;
/** Past this many columns a table prints as written. */
const MAX_COLUMNS = 64;
/**
 * What a report's tables may add to it, in characters, all of them together. A report is any agent's text, up to
 * 1 MiB, and is laid out on every draw. A row's cells are the report's own text, but each row also repeats its
 * heading: as a record it prints every field name, and a short row is padded to every column. So a table costs its
 * rows times its heading line's length, and one that would pass what is left prints as written. The spaces that align
 * columns are not counted: they are at most the pane's width a line. A limit on each
 * table's cells let many small tables, or one long heading, draw millions of lines and stop `q` (runs #58, #62).
 */
const MAX_REPEATED = 100_000;
/** A delimiter row's cell: hyphens, optionally with a colon at either end. Cell by cell, not one expression over the
 *  line: that one took quadratic time on a long line of spaces (ship run #58). */
const DELIMITER_CELL = /^:?-+:?$/;
const FENCE = /^\s*(```|~~~)/;

type Align = 'left' | 'right' | 'center';

export interface Table {
  readonly head: readonly string[];
  readonly align: readonly Align[];
  readonly rows: readonly (readonly string[])[];
}

/** A row's cells, or undefined when the line has no pipe. A `|` inside a code span, or escaped as `\|`,
 *  stays in its cell; a code span left open makes the line no row. */
export function split(line: string): string[] | undefined {
  let text = line.trim();
  if (!text.includes('|')) return undefined;
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
  const out: string[] = [];
  let cell = '';
  let open = 0;
  for (let n = 0; n < text.length; n += 1) {
    const char = text[n] as string;
    if (char === '\\' && text[n + 1] === '|' && open === 0) {
      cell += '|';
      n += 1;
    } else if (char === '`') {
      let run = 1;
      while (text[n + run] === '`') run += 1;
      // A span closes on a run of its own length (CommonMark), so ``a`b`` holds a backtick.
      open = open === 0 ? run : open === run ? 0 : open;
      cell += '`'.repeat(run);
      n += run - 1;
    } else if (char === '|' && open === 0) {
      out.push(cell.trim());
      cell = '';
    } else cell += char;
  }
  if (open !== 0) return undefined;
  out.push(cell.trim());
  return out;
}

function alignOf(mark: string): Align {
  if (mark.startsWith(':') && mark.endsWith(':')) return 'center';
  return mark.endsWith(':') ? 'right' : 'left';
}

/** The table starting at `at`, and the line after it, or undefined for no table. A row with more cells than the
 *  header has nowhere to put one, so the whole table prints as written, `table` null; a row with fewer is padded.
 *  A refused table still says where it ends, so its lines aren't each tried as a table's start (ship run #58).
 *  `room` is what is left of `MAX_REPEATED`, and `cost` what this table takes of it. */
function tableAt(lines: readonly string[], at: number, room: number): { readonly table: Table | null; readonly end: number; readonly cost: number } | undefined {
  const heading = lines[at] as string;
  const head = split(heading);
  const delimiter = lines[at + 1];
  if (head === undefined || delimiter === undefined) return undefined;
  const marks = split(delimiter);
  if (marks === undefined || marks.length < 2 || marks.length !== head.length || !marks.every((mark) => DELIMITER_CELL.test(mark))) return undefined;
  const read: string[][] = [];
  let fits = head.length <= MAX_COLUMNS;
  let end = at + 2;
  // A blank line has no pipe, so it ends the table too.
  for (; end < lines.length; end += 1) {
    const row = split(lines[end] as string);
    if (row === undefined) break;
    fits &&= row.length <= head.length;
    if (fits) read.push(row);
  }
  const cost = (read.length + 1) * heading.length;
  if (!fits || cost > room) return { table: null, end, cost: 0 };
  // Padded only once accepted: the padding is what a refusal is there to avoid.
  const rows = read.map((row) => [...row, ...Array<string>(head.length - row.length).fill('')]);
  return { table: { head, align: marks.map(alignOf), rows }, end, cost };
}

function pad(text: string, width: number, align: Align): string {
  const space = Math.max(0, width - cells(text));
  if (align === 'right') return ' '.repeat(space) + text;
  if (align === 'center') return ' '.repeat(Math.floor(space / 2)) + text + ' '.repeat(Math.ceil(space / 2));
  return text + ' '.repeat(space);
}

/** Each column's width: its widest cell when the table fits, else the widest give way first, down to a
 *  common cap, the narrow ones keeping theirs. Undefined when that cap is under MIN_COLUMN. */
export function share(natural: readonly number[], room: number): number[] | undefined {
  const want = natural.map((width) => Math.max(1, width));
  const sum = (widths: readonly number[]) => widths.reduce((total, width) => total + width, 0);
  if (sum(want) <= room) return want;
  // The widest cap that fits, by halves: a step at a time took as many passes as the widest cell has columns.
  let cap = 0;
  for (let over = Math.max(...want); over - cap > 1; ) {
    const middle = Math.floor((cap + over) / 2);
    if (sum(want.map((width) => Math.min(width, middle))) > room) over = middle;
    else cap = middle;
  }
  if (cap < MIN_COLUMN) return undefined;
  const widths = want.map((width) => Math.min(width, cap));
  // Fewer cells are left over than columns were capped, since one more each would overrun.
  let left = room - sum(widths);
  for (let column = 0; column < widths.length && left > 0; column += 1) {
    if ((want[column] as number) > (widths[column] as number)) {
      widths[column] = (widths[column] as number) + 1;
      left -= 1;
    }
  }
  return widths;
}

/** Columns: the header, a rule, the rows, with a blank line between rows once any cell wraps. */
function columns(table: Table, widths: readonly number[]): string[] {
  const wraps = table.head.some((_, column) => [table.head, ...table.rows].some((row) => cells(row[column] as string) > (widths[column] as number)));
  const draw = (row: readonly string[]): string[] => {
    const parts = row.map((cell, column) => wrap(cell, widths[column] as number));
    const height = Math.max(...parts.map((lines) => lines.length));
    return Array.from({ length: height }, (_, line) =>
      row.map((_, column) => pad(parts[column]?.[line] ?? '', widths[column] as number, table.align[column] as Align)).join(GAP).trimEnd(),
    );
  };
  const rule = widths.map((width) => '─'.repeat(width)).join(GAP);
  return [...draw(table.head), rule, ...table.rows.flatMap((row, n) => [...(wraps && n > 0 ? [''] : []), ...draw(row)])];
}

/** A record per row: the first cell as its title, then each other cell under or beside its field name. With no rows
 *  there is no record to hold the names, so they print alone: a table of findings with none in it still says what it
 *  lists (run #64). */
function records(table: Table, width: number): string[] {
  if (table.rows.length === 0) return table.head.flatMap((name) => wrap(name, width));
  const names = table.head.slice(1);
  const name = Math.max(0, ...names.map((text) => cells(text)));
  const label = INDENT.length + name + GAP.length;
  const beside = name <= NAME_BESIDE && width - label >= MIN_COLUMN;
  const deep = INDENT + INDENT;
  return table.rows.flatMap((row, n) => [
    ...(n > 0 ? [''] : []),
    ...wrap(row[0] as string, width),
    ...row.slice(1).flatMap((cell, column) => {
      const field = names[column] as string;
      if (!beside) return [...wrap(INDENT + field, width), ...wrap(cell, Math.max(1, width - deep.length)).map((line) => deep + line)];
      const [first = '', ...rest] = wrap(cell, width - label);
      return [`${INDENT}${pad(field, name, 'left')}${GAP}${first}`.trimEnd(), ...rest.map((line) => ' '.repeat(label) + line)];
    }),
  ]);
}

/** One table at the width: columns where they can be read, records where they can't. A column
 *  narrower than its longest word would cut a path or a code span in two, so that is a record too. */
export function layoutTable(table: Table, width: number): string[] {
  const all = [table.head, ...table.rows];
  // Folded, not spread into `Math.max`: a long enough cell has more words than a call takes arguments.
  const widest = (texts: readonly string[]) => texts.reduce((most, text) => Math.max(most, cells(text)), 0);
  const natural = table.head.map((_, column) => widest(all.map((row) => row[column] as string)));
  const word = table.head.map((_, column) => all.reduce((most, row) => Math.max(most, widest((row[column] as string).split(' '))), 0));
  const widths = share(natural, width - GAP.length * (table.head.length - 1));
  return widths === undefined || widths.some((given, column) => given < (word[column] as number)) ? records(table, width) : columns(table, widths);
}

/** The body at the pane's width: tables laid out, code fences and the rest wrapped as they are. */
export function layoutBody(lines: readonly string[], width: number): string[] {
  const out: string[] = [];
  const print = (more: readonly string[]) => {
    for (const line of more) out.push(line); // Not spread: one line wraps to more than a call takes arguments.
  };
  let fenced = false;
  let asWritten = 0; // Where a refused table ends.
  let room = MAX_REPEATED;
  for (let at = 0; at < lines.length; ) {
    const line = lines[at] as string;
    const found = fenced || at < asWritten ? undefined : tableAt(lines, at, room);
    if (found !== undefined && found.table !== null) {
      print(layoutTable(found.table, width));
      room -= found.cost;
      at = found.end;
      continue;
    }
    if (found !== undefined) asWritten = found.end;
    if (FENCE.test(line)) fenced = !fenced;
    print(wrap(line, width));
    at += 1;
  }
  return out;
}
