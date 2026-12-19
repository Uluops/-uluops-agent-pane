// What the colour tests share (recorder spec §7.6, e9 and e10): each line's role letters, read by cell, and
// a frame's events. A role is read from the spans a paint function put on its line, never from its text.
import assert from 'node:assert/strict';
import { cells } from '@uluops/agent-pane-theme/width';
import type { HeaderNode } from '../src/apply_layout.js';
import type { PaneEvent } from '../src/normalize.js';
import { spriteLines } from '../src/open_pane.js';
import type { StyledLine } from '../src/style.js';

/** The role letter of each cell of a line: `a`ccent, `m`uted, `s`tate, `p` a sprite cell (U20a-2), `.` none. A span outside its line fails. */
export function letters(line: StyledLine): string {
  const out = Array.from({ length: cells(line.text) }, () => '.');
  for (const span of line.spans) {
    assert.ok(span.at >= 0 && span.at + span.cells <= out.length, `a span inside ${JSON.stringify(line.text)}`);
    const letter = 'state' in span.mark ? 's' : 'halves' in span.mark ? 'p' : (span.mark.role as string)[0];
    for (let at = span.at; at < span.at + span.cells; at += 1) out[at] = letter as string;
  }
  return out.join('');
}

/** The role letters over the first occurrence of `part` in the line, from cell `after` on. */
export function roles(line: StyledLine | undefined, part: string, after = 0): string {
  assert.ok(line !== undefined, `a line holding ${part}`);
  const chars = [...line.text];
  const cellAt = (n: number) => cells(chars.slice(0, n).join(''));
  for (let n = 0; n < chars.length; n += 1) {
    if (cellAt(n) < after) continue;
    if (chars.slice(n).join('').startsWith(part)) return letters(line).slice(cellAt(n), cellAt(n) + cells(part));
  }
  assert.fail(`${JSON.stringify(part)} not in ${JSON.stringify(line.text)}`);
}

/** The sprite's row `row` as a header draws it (§8.7): its text and its role letters, which a tier's first twelve
 *  cells must equal exactly (run #50: a character class let a blank or mis-drawn sprite pass). Not vacuous: the
 *  row holds a sprite cell. */
export function spriteRow(header: HeaderNode, row = 0): { readonly text: string; readonly letters: string } {
  const line = spriteLines(header)[row];
  assert.ok(line !== undefined, `sprite row ${row}`);
  const marked = letters(line);
  assert.ok(marked.includes('p'), `sprite row ${row} draws something`);
  return { text: line.text, letters: marked };
}

export const find = (ls: readonly StyledLine[], part: string): StyledLine | undefined => ls.find((l) => l.text.includes(part));
export const all = (letter: string, part: string): string => letter.repeat(cells(part));

// A frame's inputs: agents spawned under a profile, each with one token delta.
export const T0 = 1_800_000_000_000;
export const HEALTH = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map() };
export const STATUS = { session: 's', label: 'identity', replaying: false, notices: [], keys: false };
export function events(agents: readonly { id: string; profile?: string }[]): PaneEvent[] {
  let n = 0;
  const at = (dt: number, agent: string, type: string, data: Record<string, unknown>): PaneEvent => ({
    spec: 'agent-pane-event/0.3',
    event_id: `e${(n += 1)}`,
    t_ms: T0 + dt,
    session_id: 's',
    agent_instance_id: agent,
    type,
    data,
  });
  return agents.flatMap(({ id, profile }, k) => [
    at(k, id, 'agent_spawned', { agent: { name: `agent-${id}`, agent_type: 'analyst', ...(profile === undefined ? {} : { profile }) }, task_summary: `Task ${id}` }),
    at(300 + k, id, 'token_delta', { input: 4000, cache_creation: 1000, cache_read: 2000, output: 300, accuracy: 'exact' }),
  ]);
}
