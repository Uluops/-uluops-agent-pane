#!/usr/bin/env node
// The `agent-pane` binary. `follow`, `hooks`, `init`, `validate` and `preview` arrive with their
// units (spec §11). No argument parser dependency: spec §3's package graph keeps this binary to
// `.` and `./validate`.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isDoc } from './gate.js';
import { formatSessions, listSessions, resolveRoots } from './sessions.js';

const USAGE = `Usage: agent-pane sessions    list sessions, newest first: id, age, agents, folder
       agent-pane -V, --version
       agent-pane -h, --help
`;

// Read from the shipped manifest, so the version printed is the version installed.
function version(): string {
  const url = new URL('../package.json', import.meta.url);
  try {
    const manifest: unknown = JSON.parse(readFileSync(url, 'utf8'));
    if (isDoc(manifest) && typeof manifest['version'] === 'string') return manifest['version'];
  } catch {
    // A deleted manifest. An unparseable one stops Node before this runs, so it never gets here.
  }
  return 'unknown';
}

function main(args: readonly string[]): number {
  const [first] = args;
  if (args.length === 1 && (first === '--version' || first === '-V')) {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (args.length === 0 || (args.length === 1 && (first === '--help' || first === '-h'))) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (args.length === 1 && first === 'sessions') {
    const roots = resolveRoots(process.env, homedir());
    process.stdout.write(formatSessions(listSessions(roots), Date.now()));
    return 0;
  }
  // The argument is not echoed: anything printed from outside passes `clean` (§7.4), and the CLI
  // doesn't call it until U19.
  process.stderr.write(`agent-pane: unknown arguments\n${USAGE}`);
  return 2;
}

// `agent-pane sessions | head` closes the pipe early, which is not a failure.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
  process.exit(0);
});

process.exitCode = main(process.argv.slice(2));
