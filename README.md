# @uluops/agent-pane: a dashboard of your Claude Code sessions, and a pane per subagent

A terminal dashboard for Claude Code. It lists your recent sessions, the ones waiting on you at the top, and shows
each session's subagents, one pane per agent: who it is, its status, tokens, what it has read and written, and what it
is doing now. It is also a Claude Code plugin, whose `/agent-pane` draws the same panes beside the chat. A theme gives
any agent its own look.

## Quickstart

Needs macOS or Linux, Node 22 or later, and an npm login that can read `@uluops` (see [Requirements](#requirements)).

```bash
npm install -g @uluops/agent-pane
agent-pane                          # your recent sessions; ⏎ enters one, esc comes back, q quits
```

Run it in a second terminal beside a Claude Code session that starts subagents. To look without installing:
`npx @uluops/agent-pane`. `h` installs the hooks that show when Claude is asking you something ([Hooks](#hooks)).

## Requirements

- **Claude Code, on macOS or Linux only.**
- **Node 22 or later**, for the terminal side. An older Node is refused by name, except for `--help`, `--version` and
  `hooks uninstall`. A `node` from nvm, fnm, mise, asdf (0.18), Volta, nodejs.org, Homebrew or a Linux distribution
  works if it is 22 or later (Debian 13's is 20).
- **An npm login that can read the `@uluops` scope.** The package is restricted to the `uluops` npm organization;
  without such a login npm answers 404, as if the package did not exist. Its one dependency,
  `@uluops/agent-pane-theme`, is public and needs no login.
- **For the plugin:** read access to the private GitHub repository `Uluops/-uluops-agent-pane`, and a git credential
  for github.com already on the machine (an SSH key, or `gh auth login` then `gh auth setup-git`). The install never
  asks for one. The plugin needs neither Node nor the npm package: it carries its own copy of the core.

## Install

### In a terminal

```bash
npm login                                  # once; `npm whoami` says who you are
npm install -g @uluops/agent-pane
agent-pane --version
```

Install it globally: `hooks install` refuses any other copy ([Hooks](#hooks)). If your global folder needs `sudo` to
write to (a Linux distribution's own `node`, often), root may not see your login: run `sudo npm login` first, or point
npm at a folder you own (`npm config set prefix ~/.local`).

The docs ship in the package. The repository is private, so the `docs/` links on the npm page do not open; after a
global install the files are in `$(npm root -g)/@uluops/agent-pane/docs/`.

To run a build of the repository instead, with no npm login, install its tarball as
[DEVELOP.md](DEVELOP.md#install-a-build) says. `npm link` and `npm install -g .` won't do: both leave a link to the
checkout, which `hooks install` refuses.

### In a Claude Code session

The plugin installs from the marketplace this repository holds, not from npm; it needs the GitHub access above. Type
the first line at the prompt of a terminal session, or run the second in a shell:

```text
/plugin install agent-pane --marketplace Uluops/-uluops-agent-pane
claude plugin install agent-pane --marketplace Uluops/-uluops-agent-pane
```

Answer `y` to add the marketplace (it is named `uluops-agent-pane`, so `/plugin` lists the plugin as
`agent-pane@uluops-agent-pane`), then pick a scope (user, the first, loads it in every session). Then
`/agent-pane` opens the pane. In the desktop app, where `/plugin` does not run: + next to the prompt box, Plugins, Add
marketplace with `Uluops/-uluops-agent-pane`, then Add plugin. A plugin installed from a terminal at user scope loads
in the desktop app's sessions too.

Click the pane, or press ctrl+x tab, to give it the keyboard. Escape gives it back to the prompt.

| Key | Does | In the terminal |
|---|---|---|
| `n` / `p` | next / previous agent | `→` / `←` |
| `o` | open the agent under the cursor | `⏎` |
| `c` | close the open agent | `esc` |
| `k` | show the grid's key, when strips are drawn | `?` |
| `↑` `↓` PgUp PgDn, wheel | scroll the open agent | the same |

The keys are also buttons on the pane's last row, which Tab and Enter reach.

`⏸` shows when one of the session's agents is waiting on your answer: the plugin sees that through a
`PermissionRequest` hook of its own, so there are no `settings.json` hooks to install. The main thread's own prompts
are not drawn here. The plugin writes no files, so the terminal dashboard and `follow` can't see its prompts: for `⏸`
there, install the [hooks](#hooks). While an agent runs it draws again every 10 seconds, and at every event. A
transcript over 4 MiB is not read here (`agent-pane` in a terminal reads it), nor are your own themes yet.

**Update and remove.** `claude plugin marketplace update uluops-agent-pane`, then
`claude plugin update agent-pane@uluops-agent-pane`, then restart the session. Remove the plugin with
`claude plugin uninstall agent-pane`, and the marketplace with `claude plugin marketplace remove uluops-agent-pane`.

The plugin's version is the package's with a hash of the plugin's files after it (for example `0.1.0-8e8c8aad`), so
`/plugin` names the build you run, and any change to the plugin is a new version that `claude plugin update` picks up.
The plugin and the npm package are installed and updated apart, so the two can run different builds of the core.

### Upgrade

```bash
npm install -g @uluops/agent-pane@latest
```

Then, in the dashboard or `follow`, press `h` when the screen says `if you just upgraded, h re-pins hooks`. The hooks
do nothing until then: an entry pins the code it was installed with. `h` re-pins through the same checks as
`agent-pane hooks install`. Press it only after an upgrade you made: the version is the package's own claim, so code
changed by anyone who can write the package, with a new build stamp beside it, gets the same offer. If you did not
just upgrade, find out what changed.

- **Under umask 002**, install with `umask 022` first. A group-writable copy is refused (`hooks refused: package
  writable by its group or others`). Before running the `chmod` that `hooks install` prints, check that you made it
  so: another account in your group could have written it.
- **After `brew upgrade node`**, or removing the nvm version the hooks were installed with, the view shows
  `hooks: off · h installs them`: press `h`, or run `agent-pane hooks install`.
- **Code changed in place** at the same version is refused (`hooks refused`, no offer). Look at what changed it. To
  pin it anyway, run `agent-pane hooks uninstall`, then `hooks install`; the first also removes every spool (the
  transcripts, and so the panes, are untouched).

Only entries this same install wrote are offered a re-pin, and `npm install` never re-pins. How a build is versioned
is in [docs/HOOKS.md](docs/HOOKS.md#re-pinning-after-an-upgrade).

### Uninstall

```bash
agent-pane hooks uninstall             # first, whether or not you installed the hooks
npm uninstall -g @uluops/agent-pane
```

The first removes the hook entries, every spool, and `~/.uluops/panes` if that leaves it empty; a theme you put there
stays. It cleans one `settings.json` and names it: if you also installed hooks with another `CLAUDE_CONFIG_DIR`, run
it again with that set.

In the other order the entries and the spools stay. The entries run nothing and exit 0, but each permission prompt and
session end then leaves a `hook-failed` marker in `~/.uluops/panes`, making the folder again if it has to;
`npx @uluops/agent-pane hooks uninstall` removes all three. The plugin is removed on its own
([In a Claude Code session](#in-a-claude-code-session)).

## First run

1. Start a Claude Code session and give it something that runs subagents.
2. In a second terminal, run `agent-pane`. The session is on the list, near the top while it is new; `↑` `↓` move to
   it and `⏎` enters it.
3. A pane appears for each subagent as it starts. `→` `←` move, `⏎` opens one, `esc` goes back, and `esc` again
   returns to the list. `q` quits.

The dashboard and `follow` read the sessions' transcripts and need nothing else; the [hooks](#hooks) are optional.

## The dashboard

`agent-pane` lists the sessions whose age reads 1h or less; `--since 3d` widens the window.

```text
 AGENT PANE · last 1h · ⚠ 1 asking · 40s · 2 your turn  ⏸››◌●●–   ⏎ ? q    08:54
 WAITING ON YOU ────────────────────────────────────────────────────────────────
▸ ⏸ 8c1f0a2e Dashboard spec review  main ⏸ BLOCKED 40s   3 running
             main asks · Dieter Rams +2 working
  › 2b77e910 Fix the label floor    › your turn 4m       0 running
             3 back, 31 reported · last: docs-validator, 13 reported
  › 5d0c3b41 C-9 lab probe          › your turn 11m      0 running
             1 back, not counted · last: general-purpose
 EVERYTHING ELSE ───────────────────────────────────────────────────────────────
  ◌ 91aa07c2 Ecosystem calibration  ◌ 1 stalled 14m      1 running   14m
  ● 87725eec -Users-aself-uluops    Dieter Rams working  1 running    0m
  ● e4d29b10 …uops-specifications   Explore +1 working   2 running    0m
             3 headless                                  0 running   31m
             + 2 ended                                   0 running   48m
```

One row a session. `WAITING ON YOU` holds the sessions asking and those whose turn it is; `EVERYTHING ELSE` the rest,
ended sessions folded into one line at its foot. `⏎` enters a session: the grid `follow` draws, with its keys and view
line. Entering changes what agent-pane shows, never what the session does.

| Key | Does |
|---|---|
| `↑` `↓`, the wheel | move the cursor over sessions, the headless row and the ended fold |
| `⏎` | enter the session; on the headless row or the fold, open or shut it |
| `esc` | inside a session, with no pane or key open: back to the list |
| `?` | what every mark and word on the list means; the next key but `h` puts it away, and `q` still quits |
| `h` | while `hooks: off · h installs them`, `if you just upgraded, h re-pins hooks`, or an empty list's `h installs the hooks …` is on screen: do what it says. Otherwise nothing |
| `q`, ctrl-c | quit |

A session quiet for longer than the window is not listed, and may be waiting for your next message. Where the list
can't be sure nothing waits (hooks off, sessions not read yet), its rule says why instead of `nothing waiting`. Marks
read silence and the transcript, so a killed session or a Desktop session can read wrong:
[docs/PANES.md](docs/PANES.md#the-dashboards-list) has each case, and what a row, the header and the window hold.

## Follow one session

```bash
agent-pane follow                      # from inside a session: that one; elsewhere the newest from this folder
agent-pane follow --session 56a1c0de   # one session, by id or a unique prefix of 8+ characters
agent-pane follow --label auth-work    # the view line's name for it
agent-pane follow --plain              # plain words everywhere; colour stays (NO_COLOR=1 turns it off)
agent-pane follow --no-mouse           # leave the mouse to the terminal: no wheel scrolling
```

| Key | Does |
|---|---|
| `→` `←` | move the cursor over the panes drawn; in an open pane, go to the next agent in the list's order (needing attention first, then finished newest first), off-screen ones too |
| `⏎` | open the cursor's pane at the full width, the others as rows below it |
| `esc` | back to the grid |
| `↑` `↓`, the wheel, `PgUp` `PgDn` or space | scroll an open pane, the wheel a line per turn; `↓ 12 more` on its bottom edge says what is below |
| `?` | show the strips' key over the grid's top row, where no row is free for it; any other key but `h` puts it away |
| `h` | while `hooks: off · h installs them` or `if you just upgraded, h re-pins hooks` is on the view line: do what it says. Otherwise nothing |
| `q`, ctrl-c | quit |

It draws in the terminal's alternate screen, and `q` or ctrl-c gives the terminal back. The wheel reaches the view
through mouse reporting, so a plain drag no longer selects text while it runs: in iTerm2 hold Option to select, or run
with `--no-mouse`.

Each agent is a pane, drawn at the largest of five sizes at which all of them fit: rows, tiles, cards, `standard`
panes, or `focus` panes. Finished agents drop to rows below when that gives the live ones a larger size, and an open
pane is always `focus`. The last line is the view line: `⚠` marks something to look at, and `main ⏸ BLOCKED 20s` is a
prompt in the main thread, which has no pane. [docs/PANES.md](docs/PANES.md#the-view-line) lists every notice and what
to do about it, and [Which session](docs/PANES.md#which-session) says how `follow` picks a session when you don't name
one.

## What the marks mean

Each region of a pane names its glyphs on its own header line. All of them:

| Glyph | Where | Means |
|---|---|---|
| `●` `◷` `■` `⏸` `◌` `✖` | state | working, in a long tool call, done, blocked, stalled, error |
| `█` `▓` `▒` `▚` | token bar | input, cache write, output, thinking; `cache read 93%` beside the total is the share of the prompt read from cache |
| `▲` `●` `○` | findings | critical or high, medium, low or info or unrated; rows run most severe first, and the header counts each severity over every finding |
| `·` `∘` `✻` `▪` `█` | a file's tape | read, search, glob, edit, write, oldest first; `⚠` is eight or more edits and writes to one file |
| `›` | an open pane | what the agent is doing now; on the dashboard's list the same mark is a session at your turn |
| `R` `W` `B` `M` `A` `O` | recorder, `tools` | a call of this class started here: read, write, bash, MCP, agent, the rest; a cell shows the highest of them, write first |
| `▬` | recorder, `tools` | a call was open here; one still open runs to `now`, or to the stop |
| `▲` `●` `○` `■` | recorder, `tools` | the worst finding, once the agent has stopped and its findings are read, then `■`, the stop |
| `·` `∘` `✻` `▪` `█` | recorder, `texts` | the tape's marks, the highest op in the cell |
| `▁`…`▇` | recorder, `spend` | tokens spent in the cell, per second of it; the key's rate (`▇ 9.8k/s`) is the full height |
| `⋯` | recorder, `spend` | the open pane only: a request is open and no call is |
| `⏸` `═` `┄` `≈` | recorder, `waits` | a block starts here; held until an answer was recorded; until the next sign of life; still held. `no hooks` when nothing could record one |
| `~` | any value | approximate: records were skipped, a counter was approximated, or a wait's end was inferred. Not a floor |
| `—` | any value | not known: not read yet, or nothing could record it |

On the dashboard's list a row's first cell is its mark:

| Mark | The session |
|---|---|
| `⏸` | is asking: a permission prompt or question stands, in the main thread or an agent (needs the [hooks](#hooks)) |
| `›` | is your turn: the main thread finished its turn with nothing left running, and waits for your prompt |
| `◌` | has an agent quiet 10 minutes. Marked, not counted |
| `●` | is at work: written in the last 10 minutes, and none of the above |
| blank | is open (quieter than that, not ended) or ended |

Findings read `pending` until the report is read, then `n reported` (the agent's own count) or `not counted` (no
JSON block agent-pane knows, as in every built-in agent's report). A verdict says where it was found, `(handback)`,
`(final text)` or `(transcript tail)`; the text is the agent's, and agent-pane does not vouch for it.

[docs/PANES.md](docs/PANES.md) has the rest: the open pane's header and sprite, what a narrow pane drops and in what
order, the recorder, cards and strips, where each colour comes from, and the rule by which findings are counted.

## Themes

A theme gives one agent its own title, epigraph, status words for `working` and `done`, captions, closing line,
colours, emblem and one-cell glyph. It can't move or hide a fact, or change a state: `BLOCKED`, `STALLED` and `ERROR`
are the pane's. The package ships 57 themes, 32 bound to a family of agents (every `socrates-…`) and 25 by name; an
agent no theme binds draws grey borders.

Put a `*.theme.json` directly in `~/.uluops/panes/`, bound to the name Claude Code reports for the agent:

```bash
agent-pane init theme my-reviewer      # a starter for the agent my-reviewer, which loads as written
agent-pane validate ~/.uluops/panes/my-reviewer.theme.json     # exits 0 when it loads, 2 when not
agent-pane preview ~/.uluops/panes/my-reviewer.theme.json      # one frame of a sample run drawn with it
```

Yours come before the shipped ones. Themes load when the dashboard or `follow` starts: restart it to see a change. A
file that does not load is named on the view line. A field that would read as one of the pane's own facts (a number
in a caption, `done` as a working word) is dropped, and the rest of the theme loads. The theme format, 0.3, is a draft
until the public release: a later 0.x may change it, and `validate` says so if a theme stops loading.

[docs/THEMES.md](docs/THEMES.md) has every field a theme can set with a whole example, icons, which colours are drawn
where, the words a theme may not use, which file wins when two bind one agent, and checking a theme from your own code.

## Hooks

```bash
agent-pane hooks install     # PermissionRequest and SessionEnd, in ~/.claude/settings.json
                             # ($CLAUDE_CONFIG_DIR/settings.json when that is set)
agent-pane hooks uninstall   # removes them, every spool, and ~/.uluops/panes once empty
```

Two hooks, both optional: everything else comes from transcripts. They show `⏸ BLOCKED` when Claude asks you something,
in the main thread (`main ⏸ BLOCKED` on the view line) or an agent, and they record the session's end. Under `auto`
fewer tool calls ask, but questions and some permission prompts still do. Without the hooks most sessions still read
`session ended: exit`, from a line Claude Code writes to the transcript. With or without them, a session killed with
`SIGKILL`, or one that crashes, records no end: it can't be told from one sitting idle. `h` in the dashboard or
`follow` runs the same install; nothing is installed without the key.

- **What they record.** Each appends one line to `~/.uluops/panes/data/<session>/spool.jsonl`: the hook's name, the
  ids, the tool name, the agent type, the reason a session ended, and the time. Nothing you type is recorded, and no
  tool input and no path. No account or API key is needed.
- **What removes a spool.** A spool untouched for seven days is removed when a view runs: by `follow` when it starts,
  and by the dashboard once it has listed the sessions, then hourly. The hooks never remove one, so with no view
  running the spools stay. `hooks uninstall` removes them all.
- **What install changes.** Two entries in `settings.json`; every other entry stays as it was, though the file is
  written again with two-space indents. It changes nothing when it can't read the file or would alter something else
  in it, and says why.
- **Only a global install.** Install refuses `npx`, a linked checkout, a project's `node_modules`, anything inside a
  git work tree, and a `node` or package another user could change. It prints what is wrong and what fixes it.
- **They run only the code install pinned.** A changed package does nothing until you pin it again
  ([Upgrade](#upgrade)), and the view says `hooks refused` or `hooks changed`.

[docs/HOOKS.md](docs/HOOKS.md) has the rest: every case an end is or isn't recorded, what a failed hook leaves behind,
each thing install checks, the limits of the pin, and the optional
[hardening](docs/HOOKS.md#hardening-optional): under `auto`, Claude Code's own file tools can write `settings.json` and
the global install with no prompt, and only a deny rule closes that.

## Commands

`agent-pane --help` prints:

```text
Usage: agent-pane [--since <age>] [--plain] [--no-mouse]
                              the dashboard: sessions whose age reads 1h or less, or --since
                              in the age column's units (30m, 2h, 3d); ⏎ enters one, esc comes
                              back, q quits; --plain and --no-mouse as for follow
       agent-pane follow [--session <id>] [--label <name>] [--plain] [--no-mouse]
                              a pane per subagent of one session; q quits; the wheel scrolls
                              an open pane, and --no-mouse leaves the mouse to the terminal;
                              --plain is plain words, and NO_COLOR=1 turns colour off
       agent-pane sessions [--since <age>] [--folder <path>] [--all]
                              list sessions, newest first: id, age, agents, folder; the newest
                              20 unless --all; --since 3d is the age column's units (m, h, d);
                              --folder . is sessions launched from this folder
       agent-pane hooks install|uninstall
                              add or remove the two hooks that show BLOCKED and the session's end
       agent-pane init theme <name>
                              write a starter theme for the agent <name> into ~/.uluops/panes/
       agent-pane validate <file>
                              check a theme; in a themes folder, name what it overrides
                              exits 0 when it loads, 2 when it doesn't
       agent-pane preview <file>
                              print one frame of a sample run drawn with the theme
       agent-pane -V, --version
       agent-pane -h, --help        also after any command, or among the flags
The dashboard and follow draw to a terminal. They exit 0, 2 on a refusal, 1 on an internal
failure, 128+n on signal n.
```

Off a terminal, `agent-pane` with no arguments prints this and exits 0. With its own flags it is refused, exit 2: one
given right points at `agent-pane sessions`, which lists to a pipe, and a bad `--since` value is refused for its format.
A flag it doesn't have is refused by name (one spelled with anything but letters, digits and `-` is not echoed).

**`agent-pane sessions`** prints one line a session (`56a1c0de    3m     4  -Users-me-project`: id, age, agent count,
the folder it launched from), most recently active first. An age is printed in whole units, rounded down, so
`--since 3d` reaches back to just under four days, and the dashboard's default `1h` to just under two hours. Without
`--all` it prints the newest 20 and says on stderr how many it left out, so a pipe gets only the lines. It reads only
names and file times, never a transcript's content. [docs/PANES.md](docs/PANES.md#the-sessions-command) has how it
dates a session, how `--folder` matches, and when it exits 2.

## Status and limits

An early release, 0.x, restricted to the `uluops` npm organization; the repository is private for now. Claude Code on
macOS and Linux only.

- **Measured on.** The terminal side's hooks were measured on Claude Code 2.1.316 and 2.1.354. The plugin was measured
  in live sessions on Claude Code 2.1.316, and tried live on 2.1.354 (2026-12-31: panes for running and finished
  subagents, and agents started before it loaded). For a newer build, the plugin is type-checked against that build's
  API types and its tests run in Claude Code's plugin test runtime, not in a live session. When a later Claude Code
  writes a field agent-pane can't read, the view line says so (`⚠ can't read … · agent-pane may need an update`).
- **Not run live yet.** The plugin's redraw every 10 seconds, and the way it keeps a long agent's events, have run only
  in the plugin's test runtime.
- **Not yet:** your own themes in the plugin.
- **Drafts.** The theme format (0.3) and the event and layout schemas are drafts: a later 0.x release may change them.

## Contracts

| Schema | `$id` | Describes |
|---|---|---|
| `schemas/event-0.3.schema.json` | `https://uluops.ai/schemas/agent-pane/event/0.3.json` | the normalized event stream |
| `schemas/layout-0.2.schema.json` | `https://uluops.ai/schemas/agent-pane/layout/0.2.json` | a layout |

The event schema states each field's sensitivity class in its description: `id`, `label` (cleaned and length-capped)
or `path` (relative to the agent's working folder). Prompts, tool input and output, report bodies and Bash commands
never appear in an event.

Both are drafts, as is the theme format, which freezes at the public release, not before. These files are the only
copy: the design spec's prototypes read them, and an edit to a contract starts here. The theme schema
(`https://uluops.ai/schemas/agent-pane/theme/0.3.json`) is `@uluops/agent-pane-theme`'s, with the validator. To load a
schema, install this package in your project (`npm install @uluops/agent-pane`) and import it with its type:
`import event from '@uluops/agent-pane/schemas/event-0.3.schema.json' with { type: 'json' }`.

## Licence

The code is under the MIT license (`LICENSE`). `engine-types/` is not: it is Claude Code's own type declarations, kept
in the repository to check the plugin against and not shipped in the package.

## Develop

[DEVELOP.md](DEVELOP.md), in the repository, has the build, the tests, how the plugin is made, and what the numbers in
code comments refer to. `CHANGELOG.md` records changes from the first publish on.
