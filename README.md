# @uluops/agent-pane

A pane per subagent of a Claude Code session, in the terminal: who it is, its status, tokens, what
it has read and written, and what it is doing now.

**Status: early build, the walking skeleton.** `agent-pane follow` draws one session's subagents as
rows, tiles, cards and larger panes, by how many fit, in one plain design for every agent, with only
the state coloured. A theme you put in `~/.uluops/panes/` sets an agent's title, words and glyph, not
its colours yet; `init`, `validate` and `preview` make, check and show one. `agent-pane hooks install`
adds `BLOCKED` and the session's end. Not yet: shipped themes and `--host-surface`. Not published: it will go out restricted and unlicensed until it is polished
(spec D85). Claude Code on macOS and Linux only.

## Use

```bash
agent-pane follow                      # started from inside a session: that session
                                       # anywhere else: the newest launched from this folder; says it guessed
agent-pane follow --session 56a1c0de   # one session, by id or a unique prefix
agent-pane follow --label auth-work    # the view line's name for it
agent-pane follow --plain              # plain words everywhere
agent-pane follow --no-mouse           # leave the mouse to the terminal: no wheel scrolling
NO_COLOR=1 agent-pane follow           # no colour at all
```

| Key | Does |
|---|---|
| `→` `←` | move the cursor over the panes drawn; in an open pane, go to the next agent in the list's order (needing attention first, then finished newest first), off-screen ones too |
| `⏎` | open the cursor's pane at the full width, the others as rows below it |
| `esc` | back to the grid |
| `↑` `↓`, the wheel, `PgUp` `PgDn` or space | scroll an open pane, the wheel a line per turn; `↓ 12 more` on its bottom edge says what is below |
| `q`, ctrl-c | quit |

The wheel reaches the view through mouse reporting, so a plain drag no longer selects text while it
runs: in iTerm2 hold Option to select, or run with `--no-mouse`.

```text
dd2dec1b -Users-me-project · no hooks · 0 running · 17 finished   q quit
  agent                       status  tokens  cache  findings
  o workflow-synthesis #2     ■ done  148.9k    94%  not counted
  o circumvention-forecaster  ■ done  165.9k    95%  not counted
  o docs-validator            ■ done  ~79.5k    79%  8 reported
```

Rows read as a table under a heading. Each column is as wide as its widest cell over every agent in
the view, shown or not, so the columns hold still as agents finish and scroll; a name past 32 cells
clips. A narrow terminal drops whole columns, the share first, then findings, then the total.

Each region names its glyphs on its own header line. All of them:

| Glyph | Where | Means |
|---|---|---|
| `█` `▓` `▒` `▚` | token bar | input, cache write, output, thinking; `cache read 93%` beside the total is the share of the prompt read from cache |
| `▲` `●` `○` | findings | critical or high, medium, low or info or unrated; rows run most severe first, and the header counts each severity over every finding |
| `·` `∘` `∗` `▪` `█` | a file's tape | read, search, glob, edit, write, oldest first; `⚠` is eight or more edits and writes to one file |
| `●` `◷` `■` `⏸` `◌` `✖` | state | working, in a long tool call, done, blocked, stalled, error |

It reads the session's transcripts and draws in the terminal's alternate screen; `q` or ctrl-c
gives the terminal back. The state is the one coloured thing, from a fixed table, so it reads the same
on every pane: at 16, 256 or truecolor by what `TERM` and `COLORTERM` say, and none with `NO_COLOR` or
`TERM=dumb`. Panes are rows or tiles by how many fit. A pane's size follows its width
and height, never what it says. `~` marks a total known to be short, `—` a value that isn't known: not
read yet or nothing could record it (a wait, with no hooks). Findings read `pending` until the agent's report
is read and `not counted` when it has no JSON block the pane knows, which is every built-in agent's report
(`findings pending` on a card or a row). `reported` says a count is the agent's own claim, read from its report's last JSON block once it stops; `500+` is a report cut at 500. Opening a stopped agent's pane shows its report, its Markdown tables laid out as columns that fit the pane, or as a record per row where columns would be too narrow to read; a stalled agent with no stop shows its last text, labelled `read with no stop`. `◷ in tool 3m` is a tool call open that long: with
no hooks a long build and an agent waiting on a prompt look alike. `■ done` is a clean stop;
`■ interrupted` and `■ session ended` say how one wasn't. Stdin and stdout must both be a
terminal. `⚠` on the view line is something to look at; with more than one,
the slot turns every four seconds and says which it shows, `(2/3)`. Without `⚠`, `no hooks` and
`n themes overridden` (see Themes) are information, shown only when nothing is wrong. `no hooks` means `BLOCKED` and the session's
end can't show until `agent-pane hooks install` (below). It shows
whenever no hook signature is installed, with or without a subagent: the hooks speak for the main thread too.
`hooks silent: a prompt wasn't recorded` says a person answered a prompt (a transcript result carrying
`permissionDecision.source: user_temporary`, a Yes, since the hooks were installed) and the spool holds no `PermissionRequest` at or before it, more
than 5 s ago, while the hooks read healthy. A signature proves an install, not a running hook; this is
the witness. It catches a project's `"disableAllHooks": true`, a crashed hook, a failed spool write and a
`HOME` the follower doesn't share. It shows with `⚠`, since a `BLOCKED` can be lost.
`⚠ hooks refused: code changed since install` means the package no longer matches what install pinned,
so the hooks do nothing: after an upgrade, run `agent-pane hooks install` again; otherwise find out what
changed it. `⚠ hooks changed since install` means `node`'s digest, owner or mode moved, or a file the check
reads is not a plain file. `hooks outdated: run
agent-pane hooks install` is information, not a warning: the entry is in an older format, still runs, and
is replaced by running install again. It exits 0, 2 on a refusal or a usage error, 1 on an internal failure, which it prints, and
128+n on signal n. With no `--session`, a follower that a session started itself binds to that
session, by the `CLAUDE_CODE_SESSION_ID` Claude Code sets in every process it starts. The variable
also lives on in anything that outlasts the session, such as a tmux or screen server started from
inside one, and every pane opened there later carries it. So it counts only when a `claude` process
is among the follower's ancestors, and a server that has detached isn't one. Otherwise it is ignored,
and the view line says `session env ignored`. A tmux split takes the server's environment, not the
caller's, so a split is a guess unless the server itself began inside a session, and then it is
ignored. The variable is undocumented, so a test checks it. Started anywhere else, a follower binds
to the newest session launched from this folder, which is wrong under worktrees and with two sessions
in one folder, so the view line says it guessed.

### Hooks

```bash
agent-pane hooks install     # PermissionRequest and SessionEnd, in ~/.claude/settings.json
agent-pane hooks uninstall   # removes them, and every spool
```

Two hooks, both optional: everything else comes from transcripts. They show `BLOCKED` and the
session's end, and they make `waited` mean something. Each is `async`, prints nothing, exits 0, and
appends one line to `~/.uluops/panes/data/<session>/spool.jsonl`: the hook's name, the ids, the tool
name, the agent type, `SessionEnd`'s reason, and the time. No prompt, no tool input, no path. Install
leaves every other entry in `settings.json` as it was (agent-metrics, autosave, your own), writes
through a symlinked `settings.json` and keeps its mode, and running it twice changes nothing. No
account or API key is needed. Spools untouched for seven days go when a follower starts. Panes are
for subagents, so a prompt in the main thread has none: while one stands, the view line shows
`main ⏸ BLOCKED 20s` ahead of anything else it says. It clears when the answer is read: the asking
call's line arriving (it lands a few seconds after the answer, so `BLOCKED` can stand that long), a result,
an interrupt, a new request, or the session's end. An unanswered call from an earlier message, still
running and stamped within 5 s, can clear a prompt early. Installed hooks reach sessions already running.

Claude Code runs a hook outside any sandbox, with no prompt, so install is careful about what the
entry runs. It names the `node` that ran install and this package by absolute path, so nothing on
`PATH` is consulted. It runs under `env -i`, with only `HOME`, so a project's `env` setting (a
`NODE_OPTIONS` that loads a file) never reaches the hook, and its output goes to `/dev/null`. The entry
carries a short check of its own, in `settings.json`, that hashes the package's `package.json` and every
`.js` under `dist` and runs `dist/cli.js` only when the hash is the one install recorded: a write to the
global install makes the hook do nothing, and the view says `⚠ hooks refused: code changed since install`.
A removed package does nothing too, and exits 0. It refuses unless the package is
that `node`'s own global install, by real path. So run it from a global install
(`npm install -g @uluops/agent-pane`, then `agent-pane hooks install`), not from `npx`, a linked
checkout or a project's `node_modules`. A distro's own `node` is refused too, and says why: Debian's
`/usr/bin/node` comes with an npm that installs globals under `/usr/local`, so the copy isn't that
`node`'s. Install it with the npm that came with that `node`, or use a `node` from nvm or nodejs.org.
Homebrew's `node` works: it lives in a versioned folder that `/opt/homebrew/bin/node` links to, and the
package counts as that `node`'s because the prefix's own `bin/node` leads to it. `brew upgrade node`
deletes the old folder, so after one the view shows `no hooks`: run `agent-pane hooks install` again.
It also refuses when `node` or the package sits inside a git work tree, whether or not it is the one you
run it from (judged from their real paths): a `node` inside a project is one a sandboxed Bash can rewrite.
The one exemption is nvm's own clone, a work tree whose root holds `nvm.sh`, which keeps `versions/` out
of git. The advice is to use a `node` installed outside any project. It also records a digest of `node` (about 119 MB, so checked by the view, not at every
prompt), which the view checks.
Running install again over our entry re-pins only when the package's version changed since the last pin;
the same version with different code is refused (`the hook's code changed but its version didn't`),
since re-pinning would bless whatever changed it. Under
`auto`, Claude Code may refuse to run `hooks install` for an agent, as self-modification: run it
yourself, or approve it.

**What this does not stop.** Under `auto`, Claude Code's file tools can write `settings.json` and the
global install directly, with no prompt, so an agent never needs `hooks install` to add a hook of its
own. That is the harness's permission model, and only a deny rule closes it. A measurement on Claude
Code 2.1.316 (spec PROBE-RESULTS MS-11) found that a deny rule held under `auto`: over an allow, for
a sub-agent, and through a respelled path. A rule for `Edit` also stopped the `Write` tool. For
example, in `~/.claude/settings.json`:

```json
{
  "permissions": { "deny": [
    "Edit(~/.claude/settings.json)",
    "Edit(**/.claude/settings*.json)",
    "Edit(~/.uluops/panes/**)",
    "Edit(//Users/me/.nvm/versions/node/**)"
  ] },
  "sandbox": { "allowUnsandboxedCommands": false }
}
```

Use your own home path where the example says `/Users/me`. The last path stands for your node
install's prefix, the folder that holds `bin/node` and `lib/node_modules`, so that it covers
`<prefix>/bin/node` as well as the package; it is not the output of `npm root -g`, which stops at
`lib/node_modules`. `~/.uluops/panes/**` is the spool: a line written there can forge a `BLOCKED`.
Every measurement ran with `allowUnsandboxedCommands` set to `false`; with the default, a Bash call
can ask to run outside the sandbox. Two things in this example weren't measured: the `**` form (the
spool path uses it too), and a rule kept in the user file. The measurement named each folder outright
and passed its rules by flag.

What these rules do not cover:

- An `Edit` rule doesn't cover Bash: keep the sandbox on.
- It doesn't cover a filesystem-capable MCP server, which writes through its own tools, not `Edit`.
- A project's `"disableAllHooks": true` silences the hooks, and the view still reads healthy: the
  entries are in `settings.json`, unchanged, and nothing runs them. `BLOCKED` and the session's end
  just never arrive.

```bash
agent-pane sessions                         # the newest 20
agent-pane sessions --all                   # every one
agent-pane sessions --since 3d              # every row the age column prints as 3d or less: m, h or d
agent-pane sessions --folder ~/work/app     # launched from that folder exactly; --folder . is here
```

```text
56a1c0de    3m     4  -Users-me-project
9f2b7e11    2h     0  -Users-me-other
```

One line a session, newest first: the id's first eight characters, age, agent count, and the folder
it launched from. Without `--all` it prints the newest 20 that pass the filters and says on stderr
how many older ones it left out (`31 older: --all`), so a pipe gets only the lines. `--folder`
matches the whole folder name, never part of it: a scratchpad's folder name contains your home path,
so a part match on a project's name would list every scratchpad too. The path is resolved through
links and to the case on disk, as Claude Code names the folder, and a folder since deleted still
matches. It reads `~/.claude/projects`, or `$CLAUDE_CONFIG_DIR/projects` when that is set,
and only names and file times, never a transcript's content. `--version` and `--help` do what they
say.

### Themes

A theme gives one agent its own title, epigraph, status words for `working` and `done`, captions,
and a one-cell glyph. It can't move or hide a fact, or change a state: `BLOCKED`, `STALLED` and
`ERROR` are the pane's, not the theme's. Its colours and sprite are in the file but not drawn yet. A
colour gives `truecolor` and `ansi16`; `ansi256` can be left out, and is then derived from the hex.

Put a `*.theme.json` directly in `~/.uluops/panes/` and bind it to the name Claude Code reports for
the agent:

```json
"agent": { "name": "my-reviewer" }
```

```bash
agent-pane init theme my-reviewer      # a starter for the agent my-reviewer, which loads as written
agent-pane validate ~/.uluops/panes/my-reviewer.theme.json
                                       # every problem; in a folder follow reads, what it overrides
                                       # and what overrides it; exits 0 when it loads, 2 when not
agent-pane preview ~/.uluops/panes/my-reviewer.theme.json
                                       # one frame of a sample run drawn with it; plain when piped,
                                       # and no keys offered, since none works in a printed frame
```

`init` takes lower-case letters, digits, `_` and `-`, at most 64, since the name is both the theme's
and the agent's. It writes the file 0600, makes the folder 0700 if it is missing, and never
overwrites; if the write fails, it removes the file it made. A file that isn't JSON gets one more line
from `validate`: empty, not UTF-8, or the parser's message. The package's validator is also importable, `@uluops/agent-pane/validate`, with types.

The four in the spec's `theme-0.3/` are worked examples. Themes load once, when `follow` starts. A
file is skipped, and the view line names it with the reason, when it is a symlink, isn't yours, is
over 256 KiB, isn't JSON, or fails the validator: the schema, a glyph that isn't one letter, digit or
ASCII mark other than `~`, a URL or control character anywhere, a `working` or `done` word that spells
a state (`blocked`, `error`, `interrupted`, `in tool` and the like), or colours under the contrast
floor. At most 64 files are read. A themes folder that is there but can't be listed is said on the
view line too, and `validate` exits 2 for a file in it, since nothing there loads; a missing one says
nothing. Binding by `agent.profile` waits for the shipped profile
map.

When two of your files bind the same agent name, or the same profile, the first in name order wins,
so a prefix chooses: `10-socrates.theme.json` comes before `socrates.theme.json`. Use two digits, since
`10-` sorts before `9-`. The order is by character code after Unicode normalization, never your locale,
so `B` comes before `a` and a folder sorts the same on every machine. The other file still loads, and
the view line counts it, `1 theme overridden`, without `⚠`. Your own themes come before any other
source's, whichever key binds them: a profile theme of yours beats a shipped theme for one agent of
that profile.

A pane prints a definition's version only where agent-metrics is installed and its spawn record says
the file that ran is under `~/.claude/agents`. A repo's own agent, even one named like yours, prints
none.

## Contracts

| Schema | `$id` | Describes |
|---|---|---|
| `schemas/event-0.3.schema.json` | `https://uluops.ai/schemas/agent-pane/event/0.3.json` | the normalized event stream |
| `schemas/theme-0.3.schema.json` | `https://uluops.ai/schemas/agent-pane/theme/0.3.json` | a theme (data only) |
| `schemas/layout-0.1.schema.json` | `https://uluops.ai/schemas/agent-pane/layout/0.1.json` | a layout |

All three are drafts. Themes freeze at the public release, not before (D62, D106). These files are the
only copy: the spec's prototypes read them, and an edit to a contract starts here (spec D158).

## Develop

```bash
npm ci
npm run verify   # typecheck, build, tests, then a real pack-install-run of the tarball
npm run test:mutants   # the hand mutants, on a temp copy: run when a stage changes
```

The design lives in `uluops-specifications/specs/cross-repo/drafts/agent-panes/`; build units are
spec §11.
