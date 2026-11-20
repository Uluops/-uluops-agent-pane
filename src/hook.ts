// `agent-pane hook`: what the harness runs on `PermissionRequest` and `SessionEnd` (spec §5.2, D63).
// Reads all of stdin, since a cut payload wouldn't parse and `BLOCKED` would be lost (D79), appends
// the allow-listed fields to the spool, prints nothing, and exits 0 whatever happens.
import { homedir } from 'node:os';
import { appendSpool, markHookFailed, panesRoot, spoolRecord } from './spool.js';

export async function readAll(stream: AsyncIterable<Buffer | string>): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of stream) parts.push(typeof part === 'string' ? Buffer.from(part) : part);
  return Buffer.concat(parts).toString('utf8');
}

/** True when a line was written. Never throws. */
export function takePayload(text: string, nowMs: number, home: string): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return false;
  }
  const line = spoolRecord(payload, nowMs);
  if (line === undefined) return false;
  const session = (payload as { session_id: string }).session_id;
  return appendSpool(panesRoot(home), session, line);
}

export async function hook(stdin: AsyncIterable<Buffer | string>, nowMs: () => number = Date.now, home: () => string = homedir): Promise<0> {
  let recorded: boolean;
  try {
    recorded = takePayload(await readAll(stdin), nowMs(), home());
  } catch {
    recorded = false;
  }
  // A hook never fails its caller, but a lost record must not be silent: the follower shows the marker.
  if (!recorded) markHookFailed(panesRoot(home()));
  return 0;
}
