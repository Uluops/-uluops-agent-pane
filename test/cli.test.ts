import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './tmp.js';

const cli = new URL('../../dist/cli.js', import.meta.url).pathname;
const manifest = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}

test('--version prints the manifest version and exits 0', () => {
  const r = run('--version');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, `${manifest.version}\n`);
});

test('no arguments off a terminal prints usage, led by the dashboard, and exits 0 (DA-7)', () => {
  const r = run();
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^Usage: agent-pane \[--since <age>\] \[--plain\] \[--no-mouse\]\n/);
  assert.match(r.stdout, /^ {7}agent-pane follow /m);
});

test('--help among the dashboard’s or follow’s flags, first or not, prints usage and exits 0 (DA-7, issue 874c58e3, review run #77)', () => {
  for (const args of [['--plain', '--help'], ['--since', '2h', '-h'], ['--no-mouse', '--help'], ['--help', '--plain'], ['-h', '--plain'], ['-h', '-h'], ['follow', '--plain', '--help'], ['follow', '--session', 'x', '-h']]) {
    const r = run(...args);
    assert.deepEqual([r.status, r.stderr], [0, ''], args.join(' '));
    assert.equal(r.stdout, run('--help').stdout, args.join(' '));
  }
});

test('an unknown argument exits 2 and is not echoed', () => {
  const r = run('\u001b[31mplanted');
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.ok(!r.stderr.includes('planted'));
});

// Ship run #85. Control: before, `--bogus` got the dashboard's usage and `-x` got `no such command`, naming neither.
test('a flag agent-pane does not have is refused by name, and one not spelled as a flag is not echoed (ship run #85)', () => {
  for (const [args, flag] of [[['--bogus'], '--bogus'], [['--plain', '--bogus'], '--bogus'], [['--since', '--bogus'], '--bogus'], [['--plain', '-x'], '-x'], [['-x'], '-x']] as const) {
    const r = run(...args);
    assert.deepEqual([r.status, r.stdout], [2, ''], args.join(' '));
    assert.ok(r.stderr.includes(` no flag ${flag};`), `${args.join(' ')}: ${r.stderr}`);
  }
  for (const args of [['--bo\u001b[31mplanted'], ['--token=planted'], ['-\u001b]0;planted']]) assert.doesNotMatch(run(...args).stderr, /planted|\u001b/, args.join(' '));
  // A flag it has, on a command or out of place, is never said to be missing.
  for (const args of [['--all'], ['--session', 'x'], ['--folder', '.'], ['--plain', '--plain'], ['--plain', '-V'], ['-V', 'x'], ['--version', 'x']]) assert.doesNotMatch(run(...args).stderr, /no flag/, args.join(' '));
});

// DA-6 (dashboard spec §5.5, DB-10). Control: before the dashboard, this printed `no such command`.
test('agent-pane --since 2h off a terminal exits 2 with the dashboard’s own refusal, and no arguments is still usage', () => {
  const r = run('--since', '2h');
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, 'agent-pane: the dashboard draws to a terminal; stdin and stdout must both be one (agent-pane sessions lists sessions to a pipe)\n');
  assert.doesNotMatch(r.stderr, /no such command/);
  for (const flag of ['--plain', '--no-mouse']) assert.match(run(flag).stderr, /the dashboard draws to a terminal/, flag);
  assert.deepEqual([run().status, run().stderr], [0, '']);
});

test('-V, -h and --help answer like their long forms', () => {
  assert.equal(run('-V').stdout, `${manifest.version}\n`);
  assert.match(run('-h').stdout, /^Usage: agent-pane/);
  assert.match(run('--help').stdout, /^Usage: agent-pane/);
});

test('`sessions` takes no argument', () => {
  assert.equal(run('sessions', 'extra').status, 2);
});

test('a pipe closed early is not a failure', async () => {
  const child = spawn('sh', ['-c', `"${process.execPath}" "${cli}" --help | true`], { stdio: 'pipe' });
  let stderr = '';
  child.stderr.on('data', (data: Buffer) => (stderr += data.toString()));
  await new Promise((done) => child.on('close', done));
  assert.ok(!stderr.includes('EPIPE'), stderr);
});

test('ship run #72: output that cannot be written is one line and exit 1, never a stack', () => {
  // Stdout opened for reading only: every write to it fails with EBADF.
  const r = spawnSync('/bin/sh', ['-c', '"$0" "$1" --help 1</dev/null', process.execPath, cli], { encoding: 'utf8' });
  assert.deepEqual([r.status, r.stderr], [1, 'agent-pane: the output could not be written (EBADF)\n']);
  // The same of stderr: what it carried is lost, and the exit code stands.
  assert.equal(spawnSync('/bin/sh', ['-c', '"$0" "$1" nonsense 2</dev/null', process.execPath, cli]).status, 2);
});

test('a damaged manifest prints unknown, not a stack or undefined', () => {
  const root = tempDir('agent-pane-cli-');
  mkdirSync(join(root, 'dist'));
  for (const name of readdirSync(dirname(cli))) copyFileSync(join(dirname(cli), name), join(root, 'dist', name));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'x', type: 'module' }));
  const r = spawnSync(process.execPath, [join(root, 'dist', 'cli.js'), '--version'], { encoding: 'utf8' });
  assert.deepEqual([r.status, r.stdout], [0, 'unknown\n']);
});

test('follow --help and -h print usage and exit 0', () => {
  for (const flag of ['--help', '-h']) {
    const r = run('follow', flag);
    assert.equal(r.status, 0, flag);
    assert.equal(r.stdout, run('--help').stdout, flag);
    assert.match(r.stdout, /^ {7}agent-pane follow \[--session <id>\]/m, flag);
  }
});

test('a flag where a value belongs is a usage error, not a value', () => {
  for (const args of [['--label', '--plain'], ['--session', '--plain']]) {
    const r = run('follow', ...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /follow takes --session/);
    assert.doesNotMatch(r.stderr, /^Usage:/m);
  }
});

test('follow takes --no-mouse (D177): off a terminal it refuses as any follow does, not as a stranger', () => {
  const r = run('follow', '--no-mouse');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /draws to a terminal/);
  assert.doesNotMatch(r.stderr, /follow takes --session/);
  assert.match(run('follow', '--help').stdout, /--no-mouse/);
  assert.match(run('follow', '--label', '--no-mouse').stderr, /follow takes --session/, 'and is a flag, not a value');
});

// U19: init, validate and preview, spawned, against a home of the test's own.
const fixture = (name: string) => readFileSync(new URL(`../../test/fixtures/${name}.theme.json`, import.meta.url), 'utf8');
const runIn = (home: string, ...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, COLORTERM: 'truecolor', TERM: 'xterm-256color' } });

test('init theme writes a starter that validate passes, and never twice', () => {
  const home = tempDir('agent-pane-cli-init-');
  const first = runIn(home, 'init', 'theme', 'scout');
  assert.equal(first.status, 0, first.stderr);
  const path = join(home, '.uluops', 'panes', 'scout.theme.json');
  assert.ok(first.stdout.includes('scout.theme.json'), first.stdout);
  const checked = runIn(home, 'validate', path);
  assert.equal(checked.status, 0, checked.stdout);
  assert.equal(checked.stdout, 'scout.theme.json: loads\n  binds by name: scout (not in the shipped profiles: your own agent, or a misspelled one)\nin your themes folder\n');
  const again = runIn(home, 'init', 'theme', 'scout');
  assert.equal(again.status, 2);
  assert.match(again.stderr, /already there; nothing was written/);
});

test('init theme ../x is refused and not echoed; init needs exactly theme and a name', () => {
  const home = tempDir('agent-pane-cli-init-');
  const r = runIn(home, 'init', 'theme', '../planted');
  assert.equal(r.status, 2);
  assert.ok(!r.stderr.includes('planted') && r.stdout === '', r.stderr);
  assert.deepEqual(readdirSync(home), [], 'nothing was written anywhere');
  for (const args of [['init'], ['init', 'theme'], ['init', 'layout', 'x'], ['init', 'theme', 'a', 'b']]) assert.equal(runIn(home, ...args).status, 2, args.join(' '));
});

test("validate passes the four worked themes and rejects every one of the prototype's planted ones", () => {
  const home = tempDir('agent-pane-cli-validate-');
  for (const name of ['confucius', 'nietzsche', 'rams', 'socrates']) {
    writeFileSync(join(home, `${name}.theme.json`), fixture(name));
    const r = runIn(home, 'validate', join(home, `${name}.theme.json`));
    assert.equal(r.status, 0, r.stdout);
  }
  // validate_0_3.py's control(): each plant breaks one rule, and the harmless word passes.
  const base = () => JSON.parse(fixture('socrates')) as Record<string, Record<string, unknown>>;
  const plants: [string, (t: Record<string, Record<string, unknown>>) => void, string][] = [
    ['url in a word', (t) => void ((t['display'] as Record<string, unknown>)['title'] = 'http://x.io'), 'data-only'],
    ['data uri', (t) => void ((t['display'] as Record<string, unknown>)['title'] = 'data:text/html,x'), 'data-only'],
    ['working spells BLOCKED', (t) => void ((t['status_words'] as Record<string, unknown>)['working'] = 'BLOCKED'), 'status word'],
    ['done spells ERROR', (t) => void ((t['status_words'] as Record<string, unknown>)['done'] = 'error here'), 'status word'],
    ['mood_rules come back', (t) => void (t['mood_rules'] = [{ when: { signal: 'error' }, mood: 'calm' }] as unknown as Record<string, unknown>), 'schema'],
    ['face comes back', (t) => void ((t['display'] as Record<string, unknown>)['face'] = { stack: ['Helvetica'] }), 'schema'],
    // The icon is in theme 0.3 since U20b (D331-D333): 24 rows of 24 over the legend.
    ['an icon of 23 rows', (t) => void ((t['sprite'] as Record<string, unknown>)['icon'] = Array.from({ length: 23 }, () => '.'.repeat(24))), 'schema'],
    ['icon off the legend', (t) => void ((t['sprite'] as Record<string, unknown>)['icon'] = [...Array.from({ length: 23 }, () => '.'.repeat(24)), `${'.'.repeat(23)}z`]), 'legend'],
    ['moments come back', (t) => void ((t['sprite'] as Record<string, unknown>)['moments'] = [{ on: { event: 'report_ready' } }]), 'schema'],
  ];
  for (const [name, plant, rule] of plants) {
    const theme = base();
    plant(theme);
    writeFileSync(join(home, 'x.theme.json'), JSON.stringify(theme));
    const r = runIn(home, 'validate', join(home, 'x.theme.json'));
    assert.equal(r.status, 2, name);
    assert.ok(r.stdout.startsWith(`x.theme.json: does not load (${rule})`), `${name}: ${r.stdout}`);
  }
  const harmless = base();
  (harmless['display'] as Record<string, unknown>)['epigraph'] = 'Metadata: what the record says';
  writeFileSync(join(home, 'x.theme.json'), JSON.stringify(harmless));
  assert.equal(runIn(home, 'validate', join(home, 'x.theme.json')).status, 0, 'a caption with the word data passes');
  const iconed = base();
  (iconed['sprite'] as Record<string, unknown>)['icon'] = Array.from({ length: 24 }, () => 'aim.'.repeat(6));
  writeFileSync(join(home, 'x.theme.json'), JSON.stringify(iconed));
  assert.equal(runIn(home, 'validate', join(home, 'x.theme.json')).status, 0, 'a 24x24 icon over the legend passes');
});

test('validate names a field the fence drops under loads, and exits 0 (D233, recorder spec §6.5)', () => {
  const home = tempDir('agent-pane-cli-validate-');
  const theme = JSON.parse(fixture('socrates')) as Record<string, Record<string, Record<string, unknown>>>;
  (theme['voice'] as Record<string, Record<string, unknown>>)['labels']!['findings'] = 'ALL REPORTED';
  writeFileSync(join(home, 'x.theme.json'), JSON.stringify(theme));
  const r = runIn(home, 'validate', join(home, 'x.theme.json'));
  // Exit 2 is "does not load" and exit 1 an internal failure: a dropped field is neither.
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout, 'x.theme.json: loads\n  fence: /voice/labels/findings "reported" is a pane word\n  binds by profile: socrates (2 agents in the shipped profiles)\nnot in ~/.uluops/panes, so it is checked but not used\n');
  // init's starter for a name with a digit loads whole: its glyph is the first letter, its title the name.
  assert.equal(runIn(home, 'init', 'theme', '2fa-auditor').status, 0);
  const starter = runIn(home, 'validate', join(home, '.uluops', 'panes', '2fa-auditor.theme.json'));
  assert.equal(starter.stdout, '2fa-auditor.theme.json: loads\n  binds by name: 2fa-auditor (not in the shipped profiles: your own agent, or a misspelled one)\nin your themes folder\n');
});

test('validate names a dropped accent and a light ground under loads, and exits 0 (D243, D261, recorder spec §7.4)', () => {
  const home = tempDir('agent-pane-cli-validate-');
  const out: Record<string, string> = {};
  for (const name of ['confucius', 'rams', 'socrates', 'nietzsche']) {
    writeFileSync(join(home, `${name}.theme.json`), fixture(name));
    const r = runIn(home, 'validate', join(home, `${name}.theme.json`));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    out[name] = r.stdout;
  }
  assert.equal(
    out['confucius'],
    "confucius.theme.json: loads\n  accent: dropped on the terminal at truecolor, ansi16 (2.61:1, 1.77:1 on xterm's defaults; needs 3.0:1 on #1e1e1e)\n  ground: light (luminance 0.79, over 0.4), so the pane is drawn in the terminal's own colours; ground, ink and muted not used\n  binds by profile: confucius (4 agents in the shipped profiles)\nnot in ~/.uluops/panes, so it is checked but not used\n",
  );
  assert.equal(
    out['rams'],
    "rams.theme.json: loads\n  accent: dropped on the terminal at ansi16 (2.85:1 on xterm's defaults; needs 3.0:1 on #1e1e1e)\n  ground: light (luminance 0.80, over 0.4), so the pane is drawn in the terminal's own colours; ground, ink and muted not used\n  binds by profile: dieter-rams (2 agents in the shipped profiles)\nnot in ~/.uluops/panes, so it is checked but not used\n",
  );
  // A dark theme whose accent is kept at every depth prints neither line.
  for (const name of ['socrates', 'nietzsche']) assert.equal(out[name], `${name}.theme.json: loads\n  binds by profile: ${name} (${name === 'socrates' ? 2 : 1} agent${name === 'socrates' ? 's' : ''} in the shipped profiles)\nnot in ~/.uluops/panes, so it is checked but not used\n`);
});

// ab 6ab5db6b: each usage error names its own mistake in one line, never dumps USAGE, never echoes the argument.
test('every usage error is one fixed line that names the mistake, exits 2, and prints no usage', () => {
  const home = tempDir('agent-pane-cli-validate-');
  const cases: [string[], RegExp][] = [
    [['validate'], /validate needs a theme file/],
    [['validate', '-x'], /takes a file, not a flag/],
    [['validate', 'a', 'b'], /validate takes one file/],
    [['preview'], /preview needs a theme file/],
    [['preview', '-x'], /preview takes a file, not a flag/],
    [['preview', 'a', 'b'], /preview takes one file/],
    [['init'], /init makes a theme/],
    [['init', 'nosuch', 'x'], /init makes a theme/],
    [['init', 'theme'], /init theme needs a name/],
    [['init', 'theme', 'a', 'b'], /init theme takes one name/],
    [['hooks'], /hooks takes install or uninstall/],
    [['hooks', 'nosuch'], /hooks takes install or uninstall/],
    [['nosuch'], /no such command/],
    [['hook', 'extra'], /no such command/],
    [['follow', '--nosuch'], /follow takes --session/],
    [['sessions', '--nosuch'], /sessions takes --since/],
    [['sessions', 'extra'], /sessions takes --since/],
    [['--nosuch'], /opens the dashboard/],
    [['--all'], /--all is for sessions/],
    [['--since', '2x'], /--since takes a whole number/],
    [['--since', '2h'], /the dashboard draws to a terminal/],
  ];
  for (const [args, expected] of cases) {
    const r = runIn(home, ...args);
    const label = args.join(' ');
    assert.equal(r.status, 2, label);
    assert.match(r.stderr, expected, label);
    assert.doesNotMatch(r.stderr, /^Usage:/m, label);
    assert.equal(r.stderr.trimEnd().split('\n').length, 1, label);
    assert.equal(r.stdout, '', label);
  }
  assert.doesNotMatch(run('nosuch\u001b[31m').stderr, /nosuch/, 'the argument is not echoed');
});

test('preview prints one plain frame to a pipe, whatever the colour variables say, and refuses a bad theme', () => {
  const home = tempDir('agent-pane-cli-preview-');
  writeFileSync(join(home, 'socrates.theme.json'), fixture('socrates'));
  const r = runIn(home, 'preview', join(home, 'socrates.theme.json'));
  assert.equal(r.status, 0, r.stderr);
  const rows = r.stdout.split('\n').filter((row) => row !== '');
  assert.equal(rows.length, 24);
  assert.ok(!r.stdout.includes(String.fromCharCode(27)), 'no escape reaches a pipe');
  assert.ok(rows.every((row) => [...row].length <= 80));
  writeFileSync(join(home, 'bad.theme.json'), '{}');
  const bad = runIn(home, 'preview', join(home, 'bad.theme.json'));
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /bad\.theme\.json: does not load \(schema\); agent-pane validate says why/);
});

test('preview refuses a valid theme that its folder would not load, as validate does (D170)', () => {
  const home = tempDir('agent-pane-cli-preview-folder-');
  const panes = join(home, '.uluops', 'panes');
  mkdirSync(panes, { recursive: true, mode: 0o700 });
  writeFileSync(join(panes, 'demo.json'), fixture('socrates'));
  const checked = runIn(home, 'validate', join(panes, 'demo.json'));
  assert.equal(checked.status, 2, checked.stdout);
  const r = runIn(home, 'preview', join(panes, 'demo.json'));
  assert.equal(r.status, 2, r.stdout);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /demo\.json: in your themes folder, but only \*\.theme\.json files load there; rename it to end in \.theme\.json\n$/);
});

test('PC-5: an older Node is refused before a command runs; help, --version and hooks uninstall still work', () => {
  const home = tempDir('agent-pane-old-');
  const preload = join(home, 'old.mjs');
  writeFileSync(preload, "Object.defineProperty(process.versions, 'node', { value: '18.20.8' });\n");
  const old = (...args: string[]) => spawnSync(process.execPath, ['--import', preload, cli, ...args], { encoding: 'utf8', env: { HOME: home, PATH: '/usr/bin:/bin' } });
  for (const args of [[], ['sessions'], ['follow'], ['hooks', 'install'], ['--plain']]) {
    const r = old(...args);
    assert.deepEqual([r.status, r.stdout, r.stderr], [2, '', 'agent-pane: needs Node 22 or later; this is Node 18.20.8\n'], args.join(' '));
  }
  assert.match(old('--plain', '--help').stdout, /^Usage: agent-pane/);
  assert.equal(old('--version').status, 0);
  assert.match(old('hooks', 'uninstall').stdout, /^no agent-pane hooks in ~\/\.claude\/settings\.json/);
});

test('ship run #58: sessions runs from a deleted folder, and a relative --folder there is refused by name (control: an internal error)', () => {
  const home = tempDir('agent-pane-cli-gone-');
  const gone = (...args: string[]) => {
    const dir = join(home, 'gone');
    mkdirSync(dir);
    return spawnSync('/bin/sh', ['-c', 'cd "$1" && rmdir "$1" && shift && exec "$@"', 'sh', dir, process.execPath, cli, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home } });
  };
  const relative = gone('sessions', '--folder', '.');
  assert.deepEqual([relative.status, relative.stdout], [2, '']);
  assert.match(relative.stderr, /has been deleted, so --folder needs a full path/);
  assert.doesNotMatch(gone('sessions', '--folder', home).stderr, /internal error|ENOENT/);
  assert.doesNotMatch(gone('hooks', 'install').stderr, /internal error|yours to write/);
});

test('run #65: --help or -h after any command prints usage and does nothing else', () => {
  for (const args of [['sessions'], ['hooks'], ['hooks', 'install'], ['init', 'theme'], ['validate'], ['preview']]) {
    for (const flag of ['--help', '-h']) {
      const r = run(...args, flag);
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, run('--help').stdout, ''], [...args, flag].join(' '));
    }
  }
});

test('PC-5, tracker 223af432: on a Node below the load floor cli.js refuses by name before loading a module; from it, command.ts decides', () => {
  // A preload stands in for an old Node's version string; the real ones (12.22, 14.17, 16, 18) were run in containers
  // on 2026-12-31. `follow --help` tells the two floors apart: refused below 16, where `follow.js` can't load, and
  // printed from 16, where command.ts lets help through.
  const home = tempDir('agent-pane-cli-old-');
  const on = (version: string, args: string[]) =>
    spawnSync(process.execPath, ['--import', `data:text/javascript,Object.defineProperty(process.versions,"node",{value:"${version}"})`, cli, ...args], {
      encoding: 'utf8',
      env: { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: join(home, '.claude') },
    });
  const low = on('12.22.9', ['follow', '--help']);
  assert.equal(low.status, 2);
  assert.equal(low.stdout, '');
  assert.equal(low.stderr, 'agent-pane: needs Node 22 or later; this is Node 12.22.9\n');
  const uninstall = on('14.17.6', ['hooks', 'uninstall']);
  assert.equal(uninstall.status, 2);
  assert.equal(uninstall.stderr, 'agent-pane: needs Node 22 or later; this is Node 14.17.6\n');
  const version = on('12.22.9', ['--version']);
  assert.equal(version.status, 0);
  assert.equal(version.stdout, `${manifest.version}\n`);
  const sixteen = on('16.20.2', ['follow', '--help']);
  assert.equal(sixteen.status, 0);
  assert.ok(sixteen.stdout.startsWith('Usage: agent-pane'), sixteen.stdout);
});
