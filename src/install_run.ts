// `hooks install`'s checks and write, and what a view's `h` can do with them (spec §5.2, D314). Out of `cli.ts`
// so tests can hold them (review run #45, M1): the CLI wires them to this process's paths, a test to a
// fixture's. The texts moved here unchanged, so `hooks install` prints what it printed before.
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import * as install from './install.js';
import type { OwnerMember, OwnerRefusal, ProvenanceRefusal } from './install.js';
import { clean } from './sanitize.js';
import type { HookOffer } from './tty.js';

const NODE_NOT_STANDARD = 'this node is not in a standard install; use one from nvm, nodejs.org or Homebrew, then install agent-pane with its npm';

/** Fixed text. Paths aren't echoed for a refusal: the one that failed may hold anything. One is, cleaned: `node`'s or a
 *  folder's above it, which the text can't name for the person otherwise (`notInstalled`, ship run #76). */
export const NOT_INSTALLED: Readonly<Record<Exclude<ProvenanceRefusal, OwnerRefusal>, string>> = {
  node_unresolved: NODE_NOT_STANDARD,
  node_layout: NODE_NOT_STANDARD,
  not_global: "this copy is not the running node's own global install; install the package with that node's npm (npm install -g), then run that copy",
  prefix_mismatch:
    "this copy is in a global folder, but the agent-pane command beside that folder is missing or runs another copy; install the package again with npm install -g, then run agent-pane hooks install",
  cwd_gone: 'the folder you are running this from has been deleted; run it again from another folder, such as your home folder',
  cwd_work_tree: 'the node or package to install sits inside the git work tree you are running this from; run it again from a folder outside that tree, such as your home folder',
  in_work_tree: 'the node or package to install sits inside a git work tree; use a node installed outside any project (nvm, nodejs.org, Homebrew)',
  unsafe_path: 'the install path has a character that is not safe in a hook command; install under a path of letters, digits, spaces and . _ - / @ + , : = ~',
};

/**
 * Fixed text (D295), one per refusal and per thing that failed, since each is fixed differently. The
 * commands compute the path themselves, so none is echoed (D148). A group-writable install is the usual
 * result of umask 002 (Linux user-private groups), where installing again writes the same modes, so that
 * text says `chmod`, not reinstall (review run #44: the old single text sent the person round that loop). It asks
 * first whether they made it so: another account in the group could have written it (review run #57, A3).
 */
export const OWNER_REFUSED: Readonly<Record<OwnerRefusal, Readonly<Record<OwnerMember, string>>>> = {
  foreign_owner: {
    node: 'node, or a folder it is in, is owned by another user, neither you nor root; use a node installed by you or by root (nvm, nodejs.org, Homebrew)',
    package: 'this package is owned by another user, neither you nor root; install it again with npm install -g, as yourself or as root',
  },
  shared_writable: {
    node: 'node, or a folder it is in, can be written by its group or by others (usual under umask 002); if you installed it that way, run n="$(realpath "$(command -v node)")"; chmod go-w "$n" "$(dirname "$n")", or on the path refused if it is above those, then install the hooks again',
    package:
      'this package can be written by its group or by others (usual under umask 002); if you installed it that way, run chmod -R go-w "$(npm root -g)/@uluops/agent-pane", then install the hooks again',
  },
};

export function notInstalled(refused: { readonly refusal: ProvenanceRefusal; readonly member?: OwnerMember; readonly at?: string }): string {
  const { refusal, at } = refused;
  if (refusal !== 'foreign_owner' && refusal !== 'shared_writable') return NOT_INSTALLED[refusal];
  const text = OWNER_REFUSED[refusal][refused.member ?? 'package'];
  return refused.member === 'node' && at !== undefined ? `${text} (refused: ${clean(at)})` : text;
}

/** Fixed text (D150): the entry's pin differs and its version doesn't, so something changed the code without a release. */
// Ship run #27 (anxiety F1): this said "reinstall the package", which cannot help after a new build of
// the same version, and every pre-release build is 0.0.0; it then sent every new build through uninstall,
// which deletes every spool. D219 (Alex 2026-12-06, option A): a build's stamp is part of the version, so a
// new build re-pins with no refusal, and what is left here is code changed under an unchanged stamp.
export const REPIN_REFUSED =
  "the installed code was changed after hooks were installed, and it is not a new version. If you didn't change it, reinstall: npm install -g @uluops/agent-pane. If you did, run agent-pane hooks uninstall (this also deletes recorded hook data), then agent-pane hooks install";

/** Signing refused what the package folder holds (`Refused`): a file our build never writes, or one missing its shape. The
 *  code alone printed as `internal error` (ship run #69). */
export const PACKAGE_REFUSED =
  "this copy's files are not as they were published: something in it was added, or can't be read. Install the package again with npm install -g @uluops/agent-pane, then run agent-pane hooks install";

export const SETTINGS_REFUSED = {
  unparseable: "Claude Code's settings.json is not valid JSON; nothing was changed. Fix the file, then try again",
  not_utf8: "Claude Code's settings.json is not UTF-8 text; nothing was changed. Save it as UTF-8, then try again",
  empty: "Claude Code's settings.json is empty; nothing was changed. Put {} in it, then try again",
  not_object: "Claude Code's settings.json is not a JSON object; nothing was changed. It should hold { … }; fix it, then try again",
  unreadable: "Claude Code's settings.json cannot be read; nothing was changed. Check that it is a file you can read, then try again",
  dangling_link: "Claude Code's settings.json is a link to a missing file; nothing was changed. Fix or remove the link, then try again",
  hooks_shape: "Claude Code's settings.json has a hooks entry in the wrong shape; nothing was changed. Fix it, then try again",
} as const;

/** Claude Code has never run here, so there is no folder to write to (PC-5): the I/O text named neither the cause nor the fix. */
export const NO_SETTINGS_FOLDER = 'hooks not installed: Claude Code has no settings folder yet; run claude once, then try again';
/** The same for a view's line, where `h` is the way to try again. */
export const NO_SETTINGS_FOLDER_LINE = 'hooks not installed: run claude once, then press h again';

export const SETTINGS_CHANGED = 'settings.json changed while this ran, so nothing was written; run it again';

/** Rewriting the file would change a value that is none of ours (`survives`). */
export const SETTINGS_LOSSY =
  "Claude Code's settings.json has a repeated key, or a number too long or too large to rewrite exactly; nothing was changed. Fix it, then try again";

/** Where an install runs from and writes to: the running `node`, this package, the working folder, `settings.json`. */
export interface Where {
  readonly execPath: string;
  readonly packageDir: string;
  /** Undefined when it has been deleted (`workingFolder`). */
  readonly cwd: string | undefined;
  readonly settings: string;
}

/** What an install did: written or already there, with the script it points at; or why not, as `hooks install` prints it. */
export type Installed = { readonly ok: true; readonly written: boolean; readonly script: string; readonly disabled: boolean } | { readonly ok: false; readonly text: string; readonly line?: string };

/**
 * `hooks install`'s checks and write, once, for the command and for the views' `h` (D314): the same
 * provenance, owner guard, D150 re-pin refusal and conflict check, whoever asks. Sync, so a key can run it.
 * Signing hashes `node`, and the view reads its hook state again afterwards, which hashes it a second time:
 * the view stops for both, about two seconds on a 119 MB static node (review run #45, L3). A thrown I/O
 * error is the caller's: the command and the views word it each their own way.
 */
export function installHooks(where: Where): Installed {
  const checked = install.provenance(where.execPath, where.packageDir, where.cwd);
  if (!checked.ok) return { ok: false, text: `not installed: ${notInstalled(checked)}` };
  // Before signing, which is the slow part. A missing folder only: one that is there and can't be written stays an I/O error.
  if (!existsSync(dirname(where.settings))) return { ok: false, text: NO_SETTINGS_FOLDER, line: NO_SETTINGS_FOLDER_LINE };
  // Signing hashes `node` (up to ~119 MB on a static node), so settings are read after it: an edit made meanwhile is read,
  // not overwritten. What is left is the gap writeSettings re-checks. The guard re-applies D295 to each
  // file through the fd it hashes, so a file swapped in after `provenance` can't be pinned (run #44, M1).
  let signature: install.Signature;
  try {
    signature = install.signatureOf(checked.target, install.ownerGuard);
  } catch (error) {
    if (error instanceof install.OwnerRefused) return { ok: false, text: `not installed: ${notInstalled(error)}` };
    // ENOENT: a file of the package went after `provenance` saw it, or was never there. The same fix.
    if (error instanceof install.Refused || (error as NodeJS.ErrnoException).code === 'ENOENT') return { ok: false, text: `not installed: ${PACKAGE_REFUSED}` };
    throw error;
  }
  const command = install.commandOf(checked.target, signature);
  const read = install.readSettings(where.settings);
  if (!read.ok) return { ok: false, text: SETTINGS_REFUSED[read.reason] };
  if (install.hooksMisshapen(read.value)) return { ok: false, text: SETTINGS_REFUSED.hooks_shape };
  if (install.repinRefused(read.value, signature)) return { ok: false, text: `not installed: ${REPIN_REFUSED}` };
  const change = install.writeSettings(read, install.withOurs(read.value, command));
  if (change === 'conflict') return { ok: false, text: SETTINGS_CHANGED };
  if (change === 'lossy') return { ok: false, text: SETTINGS_LOSSY };
  return { ok: true, written: change === 'written', script: checked.target.script, disabled: install.hooksDisabled(read.value) };
}

/**
 * Short words for a refusal, for the view line: what is wrong with this copy, never a path. `hooks install`
 * prints the full text, with what fixes it.
 */
export function refusalWords(refused: { readonly refusal: install.ProvenanceRefusal; readonly member?: install.OwnerMember }): string {
  const what = refused.member === 'node' ? 'node' : 'package';
  switch (refused.refusal) {
    case 'shared_writable':
      return `${what} writable by its group or others`;
    case 'foreign_owner':
      return `${what} owned by another user`;
    case 'cwd_gone':
      return 'the folder this was started from is deleted';
    case 'cwd_work_tree':
      return 'this was started inside its git work tree';
    case 'in_work_tree':
      return 'installed inside a git work tree';
    case 'unsafe_path':
      return 'install path not safe to run';
    case 'node_unresolved':
    case 'node_layout':
      return 'node not where install expects it';
    case 'not_global':
    case 'prefix_mismatch':
      return 'not a global install';
  }
}

/**
 * What `h` can do from this copy (D314), decided at start from provenance alone, which stats and signs nothing,
 * so a view starts as fast as before. `h` is offered only where `hooks install` would accept this copy (Alex
 * 2026-12-12, review run #46 A1):
 * - `ready`: `h` installs, and re-pins entries this same install wrote at another version when `upgrade` names one.
 * - `global`: `not_global` and `prefix_mismatch`, the copies a global install would fix (an `npx` cache, a linked
 *   checkout): no offer, and the line says what is needed.
 * - `refused`: any other provenance refusal (group-writable under umask 002, another owner, a work tree): no
 *   offer, and the line names the refusal in place of `code changed`, which is not why. Offering `h` here, and
 *   printing the `chmod` fix when it was refused, invited a person to pin what another account in their group
 *   had edited: the write D295 exists to refuse, framed as an upgrade.
 *
 * The re-pin is offered, never done unasked (Alex 2026-12-12, review run #45 A1/A2): a build stamp is
 * self-declared, so anyone who can write the package can make tampered code look like an upgrade, and an
 * automatic re-pin turned D150's `refused`, the person's one sign of that, into `ok` behind the view.
 */
export function hookOffer(where: Where): HookOffer {
  const checked = install.provenance(where.execPath, where.packageDir, where.cwd);
  if (!checked.ok) {
    if (checked.refusal === 'not_global' || checked.refusal === 'prefix_mismatch') return { kind: 'global' };
    return { kind: 'refused', reason: refusalWords(checked) };
  }
  const target = checked.target;
  return {
    kind: 'ready',
    install: () => installHooks(where),
    // Reads settings and package.json only. Anything unreadable is no upgrade: the view keeps `refused`, and
    // `hooks install` says what it can't read (review run #45, L1: no line printed on every run).
    upgrade: () => {
      try {
        const read = install.readSettings(where.settings);
        return read.ok ? install.upgradeDue(read.value, target, install.versionOf(where.packageDir)) : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
