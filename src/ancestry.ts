// Whether this follower was started, through its chain of parents, by a Claude Code process (D146).
// `CLAUDE_CODE_SESSION_ID` (D145) passes to everything a session starts, and to whatever that starts
// in turn, including a tmux or screen server, which lives on after the session and hands the
// variable to every pane opened in it later (live acceptance 2026-11-08: a follower in such a pane
// bound to the session that had started the server, not the one its folder held). A tmux split
// takes the server's environment, not the caller's, so the variable reaches one only in that stale
// case. What D145 assumes, that the variable names the session that started the follower, holds
// when a `claude` process is an ancestor, and a server that has daemonized is not one: it was
// reparented to init or launchd. The check doesn't say WHICH session: nested sessions set their own
// variable, so the nearest one is what the variable holds.
//
// Not a security boundary. Anything running as the user can set the variable, or name a process
// `claude`; this is for the accident, a stale variable, never an adversary.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Proc {
  readonly ppid: number;
  /** The kernel's short name: `comm` on Linux, `ucomm` on macOS. */
  readonly name: string;
  /** The command line, arguments joined by spaces. */
  readonly args: string;
}

export type Lookup = (pid: number) => Proc | undefined;

/** Far beyond any real chain: it bounds a walk over a table that loops. */
export const MAX_HOPS = 64;

/** A native install runs as `claude` (or from a versions folder, with argv0 `claude`); an npm one is
 *  node running the package's cli. */
const ARGV0 = /^(?:\S*\/)?claude(?:\s|$)/;
const NPM_PACKAGE = /@anthropic-ai\/claude-code\//;

export function isClaude({ name, args }: Proc): boolean {
  return name === 'claude' || ARGV0.test(args) || NPM_PACKAGE.test(args);
}

/** Walks up from `from`. False at the root, at a pid the lookup can't see, or past MAX_HOPS, which is
 *  also what ends a table that loops. */
export function startedByClaude(lookup: Lookup, from: number): boolean {
  for (let pid = from, hops = 0; hops < MAX_HOPS && pid > 1; hops += 1) {
    const proc = lookup(pid);
    if (proc === undefined) return false;
    if (isClaude(proc)) return true;
    pid = proc.ppid;
  }
  return false;
}

/** `/proc/<pid>/stat` holds `pid (comm) state ppid …`; comm can hold spaces and parens, so the last
 *  `)` ends it. `cmdline` is NUL-separated. */
export function procLookup(root = '/proc'): Lookup {
  return (pid) => {
    try {
      const stat = readFileSync(join(root, String(pid), 'stat'), 'utf8');
      const open = stat.indexOf('(');
      const close = stat.lastIndexOf(')');
      if (open === -1 || close < open) return undefined;
      const ppid = Number(stat.slice(close + 2).split(' ')[1]);
      if (!Number.isInteger(ppid)) return undefined;
      let args = '';
      try {
        args = readFileSync(join(root, String(pid), 'cmdline'), 'utf8').replace(/\0+$/, '').replace(/\0/g, ' ');
        // AUDIT-OK(no_empty_catch): A process that has gone, or one whose cmdline this user can't read: its name still counts.
      } catch {}
      return { ppid, name: stat.slice(open + 1, close), args };
    } catch {
      return undefined;
    }
  };
}

/** `ps -A -o pid=,ppid=,ucomm=,args=` output. A name holding a space shifts its own row only. */
export function parsePs(text: string): Map<number, Proc> {
  const table = new Map<number, Proc>();
  for (const row of text.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/.exec(row);
    if (match === null) continue;
    // Every group is mandatory, so the defaults never apply: they type the tuple without a cast.
    const [, pid = '', ppid = '', name = '', args = ''] = match;
    table.set(Number(pid), { ppid: Number(ppid), name, args });
  }
  return table;
}

/** By absolute path, so a planted `ps` on PATH isn't what answers. */
const PS = '/bin/ps';

function psLookup(): Lookup | undefined {
  try {
    const text = execFileSync(PS, ['-A', '-o', 'pid=,ppid=,ucomm=,args='], {
      encoding: 'utf8',
      timeout: 2000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const table = parsePs(text);
    return (pid) => table.get(pid);
  } catch {
    return undefined;
  }
}

/**
 * Whether the running follower descends from a Claude Code process. False wherever that can't be
 * read: an unread ancestry ignores the variable, and the guess, which always says it is one, binds.
 */
export function startedBySession(platform: NodeJS.Platform = process.platform, from: number = process.ppid): boolean {
  const lookup = platform === 'linux' ? procLookup() : platform === 'darwin' ? psLookup() : undefined;
  return lookup !== undefined && startedByClaude(lookup, from);
}
