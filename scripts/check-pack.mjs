// Packs the real tarball, reads its file list, installs it into an empty prefix and runs the
// binary from there. This is what `files`-field and bin mistakes look like before npm sees them;
// a run from the checkout can't catch them, because the checkout holds everything.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REQUIRED = [
  'dist/cli.js',
  'package.json',
  'README.md',
  'CHANGELOG.md',
  'schemas/event-0.3.schema.json',
  'schemas/layout-0.1.schema.json',
  'schemas/theme-0.3.schema.json',
];
const FORBIDDEN = /(^|\/)(src|test|dist-test|scripts)\/|\.test\.|\.map$/;

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'agent-pane-pack-'));
// Under `npm publish --dry-run`, this runs from prepublishOnly with npm_config_dry_run=true set,
// which turns the nested pack and install below into no-ops. Each nested npm gets a clean config.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.toLowerCase().startsWith('npm_config_')),
);
const npm = (...args) => execFileSync('npm', args, { encoding: 'utf8', env });

try {
  const [pack] = JSON.parse(npm('pack', '--json', '--pack-destination', dir));
  const files = pack.files.map((f) => f.path);
  const missing = REQUIRED.filter((f) => !files.includes(f));
  const stray = files.filter((f) => FORBIDDEN.test(f));
  if (missing.length || stray.length) {
    throw new Error(`tarball wrong: missing ${missing}; stray ${stray}`);
  }

  const prefix = join(dir, 'prefix');
  npm('install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', join(dir, pack.filename));
  const printed = execFileSync(join(prefix, 'bin', 'agent-pane'), ['--version'], {
    encoding: 'utf8',
  }).trim();
  if (printed !== manifest.version) {
    throw new Error(`installed binary printed ${printed}, manifest says ${manifest.version}`);
  }
  console.log(`check:pack ok: ${files.length} files, installed binary printed ${printed}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
