#!/usr/bin/env node
// The plugin's engine types: pinned in the repository, checked against the Claude Code installed here
// (main spec §11.1, R3-6; D313: the mod API "may change between releases without notice").
//
// Why a pin: the engine writes its declarations beside a plugin only when it loads one
// (`plugin/.claude-plugin/types/`, ignored by git), so before R3-6 a fresh clone could not type-check the
// plugin at all (review run #48, F20). `engine-types/` holds the declarations of one build, and
// `plugin/tsconfig.json` type-checks `hooks/`, `types/` and `tests/` against them; `build-plugin.mjs`
// takes the runtime's globals from the same files. The pinned version is read from the files' own first
// line (`// Written by Claude Code X.`), never typed anywhere else.
//
// Why a gate: a new build can change the API under the plugin. `check` asks `claude --version`; when it
// names another build, it finds that build's declarations and type-checks the plugin against them, so a
// type change fails here, not in someone's session. Where it finds them, in order:
//   1. `plugin/.claude-plugin/types/` (written when that build loaded the plugin: `claude --plugin-dir plugin`);
//   2. the copy the plugin-authoring skill writes when it loads, `/tmp/claude-<uid>/bundled-skills/<ver>/*/plugin-authoring/types/claude-code.d.ts`.
// Neither exists until that build has run one of them, and the script says so.
//
//   node scripts/engine-types.mjs check [--strict]
//     exit 0  the pin is the installed build, or a newer build's types still type-check (said, with how to re-pin),
//             or no `claude` / no types for the installed build (said; `--strict` makes these two exit 1)
//     exit 1  the plugin does not type-check against the installed build's types (errors printed)
//   node scripts/engine-types.mjs pin
//     replaces `engine-types/` with the installed build's types, then type-checks the plugin
//     against them; exit 1 (nothing replaced) when it cannot find them or the check fails.
//
// Limit: the built-in tools' declarations (`claude-code-tools/`) name no build, so they are not pinned or checked,
// and a call's own arguments are as loose as the API file leaves them. The MCP declarations (`claude-code-mcp/`)
// are this machine's connected servers, not the API, and are never pinned or checked.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(ROOT, 'plugin');
// Beside the plugin, not in it: a marketplace install copies `plugin/` whole, and installers need no types
// (review run #49).
const PIN = join(ROOT, 'engine-types');
const LAID = join(PLUGIN, '.claude-plugin', 'types');
const TSC = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const WRITTEN_BY = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\./;
// The one folder of a loaded plugin's types that is the API and names its build. `claude-code-tools/` (the built-in
// tools' inputs) has no build on its first line, so with it in the list this route never matched any build
// (found 2026-12-25 on 2.1.354); the skill's copy, which every pin before then came from, never held it either.
const LAID_API = ['claude-code'];

/** Every `.d.ts` under `dir`, absolute, sorted. */
function declarations(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.d.ts'))
    .map((f) => join(dir, f))
    .sort();
}

/** The one build every file names on its first line; throws when they disagree or one names none. */
export function versionOf(files) {
  const seen = new Set();
  for (const file of files) {
    const match = WRITTEN_BY.exec(readFileSync(file, 'utf8').split('\n', 1)[0] ?? '');
    if (!match) throw new Error(`${file}: first line does not say which Claude Code wrote it`);
    seen.add(match[1]);
  }
  if (seen.size !== 1) throw new Error(`declarations disagree on their build: ${[...seen].join(', ') || 'none'}`);
  return [...seen][0];
}

/** The installed `claude`'s version, or null when there is no `claude` on PATH. */
function installed() {
  const run = spawnSync('claude', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 });
  if (run.error || run.status !== 0) return null;
  return /^(\d+\.\d+\.\d+)/.exec(run.stdout.trim())?.[1] ?? null;
}

/** That build's declarations, from a loaded plugin's folder or the skill's copy; null when neither is there. */
export function typesFor(version, { laid = LAID, tmpRoots = defaultTmpRoots() } = {}) {
  const fromLaid = LAID_API.flatMap((d) => declarations(join(laid, d)));
  if (fromLaid.length > 0) {
    try {
      if (versionOf(fromLaid) === version) return { source: laid, files: fromLaid, layout: 'laid' };
      // AUDIT-OK(no_empty_catch): a half-written folder: fall through to the skill's copy
    } catch {}
  }
  for (const root of tmpRoots) {
    const builds = join(root, 'bundled-skills', version);
    if (!existsSync(builds)) continue;
    for (const hash of readdirSync(builds).sort()) {
      const file = join(builds, hash, 'plugin-authoring', 'types', 'claude-code.d.ts');
      if (existsSync(file) && versionOf([file]) === version) return { source: file, files: [file], layout: 'bundled' };
    }
  }
  return null;
}

function defaultTmpRoots() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  return uid === null ? [] : [`/tmp/claude-${uid}`, `/private/tmp/claude-${uid}`];
}

/** Type-checks the plugin's hooks, contract and tests against `files`, with the plugin's own compiler options. */
export function typecheckAgainst(files) {
  const own = readJson(join(PLUGIN, 'tsconfig.json'));
  const scratch = mkdtempSync(join(tmpdir(), 'agent-pane-engine-'));
  try {
    const config = join(scratch, 'tsconfig.json');
    writeFileSync(config, JSON.stringify({
      compilerOptions: own.compilerOptions,
      include: [...files, ...own.include.filter((d) => d !== '../engine-types').map((d) => join(PLUGIN, d))],
    }));
    // tsc turns on Node's compile cache, which writes `node-compile-cache/` into the temp folder and leaves it.
    const env = { ...process.env, NODE_DISABLE_COMPILE_CACHE: '1' };
    const run = spawnSync(process.execPath, [TSC, '-p', config], { encoding: 'utf8', env });
    return { ok: run.status === 0, output: `${run.stdout}${run.stderr}`.trim() };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function check(strict) {
  const pinned = versionOf(declarations(PIN));
  const have = installed();
  if (have === null) {
    console.log(`engine-types: pinned at Claude Code ${pinned}; no \`claude\` on PATH, so no newer build was checked`);
    return strict ? 1 : 0;
  }
  if (have === pinned) {
    console.log(`engine-types: pinned at Claude Code ${pinned}, the installed build`);
    return 0;
  }
  const found = typesFor(have);
  if (found === null) {
    console.log(`engine-types: pinned at ${pinned}, installed ${have}, whose types are not on this machine yet.`);
    console.log(`  Load the plugin once under ${have} (\`claude --plugin-dir "$PWD/plugin"\`), then rerun.`);
    return strict ? 1 : 0;
  }
  const result = typecheckAgainst(found.files);
  if (!result.ok) {
    console.log(`engine-types: the plugin does not type-check against Claude Code ${have} (${found.source}):`);
    console.log(result.output);
    return 1;
  }
  console.log(`engine-types: the plugin type-checks against Claude Code ${have}; the pin is ${pinned}. Re-pin: npm run pin:engine-types`);
  return strict ? 1 : 0;
}

function pin() {
  const have = installed();
  if (have === null) {
    console.log('engine-types: no `claude` on PATH, nothing to pin from');
    return 1;
  }
  const found = typesFor(have);
  if (found === null) {
    console.log(`engine-types: no declarations for Claude Code ${have} on this machine; load the plugin once under it first`);
    return 1;
  }
  const result = typecheckAgainst(found.files);
  if (!result.ok) {
    console.log(`engine-types: not pinned: the plugin does not type-check against Claude Code ${have}:`);
    console.log(result.output);
    return 1;
  }
  rmSync(PIN, { recursive: true, force: true });
  if (found.layout === 'laid') {
    for (const d of LAID_API) cpSync(join(LAID, d, 'index.d.ts'), join(PIN, `${d}.d.ts`));
  } else {
    cpSync(found.source, join(PIN, 'claude-code.d.ts'));
  }
  console.log(`engine-types: pinned at Claude Code ${versionOf(declarations(PIN))} from ${found.source}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, flag] = process.argv.slice(2);
  if (command === 'check') process.exit(check(flag === '--strict'));
  if (command === 'pin') process.exit(pin());
  console.error('usage: node scripts/engine-types.mjs check [--strict] | pin');
  process.exit(2);
}
