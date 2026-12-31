# @uluops/agent-pane: a dashboard of your Claude Code sessions, and a pane per subagent

A pane per subagent of a Claude Code session, in the terminal: who it is, its status, tokens, what
it has read and written, and what it is doing now. Over them, a list of your recent sessions that says
which ones wait on you. It is also a Claude Code plugin, whose `/agent-pane` draws the same pane inside a session.
A theme gives any agent its own look (`init theme`, `validate`, `preview`).

## Quickstart

```bash
npm install -g @uluops/agent-pane   # restricted: needs an npm login that can read @uluops (see Install)
agent-pane                          # your recent sessions; ⏎ enters one, esc comes back, q quits
```

Run it in a second terminal beside a Claude Code session that starts subagents: each gets a pane as it
starts. `h` installs the hooks that show when Claude is asking you something (`⏸ BLOCKED`); under `auto`
fewer tool calls ask, but questions and some permission prompts still do. To look without installing: `npx @uluops/agent-pane`. For the pane
inside a Claude Code session instead, see [In a Claude Code session](#in-a-claude-code-session).

## Status

An early release, 0.x. Two front ends draw the same frame from one core:

- **In a terminal:** `agent-pane` alone opens the dashboard: your recent sessions, those asking for an
  answer or waiting for your prompt at the top, and `⏎` to enter one ([The dashboard](#the-dashboard)).
  `agent-pane follow` shows one session for its whole life. `agent-pane hooks install` adds `⏸ BLOCKED`
  and the session's end (not when it is killed with `SIGKILL`: see [Hooks](#hooks)).
- **In a Claude Code session:** a plugin that draws the pane beside the chat, with `⏸` and reports and no
  hooks to install ([In a Claude Code session](#in-a-claude-code-session)).

In both, a session's subagents are drawn as rows, tiles, cards and larger panes, by how many fit, in one
design for every agent. The package ships themes for 57 UluOps agents and families, and a theme you put in
`~/.uluops/panes/` restyles any agent, yours included; an agent no theme binds draws grey borders
([Themes](#themes)). The theme format, 0.3, is a draft: a later 0.x release may change it.

Not yet: your own themes in the in-session pane. The repository is private for now, and the npm package is
restricted to the `uluops` npm organization. Claude Code on macOS and Linux only.

The code is under the MIT license (`LICENSE`). `engine-types/` is not: it is Claude Code's own type declarations,
kept in the repository to check the plugin against and not shipped in the package.

## Install

Needs Node 22 or later and Claude Code (the hooks were measured on 2.1.316 and 2.1.354). An older Node is refused by
name, except for `--help`, `--version` and `hooks uninstall`.

The package is on npm, restricted: log in as an account that can read the `@uluops` scope. Without one npm
answers 404, as if the package did not exist. The package it depends on, `@uluops/agent-pane-theme`, is public and
needs no login.

```bash
npm login                                                  # once; `npm whoami` says who you are
npm install -g @uluops/agent-pane
agent-pane --version
```

If your global folder needs `sudo` to write to (a Linux distribution's own `node`, often), root may not see your login:
run `sudo npm login` first, or point npm at a folder you own (`npm config set prefix ~/.local`).

Install it globally: `hooks install` refuses anything else (see [Hooks](#hooks)). To run a build of the repository
instead, install its tarball (no npm login needed: its one dependency is public):

```bash
git clone git@github.com:Uluops/-uluops-agent-pane.git    # private for now
cd ./-uluops-agent-pane                                    # ./ since a leading - reads as an option
npm ci
npm run build                                              # npm pack does not build
npm pack                                                   # writes uluops-agent-pane-<version>.tgz
npm install -g ./uluops-agent-pane-*.tgz
agent-pane --version
```

`npm link` and `npm install -g .` won't do: both leave a link to the checkout, which `hooks install`
refuses. A `node` from nvm, fnm, mise, asdf (0.18), Volta, nodejs.org, Homebrew or a Linux distribution works,
if it is 22 or later (Debian 13's is 20).

### First frame

1. Start a Claude Code session and give it something that runs subagents.
2. In a second terminal, run `agent-pane`. The session is on the list, near the top while it is
   new; `↑` `↓` move to it and `⏎` enters it.
3. A pane appears for each subagent as it starts. `→` `←` move, `⏎` opens one, `esc` goes back, and
   `esc` again returns to the list. `q` quits.

To watch one session and nothing else, `cd` to the folder it was started in and run
`agent-pane follow`, or pass `--session <id>` from anywhere.

The dashboard and `follow` read the sessions' transcripts and need nothing else. The hooks are
optional; what they add is under [Hooks](#hooks).

### Upgrade

Run `npm install -g @uluops/agent-pane@latest`. A hook entry pins the code it was installed with, and an upgraded
package doesn't match it, so the hooks do nothing until they are pinned again. The dashboard and
`follow` say so: `if you just upgraded, h re-pins hooks`, and `h` re-pins them through the same checks as
`hooks install`. Nothing re-pins them unasked, because the version is something the package says about
itself: code changed by anyone who can write the package, with a new build stamp written beside it, looks
like an upgrade, and the same offer appears. If you did not just upgrade, don't press it; find out what
changed. Under umask 002, install with `umask 022` first: a group-writable copy is one `hooks install`
refuses, so the view offers nothing and says `hooks refused: package writable by its group or others`
instead. Check that you made it so before running the `chmod` that `agent-pane hooks install` prints:
another account in your group could have written it. Only
entries this same install wrote are offered a re-pin: after `brew upgrade node`, or after removing the
nvm version they were installed with, the entries name a `node` that is gone, the view shows
`hooks: off · h installs them`, and `h` (or `agent-pane hooks install`) installs them again.

`hooks install` re-pins only when the version changed; `npm install` never does. The version includes the build: `npm run build` writes
`dist/build-stamp.js`, a digest of what it built (with the commit in front, for reading), and install pins it
after the package's version (`ver=0.1.0+b72fa08.98c3ff43ff50` in `settings.json`). A new build is therefore a new version, and `agent-pane hooks install` re-pins it,
keeping the spools; so does `h`, as above. Code changed in place keeps the old stamp, and
`hooks install` refuses it, and the view says `hooks refused` with no offer: look at what
changed it. To pin it anyway, run `agent-pane hooks uninstall`, then `agent-pane hooks install`.
`hooks uninstall` also removes every spool, so the pane forgets the prompts and session ends recorded until
then; the transcripts, and so the panes, are untouched.

### Uninstall

Run `agent-pane hooks uninstall` first, whether or not you installed the hooks, then
`npm uninstall -g @uluops/agent-pane`. The first removes the hook entries, every spool, and
`~/.uluops/panes` if that leaves it empty; a theme you put there stays. It cleans one `settings.json` and
names it: if you also installed hooks with another `CLAUDE_CONFIG_DIR`, run it again with that set.

In the other order the entries and the spools stay. The entries run nothing and exit 0, but each permission prompt
and session end finds the package gone and leaves a `hook-failed` marker in `~/.uluops/panes`, making the folder
again if it has to. `npx @uluops/agent-pane hooks uninstall` removes the entries, the spools and the marker. The in-session pane is removed on its own (see
[below](#in-a-claude-code-session)).

### In a Claude Code session

The second front end is a Claude Code plugin, installed from the marketplace this repository holds. At
the prompt of a terminal session:

```text
/plugin install agent-pane --marketplace Uluops/-uluops-agent-pane
```

or from a shell:

```bash
claude plugin install agent-pane --marketplace Uluops/-uluops-agent-pane
```

Answer `y` to add the marketplace (it is named `uluops-agent-pane`, so `/plugin` lists the plugin as
`agent-pane@uluops-agent-pane`), then pick a scope (user, the first, loads it in every session). Then
`/agent-pane` opens the pane. In the desktop app, where `/plugin` does not run: + next to the prompt
box, Plugins, Add marketplace with `Uluops/-uluops-agent-pane`, then Add plugin. A plugin installed from a
terminal at user scope loads in the desktop app's sessions too.

The repository is private, so the install works only for someone who can read it on GitHub and whose
machine already holds a git credential for github.com (an SSH key, or `gh auth login` then
`gh auth setup-git`); the install never asks for one. The plugin needs neither Node nor the npm package:
it carries its own copy of the core. It was measured in live sessions on Claude Code 2.1.316, and tried live on 2.1.354
(2026-12-31: panes for running and finished subagents, and agents started before it loaded); for a newer
build, the plugin is type-checked against that build's API types and its tests run in Claude Code's plugin
test runtime, not in a live session.

**Using it.** Click the pane, or press ctrl+x tab, to give it the keyboard, then:

| Key | Does | In the terminal |
|---|---|---|
| `n` / `p` | next / previous agent | `→` / `←` |
| `o` | open the agent under the cursor | `⏎` |
| `c` | close the open agent | `esc` |
| `k` | show the grid's key, when strips are drawn | `?` |
| `↑` `↓` PgUp PgDn, wheel | scroll the open agent | the same |

The keys are also Buttons on the pane's last row, which Tab and Enter reach. Escape gives the keyboard back
to the prompt.

`⏸` shows when one of the session's agents is waiting on your answer, with no hooks installed; the main thread's own
prompts are not drawn here. The plugin writes no files, so the terminal dashboard and `follow` can't see its prompts: for
`⏸` there, install the [hooks](#hooks). A transcript over 4 MiB is not read here: `agent-pane` in a shell reads it. While
an agent runs the pane draws again every 10 seconds, and at every event. Neither that nor the way it keeps a long
agent's events has been run in a live session yet, only in the plugin's test runtime.

**Update and remove.** `claude plugin marketplace update uluops-agent-pane`, then
`claude plugin update agent-pane@uluops-agent-pane`, then restart the session. Remove the plugin with
`claude plugin uninstall agent-pane`, and the marketplace with `claude plugin marketplace remove
uluops-agent-pane`.

The plugin's version is the package's with a hash of the plugin's files after it (for example `0.1.0-8e8c8aad`), so
`/plugin` names the build you run, and any change to the plugin is a new version that
`claude plugin update` picks up. The plugin and the npm package are installed and updated apart, so the
two can run different builds of the core.

## Use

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

### The dashboard

```bash
agent-pane                    # sessions whose age reads 1h or less
agent-pane --since 3d         # a wider window
```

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

One row a session. `⏎` enters it: the grid `follow` draws, with its keys and view line. Entering changes
what the pane shows, never what the session does.

| Key | Does |
|---|---|
| `↑` `↓`, the wheel | move the cursor over sessions, the headless row and the ended fold |
| `⏎` | enter the session; on the headless row or the fold, open or shut it |
| `esc` | inside a session, with no pane or key open: back to the list |
| `?` | what every mark and word on the list means; the next key but `h` puts it away, and `q` still quits |
| `h` | while `hooks: off · h installs them`, `if you just upgraded, h re-pins hooks`, or an empty list's `h installs the hooks …` is on screen: do what it says (see [Hooks](#hooks)). Otherwise nothing |
| `q`, ctrl-c | quit |

**What waits on you.** `WAITING ON YOU` holds the sessions asking and those whose turn it is; with
none, its rule stays and says `nothing waiting in the last 1h` (your `--since`), so the list below does not jump. A
session quiet for longer than that is not listed, and may be waiting for your next message. With a
session listed that can't show your turn, it says `nobody asking` and why (see below). When no hook can record a
prompt (not installed, not running, or `disableAllHooks` set in your settings) it says `can't see who is asking: hooks
are off` instead, unless every session listed has ended. In the same place, `nobody seen asking` comes with the reason
it can't be sure: `the hooks may be missing some` (the header says `hooks changed` or `hooks unknown`), `n sessions unknown`
(not read yet, failed to read, or with a hook fault), `n project folders not read: agent-pane sessions`
(refused, or a link to a folder elsewhere; that command names them), or `one from before the hooks went in would not show` (a session listed
has written nothing since `settings.json` last changed, and a question it already had up was not recorded). The dashboard does
not see the prompts the [in-session pane](#in-a-claude-code-session) shows. `EVERYTHING ELSE`
holds the rest, ended sessions folded into one line at its foot. A row's first cell is its mark:

| Mark | The session |
|---|---|
| `⏸` | is asking: a permission prompt or question stands, in the main thread or an agent (needs the hooks, see [Hooks](#hooks)) |
| `›` | is your turn: the main thread finished its turn with nothing left running, and waits for your prompt |
| `◌` | has an agent quiet 10 minutes. Marked, not counted |
| `●` | is at work: written in the last 10 minutes, and none of the above |
| blank | is open (quieter than that, not ended) or ended |

The header counts asking only. These marks read silence and the transcript, so they can mislead:
- A session killed (`kill -9`, a crash) writes no end. It reads open, `›` if it died at its turn, or
  `◌` if an agent was running; a prompt it died at stays asking, and counted, for 24 hours from the
  prompt, since an age cannot tell a dead session from one waiting overnight. That is why `◌` is not
  counted: it is mostly a killed session.
- `›` stays from your prompt until the reply's first line, a few seconds. It shows falsely while the turn
  waits to resume on something other than an agent or a young background command: a hook, a
  scheduled task, or a background command older than 10 minutes. A younger background command holds
  `›` off, so a server started in the background delays it by up to 10 minutes.
- Claude Code Desktop, VS Code and Remote Control sessions write no turn-end line: they never show `›`,
  and after each turn read `●` for 10 minutes, then open. With one listed and none waiting, the list says
  `nobody asking · some sessions here can't show your turn` (with hooks off, it says they are off instead).
- `⏸` in the main thread can go early: with two calls in one message, the result of the one that needed no
  permission is taken for the answer to the other's prompt (see [Hooks](#hooks)). Until you answer it, that session
  does not read as asking.
- A reply you stop with `esc` may write no turn-end line either, so that session may not show `›`. Until its next
  prompt or reply the list says `nobody asking · some sessions here can't show your turn`.
- A quiet header also reads quiet when prompts are approved unread or permissions are widened: it
  counts prompts standing, not risk taken. An agent looping on a failing command keeps writing and
  reads `●`.
- A lone `esc` is told from an arrow key by where the terminal's input chunk ends, so on a slow link a
  split arrow key can take you back to the list.

**A row**, after its mark: the session id's first eight characters; its title (Claude Code's, else its
folder, cut keeping the tail); what it needs with the age that matters (`main ⏸ BLOCKED 40s`, `› your
turn 4m`), or `⚠ hooks failed to record` and the like for a hook fault, or a muted `✖ error`, or on an
at-work row the newest working agent (`Explore +1 working`); `n running · n finished`; the agents'
tokens (`412k agent tok`, the main thread and cache reads left out, so a session that worked inline
reads cheap); and how long since anything of it was written. A waiting row leaves that last age
blank. Rows run asking, your turn, stalled, at work, open, newest started first within each. A narrow
terminal gives up the tokens first; the mark, id and need stay.

**Second lines.** An asking row says who asks and who is working (`main thread asks · working: Dieter
Rams, chain-tracer, Explore`). A your-turn row with agents back since your last prompt says what came
back (`turn over · 3 back since your prompt, 31 reported · last: docs-validator, 13 reported`), in the
grid's findings words ([Reading a pane](#reading-a-pane)), with `31+` a floor when some were not counted.
Below 120 columns they take short forms. When the pane is too short for them all, the asking rows' go
first, then the rest, and the rule reads `WAITING ON YOU · no room for details`.

**The header** replaces the view line while the list shows: `⚠ n asking` with the newest prompt's
age, `n your turn`, then the fleet strip, one glyph per row not ended in the list's order (the marks
above, `–` open, `◇` a row failed or with a hook fault), so a short pane still shows what asks when its
rows have scrolled off. Hook notices are the view line's ([The view line](#the-view-line)), as is a theme that did not load, and `n unknown`
after the window counts the rows the header cannot vouch for: not read yet, failed, or with a hook
fault.

**The window and the rest.** The window is `--since`, default `1h`, read as in [Sessions](#sessions),
by when anything of a session was last written: its transcript, a subagent's, or its hook spool. A
session asking stays listed past it for 24 hours from its prompt. At most 20 rows show, those waiting
first, then stalled and faulted ones; `+n older` counts the rest. The headless row (`3 headless`, a count of sessions; the `n running` beside it counts their agents,
sessions run without a terminal, which Claude Code marks with an `sdk-` entrypoint) sits by its worst
session's state, under `WAITING ON YOU` when one asks; the ended fold (`+ 2 ended`) is last. `⏎` opens
either. `counting` and `n agents` mark a session not read yet; `~` on a count or sum marks an estimated
meter or a session not read since; `⚠ failed to read` a session whose files could not be read, tried
again when they grow (at most once a minute) or when you enter it; `⚠ view failed` a grid that could
not be drawn, tried again on entering. Old hook records are cleared as [Hooks](#hooks) says.

### Follow one session

```bash
agent-pane follow                      # started from inside a session: that session
                                       # anywhere else: the newest launched from this folder; says it guessed
agent-pane follow --session 56a1c0de   # one session, by id or a unique prefix of 8+ characters
agent-pane follow --label auth-work    # the view line's name for it
agent-pane follow --plain              # plain words everywhere; colour stays (NO_COLOR turns it off)
agent-pane follow --no-mouse           # leave the mouse to the terminal: no wheel scrolling
NO_COLOR=1 agent-pane follow           # no colour at all
```

| Key | Does |
|---|---|
| `→` `←` | move the cursor over the panes drawn; in an open pane, go to the next agent in the list's order (needing attention first, then finished newest first), off-screen ones too |
| `⏎` | open the cursor's pane at the full width, the others as rows below it |
| `esc` | back to the grid |
| `↑` `↓`, the wheel, `PgUp` `PgDn` or space | scroll an open pane, the wheel a line per turn; `↓ 12 more` on its bottom edge says what is below |
| `?` | show the strips' key over the grid's top row, where no row is free for it; any other key but `h` puts it away |
| `h` | while `hooks: off · h installs them` or `if you just upgraded, h re-pins hooks` is on the view line: do what it says (see [Hooks](#hooks)). Otherwise nothing |
| `q`, ctrl-c | quit |

It draws in the terminal's alternate screen, and `q` or ctrl-c gives the terminal back. The wheel
reaches the view through mouse reporting, so a plain drag no longer selects text while it runs: in
iTerm2 hold Option to select, or run with `--no-mouse`. Exit codes are in `agent-pane --help`.

```text
dd2dec1b -Users-me-project · 0 running · 17 finished   q quit
  agent                       status  tokens  cache  findings
  o workflow-synthesis #2     ■ done  148.9k    94%  not counted
  o circumvention-forecaster  ■ done  165.9k    95%  not counted
  o docs-validator            ■ done  ~79.5k    79%  8 reported
```

Rows read as a table under a heading. Each column is as wide as its widest cell over every agent in
the view, shown or not, so the columns hold still as agents finish and scroll; a name past 32 cells
clips. A narrow terminal drops whole columns, the share first, then findings, then the total.

### Reading a pane

Each region names its glyphs on its own header line. All of them:

| Glyph | Where | Means |
|---|---|---|
| `█` `▓` `▒` `▚` | token bar | input, cache write, output, thinking; `cache read 93%` beside the total is the share of the prompt read from cache |
| `▲` `●` `○` | findings | critical or high, medium, low or info or unrated; rows run most severe first, and the header counts each severity over every finding |
| `·` `∘` `✻` `▪` `█` | a file's tape | read, search, glob, edit, write, oldest first; `⚠` is eight or more edits and writes to one file |
| `●` `◷` `■` `⏸` `◌` `✖` | state | working, in a long tool call, done, blocked, stalled, error |
| `R` `W` `B` `M` `A` `O` | recorder, `tools` | a call of this class started here: read, write, bash, MCP, agent, the rest; a cell shows the highest of them, write first |
| `▬` | recorder, `tools` | a call was open here; one still open runs to `now`, or to the stop |
| `▲` `●` `○` `■` | recorder, `tools` | the worst finding, once the agent has stopped and its findings are read, then `■`, the stop |
| `·` `∘` `✻` `▪` `█` | recorder, `texts` | the tape's marks, the highest op in the cell |
| `▁`…`▇` | recorder, `spend` | tokens spent in the cell, per second of it, on a square-root scale. A message's tokens are spread over the time it was being generated, from the prompt or tool result it answers to its last line, so a long report draws as a plateau across its writing rather than a spike where it starts; a message whose start was not read draws at its last line. The key's rate (`▇ 9.8k/s`) is the full height: the fastest spend in one of the record's buckets, one scale for every band on screen. A burst that shares its cell with quieter time draws below it; `—` across the lane when the meter is stopped |
| `⋯` | recorder, `spend` | the open pane's band only, while the agent runs with the meter on: a request is open, from the prompt or tool result it answers to `now`, with no call open. It is read from the absence of lines (Claude Code writes none while it waits on a response), so it says a request is open, not that tokens are flowing; spend takes its cells back once the message lands, and an API error ends it |
| `›` | an open pane | what the agent is doing now; on the list the same mark is a session at your turn |
| `⏸` `═` `┄` `≈` | recorder, `waits` | a block starts here; held until an answer was recorded; until the next sign of life; still held. `no hooks` when nothing could record one |

- **The open pane's header.** At its left is the agent's sprite, 12 cells by 6 rows: the body of its
  kind (analyst, validator, explorer and so on, or a circle for an agent the package doesn't know)
  with its theme's emblem over it, the body dimmed when done, red on error, and blinking while it
  waits on you. A theme with an icon draws the icon there instead, at 24 cells by 12 rows when the
  pane is 64 columns or wider inside, and reduced to 12 by 6 narrower; the icon keeps its colours
  whatever the state, which the state cell says. Beside it, the first row holds the title, `#2` when agents share a title,
  the name Claude Code reports, the version and the model the agent ran on (`2.5.2 · opus-5.5`, from its
  first response; an id with no short form is drawn whole; an agent that switches model mid-run shows the
  newer one, unmarked), and at its right how long the agent has
  existed (`10m 41s`: from its spawn to its stop, or to now while it runs) and its state. The first
  row is always one row. As the pane narrows, on a themed pane the harness's name is cut
  first, from the right, and goes when fewer than 3 cells are left for it; then the title is cut to 8
  cells before the model goes, and to 3 before the version goes. Then the
  epigraph, or on `error` what went wrong; the task; the counts (`ACTIVITY 29 tools  0.0s waited
  FILES 3`); while it runs, what it is doing (`› Grep 41s`); the read and write tally; and the
  tokens (`TOKENS 36.5k · cache read 56%`). Nothing on the first row reaches the elapsed time's or the
  state's columns. On a terminal of
  about 154 columns or more, the token bar and its legend sit on the tokens row; narrower, they draw
  under the band. Below about 54 columns the space goes and the header is the plain one, with the
  time before the state. Rows change only when the state changes or a fact arrives (the task, an
  epigraph), so the band does not move as numbers grow. An agent quiet for 6 hours, even one holding a
  prompt, has its time end at its last event: the time drops back there, and the state beside it
  says why (`◌ STALLED 6h`, `⏸ BLOCKED 7h`).
- **Under the band**, while the agent runs: the file ledger's rows (its count is on the counts row
  above), then `FINDINGS pending   REPORT pending`, or `REPORT ready` for a woken agent that has
  one, then the token bar and its legend when they are not beside the sprite. A stalled agent with
  no report shows its last text there instead. Once it stops: its verdict, the findings under their
  caption, the ledger's rows, the report rule (`— REPORT — 9.1 kB · transcript · d0b24a59 —`), the
  report under a label that names where it was found, and the theme's closing line.
- **Last, the look rule:** which theme drew the pane and how it was chosen,
  `— LOOK — socrates · by profile · shipped —`, or `— LOOK — default · no theme matched —`. The rung
  is `by name`, `by profile` or `by archetype` (an archetype's plain look, `archetype/analyst`); the
  source is `your file` (`~/.uluops/panes/`), `injected` or `shipped`. On a narrow pane the source goes
  first, then the rung; the theme's id stays. When your theme didn't apply, this says what did.
- **Every verdict says where it was found.** `(handback)` is the message the agent handed back,
  `(final text)` its last text, `(transcript tail)` the end of its transcript, and `(source
  unknown)` a record that names none. The report under the rule is labelled with the same word and
  is that source's text, or `report unavailable: source not found`, never another's. The rule's id
  is the report's and is never dropped: on a narrow pane the caption goes first, then `transcript`,
  then the size. The size counts in thousands, as the token meter does: `812 B`, `9.1 kB`, `1.0 MB`.
- **What the agent wrote is the agent's.** The name, the task, the verdict, the file paths, the
  findings' titles and the report come from the agent or from Claude Code. The pane removes
  characters that would hide or move text, cuts each to its place, and says where a verdict was
  found. It does not vouch for any of it. A verdict's prefix says where the text sits in the
  transcript, not that it is true: any process running as you can write to the transcript, and a
  handback added after the agent stopped is read as its new report. A transcript reached through a link below
  the projects folder, or swapped while it is opened, is refused (`⚠ files can't be read`); one swapped and swapped back between the checks is not
  caught, which also needs a process running as you.
- **The recorder** is the open pane's band, under the header, from the agent's first transcript line, so
  its first request draws and the regions below never move down under it: an axis, four lanes over the
  agent's own life, and a key naming the marks drawn. An agent seen only through a hook or a meta flag
  has no band until a line of it is read. The lanes fill the
  width: once the agent stops, its life is spread across every column, and while it runs the band steps
  out about 6.5% at a time as it grows, so marks hold still between steps. A band never draws a cell
  under a second, so an agent stopped younger than the band is wide in seconds ends short of the edge.
  `≥64s` left of the axis says the record is coarser than a cell. `~` before a lane word marks it approximate (see Totals); before `waits`, that every ended
  wait is inferred. The axis ticks at round times, at most six (`0s 2m 4m 6m 8m`), and ends at
  `now` while the agent runs; once it has stopped, at how long it ran (`10m 41s`), the header's
  time. Past ten minutes the ticks step by three (`30m`, `1h`, `3h`), and the end gives the exact
  time. At 80×24 the band takes 8 rows and the regions below it scroll.
- **Grid panes share a clock.** Agents whose lives overlap form a wave and share one axis, so a column
  is one moment in every pane of one size. An agent joins its wave from its first transcript line, in
  its first request, whether or not it ever calls a tool. `■` marks each agent's own stop, and a woken
  agent's wave starts at its wake. Grid `focus` panes draw the full band.
- **Strips.** Smaller grid panes draw the recorder as a strip, with no lane words and no `~` of its
  own. A card or standard pane pins spend over tools to its last two rows, with the axis in its bottom
  border; `↓ N more` there instead means lines were lost below. A tile draws the tools lane alone,
  where it has a row for it. One key serves every strip: in the first free row below the grid, or
  behind `?` when there is none.
- **A card** draws the agent's sprite as the open pane does. So does a **standard** pane (the size
  between a card and the open pane, when a few agents share a large terminal), with its usual header
  beside the sprite. Beside
  it: the title (`#2` when agents share one), the state, the task in two rows, the tokens
  (`46.3k  cache 63%`) and the findings count with a count per mark (`3 reported  ▲1 ●1 ○1`). A mark
  counts every severity that draws it, so `▲2` may be one critical and one high; the least severe
  mark drops first when the row is full, and the count never does. Under the space: the read and
  write tally, then the verdict with where it was found (`(handback) One medium.`), or on `error`
  what went wrong, or what the agent is doing, or `—`. The strip takes the last two rows, and a
  taller card has blank rows above it. A theme's state word too wide for the card is drawn as the
  pane's own (`■ DONE`). A card draws no epigraph, no harness name, no version and no model: open the
  pane for those. A standard pane draws the model after its version only when the pane is about 47
  cells wide or more, so that it does not come and go as the state word changes.
- **The title** is the theme's `display.title` when it has one, else the name Claude Code reports for the agent. A theme
  binds to the reported name, not the title. Where the two differ, the `standard` pane shows the reported name under the
  title, and the open pane beside it while there is room.
- **Colour** is drawn at 16, 256 or truecolor by what `TERM` and `COLORTERM` say, and not at all with
  `NO_COLOR` or `TERM=dumb`. `--plain` changes words, not colour. Each colour means one thing:
  - **The state** (`● ◷ ■ ⏸ ◌ ✖`, [above](#reading-a-pane)) has fixed colours, whatever the theme, so a
    state's colour is the same on every pane, though a theme may word it: working, in a tool call
    and done on dark grey, blocked on yellow, stalled on orange, error on red.
  - **The accent** is the agent's own colour, from its theme. It marks who the pane is and the pane's
    marks: the glyph, the sprite's emblem, the title and its `#N`; the captions; the meter's bar and its key's blocks; the
    finding marks `▲ ● ○` and the action marks `›` `⏸`; a theme's closing line; and the cursor, as its
    pane's border and a row's `▸`.
  - **Muted** is for the words a count is counted in (`tools`, `waited`, `read`, `written`, `cache`,
    `cache read`, a tally's `bash`, the meter's and keys' names, `more`) and for quiet words: the
    version, the model and its ` · `, the epigraph, the harness's name, the row list's heading, and the report rule's dashes and
    `·`.
  - **The text colour** is for everything else: the task, every count and value, `reported`, `ready`
    and `pending` (they say how far a count has got, not what it counts), a finding's title, the
    verdict, an error, the report's size, store and id, and `—` for unknown or for no action yet.
  - **The recorder's band and strips** take no colour.
- **Where those colours come from** depends on what the pane stands on.
  - **A dark theme's open pane** stands on the theme's own ground: the text colour is the theme's
    `ink`, muted is its `muted`, and its accent is always drawn, since the theme's own checks hold it
    readable on that ground.
  - **Everything else stands on the terminal's background:** every other pane, every row and card,
    and the open pane when its theme is light or it has none. There the text colour is the
    terminal's own, muted is a fixed grey, borders are grey, and the theme's `ground`, `ink` and
    `muted` are not used. A terminal does not say what its background is, so it is taken to be dark,
    and a theme's accent is drawn there only where it reads at least 3.0:1 against a dark reference
    (see [Themes](#themes)). Where it doesn't, the accent's words and marks take the text colour and
    the cursor's border and `▸` take grey; the cursor's pane still shows by its `━` border. A pane with
    no theme has no accent and is drawn the same way. On a light terminal the same colours are drawn,
    but the check was made against the wrong background, so an accent it kept may read faint.
  - **At 16 colours** nothing is grey: grey borders and muted words take the terminal's text colour,
    and a dark theme's open pane draws its muted words in its `ink`, because some terminal themes use
    the 16-colour grey as their background, where a grey word would vanish.
- **The cursor** is on one pane: the one `→` `←` move between and `⏎` opens, drawn with a `━` border.
- **Size.** Panes take the largest tier at which they all fit: rows, tiles, cards, standard panes or
  `focus` panes. Finished agents drop to rows below when that gives the live ones a larger tier (one
  that stopped on an error keeps its space, because it needs attention), and
  an open pane is always drawn at `focus`. A pane's size follows its width and height, never what it
  says.
- **Totals.** `~` marks a value the pane could not count exactly: records were skipped, a counter
  was approximated, or a wait's end was inferred. Read it as approximate, not as a floor. `—` is a value that isn't known: not read yet, or
  nothing could record it (a wait, with no hooks).
- **Findings** read `pending` until the agent's report is read (`findings pending` on a card or a
  row). `not counted` means the report has no JSON block the pane knows, which is true of every
  built-in agent's report, and of any report read from the transcript tail: a block in a tail
  can be a file the agent read, so a tail never counts. `reported` says the count is the agent's own
  claim, read from its report's JSON block once it stops: the last fenced span that parses as a JSON
  object, among the report's last 32 fences. A final block that is broken is passed over for an earlier
  one that parses, which can be an example the report quoted. That block counts the first list it
  carries, in the order `categories[].findings[].issues[]`, `issues[]`, `analysis.records[]`,
  so issues come before records. Each finding is listed by its `title`, else its `category`; an item with
  neither is named by what it carries to identify it, its id, its kind and where it is, as the agent wrote
  them (`F1, EPI-FAL/H, test/a.test.ts:133`), and is `untitled` only when it carries none of those.
  `500+` is a report cut at 500. What the hook and `not counted`
  claims here say was measured on the Claude Code version named beside them, and a later one may differ.
- **Opening a stopped agent** shows its report under the rule, with its Markdown tables laid out as
  columns that fit the pane, or as a record per row where columns would be too narrow to read; a table past
  64 columns prints as written, and so does one very long: a report's tables may total 100,000 characters, each
  counted as its rows times the length of its heading line. A
  stalled agent with no stop shows its last text, labelled `read with no stop`.
- **`◷ in tool 3m`** is a tool call open that long. With no hooks, a long build and an agent waiting
  on a prompt look alike.
- **`◌ stalled 14m`** is an agent with no event for that long and no open block, whether or not a
  call is open; it reads stalled from 10 minutes. It catches a hook-less session killed mid-call.
  The strip reads the same silence differently: a stalled agent with a call open keeps running there,
  because a held call writes nothing and silence can't tell one from a stall.
- **`■ done`** is a clean stop; `■ interrupted` and `■ session ended` say how one wasn't.
  A session resumed under its own id that ends again leaves an agent cut at the first end stopped there.

### The view line

`⚠` marks something to look at. With more than one, the slot turns every four seconds and says
which it shows, `(2/3)`. The rest is information, shown only when nothing is wrong. One too long for the line is cut in its middle, so it
keeps its start, what to run (the part after its last ` · `) and its `(2/3)` where there is room for both; on a narrower
line, or with no ` · `, it is cut at its end and keeps its `(2/3)`. The dashboard's header cuts one the same way.
`main ⏸ BLOCKED` and `⚠ n asking elsewhere` are not notices: each shows whenever it holds.

The right edge holds the date and time the screen shows, `2026-11-20 16:42`, in local time. Live it
is now; while `catching up` it is the newest moment read so far, so it says when that screen was
true. It gives way to everything else on the line: when the date doesn't fit, it shows the time
alone, `16:42`, and a narrower terminal or a long notice drops it.

| It says | Meaning |
|---|---|
| `main ⏸ BLOCKED 20s` | a prompt in the main thread, which has no pane; shown ahead of anything else (see [Hooks](#hooks)) |
| `⚠ 2 asking elsewhere` | in a session entered from the dashboard: how many other listed sessions are asking. It follows `main ⏸ BLOCKED` and comes before any notice. They are at the top of the list, which `esc` returns to once no pane is open |
| `⚠ if you just upgraded, h re-pins hooks` | the hooks don't run: the package is a different version from the one they were pinned to. `h` tells the hooks to trust the code that is there now, so press it only after an upgrade you made; otherwise find out what changed it (see [Upgrade](#upgrade)) |
| `hooks not re-pinned: the reason prints when you quit` | `h` was refused; the reason, in `hooks install`'s words, prints after the view |
| `hooks: off · h installs them` | no hook entry is installed, so `BLOCKED` can't show, and a session's end shows only when its transcript records one (see [Hooks](#hooks)). `h` runs `agent-pane hooks install`, with its checks, and the line goes. It shows with or without a subagent: the hooks speak for the main thread too |
| `hooks on · the next question a session asks you shows ⏸` | `h` worked; it stands for 8 s |
| `no hooks · needs npm install -g @uluops/agent-pane` | the same, from a copy that can't install them (`npx`, a linked checkout) |
| `no hooks · agent-pane hooks install says how to fix it`, `⚠ hooks refused: <reason>` | this copy is one `hooks install` refuses (writable by its group or others, owned by another user, inside a git work tree, or started from a folder since deleted), so nothing is offered; `agent-pane hooks install` says it in full, with the fix. Before you apply that fix, make sure you are the one who changed it |
| `hooks not installed: run claude once, then press h again` | Claude Code has never run here, so it has no settings folder to write to |
| `hooks not installed: the reason prints when you quit` | `h` was refused; the reason, in `hooks install`'s words, prints after the view |
| `hooks outdated: …` | the entry is in an older format and still runs. An entry from before the theme package that no longer matches this install reads `if you just upgraded, h re-pins hooks` instead, since it runs nothing |
| `hooks off: disableAllHooks is set in settings.json` | your own Claude Code settings turn every hook off, so `BLOCKED` can't show, whether or not these are installed. Take `disableAllHooks` out to have them run. A project's own `disableAllHooks` is not read: see `hooks silent` |
| `n themes overridden` | see [Themes](#themes) |
| `theme field dropped: …`, `n theme fields dropped` | a theme loaded without a field the word fence refused, which draws as the pane's own; `validate` names it (see [Themes](#themes)) |
| `⚠ hooks refused: code changed · if that was you, run agent-pane hooks install` | the code the hooks were pinned to is not the code there now, and it isn't an upgrade of this copy, so the hooks do nothing and no re-pin is offered. Find out what changed it before you run the command. For this copy at the same version it refuses, and says how to go on; for hooks another install wrote (a second `node`, or seen through `npx`) it moves them to the copy you run, which trusts that copy's code (see [Upgrade](#upgrade)) |
| `⚠ hooks changed · if that was you, run agent-pane hooks install` | `node`'s digest or mode moved, the owner or mode of the hooks' own `cli.js` moved, the entry was edited, or a file it needs is not a plain file. With only `node` changed, the hooks still run it on every prompt until you act; in the other cases they may record nothing, so a `BLOCKED` can be missing. After `brew upgrade node` or an nvm change, run `agent-pane hooks install`; otherwise find out what changed it, and install will refuse if another user can now change it |
| `⚠ hooks unknown: can't read Claude Code's settings.json` | the file is there and can't be made out: no permission, not a plain file, or not a JSON object in UTF-8. Whether the hooks are installed is not known. `agent-pane hooks install` says which it is and changes nothing |
| `⚠ hooks silent: a question you answered wasn't recorded` | a `BLOCKED` can be lost. The hooks read healthy, but someone answered Yes to a prompt more than 5 s ago and the spool holds no `PermissionRequest` for it. Causes: a project's `"disableAllHooks": true`, a crashed hook, a failed spool write, or a `HOME` the follower doesn't share |
| `⚠ hooks failed to record 3m ago: a BLOCKED or the end may be missing` | a hook could not write a line it was due, this long ago (see [Hooks](#hooks)). This session's failures show whatever their age; one that named no session shows only when newer than the view |
| `⚠ can't read token counts · agent-pane may need an update (…)`, the same for transcript lines, tool calls, agent names and subagent files | Claude Code's transcript format changed under this version of the pane. What it can't read is left out, and the rest still shows. In brackets, for a bug report: the Claude Code version and the field |
| `⚠ 3 transcript lines skipped` | lines of the transcript could not be read, so what they held is missing here |
| `⚠ 4 tool blocks lost: 2 Read, 1 Agent, 1 tool result` | tool calls or results could not be read; the most-lost kinds are named, three at most |
| `⚠ 2 files can't be read` | transcript files were refused or could not be opened, so those agents, or part of them, are missing |
| `⚠ transcript gone · showing what was read` | the session's transcript was deleted or moved while open; nothing new will arrive |
| `⚠ 5 records failed to read` | records were read and could not be used. The rest still shows |
| `⚠ theme not used: <file> (<rule>) · agent-pane validate says more` | a theme file did not load, so its agent draws as the pane's own. The dashboard's header says it too (see [Themes](#themes)) |
| `newest session here · --session picks another`, `⚠ may be the wrong session · --session picks another` | see [Which session](#which-session) |

### Which session

- Entered from the dashboard, the view is bound to the row you entered, so neither
  `newest session here` nor `may be the wrong session` shows there.
- `--session <id>` wins.
- Started from inside a session, `follow` binds to it by the `CLAUDE_CODE_SESSION_ID` that Claude
  Code sets in every process it starts. The variable is undocumented, so a test checks it, but only
  inside a Claude Code session: the canary test (`test/binding.test.ts`) skips anywhere else, so
  `npm run verify` run from a plain terminal does not check it.
- The variable also lives on in anything that outlasts the session, such as a tmux or screen server
  started inside one, and every pane opened there later carries it. So it counts only when a
  `claude` process is among the follower's ancestors, and a detached server isn't one. Otherwise it
  is ignored, `follow` guesses, and the view line says `may be the wrong session · --session picks another`. A tmux split takes the server's
  environment, not the caller's, so in a split `follow` guesses.
- Started anywhere else, `follow` binds to the newest session launched from this folder. That is
  wrong under worktrees and with two sessions in one folder, so the view line says
  `newest session here · --session picks another`, without a `⚠`: it is so every time, and the folder
  beside the id says which session it took. Use `agent-pane sessions` to find the one you want.

## Sessions

```bash
agent-pane sessions                         # the newest 20
agent-pane sessions --all                   # every one
agent-pane sessions --since 3d              # those the age column prints as 3d or less: m, h or d
agent-pane sessions --folder ~/work/app     # launched from that folder exactly; --folder . is here
```

```text
56a1c0de    3m     4  -Users-me-project
9f2b7e11    2h     0  -Users-me-other
```

One line a session, most recently active first, dated as the dashboard dates it: by the newest of its
transcript, its subagents' files and its hook records. Each line has the id's first eight characters, age, agent count,
and the folder it launched from. An age is printed in whole units, rounded down, so `--since 3d`
reaches back to just under four days: everything the column would print as `3d` or less. The
dashboard's `--since` reads the same way, so its default `1h` reaches back to just under two hours.
Without `--all` it prints the newest 20 that pass the filters and says on stderr
how many older ones it left out (`31 older: --all`), so a pipe gets only the lines. `--folder`
matches the whole folder name, never part of it: a scratchpad's folder name contains your home path,
so a part match on a project's name would list every scratchpad too. The path is resolved through
links and to the case on disk, as Claude Code names the folder, and a folder since deleted still
matches. It reads `~/.claude/projects`, or `$CLAUDE_CONFIG_DIR/projects` when that is set,
and only names and file times, never a transcript's content. A folder there that can't be read, or that is
a link to a folder elsewhere (its sessions are never read), is named on stderr with the reason; when that leaves
nothing to list, it exits 2. A session whose file is in two project folders is listed once, as the copy last written. So does a `CLAUDE_CONFIG_DIR` that names a
folder that does not exist, which the dashboard and `follow` name too.

## Hooks

```bash
agent-pane hooks install     # PermissionRequest and SessionEnd, in ~/.claude/settings.json
                             # ($CLAUDE_CONFIG_DIR/settings.json when that is set)
agent-pane hooks uninstall   # removes them, every spool, and ~/.uluops/panes once empty
```

Two hooks, both optional: everything else comes from transcripts. They show `BLOCKED` and the session's end, and
they make `waited` mean something: from the question to the asked call's result. Without them most sessions still
read `session ended: exit`, from a line Claude Code writes to the transcript. With or without them, a session killed
with `SIGKILL`, or one that crashes, records no end: it can't be told from one sitting idle.

- **What they record.** Each appends one line to `~/.uluops/panes/data/<session>/spool.jsonl`: the hook's name, the
  ids, the tool name, the agent type, the reason a session ended, and the time. Nothing you type is recorded, and no
  tool input and no path. A spool untouched for seven days is removed. The age is read and then
  the files are removed, so a session idle for seven days that wakes in the instant between can lose the line its hook
  writes then. No account or API key is needed.
- **What install changes.** Two entries in `settings.json`; every other entry stays as it was, though the file is
  written again with two-space indents. It changes nothing when it can't read the file or would alter something
  else in it, and says why. An edit another program saves in the instant before the file is replaced can be lost.
  A session already running gets the hooks on its next prompt.
- **`h` does the same.** With no hooks installed, the dashboard and `follow` say `hooks: off · h installs them`. Nothing
  is installed without the key.
- **Only a global install.** Install refuses `npx`, a linked checkout, a project's `node_modules`, anything inside a
  git work tree, and a `node` or package another user could change. It prints what is wrong and what fixes it.
- **They run only the code install pinned.** A changed package does nothing until you pin it again
  ([Upgrade](#upgrade)), and the view says `hooks refused` or `hooks changed`.

A prompt in the main thread has no pane, so the view line shows `main ⏸ BLOCKED 20s` while one stands. It can clear
early when a call made in parallel with the asking one returns: Claude Code's hook doesn't say which call asked. An
agent's `BLOCKED`, and on older builds the main thread's, stands until the approved call returns.

[docs/HOOKS.md](docs/HOOKS.md) has the rest: every case an end is or isn't recorded, what a failed hook leaves behind,
each thing install checks, and the limits of the pin.

### Hardening (optional)

Nothing here is needed to use the pane. Under `auto`, Claude Code's own file tools can write `settings.json` and the
global install with no prompt, so an agent never needs `hooks install` to add a hook of its own. Only a deny rule
closes that: [docs/HOOKS.md](docs/HOOKS.md#hardening-optional) has the rules, and what they don't cover.

## Themes

The theme format, 0.3, is a draft until the public release: a later 0.x may change it, and a theme written now may then
need an edit. `validate` says so if one stops loading.

A theme gives one agent its own title, epigraph, status words for `working` and `done`, captions,
and a one-cell glyph. It can't move or hide a fact, or change a state: `BLOCKED`, `STALLED` and
`ERROR` are the pane's, not the theme's. Its emblem (6 × 6 over its `legend`) is drawn in the window
of the agent's body in the sprite, at cards, `standard` and the open pane; the glyph stands in for the
sprite in rows and grid tiles.

Of its colours, the open pane draws its ground, ink and muted, and its accent colours a selected
border, the title, the glyph where it is drawn, and the accent cells of the emblem or icon. A colour
gives `truecolor` and `ansi16`; `ansi256` can be left out, and is then derived from the hex.

Put a `*.theme.json` directly in `~/.uluops/panes/` and bind it to the name Claude Code reports for
the agent. An unthemed pane shows that name as its title. A themed one is titled by the theme's
`display.title` when it has one, and its `standard` and open panes show the reported name too, the open
pane while there is room:

```json
"agent": { "name": "my-reviewer" }
```

```bash
agent-pane init theme my-reviewer      # a starter for the agent my-reviewer, which loads as written
agent-pane validate ~/.uluops/panes/my-reviewer.theme.json
                                       # every problem and every dropped field, a dropped accent
                                       # and a light ground; in a folder follow reads, what it
                                       # overrides and what overrides it; exits 0 when it loads,
                                       # dropped fields or not, 2 when not
agent-pane preview ~/.uluops/panes/my-reviewer.theme.json
                                       # one frame of a sample run drawn with it: the finished agent
                                       # open, the working one as a row under it; at the terminal's
                                       # own depth, plain when piped, and no keys offered, since
                                       # none works in a printed frame
```

Themes load once, when the dashboard or `follow` starts: restart it to see a change. A file that does not load is named
on the view line with the reason, and `validate` says more. A field that would read as one of the pane's own facts (a
number in a caption, `done` as a working word) is dropped, and the rest of the theme loads.

The package ships 57 themes, 32 bound to a family of agents (every `socrates-…`) and 25 by name. Yours come first. When
two of your files bind the same agent, the first in name order wins, so a prefix chooses: `10-socrates.theme.json`
comes before `socrates.theme.json`.

[docs/THEMES.md](docs/THEMES.md) has the rest: icons, which colours are drawn where, the words a theme may not use,
and checking a theme from your own code with `@uluops/agent-pane-theme`.

## Contracts

| Schema | `$id` | Describes |
|---|---|---|
| `schemas/event-0.3.schema.json` | `https://uluops.ai/schemas/agent-pane/event/0.3.json` | the normalized event stream |
| `schemas/layout-0.2.schema.json` | `https://uluops.ai/schemas/agent-pane/layout/0.2.json` | a layout |

The event schema states each field's sensitivity class in its description: `id`, `label` (cleaned
and length-capped) or `path` (relative to the agent's working folder). Prompts, tool input and output,
report bodies and Bash commands never appear in an event.

The event and layout schemas are drafts, and so is the theme format. These files are the only copy: the design spec's prototypes read them, and an edit to a
contract starts here. The theme schema (`https://uluops.ai/schemas/agent-pane/theme/0.3.json`) is
`@uluops/agent-pane-theme`'s, with the validator. The theme format freezes at the public release, not before.

To load a schema, install this package in your project (`npm install @uluops/agent-pane`) and import it with its type: `import event from '@uluops/agent-pane/schemas/event-0.3.schema.json' with { type: 'json' }`.

## Develop

[DEVELOP.md](DEVELOP.md), in the repository, has the build, the tests, how the plugin is made, and what the numbers in
code comments refer to. `CHANGELOG.md` records changes from the first publish on.
