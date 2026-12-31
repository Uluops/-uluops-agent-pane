// Packs the real tarball, reads its file list, installs it into an empty prefix and runs the
// binary from there. This is what `files`-field and bin mistakes look like before npm sees them;
// a run from the checkout can't catch them, because the checkout holds everything.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson } from './read-json.mjs';

const REQUIRED = [
  'dist/cli.js',
  'package.json',
  'README.md',
  'CHANGELOG.md',
  'docs/HOOKS.md',
  'docs/PANES.md',
  'docs/THEMES.md',
  'schemas/event-0.3.schema.json',
  'schemas/layout-0.2.schema.json',
];
// D336: the validator and the theme schema are `@uluops/agent-pane-theme`'s now, with no copy or re-export here.
const GONE = ['dist/validate.js', 'dist/validate.d.ts', 'schemas/theme-0.3.schema.json'];
// The pre-release changelog is the repository's development record and never ships: npm's packer
// can add changelog-named files whatever `files` says, so this is checked, not assumed.
const FORBIDDEN = /(^|\/)(src|test|dist-test|scripts)\/|\.test\.|\.map$|(^|\/)(CHANGELOG\.pre-release|DEVELOP)\.md$/;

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

const manifest = readJson('package.json');
const dir = mkdtempSync(join(tmpdir(), 'agent-pane-pack-'));
// Under `npm publish --dry-run`, this runs from prepublishOnly with npm_config_dry_run=true set,
// which turns the nested pack and install below into no-ops. Each nested npm gets a clean config.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.toLowerCase().startsWith('npm_config_')),
);
const npm = (...args) => execFileSync('npm', args, { encoding: 'utf8', env, timeout: 300_000 }); // A registry that never answers must not hold a publish.
// A global install reads no project `.npmrc`, so the dependency would resolve from npmjs even while this
// checkout opts in to the local registry to validate an unpromoted `@uluops` release (the per-project Verdaccio
// `.npmrc`). The install takes that scope's registry from the project file, so it resolves what the checkout does.
const scope = existsSync('.npmrc') ? /^@uluops:registry=(\S+)$/m.exec(readFileSync('.npmrc', 'utf8'))?.[1] : undefined;
const registry = scope === undefined ? [] : [`--@uluops:registry=${scope}`];

try {
  const packed = npm('pack', '--json', '--pack-destination', dir);
  let pack;
  try {
    [pack] = JSON.parse(packed);
  } catch (cause) {
    throw new Error(`npm pack --json printed no JSON (npm ${npm('--version').trim()}): ${packed.slice(0, 200)}`, { cause });
  }
  const files = pack.files.map((f) => f.path);
  const missing = REQUIRED.filter((f) => !files.includes(f));
  const stray = files.filter((f) => FORBIDDEN.test(f) || GONE.includes(f));
  if (missing.length || stray.length) {
    throw new Error(`tarball wrong: missing ${missing}; stray ${stray}`);
  }
  // D326: every shipped theme is in the tarball, since `follow` loads them from the package's `themes/` on disk.
  const themes = readdirSync('themes').filter((f) => f.endsWith('.theme.json')).map((f) => `themes/${f}`);
  const unpacked = themes.filter((f) => !files.includes(f));
  if (themes.length === 0 || unpacked.length > 0) throw new Error(`tarball lacks shipped themes: ${unpacked.join(', ') || 'themes/ is empty'}`);

  const prefix = join(dir, 'prefix');
  npm('install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', ...registry, join(dir, pack.filename));
  const printed = execFileSync(join(prefix, 'bin', 'agent-pane'), ['--version'], {
    encoding: 'utf8',
  }).trim();
  if (printed !== manifest.version) {
    throw new Error(`installed binary printed ${printed}, manifest says ${manifest.version}`);
  }
  // D338: the theme package sits at the one path the hook's pin reads, inside the global install, at the exact
  // version pinned; a hoisted or global copy would never satisfy the pin.
  const pane = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane');
  const pinned = manifest.dependencies['@uluops/agent-pane-theme'];
  const nested = readJson(join(pane, 'node_modules', '@uluops', 'agent-pane-theme', 'package.json'));
  if (nested.version !== pinned) throw new Error(`the theme package installed at ${nested.version}, pinned ${pinned}`);
  // D336: `./validate` is no export of this package any more; the theme package's `.` is the validator.
  const probe = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', "let gone; try { await import('@uluops/agent-pane/validate'); gone = false } catch (e) { gone = e.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED' } console.log(gone)"],
    { encoding: 'utf8', env, cwd: join(prefix, 'lib') },
  ).trim();
  if (probe !== 'true') throw new Error(`@uluops/agent-pane/validate still resolves (printed ${probe})`);
  // The installed binary reads its own themes folder: `validate` places a shipped theme there and it loads.
  const installedTheme = join(prefix, 'lib', 'node_modules', '@uluops', 'agent-pane', themes[0]);
  const placed = execFileSync(join(prefix, 'bin', 'agent-pane'), ['validate', installedTheme], { encoding: 'utf8', env }).trim();
  if (!placed.includes("in the package's themes folder")) throw new Error(`validate on an installed theme printed: ${placed}`);
  console.log(`check:pack ok: ${files.length} files (${themes.length} themes), installed binary printed ${printed}, theme package ${nested.version}${scope === undefined ? '' : ` from ${scope}`}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
