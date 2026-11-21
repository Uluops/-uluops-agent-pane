// `agent-pane hook`: what the harness runs on `PermissionRequest` and `SessionEnd` (spec §5.2, D63).
// Reads all of stdin, since a cut payload wouldn't parse and `BLOCKED` would be lost (D79), and appends
// the allow-listed fields to the spool. It prints nothing. A payload it could not record leaves a marker
// the follower reports (`hooks failed to record`); the exit status is 1 only when even the marker could
// not be left. The installed entry discards the output and ends `exit 0` (`commandOf`, install.ts), so
// the harness sees 0 whatever happens; the status speaks to a person running the hook by hand.
import { homedir } from 'node:os';
import { appendSpool, HOOK_EVENTS, markHookFailed, panesRoot, spoolRecord } from './spool.js';
import { SESSION_ID } from './sessions.js';

export async function readAll(stream: AsyncIterable<Buffer | string>): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of stream) parts.push(typeof part === 'string' ? Buffer.from(part) : part);
  return Buffer.concat(parts).toString('utf8');
}

/**
 * What became of one payload (Alex 2026-11-19, Q2 B; 2026-11-20, Q3). `skipped`: a payload naming an
 * event this hook doesn't keep (only `PermissionRequest` and `SessionEnd` are, D63), so nothing was
 * due. `lost`: one that was due and is not in the spool: unparseable (a cut payload, D79), not an
 * object, no event name or one that isn't a string, no valid session id, or a failed append. Only
 * `lost` leaves the marker. `session` is the payload's session when it named a valid one, which is
 * where its marker goes.
 */
export interface Taken {
  readonly outcome: 'recorded' | 'skipped' | 'lost';
  readonly session?: string;
}

/** Never throws. `home` is the home folder the panes root is found under (a parameter for tests). */
export function takePayload(text: string, nowMs: number, home: string): Taken {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return { outcome: 'lost' };
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return { outcome: 'lost' };
  const { hook_event_name: event, session_id: session } = payload as Record<string, unknown>;
  const valid = typeof session === 'string' && SESSION_ID.test(session) ? { session } : {};
  // The entry is wired to the two events only, so a payload naming no event is the harness's shape
  // moving, not an event nobody kept: a renamed field would otherwise drop every record unmarked (Q3).
  if (typeof event !== 'string') return { outcome: 'lost', ...valid };
  if (!HOOK_EVENTS.includes(event)) return { outcome: 'skipped' };
  if (typeof session !== 'string' || !SESSION_ID.test(session)) return { outcome: 'lost' };
  const line = spoolRecord(payload, nowMs);
  // Undefined here would be a spoolRecord that disagrees with the checks above: still a lost record.
  if (line === undefined || !appendSpool(panesRoot(home), session, line)) return { outcome: 'lost', session };
  return { outcome: 'recorded', session };
}

/**
 * The hook. `home` is read once and passed down (a parameter for tests). A lost record marks its own
 * session's folder; when that can't be written, the session's stand-in in the panes root, so its views
 * still show it; when it named no session, or neither of those could be written, the machine marker.
 * 1 means no marker could be left.
 */
export async function hook(stdin: AsyncIterable<Buffer | string>, nowMs: () => number = Date.now, home: () => string = homedir): Promise<0 | 1> {
  let at: string;
  try {
    at = home();
  } catch {
    return 1; // No home folder: no panes root to record in or mark.
  }
  const panes = panesRoot(at);
  let taken: Taken;
  try {
    taken = takePayload(await readAll(stdin), nowMs(), at);
  } catch {
    taken = { outcome: 'lost' }; // stdin failed mid-read: whatever it carried is not in the spool.
  }
  if (taken.outcome !== 'lost') return 0;
  const { session } = taken;
  if (session !== undefined && (markHookFailed(panes, { session }) || markHookFailed(panes, { standIn: session }))) return 0;
  return markHookFailed(panes) ? 0 : 1;
}
