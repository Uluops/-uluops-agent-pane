type Align = 'left' | 'right' | 'center';
export interface Table {
    readonly head: readonly string[];
    readonly align: readonly Align[];
    readonly rows: readonly (readonly string[])[];
}
/** A row's cells, or undefined when the line has no pipe. A `|` inside a code span, or escaped as `\|`,
 *  stays in its cell; a code span left open makes the line no row. */
export declare function split(line: string): string[] | undefined;
/** Each column's width: its widest cell when the table fits, else the widest give way first, down to a
 *  common cap, the narrow ones keeping theirs. Undefined when that cap is under MIN_COLUMN. */
export declare function share(natural: readonly number[], room: number): number[] | undefined;
/** One table at the width: columns where they can be read, records where they can't. A column
 *  narrower than its longest word would cut a path or a code span in two, so that is a record too. */
export declare function layoutTable(table: Table, width: number): string[];
/** The body at the pane's width: tables laid out, code fences and the rest wrapped as they are. */
export declare function layoutBody(lines: readonly string[], width: number): string[];
export {};
