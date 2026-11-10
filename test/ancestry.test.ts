import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';
import { isClaude, MAX_HOPS, parsePs, procLookup, startedByClaude, startedBySession, type Proc } from '../src/ancestry.js';

const proc = (ppid: number, name: string, args = name): Proc => ({ ppid, name, args });
const tableOf = (rows: Record<number, Proc>) => (pid: number) => rows[pid];

test('a claude process is known by its name, a native argv0, or the npm package it runs (D146)', () => {
  assert.equal(isClaude(proc(1, 'claude')), true, 'macOS ucomm and Linux comm of a native install');
  assert.equal(isClaude(proc(1, '2.1.316', '/Users/me/.local/bin/claude --model haiku')), true, 'a versions-folder binary run as claude');
  assert.equal(isClaude(proc(1, 'node', 'node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js')), true, 'an npm install');
  assert.equal(isClaude(proc(1, 'zsh', '/bin/zsh -c claude')), false, 'a shell that will start claude is not claude');
  assert.equal(isClaude(proc(1, 'claude-wrap', '/usr/local/bin/claude-wrap')), false);
  assert.equal(isClaude(proc(1, 'node', 'node /usr/local/lib/node_modules/@uluops/agent-pane/dist/cli.js follow')), false);
  assert.equal(isClaude(proc(1, 'tmux', 'tmux new-session -d claude')), false, 'a multiplexer told to run claude is not claude');
});

test('the walk finds a claude ancestor, and a daemonized server has none (D146)', () => {
  // The follower (300) in a shell (200) under claude (100), which iTerm (50) started.
  const direct = tableOf({ 300: proc(200, 'zsh'), 200: proc(100, 'claude'), 100: proc(50, 'iTerm2'), 50: proc(1, 'launchd') });
  assert.equal(startedByClaude(direct, 300), true);
  // A tmux server started from inside that session forks away and is reparented to launchd: a pane's
  // follower has no claude above it, though it carries the session's variable.
  const tmux = tableOf({ 300: proc(200, 'zsh'), 200: proc(150, 'tmux'), 150: proc(1, 'tmux'), 100: proc(50, 'claude') });
  assert.equal(startedByClaude(tmux, 300), false);
  // A pid the lookup can't see ends the walk: unread is not vouched for.
  assert.equal(startedByClaude(tableOf({ 300: proc(999, 'zsh') }), 300), false);
  // A loop ends, and so does pid 1 or 0.
  assert.equal(startedByClaude(tableOf({ 5: proc(6, 'a'), 6: proc(5, 'b') }), 5), false);
  assert.equal(startedByClaude(tableOf({ 1: proc(0, 'claude') }), 1), false, 'pid 1 is never walked');
  // MAX_HOPS bounds a walk: a claude past it is not reached.
  const deep: Record<number, Proc> = {};
  for (let pid = 1000; pid < 1000 + MAX_HOPS; pid += 1) deep[pid] = proc(pid + 1, 'sh');
  deep[1000 + MAX_HOPS] = proc(1, 'claude');
  assert.equal(startedByClaude(tableOf(deep), 1000), false);
  deep[1000 + MAX_HOPS - 1] = proc(1, 'claude');
  assert.equal(startedByClaude(tableOf(deep), 1000), true, 'the last hop inside the bound is reached');
});

test('ps output parses by pid, ppid, name and args, and a name with a space shifts its own row only', () => {
  const table = parsePs(
    [
      '    1     0 launchd          /sbin/launchd',
      ' 1468  4702 claude           claude',
      '14903  1468 zsh              /bin/zsh -c source /Users/me/snap.sh && eval ls',
      '  777     1 Google Chrome He /Applications/Google Chrome.app/x --type=gpu',
      'garbage',
      '',
    ].join('\n'),
  );
  assert.deepEqual(table.get(1468), { ppid: 4702, name: 'claude', args: 'claude' });
  assert.deepEqual(table.get(14903), { ppid: 1468, name: 'zsh', args: '/bin/zsh -c source /Users/me/snap.sh && eval ls' });
  assert.equal(table.get(777)?.ppid, 1);
  assert.equal(isClaude(table.get(777) as Proc), false);
  assert.equal(table.size, 4);
  assert.equal(startedByClaude((pid) => table.get(pid), 14903), true);
});

test('/proc is read by stat and cmdline: a comm holding spaces and parens, NULs as spaces', () => {
  const root = tempDir('agent-pane-proc-');
  const write = (pid: number, stat: string, cmdline?: string) => {
    mkdirSync(join(root, String(pid)));
    writeFileSync(join(root, String(pid), 'stat'), stat);
    if (cmdline !== undefined) writeFileSync(join(root, String(pid), 'cmdline'), cmdline);
  };
  write(42, '42 (my (odd) name) S 7 42 42 0 -1 4194560', 'node\0/x/@anthropic-ai/claude-code/cli.js\0--resume\0');
  write(7, '7 (claude) S 1 7 7 0 -1 4194560'); // No cmdline: the name still counts.
  write(8, 'not a stat line');
  write(43, '43 (sh) S 7 43 43 0 -1 4194560', 'sh\0-c\0agent-pane follow\0'); // Only its parent's name says claude.
  const lookup = procLookup(root);
  assert.deepEqual(lookup(42), { ppid: 7, name: 'my (odd) name', args: 'node /x/@anthropic-ai/claude-code/cli.js --resume' });
  assert.deepEqual(lookup(7), { ppid: 1, name: 'claude', args: '' });
  assert.equal(lookup(8), undefined);
  assert.equal(lookup(9), undefined, 'a process that is gone');
  assert.equal(startedByClaude(lookup, 42), true);
  assert.equal(startedByClaude(lookup, 43), true, 'a parent known by name alone');
});

test('where the ancestry cannot be read, nothing is vouched for', () => {
  assert.equal(startedBySession('win32', process.pid), false);
  assert.equal(startedBySession('aix', process.pid), false);
  // pid 1 and a pid no process has: the real readers walk nothing.
  assert.equal(startedBySession(process.platform, 1), false);
  assert.equal(startedBySession(process.platform, 2 ** 22 + 12345), false);
});
