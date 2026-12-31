# Develop

For someone changing agent-pane. This file is not in the npm package.

```bash
npm ci
npm run verify   # typechecks, build, tests, the engine types, and a real pack-install-run of the tarball
npm run test:mutants   # the hand mutants, on a temp copy: run when a stage changes; all of them take most of a day
npm run test:mutants -- src/fold.ts      # one file's, or any whose name holds the text
npm run test:mutants -- --shard=1/4      # the first of four parts, to run side by side
npm run test:mutants -- --log=m1.jsonl    # writes each result as it lands; the same command goes on after a stop
```

## Install a build

To run a build of the repository as a global install, install its tarball. No npm login is needed: its one dependency
is public.

```bash
git clone git@github.com:Uluops/-uluops-agent-pane.git    # private for now
cd ./-uluops-agent-pane                                    # ./ since a leading - reads as an option
npm ci
npm run build                                              # npm pack does not build
npm pack                                                   # writes uluops-agent-pane-<version>.tgz
npm install -g ./uluops-agent-pane-*.tgz
agent-pane --version
```

`npm link` and `npm install -g .` won't do: both leave a link to the checkout, which `hooks install` refuses. A new
build is a new version to the hooks, by its build stamp ([docs/HOOKS.md](docs/HOOKS.md#re-pinning-after-an-upgrade)).

## Shipped data

The themes, archetype bodies and profiles are generated or taken, never edited here:

```bash
node scripts/take-handoff.mjs <folder>   # a sprite studio hand-off into themes/, archetypes/, handoff-manifest.json
npm run gen:profiles -- <checkout>       # profiles.json from an uluops-agent-workflows checkout's ADL corpus; prints who joined or left
npm run gen:shipped                      # src/shipped.ts from profiles.json, archetypes/ and themes/
```

`take-handoff` refuses a hand-off whose files don't match its manifest, or that lists an entry the
studio has not published or whose gates did not pass, and writes nothing then. After a take, the new
manifest's hash goes in `test/shipped.test.ts`, which pins the one this package acknowledged. Two steps are in other
repositories, and nothing here can see whether they were done: the spec's row D326, and `@uluops/sprites`, which is bumped to
the same hand-off. The script prints both.
`build:plugin` refuses while `src/shipped.ts` is stale against its sources, and `test/shipped.test.ts`
fails then too: run `npm run gen:shipped`.

## Reading the comments

The design spec is in a private UluOps repository, `uluops-specifications`, under `specs/cross-repo/drafts/agent-panes/`; build
units are its §11. What the code cites:

| Citation | Where it is |
|---|---|
| `D123` | a row of the main spec's decision table, or, for some, of the recorder's: the two share one count |
| `DB-12` | a row of the dashboard spec's |
| `recorder spec §6`, `layout §5` | the sibling specs in that folder |
| `PC-4`, `U20`, `R3-5` | build units of the checklist there |
| `ship run #73` | a run of the ship reviews on this repository, tracker project `-uluops-agent-pane` |
| `run #73`, `review run #73` | a review of a spec or a build unit, tracker project `agent-pane-spec`. The two count separately, so one number can name two runs |
| `probe/…` | a measurement script in that folder, not in this repository |
| `tracker 42a2cc33`, `issue 642a7df1` | an issue in the UluOps tracker, by the start of its id |

## The in-session pane

`plugin/` is the second front end (spec §11.1, D313): a Claude Code plugin whose hooks module
draws the pane beside the chat. A hooks module imports only its own plugin's files and has no
Node, so the plugin carries a copy of the core, built from `src/`:

```bash
npm run build:plugin                 # build, then copy the import closure of frame.js, adapter_a.js, catch_up.js, pane_r3.js and press.js to plugin/hooks/core/
claude plugin validate .             # the marketplace file only: passes with plugin/hooks/core missing
claude plugin validate plugin        # the plugin: what the engine would refuse; "Validation passed" (an icon warning is expected)
claude plugin test plugin            # plugin/tests, run in the hooks runtime; "N pass, 0 fail" (`prepublishOnly` runs it too)
claude --plugin-dir "$PWD/plugin"    # a session with it loaded; then /agent-pane
```

`claude plugin test` refuses in a folder Claude Code has not trusted, with a message telling you to run `claude` there
once. `prepublishOnly` runs it last, so a publish from a fresh clone stops there until you have.

`plugin/hooks/core/` is build output, and it is committed: a marketplace install reads the plugin
from git, with no build step. `test/plugin-core-fresh.test.ts` fails when the committed copy is not
what `build:plugin` makes from the current `src/`, a file missing or extra included, so run
`npm run build:plugin` and commit `plugin/hooks/core/` with any change to `src/` it reaches. `build:plugin`
also writes the plugin's version into `plugin/.claude-plugin/plugin.json`, derived from the plugin's files
(`scripts/plugin-version.mjs`), and `test/plugin-manifest.test.ts` fails when it is stale: `claude plugin
update` compares versions, not commits, so a plugin change at an unchanged version reaches nobody who
installed it.
`build:plugin` derives what it copies by walking imports, and refuses, copying nothing, when the
closure imports anything but its own files and `@uluops/agent-pane-theme`, holds an `import()`, or names a
global the hooks runtime lacks (`Buffer`, `process`, `console`, `setTimeout`). A global read through
`globalThis` is not caught. The theme package is copied too, from this checkout's `node_modules`, into
`plugin/hooks/core/agent-pane-theme/`, and the copied modules name it by that relative path: the hooks
module can't install a dependency, and the subfolder keeps its `width.js` apart from the pane's `cells.js`.
`test/plugin-closure.test.ts` holds those refusals.

The engine's API types are pinned in `engine-types/`, beside `plugin/` so installers do not receive them (the declarations Claude Code 2.1.354
writes; the build is read from their first line), since the engine writes its own copy only beside a
plugin it has loaded. `npm run typecheck:plugin` checks `plugin/` against the pin, and `build:plugin`
takes the runtime's globals from it. The mod API may change between releases, so `npm run check:engine`
asks `claude --version`, and on a newer build type-checks the plugin against that build's declarations:
it fails when the plugin no longer fits them, and says so, exiting 0, when they fit or are not on this
machine yet (`--strict` fails those too). A build's declarations appear once it has loaded the plugin
(`claude --plugin-dir "$PWD/plugin"`), or the plugin-authoring skill. `npm run pin:engine-types`
moves the pin to the installed build, after the same check. `npm run verify` runs both; `prepublishOnly`
also runs `check:engine --strict`, so a publish needs `claude` and that build's types on the machine.

What the pane knows comes from the engine, not the transcripts (Adapter A, spec §5.1, D316):
`src/adapter_a.ts` turns `agent.spawn`, `turn.start`, `turn.step`, `tool.call`, `turn.complete` and
`session.end` into the same events `normalize` makes, and the plugin keeps them per agent in `$.state`
(declared in `plugin/types/index.d.ts`), which outlives a hot reload. An agent that started before the
plugin loaded, or before a reload, was never seen spawning, so it is caught up from its transcript
instead (`src/catch_up.ts`, R3-3): read whole over `$.fs`, through the same shape gate and `normalize`
the terminal dashboard uses, when you open the pane (`/agent-pane`) and again when that agent's turn
ends. Never at the session's start, which waits for the plugin's hook. Each agent has one source: an agent
the engine reported is never read from its file.

Catch-up reads the session's folder under `$CLAUDE_CONFIG_DIR/projects`, or `~/.claude/projects` when
that is unset. One pass reads at most 64 agent files and 32 MiB, newest first, and leaves the rest for
the next pass. One `$.fs.read` takes at most 4 MiB and the plugin makes one a file, so a larger transcript is never read here; the terminal's
`agent-pane` reads it by offset. An agent file that is a link, a FIFO, or resolves anywhere but its own
path is refused, and so is a session folder that resolves elsewhere.

The pane draws the terminal dashboard's own frame (`src/pane_r3.ts`, R3-4): the same layout, rows,
open pane and colours, fitted to the pane's body, down to the 28 columns VS Code docks it at. Colours
are passed as hex and the host reduces them to its depth. The view line says what was counted and could
not be shown: transcripts too large to read, files left for a later pass, refused files, and events the
plugin failed to record. For an agent read from its transcript it also says, as the terminal does, how many lines were
skipped, how many tool blocks were lost, and what a changed format hides; that agent's totals then read `~`. An agent read from its transcript says `from transcript:` before its task. In an
agent's name and task, `⏸`, `⚠` and `~` are drawn as `U+FFFD`, so only the state cell carries them (D320). The
main thread is not an agent here. A hook that fails to record an event counts it and lets the spawn, tool
call or turn go on. It does wait for each write to be answered, so an engine slow to answer holds the call up;
no live session has been seen to do that. A write holds an agent's latest events, 200 at
most, and older ones are kept in pages, so its cost does not grow with the agent's length: about 3 ms a tool call in
Claude Code's plugin test runtime, from the first call to the 4,000th. The cost in a live session has not been measured. The plugin was last run live on Claude Code 2.1.354, a trial of 0.1.0 on 2026-12-31 (panes for running and finished agents, agents started before it loaded, a resumed session) that measured nothing; on later versions only its tests have run.

The pane draws again when something happens and, while an agent runs, every 10 seconds, so an agent that has gone
quiet reads `STALLED` in time and its ages move. The terminal draws every second. Each draw reads every event held. The
frame alone, in Node on an M-series Mac: 2 ms at 2,000 events, 6 ms at 12,000 over 3,000 files, 87 ms at 160,000 over 40,000.
In the plugin's runtime, reading the events out of `$.state` comes on top. The 10-second redraw has had no live run: it was
tested in the plugin's test runtime alone, and so were the pages an agent's older events are kept in. With no agent running
the pane draws on events only, so how long ago one finished can lag. An agent whose transcript was too large to read is
drawn for until an hour after its last write, since nothing held says whether it ended.

An open agent shows its report as the terminal's does, once it has stopped (or with no stop, labelled as
read with no stop, once it stalls): an agent the engine reported takes its report from its turn's result
text, one read from its transcript from the transcript itself, both cleaned and cut at 1 MiB as the
terminal cuts them, with the verdict and findings the terminal reads from the same text. The engine gives
only the result text, so a live agent's report is labelled `final text` even when the agent handed back.
An agent whose transcript, or what is read from it, is over 4 MiB says `report unavailable: transcript over 4 MiB: agent-pane in a
shell reads it`.

`⏸` needs no install here: the plugin's own `PermissionRequest` hook records each prompt you are asked,
on the agent it asked about, including one read from its transcript. A prompt a settings hook of yours
answers itself is no prompt (nobody was asked), and neither is an `auto` mode call the classifier allows:
neither shows. `⏸` clears when the asked call finishes (the same tool and input), or at that agent's next
request; another call finishing does not clear it. So `waited` is counted, from the prompt to the call's
result, as the terminal counts it, the tool's run included. Main-thread prompts are not drawn here. A prompt
the plugin failed to record is said on its own, `N asks lost`.

The plugin writes no files. The terminal dashboard and `follow` show a session's `⏸`, and an end no transcript
records, only from the [hooks](README.md#hooks), with or without the plugin.

## When scrolling lags

Scrolling an open pane with the wheel has lagged three times, from three different causes, each fixed in
`src/tty.ts` or `src/cells.ts`. The symptom looks the same each time: the pane keeps moving after the wheel
stops, or moves in chunks. A fourth entry below is not lag but flicker, in the same place and from the same
kind of wheel traffic. Measure before changing anything, with the two scripts in `scripts/lag/`:

```bash
node scripts/lag/draw_cost.mjs "$PWD" 200 60          # CPU: the dashboard's step, a draw, a scroll step
python3 scripts/lag/scroll_burst.py "$(command -v node)" dist/cli.js follow 200 60 600 0.002 <session-id>
CHUNK=1024 NAP=0.005 python3 scripts/lag/scroll_burst.py …   # the same, behind a terminal that drains slowly
```

Run `scroll_burst.py` with the installed `dist/cli.js` and a candidate's, on the same pinned session, and compare
frames, bytes and settle time. Pick a session whose open pane is long enough to scroll. A short pane makes
every frame equal to the last, and equal frames are not written.

| When | Symptom | Cause | Fix |
|---|---|---|---|
| 2026-11-12 | output ran on for seconds after a burst of keys, getting worse the longer they came (iTerm2, 190×40) | a frame the terminal could not take whole was retried with a back-off whenever any of it was still held, so a terminal that drains steadily but slower than one frame per try fell further behind | `descriptorScreen` backs off only when a try wrote nothing, and keeps one frame waiting, the newest |
| 2026-12-10 | the text near the edge moved at once and the rest followed in chunks | each draw re-wraps the open report, and `wrap` was quadratic in a line's length: a draw took longer than the gap between wheel reports, so reports piled up and each read carried several | `wrap` and `pieces` carry the line's width; `width` skips the regex below U+0300. `draw_cost.mjs` shows it: a scroll step went from 15.5 ms to 2.8 ms |
| 2026-12-12 | the pane kept scrolling after the wheel stopped, from the dashboard into a session | every wheel report drew a whole frame (about 17 KB at 200×60). A trackpad reports every 2 to 8 ms, so 600 reports wrote 166 frames, 2.7 MB, in 1.3 s. iTerm2 reads that as fast as it comes and paints it later, so the "newest frame wins" rule never engaged and every stale frame was painted. `draw_cost.mjs` read about 2.5 ms a step, and `scroll_burst.py` with a fast reader settled in 35 ms, so neither the CPU nor the pty was behind | key and wheel frames are held to one per `KEY_DRAW_MS` (16 ms), with every key still applied at once and the newest state drawn when the wait ends; a frame equal to the last is not written. The same burst wrote 14 frames, 220 KB |
| 2026-12-21 | rows below flickered blank at random places on each wheel turn (iTerm2 3.7.7 inside tmux 3.6a) | each row was written as `ESC[2K` and then its text, inside a synchronized update (DEC 2026). tmux's default `terminal-features` has no `sync`, so it dropped the mode and iTerm2 could paint between a row's erase and its text, which shows the row blank. This is the 2026-12-02 bug again where the wrapper does not reach it. Not lag: `draw_cost.mjs` and `scroll_burst.py` read normal | `paintScreen` erases nothing: every row is written to the full width of the screen over the last frame (`screenRows` drops trailing blanks, so it pads them), and the closing `ESC[J` is gone with the erase. No blank state exists, honoured or not. Held by the frames-with-sync-ignored tests in `test/tty.test.ts` |

How to tell them apart: if `draw_cost.mjs` shows a scroll step near or over the gap between wheel reports
(2 to 8 ms), the cost is CPU, as on 2026-12-10. If the CPU is cheap but `scroll_burst.py` writes about a frame
per report, the terminal is being flooded, as on 2026-12-12. If the throttled reader settles slowly while the
fast one does not, look at `descriptorScreen`'s retry, as on 2026-11-12. The 2026-11-12 and 2026-12-12 fixes
are held by tests in `test/tty.test.ts` and by mutants in `test/mutants.ts` (search `FLUSH_MS` and `scroll
lag`). The 2026-12-10 fix is not: the wrap tests hold what `wrap` returns, not how long it takes, and a timing
test would be flaky on a loaded machine, so `draw_cost.mjs` is its only check.

Two changelogs. `CHANGELOG.pre-release.md` is the development record from before the first publish,
review provenance and all, closed at 0.1.0; it stays in the repository and does not ship. `CHANGELOG.md`
records changes from the first publish on.

## Contracts

`schemas/event-0.3.schema.json` and `schemas/layout-0.2.schema.json` are the only copy: the design spec's prototypes
read them, and an edit to a contract starts here.
