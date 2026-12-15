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

export const SPOOL_R3_FILE = 'spool-r3.jsonl'
/** The most the file may hold: past it, nothing more is written and the pane says so. */
export const SPOOL_R3_CAP = 1024 * 1024
/** `src/ids.ts`'s `SESSION_ID`, restated: a plugin file outside `core` imports no core module. */
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/

/** `no-data`: there is no data root to write into, and R3 makes no folder. */
export type SpoolWrite = 'written' | 'refused' | 'over' | 'no-home' | 'no-data'

/** A path that, where it exists, is a `kind`, not a link, and resolves to itself; `missing` when it is not there. */
async function own($: EngineInterface, path: string, kind: 'dir' | 'file'): Promise<'ok' | 'missing' | 'refused'> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (stat === undefined) return 'missing'
  return stat.kind === kind && !stat.isLink && stat.realPath === path ? 'ok' : 'refused'
}

/** Writes `text` as this session's spool, after the checks above. Throws only what `$` throws. */
export async function writeSpoolR3($: EngineInterface, session: string, text: string): Promise<SpoolWrite> {
  if (!SESSION_ID.test(session)) return 'refused'
  if (new TextEncoder().encode(text).length > SPOOL_R3_CAP) return 'over'
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') return 'no-home'
  // A relative HOME would land under the session's working folder (`$.fs` resolves it there): refused (run #48, F1).
  if (!home.startsWith('/') || home.split('/').includes('..')) return 'refused'
  const spelled = `${home}/.uluops/panes`
  const resolved = await $.fs.stat(spelled, { resolve: true }).catch(() => undefined)
  if (resolved === undefined) return 'no-data'
  // The root is resolved, never refused for a link (D91); a root that is not a folder is.
  if (resolved.kind !== 'dir') return 'refused'
  const data = `${resolved.realPath ?? spelled}/data`
  const root = await own($, data, 'dir')
  if (root !== 'ok') return root === 'missing' ? 'no-data' : 'refused'
  const file = `${data}/${session}.${SPOOL_R3_FILE}`
  if ((await own($, file, 'file')) === 'refused') return 'refused'
  await $.fs.write(file, text)
  return 'written'
}
