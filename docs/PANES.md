# Reading the views

What every part of the dashboard's list, a pane and the view line means, and how each gives way when the terminal is
small. The README's [What the marks mean](../README.md#what-the-marks-mean) has the glyphs (the recorder's are
[here](#the-recorder)), and its
[dashboard](../README.md#the-dashboard) and [follow](../README.md#follow-one-session) sections have the keys.

[Dashboard list](#the-dashboards-list) · [Rows](#rows) · [A pane](#a-pane) · [View line](#the-view-line) ·
[Sessions](#the-sessions-command) · [Which session](#which-session) · [Off a terminal](#off-a-terminal) ·
[Plugin notices](#the-plugins-notices)

Each agent is a pane, drawn at one of five [sizes](#size). Below, "on a narrow pane" means the pane's own width,
whatever the terminal's.

## The dashboard's list

### What waits on you

`WAITING ON YOU` holds the sessions asking and those whose turn it is. With none, its rule stays and says
`nothing waiting in the last 1h` (your `--since`), so the list below does not jump. A session quiet for longer than
that is not listed, and may be waiting for your next message. Where the list can't vouch for `nothing waiting`, the
rule says why instead:

| The rule says | Because |
|---|---|
| `can't see who is asking: hooks are off` | no hook can record a prompt: not installed, not running, or `disableAllHooks` set in your settings. Not shown when every session listed has ended |
| `nobody asking · some sessions here can't show your turn` | a session listed can't show `›` (see [below](#when-the-marks-mislead)). With hooks off, the line above shows instead |
| `nobody seen asking · the hooks may be missing some` | the header says `hooks changed` or `hooks unknown` |
| `nobody seen asking · n sessions unknown` | that many are not read yet, failed to read, or have a hook fault |
| `nobody seen asking · n project folders not read: agent-pane sessions` | folders refused, or links to a folder elsewhere; that command names them |
| `nobody seen asking · one from before the hooks went in would not show` | a session listed has written nothing since `settings.json` last changed, and a question it already had up was not recorded |

The dashboard does not see the prompts the [plugin](../README.md#in-a-claude-code-session) shows.
`EVERYTHING ELSE` holds the rest, ended sessions folded into one line at its foot.

### When the marks mislead

The header counts asking only. The marks read silence and the transcript, so they can mislead:

- A session killed (`kill -9`, a crash) writes no end. It reads open, `›` if it died at its turn, or `◌` if an agent
  was running; a prompt it died at stays asking, and counted, for 24 hours from the prompt, since an age cannot tell
  a dead session from one waiting overnight. That is why `◌` is not counted: it is mostly a killed session.
- `›` stays from your prompt until the reply's first line, a few seconds. It shows falsely while the turn waits to
  resume on something other than an agent or a young background command: a hook, a scheduled task, or a background
  command older than 10 minutes. A younger background command holds `›` off, so a server started in the background
  delays it by up to 10 minutes.
- Claude Code Desktop, VS Code and Remote Control sessions write no turn-end line: they never show `›`, and after each
  turn read `●` for 10 minutes, then open. With one listed and none waiting, the list says
  `nobody asking · some sessions here can't show your turn` (with hooks off, it says they are off instead).
- `⏸` in the main thread can go early: with two calls in one message, the result of the one that needed no permission
  is taken for the answer to the other's prompt (see [docs/HOOKS.md](HOOKS.md#what-they-do)). Until you answer it,
  that session does not read as asking.
- A reply you stop with `esc` may write no turn-end line either, so that session may not show `›`. Until its next
  prompt or reply the list says `nobody asking · some sessions here can't show your turn`.
- A quiet header also reads quiet when prompts are approved unread or permissions are widened: it counts prompts
  standing, not risk taken. An agent looping on a failing command keeps writing and reads `●`.
- A lone `esc` is told from an arrow key by where the terminal's input chunk ends, so on a slow link a split arrow key
  can take you back to the list.

### A row

After its mark: the session id's first eight characters; its title (Claude Code's, else its folder, cut keeping the
tail); what it needs with the age that matters (`main ⏸ BLOCKED 40s`, `› your turn 4m`), or `⚠ hooks failed to
record` and the like for a hook fault, or a muted `✖ error`, or on an at-work row the newest working agent
(`Explore +1 working`); `n running · n finished`; the agents' tokens (`412k agent tok`, the main thread and cache reads
left out, so a session that worked inline reads cheap); and how long since anything of it was written. A waiting row
leaves that last age blank. Rows run asking, your turn, stalled, at work, open, newest started first within each. A
narrow terminal gives up the tokens first; the mark, id and need stay.

**Second lines.** An asking row says who asks and who is working (`main thread asks · working: Dieter Rams,
chain-tracer, Explore`). A your-turn row with agents back since your last prompt says what came back (`turn over ·
3 back since your prompt, 31 reported · last: docs-validator, 13 reported`), in the grid's findings words
([Findings](#findings)), with `31+` a floor when some were not counted. Below 120 columns they take short forms. When
the terminal is too short for them all, the asking rows' go first, then the rest, and the rule reads
`WAITING ON YOU · no room for details`.

**The header** replaces the view line while the list shows: `⚠ n asking` with the newest prompt's age,
`n your turn`, then the fleet strip, one glyph per row not ended in the list's order (the marks, `–` open, `◇` a row
failed or with a hook fault), so a short terminal still shows what asks when its rows have scrolled off. Hook notices
are the view line's ([The view line](#the-view-line)), as is a theme that did not load, and `n unknown` after the
window counts the rows the header cannot vouch for: not read yet, failed, or with a hook fault.

**The window and the rest.** The window is `--since`, default `1h`, read as `agent-pane sessions` reads it (an age in
whole units, rounded down), by when anything of a session was last written: its transcript, a subagent's, or its hook
spool. A session asking stays listed past it for 24 hours from its prompt. At most 20 rows show, those waiting first,
then stalled and faulted ones; `+n older` counts the rest. The headless row (`3 headless`, a count of sessions run
without a terminal, which Claude Code marks with an `sdk-` entrypoint; the `n running` beside it counts their agents)
sits by its worst session's state, under `WAITING ON YOU` when one asks; the ended fold (`+ 2 ended`) is last. `⏎`
opens either. `counting` and `n agents` mark a session not read yet; `~` on a count or sum marks an estimated meter or
a session not read since; `⚠ failed to read` a session whose files could not be read, tried again when they grow (at
most once a minute) or when you enter it; `⚠ view failed` a grid that could not be drawn, tried again on entering. Old
hook records are cleared as [docs/HOOKS.md](HOOKS.md#what-they-do) says.

## Rows

When agents are drawn as rows, the rows read as a table under a heading:

```text
dd2dec1b -Users-me-project · 0 running · 17 finished   q quit
  agent                       status  tokens  cache  findings
  o workflow-synthesis #2     ■ done  148.9k    94%  not counted
  o circumvention-forecaster  ■ done  165.9k    95%  not counted
  o docs-validator            ■ done  ~79.5k    79%  8 reported
```

Each column is as wide as its widest cell over every agent in the view, shown or not, so the columns hold still as
agents finish and scroll; a name past 32 cells clips. A narrow terminal drops whole columns, the share first, then
findings, then the total.

## A pane

### Size

There are five sizes, smallest first: a row (one line), a tile, a card, a `standard` pane and a `focus` pane. Panes
take the largest size at which they all fit. Finished
agents drop to rows below when that gives the live ones a larger size (one that stopped on an error keeps its space,
because it needs attention), and an open pane is always drawn at `focus`. A pane's size follows the terminal's width
and height, never what the agent says. When even rows don't all fit, the view line counts the rest.

### The open pane's header

At its left is the agent's sprite, 12 cells by 6 rows: the body of its kind (analyst, validator, explorer and so on,
or a circle for an agent the package doesn't know) with its theme's emblem over it, the body dimmed when done, red on
error, and blinking while it waits on you. A theme with an icon draws the icon there instead, at 24 cells by 12 rows
when the pane is 64 columns or wider inside, and reduced to 12 by 6 narrower; the icon keeps its colours whatever the
state, which the state cell says.

Beside it, the first row holds the title, `#2` when agents share a title, the name Claude Code reports, the version
and the model the agent ran on (`2.5.2 · opus-5.5`, from its first response; an id with no short form is drawn whole;
an agent that switches model mid-run shows the newer one, unmarked), and at its right how long the agent has existed
(`10m 41s`: from its spawn to its stop, or to now while it runs) and its state. The first row is always one row.
Nothing on it reaches the elapsed time's or the state's columns. As the pane narrows, on a themed pane the harness's
name is cut first, from the right, and goes when fewer than 3 cells are left for it; then the title is cut to 8 cells
before the model goes, and to 3 before the version goes.

Then the epigraph, or on `error` what went wrong; the task; the counts (`ACTIVITY 29 tools  0.0s waited  FILES 3`);
while it runs, what it is doing (`› Grep 41s`); the read and write tally; and the tokens
(`TOKENS 36.5k · cache read 56%`). On a terminal of about 154 columns or more, the token bar and its legend sit on the
tokens row; narrower, they draw under the band. Below about 54 columns the sprite's space goes and the header is the
plain one, with the time before the state. Rows change only when the state changes or a fact arrives (the task, an
epigraph), so the band does not move as numbers grow. An agent quiet for 6 hours, even one holding a prompt, has its
time end at its last event: the time drops back there, and the state beside it says why (`◌ STALLED 6h`,
`⏸ BLOCKED 7h`).

A definition's version is printed only where agent-metrics is installed and its spawn record
(`~/.claude/agent-metrics-spawns.jsonl`) says the file that ran is under `~/.claude/agents`; both are read under `HOME`,
whatever `CLAUDE_CONFIG_DIR` says. A repo's own agent, even one named like yours, prints none. The model is read from
the transcript, so an agent has one from its first real response: it is what the API answered with (`message.model`),
not the `model:` the definition or the `Agent` call asked for. An agent whose only responses are Claude Code's own
`<synthetic>` (API errors) shows none.

### Under the band

While the agent runs: the file ledger's rows (its count is on the counts row above), then
`FINDINGS pending   REPORT pending`, or `REPORT ready` for a woken agent that has one, then the token bar and its
legend when they are not beside the sprite. A stalled agent with no report shows its last text there instead. Once it
stops: its verdict, the findings under their caption, the ledger's rows, the report rule
(`— REPORT — 9.1 kB · transcript · d0b24a59 —`), the report under a label that names where it was found, and the
theme's closing line.

**Last, the look rule:** which theme drew the pane and how it was chosen, `— LOOK — socrates · by profile · shipped —`,
or `— LOOK — default · no theme matched —`. The rung is `by name`, `by profile` or `by archetype` (an archetype's plain
look, `archetype/analyst`); the source is `your file` (`~/.uluops/panes/`) or `shipped`. On a narrow pane
the source goes first, then the rung; the theme's id stays. When your theme didn't apply, this says what did.

### Where a verdict was found

Every verdict says where it was found. `(handback)` is the message the agent handed back, `(final text)` its last
text, `(transcript tail)` the end of its transcript, and `(source unknown)` a record that names none. The report under
the rule is labelled with the same word and is that source's text, or `report unavailable: source not found`, never
another's. The rule's id is the report's and is never dropped: on a narrow pane the caption goes first, then
`transcript`, then the size. The size counts in thousands, as the token meter does: `812 B`, `9.1 kB`, `1.0 MB`.

**What the agent wrote is the agent's.** The name, the task, the verdict, the file paths, the findings' titles and the
report come from the agent or from Claude Code. agent-pane removes characters that would hide or move text, cuts each
to its place, and says where a verdict was found. It does not vouch for any of it. A verdict's prefix says where the
text sits in the transcript, not that it is true: any process running as you can write to the transcript, and a
handback added after the agent stopped is read as its new report. A transcript reached through a link below the
projects folder, or swapped while it is opened, is refused (`⚠ files can't be read`); one swapped and swapped back
between the checks is not caught, which also needs a process running as you.

**Opening a stopped agent** shows its report under the rule, with its Markdown tables laid out as columns that fit the
pane, or as a record per row where columns would be too narrow to read; a table of more than 64 columns (its own fields, not terminal cells) prints as written, and
so does one very long: a report's tables may total 100,000 characters, each counted as its rows times the length of
its heading line. A stalled agent with no stop shows its last text, labelled `read with no stop`.

### Findings

Findings read `pending` until the agent's report is read (`findings pending` on a card or a row). `not counted` means
the report has no JSON block agent-pane knows, which is true of every built-in agent's report, and of any report read
from the transcript tail: a block in a tail can be a file the agent read, so a tail never counts. `reported` says the
count is the agent's own claim, read from its report's JSON block once it stops: the last fenced span that parses as a
JSON object, among the report's last 32 fences. A final block that is broken is passed over for an earlier one that
parses, which can be an example the report quoted.

That block counts the first list it carries, in the order `categories[].findings[].issues[]`, `issues[]`,
`analysis.records[]`, so issues come before records. Each finding is listed by its `title`, else its `category`; an
item with neither is named by what it carries to identify it, its id, its kind and where it is, as the agent wrote
them (`F1, EPI-FAL/H, test/a.test.ts:133`), and is `untitled` only when it carries none of those. `500+` is a report
cut at 500. The shapes counted are the ones agent-pane knows today; a later Claude Code may write reports differently.

### States

- **`◷ in tool 3m`** is a tool call open that long. With no hooks, a long build and an agent waiting on a prompt look
  alike.
- **`◌ stalled 14m`** is an agent with no event for that long and no open block, whether or not a call is open; it
  reads stalled from 10 minutes. It catches a hook-less session killed mid-call. The strip reads the same silence
  differently: a stalled agent with a call open keeps running there, because a held call writes nothing and silence
  can't tell one from a stall.
- **`■ done`** is a clean stop; `■ interrupted` and `■ session ended` say how one wasn't. A session resumed under its
  own id that ends again leaves an agent cut at the first end stopped there.

### The recorder

The recorder is the open pane's band, under the header, from the agent's first transcript line, so its first request
draws and the regions below never move down under it: an axis, four lanes over the agent's own life (`tools`, `texts`,
`spend`, `waits`), and a key naming the marks drawn. An agent seen only through a hook or a meta flag has no band until
a line of it is read.

| Glyph | Lane | Means |
|---|---|---|
| `R` `W` `B` `M` `A` `O` | `tools` | a call of this class started here: read, write, bash, MCP, agent, the rest; a cell shows the highest of them, write first |
| `▬` | `tools` | a call was open here; one still open runs to `now`, or to the stop |
| `▲` `●` `○` `■` | `tools` | the worst finding, once the agent has stopped and its findings are read, then `■`, the stop |
| `·` `∘` `✻` `▪` `█` | `texts` | the tape's marks, the highest op in the cell |
| `▁`…`▇` | `spend` | tokens spent in the cell, per second of it; the key's rate (`▇ 9.8k/s`) is the full height |
| `⋯` | `spend` | the open pane only: a request is open and no call is |
| `⏸` `═` `┄` `≈` | `waits` | a block starts here; held until an answer was recorded; until the next sign of life; still held. `no hooks` when nothing could record one |

The lanes fill the width: once the agent stops, its life is spread across every column, and while it runs the band
steps out about 6.5% at a time as it grows, so marks hold still between steps. A band never draws a cell under a
second, so an agent stopped younger than the band is wide in seconds ends short of the edge. `≥64s` left of the axis
says the record is coarser than a cell. `~` before a lane word marks it approximate (see [Totals](#totals)); before
`waits`, that every ended wait is inferred. The axis ticks at round times, at most six (`0s 2m 4m 6m 8m`), and ends at
`now` while the agent runs; once it has stopped, at how long it ran (`10m 41s`), the header's time. Past ten minutes the
ticks step by three (`30m`, `1h`, `3h`), and the end gives the exact time. At 80×24 the band takes 8 rows and the
regions below it scroll.

**Spend.** `▁`…`▇` is tokens spent in the cell, per second of it, on a square-root scale. A message's tokens are spread
over the time it was being generated, from the prompt or tool result it answers to its last line, so a long report
draws as a plateau across its writing rather than a spike where it starts; a message whose start was not read draws at
its last line. The key's rate (`▇ 9.8k/s`) is the full height: the fastest spend in one of the record's buckets, one
scale for every band on screen. A burst that shares its cell with quieter time draws below it; `—` across the lane when
the meter is stopped.

**`⋯`**, on the open pane's band only, while the agent runs with the meter on: a request is open, from the prompt or
tool result it answers to `now`, with no call open. It is read from the absence of lines (Claude Code writes none while
it waits on a response), so it says a request is open, not that tokens are flowing; spend takes its cells back once
the message lands, and an API error ends it.

**Grid panes share a clock.** Agents whose lives overlap form a wave and share one axis, so a column is one moment in
every pane of one size. An agent joins its wave from its first transcript line, in its first request, whether or not it
ever calls a tool. `■` marks each agent's own stop, and a woken agent's wave starts at its wake. Grid `focus` panes draw
the full band.

**Strips.** Smaller grid panes draw the recorder as a strip, with no lane words and no `~` of their own. A card or
`standard` pane pins spend over tools to its last two rows, with the axis in its bottom border; `↓ N more` there instead
means lines were lost below. A tile draws the tools lane alone, where it has a row for it. One key serves every strip:
in the first free row below the grid, or behind `?` when there is none.

### Cards and standard panes

A card draws the agent's sprite as the open pane does. So does a `standard` pane (the size between a card and the open
pane, when a few agents share a large terminal), with its usual header beside the sprite. Beside it: the title (`#2`
when agents share one), the state, the task in two rows, the tokens (`46.3k  cache 63%`) and the findings count with a
count per mark (`3 reported  ▲1 ●1 ○1`). A mark counts every severity that draws it, so `▲2` may be one critical and
one high; the least severe mark drops first when the row is full, and the count never does. Under the space: the read
and write tally, then the verdict with where it was found (`(handback) One medium.`), or on `error` what went wrong, or
what the agent is doing, or `—`. The strip takes the last two rows, and a taller card has blank rows above it. A
theme's state word too wide for the card is drawn as the pane's own (`■ DONE`). A card draws no epigraph, no harness
name, no version and no model: open the pane for those. A `standard` pane draws the model after its version only when
the pane is about 47 cells wide or more, so that it does not come and go as the state word changes.

**The title** is the theme's `display.title` when it has one, else the name Claude Code reports for the agent. A theme
binds to the reported name, not the title. Where the two differ, the `standard` pane shows the reported name under the
title, and the open pane beside it while there is room.

**The cursor** is on one pane: the one `→` `←` move between and `⏎` opens, drawn with a `━` border.

### Totals

`~` marks a value agent-pane could not count exactly: records were skipped, a counter was approximated, or a wait's end
was inferred. Read it as approximate, not as a floor. `—` is a value that isn't known: not read yet, or nothing could
record it (a wait, with no hooks).

### Colour

Colour is drawn at 16, 256 or truecolor by what `TERM` and `COLORTERM` say, and not at all with `NO_COLOR` or
`TERM=dumb`. `--plain` changes words, not colour. Each colour means one thing:

- **The state** (`● ◷ ■ ⏸ ◌ ✖`) has fixed colours, whatever the theme, so a state's colour is the same on every pane,
  though a theme may word it: working, in a tool call and done on dark grey, blocked on yellow, stalled on orange,
  error on red.
- **The accent** is the agent's own colour, from its theme. It marks who the pane is and the pane's marks: the glyph,
  the sprite's emblem, the title and its `#N`; the captions; the meter's bar and its key's blocks; the finding marks
  `▲ ● ○` and the action marks `›` `⏸`; a theme's closing line; and the cursor, as its pane's border and a row's `▸`.
- **Muted** is for the words a count is counted in (`tools`, `waited`, `read`, `written`, `cache`, `cache read`, a
  tally's `bash`, the meter's and keys' names, `more`) and for quiet words: the version, the model and its ` · `, the
  epigraph, the harness's name, the row list's heading, and the report rule's dashes and `·`.
- **The text colour** is for everything else: the task, every count and value, `reported`, `ready` and `pending` (they
  say how far a count has got, not what it counts), a finding's title, the verdict, an error, the report's size, store
  and id, and `—` for unknown or for no action yet.
- **The recorder's band and strips** take no colour.

Where those colours come from depends on what the pane stands on:

- **A dark theme's open pane** stands on the theme's own ground: the text colour is the theme's `ink`, muted is its
  `muted`, and its accent is always drawn, since the theme's own checks hold it readable on that ground.
- **Everything else stands on the terminal's background:** every other pane, every row and card, and the open pane
  when its theme is light or it has none. There the text colour is the terminal's own, muted is a fixed grey, borders
  are grey, and the theme's `ground`, `ink` and `muted` are not used. A terminal does not say what its background is,
  so it is taken to be dark, and a theme's accent is drawn there only where it reads at least 3.0:1 against a dark
  reference (see [docs/THEMES.md](THEMES.md#what-the-palette-leaves-undrawn)). Where it doesn't, the accent's words and marks take the text
  colour and the cursor's border and `▸` take grey; the cursor's pane still shows by its `━` border. A pane with no
  theme has no accent and is drawn the same way. On a light terminal the same colours are drawn, but the check was made
  against the wrong background, so an accent it kept may read faint.
- **At 16 colours** nothing is grey: grey borders and muted words take the terminal's text colour, and a dark theme's
  open pane draws its muted words in its `ink`, because some terminal themes use the 16-colour grey as their
  background, where a grey word would vanish.

## The view line

The last line of `follow`, and of a session entered from the dashboard. `⚠` marks something to look at. With more than
one, the slot turns every four seconds and says which it shows, `(2/3)`. The rest is information, shown only when
nothing is wrong. One too long for the line is cut in its middle, so it keeps its start, what to run (the part after
its last ` · `) and its `(2/3)` where there is room for both; on a narrower line, or with no ` · `, it is cut at its
end and keeps its `(2/3)`. The dashboard's header cuts one the same way. `main ⏸ BLOCKED` and `⚠ n asking elsewhere`
are not notices: each shows whenever it holds.

The right edge holds the date and time the screen shows, `2026-11-20 16:42`, in local time. Live it is now; while
`catching up` it is the newest moment read so far, so it says when that screen was true. It gives way to everything
else on the line: when the date doesn't fit, it shows the time alone, `16:42`, and a narrower terminal or a long notice
drops it.

| It says | Meaning |
|---|---|
| `main ⏸ BLOCKED 20s` | a prompt in the main thread, which has no pane; shown ahead of anything else (see [docs/HOOKS.md](HOOKS.md#what-they-do)) |
| `⚠ 2 asking elsewhere` | in a session entered from the dashboard: how many other listed sessions are asking. It follows `main ⏸ BLOCKED` and comes before any notice. They are at the top of the list, which `esc` returns to once no pane is open |
| `⚠ if you just upgraded, h re-pins hooks` | the hooks don't run: the package is a different version from the one they were pinned to. `h` tells the hooks to trust the code that is there now, so press it only after an upgrade you made; otherwise find out what changed it (see [Upgrade](../README.md#upgrade)) |
| `⚠ hooks not re-pinned: the reason prints when you quit` | `h` was refused; the reason, in `hooks install`'s words, prints after the view |
| `hooks: off · h installs them` | no hook entry is installed, so `BLOCKED` can't show, and a session's end shows only when its transcript records one. `h` runs `agent-pane hooks install`, with its checks, and the line goes. It shows with or without a subagent: the hooks speak for the main thread too |
| `hooks on · the next question a session asks you shows ⏸` | `h` worked; it stands for 8 s |
| `no hooks · needs npm install -g @uluops/agent-pane` | the same, from a copy that can't install them (`npx`, a linked checkout) |
| `no hooks · agent-pane hooks install says how to fix it`, `⚠ hooks refused: <reason>` | this copy is one `hooks install` refuses (writable by its group or others, owned by another user, inside a git work tree, or started from a folder since deleted), so nothing is offered; `agent-pane hooks install` says it in full, with the fix. Before you apply that fix, make sure you are the one who changed it |
| `hooks not installed: run claude once, then press h again` | Claude Code has never run here, so it has no settings folder to write to |
| `hooks not installed: the reason prints when you quit` | `h` was refused; the reason, in `hooks install`'s words, prints after the view |
| `hooks outdated: …` | the entry is in an older format and still runs. An entry from before the theme package that no longer matches this install reads `if you just upgraded, h re-pins hooks` instead, since it runs nothing |
| `hooks off: disableAllHooks is set in settings.json` | your own Claude Code settings turn every hook off, so `BLOCKED` can't show, whether or not these are installed. Take `disableAllHooks` out to have them run. A project's own `disableAllHooks` is not read: see `hooks silent` |
| `n themes overridden` | see [docs/THEMES.md](THEMES.md#writing-and-checking-a-theme) |
| `theme field dropped: …`, `n theme fields dropped` | a theme loaded without a field the word fence refused, which draws as the pane's own; `validate` names it (see [docs/THEMES.md](THEMES.md#the-word-fence)) |
| `⚠ hooks refused: code changed · if that was you, run agent-pane hooks install` | the code the hooks were pinned to is not the code there now, and it isn't an upgrade of this copy, so the hooks do nothing and no re-pin is offered. Find out what changed it before you run the command. For this copy at the same version it refuses, and says how to go on; for hooks another install wrote (a second `node`, or seen through `npx`) it moves them to the copy you run, which trusts that copy's code (see [Upgrade](../README.md#upgrade)) |
| `⚠ hooks changed · if that was you, run agent-pane hooks install` | `node`'s digest or mode moved, the owner or mode of the hooks' own `cli.js` moved, the entry was edited, or a file it needs is not a plain file. With only `node` changed, the hooks still run it on every prompt until you act; in the other cases they may record nothing, so a `BLOCKED` can be missing. After `brew upgrade node` or an nvm change, run `agent-pane hooks install`; otherwise find out what changed it, and install will refuse if another user can now change it |
| `⚠ hooks unknown: can't read Claude Code's settings.json` | the file is there and can't be made out: no permission, not a plain file, or not a JSON object in UTF-8. Whether the hooks are installed is not known. `agent-pane hooks install` says which it is and changes nothing |
| `⚠ hooks silent: a question you answered wasn't recorded` | a `BLOCKED` can be lost. The hooks read healthy, but someone answered Yes to a prompt more than 5 s ago and the spool holds no `PermissionRequest` for it. Causes: a project's `"disableAllHooks": true`, a crashed hook, a failed spool write, or a `HOME` the follower doesn't share |
| `⚠ hooks failed to record 3m ago: a BLOCKED or the end may be missing` | a hook could not write a line it was due, this long ago (see [docs/HOOKS.md](HOOKS.md#what-they-do)). This session's failures show whatever their age; one that named no session shows only when newer than the view |
| `⚠ can't read token counts · agent-pane may need an update (…)`, the same for transcript lines, tool calls, agent names and subagent files | Claude Code's transcript format changed under this version of agent-pane. What it can't read is left out, and the rest still shows. In brackets, for a bug report: the Claude Code version and the field |
| `⚠ 3 transcript lines skipped` | lines of the transcript could not be read, so what they held is missing here |
| `⚠ 4 tool blocks lost: 2 Read, 1 Agent, 1 tool result` | tool calls or results could not be read; the most-lost kinds are named, three at most |
| `⚠ 2 files can't be read` | transcript files were refused or could not be opened, so those agents, or part of them, are missing |
| `⚠ transcript gone · showing what was read` | the session's transcript was deleted or moved while open; nothing new will arrive |
| `⚠ 5 records failed to read` | records were read and could not be used. The rest still shows |
| `⚠ theme not used: <file> (<rule>) · agent-pane validate says more` | a theme file did not load, so its agent draws as the pane's own. The dashboard's header says it too (see [docs/THEMES.md](THEMES.md#writing-and-checking-a-theme)) |
| `newest session here · --session picks another`, `⚠ may be the wrong session · --session picks another` | see [Which session](#which-session) |

## The sessions command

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

One line a session, most recently active first, dated as the dashboard dates it: by the newest of its transcript, its
subagents' files and its hook records. Each line has the id's first eight characters, age, agent count, and the folder
it launched from. An age is printed in whole units, rounded down, so `--since 3d` reaches back to just under four days:
everything the column would print as `3d` or less. The dashboard's `--since` reads the same way, so its default `1h`
reaches back to just under two hours. Without `--all` it prints the newest 20 that pass the filters and says on stderr
how many older ones it left out (`31 older: --all`), so a pipe gets only the lines.

`--folder` matches the whole folder name, never part of it: a scratchpad's folder name contains your home path, so a
part match on a project's name would list every scratchpad too. The path is resolved through links and to the case on
disk, as Claude Code names the folder, and a folder since deleted still matches.

It reads `~/.claude/projects`, or `$CLAUDE_CONFIG_DIR/projects` when that is set, and only names and file times, never a
transcript's content. A folder there that can't be read, or that is a link to a folder elsewhere (its sessions are
never read), is named on stderr with the reason; when that leaves nothing to list, it exits 2. So does a
`CLAUDE_CONFIG_DIR` that names a folder that does not exist, which the dashboard and `follow` name too. A session whose
file is in two project folders is listed once, as the copy last written.

## Which session

- Entered from the dashboard, the view is bound to the row you entered, so neither `newest session here` nor
  `may be the wrong session` shows there.
- `--session <id>` wins.
- Started from inside a session, `follow` binds to it by the `CLAUDE_CODE_SESSION_ID` that Claude Code sets in every
  process it starts. The variable is undocumented, so a test checks it, but only inside a Claude Code session: the
  canary test (`test/binding.test.ts`) skips anywhere else, so `npm run verify` run from a plain terminal does not
  check it.
- The variable also lives on in anything that outlasts the session, such as a tmux or screen server started inside
  one, and every tmux pane or screen window opened there later carries it. So it counts only when a `claude` process
  is among the follower's ancestors, and a detached server isn't one. Otherwise it is ignored, `follow` guesses, and the
  view line says `may be the wrong session · --session picks another`. A tmux split takes the server's environment,
  not the caller's, so in a split `follow` guesses.
- Started anywhere else, `follow` binds to the newest session launched from this folder. That is wrong under worktrees
  and with two sessions in one folder, so the view line says `newest session here · --session picks another`, without
  a `⚠`: it is so every time, and the folder beside the id says which session it took. Use `agent-pane sessions` to
  find the one you want.

## Off a terminal

Off a terminal, `agent-pane` with no arguments prints its usage and exits 0. With the dashboard's own flags it is
refused, exit 2: one given right points at `agent-pane sessions`, which lists to a pipe, and a bad `--since` value is
refused for its format. A flag agent-pane doesn't have is refused by name when `agent-pane` alone is given it, or when
it comes first (one spelled with anything but letters, digits and `-` is not echoed). `follow` and `sessions` given a
flag they don't take print the list of the flags they do. `follow` also refuses to run without a terminal, exit 2.

## The plugin's notices

The plugin's `/agent-pane` draws a view line too, with its own notices for what it could not read. Each shows with `⚠`:

| It says | Meaning |
|---|---|
| `agents could not be read` | what the plugin holds of the agents or their transcripts couldn't be read |
| `n agents could not be read` | some agents' held events couldn't be read (`1 agent` for one) |
| `the session's end could not be read` | the session's own events couldn't be read |
| `n over 4 MiB: agent-pane in a shell reads them` | transcripts over the plugin's cap |
| `can't read token counts · agent-pane may need an update`, the same for transcript lines, tool calls and agent names | Claude Code's transcript format changed |
| `n transcript lines skipped`, `n tool blocks lost` | lines or calls of a transcript couldn't be read |
| `n transcript files refused` | transcript files were not opened |
| `n events not recorded` | the plugin failed to record them |
| `n transcripts not read yet` | left for a later pass |
| `asks could not be read`, `n asks lost` | prompts it could not record or read back |

An open pane with no report to show says why under its `report unavailable:` label: `no report text` (the turn ended
with no text), `the report could not be read`, or `transcript over 4 MiB: agent-pane in a shell reads it`.

The plugin finds transcripts under `$CLAUDE_CONFIG_DIR`, else `$HOME/.claude`, and reads at most 64 agent files and 32
MiB of transcript text in one pass; the rest wait for the next one. It passes colour as truecolor, which Claude Code
reduces to its own depth, and does not read `NO_COLOR`. Its buttons follow the screen: `o` (open) only when no pane is
open, `c` (close) only when one is, `n` and `p` only with two or more agents, and `k` only when strips are drawn. A frame
that fails to draw reads `Agents could not be drawn.`
