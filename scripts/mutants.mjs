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
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = process.cwd();
// README.md: `test/readme.test.ts` holds its usage block to the built `--help` (DA-7).
// The two plugin scripts: `test/plugin-closure.test.ts` runs the core copy (R3-1).
// `plugin/hooks/register.tsx` and `catch_up.ts`: `test/plugin-state.test.ts` reads them (R3-2, R3-3).
// The shipped data and its three scripts: `test/shipped.test.ts` holds them (U20a-1).
const COPIED = ['src', 'test', 'schemas', 'package.json', 'tsconfig.json', 'tsconfig.test.json', 'README.md', 'DEVELOP.md', 'docs', 'scripts/check-pushed.mjs', 'scripts/build-plugin.mjs', 'scripts/engine-types.mjs', 'scripts/plugin-version.mjs', 'scripts/read-json.mjs', 'engine-types', '.claude-plugin', 'LICENSE', 'plugin',
  // U20a-1 (D326, D327): the shipped data and the scripts `test/shipped.test.ts` runs.
  'themes', 'archetypes', 'profiles.json', 'handoff-manifest.json', 'scripts/take-handoff.mjs', 'scripts/gen-shipped.mjs', 'scripts/gen-profiles.mjs'];
// `plugin/` without its built core: a mutated build would differ from any copy, so the tests that compare against
// the core skip where it is absent (test/plugin-core-fresh.test.ts).
const NOT_COPIED = [join('plugin', 'hooks', 'core'), join('plugin', '.claude-plugin', 'types')];
/** One suite's limit, several times what it takes on a quiet machine: under load a pass of 60 s read as red. */
const RUN_MS = 240_000;
/** The nearest tests are tried first only where they take less than this unmutated: `hooks.test.ts` takes 86 s. */
const NEAR_MS = 40_000;

function checkoutHash() {
  const hash = createHash('sha256');
  for (const dir of ['src', 'test']) {
    for (const name of readdirSync(dir, { recursive: true }).sort()) {
      const path = join(dir, String(name));
      try {
        hash.update(path).update(readFileSync(path));
        // AUDIT-OK(no_empty_catch): A folder.
      } catch {}
    }
  }
  return hash.digest('hex');
}

/** `--shard=2/4`: the second of four parts of the list sorted by file, so parts run side by side cover it once between them.
 *  `--log=<file>`: each result is written there as it lands, and a run given the same file goes on from it. On 2026-12-27
 *  two parts died after some six hours, and the results they held only in memory went with them. */
const flags = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const words = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
let shard = null;
let log = null;
for (const flag of flags) {
  const part = /^--shard=(\d+)\/(\d+)$/.exec(flag)?.slice(1).map(Number);
  if (part !== undefined && part[0] >= 1 && part[0] <= part[1]) shard = part;
  else if (/^--log=./.test(flag)) log = flag.slice('--log='.length);
  else {
    console.error(`mutants: ${flag}: want --shard=<part>/<parts>, part from 1, or --log=<file>`);
    process.exit(2);
  }
}

const before = checkoutHash();
/** Whether `value` has the shape a result is logged in, below: each field is read when the result is used. */
function isResult(value) {
  return (
    typeof value === 'object' && value !== null && typeof value.name === 'string' && typeof value.green === 'boolean' &&
    typeof value.timedOut === 'boolean' && Array.isArray(value.failing) && value.failing.every((line) => typeof line === 'string')
  );
}
/** Results already in the log, by name. Its first line is the hash of the code they are about: another's are refused. */
const done = new Map();
if (log !== null) {
  if (existsSync(log)) {
    const text = readFileSync(log, 'utf8');
    // Numbered as in the file, blank lines counted, so a refusal names the line to look at.
    const [head, ...lines] = text.split('\n').map((line, n) => ({ line, number: n + 1 })).filter(({ line }) => line !== '');
    if (head?.line !== before) {
      console.error(`mutants: ${log} is about other code: remove it, or name another`);
      process.exit(2);
    }
    for (const [n, { line, number }] of lines.entries()) {
      let result;
      try {
        result = JSON.parse(line);
        // AUDIT-OK(no_empty_catch): Not JSON leaves `result` undefined, which the shape check below refuses.
      } catch {}
      // A line that parses to something this script never writes (`null`, a number, a result missing a field) is as
      // unreadable as one that doesn't parse: read on, it threw a TypeError at `result.name` (ship run #87, O-1).
      if (!isResult(result)) {
        if (n < lines.length - 1) {
          console.error(`mutants: ${log}: line ${number} is not a result: remove it, or name another log`);
          process.exit(2);
        }
        // The last line, cut by a killed run or a full disk: taken out, so the next result isn't appended to it, and
        // its mutant runs again.
        console.error(`mutants: ${log}: line ${number} is cut short or no result; skipped, and its mutant runs again`);
        truncateSync(log, Buffer.byteLength(text.slice(0, text.lastIndexOf(line))));
        break;
      }
      done.set(result.name, result);
    }
    // A line cut just before its newline still parses; the next result must not join it.
    if (!readFileSync(log, 'utf8').endsWith('\n')) appendFileSync(log, '\n');
  } else writeFileSync(log, `${before}\n`);
}
const work = mkdtempSync(join(realpathSync(tmpdir()), 'agent-pane-mutants-'));
// Every suite run gets this as its TMPDIR, emptied after each run and removed below, so what the
// tests leave goes with it, including a run killed at RUN_MS before its `after` hooks ran. Until
// 2026-11-08 the runs inherited the shared TMPDIR: the suite leaked ~170 directories per run, this
// script ran it ~559 times per pass, and the data volume filled (~1.5 TB). It is a sibling of
// `work`, short and not realpath'd, because follower-io binds a unix socket two temp directories
// below it and macOS caps that path at 104 bytes: nested in the realpath'd `work` it reached 108
// and the baseline went red on `listen EINVAL`.
/** Ends whatever a suite left running in its temp directory, then removes it. A test makes a folder no one can read,
 *  and a suite stopped inside it leaves it so: `rm` failed there and ended two parts (2026-12-27). A directory that still
 *  can't be removed is only left behind. The name is random, so no other process has it in its command. */
function clear(dir) {
  spawnSync('/usr/bin/pkill', ['-KILL', '-f', dir.split(sep).at(-1)]);
  spawnSync('/bin/chmod', ['-R', 'u+rwx', dir]);
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.error(`mutants: left ${dir}: ${error instanceof Error ? error.message : error}`);
  }
}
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
    // The anchor check reads `src/`, where every mutant has just removed its own anchor, so inside this run it fails
    // for every mutant: each was counted killed whatever the real tests did, and no `equivalent` one could survive
    // (found 2026-12-18 at F2). It is a static check of this list, run in `verify`; this runner checks anchors itself.
    .filter((name) => name !== 'mutant-anchors.test.js')
    .map((name) => join('dist-test/test', name));

  const texts = new Map(tests.map((name) => [name, readFileSync(join(work, name), 'utf8')]));
  /** The tests that import `file`: they catch most of its mutants in a second or two. `node --test` prints in file order,
   *  so with every file given at once a kill waited behind slow tests that had nothing to do with it. */
  const near = (file) => tests.filter((name) => texts.get(name).includes(`/${file.replace(/\.ts$/, '.js')}'`));

  /** One run of the suite, in its own process group and its own temp directory. With `bail` it stops at the first
   *  failing test: one is a kill, and the rest is an hour of load. */
  async function suite({ bail = false, only = tests, limit = RUN_MS } = {}) {
    const tmp = mkdtempSync(join(tmpdir(), 'agent-pane-mt-'));
    // Without CLAUDE_CODE_SESSION_ID, as from a terminal: test/binding.test.ts's canary checks the live session,
    // not the code, and its `ps -A` has 2 s (src/ancestry.ts). Under a session's own Bash tool at load 5 it ran
    // out and sank a no-op control twice (2026-12-20), and a pass's result should not depend on where it runs.
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'CLAUDE_CODE_SESSION_ID')), TMPDIR: tmp };
    const run = await new Promise((resolve) => {
      const child = spawn(process.execPath, ['--test', ...only], { cwd: work, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let [stdout, stderr, stopped] = ['', '', null];
      const stop = (why) => {
        if (stopped !== null) return;
        stopped = why;
        try {
          process.kill(-child.pid, 'SIGKILL');
          // AUDIT-OK(no_empty_catch): It ended by itself.
        } catch {}
      };
      const timer = setTimeout(() => stop('timeout'), limit);
      child.stdout.setEncoding('utf8').on('data', (text) => {
        stdout += text;
        if (bail && /^✖ .*\n/m.test(stdout)) stop('bail');
      });
      child.stderr.setEncoding('utf8').on('data', (text) => { stderr += text; });
      // `exit`, not `close`: a process that left the group can hold the pipe open for hours.
      child.on('exit', (status, signal) => {
        clearTimeout(timer);
        setTimeout(() => {
          child.stdout.destroy();
          child.stderr.destroy();
          resolve({ status, signal, stdout, stderr, stopped });
        }, 100);
      });
    });
    clear(tmp);
    const passed = Number(/^(?:#|ℹ) pass (\d+)/m.exec(run.stdout)?.[1] ?? 0);
    const failing = run.stdout.split('\n').filter((line) => line.startsWith('✖')).slice(0, 10);
    const tail = `status ${run.status} signal ${run.signal} stopped ${run.stopped ?? '-'}; stderr: ${run.stderr.slice(-400)}; stdout: ${run.stdout.slice(-400)}`;
    return { green: run.status === 0 && passed > 0, timedOut: run.stopped === 'timeout', passed, failing, tail };
  }

  /** A control's suite, run once more when it is red: a timing test on a loaded machine is not a result, and a real
   *  break fails twice (2026-12-18: three load-sensitive tests each sank a no-op control once). */
  async function controlSuite() {
    const first = await suite();
    return first.green ? first : suite();
  }

  function place(file, text) {
    writeFileSync(join(work, file), text);
    const out = ts.transpileModule(text, {
      fileName: join(work, file),
      compilerOptions: { ...compilerOptions, module: ts.ModuleKind.ESNext, sourceMap: false, declaration: false },
    });
    writeFileSync(join(work, 'dist-test', file.replace(/\.ts$/, '.js')), out.outputText);
    // The CLI's tests run the built `dist/cli.js`, not `dist-test`: a `src/` mutant goes there too, or a module on
    // the CLI path (`check.ts`) is never tested by them (found 2026-12-18 at F2, once the anchor check stopped
    // killing everything). `dist` is flat (`rootDir: src`).
    if (file.startsWith('src/')) writeFileSync(join(work, 'dist', file.slice(4).replace(/\.ts$/, '.js')), out.outputText);
  }

  const baseline = await controlSuite();
  if (!baseline.green) {
    throw new Error(`the baseline is red: no result here would mean anything\n${baseline.failing.join('\n')}`);
  }
  const wanted = words;
  const matched = MUTANTS.filter((m) => wanted.length === 0 || wanted.some((text) => m.name.includes(text) || m.file === text));
  // Sorted by file, so few files need their controls in two parts. Names are checked over the whole list: a part would
  // miss a name used again in another.
  const twice = MUTANTS.map((m) => m.name).filter((name, n, all) => all.indexOf(name) !== n);
  if (twice.length > 0) throw new Error(`two mutants of one name: ${twice.join(', ')}`);
  const size = shard === null ? matched.length : Math.ceil(matched.length / shard[1]);
  const byFile = [...matched].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const chosen = shard === null ? matched : byFile.slice((shard[0] - 1) * size, shard[0] * size);
  if (chosen.length === 0) throw new Error('no mutant matches');
  // The controls prove the suite reads each file a chosen mutant edits; a file no chosen mutant edits proves
  // nothing here. Until 2026-12-20 every file was controlled on every run, so a one-mutant rerun cost ~40 min.
  const files = [...new Set(chosen.filter((m) => !done.has(m.name)).map((m) => m.file))];
  const sources = new Map(files.map((file) => [file, readFileSync(join(work, file), 'utf8')]));

  const nearest = new Map();
  for (const [file, source] of sources) {
    place(file, source);
    const noop = await controlSuite();
    if (!noop.green) throw new Error(`no-op control died on ${file}: transpiling alone changed behaviour${noop.timedOut ? ' (timed out)' : ''}\n${noop.failing.join('\n')}\n${noop.tail}`);
    // The nearest tests, unmutated: how long they take sets their limit. A fixed 90 s cut off `hooks.test.ts`, and five
    // mutants no test had judged were counted killed (2026-12-28).
    const only = near(file);
    if (only.length > 0) {
      const from = performance.now();
      const run = await suite({ only, limit: NEAR_MS });
      if (run.green) nearest.set(file, { only, limit: Math.max(20_000, 5 * (performance.now() - from)) });
    }
    place(file, `${source}\nthrow new Error('must die');\n`);
    if ((await suite({ bail: true })).green) throw new Error(`must-die control survived on ${file}: the suite isn't reading it`);
    place(file, source);
  }

  const names = new Set();
  const tally = { killed: 0, equivalent: 0, timedOut: 0 };
  const bad = [];
  const timeouts = [];
  for (const mutant of chosen) {
    const { name, file, from, to, equivalent } = mutant;
    const source = sources.get(file) ?? readFileSync(join(work, file), 'utf8');
    if (names.has(name)) bad.push(`DUPLICATE ${name}`);
    names.add(name);
    if (source.split(from).length !== 2) {
      bad.push(`ANCHOR    ${name}: found ${source.split(from).length - 1} times in ${file}`);
      continue;
    }
    let result = done.get(name);
    if (result === undefined) {
      place(file, source.replace(from, () => to));
      // A timeout is not a result until it repeats: a real hang hangs twice, a loaded machine seldom does. Two
    // shards run side by side on 2026-12-19 (load 9 to 11) timed out 562 of 2,126 mutants, each tallied a kill
    // and none named, and turned 15 `equivalent` mutants STALE. A repeated one is named below, so a pass can
    // tell its hangs from its load.
      const first = nearest.get(file);
      if (first !== undefined) result = await suite({ bail: true, ...first });
      // Only a test that failed there is a result: the whole suite says whether a mutant survived, or hangs.
      if (result === undefined || result.green || result.timedOut) {
        result = await suite({ bail: true });
        if (result.timedOut) result = await suite({ bail: true });
      }
      place(file, source);
      if (log !== null) appendFileSync(log, `${JSON.stringify({ name, file, green: result.green, timedOut: result.timedOut, failing: result.failing })}\n`);
    }
    if (result.timedOut) {
      tally.timedOut += 1;
      timeouts.push(`TIMEOUT   ${name} (${file})`);
    }
    if (result.green && equivalent !== undefined) tally.equivalent += 1;
    else if (result.green) bad.push(`SURVIVED  ${name} (${file})`);
    // The failing tests are named: a load-sensitive test going red reads as a STALE (2026-12-20, at load 11).
    else if (equivalent !== undefined) bad.push(`STALE     ${name}: said to be equivalent, and it died${result.timedOut ? ' (timed out twice)' : ''}\n${result.failing.map((line) => `              ${line}`).join('\n')}`);
    else tally.killed += 1;
  }
  if (!(await controlSuite()).green) throw new Error('the copy is red after the run: a mutant was left applied');
  const scope = shard !== null ? `PART ${shard[0]} of ${shard[1]}, ${chosen.length} of ${matched.length} mutants` : chosen.length === MUTANTS.length ? `${chosen.length} mutants` : `FILTERED ${chosen.length} of ${MUTANTS.length} mutants`;
  console.log(`${baseline.passed} tests · ${scope}: ${tally.killed} killed (${tally.timedOut} by timeout), ${tally.equivalent} equivalent, ${bad.length} bad`);
  for (const line of bad) console.log(`  ${line}`);
  // Counted killed, not bad: a hang is a failing suite. Named so a reader can judge each one.
  for (const line of timeouts) console.log(`  ${line}`);
  failed = bad.length > 0;
} catch (error) {
  console.error(String(error instanceof Error ? error.message : error));
  failed = true;
} finally {
  rmSync(work, { recursive: true, force: true });
}
if (checkoutHash() !== before) {
  console.error('the checkout changed during the run');
  failed = true;
}
process.exit(failed ? 1 : 0);
