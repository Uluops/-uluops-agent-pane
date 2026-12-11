// DA-7 (dashboard spec §7): the README's usage block is what `agent-pane --help` prints, byte for byte. The README
// had no usage block before DA-7, and its examples drifted from `USAGE` twice (the dashboard line, `--no-mouse`), so
// the block is checked against the built binary's output rather than against `cli.ts`'s source: what a reader runs
// is what they compare it with. Control: the README as it was at `bc7f159` has no such block and fails here, and a
// block missing the dashboard line fails the equality (see the second test).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
