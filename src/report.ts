// Reads one subagent's transcript for its report (spec §5.2.5, §7.1): the `message` of its last
// `SubagentHandback` call, else its final assistant text, else the transcript's tail. Shell I/O: the
// file opens through `safeOpen`, by way of `Tail`, so a symlinked or irregular file is refused and a
// line over 4 MiB is skipped. Nothing here decides when a report is read; the follower does (D93).
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { bodyOf, type BodyRead } from './body.js';
import type { Source } from './words.js';
import { Tail } from './tail.js';

export type { Body, BodyRead } from './body.js';
export type { Source } from './words.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/;

/** The body, by §5.2.5's order (`bodyOf`), read from the file whole. The caller reads once a stop has landed. */
export function readBody(path: string, source?: Source): BodyRead {
  const read = new Tail(path).read(Number.MAX_SAFE_INTEGER);
  if (read.refusal !== undefined) return { ok: false, reason: 'gone' };
  return bodyOf(read.lines, source);
}

/** The file a locator names, under the bound session's own folder (§7.1). Undefined for any locator
 *  that isn't `<this session>/<an agent id>`: a locator is never a path. */
export function locatorPath(sessionFolder: string, sessionId: string, locator: string): string | undefined {
  const [session, agent, ...rest] = locator.split('/');
  if (rest.length > 0 || session !== sessionId || agent === undefined || !ID.test(session) || !ID.test(agent)) return undefined;
  return join(sessionFolder, 'subagents', `agent-${agent}.jsonl`);
}

/** The measurements a `report_ready` carries, taken off the body as read, before it is cleaned or cut. */
export function measure(text: string): { readonly bytes: number; readonly sha256: string } {
  return { bytes: Buffer.byteLength(text, 'utf8'), sha256: createHash('sha256').update(text, 'utf8').digest('hex') };
}
