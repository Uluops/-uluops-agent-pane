// `agent-pane hooks install` / `uninstall`, and the state the follower reads back (spec §5.2, §5.3,
// D80, D99, D112). The harness runs a hook entry outside any sandbox, so what the entry points at is
// the whole question. Install takes provenance as one predicate, anchored on the `node` actually
// running: the package must be that node's own global install, or a global install npm made under another
// prefix, shown by npm's own link (D356), by real path. That alone refuses a
// linked checkout, a project-local copy and an `npx` cache, and no
// `npm`, `PATH` or `npm_config_prefix` is ever consulted (TB6-03). Then a fence: nothing under the
// work tree that holds `cwd` (2026-11-08, Alex; D112 named "a project root below `cwd`", which refuses
// nvm's own git clone from `~`). The predicate proves a path, not that path's bytes, so the signature
// carries digests and the follower reports drift (D112). None of this stops a file tool under `auto`,
// which can write the settings or the install directly (MS-1, MS-8); a deny rule does (MS-11).
import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
  type Stats,
  type Dirent,
} from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { closeQuietly, safeOpen, statOf, type OpenRefusal } from './safe_open.js';
import { homeFolder, hookFailures, panesRoot, type HookFailures } from './spool.js';

export const EVENTS = ['PermissionRequest', 'SessionEnd'] as const;
const PACKAGE = join('lib', 'node_modules', '@uluops', 'agent-pane');
/** The ownership signature: in the command, after `exit 0`, so the shell reads it as a comment. */
const MARK = ' # agent-pane-hook/3 ';
/** D154: the first format. Still ours (install replaces it, uninstall removes it); the watch reads it as `outdated`. */
const LEGACY_MARK = ' # agent-pane-hook/1 ';
/** D338 (amended 2026-12-18): the second format, whose check covered only the pane's own files. Still ours; the watch
 *  verifies it by its own rule, `outdated` while that still passes, `refused` once it can't. */
const MARK_V2 = ' # agent-pane-hook/2 ';
const SIGNATURE_V2 = / # agent-pane-hook\/2 pin=([0-9a-f]{64}) node=([0-9a-f]{64}) uid=(\d+) smode=([0-7]+) nmode=([0-7]+) ver=([0-9A-Za-z.+-]{1,64})$/;
const SIGNATURE = / # agent-pane-hook\/3 pin=([0-9a-f]{64}) node=([0-9a-f]{64}) uid=(\d+) smode=([0-7]+) nmode=([0-7]+) ver=([0-9A-Za-z.+-]{1,64})$/;
/** `package.json`'s `version`, as the signature may carry it: nothing a shell comment could end on. */
const VERSION = /^[0-9A-Za-z.+-]{1,64}$/;
/** Inside double quotes these are literal. Anything else, `$`, a backtick, `"`, `\`, `!`, a newline, is refused. */
const SAFE_PATH = /^[A-Za-z0-9 _./@+,:=~-]+$/;
/**
 * D338: the theme package the hook also runs, at the one path every check reads: inside the pane's own folder,
 * resolved from the pane's location, never from `cwd`. A copy anywhere else (hoisted, global) is never read, so
 * it can't satisfy the pin; absent here is a pin failure, not a skip.
 */
export const THEME_DIR = 'node_modules/@uluops/agent-pane-theme';

export type ProvenanceRefusal =
  | 'node_unresolved' // the running node's real path can't be read
  | 'node_layout' // node isn't `<prefix>/bin/node`
  | 'not_global' // the package isn't that node's own global install, by real path
  | 'prefix_mismatch' // under another prefix than node's, and without npm's own `bin/agent-pane` link to it (D356)
  | 'cwd_gone' // the working folder was deleted, so whether it holds node or the package can't be told
  | 'cwd_work_tree' // node or package sits under the work tree holding cwd: no exemption (D144, D312 review)
  | 'in_work_tree' // node or package sits under any work tree but nvm's clone (D155) or Homebrew's prefix-clone (D312)
  | 'unsafe_path' // a path holds a shell metacharacter
  | OwnerRefusal; // D295: node or the package is owned by neither the user nor root, or group- or other-writable

export interface Target {
  readonly node: string;
  readonly script: string;
  readonly packageDir: string;
}

export type Provenance =
  | { readonly ok: true; readonly target: Target }
  | { readonly ok: false; readonly refusal: ProvenanceRefusal; readonly member?: OwnerMember; /** The path refused, for an owner refusal. */ readonly at?: string };

function real(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

function isUnder(path: string, root: string): boolean {
  return path === root || path.startsWith(root + sep);
}

/** The nearest folder at or above `cwd` holding `.git` (a file in a worktree, a folder in a clone). */
export function workTreeOf(cwd: string): string | undefined {
  for (let dir = real(cwd) ?? cwd; ; dir = dirname(dir)) {
    try {
      if (lstatSync(join(dir, '.git'), { throwIfNoEntry: false }) !== undefined) return dir;
      // AUDIT-OK(no_empty_catch): Unreadable: not evidence of a work tree.
    } catch {}
    if (dirname(dir) === dir) return undefined;
  }
}

/**
 * D356: npm's own mark of a global install. `npm install -g` puts the package at `<P>/lib/node_modules` and
 * links `<P>/bin/agent-pane` to its `dist/cli.js`. `<P>` need not be node's prefix: a distro's node is in
 * `/usr` with npm's prefix at `/usr/local`, Volta gives each package a prefix, and people move npm's to their
 * home folder. An `npx` cache and a project's `node_modules` have no such folder, and a linked checkout's real
 * path is the checkout. It must be a link: a file there, or a link to another copy, proves nothing about this one.
 */
function isNpmGlobal(pkg: string, script: string): boolean {
  const bin = join(pkg.slice(0, -PACKAGE.length), 'bin', 'agent-pane');
  try {
    return lstatSync(bin, { throwIfNoEntry: false })?.isSymbolicLink() === true && real(bin) === script;
  } catch {
    return false;
  }
}

/** D155: nvm is itself a git clone (`~/.nvm/.git`) and ignores `versions/`, so its root is no project. */
function isNvmClone(tree: string): boolean {
  try {
    return lstatSync(join(tree, 'nvm.sh'), { throwIfNoEntry: false }) !== undefined;
  } catch {
    return false;
  }
}

/**
 * D312: Homebrew on Apple Silicon makes its prefix its own clone (`/opt/homebrew/.git`; its `.gitignore`
 * opens with `/*`, so `Cellar/` and `lib/node_modules/` are untracked, as nvm's `versions/` are), which puts
 * D181's layout inside a work tree. Exempt that tree only as D181's prefix: its root holds Homebrew's
 * `Library/Homebrew/brew.sh` AND is the prefix whose `bin/node` resolves to the running node, or whose `Cellar`
 * holds it. The marker
 * alone exempts nothing; Intel's and Linuxbrew's clone is `<prefix>/Homebrew`, a sibling, and never needed this.
 * The marker must be a regular file, and no work tree may enclose the prefix: a Homebrew clone vendored
 * inside a project is that project's, and the nearest-tree walk would otherwise stop at the clone (review
 * run d312rev, circumvention A2, A5).
 */
function isHomebrewPrefix(tree: string, prefix: string | undefined): boolean {
  if (prefix === undefined || tree !== prefix) return false;
  try {
    if (lstatSync(join(tree, 'Library', 'Homebrew', 'brew.sh'), { throwIfNoEntry: false })?.isFile() !== true) return false;
  } catch {
    return false;
  }
  const above = dirname(tree);
  return above === tree || workTreeOf(above) === undefined;
}

/** What D295's owner test reads of a path. A parameter so a test can name another owner without root. */
export type OwnerStat = (path: string) => { readonly uid: number; readonly mode: number; readonly gid?: number };
/** D295: another user owns it, or its group or others can write it. Two refusals, since each has its own way out. */
export type OwnerRefusal = 'foreign_owner' | 'shared_writable';
/** Which of the two things the hook runs failed: the text names it, since each is fixed differently. */
export type OwnerMember = 'node' | 'package';

/**
 * D295's rule on one stat: owned by the user or by root, and writable by neither its group nor others. The
 * spool's own rule (`spool.ts`), with root added: Debian and the Linux leg install globals as root. An owner
 * outside those two comes first, since `chmod` can't help with a file someone else owns.
 */
export function ownerRefusal(s: { readonly uid: number; readonly mode: number }): OwnerRefusal | undefined {
  const uid = process.getuid?.();
  if (s.uid !== uid && s.uid !== 0) return 'foreign_owner';
  if ((s.mode & 0o022) !== 0) return 'shared_writable';
  return undefined;
}

/** macOS's `admin` group. Its members can become root, so a folder it can write is no more open than root's own. */
const MACOS_ADMIN = 80;

/**
 * The same for every folder `node` is in, up to the root, where a second account could rename its own into place, and
 * the hook runs `node` before it checks anything (ship runs #74, #75). One allowance: Homebrew's folders are writable by `admin`.
 */
function folderRefusal(s: ReturnType<OwnerStat>): OwnerRefusal | undefined {
  if ((s.mode & 0o1000) !== 0) return ownerRefusal({ uid: s.uid, mode: 0 }); // Sticky: nobody can rename what isn't theirs.
  const admins = process.platform === 'darwin' && s.gid === MACOS_ADMIN;
  return ownerRefusal(admins ? { uid: s.uid, mode: s.mode & ~0o020 } : s);
}

/** Thrown by `ownerGuard` while signing: the file just hashed fails D295's rule. */
export class OwnerRefused extends Error {
  constructor(
    readonly refusal: OwnerRefusal,
    readonly member: OwnerMember,
  ) {
    super(refusal);
    this.name = 'OwnerRefused';
  }
}

/**
 * What signing calls on each file it hashes, through the fd it hashed (review run #44, M1). `provenance`
 * checks by path and signing opens the paths again, so a tree renamed into place between the two would be
 * pinned with its planter's uid. Checking the fd that was read closes that for files; folders stay checked
 * by path. Passed by `hooks install` only: the watch signs too, and reports drift, not refusals.
 */
export type SignGuard = (fd: number, member: OwnerMember) => void;
export const ownerGuard: SignGuard = (fd, member) => {
  const refusal = ownerRefusal(fstatSync(fd));
  if (refusal !== undefined) throw new OwnerRefused(refusal, member);
};

/**
 * D295: every path the hook runs, `node` and the package's `package.json` and `dist/*.js` with the folders
 * that hold them, and the theme package's the same way (D338), passes `ownerRefusal`. This is not §5.2's rejected "writable by a sandboxed agent": that
 * writer is the same uid, which mode bits can't tell apart; another uid is exactly what they express. The
 * folders `node` is in are checked too, to the root (`folderRefusal`); those above the package are not, which
 * README says: only root can give a file to another user, so what another user plants before an install is
 * theirs and fails here. A package swapped in after install no longer matches D150's pin; a swapped `node`
 * runs before any check, and only the watch's node signature reports it, as drift. A path that can't be
 * stat'd is left to signing, which reads each one again and refuses it (`hooks not changed`, exit 2);
 * past `PACKAGE_ENTRY_CAP` entries, so is `dist`.
 */
function ownedSafely(node: string, pkg: string, stat: OwnerStat): { readonly refusal: OwnerRefusal; readonly member: OwnerMember; readonly at: string } | undefined {
  const theme = join(pkg, THEME_DIR);
  // D338: the folders on the theme package's path too, so no other user can swap a folder for one of theirs.
  const folders = [pkg, join(pkg, 'node_modules'), join(pkg, 'node_modules', '@uluops'), theme];
  const paths: [string, OwnerMember][] = [[node, 'node'], ...[...folders, join(pkg, 'package.json'), join(theme, 'package.json')].map((path): [string, OwnerMember] => [path, 'package'])];
  for (const dist of [join(pkg, 'dist'), join(theme, 'dist')]) {
    paths.push([dist, 'package']);
    try {
      const names = readdirSync(dist);
      if (names.length <= PACKAGE_ENTRY_CAP) for (const name of names) if (name.endsWith('.js')) paths.push([join(dist, name), 'package']);
      // AUDIT-OK(no_empty_catch): signing reads `dist` again (`pinOf`) and refuses what it can't.
    } catch {}
  }
  const found: { readonly refusal: OwnerRefusal; readonly member: OwnerMember; readonly at: string }[] = [];
  const above = new Set<string>();
  for (let dir = dirname(node); !above.has(dir); dir = dirname(dir)) above.add(dir);
  for (const [path, member] of [...paths, ...[...above].map((dir): [string, OwnerMember] => [dir, 'node'])]) {
    let refusal: OwnerRefusal | undefined;
    try {
      refusal = above.has(path) ? folderRefusal(stat(path)) : ownerRefusal(stat(path));
    } catch {
      continue; // Left to signing, as above.
    }
    if (refusal !== undefined) found.push({ refusal, member, at: path });
  }
  return found.find((f) => f.refusal === 'foreign_owner') ?? found[0];
}

/**
 * D80/D99/D112. `execPath` is `process.execPath`; `packageDir` is where the running code lives. Both
 * are taken by real path, and the package must be exactly `<prefix>/lib/node_modules/@uluops/agent-pane`
 * where node is `<prefix>/bin/node`, or be linked from its own prefix's `bin` by npm (D356). Then D295: no other user can change what the hook will run.
 */
export function provenance(execPath: string, packageDir: string, cwd: string | undefined, stat: OwnerStat = statSync): Provenance {
  const refuse = (refusal: ProvenanceRefusal): Provenance => ({ ok: false, refusal });
  const node = real(execPath);
  if (node === undefined) return refuse('node_unresolved');
  if (basename(dirname(node)) !== 'bin') return refuse('node_layout');
  const expected = join(dirname(dirname(node)), PACKAGE);
  const pkg = real(packageDir);
  if (pkg === undefined) return refuse('not_global');
  // D181: Homebrew keeps node in a versioned keg (`…/Cellar/node/26.13.1/bin/node`) and links the
  // prefix's `bin/node` to it, while npm installs under the prefix. A prefix whose `bin/node` resolves to
  // this very node is this node's own, as much as the keg is: the same proof, by its other end. The
  // hook still names node's real path, since the watch refuses links (D80); `brew upgrade` deletes the
  // keg, and the watch then reads the entry as dead, `no hooks`, until install runs again.
  const linked = pkg !== expected && pkg.endsWith(sep + PACKAGE) && real(join(pkg.slice(0, -PACKAGE.length), 'bin', 'node')) === node;
  const script = join(pkg, 'dist', 'cli.js');
  // Neither node's prefix nor its link: a distro's node, Volta, a moved npm prefix. Npm's own link says it
  // is a global install (D356, PC-9); refusing them told the person to do what they had just done (D148).
  if (pkg !== expected && !linked) {
    if (!pkg.endsWith(sep + PACKAGE)) return refuse('not_global');
    if (!isNpmGlobal(pkg, script)) return refuse('prefix_mismatch');
  }
  // A versioned formula (`node@22`) has no `bin/node` in the prefix. Its keg is in that prefix's own `Cellar`, and npm's
  // link has vouched for the package above, so the prefix is this node's as much (run #68).
  const prefix = pkg.slice(0, -(sep + PACKAGE).length);
  const brewPrefix = linked || (pkg.endsWith(sep + PACKAGE) && isUnder(node, join(prefix, 'Cellar'))) ? prefix : undefined;
  if (real(script) !== script) return refuse('not_global'); // A linked cli.js is not the package's own.
  if (cwd === undefined) return refuse('cwd_gone');
  const tree = workTreeOf(cwd);
  if (tree !== undefined && (isUnder(node, tree) || isUnder(pkg, tree))) return refuse('cwd_work_tree');
  // D155: the target's own work tree, whatever `cwd` is: the fence above is cleared by `cd ~`. Exempt:
  // nvm's clone (D155) and Homebrew's prefix-clone in D181's layout (D312). The cwd fence above has no exemption.
  for (const place of [dirname(node), pkg]) {
    const own = workTreeOf(place);
    if (own !== undefined && !isNvmClone(own) && !isHomebrewPrefix(own, brewPrefix)) return refuse('in_work_tree');
  }
  if (!SAFE_PATH.test(node) || !SAFE_PATH.test(script)) return refuse('unsafe_path');
  const owner = ownedSafely(node, pkg, stat);
  if (owner !== undefined) return { ok: false, ...owner };
  return { ok: true, target: { node, script, packageDir: pkg } };
}

/** A path a recorded entry names that is not what install saw: a link, a FIFO, a device, a folder, or
 *  a package too large to walk. The watch reads it as drift, so it is visible and never hangs (§5.3, D80). */
export class Refused extends Error {
  constructor(
    readonly reason: RefusedReason,
    options?: ErrorOptions,
  ) {
    super(reason, options);
  }
}

/** Every reason but `unreadable` is a verdict on what the files hold; that one is of the read, and is tried again (`verify`). */
type RefusedReason = 'too_many_entries' | 'dist_entry' | 'package_json' | 'version' | 'package_dir' | Exclude<OpenRefusal, 'missing'>;

/** An fd on a regular file, through `safeOpen` (no link, no FIFO hang). A missing path throws as ENOENT. */
function openRegular(path: string): number {
  const opened = safeOpen(path);
  if (opened.ok) return opened.fd;
  if (opened.refusal === 'missing') throw Object.assign(new Error('missing'), { code: 'ENOENT' });
  throw new Refused(opened.refusal);
}

function hashFile(hash: ReturnType<typeof createHash>, path: string, onFd?: (fd: number) => void): void {
  const fd = openRegular(path);
  try {
    onFd?.(fd);
    hash.update(readFileSync(fd));
  } finally {
    closeQuietly(fd);
  }
}

/** Entries `packageDigest` and `packageKey` will visit under `dist`: past this, it isn't our package. */
export const PACKAGE_ENTRY_CAP = 4096;

function statRegular(path: string): Stats {
  const fd = openRegular(path);
  try {
    return fstatSync(fd);
  } finally {
    closeQuietly(fd);
  }
}

/**
 * D150: the pin the entry checks before it runs anything. sha256 over `package.json`, then every `.js`
 * directly under `dist` in sorted order, each framed as `name\0<byteLength>\0<bytes>` (`dist/` is
 * flat), then the same for the theme package at {@link THEME_DIR}, its names prefixed with that path (D338).
 * The hook runs that package's code too, so its pin answers for it. `package.json` is in it because its `type` decides how `dist` loads: a flip killed the hook
 * while the old digest read `ok` (falsification H4a). The inline `CHECK` below recomputes exactly this;
 * a test runs the real entry against it. Read through `safeOpen`, so a link or a FIFO is `Refused`.
 */
export function pinOf(packageDir: string, guard?: SignGuard): string {
  return pinOver(packageDir, ['', `${THEME_DIR}/`], guard);
}

/** D338 (amended): the `/2` pin, the pane's own `package.json` and `dist` only, which a `/2` entry's check computes. */
export function pinOfV2(packageDir: string): string {
  return pinOver(packageDir, ['']);
}

/**
 * An entry of `dist` that changes what node loads for the files beside it, whatever their digests: a folder (a
 * `node_modules` there is looked in before the package's own), a link, or a `package.json` (its `type` decides how
 * `dist` loads). Our builds make none, so one is refused, not hashed: planted code ran under a pin that still matched
 * (run #68). Compared without case, as macOS's file system finds it.
 */
function steers(entry: Dirent): boolean {
  return !entry.isFile() || entry.name.toLowerCase() === 'package.json';
}

function pinOver(packageDir: string, roots: readonly string[], guard?: SignGuard): string {
  const hash = createHash('sha256');
  const add = (name: string, path: string): void => {
    const fd = openRegular(path);
    try {
      guard?.(fd, 'package');
      const bytes = readFileSync(fd);
      hash.update(`${name}\0${bytes.length}\0`);
      hash.update(bytes);
    } finally {
      closeQuietly(fd);
    }
  };
  const addDist = (root: string): void => {
    add(`${root}package.json`, join(packageDir, root, 'package.json'));
    const entries = readdirSync(join(packageDir, root, 'dist'), { withFileTypes: true });
    if (entries.length > PACKAGE_ENTRY_CAP) throw new Refused('too_many_entries');
    if (entries.some(steers)) throw new Refused('dist_entry');
    const names = entries.map((entry) => entry.name).sort();
    for (const name of names) if (name.endsWith('.js')) add(`${root}dist/${name}`, join(packageDir, root, 'dist', name));
  };
  for (const root of roots) addDist(root);
  return hash.digest('hex');
}

/** The build's id that `scripts/stamp.mjs` writes into `dist/build-stamp.js` (D219): `<sha>[.dirty].<digest>`. */
const STAMP_FILE = 'build-stamp.js';
const STAMP_LINE = /^export const BUILD = '((?:[0-9a-f]{7,40}(?:\.dirty)?\.)?[0-9a-f]{12})';$/m;

/**
 * What re-pin compares (D150, D219): `package.json`'s `version`, and after `+` the build's stamp when `dist`
 * has one. Every pre-release build is `0.0.0`; the stamp is the digest of what was built, so a new build is
 * a new version and `hooks install` re-pins it with the spools kept, while code changed in place keeps the
 * old stamp and is still refused. A package built before the stamp has none, and reads as its version
 * alone. A stamp file that is there and not the stamp's shape is `Refused`: our build never writes one.
 */
export function versionOf(packageDir: string): string {
  const fd = openRegular(join(packageDir, 'package.json'));
  let version: unknown;
  try {
    version = (JSON.parse(readFileSync(fd, 'utf8')) as { version?: unknown }).version;
  } catch (cause) {
    throw new Refused('package_json', { cause });
  } finally {
    closeQuietly(fd);
  }
  if (typeof version !== 'string' || !VERSION.test(version)) throw new Refused('version');
  const stamp = buildStampOf(packageDir);
  const ver = stamp === undefined ? version : `${version}+${stamp}`;
  if (!VERSION.test(ver)) throw new Refused('version');
  return ver;
}

function buildStampOf(packageDir: string): string | undefined {
  let fd: number;
  try {
    fd = openRegular(join(packageDir, 'dist', STAMP_FILE));
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return undefined;
    throw error;
  }
  try {
    const found = STAMP_LINE.exec(readFileSync(fd, 'utf8'));
    if (found === null) throw new Refused('version');
    return found[1];
  } finally {
    closeQuietly(fd);
  }
}

export function fileDigest(path: string, onFd?: (fd: number) => void): string {
  const hash = createHash('sha256');
  hashFile(hash, path, onFd);
  return hash.digest('hex');
}

export interface Signature {
  readonly pin: string;
  readonly node: string;
  readonly uid: number;
  readonly smode: number;
  readonly nmode: number;
  readonly ver: string;
}

const mode = (stat: Stats) => stat.mode & 0o7777;

/** `guard` is `ownerGuard` from `hooks install` (D295, M1); the watch signs without one. */
export function signatureOf(target: Target, guard?: SignGuard, pin: (packageDir: string, guard?: SignGuard) => string = pinOf): Signature {
  const script = statRegular(target.script);
  return {
    pin: pin(target.packageDir, guard),
    node: fileDigest(target.node, guard && ((fd) => guard(fd, 'node'))),
    uid: script.uid,
    smode: mode(script),
    nmode: mode(statRegular(target.node)),
    ver: versionOf(target.packageDir),
  };
}

/**
 * D153: the hook runs in an empty environment. A project's `.claude/settings.json` `env` can set
 * `NODE_OPTIONS=--import=<file>`, and that file ran inside our hook process (measured, PROBE §14 P-Q2);
 * a person's own `NODE_OPTIONS` that prints would reach the model's context. `HOME` passes through
 * because the spool's place depends on it, empty when it is not set (`homeFolder`). Not a denylist: `NODE_PATH`, `DYLD_*` and whatever node adds.
 */
const ENV = '/usr/bin/env -i HOME="$HOME"';

/**
 * D150: the module the entry runs with `node --input-type=module -e`. It lives in `settings.json`, not in
 * `dist`, so a write to `npm root -g` can't change what checks it. `node -e` leaves the first argument at
 * `process.argv[1]`: the package folder, then the pin install computed. It hashes what `pinOf` hashes, the
 * theme package at {@link THEME_DIR} included (D338; a test holds the literal path to the constant), and
 * imports `dist/cli.js` as `hook` only when the two are equal and `dist` holds nothing that `steers`; a changed pin is silent here, since the
 * watch reads it as `refused`. Any other failure, a passing read error say, leaves the machine's `hook-failed` marker
 * (ship run #74; until then nothing said the event was lost): the time is the file's own, and nothing is written into
 * it, so a link planted at the name is refused and a second name of another file loses no content. When even that
 * can't be left it exits 1, as `hook` does, which a person running it by hand sees (ship run #78). One line, and no
 * single quote, `$` or backtick, so it is literal inside the entry's single quotes (a test asserts it).
 * macOS's `shasum` is Perl, which a project's `PERL5OPT` could reach; node under `env -i` reads nothing.
 */
export const CHECK = String.raw`import{createHash}from"node:crypto";import{readFileSync as r,readdirSync as l,mkdirSync as m,openSync as o,futimesSync as w,constants as k}from"node:fs";import{homedir as e,userInfo as i}from"node:os";import{pathToFileURL as u}from"node:url";try{const d=process.argv[1],x=process.argv[2],h=createHash("sha256"),f=n=>{const b=r(d+"/"+n);h.update(n+"\0"+b.length+"\0");h.update(b)},g=t=>{f(t+"package.json");for(const n of l(d+"/"+t+"dist",{withFileTypes:true}).map(e=>{if(!e.isFile()||e.name.toLowerCase()==="package.json")throw 0;return e.name}).sort())if(n.endsWith(".js"))f(t+"dist/"+n)};g("");g("node_modules/@uluops/agent-pane-theme/");if(h.digest("hex")===x){const c=d+"/dist/cli.js";process.argv=[process.argv[0],c,"hook"];await import(u(c).href)}}catch{try{const a=e(),p=(a[0]==="/"?a:i().homedir)+"/.uluops/panes",t=Date.now()/1e3;m(p,{recursive:true,mode:448});w(o(p+"/hook-failed",k.O_WRONLY|k.O_CREAT|k.O_NOFOLLOW|k.O_NONBLOCK,384),t,t)}catch{process.exitCode=1}}`;
/** D338 (amended): the `/2` entry's check, kept verbatim so a `/2` entry still parses (`ENTRY_V2`). Never written. */
export const CHECK_V2 = String.raw`import{createHash}from"node:crypto";import{readFileSync as r,readdirSync as l}from"node:fs";import{pathToFileURL as u}from"node:url";try{const d=process.argv[1],x=process.argv[2],h=createHash("sha256"),f=n=>{const b=r(d+"/"+n);h.update(n+"\0"+b.length+"\0");h.update(b)};f("package.json");for(const n of l(d+"/dist").sort())if(n.endsWith(".js"))f("dist/"+n);if(h.digest("hex")===x){const c=d+"/dist/cli.js";process.argv=[process.argv[0],c,"hook"];await import(u(c).href)}}catch{}`;

/** The spec's entry (§5.2): absolute paths, an empty environment, the pin checked, no output, then the signature. */
export function commandOf(target: Target, sig: Signature): string {
  const { node, packageDir } = target;
  const tail = `pin=${sig.pin} node=${sig.node} uid=${sig.uid} smode=${sig.smode.toString(8)} nmode=${sig.nmode.toString(8)} ver=${sig.ver}`;
  return `${ENV} "${node}" --input-type=module -e '${CHECK}' "${packageDir}" ${sig.pin} >/dev/null 2>&1; exit 0${MARK}${tail}`;
}

export interface Parsed {
  /** An entry in the `/1` format (D154): ours, and out of date. Its other fields are empty. */
  readonly legacy?: true;
  /** An entry in the `/2` format (D338, amended): ours, parsed whole, its pin the `/2` pin (`pinOfV2`). */
  readonly v2?: true;
  /** Our command, in a group that is not what install wrote (`asWritten`). */
  readonly altered?: true;
  readonly node: string;
  readonly script: string;
  readonly signature: Signature;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const entryOf = (check: string): RegExp =>
  new RegExp(`^${escaped(ENV)} "([^"]+)" --input-type=module -e '${escaped(check)}' "([^"]+)" ([0-9a-f]{64}) >/dev/null 2>&1; exit 0 # `);
const ENTRY = entryOf(CHECK);
const ENTRY_V2 = entryOf(CHECK_V2);

/** Reads one of our commands back. Undefined for anyone else's, or one of ours edited out of shape. */
export function parseCommand(command: string): Parsed | undefined {
  const v2 = command.includes(MARK_V2);
  const entry = (v2 ? ENTRY_V2 : ENTRY).exec(command);
  const sig = (v2 ? SIGNATURE_V2 : SIGNATURE).exec(command);
  if (entry === null || sig === null) return undefined;
  // Every group in both patterns is mandatory, so the defaults never apply: they type the tuples without a cast.
  const [, nodePath = '', root = '', pinned = ''] = entry;
  const [, pin = '', node = '', uid = '', smode = '', nmode = '', ver = ''] = sig;
  if (pinned !== pin) return undefined; // The pin argument is the pin recorded.
  return {
    ...(v2 ? { v2: true as const } : {}),
    node: nodePath,
    script: join(root, 'dist', 'cli.js'),
    signature: { pin, node, uid: Number(uid), smode: parseInt(smode, 8), nmode: parseInt(nmode, 8), ver },
  };
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

const isOurEntry = (hook: unknown): boolean =>
  isObject(hook) && typeof hook['command'] === 'string' && (hook['command'].includes(MARK) || hook['command'].includes(MARK_V2) || hook['command'].includes(LEGACY_MARK));

/** A matcher group holds one of ours when any command in it carries the mark. */
export function isOurs(group: unknown): boolean {
  if (!isObject(group) || !Array.isArray(group['hooks'])) return false;
  return group['hooks'].some(isOurEntry);
}

/** Our entries out, every other entry left as it was, in its place. A group goes only when it held nothing else; empty containers we emptied go. */
export function withoutOurs(settings: Json): Json {
  const hooks = settings['hooks'];
  if (!isObject(hooks)) return settings;
  // Pairs, not an object to assign into, where a `__proto__` key would set the prototype and be lost (ship run #74).
  const kept: [string, unknown][] = [];
  let changed = false;
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups) || !groups.some(isOurs)) {
      kept.push([event, groups]);
      continue;
    }
    changed = true;
    // A group someone else added a command to is theirs: our entry leaves it, the rest stays.
    const left = groups.flatMap((group: unknown): unknown[] => {
      if (!isOurs(group)) return [group];
      const rest = ((group as Json)['hooks'] as unknown[]).filter((h) => !isOurEntry(h));
      return rest.length > 0 ? [{ ...(group as Json), hooks: rest }] : [];
    });
    if (left.length > 0) kept.push([event, left]);
  }
  if (!changed) return settings;
  const out = { ...settings };
  if (kept.length > 0) out['hooks'] = Object.fromEntries(kept);
  else delete out['hooks'];
  return out;
}

/**
 * A `hooks` value `withOurs` would have to replace to add ours: `hooks` that is not an object, or one of our events
 * that is not a list. `hooks install` refuses it (review run #55): until then it was written over, and whatever the
 * person had there was gone. Another event's odd value is not ours to judge; it is kept as it is.
 */
export function hooksMisshapen(settings: Json): boolean {
  const hooks = settings['hooks'];
  if (hooks === undefined) return false;
  return !isObject(hooks) || EVENTS.some((event) => hooks[event] !== undefined && !Array.isArray(hooks[event]));
}

/** `disableAllHooks` in the person's own settings: Claude Code runs none, ours included (review run #56). */
export const hooksDisabled = (settings: Json): boolean => settings['disableAllHooks'] === true;

/** The group install writes for `command`. */
const ourGroup = (command: string) => ({ hooks: [{ type: 'command', command, async: true }] });

/** `group` is what install wrote and no more: a `matcher`, `if` or another `type` beside our command can keep it from
 *  running while the command itself reads as whole (ship run #75). */
function asWritten(group: unknown): boolean {
  const [hook, ...rest] = isObject(group) && Array.isArray(group['hooks']) ? (group['hooks'] as unknown[]) : [];
  if (!isObject(group) || !isObject(hook) || rest.length > 0 || Object.keys(group).length !== 1) return false;
  const wrote: Json = ourGroup('').hooks[0] as Json;
  return Object.keys(hook).length === Object.keys(wrote).length && Object.keys(wrote).every((key) => key === 'command' || hook[key] === wrote[key]);
}

/** One group per event, ours, after whatever was there (D72: agent-metrics and autosave keep theirs). */
export function withOurs(settings: Json, command: string): Json {
  const base = withoutOurs(settings);
  const hooks: Json = isObject(base['hooks']) ? { ...base['hooks'] } : {};
  const group = ourGroup(command);
  for (const event of EVENTS) {
    const existing = hooks[event];
    hooks[event] = [...(Array.isArray(existing) ? existing : []), group];
  }
  return { ...base, hooks };
}

export type SettingsRead =
  | { readonly ok: true; readonly path: string; readonly value: Json; readonly text: string | undefined; readonly mode: number | undefined }
  | { readonly ok: false; readonly reason: 'unparseable' | 'not_utf8' | 'empty' | 'not_object' | 'unreadable' | 'dangling_link' };

export function settingsPath(env: NodeJS.ProcessEnv, home: string): string {
  return join(env['CLAUDE_CONFIG_DIR'] || join(home, '.claude'), 'settings.json');
}

/** Read through its link (D98's one exception). `path` is the file the link points at, so a write keeps the link. */
export function readSettings(path: string, afterRead?: () => void): SettingsRead {
  const resolved = real(path);
  // A link whose target is missing: writing "through" it would rename a plain file over the link (§5.3).
  if (resolved === undefined && statOf(path)?.isSymbolicLink() === true) return { ok: false, reason: 'dangling_link' };
  const target = resolved ?? path;
  // One open, then the fd: a FIFO or a device at the path is refused rather than waited on, and the
  // mode comes from the same fd, so a file that vanishes after the read leaves nothing to stat.
  const opened = safeOpen(target);
  if (!opened.ok) {
    if (opened.refusal === 'missing') return { ok: true, path: target, value: {}, text: undefined, mode: undefined };
    return { ok: false, reason: 'unreadable' };
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(opened.fd);
  } catch {
    return { ok: false, reason: 'unreadable' };
  } finally {
    closeQuietly(opened.fd);
  }
  afterRead?.();
  // Strict: decoded loosely, a byte that isn't UTF-8 becomes `�`, and the write back would keep that (ship run #73).
  let text: string;
  try {
    text = STRICT.decode(bytes);
  } catch {
    return { ok: false, reason: 'not_utf8' };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: text.trim() === '' ? 'empty' : 'unparseable' };
  }
  if (!isObject(value)) return { ok: false, reason: 'not_object' };
  return { ok: true, path: target, value, text, mode: mode(opened.stat) };
}

/** UTF-8 or a throw; a byte order mark is kept, as `readFileSync` keeps it. */
const STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Claude Code's own layout: two spaces, a closing newline. */
export function serialize(value: Json): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * A temp file beside the target, then a rename over it: a reader sees the old file or the new, never half.
 * Every byte is written before the rename (a write may take fewer than offered, and a short file renamed
 * over `settings.json` would cut the person's settings), and the temp file is removed on any failure.
 * `still` is asked last, right before the rename: when it says no, nothing is replaced and this returns false.
 * `write` is `writeSync`'s shape, a parameter so a test can make writes short.
 */
export function writeAtomic(path: string, text: string, fileMode: number, write: (fd: number, bytes: Buffer, at: number) => number = writeSync, still: () => boolean = () => true): boolean {
  const temp = join(dirname(path), `.${basename(path)}.agent-pane-${process.pid}-${Date.now()}`);
  const fd = openSync(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  // The first failure is the one reported: a close or a cleanup that fails after it must not replace it.
  let failure: { readonly error: unknown } | undefined;
  let refused = false;
  try {
    const bytes = Buffer.from(text, 'utf8');
    for (let at = 0; at < bytes.length; ) {
      const took = write(fd, bytes, at);
      if (took <= 0) throw new Error('a write took no bytes'); // Looping on it would never end.
      at += took;
    }
    fsyncSync(fd);
  } catch (error) {
    failure = { error };
  }
  try {
    closeSync(fd);
  } catch (error) {
    failure ??= { error }; // A close can be where a full disk first says so.
  }
  if (failure === undefined) {
    try {
      chmodSync(temp, fileMode);
      if (still()) {
        renameSync(temp, path);
        return true;
      }
      refused = true;
    } catch (error) {
      failure = { error };
    }
  }
  try {
    rmSync(temp, { force: true }); // O_EXCL made the temp file for this call: nothing of the person's.
  } catch (cleanup) {
    if (failure === undefined) throw cleanup;
    throw new AggregateError([failure.error, cleanup], `${String(failure.error)}; the temp file ${basename(temp)} is left beside it`);
  }
  if (refused || failure === undefined) return false;
  throw failure.error;
}

/** `conflict`: the file is not what `read` saw, so nothing was written. */
export type Change = 'written' | 'unchanged' | 'conflict' | 'lossy';

/** A decimal literal by value, its digits and its power of ten: `1.50`, `1.5` and `15e-1` are one. */
function decimal(literal: string): string {
  const [, whole = '', fraction = '', power = '0'] = /^-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(literal) ?? [];
  const all = `${whole}${fraction}`.replace(/^0+/, '');
  const digits = all.replace(/0+$/, '');
  return digits === '' ? '0' : `${digits}e${Number(power) - fraction.length + all.length - digits.length}`;
}

/**
 * Whether `text`, which is valid JSON, means the same once parsed and serialized: no key given twice in one object
 * (the first would go) and no number a double can't hold (`12345678901234567890` is rounded, `1e400` becomes `null`).
 * The file is the person's, and uninstall could not put such a value back (ship run #72).
 */
export function survives(text: string): boolean {
  const open: (Set<string> | null)[] = [];
  let last = '';
  for (const [token] of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|-?\d[\d.eE+-]*|[{}[\]:]/g)) {
    const first = token[0] as string;
    if (first === '{') open.push(new Set());
    else if (first === '[') open.push(null);
    else if (first === '}' || first === ']') open.pop();
    else if (first === '"') last = token;
    else if (first === ':') {
      const keys = open.at(-1);
      const key = JSON.parse(last) as string;
      if (keys?.has(key) === true) return false;
      keys?.add(key);
    } else if (!Number.isFinite(Number(token)) || decimal(token) !== decimal(String(Number(token)))) return false;
  }
  return true;
}

/** The file's text now, undefined when it is absent; `null` when it can't be read as a regular file of UTF-8. */
function currentText(path: string): string | undefined | null {
  const opened = safeOpen(path);
  if (!opened.ok) return opened.refusal === 'missing' ? undefined : null;
  try {
    return STRICT.decode(readFileSync(opened.fd));
  } catch {
    return null;
  } finally {
    closeQuietly(opened.fd);
  }
}

/**
 * Writes `next` unless it serializes to what is there; an absent file is created `0600`. Just before
 * the rename the target is read again and compared with what `read` saw: an edit made in between (a
 * session writing its own permissions while install hashed `node`, up to ~119 MB on a static node) is not overwritten, it
 * is refused as `conflict`. It is read once the new file is whole on disk (ship run #81: it was read before that, and a
 * save during the write was lost). That narrows the window to the gap between this read and the rename; it
 * does not close it, since a rename cannot be made conditional on the old bytes.
 */
export function writeSettings(read: Extract<SettingsRead, { ok: true }>, next: Json, write?: Parameters<typeof writeAtomic>[3]): Change {
  const text = serialize(next);
  if (read.value === next || read.text === text) return 'unchanged';
  if (read.text !== undefined && !survives(read.text)) return 'lossy';
  return writeAtomic(read.path, text, read.mode ?? 0o600, write, () => currentText(read.path) === read.text) ? 'written' : 'conflict';
}

/** What a view knows of the install (§5.3): nothing, a live entry, a dead one, or one whose bytes moved. */
export type HookState =
  | 'none'
  | 'ok'
  | 'dead'
  | 'drift' // `node`'s digest or mode, or the pinned `cli.js`'s owner or mode, moved, or `safeOpen` refuses a file the entry names
  | 'outdated' // an entry in the `/1` format (D154), or a `/2` whose own check still passes (D338, amended)
  | 'refused' // the package's pin no longer matches: under D150 the entry doesn't run (D151)
  | 'unreadable' // `settings.json` is there and can't be read, or doesn't parse as an object, so nothing is known of the hooks (PC-7)
  | 'disabled'; // `disableAllHooks` is set there, so no entry runs, installed or not (review run #56)

function statKey(path: string): string | undefined {
  try {
    const s = statSync(path);
    return `${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}:${s.mode}:${s.uid}`;
  } catch {
    return undefined;
  }
}

/** Cached digests, recomputed only when a stat moves: hashing `node` every poll would cost a read of ~100 MB. */
export class HookWatch {
  private settingsKey: string | undefined | null = null;
  private entries: Parsed[] = [];
  private refused: Exclude<SettingsRead, { ok: true }>['reason'] | undefined;
  private disabled = false;
  private checked: { key: string; state: HookState } | undefined;
  private changedMs: number | undefined;

  constructor(
    private readonly path: string,
    /** The panes root, where a hook that failed to record leaves its marker. */
    private readonly panes?: string,
  ) {}

  /** When a hook last failed to record a payload, in ms, by scope: this session's marker and the machine's. */
  failures(sessionId?: string): HookFailures {
    return this.panes === undefined ? { session: undefined, machine: undefined } : hookFailures(this.panes, sessionId);
  }

  /**
   * When `settings.json` last changed, in ms: no earlier than the install. An answer stamped before
   * it had no hook to record it (D151), so the silent check counts only later ones. Any later edit to
   * the file moves it on, which can only hide a silent hook, never invent one.
   */
  installedAt(): number | undefined {
    return this.changedMs;
  }

  state(): HookState {
    const key = statKey(real(this.path) ?? this.path);
    if (key !== this.settingsKey) {
      this.settingsKey = key;
      this.checked = undefined;
      this.changedMs = key === undefined ? undefined : Number(key.split(':')[2]);
      const read = key === undefined ? undefined : readSettings(this.path);
      this.entries = read?.ok === true ? oursIn(read.value) : [];
      // There and not read, whatever the reason (a FIFO, a device, not UTF-8, not JSON): not "no hooks", which would
      // offer an install that then refuses, nor drift, which says hooks were installed (PC-7, ship run #74).
      this.refused = read?.ok === false ? read.reason : undefined;
      this.disabled = read?.ok === true && hooksDisabled(read.value);
    }
    if (this.refused !== undefined) {
      // A read that failed once (out of file handles, say) is tried again at the next poll (ship run #70). What the
      // file holds changes only with its stat.
      if (this.refused === 'unreadable') this.settingsKey = null;
      return 'unreadable';
    }
    if (this.disabled) return 'disabled'; // Before the entries: whatever they are, none runs.
    if (this.entries.length < EVENTS.length) return 'none';
    const [first] = this.entries as [Parsed, ...Parsed[]];
    if (this.entries.some((e) => e.legacy === true)) return 'outdated'; // D154: the old format is not drift.
    if (this.entries.some((e) => e.node === '' || e.altered === true)) return 'drift'; // Ours, but not as install wrote it.
    // Both events' entries must name the same target, in one format: an edit to one is drift on its own.
    if (this.entries.some((e) => e.v2 !== first.v2 || e.node !== first.node || e.script !== first.script || !sameSignature(e.signature, first.signature))) return 'drift';
    const packageDir = dirname(dirname(first.script));
    let keys: (string | undefined)[];
    try {
      // A `/2` entry's install may predate the theme package: its key, like its pin, is the pane's own files.
      keys = [statKey(first.node), statKey(first.script), statKey(join(packageDir, 'package.json')), packageKey(packageDir, first.v2 !== true)];
    } catch (error) {
      if (error instanceof Refused) return 'drift';
      throw error;
    }
    if (keys.some((k) => k === undefined)) return 'dead';
    const joined = keys.join('|');
    if (this.checked?.key === joined) return this.checked.state;
    const { state, sure } = verify(first, packageDir);
    this.checked = sure ? { key: joined, state } : undefined;
    return state;
  }
}

/**
 * The watch a follower runs: `settings.json` where Claude Code reads it, and the panes root, where a hook
 * that lost a record leaves its marker. One function, so the wiring is tested here rather than in the CLI.
 */
export function watchHooks(env: NodeJS.ProcessEnv, home: string): HookWatch {
  return new HookWatch(settingsPath(env, home), panesRoot(home));
}

function sameSignature(a: Signature, b: Signature): boolean {
  return a.pin === b.pin && a.node === b.node && a.uid === b.uid && a.smode === b.smode && a.nmode === b.nmode && a.ver === b.ver;
}

/**
 * Every entry's stat in `dist`, and the theme package's `package.json` and `dist` (D338), so a changed file
 * anywhere in them re-hashes. The walk is bounded: the
 * recorded script names where it starts, so `/` or the home folder, or a `dist` of thousands, is refused
 * (`Refused`, read as drift) rather than walked on every poll.
 */
export function packageKey(packageDir: string, withTheme = true): string | undefined {
  if (packageDir === sep || packageDir === homeFolder()) throw new Refused('package_dir');
  try {
    const parts: string[] = [];
    let seen = 0;
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir).sort()) {
        if ((seen += 1) > PACKAGE_ENTRY_CAP) throw new Refused('too_many_entries');
        const path = join(dir, name);
        const s = lstatSync(path);
        // Every entry, not only `.js`: a folder or a `package.json` put there re-hashes too, and is refused (`steers`).
        parts.push(`${name}:${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`);
      }
    };
    walk(join(packageDir, 'dist'));
    // D338: the theme package's `package.json` and `dist`, so a change there re-hashes too.
    if (withTheme) {
      const theme = join(packageDir, THEME_DIR);
      const json = lstatSync(join(theme, 'package.json'));
      parts.push(`theme package.json:${json.ino}:${json.size}:${json.mtimeMs}:${json.ctimeMs}:${json.mode}`);
      walk(join(theme, 'dist'));
    }
    return parts.join(',');
  } catch (error) {
    if (error instanceof Refused) throw error;
    return undefined;
  }
}

/** `sure`: a verdict on what the files hold, kept until a stat moves. A read that failed is none: it can pass at the next
 *  poll with no stat moved, so it is tried again (ship run #70). */
function verify(entry: Parsed, packageDir: string): { readonly state: HookState; readonly sure: boolean } {
  try {
    // The pin first: a package that moved is not run at all (D150), whatever else changed. A `/2` entry is checked
    // by its own pin (D338, amended): while it matches, an older install still runs it, and it is `outdated`.
    if ((entry.v2 === true ? pinOfV2(packageDir) : pinOf(packageDir)) !== entry.signature.pin) return { state: 'refused', sure: true };
    const now = signatureOf({ node: entry.node, script: entry.script, packageDir }, undefined, entry.v2 === true ? pinOfV2 : pinOf);
    if (!sameSignature(now, entry.signature)) return { state: 'drift', sure: true };
    return { state: entry.v2 === true ? 'outdated' : 'ok', sure: true };
  } catch (error) {
    return { state: error instanceof Refused ? 'drift' : 'dead', sure: error instanceof Refused && error.reason !== 'unreadable' };
  }
}

/**
 * D150 re-pin: `hooks install` over an entry of ours whose pin is not the pin now, with the version the
 * same, is refused. Something changed the hook's code without a release; re-pinning would bless it. A
 * different version, or the same pin, is an install as usual. Entries in the `/1` or `/2` format, or ones edited
 * out of shape, carry no pin to compare.
 */
export function repinRefused(settings: Json, now: Signature): boolean {
  // A `/2` pin is another digest (D338, amended): never compared with a `/3` one.
  return oursIn(settings).some((e) => e.legacy !== true && e.v2 !== true && e.node !== '' && e.signature.ver === now.ver && e.signature.pin !== now.pin);
}

/**
 * D314 (2), the re-pin `h` offers after an upgrade: the version our entries carry, when every event has one,
 * all in the `/2` format, all naming this `target` (the same `node`, the same package), and that version is
 * not `ver`. Undefined otherwise, which leaves the entries as they are: another install's entries are a move,
 * not an upgrade, and `hooks install` does that; a `/1` or `/2` entry or one edited out of shape is the watch's to
 * report. An entry hand-edited but still in shape, with a consistent version, is re-pinned when `h` is pressed,
 * as `hooks install` by hand would (review run #45, L7). Stamps are digests, unordered, so "older" can only be
 * read as "not this one": a downgrade is offered too. The same version with another pin is not due: `repinRefused`
 * refuses it (D150, D219), and the view shows it `refused`. A stamp is self-declared, so a forged one reads as
 * due: that is why the re-pin is offered, never run unasked (review run #45, A1/A2).
 */
export function upgradeDue(settings: Json, target: Pick<Target, 'script' | 'node'>, ver: string): string | undefined {
  const found = oursIn(settings);
  if (found.length < EVENTS.length) return undefined;
  const [first] = found as [Parsed, ...Parsed[]];
  const from = first.signature.ver;
  const same = found.every((e) => e.legacy !== true && e.altered !== true && e.node !== '' && e.node === target.node && e.script === target.script && e.signature.ver === from);
  return same && from !== '' && from !== ver ? from : undefined;
}

/** Our parsed entries, one per event that has one. An entry of ours that won't parse reads as drift. */
function oursIn(settings: Json): Parsed[] {
  const hooks = settings['hooks'];
  if (!isObject(hooks)) return [];
  const found: Parsed[] = [];
  for (const event of EVENTS) {
    const groups = hooks[event];
    if (!Array.isArray(groups)) continue;
    const ours = groups.filter(isOurs);
    if (ours.length === 0) continue;
    const commands = ours.flatMap((g) => ((g as Json)['hooks'] as unknown[]).filter(isObject).map((h) => h['command']));
    const only = commands.length === 1 && typeof commands[0] === 'string' ? commands[0] : undefined;
    if (only !== undefined && only.includes(LEGACY_MARK) && !only.includes(MARK) && !only.includes(MARK_V2)) {
      found.push({ legacy: true, node: '', script: '', signature: { pin: '', node: '', uid: -1, smode: -1, nmode: -1, ver: '' } });
      continue;
    }
    const parsed = only === undefined ? undefined : parseCommand(only);
    // Two groups, or a command edited out of shape: not what install wrote.
    found.push(parsed !== undefined ? { ...parsed, ...(ours.every(asWritten) ? {} : { altered: true as const }) } : { node: '', script: '', signature: { pin: '', node: '', uid: -1, smode: -1, nmode: -1, ver: '' } });
  }
  return found;
}
