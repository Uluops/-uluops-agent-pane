#!/usr/bin/env node
// Hand mutants (spec D96): each breaks one named guarantee, and the suite must fail. Run on a temp copy,
// so a mutant can't be left in the checkout, however this dies; the checkout's hash is compared at the
// end to prove it. The list is `test/mutants.ts`.
//
// Each mutant edits the TypeScript and transpiles that one file, with no type check, so a type error
// can't pass for a kill. An anchor must occur exactly once, so a refactor reports ANCHOR, not a false
// kill. `node --test` exits 0 on no files, so a run counts only if tests passed: the baseline, a
// must-die control and a no-op control all run before any result is believed.
//
// Not in CI: two minutes a run on an idle laptop, five under load, and Actions minutes run out
// (2026-10-10). A kill says the suite went red, not that the named guarantee is what failed, and an
// `equivalent` is a claim: this shows tests pin the code, not that a rule is right. It runs at the review
// points (spec D116) and whenever a stage changes.
//
//   npm run test:mutants            every mutant
//   npm run test:mutants -- <text>  those whose name contains <text>, or whose file is <text> (src/style.ts):
//                                   a part's filtered pass names the files it touched
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = process.cwd();
// README.md: `test/readme.test.ts` holds its usage block to the built `--help` (DA-7).
// The two plugin scripts: `test/plugin-closure.test.ts` runs the core copy (R3-1).
// `plugin/hooks/register.tsx`, `catch_up.ts` and `spool_r3.ts`: `test/plugin-state.test.ts` reads them (R3-2, R3-3, R3-5).
// The shipped data and its three scripts: `test/shipped.test.ts` holds them (U20a-1).
const COPIED = ['src', 'test', 'schemas', 'package.json', 'tsconfig.json', 'tsconfig.test.json', 'README.md', 'scripts/build-plugin.mjs', 'scripts/engine-types.mjs', 'scripts/plugin-version.mjs', 'engine-types', '.claude-plugin', 'LICENSE', 'plugin',
  // U20a-1 (D326, D327): the shipped data and the scripts `test/shipped.test.ts` runs.
  'themes', 'archetypes', 'profiles.json', 'handoff-manifest.json', 'scripts/take-handoff.mjs', 'scripts/gen-shipped.mjs', 'scripts/gen-profiles.mjs'];
// `plugin/` without its built core: a mutated build would differ from any copy, so the tests that compare against
// the core skip where it is absent (test/plugin-core-fresh.test.ts).
const NOT_COPIED = [join('plugin', 'hooks', 'core'), join('plugin', '.claude-plugin', 'types')];
const RUN_MS = 60_000;

function checkoutHash() {
  const hash = createHash('sha256');
  for (const dir of ['src', 'test']) {
    for (const name of readdirSync(dir, { recursive: true }).sort()) {
      const path = join(dir, String(name));
      try {
        hash.update(path).update(readFileSync(path));
      } catch {
        // A folder.
      }
    }
  }
  return hash.digest('hex');
}

const before = checkoutHash();
const work = mkdtempSync(join(realpathSync(tmpdir()), 'agent-pane-mutants-'));
// Every suite run gets this as its TMPDIR, emptied after each run and removed below, so what the
// tests leave goes with it, including a run killed at RUN_MS before its `after` hooks ran. Until
// 2026-11-08 the runs inherited the shared TMPDIR: the suite leaked ~170 directories per run, this
// script ran it ~559 times per pass, and the data volume filled (~1.5 TB). It is a sibling of
// `work`, short and not realpath'd, because follower-io binds a unix socket two temp directories
// below it and macOS caps that path at 104 bytes: nested in the realpath'd `work` it reached 108
// and the baseline went red on `listen EINVAL`.
const tmp = mkdtempSync(join(tmpdir(), 'agent-pane-mt-'));
let failed = false;
try {
  for (const entry of COPIED) cpSync(entry, join(work, entry), { recursive: true, filter: (from) => !NOT_COPIED.some((skip) => from === skip || from.startsWith(skip + sep)) });
  symlinkSync(join(here, 'node_modules'), join(work, 'node_modules'));
  for (const config of ['tsconfig.json', 'tsconfig.test.json']) { // `dist` too: the CLI's tests run it.
    const built = spawnSync(join(here, 'node_modules/.bin/tsc'), ['-p', config], { cwd: work, encoding: 'utf8' });
    if (built.status !== 0) throw new Error(`the copy doesn't build:\n${built.stdout}`);
  }
  // `npm run build` stamps `dist` after tsc (D219), and install reads the stamp: build the copy the same way.
  const stamped = spawnSync(process.execPath, [join(here, 'scripts/stamp.mjs')], { cwd: work, encoding: 'utf8' });
  if (stamped.status !== 0) throw new Error(`the copy doesn't stamp:\n${stamped.stderr}`);

  const { MUTANTS } = await import(pathToFileURL(join(work, 'dist-test/test/mutants.js')).href);
  const options = ts.readConfigFile(join(work, 'tsconfig.json'), ts.sys.readFile).config.compilerOptions;
  const { options: compilerOptions } = ts.convertCompilerOptionsFromJson(options, work);
  const tests = readdirSync(join(work, 'dist-test/test'))
    .filter((name) => name.endsWith('.test.js'))
    .map((name) => join('dist-test/test', name));

  function suite() {
    const run = spawnSync(process.execPath, ['--test', ...tests], {
      cwd: work,
      encoding: 'utf8',
      timeout: RUN_MS,
      env: { ...process.env, TMPDIR: tmp },
    });
    rmSync(tmp, { recursive: true, force: true }); // bounded per run, not just per pass
    mkdirSync(tmp);
    const passed = Number(/^(?:#|ℹ) pass (\d+)/m.exec(run.stdout)?.[1] ?? 0);
    const failing = run.stdout.split('\n').filter((line) => line.startsWith('✖')).slice(0, 10);
    return { green: run.status === 0 && passed > 0, timedOut: run.status === null, passed, failing };
  }

  function place(file, text) {
    writeFileSync(join(work, file), text);
    const out = ts.transpileModule(text, {
      fileName: join(work, file),
      compilerOptions: { ...compilerOptions, module: ts.ModuleKind.ESNext, sourceMap: false, declaration: false },
    });
    writeFileSync(join(work, 'dist-test', file.replace(/\.ts$/, '.js')), out.outputText);
  }

  const baseline = suite();
  if (!baseline.green) {
    throw new Error(`the baseline is red: no result here would mean anything\n${baseline.failing.join('\n')}`);
  }
  const files = [...new Set(MUTANTS.map((m) => m.file))];
  const sources = new Map(files.map((file) => [file, readFileSync(join(work, file), 'utf8')]));

  for (const [file, source] of sources) {
    place(file, source);
    if (!suite().green) throw new Error(`no-op control died on ${file}: transpiling alone changed behaviour`);
    place(file, `${source}\nthrow new Error('must die');\n`);
    if (suite().green) throw new Error(`must-die control survived on ${file}: the suite isn't reading it`);
    place(file, source);
  }

  const wanted = process.argv.slice(2);
  const chosen = MUTANTS.filter((m) => wanted.length === 0 || wanted.some((text) => m.name.includes(text) || m.file === text));
  if (chosen.length === 0) throw new Error('no mutant matches');
  const names = new Set();
  const tally = { killed: 0, equivalent: 0, timedOut: 0 };
  const bad = [];
  for (const mutant of chosen) {
    const { name, file, from, to, equivalent } = mutant;
    const source = sources.get(file);
    if (names.has(name)) bad.push(`DUPLICATE ${name}`);
    names.add(name);
    if (source.split(from).length !== 2) {
      bad.push(`ANCHOR    ${name}: found ${source.split(from).length - 1} times in ${file}`);
      continue;
    }
    place(file, source.replace(from, () => to));
    const result = suite();
    place(file, source);
    if (result.timedOut) tally.timedOut += 1;
    if (result.green && equivalent !== undefined) tally.equivalent += 1;
    else if (result.green) bad.push(`SURVIVED  ${name} (${file})`);
    else if (equivalent !== undefined) bad.push(`STALE     ${name}: said to be equivalent, and it died`);
    else tally.killed += 1;
  }
  if (!suite().green) throw new Error('the copy is red after the run: a mutant was left applied');
  const scope = chosen.length === MUTANTS.length ? `${chosen.length} mutants` : `FILTERED ${chosen.length} of ${MUTANTS.length} mutants`;
  console.log(`${baseline.passed} tests · ${scope}: ${tally.killed} killed (${tally.timedOut} by timeout), ${tally.equivalent} equivalent, ${bad.length} bad`);
  for (const line of bad) console.log(`  ${line}`);
  failed = bad.length > 0;
} catch (error) {
  console.error(String(error instanceof Error ? error.message : error));
  failed = true;
} finally {
  rmSync(work, { recursive: true, force: true });
  rmSync(tmp, { recursive: true, force: true });
}
if (checkoutHash() !== before) {
  console.error('the checkout changed during the run');
  failed = true;
}
process.exit(failed ? 1 : 0);
