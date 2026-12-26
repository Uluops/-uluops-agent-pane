// R3's own spool file (main spec §11.1, R3-5; D317, D318): `~/.uluops/panes/data/<session>.spool-r3.jsonl`, which
// the follower and the dashboard read beside the session's `spool.jsonl` as a second spool source, with the same line
// checks. `$.fs.write` replaces a whole file, so R3 never adds to `spool.jsonl` (a settings hook's line written
// between a read and the write would be lost, D317): it writes its own file, whole, rebuilt each time from what
// `$.state` holds (`spoolText`), so a reload or a lost write costs nothing the next write does not restore.
//
// It never makes a folder (security review run #48, F2; Alex 2026-12-15). `$.fs.write` takes no mode and makes
// missing folders at the person's umask; under 002 a group-writable `data/` or session folder made the settings
// hooks' `ensureDir` refuse every line after it, their failure marker included. So the file sits in the data root
// itself, never in a session folder, and is written only when that root is already there: the settings hooks make
// it, and so do `agent-pane` and `agent-pane follow` at their start, at 0700. With none, the pane says to run one.
//
// What is checked before a write, as far as `$.fs` can (D317): HOME is absolute; the panes root is resolved once
// (a linked `~/.uluops/panes` works, D91); below it the data root must exist as a folder, and it and the file (where
// it exists) are not links and resolve to their own spelling. Refused, nothing is written and the refusal is
// counted. Stated limits: the checks and the write are separate calls, so a link swapped in between is not caught;
// and the file itself takes the person's default mode, inside a data root that is 0700. The follower's reading
// checks (§5.2) stand either way (D318). This file touches no `$.state` (the engine reads a state reference only off
// the file that writes it).
import type { EngineInterface } from 'claude-code'

import { SPOOL_R3_CAP, type SpoolOutcome } from './core/asks.js'
import { SESSION_ID } from './core/ids.js'

export const SPOOL_R3_FILE = 'spool-r3.jsonl'

/** Where the spool goes, and what stands there: the version to write against, 0 for no file. None given (a host that
 *  keeps no versions): the write is a plain one. */
export type SpoolPlace = { readonly file: string; readonly version?: number | undefined }

type Own = { readonly is: 'ok' | 'missing' | 'refused'; readonly version?: number | undefined }

/**
 * A look at `path`, or undefined when it is not there. Any other failure is thrown, for the caller to try again: one
 * passing `EMFILE` read as a missing data folder left a standing ask, or the session's end, unwritten for good (run
 * #68). The engine ends its message with the code (measured on 2.1.354: `… failed: ENOENT`).
 */
async function look($: EngineInterface, path: string) {
  try {
    return await $.fs.stat(path, { resolve: true })
  } catch (error) {
    if (error instanceof Error && / failed: ENOENT$/.test(error.message)) return undefined
    throw error
  }
}

/** A path that, where it exists, is a `kind`, not a link, and resolves to itself; `missing` when it is not there. */
async function own($: EngineInterface, path: string, kind: 'dir' | 'file'): Promise<Own> {
  const stat = await look($, path)
  if (stat === undefined) return { is: 'missing' }
  return stat.kind === kind && !stat.isLink && stat.realPath === path ? { is: 'ok', version: stat.version } : { is: 'refused' }
}

/** This session's spool, after the checks above, or why there is none to write. Throws when a look fails. */
export async function spoolPlace($: EngineInterface, session: string): Promise<SpoolPlace | SpoolOutcome> {
  if (!SESSION_ID.test(session)) return 'refused'
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') return 'no-home'
  // A relative HOME would land under the session's working folder (`$.fs` resolves it there): refused (run #48, F1).
  if (!home.startsWith('/') || home.split('/').includes('..')) return 'refused'
  const spelled = `${home}/.uluops/panes`
  const resolved = await look($, spelled)
  if (resolved === undefined) return 'no-data'
  // The root is resolved, never refused for a link (D91); a root that is not a folder is.
  if (resolved.kind !== 'dir') return 'refused'
  const data = `${resolved.realPath ?? spelled}/data`
  const root = await own($, data, 'dir')
  if (root.is !== 'ok') return root.is === 'missing' ? 'no-data' : 'refused'
  const file = `${data}/${session}.${SPOOL_R3_FILE}`
  const stands = await own($, file, 'file')
  if (stands.is === 'refused') return 'refused'
  return { file, version: stands.is === 'missing' ? 0 : stands.version }
}

/** Writes `text` at `place`; `beaten` when another write got there since the place was read, and nothing was written.
 *  Throws only what `$` throws, and the file can then be left empty or cut short. */
export async function writeSpoolR3($: EngineInterface, place: SpoolPlace, text: string): Promise<'written' | 'over' | 'beaten'> {
  if (new TextEncoder().encode(text).length > SPOOL_R3_CAP) return 'over'
  if (place.version === undefined) {
    await $.fs.write(place.file, text)
    return 'written'
  }
  return (await $.fs.write(place.file, text, { ifVersion: place.version })).isSet ? 'written' : 'beaten'
}
