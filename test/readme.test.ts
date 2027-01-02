// DA-7 (dashboard spec §7): the README's usage block is what `agent-pane --help` prints, byte for byte. The README
// had no usage block before DA-7, and its examples drifted from `USAGE` twice (the dashboard line, `--no-mouse`), so
// the block is checked against the built binary's output rather than against `cli.ts`'s source: what a reader runs
// is what they compare it with. Control: the README as it was at `bc7f159` has no such block and fails here, and a
// block missing the dashboard line fails the equality (see the second test).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const cli = new URL('../../dist/cli.js', import.meta.url).pathname;
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');

/** Every fenced `text` block of a Markdown document whose first line starts `Usage: agent-pane`. */
function usageBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  const fence = /^```text\n([\s\S]*?)^```$/gm;
  for (let m = fence.exec(markdown); m !== null; m = fence.exec(markdown)) {
    const body = m[1] as string;
    if (body.startsWith('Usage: agent-pane')) blocks.push(body);
  }
  return blocks;
}

const help = () => {
  const r = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  return r.stdout;
};

test('DA-7: the README carries exactly one usage block, and it is what --help prints', () => {
  const blocks = usageBlocks(readme);
  assert.equal(blocks.length, 1, `usage blocks found: ${blocks.length}`);
  assert.equal(blocks[0], help());
});

test('DA-7: the check fails on a block that has lost a line (control: an extractor that matches nothing passes vacuously)', () => {
  const printed = help();
  assert.ok(printed.split('\n').length > 10, 'usage has its lines');
  // The usage before DA-7: the dashboard's lines gone, `follow` leading.
  const lost = printed.replace(/^Usage: agent-pane \[--since[^\n]*\n(?: {30}[^\n]*\n)* {7}agent-pane follow/, 'Usage: agent-pane follow');
  assert.ok(lost.startsWith('Usage: agent-pane follow ') && !lost.includes('--since <age>] [--plain]'), lost.slice(0, 80));
  const blocks = usageBlocks('```text\n' + lost + '```\n');
  assert.equal(blocks.length, 1, 'the extractor finds the old block');
  assert.notEqual(blocks[0], printed);
  assert.deepEqual(usageBlocks('no fences here'), []);
});

// PC-4 (checklist, D313): a quickstart under ten lines, the README's first section, held to the real commands: the
// package it installs and tries is the one package.json names, and each `agent-pane` line is one the built binary
// accepts (off a terminal the dashboard prints usage and exits 0, so a typo'd flag is the refusal, exit 2).
const pkg = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { name: string }).name;

/** The Quickstart section: its text up to the next heading, or undefined when it is missing or not the first section. */
function quickstart(markdown: string): string | undefined {
  const first = /^## (.+)$/m.exec(markdown);
  if (first === null || first[1] !== 'Quickstart') return undefined;
  const rest = markdown.slice(first.index + first[0].length);
  const next = /^#{1,3} /m.exec(rest);
  return (next === null ? rest : rest.slice(0, next.index)).trim();
}

/** What a quickstart's commands get wrong: a package that isn't ours, or an `agent-pane` line the binary refuses. */
function quickstartFaults(section: string): string[] {
  const faults: string[] = [];
  const names = [...section.matchAll(/(?:npm install -g|npx) ([^\s`]+)/g)].map((m) => m[1] as string);
  if (names.length < 2) faults.push(`install and npx lines: ${names.length}`);
  for (const name of names) if (name !== pkg) faults.push(`names ${name}, not ${pkg}`);
  const block = /```bash\n([\s\S]*?)```/.exec(section)?.[1] ?? '';
  for (const line of block.split('\n')) {
    const command = line.replace(/#.*$/, '').trim();
    if (!command.startsWith('agent-pane')) continue;
    const args = command.split(/\s+/).slice(1);
    const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status !== 0) faults.push(`\`${command}\` exits ${r.status}`);
  }
  return faults;
}

test('PC-4: the README opens with a quickstart under ten lines, whose commands are the real ones', () => {
  const section = quickstart(readme);
  assert.ok(section !== undefined, 'Quickstart is the first section');
  assert.ok(section.split('\n').length < 10, `quickstart lines: ${section.split('\n').length}`);
  assert.deepEqual(quickstartFaults(section), []);
});

test('PC-4: the check fails on a wrong package, a refused flag, and a quickstart that is not first (controls)', () => {
  const section = quickstart(readme) as string;
  assert.ok(quickstartFaults(section.replace(`npm install -g ${pkg}`, 'npm install -g @uluops/agent-panes')).some((f) => f.includes('not')));
  assert.ok(quickstartFaults(section.replace(/^agent-pane /m, 'agent-pane --sinse 1h ')).some((f) => f.includes('exits 2')));
  assert.equal(quickstart(`# x\n\n## Install\n\n## Quickstart\n`), undefined);
});

// R3-6 (spec §11.1): the README's plugin path, held to the files it names as PC-4 holds the quickstart to the
// binary. Each install line installs the plugin the manifest names, from the repository package.json names (where
// the marketplace file lives), and the command it says to type is the one the hooks module registers. Control: the
// README before R3-6 has no install line and fails the first assertion; a line naming another repository fails.
const repoOf = (): string => {
  const url = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { repository: { url: string } }).repository.url;
  return /github\.com\/([^/]+\/[^/.]+)(?:\.git)?$/.exec(url)?.[1] ?? '<no repository>';
};
const pluginName = (JSON.parse(readFileSync(new URL('../../plugin/.claude-plugin/plugin.json', import.meta.url), 'utf8')) as { name: string }).name;
const registered = [...readFileSync(new URL('../../plugin/hooks/register.tsx', import.meta.url), 'utf8').matchAll(/command\.register\(\{ name: '([^']+)'/g)].map((m) => m[1] as string);

/** What the README's plugin install lines get wrong. */
function pluginInstallFaults(markdown: string): string[] {
  const faults: string[] = [];
  const lines = [...markdown.matchAll(/^(?:\/plugin|claude plugin) install (\S+) --marketplace (\S+)$/gm)];
  if (lines.length < 2) faults.push(`plugin install lines (slash and shell): ${lines.length}`);
  for (const [, name, source] of lines) {
    if (name !== pluginName) faults.push(`installs ${name}, not ${pluginName}`);
    if (source !== repoOf()) faults.push(`from ${source}, not ${repoOf()}`);
  }
  const section = /^### In a Claude Code session\n([\s\S]*?)^#{2,3} /m.exec(markdown)?.[1] ?? '';
  const commands = [...section.matchAll(/`\/([a-z-]+)`/g)].map((m) => m[1] as string).filter((c) => c !== 'plugin');
  if (commands.length === 0) faults.push('no command to open the pane');
  for (const c of commands) if (!registered.includes(c)) faults.push(`/${c} is not a command the plugin registers`);
  return faults;
}

test('R3-6: the README installs the plugin the manifest names, from this repository, and opens it with its command', () => {
  assert.ok(registered.length > 0, 'register.tsx registers a command');
  assert.deepEqual(pluginInstallFaults(readme), []);
});

test('R3-6: the plugin path check fails on a README without the lines, or one naming another repository (control)', () => {
  assert.notDeepEqual(pluginInstallFaults('# no plugin here\n'), []);
  const moved = readme.replaceAll(`--marketplace ${repoOf()}`, '--marketplace someone/else');
  assert.ok(pluginInstallFaults(moved).some((f) => f.includes('someone/else')));
  const renamed = readme.replace('`/agent-pane` opens the pane', '`/agent-panes` opens the pane');
  assert.ok(pluginInstallFaults(renamed).some((f) => f.includes('/agent-panes')));
});

// npm keeps the first 65,536 characters of a README and drops the rest, with no word of it: at 93,960 this one lost its
// Contracts and Develop sections (ship run #84). Hidden characters are refused because npm's page for the theme package
// showed no README while its README held two.
const NPM_README = 65_536;
const PAGES = ['README.md', 'DEVELOP.md', 'docs/HOOKS.md', 'docs/PANES.md', 'docs/THEMES.md'];
const page = (name: string) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
const anchors = (markdown: string) => [...markdown.matchAll(/^#+ (.+)$/gm)].map((m) => (m[1] as string).toLowerCase().replace(/[^a-z0-9 _-]/g, '').replaceAll(' ', '-'));

test('the README fits what npm keeps, and no page holds a hidden or replacement character', () => {
  assert.ok(readme.length < NPM_README, `README.md is ${readme.length} characters; npm keeps ${NPM_README}`);
  for (const name of PAGES) assert.doesNotMatch(page(name), /[\p{Cf}\ufffd]/u, name);
});

test('every link between the pages leads to a file and a heading that are there', () => {
  let links = 0;
  for (const name of PAGES) {
    for (const [, file, anchor] of page(name).matchAll(/\]\((?!https?:)([^)#]*)(?:#([^)]+))?\)/g)) {
      const to = file === '' ? name : new URL(file as string, `file:///${name}`).pathname.slice(1);
      assert.ok(PAGES.includes(to), `${name} links to ${to}`);
      if (anchor !== undefined) assert.ok(anchors(page(to)).includes(anchor), `${name}: ${to}#${anchor}`);
      links += 1;
    }
  }
  assert.ok(links > 20, `links found: ${links}`);
});

// Public release (D364): the README's screenshots render on GitHub and on npm. npm does not ship docs/images/
// (package.json `files`) and resolves a relative image against nothing useful, so each image is an absolute
// raw.githubusercontent.com URL on this repository's main branch, naming a file that is in docs/images/.
const imagesRoot = (): string => `https://raw.githubusercontent.com/${repoOf()}/main/docs/images/`;

/** What the page's images get wrong. */
function imageFaults(markdown: string): string[] {
  const faults: string[] = [];
  for (const [, alt, src] of markdown.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) {
    if ((alt as string).trim().length < 20) faults.push(`${src}: alt text too short to say what it shows`);
    if (!(src as string).startsWith(imagesRoot())) { faults.push(`${src}: not under ${imagesRoot()}`); continue; }
    const file = (src as string).slice(imagesRoot().length);
    if (!existsSync(new URL(`../../docs/images/${file}`, import.meta.url))) faults.push(`${src}: no docs/images/${file}`);
  }
  return faults;
}

test('the README\'s screenshots are absolute URLs on this repository, to files in docs/images/', () => {
  assert.ok([...readme.matchAll(/!\[/g)].length >= 3, 'screenshots found');
  assert.deepEqual(imageFaults(readme), []);
});

test('the screenshot check fails on a relative image, another repository and a missing file (controls)', () => {
  const alt = 'an alt text long enough to pass';
  assert.equal(imageFaults(`![${alt}](docs/images/follow-grid.png)`).length, 1);
  assert.equal(imageFaults(`![${alt}](https://raw.githubusercontent.com/someone/else/main/docs/images/follow-grid.png)`).length, 1);
  assert.equal(imageFaults(`![${alt}](${imagesRoot()}no-such.png)`).length, 1);
  assert.equal(imageFaults(`![x](${imagesRoot()}follow-grid.png)`).length, 1);
  assert.deepEqual(imageFaults(`![${alt}](${imagesRoot()}follow-grid.png)`), []);
});
