// Packs the real tarball, reads its file list, installs it into an empty prefix and runs the
// binary from there. This is what `files`-field and bin mistakes look like before npm sees them;
// a run from the checkout can't catch them, because the checkout holds everything.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REQUIRED = [
  'dist/cli.js',
  'dist/validate.js',
  'dist/validate.d.ts',
  'package.json',
  'README.md',
  'CHANGELOG.md',
  'schemas/event-0.3.schema.json',
  'schemas/layout-0.2.schema.json',
  'schemas/theme-0.3.schema.json',
];
// The pre-release changelog is the repository's development record and never ships: npm's packer
// can add changelog-named files whatever `files` says, so this is checked, not assumed.
const FORBIDDEN = /(^|\/)(src|test|dist-test|scripts)\/|\.test\.|\.map$|(^|\/)CHANGELOG\.pre-release\.md$/;

// `dist` is gitignored, so a checkout moved to another commit keeps its last build, and this packed it:
// ship run #26 passed check:pack on a build a day older than the source it claimed to check.
const stale = readdirSync('src')
  .filter((name) => name.endsWith('.ts'))
  .filter((name) => {
    try {
      return statSync(join('dist', name.replace(/\.ts$/, '.js'))).mtimeMs < statSync(join('src', name)).mtimeMs;
    } catch {
      return true; // No build of it at all.
    }
  });
if (stale.length > 0) {
  console.error(`check:pack: dist is older than src, run npm run build first: ${stale.join(', ')}`);
  process.exit(1);
}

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
  // D326: every shipped theme is in the tarball, since `follow` loads them from the package's `themes/` on disk.
  const themes = readdirSync('themes').filter((f) => f.endsWith('.theme.json')).map((f) => `themes/${f}`);
  const unpacked = themes.filter((f) => !files.includes(f));
  if (themes.length === 0 || unpacked.length > 0) throw new Error(`tarball lacks shipped themes: ${unpacked.join(', ') || 'themes/ is empty'}`);

  const prefix = join(dir, 'prefix');
  npm('install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', join(dir, pack.filename));
  const printed = execFileSync(join(prefix, 'bin', 'agent-pane'), ['--version'], {
    encoding: 'utf8',
  }).trim();
  if (printed !== manifest.version) {
    throw new Error(`installed binary printed ${printed}, manifest says ${manifest.version}`);
  }
  // The `./validate` export resolves from the installed package and validates (spec §3, U19), and still
  // carries the maths that moved to `style.ts` (recorder spec §7.4), which the palette kit imports.
  // An eval resolves a bare name from its cwd, so from `<prefix>/lib` it finds the global install.
  const exported = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', "const v = await import('@uluops/agent-pane/validate'); console.log(typeof v.validateTheme, v.validateTheme({}).length > 0, typeof v.contrast, typeof v.hexAt, v.FLOOR.accent, v.DEPTHS.length)"],
    { encoding: 'utf8', env, cwd: join(prefix, 'lib') },
  ).trim();
  if (exported !== 'function true function function 3 3') {
    throw new Error(`the ./validate export printed ${exported}`);
  }
  // The installed binary reads its own themes folder: `validate` places a shipped theme there and it loads.
  const installedTheme = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane', themes[0]);
  const placed = execFileSync(join(prefix, 'bin', 'agent-pane'), ['validate', installedTheme], { encoding: 'utf8', env }).trim();
  if (!placed.includes("in the package's themes folder")) throw new Error(`validate on an installed theme printed: ${placed}`);
  console.log(`check:pack ok: ${files.length} files (${themes.length} themes), installed binary printed ${printed}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
