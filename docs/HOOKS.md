# The hooks

What `agent-pane hooks install` writes, what each hook records, what install refuses and why. The README's
[Hooks](../README.md#hooks) has the short of it.

[The two hooks](#the-two-hooks) · [What gets recorded](#what-gets-recorded) · [Ends](#when-is-a-sessions-end-recorded) ·
[BLOCKED](#when-does-a-blocked-clear) · [Entry](#what-does-the-entry-run) · [Refusals](#why-did-install-refuse) ·
[Re-pinning](#re-pinning-after-an-upgrade) · [Hardening](#hardening-optional)

## What they do

```bash
agent-pane hooks install     # PermissionRequest and SessionEnd, in ~/.claude/settings.json
                             # ($CLAUDE_CONFIG_DIR/settings.json when that is set)
```

```bash
agent-pane hooks uninstall   # removes them, every spool, and ~/.uluops/panes and ~/.uluops once empty
```

### The two hooks

Two hooks, both optional: everything else comes from transcripts.

- They show `BLOCKED` and the session's end.
- They make `waited` mean something: from the question to the asked call's result, so an approved command's own run
  time is in it.
- Each is `async`, prints nothing and exits 0.
- No account or API key is needed.

A session already running when you install gets the hooks on its next prompt, with no restart, and one running when you
uninstall stops firing them at its next (interactive sessions, measured on Claude Code 2.1.354). If one doesn't get
them, its first answered prompt shows `hooks silent`.

Under `auto`, Claude Code's permission mode that runs tools without asking, Claude Code may refuse to let an agent run
`hooks install`, as self-modification: run it yourself, or approve it.

### What gets recorded

Each hook appends one line to `~/.uluops/panes/data/<session>/spool.jsonl`: the hook's name, the ids, the tool name,
the agent type, `SessionEnd`'s reason, and the time. Nothing you type is recorded, and no tool input and no path.

### When is a session's end recorded?

The end is recorded when the session ends by `/exit`, Ctrl-C twice, Ctrl-D, its terminal closing (`SIGHUP`) or
`SIGTERM` (measured through the installed entry on Claude Code 2.1.316).

A session killed with `SIGKILL`, or one that crashes or loses power, runs no hook, so nothing records its end: the view
can't tell it from a session sitting idle. If a prompt stood when it died, its `BLOCKED` stays up, its age growing,
since nothing in the view checks that the session is still alive.

Without the hooks, a session that closes still reads `session ended: exit`, from the `cost-state` line Claude Code
writes into the transcript when its terminal closes, on `/clear` and on an in-session `/resume` (measured on 2.1.316;
it writes none while idle, on `/cost`, on `/compact` or on `kill -9`). That line carries no time, so the end is dated by
the transcript file's time, or 1 ms before the first reply of a session resumed after it. A session resumed reads ended
until that reply, or, with hooks, its first prompt.

### What does install change?

- `hooks install` leaves every other entry in `settings.json` as it was (agent-metrics, autosave, your own), though it
  writes the whole file again with two-space indents, so a file laid out another way shows as changed.
- An edit another program saves in the instant before `install`, `uninstall` or `h` replaces the file can be lost.
- It writes through a symlinked `settings.json` and keeps its mode, and running it twice changes nothing.

### When is the settings file refused?

- `install` changes nothing when `settings.json` can't be read, isn't JSON, or has a `hooks` entry in the wrong shape,
  and says which.
- `uninstall` also exits 2, removing no spools, when `settings.json` can't be read or isn't valid JSON.
- Both change nothing, the spools included, when rewriting the file would alter something else in it: a key given
  twice, a number too long or too large to keep exactly, or text that isn't UTF-8.
- Fix the file, then run the command again.

`uninstall` names what it could not delete, and exits 2.

### When is `h` offered?

With no hooks installed, the dashboard and `follow` offer them: the header or view line says
`hooks: off · h installs them`, and `h` runs the same install as `agent-pane hooks install`, with the same checks and
refusals; a refusal prints its reason once you quit.

- The offer is made only from a copy that is the running `node`'s global install. From `npx` the line says a global
  install is needed, since install refuses that copy.
- A global install that `hooks install` would refuse (group-writable, owned by another user, inside a work tree) is
  offered nothing either: the line names the refusal, and `agent-pane hooks install` prints it in full with what fixes
  it.
- Nothing is installed without the key, the key does only what the screen offers at that moment, and only a key pressed
  on its own counts: an `h` in pasted text does nothing.
- The offer never writes `settings.json` on its own, and neither does anything else in the views; nor does `sessions`.

### When are spools removed?

Spools untouched for seven days are removed by whatever reads them: by `follow` when it starts, and by the dashboard
once it has listed the sessions, then hourly. The hooks never remove one, so while no view runs the spools stay, however
old.

A reader first marks what it shows as fresh (`follow` its session, the dashboard every session it lists), so a session
open in one view is not cleared by another. A folder holding files that are not the pane's is left alone and is not a
failure. If something due could not be removed, or a session could not be marked, the view says so once on stderr when
it quits: `hook records in ~/.uluops/panes/data could not all be kept or cleared (EACCES); what was shown was not
affected`.

The age is read and then the files are removed, so a session idle for seven days that wakes in the instant between can
lose the line its hook writes then.

### What if a hook fails?

A hook that can't record a line it was due (a payload cut short, one naming no event or no valid session, a spool write
that failed) leaves a marker the view reads:

- `hook-failed` in that session's spool folder;
- `hook-failed.<session>` in `~/.uluops/panes` when that folder couldn't take it, one file per session, so its views
  still show it whatever fails after;
- `hook-failed` in `~/.uluops/panes` when the payload named no session.

The view line then says `hooks failed to record` and how long ago, so a later loss reads as a fresh one. An event the
hooks don't keep is not a failure and leaves none. The installed entry always exits 0.

The marker is written by the same hook, in the same folder, as the line it stands for, so a full disk, an unwritable
`~/.uluops`, or a hook killed mid-run loses both. Then only `hooks silent` is left, and it sees only prompts someone
answered Yes after `settings.json` last changed, since an answer before that had no hook to record it. Any edit to that
file, by you or by another tool's install, starts that window again.

Before the hook's own code runs, the entry checks the package against what install pinned. A package that fails the
check does nothing, by design (see [What does the entry run?](#what-does-the-entry-run)), and the view shows
`hooks refused` or `hooks changed`. A check that can't finish, on a passing read error say, leaves the `hook-failed` in
`~/.uluops/panes`.

### When does a BLOCKED clear?

Panes are for subagents, so a prompt in the main thread has none: while one stands, the view line shows
`main ⏸ BLOCKED 20s` ahead of anything else it says. It clears when the answer is read: a result, an interrupt, a new
request, or the session's end.

- A Yes is read from the line Claude Code 2.1.354 writes when the approved call starts, matched by tool. 2.1.316 writes
  none, so there `BLOCKED` stands until the call returns: for as long as an approved command runs.
- Neither writes that line for a subagent's call, so an agent's `BLOCKED` stands until its call returns too.
- An `AskUserQuestion` clears as soon as it is answered.
- Any result after the prompt not already matched to one is taken for its answer, so a call still running from an
  earlier message, or one made in parallel with the asking call in the same message, can clear a prompt early when it
  returns. The hook can't tell them apart: Claude Code's `PermissionRequest` payload carries no call id.
- The asking call's own line can land before the prompt shows, while it stands or only after the answer (all three have
  been measured, on Claude Code 2.1.316 and 2.1.354), so it is not read as an answer.

### What does the entry run?

Claude Code runs a hook outside any sandbox, with no prompt, so install is careful about what the entry runs:

- It names the `node` that ran install and this package by absolute path, so nothing on `PATH` is consulted.
- It runs under `env -i`, with only `HOME`, so a project's `env` setting (a `NODE_OPTIONS` that loads a file) never
  reaches the hook, and its output goes to `/dev/null`.
- The entry carries a short check of its own, in `settings.json`, that hashes the package's `package.json` and every
  `.js` under `dist`, then the same files of the theme package it depends on, read only from inside this package's own
  `node_modules`. It runs `dist/cli.js` only when the hash is the one install recorded and neither `dist` holds a folder,
  a link or a `package.json`, which could change what `node` loads without changing the hash.
- A write to the global install makes the hook do nothing, and the view says so. A removed package runs nothing too, and
  exits 0, but the check can't read it, so each event leaves the machine's `hook-failed` marker, as any failure of the
  check does (`~/.uluops/panes`, made again if it has to be). `hooks uninstall` clears it.
- It records a digest of the `node` file that ran install, checked by the view, not at every prompt. On a node built
  with a shared library, as Homebrew's is, that file is a small launcher and the library that holds the runtime isn't
  covered: the deny rule under [Hardening](#hardening-optional), written for your node's prefix (`//opt/homebrew/**` for
  Homebrew), is what protects it.

### Why did install refuse?

Install refuses, and says why, unless the package is a global install, by real path: not `npx`, a linked checkout, or a
project's `node_modules`. It need not be under `node`'s own prefix.

- A Linux distribution's npm installs under `/usr/local`, Volta gives each package a folder, and you may have moved npm's
  prefix; there the proof is the link npm makes, `bin/agent-pane` beside `lib/node_modules`, leading to this copy. So a
  copy installed with `npm install -g --prefix <folder>` passes too, outside a git work tree.
- Homebrew's `node` works: it lives in a versioned folder that `/opt/homebrew/bin/node` links to, and the package counts
  as that `node`'s because the prefix's own `bin/node` leads to it. `brew upgrade node` deletes the old folder, so after
  one the view shows `hooks: off · h installs them` until you install again.

It also refuses when `node` or the package sits inside a git work tree, judged from their real paths, whichever folder
you run it from: a `node` inside a project is one a sandboxed Bash can rewrite. Two exemptions:

- nvm's own clone, a work tree whose root holds `nvm.sh`, since it keeps `versions/` out of git.
- Homebrew's prefix on Apple Silicon, which is itself Homebrew's clone (`/opt/homebrew/.git`, holding
  `Library/Homebrew/brew.sh`) and keeps `Cellar/` and `lib/node_modules/` out of git: only when that prefix is the one
  whose `bin/node` leads to the running `node`, or whose `Cellar/` holds it, as a versioned formula's (`node@22`) is with
  no `bin/node`.

nodenv, and asdf before 0.16, are git clones too and have no exemption: use another `node` there. Neither exemption
applies to the folder you run install from: inside `~/.nvm` or `/opt/homebrew` it still refuses.

It also refuses a `node` or package that another user could change: owned by someone other than you or root, or writable
by its group or by others.

- The second is what umask 002 (common on Linux, with a group of your own) gives an npm install; the refusal prints the
  `chmod go-w` that fixes it, since installing again under the same umask writes the same modes.
- Every folder `node` is in, up to the root, is held to the same rule, with two exceptions: macOS's `admin` group may
  write to one, as Homebrew sets its own up, and one with the sticky bit passes, as `/tmp` has, since nobody can rename
  another's file there. So another admin on the same Mac can still replace Homebrew's `node`.
- The folders above the package are not checked: a package swapped in there no longer matches what install pinned, and
  the entry does not run it.

## Re-pinning after an upgrade

The README's [Upgrade](../README.md#upgrade) has the steps and what to do when the code changed in place or `node`
moved. The version includes the build: `npm run build` writes `dist/build-stamp.js`, a digest of what it built (with the
commit in front, for reading), and install pins it after the package's version (`ver=0.1.0+b72fa08.98c3ff43ff50` in
`settings.json`). A new build is therefore a new version, and `agent-pane hooks install` re-pins it, keeping the spools;
so does `h`. Code changed in place keeps the old stamp and is refused. Re-pinning by hand through `hooks uninstall`
removes every spool, so the views forget the prompts and session ends recorded until then.

Running install again over our entry re-pins only when the package's version changed since the last pin. The same
version with different code is refused, since re-pinning would bless whatever changed it. `h` in the dashboard and
`follow` re-pins on the same terms, when you press it, and only entries that name this same install.

The version it compares is the package's own claim, so a writer who can change the package can also write a new build
stamp and get the offer; the offer is what keeps you between that writer and a re-pin, so press it only after an upgrade
you made. Two limits remain:

- An edit made after a real upgrade and before you press `h` rides that upgrade's offer, and nothing here can tell it
  apart; `hooks install` by hand has the same gap.
- `h` is read as a key only when it arrives alone, which stops a paste, but not something that can type into your
  terminal (`tmux send-keys`, say), which could run `hooks install` itself.

## Hardening (optional)

Nothing here is needed to use agent-pane. It is for anyone who runs Claude Code under `auto`, where
Claude Code's file tools can write `settings.json` and the global install directly, with no prompt.
An agent then never needs `hooks install` to add a hook of its own. That is the harness's permission
model, and only a deny rule closes it. Measured on Claude Code 2.1.316, a deny rule
held under `auto`: over an allow, for a subagent, and through a respelled path. A rule for `Edit`
also stopped the `Write` tool. The rules below, kept in the user file, held against the `Write` tool on
2.1.354, the `**` forms in a project no rule names included. For example, in `~/.claude/settings.json`:

```json
{
  "permissions": { "deny": [
    "Edit(~/.claude/settings.json)",
    "Edit(**/.claude/settings*.json)",
    "Edit(~/.uluops/panes/**)",
    "Edit(//Users/me/.nvm/versions/node/**)"
  ] },
  "sandbox": { "enabled": true, "allowUnsandboxedCommands": false }
}
```

- In a permission rule, `~/` starts at your home and `//` at the filesystem root, so
  `//Users/me/...` is the absolute path `/Users/me/...`. Use your own home path there.
- The last path stands for your node install's prefix, the folder that holds `bin/node` and
  `lib/node_modules`, so that it covers `<prefix>/bin/node` as well as the package. It is not the
  output of `npm root -g`, which stops at `lib/node_modules`.
- `~/.uluops/panes/**` holds the spools: a line written there can forge a `BLOCKED`. Your themes are there too, so with
  this rule Claude Code can't edit them for you.
- `**/.claude/settings*.json` covers every project's `settings.json` and `settings.local.json`. With
  it, Claude Code can't edit those files for you even when you ask (to add a permission, say): you
  edit them yourself.
- Both `sandbox` settings matter. A rule stops a Bash command that names a denied path, but not a script
  that builds the path itself: with the sandbox off, such a script wrote every target here. With both set,
  the sandbox refused it the spool, the node prefix and the project's own `settings.local.json`. With
  `allowUnsandboxedCommands` left at its default, a Bash call that asked to run outside the sandbox did, and
  under `auto` with Bash allowed it wrote them all with no prompt (measured on 2.1.354).

What these rules do not cover:

- A script run by Bash can still write another project's `.claude/settings*.json`, if that folder is one the
  session may write (`--add-dir`, say): the sandbox didn't hold the `**` rule there (measured on 2.1.354).
- It doesn't cover a filesystem-capable MCP server, which writes through its own tools, not `Edit`.
- A project's `"disableAllHooks": true` silences the hooks. The entries are in `settings.json`,
  unchanged, and nothing runs them, so `BLOCKED` and the session's end never arrive; the view says
  `hooks silent` after the first prompt it should have seen. Hooks turned off by your organization's managed
  settings aren't read either.
