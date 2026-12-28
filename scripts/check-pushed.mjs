// Refuses a publish of anything but what is on GitHub's `main`. A marketplace install reads the plugin from the
// repository's default branch, so an npm release from a commit that is not there ships a terminal pane whose plugin
// nobody can install (ship run #84). It asks the remote itself: a remote-tracking ref can be days old.
import { execFileSync } from 'node:child_process';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', timeout: 60_000 }).trim();

let fault;
try {
  const head = git('rev-parse', 'HEAD');
  const main = git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0];
  if (git('status', '--porcelain') !== '') fault = 'the checkout has changes that are not committed';
  else if (main === '') fault = 'origin has no main';
  else if (main !== head) fault = `HEAD is ${head.slice(0, 7)} and origin's main is ${main.slice(0, 7)}: push main, or check it out, first`;
} catch (error) {
  fault = `git could not say: ${String(error.stderr || error.message).trim()}`;
}
if (fault !== undefined) {
  console.error(`check:pushed: ${fault}`);
  process.exit(1);
}
console.log("check:pushed ok: HEAD is origin's main");
