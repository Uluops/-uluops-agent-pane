// R3-3 (main spec §11.1, D316): catch-up from transcripts over `$.fs`. An agent the pane did not see spawn
// (it started before the plugin loaded, or before a hot reload) is read from its transcript, whole, through
// the copied `catchUp` (the shape gate and `normalize`, as the follower reads it). One source per agent: an
// agent in the roster is Adapter A's and its file is never read; an agent caught up here and then seen
// spawning is handed to Adapter A (`register.tsx`'s `take`), so no agent is counted twice (U5).
//
// Where the files are: `<config>/projects/<slug>/<session>/subagents/agent-<id>.jsonl`, beside its
// `agent-<id>.meta.json`, where `<config>` is `$CLAUDE_CONFIG_DIR` or `~/.claude` (main spec §5.2) and
// `<slug>` is the session's starting folder with every character but an ASCII letter or digit turned to `-`
// (`src/sessions.ts`'s `slugOf`). The session's root and its cwd are tried first; failing both, the project
// folders are listed for the session's own folder, since `/cd` moves the root and not the slug.
//
// What is refused, and counted (`refused`), never read:
//   - an agent file that lists as a link or as anything but a regular file (a FIFO lists as `other`);
//   - a file whose resolved path is not its own spelling under the projects root (a link above it);
//   - the session folder, when it resolves anywhere but its own spelling under the projects root.
// A file over `TRANSCRIPT_CAP` is not read at all (`$.fs.read` would reject it): it is kept as `over`, drawn
// `~` with a notice, never a partial read. Stated limit: the checks and the read are separate calls, so a link
// swapped in between them is not caught (§11.1's limit for D317, the same API).
// Paths are joined with `/`: Windows is not handled (no `HOME`, and `\` spellings).
// This file touches no `$.state`: the engine reads every state reference off the file that writes it, so the
// hooks module keeps the values and hands this reader the questions and writes it needs (`Keeper`).
import type { EngineInterface } from 'claude-code'

import type { AgentLog, Caught } from '../types'
import { catchUp, TRANSCRIPT_CAP } from './core/catch_up.js'

/** `src/sessions.ts`: an agent file's name, and a session id. Restated: `sessions.js` imports `node:fs`. */
const AGENT_FILE = /^agent-([A-Za-z0-9_-]{8,64})\.jsonl$/
const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/
const SLUG = /^[A-Za-z0-9_-]+$/
/** A meta.json is a few hundred bytes; the follower refuses one over its line cap, so does this. */
const META_CAP = 4 * 1024 * 1024

const slugOf = (path: string): string => path.replace(/[^A-Za-z0-9]/g, '-')

/** The projects root, resolved (a linked `~/.claude` works, D91), or null when there is none. */
async function projectsRoot($: EngineInterface): Promise<string | null> {
  const config = await $.env.get('CLAUDE_CONFIG_DIR')
  const home = await $.env.get('HOME')
  const base = config !== undefined && config !== '' ? config : home !== undefined && home !== '' ? `${home}/.claude` : null
  if (base === null) return null
  const stat = await $.fs.stat(`${base}/projects`, { resolve: true }).catch(() => undefined)
  return stat?.kind === 'dir' && stat.realPath !== undefined ? stat.realPath : null
}

/** The folder, if it is a folder that resolves to its own spelling: nothing on its way is a link. */
async function ownFolder($: EngineInterface, path: string): Promise<'ok' | 'missing' | 'refused'> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (stat === undefined) return 'missing'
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
  if (known !== null && known.startsWith(`${projects}/`) && (await attempt(known))) return { folder: known, refused }
  for (const where of [await $.session.root(), await $.session.cwd()]) {
    const path = `${projects}/${slugOf(where)}/${tail}`
    if (await attempt(path)) return { folder: path, refused }
  }
  const entries = await $.fs.list(projects).catch(() => [])
  for (const entry of entries) {
    if (entry.kind !== 'dir' || entry.isLink || !SLUG.test(entry.name)) continue
    const path = `${projects}/${entry.name}/${tail}`
    if (await attempt(path)) return { folder: path, refused }
  }
  return { folder: null, refused }
}

/** A file read whole, if it is a regular file, not a link, at its own spelling and within `cap`. */
async function readOwn($: EngineInterface, path: string, cap: number): Promise<{ text: string; mtimeMs: number } | 'missing' | 'over' | 'refused'> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (stat === undefined) return 'missing'
  if (stat.kind !== 'file' || stat.isLink || stat.realPath !== path) return 'refused'
  if (stat.size > cap) return 'over'
  try {
    return { text: await $.fs.read(path), mtimeMs: stat.mtimeMs }
  } catch {
    // Grown past the cap since the stat, or gone: either way nothing partial is kept.
    const again = await $.fs.stat(path).catch(() => undefined)
    return again !== undefined && again.size > cap ? 'over' : 'refused'
  }
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** meta.json, parsed, and its mtime; nothing when it is absent, refused or unreadable. */
async function metaOf($: EngineInterface, folder: string, id: string): Promise<{ meta?: unknown; metaMtimeMs?: number }> {
  const got = await readOwn($, `${folder}/agent-${id}.meta.json`, META_CAP)
  if (typeof got === 'string') return {}
  const meta = parsed(got.text)
  return meta === undefined ? {} : { meta, metaMtimeMs: got.mtimeMs }
}

const nameOf = (meta: unknown): string | null => {
  if (meta === null || typeof meta !== 'object') return null
  const type = (meta as Record<string, unknown>)['agentType']
  return typeof type === 'string' ? type : null
}

/** What the reader asks of, and hands to, the values the hooks module keeps. */
export interface Keeper {
  /** The folder this session's agents were last read from, or null. */
  readonly folder: () => Promise<string | null>
  /** Whether Adapter A holds the agent: then its file is never read. */
  readonly isAdapters: (id: string) => Promise<boolean>
  /** The size and time the agent was last caught up at, if it was. */
  readonly prior: (id: string) => Promise<Caught | undefined>
  /** Keeps one agent's catch-up, unless Adapter A took it meanwhile. */
  readonly keep: (id: string, caught: Caught, events: AgentLog['events']) => Promise<void>
  /** The pass is done: the folder read, and how many agent files were refused. */
  readonly done: (folder: string | null, refused: number) => Promise<void>
}

/**
 * Catches up every agent of this session the pane did not see spawn and has not read at its current size and
 * time. Run at `session.start` (a load or a reload) and at an unseen agent's `turn.complete`, so a caught-up
 * agent that was still running is read again once it ends. Never throws: a fault is the caller's to count.
 */
export async function catchUpSession($: EngineInterface, keeper: Keeper): Promise<void> {
  const session = await $.session.id()
  if (!SESSION_ID.test(session)) return
  const projects = await projectsRoot($)
  if (projects === null) return
  const found = await findFolder($, projects, session, await keeper.folder())
  if (found.folder === null) {
    await keeper.done(null, found.refused ? 1 : 0)
    return
  }
  const folder = found.folder
  const entries = await $.fs.list(folder)
  const refused = new Set<string>()
  for (const entry of entries) {
    const id = AGENT_FILE.exec(entry.name)?.[1]
    if (id === undefined) continue
    if (await keeper.isAdapters(id)) continue // Adapter A's (D316).
    if (entry.kind !== 'file' || entry.isLink) {
      refused.add(id)
      continue
    }
    const prior = await keeper.prior(id)
    if (prior !== undefined && prior.size === entry.size && prior.mtimeMs === entry.mtimeMs) continue
    const path = `${folder}/${entry.name}`
    const got = await readOwn($, path, TRANSCRIPT_CAP)
    if (got === 'missing') continue
    if (got === 'refused') {
      refused.add(id)
      continue
    }
    const { meta, metaMtimeMs } = await metaOf($, folder, id)
    let caught: Caught
    let events: AgentLog['events'] = []
    if (got === 'over') {
      caught = { name: nameOf(meta), size: entry.size, mtimeMs: entry.mtimeMs, over: true }
    } else {
      const result = catchUp({ session, agent: id, text: got.text, ...(meta === undefined ? {} : { meta }), ...(metaMtimeMs === undefined ? {} : { metaMtimeMs }) })
      caught = { name: result.name, size: entry.size, mtimeMs: entry.mtimeMs, over: false }
      events = result.events
    }
    await keeper.keep(id, caught, events)
  }
  await keeper.done(folder, refused.size)
}
