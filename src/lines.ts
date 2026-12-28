// Transcript-line helpers shared by `ingest` (the follower) and `catch_up` (the in-session pane's catch-up), so
// the two read a message the same way from one copy (run #47: they were two hand-synced copies). Node-free: it
// is in the plugin's core closure through `catch_up`.
import { blocksOf, isDoc, lineTime, type Doc } from './gate.js';
import type { LineRecord } from './ingest.js';

/** The message id of an assistant line, or undefined. */
export function messageOf(line: Doc): string | undefined {
  if (line['type'] !== 'assistant') return undefined;
  const message = line['message'];
  const id = isDoc(message) ? message['id'] : undefined;
  return typeof id === 'string' && id !== '' ? id : undefined;
}

/** A plain user line: no tool_result in it. `normalize` decides what it means; this only joins. */
export function isStart(line: Doc): boolean {
  return line['type'] === 'user' && !blocksOf(line).some((b) => b['type'] === 'tool_result');
}

/** Each assistant line marked with its message's last stamp among `records` (recorder spec D279), in order. */
export function marked(records: readonly LineRecord[]): LineRecord[] {
  const last = new Map<string, number>();
  const ids = records.map((record) => messageOf(record.line));
  records.forEach((record, at) => {
    const id = ids[at];
    if (id !== undefined) last.set(id, lineTime(record.line));
  });
  return records.map((record, at) => {
    const id = ids[at];
    const stamp = id === undefined ? undefined : last.get(id);
    return stamp === undefined ? record : { ...record, message_last_ms: stamp };
  });
}

/** Where a transcript's reading stands on a fork's inherited lines (D298, D355). Kept per file, reset when it restarts. */
export type ForkRead = 'unread' | 'inherited' | 'own';

/** The harness's own opening of a fork's prompt: the line that ends the inherited lines (T-6: 21 of 21 forks, 0 of 5,038 others). */
export const FORK_PROMPT = '<fork-boilerplate>';

/** Whether a line is a fork's own prompt. */
export const opensFork = (line: Doc): boolean =>
  line['type'] === 'user' && blocksOf(line).some((b) => b['type'] === 'text' && typeof b['text'] === 'string' && b['text'].startsWith(FORK_PROMPT));

/**
 * A fork's transcript opens with copies of its parent's lines, already counted on the parent, so they make no
 * event of any kind (D298). One line in; the line to read out, or none, and where the reading now stands.
 *
 * A fork of the main thread says so in its first line (`fork-context-ref`). A subagent's fork opens like any
 * other agent, so `meta.json`'s `isFork` says it (D355). The inherited lines end at the fork's own prompt: that
 * line also carries the result of the parent's call that made the fork, which is the parent's, so it is
 * taken off and what is left is the fork's start. Should the prompt's opening change, the first reply
 * attributed to the fork ends them too, so an unknown shape loses the start and not the agent.
 *
 * With no meta.json at the first line a subagent's fork is read whole. What finds that out, the late meta.json or the
 * fork's own prompt (`opensFork`), has it read again as a fork (`Ingest.misread`; ship run #77). The marks are
 * undocumented: re-run `probe/census/fork_census.py` per Claude Code version (in the spec's folder: DEVELOP.md, Reading the comments).
 */
export function forkStep(state: ForkRead, line: Doc, isFork: boolean): { readonly state: ForkRead; readonly line: Doc | undefined } {
  if (state === 'own' || (state === 'unread' && !isFork && line['type'] !== 'fork-context-ref')) return { state: 'own', line };
  if (opensFork(line)) {
    const message = line['message'] as Doc;
    return { state: 'own', line: { ...line, message: { ...message, content: blocksOf(line).filter((b) => b['type'] !== 'tool_result') } } };
  }
  if (line['type'] === 'assistant' && line['attributionAgent'] === 'fork') return { state: 'own', line };
  return { state: 'inherited', line: undefined };
}
