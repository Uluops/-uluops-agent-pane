// Reads one subagent's transcript for its report (spec §5.2.5, §7.1): the `message` of its last
// `SubagentHandback` call, else its final assistant text, else the transcript's tail. Shell I/O: the
// file opens through `safeOpen`, by way of `Tail`, so a symlinked or irregular file is refused and a
// line over 4 MiB is skipped. Nothing here decides when a report is read; the follower does (D93).
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { bodyOf, type BodyRead } from './body.js';
import type { Source } from '@uluops/agent-pane-theme/words';
import { Tail } from './tail.js';
import type { OpenOptions } from './safe_open.js';

export type { Body, BodyRead } from './body.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * The body, by §5.2.5's order (`bodyOf`), over the whole file, a `READ_BUDGET` of it at a time: `bodyOf` keeps only
 * what it may show, so a transcript of any size costs one budget of memory (run #68: 300 MB of file was 250 MB held).
 * A file replaced between two reads is gone. The caller reads once a stop has landed. `open` names the root the
 * path is spelled under, so a link below it is refused as the follower's own reads refuse one (ship run #87, I-1).
 */
export function readBody(path: string, source?: Source, open: OpenOptions = {}): BodyRead {
  const tail = new Tail(path, open);
  let gone = false;
  function* lines(): Generator<string> {
    for (let more = true; more; ) {
      const read = tail.read();
      if (read.refusal !== undefined || read.restarted) {
        gone = true;
        return;
      }
      yield* read.lines;
      ({ more } = read);
    }
  }
  const body = bodyOf(lines(), source);
  return gone ? { ok: false, reason: 'gone' } : body;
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
