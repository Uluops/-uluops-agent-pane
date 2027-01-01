// The oldest Node this runs on, and what an older one is told (PC-5; Alex 2026-12-23). `cli.ts` imports this module
// statically, so it loads before any command's module, and it must stay readable by a Node that can read nothing else
// in the package: it imports nothing and is written in ES2019 syntax (no `?.`, no `??`), as is `cli.ts`, and
// test/old-node.test.ts holds both to that. Before this module (consumer-validate run #92, tracker 223af432) the
// check lived in `command.ts`, which loads after `cli.js` has parsed, and Node 12.22, Ubuntu 22.04's apt `nodejs`,
// stopped at `SyntaxError: Unexpected token '.'` in `cli.js` instead of being told why.

/** The oldest Node this runs on, by major version: `engines.node`'s floor, held to it by a test. */
export const NODE_FLOOR = 22;

/**
 * The oldest Node that can load the modules `--help` and `hooks uninstall` run on an older Node. Measured 2026-12-31 by
 * importing each of `dist/`'s `hook`, `command`, `install`, `install_run` and `spool` under the node:14.17, 16 and 18
 * images: 14.17 stops at `??=` in `install.js` and `install_run.js`, 16 loads all of them. Below this, everything but a
 * bare `--help` or `--version`, which `cli.ts` answers itself, is refused here.
 */
export const LOAD_FLOOR = 16;

/** A version's major number, or undefined when it can't be read. */
function majorOf(version: string): number | undefined {
  const match = /^v?(\d+)\./.exec(version);
  return match === null ? undefined : Number(match[1]);
}

/**
 * What an older Node is told, or undefined. npm only warns at install; after that 18 and 20 ran untested, and 16
 * stopped at `structuredClone is not defined`. A version that can't be read is not refused.
 */
export function nodeRefusal(version: string): string | undefined {
  const major = majorOf(version);
  return major === undefined || major >= NODE_FLOOR ? undefined : `needs Node ${NODE_FLOOR} or later; this is Node ${version}`;
}

/**
 * The refusal `cli.ts` gives before it loads any other module: on a Node below `LOAD_FLOOR`, which can't load them, for
 * anything the caller passes on. From `LOAD_FLOOR` up, undefined: `command.ts` decides, and lets `--help` and `hooks
 * uninstall` through.
 */
export function earlyRefusal(version: string): string | undefined {
  const major = majorOf(version);
  return major === undefined || major >= LOAD_FLOOR ? undefined : nodeRefusal(version);
}
