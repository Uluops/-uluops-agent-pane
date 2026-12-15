// R3's own spool file (main spec §11.1, R3-5; D317, D318): `~/.uluops/panes/data/<session>/spool-r3.jsonl`,
// which the follower and the dashboard read beside `spool.jsonl` as a second spool source, with the same line
// checks. `$.fs.write` replaces a whole file, so R3 never adds to `spool.jsonl` (a settings hook's line written
// between a read and the write would be lost, D317): it writes its own file, whole, rebuilt each time from what
// `$.state` holds (`spoolText`), so a reload or a lost write costs nothing the next write does not restore.
//
// What is checked before a write, as far as `$.fs` can (D317): the panes root is resolved once (a linked
// `~/.uluops/panes` works, D91); below it, the data folder, the session folder and the file, where each exists,
// is not a link and resolves to its own spelling. Refused, nothing is written and the refusal is counted.
// Stated limits: the checks and the write are separate calls, so a link swapped in between is not caught; and
// `$.fs.write` takes no mode, so the file and any folder it makes carry the person's default mode, not the
// 0600 and 0700 a settings hook gives them (§5.3). The follower's reading checks (§5.2) stand either way (D318).
// This file touches no `$.state` (the engine reads a state reference only off the file that writes it).
import type { EngineInterface } from 'claude-code'

export const SPOOL_R3_FILE = 'spool-r3.jsonl'
/** The most the file may hold: past it, nothing more is written and the pane says so. */
export const SPOOL_R3_CAP = 1024 * 1024
/** `src/sessions.ts`'s `SESSION_ID`, restated: `sessions.js` imports `node:fs`. */
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/

export type SpoolWrite = 'written' | 'refused' | 'over' | 'no-home'

/** A path that, where it exists, is not a link and resolves to itself. Missing is fine: the write makes it. */
async function own($: EngineInterface, path: string, kind: 'dir' | 'file'): Promise<boolean> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (stat === undefined) return true
  return stat.kind === kind && !stat.isLink && stat.realPath === path
}

/** Writes `text` as this session's `spool-r3.jsonl`, after the checks above. Throws only what `$` throws. */
export async function writeSpoolR3($: EngineInterface, session: string, text: string): Promise<SpoolWrite> {
  if (!SESSION_ID.test(session)) return 'refused'
  if (new TextEncoder().encode(text).length > SPOOL_R3_CAP) return 'over'
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') return 'no-home'
  const spelled = `${home}/.uluops/panes`
  const resolved = await $.fs.stat(spelled, { resolve: true }).catch(() => undefined)
  // The root is resolved, never refused for a link (D91); a root that is not a folder is.
  if (resolved !== undefined && resolved.kind !== 'dir') return 'refused'
  const panes = resolved?.realPath ?? spelled
  const folder = `${panes}/data/${session}`
  const file = `${folder}/${SPOOL_R3_FILE}`
  for (const [path, kind] of [[`${panes}/data`, 'dir'], [folder, 'dir'], [file, 'file']] as const) {
    if (!(await own($, path, kind))) return 'refused'
  }
  await $.fs.write(file, text)
  return 'written'
}
