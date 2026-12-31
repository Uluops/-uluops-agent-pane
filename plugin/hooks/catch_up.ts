// R3-3 (main spec §11.1, D316): catch-up from transcripts over `$.fs`. An agent the pane did not see spawn
// (it started before the plugin loaded, or before a hot reload) is read from its transcript, whole, through
// the copied `catchUp` (the shape gate and `normalize`, as the follower reads it). One source per agent: an
// agent in the roster is Adapter A's and its file is never read; an agent caught up here and then seen
// spawning is handed to Adapter A (`register.tsx`'s `take`), so no agent is counted twice (U5).
//
// Where the files are: `<config>/projects/<slug>/<session>/subagents/agent-<id>.jsonl`, beside its
// `agent-<id>.meta.json`, where `<config>` is `$CLAUDE_CONFIG_DIR` or `~/.claude` (main spec §5.2) and
// `<slug>` is the session's starting folder with every character but an ASCII letter or digit turned to `-`
// (`src/sessions.ts`'s `slugOf`). The session's root and its cwd are tried first, then the folder a listing
// found last time, then a new listing of the project folders, since `/cd` moves the root and not the slug.
// The remembered folder comes after root and cwd, so a folder a listing once matched cannot pin itself ahead
// of the session's own (run #47).
//
// A pass is bounded (run #47): at most `PASS_FILES` agent files and `PASS_BYTES` of transcript text, newest
// first; what is left is counted as `unread` and read by a later pass. The held values are read once per
// pass and the transcripts value written once, so a folder of many files costs one state round trip, not one
// per file.
//
// What is refused, and counted (`refused`), never read:
//   - an agent file that lists as a link or as anything but a regular file (a FIFO lists as `other`);
//   - a file whose resolved path is not its own spelling under the projects root (a link above it);
//   - a file, or the session folder, that is there and can't be looked at;
//   - the session folder, when it resolves anywhere but its own spelling under the projects root.
// A file over `TRANSCRIPT_CAP` is not read at all (`$.fs.read` would reject it): it is kept as `over`, drawn
// `~` with a notice, never a partial read. After the read the file is looked at again (ship run #85, F-4): it must
// still be a file at its own spelling, and what was read must lie between its size before and after, since a
// transcript only grows. Stated limit: the engine gives no file identity, and these are separate calls, so a writer
// that swaps in a file of a fitting size, or one whose text holds U+FFFD (which skips the size check, see `fits`),
// or swaps a link in and back again between each call, is not caught. That
// needs a same-user writer, which can write what the pane reads anyway (main spec §9.1).
// Paths are joined with `/`: Windows is not handled (no `HOME`, and `\` spellings).
// This file touches no `$.state`: the engine reads every state reference off the file that writes it, so the
// hooks module keeps the values and hands this reader the questions and writes it needs (`Keeper`).
import type { EngineInterface } from 'claude-code'

import type { AgentLog, Caught, ReportBody, ReadAt } from '../types'
import { reportReady } from './core/body.js'
import { catchUp, nameOf, TRANSCRIPT_CAP } from './core/catch_up.js'

/** `src/sessions.ts`: an agent file's name, and a session id. Restated: `sessions.js` imports `node:fs`. */
const AGENT_FILE = /^agent-([A-Za-z0-9_-]{8,64})\.jsonl$/
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/
const SLUG = /^[A-Za-z0-9_-]+$/
/** The most agent files one pass reads; the rest wait for the next pass (run #47: a planted folder). */
export const PASS_FILES = 64
/** The most transcript bytes one pass reads, eight files at the cap. */
export const PASS_BYTES = 32 * 1024 * 1024
/** The most characters of events held for one agent: the engine refuses a value over 4 MiB of JSON text. */
export const HELD_CAP = 4_000_000
/** A meta.json is a few hundred bytes; the follower refuses one over its line cap, so does this. */
const META_CAP = 4 * 1024 * 1024

/** Null for a missing path and the error thrown for any other: `$.fs` ends the message ` failed: ENOENT` for a missing
 *  path and never for a refusal, and a path that can't be looked at is not one that isn't there (ship run #72). */
function missing(error: unknown): null {
  if (/ failed: (?:ENOENT|ENOTDIR)$/.test(String((error as { message?: unknown } | null)?.message))) return null
  throw error
}

const slugOf = (path: string): string => path.replace(/[^A-Za-z0-9]/g, '-')

/** The projects root, resolved (a linked `~/.claude` works, D91), or null when it is not there. With neither variable
 *  set there is no telling where it is: that throws, so the pane says it (ship run #79: it said nothing). */
async function projectsRoot($: EngineInterface): Promise<string | null> {
  const config = await $.env.get('CLAUDE_CONFIG_DIR')
  const home = await $.env.get('HOME')
  const base = config !== undefined && config !== '' ? config : home !== undefined && home !== '' ? `${home}/.claude` : null
  if (base === null) throw new Error('neither CLAUDE_CONFIG_DIR nor HOME is set')
  const stat = await $.fs.stat(`${base}/projects`, { resolve: true }).catch(missing)
  return stat?.kind === 'dir' && stat.realPath !== undefined ? stat.realPath : null
}

/** The folder, if it is a folder that resolves to its own spelling: nothing on its way is a link. */
async function ownFolder($: EngineInterface, path: string): Promise<'ok' | 'missing' | 'refused'> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(missing).catch(() => 'refused' as const)
  if (stat === null) return 'missing'
  if (stat === 'refused') return stat
  return stat.kind === 'dir' && !stat.isLink && stat.realPath === path ? 'ok' : 'refused'
}

/** This session's `subagents` folder, or why there is none. Tries the remembered one first. */
async function findFolder($: EngineInterface, projects: string, session: string, known: string | null): Promise<{ folder: string | null; refused: boolean }> {
  const tail = `${session}/subagents`
  const tried = new Set<string>()
  let refused = false
  const attempt = async (path: string): Promise<boolean> => {
    if (tried.has(path)) return false
    tried.add(path)
    const seen = await ownFolder($, path)
    if (seen === 'refused') refused = true
    return seen === 'ok'
  }
  for (const where of [await $.session.root(), await $.session.cwd()]) {
    const path = `${projects}/${slugOf(where)}/${tail}`
    if (await attempt(path)) return { folder: path, refused }
  }
  if (known !== null && known.startsWith(`${projects}/`) && known.endsWith(`/${tail}`) && (await attempt(known))) return { folder: known, refused }
  const entries = await $.fs.list(projects)
  for (const entry of entries) {
    if (entry.kind !== 'dir' || entry.isLink || !SLUG.test(entry.name)) continue
    const path = `${projects}/${entry.name}/${tail}`
    if (await attempt(path)) return { folder: path, refused }
  }
  return { folder: null, refused }
}

/** A file read whole, if it is a regular file, not a link, at its own spelling and within `cap`. */
async function readOwn($: EngineInterface, path: string, cap: number): Promise<{ text: string; mtimeMs: number } | 'missing' | 'over' | 'refused'> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(missing).catch(() => 'refused' as const)
  if (stat === null) return 'missing'
  if (stat === 'refused') return stat
  if (stat.kind !== 'file' || stat.isLink || stat.realPath !== path) return 'refused'
  if (stat.size > cap) return 'over'
  let text: string
  try {
    text = await $.fs.read(path)
  } catch {
    // Grown past the cap since the stat, or gone: either way nothing partial is kept.
    const again = await $.fs.stat(path).catch(() => undefined)
    return again !== undefined && again.size > cap ? 'over' : 'refused'
  }
  const after = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (after === undefined || after.kind !== 'file' || after.isLink || after.realPath !== path) return 'refused'
  return fits(text, stat.size, after.size) ? { text, mtimeMs: stat.mtimeMs } : 'refused'
}

/** Whether text read from a file could be what stood there between a size `before` and a size `after`. Text holding
 *  U+FFFD is let through: the read put one in for bytes that aren't UTF-8, a character cut mid-append among them, so
 *  its length no longer counts the file's bytes. */
function fits(text: string, before: number, after: number): boolean {
  if (text.includes('\uFFFD')) return true
  const bytes = new TextEncoder().encode(text).length
  return bytes >= Math.min(before, after) && bytes <= Math.max(before, after)
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** meta.json, parsed, and its mtime; nothing when it is absent. One refused or unreadable is null, which the shape gate
 *  says (`can't read names`), so it is never taken for none (ship run #77). */
async function metaOf($: EngineInterface, folder: string, id: string): Promise<{ meta?: unknown; metaMtimeMs?: number }> {
  const got = await readOwn($, `${folder}/agent-${id}.meta.json`, META_CAP)
  if (got === 'missing') return {}
  const meta = typeof got === 'string' ? undefined : parsed(got.text)
  return typeof got === 'string' || meta === undefined ? { meta: null } : { meta, metaMtimeMs: got.mtimeMs }
}


/** What the hooks module holds, read once at the start of a pass. */
export interface Held {
  /** The folder this session's agents were last read from, or null. */
  readonly folder: string | null
  /** The agents Adapter A holds: their files are never read. */
  readonly adapters: ReadonlySet<string>
  /** The size and time each agent was last caught up at. */
  readonly prior: Readonly<Record<string, Caught>>
}

/** What a pass came to: written once, at its end. */
export interface PassResult {
  readonly folder: string | null
  /** Every agent this pass caught up or kept as over the cap, at its current size and time. */
  readonly caught: Readonly<Record<string, Caught>>
  /** Agent files refused (a link, not a regular file, not at its own path), plus 1 for a refused folder. */
  readonly refused: number
  /** Agent files left for a later pass by the pass's bounds. */
  readonly unread: number
}

/** What the reader asks of, and hands to, the values the hooks module keeps. */
export interface Keeper {
  readonly held: () => Promise<Held>
  /** Keeps one agent's events and its body (null: none read), unless Adapter A took it or another pass kept a newer read. */
  readonly keep: (id: string, events: AgentLog['events'], body: ReportBody['body'], at: ReadAt) => Promise<void>
  /** The pass is done. The keeper drops any agent Adapter A took meanwhile. */
  readonly done: (result: PassResult) => Promise<void>
}

/**
 * Catches up the agents of this session the pane did not see spawn and has not read at their current size and
 * time, newest first, within the pass's bounds. Run when the pane is opened and at an unseen agent's
 * `turn.complete`, so a caught-up agent that was still running is read again once it ends. Throws what `$`
 * throws, and when no home is set: a fault is the caller's to count.
 */
export async function catchUpSession($: EngineInterface, keeper: Keeper): Promise<void> {
  const session = await $.session.id()
  if (!SESSION_ID.test(session)) return
  const projects = await projectsRoot($)
  if (projects === null) return
  const held = await keeper.held()
  const found = await findFolder($, projects, session, held.folder)
  if (found.folder === null) {
    await keeper.done({ folder: null, caught: {}, refused: found.refused ? 1 : 0, unread: 0 })
    return
  }
  const folder = found.folder
  const refused = new Set<string>()
  const waiting: { id: string; name: string; size: number; mtimeMs: number; metaMs: number | null }[] = []
  const entries = await $.fs.list(folder)
  const metas = new Map(entries.filter(entry => entry.name.endsWith('.meta.json')).map(entry => [entry.name, entry.mtimeMs]))
  for (const entry of entries) {
    const id = AGENT_FILE.exec(entry.name)?.[1]
    if (id === undefined || held.adapters.has(id)) continue // Adapter A's (D316).
    if (entry.kind !== 'file' || entry.isLink) {
      refused.add(id)
      continue
    }
    const prior = Object.hasOwn(held.prior, id) ? held.prior[id] : undefined
    // meta.json too: an agent's end may be told there alone, after its last transcript line (ship run #73).
    const metaMs = metas.get(`agent-${id}.meta.json`) ?? null
    if (prior !== undefined && prior.size === entry.size && prior.mtimeMs === entry.mtimeMs && prior.metaMs === metaMs) continue
    waiting.push({ id, name: entry.name, size: entry.size, mtimeMs: entry.mtimeMs, metaMs })
  }
  waiting.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.id < b.id ? -1 : 1))
  // Keyed by agent id, which may be an Object.prototype name (`__proto__`, `constructor`): no prototype to meet (ship run #89, O-2).
  const caught: Record<string, Caught> = Object.create(null) as Record<string, Caught>
  let files = 0
  let bytes = 0
  let unread = 0
  // A throw partway still lists the agents already read, and counts the rest as unread, before it is the caller's.
  let left = 0
  let failure: { readonly error: unknown } | null = null
  try {
    for (const [n, entry] of waiting.entries()) {
      left = waiting.length - n
      const at: ReadAt = { size: entry.size, mtimeMs: entry.mtimeMs, metaMs: entry.metaMs }
      const over = entry.size > TRANSCRIPT_CAP
      if (files >= PASS_FILES || (!over && bytes + entry.size > PASS_BYTES)) {
        unread += 1
        continue
      }
      files += 1
      const got = await readOwn($, `${folder}/${entry.name}`, TRANSCRIPT_CAP)
      if (got === 'missing') continue
      if (got === 'refused') {
        refused.add(entry.id)
        continue
      }
      const { meta, metaMtimeMs } = await metaOf($, folder, entry.id)
      if (got === 'over') {
        await keeper.keep(entry.id, [], null, at)
        caught[entry.id] = { name: nameOf(meta), ...at, over: true, skipped: 0, lost: 0, stopped: {} }
        continue
      }
      bytes += entry.size
      const result = catchUp({ session, agent: entry.id, text: got.text, ...(meta === undefined ? {} : { meta }), ...(metaMtimeMs === undefined ? {} : { metaMtimeMs }) })
      // A stopped agent's report, as the follower makes it from the same bytes (R3-5).
      const report = result.done && result.body !== null && result.bodyText !== null ? await reportReady(session, entry.id, result.body.source, result.bodyText, result.reportAt) : []
      const events = [...result.events, ...report]
      // Many short calls can come to more than the file they are read from. Too many to hold, the agent is drawn as a
      // transcript too large to read is, and the older ones are still read (ship run #80: the refusal ended every pass).
      if (JSON.stringify(events).length > HELD_CAP) {
        await keeper.keep(entry.id, [], null, at)
        caught[entry.id] = { name: result.name, ...at, over: true, skipped: 0, lost: 0, stopped: {} }
        continue
      }
      await keeper.keep(entry.id, events, result.body, at)
      const lost = Object.values(result.lostBlocks).reduce((sum, n) => sum + n, 0)
      caught[entry.id] = { name: result.name, ...at, over: false, skipped: result.skipped, lost, stopped: result.stopped }
    }
    left = 0
  } catch (error) {
    failure = { error }
  }
  await keeper.done({ folder, caught, refused: refused.size, unread: unread + left })
  if (failure !== null) throw failure.error
}
