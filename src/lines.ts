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
