#!/usr/bin/env node
// The `agent-pane` binary. U1 ships the entry only: `follow`, `sessions`, `hooks`, `init`,
// `validate` and `preview` arrive with their units (spec §11). No argument parser dependency:
// spec §3's package graph keeps this binary to `.` and `./validate`.
import { readFileSync } from 'node:fs';

const USAGE = `Usage: agent-pane [--version] [--help]

Nothing else is built yet.
`;

// Read from the shipped manifest, so the version printed is the version installed.
function version(): string {
  const url = new URL('../package.json', import.meta.url);
  const manifest = JSON.parse(readFileSync(url, 'utf8')) as { version: string };
  return manifest.version;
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
  // The argument is not echoed: anything printed from outside passes `clean` (§7.4), and that
  // stage does not exist yet.
  process.stderr.write(`agent-pane: unknown arguments\n${USAGE}`);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
