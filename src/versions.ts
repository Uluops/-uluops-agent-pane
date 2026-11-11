// The version label (spec §8.4.3, D74). A name proves nothing, since the harness prefers a repo's
// definition, so a version is printed only when agent-metrics' spawn record, joined by agent id and never
// by name, says the file that ran really resolves under `~/.claude/agents`. Anything else prints nothing:
// a repo definition, an unresolved one, a record that disagrees with itself, no record at all. The record
// is agent-metrics' private file with no contract, so a line it changes is read as no record, silently
// (D74 accepts that loss). The version never enters the event stream, so replay can't differ.
import { realpathSync } from 'node:fs';
import { isAbsolute, join, sep } from 'node:path';
import { clean } from './sanitize.js';
import { Tail } from './tail.js';

/** Where agent-metrics writes it: under the home folder, whatever `CLAUDE_CONFIG_DIR` says (its `spawns.ts`). */
export function spawnsPath(home: string): string {
  return join(home, '.claude', 'agent-metrics-spawns.jsonl');
}

export function agentsRoot(home: string): string {
  return join(home, '.claude', 'agents');
}

/** A label, cut short: it sits beside the title, which keeps its room first. */
const VERSION_CAP = 24;
/** Two records for one id that disagree: nothing is printed, since neither can be preferred. */
const CONFLICT = Symbol('conflict');

type Claim = { readonly path: string; readonly version: string } | typeof CONFLICT;

function realpathOf(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

function claimOf(line: string): { readonly id: string; readonly claim: { readonly path: string; readonly version: string } } | undefined {
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof record !== 'object' || record === null) return undefined;
  const { agent_id: id, definition } = record as { agent_id?: unknown; definition?: unknown };
  if (typeof id !== 'string' || id === '' || typeof definition !== 'object' || definition === null) return undefined;
  const { path, version } = definition as { path?: unknown; version?: unknown };
  if (typeof path !== 'string' || typeof version !== 'string') return undefined;
  return { id, claim: { path, version } };
}

export class SpawnVersions {
  private readonly tail: Tail;
  private readonly claims = new Map<string, Claim>();
  /** What each id's claim resolved to, once asked: a definition file isn't watched for moves. */
  private readonly decided = new Map<string, string | null>();
  /** Resolved once, at start, like every root (D91). Missing, nothing can pass. */
  private readonly root: string | undefined;

  constructor(path: string, root: string) {
    this.tail = new Tail(path);
    this.root = realpathOf(root);
  }

  /** Reads what was appended since the last poll. Never throws. */
  poll(): void {
    for (;;) {
      const { lines, more } = this.tail.read();
      for (const line of lines) {
        const read = claimOf(line);
        if (read === undefined) continue;
        const held = this.claims.get(read.id);
        const same = held !== undefined && held !== CONFLICT && held.path === read.claim.path && held.version === read.claim.version;
        if (held === undefined || same) this.claims.set(read.id, read.claim);
        else {
          this.claims.set(read.id, CONFLICT);
          this.decided.delete(read.id);
        }
      }
      if (!more) return;
    }
  }

  /** The label for one agent, or null. */
  versionOf(id: string): string | null {
    const known = this.decided.get(id);
    if (known !== undefined) return known;
    const claim = this.claims.get(id);
    if (claim === undefined) return null; // A record may still come: don't decide yet.
    const version = claim === CONFLICT ? null : this.check(claim);
    this.decided.set(id, version);
    return version;
  }

  private check({ path, version }: { readonly path: string; readonly version: string }): string | null {
    if (this.root === undefined || !isAbsolute(path)) return null;
    const real = realpathOf(path);
    if (real === undefined || !real.startsWith(this.root + sep)) return null;
    const label = clean(version.trim(), VERSION_CAP);
    return label === '' ? null : label;
  }
}
