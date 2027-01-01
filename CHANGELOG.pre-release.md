# Pre-release changelog

The development record of `@uluops/agent-pane` from its first commit to its first publish: what changed,
why, and what it replaced, with the design spec's decision numbers (`D…`) and the reviews that led to
each change. It is for developers. It stays in the repository and does not ship in the package.

It closed at the first publish, 0.1.0. From then on, `CHANGELOG.md` records what changes for people who
install the package.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-31

### Added

- **A fault too long for the line keeps what to run and its counter** (ship run #85, anxiety F1 and F8). At 80 columns
  the view line cut a long fault from its end, so `⚠ hooks refused: code changed · if that was you, run agent-pane
  hooks install (1/2)` lost the command, the `(1/2)` and the counts; the dashboard header never cut a fault, so it ran
  to 117 cells and the terminal cut the same things at the edge.
  - Both now cut it in its middle (`fitNotice`): the counter whole, the command after the last ` · ` kept to its end,
    and the head kept from its start, at least 16 cells, ending on a whole word unless that would drop more than a
    stub (a file's name is kept). With no room for head and command, it is cut from the right and the counter stays.
  - A fault takes the room the counts had in the view line (D135); in the header it comes after every other narrowing
    step, and only with 16 cells or more for it (under that the whole one stays, its start on the line, as before).
  - A cut notice is not said, as before, so `h` never acts on one it did not show whole. Information notices are cut
    as they were.
  - The header's 80-column tests used notices that fit (F8). New ones do not, at 80 and in both front ends; two tests
    that held the old behaviour (a fault past the edge at 40 columns, a fault whole at 80) now hold the cut. Each new
    test failed on the old code; six standing mutants are killed.
- **A file is looked at again after it is opened, so a link swapped in for the open is caught** (ship run #85, F-4;
  Alex ruled it narrowed, not conceded, 2026-12-30). Both readers checked a file and then read it in separate calls, so a
  link swapped in between them, at the file or a folder above it, was read (D98 conceded this, §9.1).
  - Terminal: `safeOpen` now looks the path up again after the open and refuses it as `changed` unless it leads to the
    same file (device and inode). For transcripts and `meta.json`, spelled under the projects root, it
    also refuses a path with a link below that root: the path must resolve to the root's real path followed by the rest
    of its own spelling. The root is resolved at each check, because it may be reached through a link (D91) and may not
    have existed when the dashboard started; the first version of this fix compared against the spelling resolved at
    start, so a linked config folder with no `projects/` yet saw every transcript refused until a restart (ship run #87,
    public-interface I-1, reproduced; a test fails on that version). Not for the spool, themes or install. A transcript
    reached through a project folder that is a link to another under the root was read through it; it is now refused,
    as D113 already said.
  - Plugin: catch-up stats the file again after the read and refuses it unless it is still a file at its own spelling,
    and what was read lies between its size before and after (a transcript only grows; text holding U+FFFD is let
    through, since its length no longer counts bytes). The engine gives no file identity.
  - Not caught, and stated in README and the code: a swap undone between each of the calls, or a file of a fitting size,
    or, in the plugin, one whose text holds U+FFFD.
    Both need a writer running as you, which can write what the pane reads anyway.
  - Tests swap a folder for a link during the open and back, leave a link on a canonical path, and bind a transcript
    through a link; the plugin's swaps a file in and back and leaves a link above it. Each failed on the old code; three
    standing mutants and two hand-run plugin mutants are killed. Ship run #87 added: a root reached through a link or
    made after start (fails on the first version of the fix), an agent file and a meta.json reached through a link put
    in after the folder check and taken away after the look again (only the spelling check can see it), and, in the
    plugin, a test double that sizes files in bytes as a stat does, a non-ASCII transcript, one appended to after the
    read, and text holding U+FFFD. Four more standing mutants and three hand-run plugin mutants are killed.
- **A flag the pane does not have is refused by name; the docs say what a title is** (ship run #85).
  - `agent-pane --bogus` got the dashboard's usage and `-x` got `no such command`, neither naming the flag. Both now do,
    on a terminal and off it, exit 2. Only a flag spelled with letters, digits and `-` is echoed (§7.4).
  - README and `docs/THEMES.md` said the title is the name Claude Code reports and a theme binds to it. A themed pane is
    titled by the theme's `display.title` when it has one; a theme binds to the reported name.
  - README said a bad `--since` off a terminal points at `agent-pane sessions`. It is refused for its format.
  - README's hooks section now says what `docs/HOOKS.md` does: the seven-day removal reads the age and then removes, so
    a session waking in that instant can lose the line its hook writes.
  - CI needs no `NPM_TOKEN`: the theme package is public.
- **The theme package is pinned at 0.3.0, which is public** (it was 0.2.1, restricted). Installing the pane still needs
  an npm login for `@uluops/agent-pane` itself, no longer for its dependency; README Install and `docs/THEMES.md` say so.
  0.3.0 changes no schema or export (theme CHANGELOG). It adds its own nesting limit: any object at level 32, even an
  empty one, is `nested more than 32 levels deep`. The pane's guard in front of it waited for a value one level further,
  so an empty array at level 32 was skipped as `schema` instead of `nested too deep`. The guard now draws the line where
  the validator does, and a test holds both sides of it.
- **A long agent no longer stalls the views; a session opens on the agent that asks** (ship run #84).
  - Each agent's files, open calls, prompts and times were copied whole at every event, so the work grew with the square
    of its events. An agent of 32,000 calls took over 20 s to read, and `follow` answered neither `q` nor SIGTERM
    meanwhile. A batch now copies each list once: 32,000 calls take about 50 ms. The session's pane folds the same way:
    160,000 events draw in under 100 ms in Node. The facts are the same; 400 random runs were compared with the old fold.
  - On entering a session the cursor stood on the first agent spawned. It stands on one that asks, when one does, until a
    key moves it.
  - At 80 columns a long notice took the dashboard header's title and counts. The clock and the keys now give way first,
    then the notice is cut, or left out where fewer than 16 cells are free. **This reverses PC-5's order**, where a hook notice
    outranked the title: it still shows whole at 80 columns when nothing asks. A fault still goes last.
  - `#2` counted the harness's names, so `hume-analyst` and `hume-explorer`, both titled `Hume`, read alike. It counts titles.
  - A wait from a time ahead of the clock read `-90s`; it reads `0s`.
  - The session's pane: `/agent-pane` says so when the pane can't be opened; the 10-second redraw stops for an agent whose end
    filled its last page of events, and an hour after the last write of one whose transcript was too large to read; a
    timer the engine refuses is counted as a fault.
  - `prepublishOnly` starts with `check:pushed`: it refuses unless HEAD is origin's `main`, since the plugin installs from
    there. Rehearse a publish before the push with `npm run verify`.
  - The README was 93,960 characters and npm keeps 65,536. Its detail on hooks and themes moved to `docs/HOOKS.md` and
    `docs/THEMES.md`, which ship, and Develop to `DEVELOP.md`, which does not. A test holds the length and the links.
- **A hook line cannot hang `follow`; the session's pane moves while nothing happens** (ship run #83).
  - A session end in the hooks' file with a time no clock reaches (1e306 s, Infinity in ms) made `follow` measure a strip
    with no end: it spun, and answered neither `q` nor SIGTERM. Such a line is skipped and counted, as other bad ones
    are, and the measuring stops by itself. Nothing Claude Code writes holds such a time; another program's write could.
  - The session's pane drew only when an event came, so an agent that hung read `WORKING` for as long as it hung. While
    an agent runs it draws every 10 seconds too.
  - `nothing waiting` names its window, `nothing waiting in the last 1h`: a session quiet for longer may be waiting and is
    not listed. A session whose reply you stopped with `esc` is counted among those that can't show your turn.
  - A view whose terminal went away says nothing after it: the closing note could block on a terminal that is gone.
- **A settings save made while `hooks install` writes is kept** (ship run #81). The file was compared before the new one
  was written out, so a save in those few milliseconds was lost. It is compared right before the swap, and a change is
  refused. A save between that check and the swap can still be lost; the README says so.
- **Two file races are known limits of 0.1.0** (Alex 2026-12-27, ship run #81): the one above, and a hook line written in
  the instant a sweep removes a spool seven days idle, which the README now says too. Neither can be closed with a
  rename or an unlink. Printing the settings for a person to paste, never writing them, was the alternative: a clumsier
  setup for a window this small.
- **The session's pane records an agent of any length** (ship run #80).
  - An agent's record was one value in the engine's state, written whole at every event. Past the engine's 4 MiB, some
    3,000 to 4,000 tool calls, nothing more was recorded: the agent read as running for good, its later spend lost.
    Older events now go to pages of 200. In the plugin test runtime 1,200 calls take 3.6 s, where they took 67 s.
  - A transcript under 4 MiB can hold more than 4 MiB of events. One that did ended every catch-up pass, so no older
    agent was read. It is drawn as a transcript too large to read is, and the pass goes on.
- **Sessions a list leaves out are said; one session is one row** (ship run #79).
  - A project folder that is a link to a folder elsewhere was skipped in silence, under `nothing waiting` or `no Claude
    Code sessions yet`. `sessions` names it, as it names a folder it can't read, and the dashboard counts both kinds.
  - A session whose file is in two project folders showed the older copy, whose answered prompt could still ask. The
    newest copy is the session now, in the dashboard, `sessions` and `--session`, which refused such an id as ambiguous.
  - An agent whose turn's end was refused further down the plugin chain read as working for good. Its end is recorded.
  - With neither `HOME` nor `CLAUDE_CONFIG_DIR` set, the session's pane left out agents it had not seen spawn and said
    nothing. It counts an event not recorded.
  - The theme package is 0.2.1: a crafted theme file could stall its check.
  - CI installs with no install scripts while the npm token is set.
- **The hook finds the home folder with `HOME` not set** (ship run #78).
  - The installed entry passed on an empty `HOME`, so the hook wrote its records under the session's own folder, where no
    view looks. A `HOME` that is no absolute path now gives way to the account's own home, in the hook, the entry's check
    and every command.
  - The entry's check exits 1 when it can't leave even the `hook-failed` marker, as the hook does. Its text changed, so an
    entry installed before reads `hooks changed` until `hooks install` runs again.
  - A clock set back froze the screen after a key, and the ages, until it caught up.
  - An event the plugin could neither record nor count is written to the debug log too, not only said by the prompt.
- **A fork is never counted with its parent's tokens** (ship run #77).
  - A subagent's fork whose `meta.json` came late, or could not be read, counted its parent's lines as its own and drew
    the total as exact. The terminal reads the session again once it learns of the fork; the plugin learns it from the
    transcript, and says when a `meta.json` can't be read.
  - Two catch-up passes that overlapped could leave an agent on the older read for good. An older read no longer
    replaces a newer one.
  - A key sequence cut between two reads is put together again: a fast wheel could close the open pane.
  - Quitting while the terminal is not reading waits up to a second for it, so Linux shells get their screen back.
  - `agent-pane hook` typed by hand is refused. Declaration files are no longer in the package.
- **The first source to hold an agent keeps it** (ship run #76).
  - An agent whose transcript was read while its spawn was unanswered lost everything shown when the answer came. It
    stays its transcript's, and is read again when its turn ends.
  - The session's pane said nothing when a transcript's lines had changed type, as the terminal does (`can't read
    transcript lines`).
  - A refused `hooks install` names the path it refused.
- **What a view leaves out, it says; an edited hook and a shared folder are caught** (ship run #75).
  - The session's pane threw away how many lines and tool blocks an agent's transcript read had lost, and which sources
    the shape gate had stopped, so it drew short totals as exact. It now says them in the terminal's words and marks the
    totals `~` (`transcripts-4`).
  - A resumed agent that was read from its transcript lost everything it had shown: the resume was taken for a new
    spawn. It is left to its transcript, and read again.
  - An agent's events heard before its spawn was answered were dropped, uncounted. They are held apart, 64 at most, and
    follow the spawn (`agent-log-2`). Whether a live engine ever orders them so is not known.
  - A hook entry with our command whole but a `matcher`, an `if`, another `type` or a second hook beside it read `ok`,
    though it might never run. Anything but what install wrote is now `hooks changed`.
  - `hooks install` checks every folder above `node`, not only its own. A folder with the sticky bit passes, and macOS's
    `admin` group may write to one. An install that passed before can be refused now, under umask 002 above all.
  - The list says `nobody seen asking · n sessions unknown` over a session it has not read, that failed, or whose hooks
    did, and `one from before the hooks went in would not show` over one quiet since then. It said `nothing waiting`.
  - `hooks silent` came up falsely for an answer whose prompt the 7-day sweep had removed, and for every recorded prompt
    after the main transcript was read again from its start.
  - `typecheck:plugin` checks declaration files. A misspelled type in the plugin's state contract was `any`, unsaid.
  - CI gives `NPM_TOKEN` to the steps that install, not to the tests (`verify:code`, `check:pack`).
- **The list says `nothing waiting` only when it can know** (ship run #74).
  - Under `hooks changed` and `hooks unknown` the empty zone reads `nobody seen asking · the hooks may be missing some`.
    The header warned, and the list below it said all was quiet.
  - A `settings.json` that isn't UTF-8, JSON or an object reads `hooks unknown`. It read `hooks: off`, with an offer to
    install that was then refused.
  - A main reply that ends its turn, then a typed prompt, with no `turn_duration` between: the list says it can't show
    your turn. Were Claude Code to rename that line, `your turn` would vanish unsaid. 0 of 1,513 such prompts in real
    terminal sessions lack it.
  - The installed check leaves the machine's `hook-failed` marker when it can't finish. An event lost to a passing read
    error had no trace. The entry's text changed, so hooks installed before this read `hooks changed`.
  - `thinking_tokens` above `output_tokens`, or a number that isn't whole, made the pane read `pane failed`.
  - A theme file nested past 32 levels is skipped as `nested too deep`. 120 KB of brackets overflowed the validator's
    stack, and one bad file stopped every view.
  - `hooks install` refuses a `node` whose own folder another account can write. macOS's `admin` group may, since
    Homebrew sets its `bin` so. Folders above that are not checked.
  - `hooks uninstall` keeps a hooks key named `__proto__`.
  - The plugin's repeated state calls wait 2, 4, 8 and 16 ms after the first four.
  - `follow` and the dashboard are tested on a real terminal: `q`, each signal and its exit code, `--no-mouse`, the sweep.
- **A refused write costs one event at most, and never leaves half an agent** (ship run #73).
  - The plugin wrote an agent's list entry, its events, and its report as separate writes, so one refusal between them left
    an agent nothing drew, a finished one as working under `REPORT ready`, or an earlier turn's text under this turn's
    report. Now an agent is the plugin's from the write that gives it its record, an end and its report are one write, and
    the report's text is written first and names its report (`report-2`): text that isn't the told report's reads
    `the report could not be read`.
  - Every state call is made up to eight times. The engine's own `update` gives up after a bound, which a burst of more
    than 64 parallel calls by one agent passed: 36 of 100 starts were lost.
  - When not even the count of lost events can be kept, a line by the prompt says so.
  - A caught-up agent is read again when only its `meta.json` changed (`transcripts-3`): its end may be told there alone.
  - `hooks install` and `uninstall` refuse a `settings.json` that isn't UTF-8. They read it loosely and wrote the
    replacement characters back.
  - The mutant runner works again: its copy lacked `scripts/read-json.mjs` since 2026-12-25, so no mutant ran. A test now
    holds the copy to what its scripts import. Three timing tests take the best of several runs, so a busy machine
    can't fail them.
- **What can't be read is said, and an agent's end is never lost to one refused read** (ship run #72).
  - The plugin took a failed read of its own state at an agent's end for "not mine" and dropped the end and the report,
    uncounted, so a finished agent read as working. Now a refused read is told apart from "not held", and both ways of
    recording the end are tried.
  - An agent whose record can't be read is said (`1 agent could not be read`), as is a session's end, and an open report
    reads `the report could not be read` instead of `no report text`.
  - A transcript file or folder that is there and can't be looked at counts as refused; only `ENOENT` and `ENOTDIR` mean
    missing. A pass that fails partway lists the agents it read and counts the rest as not read yet.
  - A hook record after a line cut short by a full disk starts its own line. It was glued to the torn one, lost with it,
    and reported as recorded. The spool is opened for reading too, to see its last byte.
  - `hooks install` and `uninstall` leave a `settings.json` that a rewrite would change: a repeated key, or a number a
    double can't hold. An empty file is called empty, not malformed.
  - Output that can't be written is one line and exit 1, not a stack.
- **The plugin writes no files; its prompts show only in its own pane** (Alex 2026-12-26, after ship run #69).
  - R3-5's second spool, `<session>.spool-r3.jsonl` (D317, D318), let the terminal show a plugin-only session's `⏸` and
    end. It was rewritten whole at each change, by hooks that can run at once, and read by a follower built for files that
    only grow. Runs #63, #65, #66, #68 and #69 each found a serious fault in it, the last one in the fix for the one
    before: turned off and on again with no new question, the plugin wrote the session's real end as `unload`.
  - It went rather than being patched again. With it went what only it needed: `src/whole.ts`, `plugin/hooks/spool_r3.ts`,
    the pairing of one question in two files (`ASK_TWIN_MS`), the held pane end, the second read before a dismissal
    (`DISMISS_AFTER_MS`), its retention, and the plugin's hold on main-thread prompts, which it never drew.
  - What is lost: with the plugin and no hooks, the dashboard and `follow` show no `⏸`, and an end only where the
    transcript records one. With the hooks nothing changes.
  - Turning the plugin off still ends no session, and its open prompts end there.
  - Rejected: fixing #69 in place (a few lines). The last version is commit `a19e704`, on the local branch
    `archive/plugin-spool-a19e704`. A later design should only ever add to a file.
- **`hooks install` says in words what it refuses in the package folder.** A `dist` holding a folder, a link or a
  `package.json` printed `internal error: Error: dist_entry` (run #69).
- **Fixes from ship run #70 (2026-12-26).**
  - A prompt is no longer dismissed when its session's hook file could not be read that once. The read showed no prompt,
    which was taken for an answered one, and the session left the list with its question open. The second read before a
    dismissal, removed with the plugin's spool, had covered this. Now the read says it was refused, and nothing is judged.
  - `h` acts on the notice the frame placed, not on its words found anywhere on screen. A session title or a report could
    spell them, and `h` then wrote `settings.json` with no offer drawn. A cut notice still does not count.
  - A failed read of `settings.json` or of the installed files (no file handle free, say) is tried again at the next poll.
    It was kept as `unreadable` or drift until a file changed.
  - The list says `nobody asking · some sessions here can't show your turn`, not `nothing waiting`, while it lists a
    desktop, VS Code or Remote Control session that is not over: those write no turn-end line, so `›` never shows.
  - The text no longer says nothing asks under `auto`. Of 50 prompts recorded there, 38 were questions and 12 commands.
  - The plugin ends an agent's open question when its step or turn fails, and when the clock stepped back during the call.
  - A folder named with its trailing slash is `.`, not an empty path, which the event schema refuses.
  - CI has read-only access to the repository, and the checkout keeps no credentials.
  - Left open: the cost of 20,000 unanswered calls in one session, no notice if Claude Code renames its turn-end line, and
    long functions.
- **Fixes from ship run #71 (2026-12-26).** Its test gate failed: some tests reached into private members.
  - `h` acts on a header notice that ends exactly at the screen's edge. At that one width the notice was whole on screen and
    counted as cut, so `h` did nothing.
  - Tests set state up through what a caller has: the fake store's own discovery and health, the slot order (`crowdOut`),
    and a reader handed to `Pipeline` (a third, optional parameter), for a record no file can hold.
  - `Refused` carries a typed `reason`. Which failures of a hook check are tried again was decided by its message.
  - A row's pipeline must say whether its spool was refused, and an entered view what it drew; both could be left out
    unnoticed.
  - The README names what `hooks changed` compares: `node`'s digest and mode, and the owner and mode of the hooks' `cli.js`.
  - Left open: `drew` takes any list of strings, and CI does not run the plugin's tests (it has no Claude Code).
- **Fixes from the ship run and the text review (tracker runs #58 to #68, 2026-12-25).**
  - Tool names are compared cut to 120 characters (`toolKey`, run #60).
  - A report's table is laid out up to 64 columns, and while the report's tables, each its rows times its heading line's
    length, total at most 100,000 characters (`MAX_REPEATED`); past that it prints as written. A first limit, 20,000
    cells a table, let many small tables take 12 s a draw (run #62). A refused table is
    skipped whole. A 128 KB report of table heads held the pane for 40 s; 24 shapes tried at 1 MiB
    now take under 0.4 s a draw.
  - Turning the plugin off no longer reads as the session's end (run #68).
  - The hook and the watch refuse a `dist` that holds a folder, a link or a `package.json`, in this package or the theme's.
    The pin covers `.js` files only, so a `dist/node_modules` planted beside them ran under a pin that still matched.
    Hashing every entry was rejected: Finder's `.DS_Store` would stop the hooks (run #68, security).
  - A line's task reports are read in one pass (`reportedTasks`); 1.3 MB of task ids with no status held the view for
    15 s. A report's transcript is read a step at a time, not whole: 300 MB of file was 250 MB of memory (run #68).
  - `hooks install` accepts a versioned Homebrew node (`node@22`), which has no `bin/node` in the prefix (run #68).
  - `--help` and `-h` print usage after any command (run #65).
  - At 4,096 held asks the ended ones are let go first; an ask was dropped while ended ones filled the cap (run #65).
  - Measured on 2.1.354: the plugin's `$.state` starts empty after `/clear`, so nothing carries into the new session.
  - The plugin dates a question when it is raised, before the hooks beneath run (run #64).
  - A table with a heading and no rows prints its heading in a narrow pane; it drew nothing (run #64).
  - `prepublishOnly` runs `claude plugin test plugin`; `verify` still does not, since CI has no Claude Code (run #63).
  - A report of more than about 120,000 lines draws; its lines were passed as one call's arguments, which threw, and the
    pane read `pane failed`. Every list the data sizes is appended in a loop (`append`, run #61).
  - From a deleted folder, commands say so (`cwd_gone`) instead of failing with an internal error; `hooks install` refuses,
    since the work-tree fence cannot be checked.
  - `Tail.read` returns a refusal when a witness read fails; it threw, which ended the view.
  - A session that could not be marked fresh is reported when the view quits; it was swallowed, and another reader could
    then clear its spool.
  - `hooks refused` no longer sends a person to `hooks install` to learn more: over another install's entries that
    command accepts the changed code. The words put the condition first.
  - Wording: `asking elsewhere`, `can't see who is asking`, `second lines`, and the uninstall and settings notices.

- **The 0.1.0 release: texts, pins and the plugin's own suite.**
  - The README's install, upgrade and uninstall go through npm, with the login it needs (D303, checklist R.2 (b) and (d)).
  - `@uluops/agent-pane-theme` 0.2.0 (was 0.1.0): MIT, and a refused theme's details in words (PC-7 texts 21 and 22), so
    `agent-pane validate` prints them. The theme 0.3 schema stays a draft until the public release (D62, D106; Alex 2026-12-25).
  - The engine types are pinned at Claude Code 2.1.354 (was 2.1.316). `engine-types.mjs` never found a loaded plugin's
    types: it also read `claude-code-tools/`, whose first line names no build, so the folder was passed over as half
    written. It reads `claude-code/` alone now.
  - `claude plugin test plugin` had one failing test since `79e6b85` reworded the `spool-r3 not
    written` notice. The test follows the text now. `verify` does not run that suite, so nothing said so.
  - The hook tests read the package's version instead of `0.0.0`.

- **`hooks install` accepts a global install under another prefix than node's (D356, Alex 2026-12-25; amends D148, D181;
  issue 49a87cbb).** PC-9 measured correct `npm install -g` copies refused on Volta, on Ubuntu's, Fedora's and Alpine's
  own node, and with npm's prefix moved, with advice to do the same install again. The proof is npm's own link,
  `<prefix>/bin/agent-pane` leading to this copy's `dist/cli.js`. The work-tree, owner and digest checks are unchanged.
  `npm install -g --prefix <folder>` outside a git work tree now passes. The `prefix_mismatch` text is new: it is left for
  a copy without that link.

- **`BLOCKED` clears when you answer Yes (DB-138, Alex 2026-12-25; amends DB-74).** On the main thread it stood until the
  approved command returned. Claude Code 2.1.354 writes `call-started` within 30 ms of a Yes; a start after a prompt, of a
  call to the tool it asks about, closes it. On 2.1.316, which writes none, nothing changes.

- **A fork no longer counts its parent's lines (D298, D355, Alex 2026-12-25; issue 807d27c4).** A fork's transcript opens
  with copies of its parent's messages, and each was counted again as the fork's tokens, calls, files and start. They
  make nothing now, and the fork starts at its own prompt. A subagent's fork is known by `meta.json`'s `isFork`.

- **A prompt recorded just after its answer no longer reads as `hooks silent` (D299, issue 43c81c5f).** The permission
  dialog does not wait for the hook, so a fast answer can be stamped first. Pairing allows 5 s; start-up took 101 ms at most.

- **The README's hook and hardening claims are measured on Claude Code 2.1.354 (D296, probes T-1 to T-5).** Text only.
  The hardening example gains `"enabled": true`: without it `allowUnsandboxedCommands` does nothing, and a script run by
  Bash wrote every denied path. The two "weren't measured" clauses are gone, since the user-file rules and the `**` forms
  held. Uninstalling reaches open sessions too. The asking call's line is no longer said to be on disk before its prompt.
  Evidence: PROBE-RESULTS §19.

- **`profiles.json` follows the corpus (Alex 2026-12-24):** 275 agents, 154 with a profile, from `82b88e53` (was 267 and
  148, from `a1fd5cb7`). Joined: the Austin, Dignāga-Dharmakīrti and Dōgen pairs, `judge-precision`, `judge-recall`, and
  `websocket-validator`, which was `websocket-validator-agent`. They bind to their type's archetype; no shipped theme
  covers the three new profiles yet. `mencius-analyst` is still absent: the corpus holds its render and no definition.

- **`hooks install` no longer prints its path after a `>`.** It said `SessionEnd -> <path>/dist/cli.js`. Pasted into a
  shell, that is a redirect into the installed file: `cli.js` was found empty on 2026-12-25, and `agent-pane` then printed
  nothing and exited 0. It says `SessionEnd, run from <path>` now.

- **MIT license (Alex 2026-12-25).** `LICENSE`, its copy in the plugin, `package.json` and `plugin.json` said all rights
  reserved, for authorized use only, and nothing said who was authorized (issue 6ff12ca8). The repository stays private
  and the package restricted: `publishConfig.access` is unchanged. `engine-types/` is Claude Code's, and the README says
  the license does not cover it.

- **Uninstall leaves nothing of the pane's behind (PC-8).** Measured with real global installs in clean homes, upgrades and
  both uninstall orders:
  - **`hooks uninstall` also clears** the machine-wide `hook-failed` marker, which no sweep took since it names no session,
    then `~/.uluops/panes/data`, `~/.uluops/panes` and `~/.uluops`, each only when empty (`clearPanes`). A theme of the
    person's own, another UluOps tool's file, and a linked panes folder (D91) stay.
  - **It names the `settings.json` it cleaned:** `hooks removed from ~/.claude/settings.json; 1 spool removed` (was `hooks
    removed; 1 spool folders removed`). Entries installed under another `CLAUDE_CONFIG_DIR` stay in that one; the pane
    keeps no list of them, so the README says to run it again there.
  - **What it could not delete is said without `delete that folder yourself`,** since the person's themes are beside it.
  - **A `CLAUDE_CONFIG_DIR` that names nothing is said as that** by `sessions` (exit 2), `follow` and the empty dashboard.
    They said there were no sessions (issue 1be7ebbc).
  - The README's view-line sample and table no longer show a bare `no hooks`, which no shipped command draws there
    (issue d72f6cf4).
  - Upgrades needed no change: from the last build, from a `/2` entry and back down, the old entry records nothing, `h`
    re-pins, and the spools are kept.

- **Eleven fixes from three reviews (runs #55 to #57; Alex 2026-12-24).** What each replaced:
  - **`hooks install` overwrote a `hooks` value in the wrong shape.** `withOurs` took `hooks` that was not an object, or
    one of our events that was not a list, for nothing there, so what the person had was lost. Refused now, nothing
    written (`hooksMisshapen`). An odd value under another event is kept, as before.
  - **The re-pin offer states its condition:** `if you just upgraded, h re-pins hooks` (was `version changed · h re-pins
    hooks`). Code changed by someone else, with a made-up stamp, gets the same offer (run #45), and pressing `h` vouches
    for it; the README said so and the screen did not. `hooks changed · if that was you, run agent-pane hooks install`
    and the two `chmod` refusals (`if you installed it that way, run …`) ask the same.
  - **`disableAllHooks` in the person's own settings has a state, `disabled`.** Install said `now shows ⏸ BLOCKED` and
    the views said `hooks on`, with nothing able to run. Read from the user settings only: a project's own is still
    caught by `hooks silent` after the first prompt.
  - **`nothing waiting` is not claimed when no hook can record a prompt:** the list says `can't see prompts: hooks are
    off`. A session the in-session pane has recorded, or one that has ended, does not cause it. Limit: a session running
    that pane that has asked nothing yet has no file to know it by.
  - **Retention kept only folders fresh**, so the in-session pane's `<session>.spool-r3.jsonl`, which has none, could be
    swept while another view had the session open. `keepFresh` makes that session an empty `0700` folder to carry the
    time; the file's own time is not touched, since discovery dates a session by it.
  - **`hooks uninstall` names what it could not delete, exit 2.** It exited 0.
  - **`sessions` names a folder it can't read**, exit 2 when nothing is left to list. It said `no sessions found`.
  - **`h` does only what the last frame offered**, in `follow` and in the dashboard, which share it. It acted with the
    offer behind another notice, or cut on a narrow terminal. The key is asked on the frame drawn (`Surround.drew`),
    so an offer to install is never taken as leave to re-pin.
  - **`sessions` dates a session by its subagents and hook records too**, as the dashboard does, so its order and
    `--since` change: a main thread waiting on its agents writes nothing. `follow`'s guess still goes by the transcript.
  - **The in-session pane says `run agent-pane in a shell once`:** `/agent-pane`, the nearer reading, makes no folder.
  - README: the wrong hook texts, five missing data-loss notices, the validator example, a flag that never existed, the
    design spec's branch, and one starting point for `CHANGELOG.md`, the first publish.

- **What a fault says (PC-7; Alex 2026-12-23).** A census of every error and notice, triggered one by one, found 22 that
  named no cause, no way on, or something untrue. Twenty are here; two are the theme package's. The words are the
  README's table; what changed besides words:
  - **A `settings.json` that can't be read has its own state, `unreadable`**, and reads `hooks unknown: can't read Claude
    Code's settings.json`. It read as drift, `hooks changed since install`, on machines that never had any. Drift now
    names its fix.
  - **The dashboard's header shows a theme that did not load** (amending DB-34, where only `follow` did). Fields dropped
    and themes overridden stay with `follow`.
  - A session whose subagents' files are missing says so in the empty view, not `no subagents yet` under the fault.
  - `validate` begins `valid, but not loaded` where the folder's rules keep a valid theme out; it said `loads` and
    contradicted itself two lines on. `preview` points at `validate` only when that says more.
  - `h` that failed on a file prints the text `hooks install` prints. It sent the person to that command, which said no more.
  - A module missing from the package reads `this install is missing files; run npm install -g @uluops/agent-pane again`;
    any other failure of ours, `internal error: …`. Exit codes are unchanged.
  - A source that can't be read leads with what is missing and `agent-pane may need an update`; the version and field
    follow, since 80 columns cut the end. `session env ignored` named a variable: it is `may be the wrong session`.

- **What a new user is told (PC-5; Alex 2026-12-23).** A census of every first-run screen, in a clean home, found 15
  that said nothing, named no way on, or warned of nothing wrong. Now:
  - An empty dashboard tells "no Claude Code sessions yet" (`start claude in another terminal and it shows here`) from
    none in the window (`agent-pane --since 1d looks further back`; from a day up, `a longer --since`), and offers `h`
    in the list, where a narrow header drops it. "None yet" is claimed only when every folder was listed.
  - `follow` on a session with no subagents says so; the screen was blank under its line. Not while catching up.
  - The dashboard's header keeps an information notice after the title and the time have gone (amending DB-117, where
    it went with the title): at 80 columns, every new hook notice but the offer would never have shown.
  - `h` that worked says `hooks on · a session waiting on you shows ⏸` for 8 s; the offer used to vanish unexplained.
  - No Claude Code settings folder reads `hooks not installed: run claude once, then press h again`, not an I/O error.
  - `agent-pane sessions` with nothing to list says so on stderr, naming the filter that may have emptied it. stdout
    stays empty, so a pipe sees no change.
  - The hook notices, the `settings.json` refusal and `no session` each name the command or act that fixes them, and
    `hooks install` says what is on now; the deny-rule caution it printed is the README's
    [Hardening](docs/HOOKS.md#hardening-optional).
  - **Behaviour: a Node under 22 is refused** by name, exit 2, except for `--help`, `--version`, `hook` and `hooks
    uninstall`. npm only warns; 18 and 20 ran untested and 16 stopped at `structuredClone is not defined`.
  - **Behaviour: a guessed session is information, not a fault** (D345, amending D114): `newest session here ·
    --session picks another`, a new notice kind `guess` with no `⚠`. A plain `follow` guesses every time, so its `⚠`
    meant nothing and held the slot the hooks offer needed.

- **A theme's icon (U20b; spec §8.7 `icon`, D325, D331 to D333, Alex 2026-12-16).** Theme 0.3 takes an optional
  `sprite.icon`, 24 rows of 24 over the emblem's `legend` (`. a i m`; the sprite studio folds its `accent2` and
  `ground` before a theme carries it, D333), in the schema and in the validator, which checks its cells against the
  legend as it does the emblem's. An agent whose theme has one draws it in place of body and emblem: at `card`,
  `standard` and a grid `focus` reduced to 12 × 12 in the sprite's own 12 × 6 space, so no layout moves, and in the
  open pane as authored, 24 cells by 12 rows, from `ICON_BESIDE` (64) inside. The 12 × 12 is derived here, by the
  sprite studio's majority grid (`iconSmall`, equal to its engine's `occ`: each 2 × 2 block takes its most frequent
  role, a tie going to a role over empty and between roles to the later of accent, ink, muted), and the studio's
  `check_pane_sprite.mjs` holds the two equal (D332). The icon keeps its roles in every mood; the state cell carries
  the mood (D331). `frame` tells the open pane it is open (`Surface.open`), since a grid `focus` pane must not draw
  the 24 × 24 (two sizes would swap as the grid resized). **Changed from the ruling, with Alex 2026-12-16:** D331 set
  the open pane's threshold at 45 inside, measured from the card (12 + 2 + `STATE_RESERVE`); the open head's column
  needs `H_FLOOR` (38), so the 24 × 24 fits beside it from 24 + 2 + 38 = 64, derived as `ICON_BESIDE`; and D331's
  "`MOOD` label" names no label the pane has, so the state cell is the mood. No shipped theme carries an icon yet:
  the P1e hand-off's 57 have none, and its manifest stays pinned (D326). **Review run #52 folded (Alex 2026-12-17):**
  `validate` says when an icon's accent and ink cells draw alike because the accent is dropped on the terminal
  (D243 reaches inside the icon; a stated limit, spec D334); a legend problem is reported once per row, by column;
  the emblem and the icon share one legend lookup, and a row is bounded before it is read, so a theme built by hand
  with an overlong row costs no more than a valid one; the README gains an icon section (the legend, an example,
  where each size draws). Rejected with the run: drawing a dropped accent in an icon as a grey (it would merge with
  muted at 16 colours, D329, and add the second stand-in colour D243 rejected); a tie rule favouring the rarer
  role in the pane alone (D332 holds the pane to the studio's reduction; the studio gates the art instead, D335).

- **Sprites drawn, and the look rule (U20a-2; spec §8.7, D139, D192, D293, D328).** Cards, `standard` panes and the open pane draw
  the agent's sprite in D192's 12 × 6 space, where the glyph stood: its archetype's body (from `profiles.json`, D328;
  `default`'s circle otherwise) with the bound theme's emblem, the body's role by mood (`waiting` alternating with
  the frame's second). A new cell mark carries a sprite cell's two halves (`halves`), settled by `compose` with the
  pane's paint, so a cell whose halves take two roles draws `▀` with the lower role behind it; under `NO_COLOR` that
  cell draws `█`, keeping the shape. On the terminal's background, where ink is otherwise left to the terminal, a
  sprite takes `SPRITE_INK` (the state table's light ink), `GREY`, a kept accent or ink, and its own
  `SPRITE_ALERT`, held to 3:1 (xterm's plain red at 16 colours is not, so bright red). Both front ends draw it from
  one change; R3's frame stays equal to R1's cell by cell. The open pane ends with `— LOOK — <theme> · by <rung> ·
  <source> —` (D293): `resolve` gained `binding`, which says the rung and source. Calls of mine, for review: the
  sprite replaces the glyph at cards, `standard` and the open pane (the glyph stays at rows and tiles; `standard`
  sets its text header beside the sprite from the card's floor, Alex 2026-12-16, and below it keeps the text header); a muted body at 16 colours on the terminal is `bright_black`,
  unlike a muted word (D262; reversed by D329, below); `sprite.ts`'s code is unchanged, only its header comment, so the studio's
  conformance check (SP15) still holds.
- **Shipped themes, archetypes and `profiles.json` (U20a-1; spec D325 to D328, Alex 2026-12-15).** The sprite
  studio's P1e hand-off is package data, taken verbatim by `scripts/take-handoff.mjs` and held to its manifest
  (`sha256:85785ac4…a86a9`) by `test/shipped.test.ts`: `themes/` (57 themes, now in the tarball and loaded by
  `follow` as the package's source), `archetypes/` (seven 12×12 bodies, `executor` among them),
  `handoff-manifest.json`. `profiles.json` maps 267 corpus agents to `{agent_type, profile}` (148 with a profile),
  written by `npm run gen:profiles -- <uluops-agent-workflows>`, which reads three keys by indentation rather than
  take a YAML dependency, and refuses a file it cannot read. `src/shipped.ts` is generated from the three
  (`npm run gen:shipped`; `build:plugin` refuses a stale one, and a test regenerates and compares) so the
  in-session pane, which reads no package file, draws the same themes; R1 still loads `themes/` from disk.
  `fold` joins the map onto a start record (`withProfile`), filling `agent_type` and `profile` only where the record
  has none, so an agent's archetype is known for the first time (it was never set) and a corpus agent binds its
  profile's theme in both front ends. `ARCHETYPES` now holds one theme per body. `validate` prints the rung a theme
  binds on (D292). Accepted as shipped: 16 accents under 3:1 on the terminal's background are dropped there by
  D243 (adoption-drift-detector, chaos-explorer, dieter-rams, docs-validator, hostile-reader, hume, kuhn, laozi,
  logic-error-detector, machiavelli, marx, perverse-outcome-detector, popper, release-readiness, spec-writer,
  ubuntu). Rejected: bodies as theme files (seven of the 64 places), a YAML dependency for one maintainer
  script, joining in `ingest` and Adapter A separately (two sites for one rule). Not yet: sprites drawn (U20a-2).
- **The plugin's version is derived from its files** (Alex's ruling 2026-12-15). `claude plugin update` compares the
  manifest's version, not the commit: an install from `Uluops/-uluops-agent-pane` at `05c598c` stayed there after
  `20a1476` was pushed ("already at the latest version (0.0.0)"). The version was pinned to the package's `0.0.0`, so
  no plugin change reached anyone who had installed it, and it could not say which build ran (run #49, CGC-1).
  `build:plugin` now writes `<package version>-<8 hex of a sha256 over plugin/>` (tests, the manifest and the
  engine-written types left out; `scripts/plugin-version.mjs`), and `test/plugin-manifest.test.ts` fails when it is
  stale. Rejected: a counter bumped by hand (a step to remember), dropping the field (unmeasured fallback). Limit: a
  hash is not ordered; that Claude Code updates on a different version, not only a greater one, is [VERIFY] on the
  first push that moves it.
- **The mutant runner's copy holds the plugin again.** Since R3-6 its baseline was red: it lacked
  `scripts/engine-types.mjs`, the marketplace and the manifest. It now copies `plugin/` without its built core, and
  the tests that compare against the core skip where it is absent (a checkout's `typecheck:plugin` refuses that).

- **Consumer review run #49 fixes on R3-6** (tracker `-uluops-agent-pane` run #49, `pipelines:consumer-validate` 1.3.1).
  - *README.* Status no longer lists the in-session pane under "Not yet" (docs F, dx, bored-observer) and is split into
    the two front ends; the theme detail it repeated is left to Themes. Quickstart points to the plugin. Install >
    In a Claude Code session now says how to use the pane (keys, `⏸`, the one file it writes and that it needs the
    data folder `agent-pane` makes), how to update and remove it and its marketplace, the marketplace's name, and
    that both channels say `0.0.0` before the first publish. The compatibility line no longer claims "a later build
    its types still check against": a newer build is only type-checked, on the building machine (EPI-OVR).
  - *The engine-types pin moved to `engine-types/`*, beside `plugin/`: a marketplace install copies `plugin/` whole,
    and the 848 KB declarations are no use to an installer. The plugin's tests (60 KB) stay, since
    `claude plugin test` reads them from the plugin.
  - *The plugin carries `LICENSE`* (held equal to the repository's by `test/plugin-license.test.ts`), and its manifest
    names `license`, `repository` and `keywords`. `package.json` gains `keywords`.
  - *A missing or stale core says how to fix it.* `typecheck:plugin` refuses a missing `plugin/hooks/core/` with
    "run npm run build:plugin"; the freshness test names missing, extra and stale files with the same fix.
  - *`prepublishOnly` runs `check:engine --strict`*, so a publish cannot pass without checking the installed build.

- **R3-6: the in-session pane ships** (spec §11.1; Alex's rulings 2026-12-15).
  - *A marketplace in this repository.* `.claude-plugin/marketplace.json` lists `agent-pane` at `./plugin`, so
    `/plugin install agent-pane --marketplace Uluops/-uluops-agent-pane` installs it. The repository is private:
    only people who can read it, with a git credential on their machine, can install. Rejected: a separate
    marketplace repository (a second repo for one plugin) and a public one (publishes the code, against D85).
  - *The core copy is committed.* `plugin/hooks/core/` stays build output but is no longer ignored, since a
    marketplace install reads the plugin from git with no build step. `test/plugin-core-fresh.test.ts` now
    rebuilds the copy and compares it whole (a missing, extra or changed file fails), and fails when the copy is
    absent from a checkout (review run #48, F22). Rejected: a release branch or tags carrying the core (a release
    step someone must remember, and main's plugin would not install).
  - *Engine types pinned* (review run #48, F20). `plugin/engine-types/` holds Claude Code 2.1.316's declarations;
    `plugin/tsconfig.json` type-checks against them, so a fresh clone can (`npm run typecheck:plugin`), and
    `build:plugin` takes the runtime's globals from them, replacing the hand copy
    `scripts/plugin-runtime-globals.d.ts`. `scripts/engine-types.mjs` (`check:engine`, `pin:engine-types`) checks
    the plugin against a newer installed build's declarations, so an API change the plugin relies on fails the
    check, not a session (D313). Control: removing `fs` from a copy of the pin fails it. `verify` runs both.
  - *`LICENSE`*, all rights reserved, as `@uluops/deploy`'s; `package.json` stays `UNLICENSED` (D85). No icon:
    it matters only to a directory listing, where the first one is permanent.
  - *Manifest and README held to each other.* The plugin's version is the package's, and the marketplace lists
    the manifest's name at `./plugin` (`test/plugin-manifest.test.ts`); the README's install lines name that
    plugin and this repository, and its command is the one `register.tsx` registers (`test/readme.test.ts`).

- **Security review run #48 fixes on R3-5** (tracker `-uluops-agent-pane` run #48; Alex's rulings 2026-12-15).
  - *The R3 spool makes no folder* (F2). `$.fs.write` takes no mode, so a folder the plugin made took the umask;
    under 002 a group-writable `data/` or session folder made `ensureDir` refuse every settings-hook line after it,
    and their failure marker too. The file is now `data/<session>.spool-r3.jsonl`, written only into a data root
    that is there; `retainSpools` (the start of `follow` and of the dashboard) makes the data root at 0700, and with
    none the pane says `spool-r3 not written: run agent-pane once`. A relative HOME, or one with `..`, is refused (F1).
  - *Retention and uninstall clear the R3 spool* (F3): the data-root file is swept with its session (aged by the
    session's newest file), and `spool-r3.jsonl` inside a session folder, where 7397c83 wrote it, is removed with
    the folder. Until now such folders were never removed, and uninstall said nothing.
  - *The fence scan is linear* (F11). `blockOf` ran `/```(?:json)?\s*\n([\s\S]*?)\n```/g` over the whole report,
    in a hook in the in-session pane and in the follower: quadratic on unclosed openers (256 KB took 1.56 s).
    `lastFence` finds what the regex finds (held equal over 20,000 fuzzed bodies), in linear time.
  - *A settings hook's decision is no ask* (F7): the pane reads `next(e)`'s result and holds an ask only when the
    chain beneath decided nothing.
  - *An ask ends at its call's end*, never its start (F5): the engine runs the permission prompt inside
    `tool.call`, so a call starts before it is asked about. The start-of-call clear never fired; its plugin test
    raised the ask before the call, an order the engine never makes. Inside `tool.call`, `read` answered the
    value from before the ask, so the call's end now settles through `update`. Waits run to the call's result, as
    R1's do (the docs said R3's were shorter).
  - *A SessionEnd ends its own spool's prompts only* (A3/B14). The R3 file, written without the hooks' mode and
    owner checks, can no longer end what `spool.jsonl` holds. *Answered asks leave the R3 spool* (P6), the main
    thread's too, which now end by the main loop's own call or request, so the dashboard holds no row for them.
  - *The follower sees a whole-file rewrite* (F4): a spool Tail keeps the 64 bytes before its offset and restarts
    when they change (`Tail` `rewrites`), since a rewrite in place can keep the inode and grow.
  - *A lost ask is said apart* (P4): `N asks lost`, never folded into `events not recorded`.
  - *Ids are own properties* (F9): `constructor` or `__proto__` as an agent id no longer throws.
  - An answer in its ask's own millisecond is dated a millisecond on, so the fold pairs it.
  - `test/plugin-core-fresh.test.ts` fails when `plugin/hooks/core` is not the current build (F22).
- **Reports in the in-session pane** (spec §11.1, unit R3-5). An agent the engine reported takes its report
  from its turn's result `text`; an agent read from its transcript, from the same whole-file read catch-up
  makes. Both make the `report_ready` the follower makes from the same text (measured with
  `crypto.subtle`, which gives `measure`'s bytes and sha256), so verdicts and findings show as in the
  terminal, and the open pane shows the body by the terminal's rule (stopped, or stalled with no stop)
  through `cleanBody`. The body is held per agent in `$.state`, cut to 1 MiB on a character's edge, and read
  only for the open pane. A transcript over 4 MiB says so and names `agent-pane`. The live report is
  labelled `final_text`: the engine gives the result text alone. `src/body.ts` (pure) now holds the body
  choice `readBody` used and `viewOf`, so both front ends choose and label a body by one rule.
- **`⏸` in the in-session pane** (D319). A `classic.PermissionRequest` hook records each person-asked
  prompt, by agent, whatever source holds the agent, in a value apart from the agents' events
  (`src/asks.ts`). It ends at the asked call's own `tool.call` start or end, found by agent, tool and a
  digest of its input (the R3-5 row's join), or at the agent's next step, turn start or turn end; another
  call's end never ends it, since a parallel result can land during a prompt. The view folds held asks as
  R1 folds a settings hook's line (a `blocked`, then an answered `tool_call` end), so `waited` is counted
  and `hooks` is true. The call's start is read before the call is let go: read beside it, it could land
  after the tool ran (found by R3-5's plugin controls). R3 times an answer at the call's start where R1
  times it at the result, so R3's waits can be the shorter.
- **R3's own spool** (D317, D318). The plugin rewrites `~/.uluops/panes/data/<session>/spool-r3.jsonl`
  whole from what it holds, at each prompt and at the session's end, each line made by the settings
  hook's own allow-list (`spoolRecord`, now pure in `src/spool_record.ts`). Before a write it refuses a data
  folder, session folder or file that is a link or resolves elsewhere; the panes root is resolved (D91).
  The follower (`Ingest`) and the dashboard's discovery read it beside `spool.jsonl` with the same line
  checks; a restart of either spool re-reads both, and a `SessionEnd` in either ends the prompts before it
  in both. Stated limits: check then write is a race; `$.fs.write` takes no mode, so the file gets the
  person's default mode, not `0600`; with both the hooks and the plugin, each prompt is recorded twice.
- **The in-session pane draws the agents** (spec §11.1, unit R3-4; D320, D321). `src/pane_r3.ts` (pure, no Node,
  copied into the plugin) folds what the plugin holds in `$.state` into one `frame()`, with the terminal's layout
  and archetypes, and turns its canvas into runs of `Text`, each cell styled by `styleOf` at `truecolor` and
  passed as hex, cleaned again at the last step (§7.4). The same fixture gives the terminal's canvas cell by cell
  at 28, 32, 53 and 96 columns, closed and with a pane open; the state cell keeps §8.8's colours. The view line
  carries what the pane counted and could not show (over-4-MiB transcripts, refused files, files left for a
  later pass, events not recorded), which replaces the count lines R3-3 drew. An agent read from its transcript
  says `from transcript:` before its task; one over 4 MiB is drawn from a spawn alone, its tokens `~`. In names
  and tasks, `⏸`, `⚠` and `~` become `�`, so only the state cell carries them (D320); the words stay. The view
  line's label is the session folder's slug, as the terminal's.
- **Keys in the in-session pane** (D321). A pane gets no raw keys: `↑` `↓` and the page keys arrive as
  `ui.scroll`, which the plugin takes and folds by `interact`; next, prev, open, close and the grid's key are
  Buttons (`n`, `p`, `o`, `c`, `k`) folded by `pressOn` against the frame they were drawn with. The scroll is
  clamped by what `paint` drew (D82): a render cannot write `$.state` and no event tells a handler the body's
  width, so while a pane scrolls the tree is padded below the window by its scroll room, which `ui.scroll`
  hands back. `isPlaced: false` is drawn as no viewport, never as final.

- **Catch-up from transcripts: the in-session pane shows agents from before it loaded** (spec §11.1, unit R3-3;
  D316). An agent that started before the plugin loaded, or before a hot reload, was never seen spawning, so
  Adapter A holds nothing for it. `src/catch_up.ts` (pure, no Node) reads its transcript whole: each line through
  the shape gate and `normalize` as `Ingest` reads it, start lines named from `meta.json`, assistant lines marked
  with their message's last stamp over the whole read (D279), `finished` as a `Finished` record timed by
  `meta.json`'s mtime and placed first, where `Ingest.poll` puts it, and a half-written last line left for the
  next read. The plugin's reader (`plugin/hooks/catch_up.ts`) finds the session's `subagents` folder under
  `$CLAUDE_CONFIG_DIR` or `~/.claude` by the slug of the session's root, then its cwd, then by listing the
  project folders (a `/cd` moves the root, not the slug), and catches up every agent file at `session.start`
  and again at the `turn.complete` of an agent Adapter A does not hold, re-reading only a file whose size or
  time moved. One source per agent: a file whose agent is in Adapter A's roster is never read; a spawn of an
  agent caught up before it starts that agent's events over; a catch-up that finishes after the spawn keeps
  nothing. Refused and counted, never read: an agent file that lists as a link or not a regular file (a FIFO),
  one whose resolved path is not its own spelling under the projects root, and a session folder that resolves
  elsewhere. A file over 4 MiB (`$.fs.read`'s cap) is never read: its agent is kept as `over`, named from
  `meta.json`, with no events, and the pane says `~ N over 4 MiB, not read here` and names `agent-pane`. The
  reader holds no `$.state` of its own: the engine reads a state reference off the file that writes it, so
  `register.tsx` keeps every value (a new `transcripts` value, `transcripts-1`) and hands the reader a keeper.
  `build:plugin` copies the closure of `catch_up.js` too (26 modules).
  Stated limits: the checks and the read are separate calls, so a link swapped in between is not caught; a
  caught-up agent still running is current only as of the last catch-up (the load, or one of its turns'
  ends), since an offset read does not exist; paths are joined with `/` (no Windows).
  Exit checks: `test/catch-up.test.ts`: the events `catchUp` makes from `code-optimizer-5ce5fcb2.jsonl` and its
  `meta.json` equal, event for event, what `Ingest` and `normalize` make from the same files (a changed line is
  the control), every one passes the closed event schema, a half-written line waits and an unparsed one is
  counted. `plugin/tests/catch-up.test.tsx` (hooks runtime, `$.fs` and `$.env` planted): agents from before the
  load are shown and fold to their spend; a 4 MiB + 1 file is never read and gives the notice (a file at the cap
  is read); a link, a FIFO, a file resolving elsewhere and a linked session folder are refused and never read;
  an agent Adapter A holds is never read, one caught up and then spawned is counted once, and one that spawns
  while its file is being read keeps only Adapter A's events; an unchanged file is not read again; a session
  under another slug is found. `test/plugin-state.test.ts` holds `catch_up.ts` to no module state and no
  `$.state` of its own. Live (2.1.316, tmux): a session that ran an Explore agent with no plugin, resumed with
  it, showed the agent after `/agent-pane`, and `catchUp` on that real transcript equalled the follower's events.

- **Adapter A: the in-session pane reads its agents from the engine** (spec §5.1, §11.1, unit R3-2; D316).
  `src/adapter_a.ts` is pure and has no Node, like `normalize`: one engine event and a carry in, the next carry and
  its event-0.3 events out, at the seam between `normalize` and `fold` (§4). `agent.spawn` gives `agent_spawned`
  (the agent type as its name, the description as its task, as `meta.json` gives them to `normalize`); a later
  `turn.start` of the same agent is a wake; each `turn.step` gives a `token_delta` drawn as `normalize` draws a
  message (D276/D279): at the response's first piece, spread from the request to its end; `tool.call` gives
  `tool_call` start and end and `file_touched` for a file tool; `turn.complete` gives `agent_done` (interrupted
  when aborted, after an `agent_error` on an API error) and, from the turn's usage, only what its steps did not
  report, so a step lost to a reload mid-stream is still counted and a heard one never twice; `session.end` gives
  `session_ended`. One source per agent: an agent whose spawn was not seen, the main loop, and the id `session`
  make nothing, and every id carries `:A:`, so none can equal one of `normalize`'s and `fold`'s dedupe never merges
  the two sources. `normalize` now exports `PATH_KEY`, `relative`, `collapse` and `modelOf` so the two share one
  rule. The plugin (`plugin/hooks/register.tsx`) stamps each event with `$.clock.now()` and keeps each agent's
  carry and events together as one `$.state` family member, plus a roster of ids and a fault count, declared in
  `plugin/types/index.d.ts` (restated there, since the engine takes only a self-contained contract; `tsc` fails
  when it drifts from the core, shown both ways). Every `$` call a hook makes is inside a guard that counts a fault
  and lets the spawn, tool call or turn go on. The pane draws only how many agents it holds until R3-4.
  `build:plugin` copies the closure of `adapter_a.js` too (25 modules).
  Exit checks: `test/adapter-a.test.ts`: every kind passes the closed event schema (a grown key is refused); the
  M1 equality per agent: engine events planted from `code-optimizer-5ce5fcb2.jsonl`'s own times fold to the facts
  the transcript folds to through `ingest` and `normalize`, every fact but `start_t`, pinned rather than skipped:
  the transcript writes two prompt lines at a spawn, 127 ms apart, and `normalize` starts at the second, while the
  engine has one spawn (a changed step is the control); a turn's end with 0 to 3 of its steps heard totals the
  turn; and a JSON round trip of the carry at every cut resumes the same events, the carry never changed.
  `plugin/tests/adapter.test.tsx` (hooks runtime): a run reaches `$.state` through a mid-run `session.start`, a
  stranger leaves nothing, a throwing clock fails no call and is counted. `test/plugin-state.test.ts` refuses
  module-level state in `register.tsx` (a `let`, a mutable `const`, a top-level call), since the test kit cannot
  reload a module. The mutant runner's copy carries `register.tsx` for that test.

- **The in-session pane's scaffold, `plugin/`** (spec §11.1, unit R3-1; D313). A Claude Code plugin whose
  `/agent-pane` command opens a pane, empty for now (`No agents in this session yet.`, fitted to the body by the
  core's `fit`), only when asked. Adapter A fills it at R3-2. `npm run build:plugin` copies the core into
  `plugin/hooks/core/` (build output, not committed), since a hooks module can import only its own plugin's
  files: the value-import closure of `frame.js` (24 modules), with every declaration they name, derived by
  walking imports, never typed. It refuses the copy and writes nothing when the closure imports `node:*` or a
  package, holds an `import()`, or names a global the hooks runtime lacks; the runtime's globals are a copy of
  Claude Code 2.1.316's (`scripts/plugin-runtime-globals.d.ts`), so a later build that drops one is caught only by
  R3-6's typecheck against that build's types. Stated limit: `globalThis.process` is not caught (a test pins it).
  `test/plugin-closure.test.ts` plants each refused case into a closure module of a copy of the real build, and
  Node in a module outside the closure (`tail.js`), which must not refuse. The mutant runner's copy now carries
  the two scripts, or its baseline would fail that test. Checked on 2.1.316: `claude plugin validate` passes
  (LICENSE and icon warnings belong to R3-6), `claude plugin test` passes (the core loads in the hooks runtime;
  the line fits at 96, 28 and 10 columns on all four surfaces), `tsc` passes against the engine's types, and
  `/agent-pane` drew the pane docked in a real terminal session at 140 columns.

- **The README opens with a quickstart** (checklist PC-4, for the npm channel PC-2 chose, D313). Two commands
  (`npm install -g @uluops/agent-pane`, `agent-pane`), what you will see, `h` for the hooks, that `auto` mode never
  asks so `⏸` never shows (the PC-1 census's most surprising cost), and `npx` to look first. It says the package is
  not on npm yet and points at Install. The status paragraph moves under its own `## Status` heading, so the
  quickstart is a section of its own. `test/readme.test.ts` holds it: the first section, under ten lines, the
  package named in `package.json` for both the install and `npx` lines, and each `agent-pane` line one the built
  binary accepts; controls fail it on a wrong package, a refused flag and a quickstart that is not first.

### Changed

- **A second pass on the rewrite** (review run #93, five readers). The quickstart starts with `npm login`; Status and
  limits comes before Commands, which is now reference; the recorder's glyph rows moved to `docs/PANES.md`, and the
  contracts maintainer note to `DEVELOP.md`. `docs/HOOKS.md` and `docs/THEMES.md` are split under headings;
  `docs/PANES.md` gains the plugin's notices and what is refused off a terminal. Corrected: ctrl-c quits with exit 0,
  `uninstall` refuses an unreadable `settings.json` and also removes an empty `~/.uluops`, `validate` prints the folder
  line and at most 40 problems, and only the dashboard and a first-position flag are refused by name.
- **The README is rewritten for someone installing the package, and its renderer detail is `docs/PANES.md`**
  (consumer-validate run #92: bored-observer 57/100, accurate but tedious). It had grown to 750 lines by accretion.
  - Requirements (macOS or Linux, Node 22, the npm login, the plugin's GitHub access and git credential) now come
    before the commands that need them. Upgrade leads with the command and `h`; the reasons follow, shorter. Tables
    carry the keys and the marks; the "what waits on you" wall is a table of the rule's messages.
  - New `docs/PANES.md`, "Reading the views": the dashboard's list (rule messages, when marks mislead, a row, the
    header, the window), the rows table, a pane (sizes, the open pane's header and sprite and what a narrow pane drops,
    under the band, the look rule, verdict sources, findings and how they are counted, states, the recorder, cards,
    colour and where it comes from), the view line's notices, the `sessions` command's detail and which session
    `follow` binds. It ships (`docs/*.md`); `check:pack` requires it and the page checks in `test/readme.test.ts` read it.
  - The README's Themes and Hooks sections are short summaries of `docs/THEMES.md` and `docs/HOOKS.md`. Facts only the
    README held moved into those docs: the build stamp and re-pinning (`docs/HOOKS.md`, Re-pinning after an upgrade),
    and installing a build of the repository (`DEVELOP.md`, Install a build).
  - `docs/THEMES.md` names every field a theme can set, read from the theme package's 0.3 schema, with a whole theme
    that `agent-pane validate` accepts (checked with the built CLI).
  - Corrected while moving: the seven-day spool removal happens only when a view runs (`follow` at start, the
    dashboard after its first listing and hourly); the hooks never remove a spool. The plugin needs no
    `settings.json` hooks; it works through a `PermissionRequest` hook of its own. Rows are a pane size, the smallest
    of five, as `src/arrange.ts` treats them. "Pane" in the new text means an agent's cell (and the plugin's
    component); the terminal is the terminal or window. The measured Claude Code versions are stated once, under
    Status and limits, and the docs' install path for npm readers is named once
    (`$(npm root -g)/@uluops/agent-pane/docs/`).
  - `CHANGELOG.md`'s 0.1.0 entry adds the 2.1.354 live trial of the plugin (2026-12-31), as the README words it.

- **Which fenced block is a report's JSON block** (spec §5.2.4; Alex 2026-12-22, uluops-scripts-remediation
  decision 7, option (a) with the fall back; tracker `b5cd809a`). It is now the last fenced span that parses as a
  JSON object: openers are tried from the last fence back, closers from the nearest on (`lastJsonBlock`,
  `src/findings.ts`; the title hook's rule). Before, three backticks with a `json` tag or none opened a block, and
  a sample tagged with another language, or an indented one, unpaired the fences, so a report that listed findings
  drew `not counted` (73 of 2,613 reports in the census). A fence no longer needs a line of its own, the tag is
  read in any case, and a block that is not an object is passed over. **Reversed on purpose:** a broken last block
  decided, broken or not; it now falls back to an earlier block that parses, which can be an example and not the
  report's result. The work stays bounded (run #48 F11): the last 32 fences (`FENCE_CAP`; the most in any real
  report was 22), and no parse of a span that does not open with `{`. A report with more than 31 fences after its
  block's opener is `not counted`. `lastFence` and `FENCE` are gone, with their five F11 mutants.

- **A finding with no title is named by its id, kind and place (spec D342, Alex 2026-12-18).** Some agents' blocks
  are an index into the report's prose: dewey-analyst's records carry `record_id` and `classification`,
  test-architect's issues `id`, `failure_code`, `file` and `line`, and none a `title` or `category`, so every row
  drew `untitled` (8 of 406 reports with findings in the 800 newest subagent transcripts, 2026-12-18; 70 of 3,194
  items; never part of a report). Such an item is now named by the agent's own fields, joined by `, `: an id
  (`id`, `record_id`), a kind (`classification`, `class`, `failure_code`, `code`) and a place (`file:line`,
  `file_path:line_number`, `loc`, `section`), each a non-empty string or a finite number, cleaned and capped as a
  title is. `untitled` stays for an item with none. Not ` · `, which separates fields on the pane's own lines.

- **The theme contract is its own package, `@uluops/agent-pane-theme`, and this one depends on it (F2; spec D336 to
  D341, plan `theme-package-plan-v0_2_1.md`).** The validator, the theme 0.3 schema, the colour maths, the cell-width
  count, the hidden-character table and the reserved vocabulary left the pane: `validate.ts`, the colour block of
  `style.ts`, the width table of `cells.ts`, `HIDDEN`/`hasHidden` of `sanitize.ts` and all of `words.ts` but `SOURCES`
  and `LIST_MARKS`, with the theme schema, the theme negative fixtures and their tests. Before deleting them, each moved
  region was compared byte for byte with the package at `0708be5`; the only differences are the listed ones (the
  module headers, `width` exported, `accentOnTerminal` and `isLight` lifted out of `paletteOf`, the validator's `:16`
  re-export and `toneProblems`, and `1e6a8a5`'s D341 fixes, which the pane takes here). Every importer names the
  package's subpath (`/colour`, `/width`, `/hidden`, `/words`, or `.` for the validator) and nothing re-exports it:
  `tape.ts`, a module that only re-exported `TAPE`, is gone, and so are `body.ts`'s and `report.ts`'s re-exports of
  `Source`. The pin is exact, `0.1.0` (validated as `0.1.0-pre.5` from the local registry; the published `0.1.0` differs only in its version and changelog). **Removed:** the
  `./validate` export and `schemas/theme-0.3.schema.json` from this package, with no re-export (it was never
  published, so no consumer breaks); `check:pack` now asserts the export is gone. `toneProblems` moved to `check.ts`
  (it reads the pane's own state colours, not a theme), measures against `FLOOR.ink` rather than a literal 4.5
  (tracker e23f64ba), and now counts a NaN ratio as a problem where it used to pass. **What it changes that you can
  see (D341):** a colour that is not `#rrggbb` reads as NaN, never an exception, so a hand-built palette with a bad
  `truecolor` no longer fails its pane: that colour is simply not drawn. **Stages (D339):** a stage may import the
  theme package by subpath, and nothing else outside the stages; `stages.test.ts` and `normalize.test.ts` say so, with
  controls for the validator root, a nested path and another package. **The plugin (D337):** `build:plugin` copies the
  package, from this checkout's `node_modules`, into `plugin/hooks/core/agent-pane-theme/` and rewrites every
  specifier for it in the copied files (static imports, `export … from`, `import()` types) to that relative path; the
  package's files are held to the same refusals, and any other bare import, an unexported subpath or a path out of the
  subfolder is refused. **The hook (D338):** the pin, the entry's inline check, the build stamp, the owner check and
  the watch's key all cover the theme package at one path, inside this package's own `node_modules`; absent there is a
  pin failure, and a hoisted or global copy never satisfies it. The entry's mark moves to `agent-pane-hook/3`. **Changed
  from the ruling, with Alex 2026-12-18:** D338 read a `/2` entry as `outdated`, which means "still runs"; a `/2`
  check covers only the pane's files, so after upgrading to this build it runs nothing. A `/2` entry is now verified by
  its own rule: `outdated` while its own pin still matches, `refused`, with `h`'s re-pin offered, once it doesn't.
  `check:pack`'s global install takes the project `.npmrc`'s `@uluops` registry, so it resolves what the checkout does.

- **A session has two spools** (R3-5, D317). `spoolPaths` lists `spool.jsonl` and, since review run #48,
  `data/<session>.spool-r3.jsonl` (`spoolR3Path`); `Ingest` and
  `Pipeline` take a list of spool paths (one path still works); `Found.spool` is now `Found.spools`, and
  `DashboardParts.pipeline` takes the list. Each file's screen is cached by its own path and stops at its own
  last `SessionEnd` (until run #48 an end in either file ended both files' prompts).
- **Test infrastructure**: 18 mutant anchors re-pointed to the code that moved (into `body.ts`, `press.ts`
  and `spool_record.ts`), 11 rewritten for the follower's and the dashboard's two-spool code, keeping each
  mutant's intent. 8 `tty.ts` anchors whose code was rewritten earlier still match nothing.

### Fixed

- **A Node too old to parse the package is told why, not shown a `SyntaxError`** (consumer-validate run #92, dx I-1,
  tracker 223af432). The README said an older Node is refused by name, but on Node 12.22, Ubuntu 22.04's apt
  `nodejs`, `dist/cli.js` stopped at `SyntaxError: Unexpected token '.'`: the check lived in `command.js`, which loads
  after `cli.js` has parsed, and both use syntax Node 12 can't read. The floor and its refusal move to the new
  `floor.ts`, which imports nothing and which `cli.ts` imports statically; both are written in ES2019 syntax. Below
  Node 16, which can't load `install.js` (`??=`), everything but a bare `--help` or `--version` is refused there, before
  any other module loads; from 16 the rule is unchanged, so `hooks uninstall` still runs on 16 to 21. Measured in
  containers on 12.22, 14.17, 16 and 18. `test/old-node.test.ts` parses `cli.js` and its static imports and fails on
  syntax newer than ES2019, and holds that set to `cli.js` and `floor.js`; it failed on the old code (eight uses of
  `?.` and `??`). A `cli.test.ts` case fakes the version with a preload and fails with the early check disabled. Node
  before 12.22 was not tried; one before 12.20 can't read an ES module's `node:` imports and still stops at a
  `SyntaxError`.

- **`your turn` no longer goes quiet when Claude Code changes how it writes the session's lines** (lens run #90,
  sunzi-analyst F-1 and seneca-forecaster SF-1, both reproduced). The main transcript's title, turn-end, typed-prompt,
  `cost-state` and `call-started` lines were found by their exact compact JSON (`"type":"user"`) before parsing, and
  outside the shape gate that names every other format change. Written as `"type": "user"`, all of them were lost and
  the list said nothing; a renamed `turn_duration` was said only after the next typed prompt. Two changes:
  - The match now allows spaces between a key and its value. The test reads the same session compact and spaced and
    gets the same title, turn end, prompt and end; it fails on the old match, as does a spaced `call-started`.
  - A turn that ended (`end_turn`) and still has no turn-end line after `TURN_LINE_GRACE_MS` (60 s) marks the row
    `can't show your turn`, while the session waits. Measured on the real store 2026-12-30: all 4,202 `end_turn`
    replies in terminal sessions had the line, the slowest after 5.7 s (p99 1.8 s), and no terminal session ended
    its file without one; the 780 turn ends without it were all in entrypoints that never write it, which already
    read as unseen. `TurnFacts` gains `endDueAt`.
  - Still unsaid: a renamed `ai-title` (the row shows the project slug, not a title) and a renamed `cost-state` (the end
    comes only from an installed `SessionEnd` hook).

- **The list's prompt screen keeps the spool lines the follower keeps** (ship run #89, code-auditor I-5, reproduced).
  The screen weighed a line against `LINE_CAP` in characters, `Tail` in bytes, so a prompt line of multibyte text
  over the cap in bytes was on the list while the follower skipped it. The screen now weighs each line in bytes. Its
  reads also start on a character now: a read cut inside one decoded its two halves as replacement characters, which
  weigh more bytes than the file holds. The test writes a line of `€` exactly at the cap and one byte over, and
  checks the screen and `Tail` agree; it fails on the old screen, and two mutants are killed.
- **Catch-up keys its agents by objects with no prototype** (ship run #89, security O-2, not reproduced). An agent
  named `__proto__` or `constructor` would have been lost by a plain object under Node. The engine runs hooks with
  `Object.prototype` frozen, and there both were already listed, so the new test passes on the old code too; the
  change makes the outcome independent of that.

- **The suite runs on a Node built with a shared library, as Homebrew's is** (lens run #90, seneca-forecaster SF-5,
  reproduced). The hook tests' layouts link or copy `node` into a prefix of their own, and Homebrew's `node` loads
  `libnode` from `../lib` beside it, so it could not start there: 39 of 134 hook tests failed on Homebrew Node 26,
  on the layout the README names as supported and whose provenance check is weakest. The layouts now link the real
  `libnode` files into their `lib`. The suite passes 1,698 of 1,698 on Homebrew Node 26.13.1. CI adds Node 26 (it
  ran 22 and 24); its runners' Node is static, so the shared-library case stays a local check.

- **A report, and the open pane's body, are no longer read through a linked `subagents/` folder** (ship run #87,
  security I-1, reproduced). The F-4 fix gave transcripts and `meta.json` a canonical root, but the report read
  (`pipeline.ts`) and the open pane's read (`tty.ts`) went through `readBody`, which opened its `Tail` with none. A
  static link at `<session>/subagents` to a folder holding the same agent file name showed that folder's report in the
  pane and as the agent's verdict, which README's link promise rules out. `readBody` now takes the open options, and
  both callers pass the projects root `Ingest` uses. The test fails on the old code (the verdict reads the planted
  report); each of the two reads fails it on its own; three standing mutants are killed.

- **The dashboard's spool screen skips a line over 4 MiB instead of holding it** (ship run #87, security I-2). The
  screen reads a spool back from its end in 64 KiB pieces, and the piece carried over to the next read had no cap and
  was split again with each one: a 64 MiB spool with no newline held all of it and took 2.9 s (3.3 s measured on the
  old code here; about 20 ms now). A carry over `LINE_CAP` is now dropped and the screen reads back to that line's
  start, a completed line over `LINE_CAP` characters is skipped, as `Tail` skips one, and the carry is joined to the
  next piece rather than split again. Prompts on both sides of a long line are kept. A spool's lines are written by the
  hooks and are small, so no real spool reaches this.

- **CI runs again on Linux.** Every run failed from 2026-12-04 to 2026-12-23 (41 runs). First, the hook tests linked
  their `node` to the runner's, which GitHub leaves group-writable, so D295 rightly refused each install; the tests now
  link to a private copy on such a machine. Then, from 12-18, `npm ci` could not read the restricted
  `@uluops/agent-pane-theme`; the workflow now takes a read-only `NPM_TOKEN` secret and says so when it is missing.
  No product change: the suite passes in Linux containers on Node 22 and 24, `node` at 0775 and 0777.

- **A test ran a fresh copy of `node`, and one run of it took 840 s (tracker 643ce33e).** Test only; nothing a
  person installs changes. The D295 test for a group-writable `node` copied the real binary (a hard link can't be
  chmodded without changing the real one) and ran the CLI with the copy. macOS assesses a new binary on its first
  launch, and under load that outlasted the mutant runner's 60 s limit and turned its controls red. The test now calls
  `installHooks`, which the command calls, with a small stand-in at `bin/node` that is never run; its mode bits are
  real, not faked. It also gained a control: the same stand-in at 0755 installs. The exit status and stderr prefix it
  used to check are held by the group-writable package test. Rejected: one copied node shared by the suite, which
  still pays the assessment once per mutant. No other test runs a copied `node`; the rest only stat or hash it.

- **A frame erased nothing and flickered nowhere: rows flickered blank on a wheel turn inside tmux (Alex 2026-12-21,
  iTerm2 3.7.7 in tmux 3.6a, the acceptance kit).** `paintScreen` wrote each row as `ESC[2K` and then its text and
  relied on the synchronized update (DEC 2026) to hide the blank between. tmux's default `terminal-features` has no
  `sync`, so the mode never reached iTerm2, which painted mid-frame: the 2026-12-02 bug, past its fix. Every row is
  now written to the full screen width over the last frame, with no erase: `screenRows` drops a row's trailing blanks,
  so `paintScreen(rows, cols, height)` pads each row to `cols` cells (its SGR left out of the count, a style left
  open closed first) and a frame shorter than the screen to `height` blank rows. The closing `ESC[J` is gone with the
  erase (it also could not be placed after a full last row without taking its last cell, the 2026-11-30 bug).
  `paintScreen` takes `cols` now. The frame's content is unchanged; only what is written for it. A full frame is a
  few KB larger where rows were short (the pad), and smaller by the erases. Tests replay frames with the sync
  ignored and look for a blank row, with the old painter as the control; six mutants of the old shape are replaced by
  nine of the new.

- **The full mutant pass on the fixed runner (tracker a5b5d89c), and what it found in the runner.** A first pass on
  `e64dacc` ran as two shards side by side, at load 9 to 11 and over about 20 hours. 562 of 2,126 mutants were
  "killed" by the 60 s timeout, none of them named, and 15 `equivalent` mutants came back STALE. Rerun serially,
  12 of those 13 shard-0 STALE entries held, as did the R3-4 equivalent below and both DA-3 ones. Of the other
  two, one died once more at load 11 without a timeout and then held on a third run; `hooks ranks second` and the
  rest held. So the runner now runs a timed-out mutant once more and names the ones that time out again (a real
  hang hangs twice). A STALE line names the tests that failed. A filtered run controls only the files its mutants
  edit (a one-mutant rerun cost ~40 min of controls on all 55). The suites run without `CLAUDE_CODE_SESSION_ID`, as
  from a terminal: `test/binding.test.ts`'s canary checks the live session, and its `ps -A` (2 s) ran out under a
  session's Bash tool and sank a no-op control twice. Under load a flaky test can still turn a survivor into a
  kill, so a loaded pass's survivors are a lower bound. Survivors: `a main call is never kept` and `a restarted main
  transcript keeps its calls` (`src/ingest.ts`). Since DB-74 retired D152, a main call only dates main activity
  (`mainActiveAt`). The resume test's call opened a new message, whose tick resumed the session on its own, and the
  D149 restart test still asserted D152's closing rule, which could no longer fail. Both tests now hold the calls:
  a later call line of a message begun before the end resumes it, and a restart empties the calls. Each was shown
  failing with its mutant applied. `R3-4: a wide character's right half is drawn as a cell` is equivalent, with its
  reason. `D338: the watch's key leaves out the theme package's dist` survived once in the loaded pass. It dies
  serially and by hand, and why it survived is not explained. **The full pass, serial, on `0f0ceec`** (2026-12-20,
  ~13.5 h, load 1.5 rising to 6): 2,095 killed (12 by repeated timeout, each a mutant whose hang is the
  failure: a FIFO open, write retries, a backtracking regex, one hash bucket), 30 equivalent, 0 STALE, and one
  survivor, `U20b: a row is read whole before it is cut` (`src/sprite.ts`). That cut (run #52) bounds the cost of a
  hand-built icon row and changes no output, and no test fed a long row. `test/sprite.test.ts` now times two icons
  whose rows run to 2^25 characters, under 500 ms: read whole they took ~2.9 s, cut first under 5 ms.
- **U20a review fixes (runs #50, #51; spec D329, D330, Alex 2026-12-16).** A sprite's colours off the open pane's
  ground: `SPRITE_INK` stays, its dark-terminal assumption stated beside `TERMINAL` (D329); a muted (done) body at 16
  colours draws as ink, as D264 draws a theme's muted, on both front ends (D329). A dropped accent still draws as ink,
  and where an emblem half and a body half would take one colour in one cell, the emblem's half alone is drawn
  (`Halves.emblem`, set by `spriteLines` from the bare body; D330): before, 174 cells across 12 themes at 16 colours
  fused an emblem's edge into the outline. A cut-out of the dropped accent was ruled first and withdrawn: the bodies
  keep the emblem's window empty, so the emblem vanished whole. `halfBlock` is now the one statement of the
  character rule, applied to roles by the painter and to colours by both terminal writers (`cellChar`), so R3 draws
  the character R1 does. An unsettled sprite mark styles plain instead of throwing. `take-handoff` refuses an entry
  the studio has not published or whose gates did not pass (SG-1), stages before it swaps, and names what a re-take
  owes (the manifest hash pinned in `test/shipped.test.ts`, D326, an `@uluops/sprites` bump; FI-1, X-1).
  `gen-shipped` escapes a comment terminator in `profiles.source`. `Theme.sprite` declares `emblem` and `legend`;
  identity fields are read by type, not asserted; `withProfile` fills a null `agent_type` or `profile`. One theme
  binding per agent per frame. Tests: sprite rows held exactly per tier, the look rule held at frame level.

- **The in-session pane's catch-up and Adapter A, after review run #47** (tracker `-uluops-agent-pane`, run
  #47: post-implementation with agentic-security-analyst at R3's first review point, spec §11.1).
  - Catch-up no longer runs at `session.start`, whose hook the session's start waits on: it runs when the pane
    is opened (`/agent-pane`) and at an unheld agent's `turn.complete`. `HookBudget` stops a hook's clock while
    its `$` calls run, so nothing bounded the wait (agentic F1).
  - A pass is bounded: at most 64 agent files and 32 MiB, newest first; the rest are counted (`unread`) and read
    by the next pass. A folder planted with many files stalled the session and grew `$.state` (security F1). The
    held values are read once a pass and the transcripts value written once (`Keeper.held`/`done`), not once per
    file. `transcripts` is now `transcripts-2` (`unread` added); a value an older build wrote is read as empty.
  - A tool call's start is recorded beside the call, not before it: the tool runs at once, and the end is still
    taken after the start (agentic F1). A plugin test holds the start's state write until the tool has run, and
    fails against the old order (shown).
  - The root's and cwd's folders are tried before a folder a listing found earlier, so a listing match cannot
    pin itself ahead of the session's own (agentic F4).
  - The pane's text: every line fits a 28-column body whole (the VS Code dock cut the over-4 MiB notice before
    its instruction), words lead, no backticks; and it now says what it counted and could not show: transcripts
    over 4 MiB, files left for a later pass, refused files and faults, where it said nothing or "No agents".
    `ui.render` guards its reads and a width that is not a number; `/agent-pane`'s registration counts a fault.
  - A caught-up agent's name is cleaned and capped before it is kept (`nameOf`, `normalize`'s rule), not stored
    raw in `$.state` (security O2). `usageOf` reads each counter as a number rather than casting the object.
  - `messageOf`, `isStart` and the D279 marking moved to `src/lines.ts`, which `ingest` and `catch_up` share; the
    copies were justified by `ingest`'s Node imports, which these helpers never needed (code-optimizer).
  - Tests the review found missing: the re-read at an unheld agent's `turn.complete` (deleting it left every
    test green); each `stat` refusal alone and a linked session folder at its own spelling; a session id that
    fails its pattern, `$CLAUDE_CONFIG_DIR` and a linked projects root, an unsearchable project name; size-only
    and time-only changes; the pass bounds; the catch-up equality over nine meta and text shapes (the no-meta
    test had been passing on the finished meta, a defaulted parameter); lost blocks, a stopped source and a
    usage line of another type counted; a file path deep enough to tell the cwd apart; prototype-key ids.
    `README.md` no longer claims a per-agent `~` the pane does not draw yet, and names `$CLAUDE_CONFIG_DIR`.
  - Left for later, recorded on run #47: the per-agent event log rewritten whole per event (to settle with
    R3-4's reader), `PersistentMap`'s bucket collisions (shared with the follower), and the R3-5 design items
    (D317's trust basis, `⏸` for unheld agents, reserved glyphs).

- **Wheel scrolling no longer runs on after the wheel stops** (`src/tty.ts`; Alex 2026-12-12, from the dashboard
  into a session: the third scroll lag). Every key or wheel report drew a whole frame, about 17 KB at 200×60. A
  trackpad reports every 2 to 8 ms: in a pty, 600 reports wrote 166 frames, 2.7 MB, in 1.3 s. `descriptorScreen`
  drops stale frames only when the terminal stops taking bytes, and iTerm2 takes them as fast as they come and
  paints them later, so it queued every stale frame. Not the CPU this time: a scroll step with its draw measured
  about 2.5 ms on the installed build, and its output settled 35 ms after the burst with a fast reader. Now `run`
  holds key frames to one per `KEY_DRAW_MS` (16 ms, one frame at 60 Hz): every key still acts at once, and the
  held draw draws the newest state when the wait ends. A frame equal to the last one handed to the screen is not
  written (the wheel past a pane's end); a resize writes it regardless, since the terminal may have reflowed. A
  held draw is cancelled when the view stops. The same burst on the same session now writes 14 frames, 220 KB
  (60417d11) and 27 frames, 426 KB (51a7c9a0), against 166 and 143. The U14 key test and the backlog test now
  state the new contract: a key draws at once only when the last frame is `KEY_DRAW_MS` old, and the backlog
  test counts draws, since an equal frame is no longer written. Tests: a 40-report burst acts on all 40 and draws
  within the budget, the last frame being the newest state; an equal frame is not written and a resize writes
  it; a held draw writes nothing after stop. Five mutants (`scroll lag`): four killed, and one equivalent (dropping
  the cancel at stop), since `guarded` already refuses to run the held draw once the view is over.
- **The README records the three scroll lags and how to tell them apart** (Develop, "When scrolling lags"), with
  the two measuring scripts committed in `scripts/lag/` (not shipped): `draw_cost.mjs` times the step, draw and
  scroll over live sessions; `scroll_burst.py` drives a built binary in a pty and reports frames, bytes and settle
  time, with a throttled reader to stand in for a slow terminal. The 2026-12-10 wrap fix has no test of its
  speed; that script is its only check, as the README says.

### Added

- **Hooks without the chore: `h` installs them, and re-pins them after an upgrade** (spec D314, PC-3; Alex
  2026-12-12; review run #45; `src/install_run.ts` new, `src/cli.ts`, `src/tty.ts`, `src/dashboard.ts`,
  `src/interact.ts`, `src/install.ts`). With no hooks of ours (state `none`, or `dead`: entries whose `node` or
  package is gone, as after `brew upgrade node`), the dashboard header and `follow`'s view line say `hooks: off ·
  h installs them` in place of `no hooks`, and `h` runs `hooks install`'s own checks and write. With entries of
  this same install (both events, `/2`, the same `node` and package by path) pinned to another `version+stamp`,
  the line says `version changed · h re-pins hooks` in place of `hooks refused`, and `h` re-pins them, keeping
  the spools. The same version with other code keeps `hooks refused: code changed since install` with no offer
  (D150, D219). From a copy that is not the running node's global install (an `npx` cache, a linked checkout) the
  line reads `no hooks · they need a global install` and `h` does nothing. A global copy that provenance refuses
  for another reason (group-writable under umask 002, another owner, inside a work tree) is offered nothing: the
  line names the refusal, `no hooks · <reason>` or `hooks refused: <reason>`, in place of `code changed`, which is
  not why (Alex 2026-12-12, review run #46). A refused `h` shows `hooks not installed` or `hooks not re-pinned`, `the reason
  prints when you quit`; a throw from the install is caught as a refusal with fixed text, so a key never ends the
  view. `h` counts only pressed alone: an `h` in pasted text, or riding with other bytes, does nothing. The state
  is read on the press, not taken from the last tick, and a kept refusal is dropped once the hooks run. In the
  dashboard `h` is handled before the list's key (which it leaves up) and before the entered row, which never
  sees it. `hooks install`'s checks, write and texts moved from `cli.ts` to `src/install_run.ts` unchanged
  (`installHooks`, `hookOffer`), so tests can hold them; its output is byte-identical.

  **Readings ruled by Alex 2026-12-12 (recorded on the D314 row):** "older" `version+stamp` is "not this one"
  (stamps are digests, unordered), so a downgrade is offered too; "a run of the CLI" is the dashboard and
  `follow` (see below); `dead` entries get the install offer.

  **The re-pin is offered, not automatic (Alex 2026-12-12, review run #45).** The first build re-pinned by itself
  when the dashboard, `follow` or `sessions` started, with one stderr line. The circumvention review (A1/A2,
  MEDIUM) showed what that cost: a build stamp is self-declared, so anyone who can write the global package can
  edit `dist` and write any well-shaped stamp beside it, no version bump needed, and the next run pinned their code
  and turned D150's `refused`, the person's one sign of tampering, into `ok`, with the line printed just before the
  view took the screen. Checking the stamp's digest would not help: the same writer can compute it. It also made
  `sessions`, a listing agents run, a writer of `settings.json` (A4), and moved the `hooks silent` window (A5).
  Alex chose to offer the re-pin: every write of `settings.json` from the views is a key a person pressed, and a
  forged stamp shows the offer rather than clearing the alarm. No command writes hooks unasked; `sessions` writes
  nothing. **Rejected:** the automatic re-pin; keeping it automatic but visible (in the header, views only),
  which leaves A1's blessing in place; keeping it as ruled with the cost written down.

  **Review run #45 (general-purpose PROCEED 84, circumvention-forecaster HARDENED 76):** A1–A5 closed by the
  change above. M1, the CLI wiring untested: the offer is now `hookOffer` in `src/install_run.ts`, tested on a
  real global layout (install, upgrade named and re-pinned with the spool kept, same-stamp code change refused, an
  `npx` copy told to install globally, another prefix's entries no upgrade, a group-writable build offered and
  refused with its `chmod`); the one line wiring it into `looks()` and `saidAfter` stay untested (they need a
  terminal). L1 (a false line on every run) went with the automatic re-pin. L2/A6, a pasted `h`: alone only. L3:
  the comment now says `h` stops the view for two hashes of `node`, about two seconds on a static one. L4, L5 as
  above. L6: README and the `interact` comment say `h` leaves the key up. L7: `upgradeDue`'s comment no longer
  says a hand edit is the watch's to report. L8: the spec row's commit.

  **Review run #46 (circumvention-forecaster, confirmation pass on the run #45 fixes, HARDENED 84):** no path
  writes the hooks without `h` alone or `hooks install`; the A1–A5 class is closed. Its MEDIUM landed in the
  previous round's own fix: run #45's build offered `h` to a copy provenance refuses, and when `h` was refused it
  printed `chmod … go-w`. On a shared Mac another account in the `admin` group can edit a group-writable package;
  the view then said `new version · h re-pins hooks`, and following the advice pinned that account's code, the
  write D295 exists to refuse. Alex chose: `h` is offered only where `hooks install` would accept this copy, and a
  refused copy's line names the refusal (`refusalWords`). **Rejected:** keeping the install offer for a refused
  copy with no hooks (the same advice, before the first install); going back to no offer and `code changed`
  (wrong about why). Also: the line says `version changed`, not `new version`, since the version is the package's
  own claim (A3); `h` asks for the upgrade again on the press (A5). Stated in the README as limits, not fixed: an
  edit made after a real upgrade rides its offer (A2), and something that can type a lone `h` into the terminal
  is a key (A4), as it could type `hooks install`.

- **The README documents the dashboard, and a test holds its usage block to `--help`** (dashboard spec DA-7, §7;
  review run #77; `README.md`, `src/cli.ts`, new `test/readme.test.ts`). `USAGE` leads with the dashboard's form,
  `agent-pane [--since <age>] [--plain] [--no-mouse]`, with the window's units; the exit codes move to a closing
  line covering the dashboard and `follow`, and `-h, --help` says it works among their flags. Before this, `--help`
  named no way to open the dashboard. The README gains the usage block and a Dashboard section: the frame, the
  keys, the marks with what they cannot tell beside them, a row's cells, second lines, the header and fleet strip,
  and the window, cap, folds and fault marks. Review run #77 (five reviewers) found the first draft repeated the
  on-screen `?` key, Hooks and Sessions and put the limits last, past where readers stop (bored-observer,
  Epicurus); Alex chose to cut and reorder, so each rule now has one home and is linked: the window's N + 1 rule in
  Sessions, retention in its own Hooks paragraph, the findings words in Reading a pane, the word glossary behind
  `?`. Also: `⚠ n elsewhere` in the view-line table, with `main ⏸ BLOCKED` and it stated as not notices (the
  table and the "shown only when nothing is wrong" rule disagreed, run #77 C5); the entered session in Which
  session; `sessions --since 3d`'s comment no longer says "every row" (it is capped at 20 without `--all`, C1);
  First frame no longer says the hooks add "only" BLOCKED and the end (they also give `waited`, C3). The frame is
  rendered by `listFrame` from `test/list-fixture.ts`'s sheet at 80 columns, not drawn by hand: run #77 matched it
  byte for byte. `test/readme.test.ts` spawns the built `--help` and requires exactly one README block equal to it;
  its control rebuilds the pre-DA-7 usage and shows the extractor finds it and the equality rejects it, and main's
  README fails it. The mutant runner now copies `README.md` into its temp tree, which the new test reads.
- **`agent-pane` with no arguments opens the dashboard** (dashboard spec DA-6, §5.5, D308, DB-10, DB-16; new
  `src/command.ts`; `src/cli.ts`, `src/spool.ts`, `src/dashboard.ts`, `src/dashboard_rows.ts`). On a terminal, the
  bare command opens the `Dashboard` over sessions active in the last `1h` (`DEFAULT_WINDOW`); `--since <age>` widens
  the window by `sessions`' rule (N + 1 units) and is refused with `sessions`' own text when bad; `--plain` and
  `--no-mouse` work as in `follow`; `--all` is `sessions`' alone and is refused here. Each listed session's pipeline
  is bound as `--session` binds one (source `flag`) and reads the spool discovery found. Off a terminal, no arguments
  still prints usage and exits 0; any argument is refused with the dashboard's text (`the dashboard draws to a
  terminal …`), exit 2, where it used to say `no such command`. A mistake in the flags or the window is named before
  the missing terminal. `finish()` now exits hard after any view, the dashboard included, since a view holds stdin
  open. The decisions live in `src/command.ts`, not `cli.ts`, because the CLI's tests spawn the built binary and the
  mutant runner cannot reach it; `follow` and `sessions` take `flags()` and `SINCE_REFUSED` from it, so the window's
  refusal text has one home. `follow` and the dashboard share the theme loading and the terminal run (`looks`,
  `drawn` in `cli.ts`); a failure prints `dashboard stopped:` or `follow stopped:` as before. After review run #76:
  how the dashboard is put together (`onTerminal`, `bindingOf`, `dashboardSetup`) moved into `command.ts` too, since
  wiring left in `cli.ts` (the terminal test, the window, the sweep, the binding) could be broken with every test
  passing; the signal handlers and the exit backstop are registered before `run` takes the terminal, so a signal
  during the first tick (the dashboard's first discovery and sweep) stops the view and restores the terminal instead
  of killing the process on the alternate screen (`follow` gains the same); and the hard exit waits for stderr to
  drain, at most a second, so `stopped:` is not cut short on a macOS pipe.
- **Spool retention inside the dashboard** (§5.5). `Dashboard` takes a `sweep` option and calls it after the first
  tick's discovery, then hourly by its own clock (`SWEEP_MS`), keeping every listed session and the entered one
  (`Rows.ids()`), so a `--since` past `RETENTION_MS` never deletes a listed session's spool. A clock stepped back
  makes it due at once. A sweep that throws is tried again in an hour: housekeeping is no reason to stop the
  dashboard. Its error code (never its message, which can carry a path) is kept, and if the last sweep failed, one
  line goes to stderr on quit, after the terminal is restored: `old hook records in ~/.uluops/panes/data could not be
  cleared (EACCES); what was shown was not affected`. Not on the header (Alex 2026-12-10, review run #76): every header
  notice is about what is on screen, and a failed sweep changes nothing there. `follow`'s start sweep says the same
  on quit instead of ending `follow` with `failed:`. Today `sweepSpools` catches every filesystem error itself, so the
  line is for the day that changes. Spec-silent call: **while the last discovery could not list a folder (or the projects root),
  no sweep runs**, since that folder's sessions are unknown, not gone, and a sweep could take their spools; the
  next pass that lists everything sweeps. Stated limit: a folder that stays unreadable defers the dashboard's
  retention for as long (`follow` still sweeps at its start).
- **A reader keeps the spools it reads fresh** (`keepFresh`, `retainSpools` in `src/spool.ts`; Alex 2026-12-10, review
  run #76). Each process's keep set covered only its own sessions: a dashboard's hourly sweep took the spool of an old
  session a `follow` elsewhere was reading, and a `follow` starting took the listed spools of a dashboard open with a
  wide `--since`. Now retention first sets the folder time of every session it keeps to now (`lutimesSync`, real
  directories only, nothing created), then sweeps; retention ages a session by its folder among others, so a session
  being read is one no process sweeps for `RETENTION_MS`. `follow` runs it at its start, the dashboard after its first
  discovery and hourly. Only the folder is set, never the spool file, which discovery dates sessions by (recency, the
  prompt screen): an old session does not start to look new. Stated limit: a `follow` left open more than seven days
  on a session that writes nothing refreshes only at its start, so another process's sweep can take its spool.

- **The `Dashboard` view** (new `src/dashboard.ts`; `Rows` in `src/dashboard_rows.ts`; `ViewState.elsewhere` and
  `.title` in `src/view_line.ts`; `Status.elsewhere`, `.title` and `.known` in `src/frame.ts`; dashboard spec DA-5,
  §3, §5.1 Entering, §5.3, §5.4, §5.6, DB-24, DB-47, DB-55, DB-85, DB-98, DB-113, DB-120, DB-124). Read by nothing
  yet: the CLI opens it in DA-6. It implements `View`: each tick it reads the hook state once, steps the entered
  pipeline with its own budget, then runs `Rows.pass`; its `more` is the entered pipeline's alone, so a deep pass
  never asks for a 0 ms re-poll. Entering a row hands a `Follower` that row's own pipeline (no second read): a row
  holding a slot keeps it, and when the order would take it, its pipeline becomes the one beyond the 50; a row
  without one, or a failed row, gets a pipeline beyond the 50 at once. Leaving puts that pipeline back in the
  order and the lowest holder by plain order gives a slot up, past DB-51's protection, the row left included. The
  deep pass skips the entered row. A step that throws is caught inside the pass: the row drops its pipeline, shows
  its last known state marked `⚠ failed to read`, and is rebuilt once its files grow past their size at the throw,
  at most once a minute (`RETRY_MS`), or at once when entered; a pipeline build that throws is marked the same way.
  An entered pipeline that throws leaves to the list with the row failed; an entered grid that throws drawing or on a
  key leaves with the row's pipeline and settled facts kept, so it still asks, counts and sorts, with `⚠ view
  failed` drawn beside its attention lead, need or not, until a good draw inside; it is not in `n unknown`, since the
  header vouches for its facts (Alex 2026-12-09, runs #74 and #75; `ListRow.viewFailed`, `LIST_WORDS.viewFailed`, a
  line in the list's key). On the list,
  ↑↓ walk the stops (session rows, the headless row, the fold), clamped at the ends; ⏎ enters a session or opens
  and shuts the headless row or the fold; `?` toggles the list's key, and while it shows any other key only puts
  it away; ←→, the page keys and `esc` do nothing. The cursor follows its session id: behind a shut fold or inside
  the shut headless row it lands on that line (`ListFrame.holders`, DB-124); with the fold open, or as a fault row
  above it, it stays; a session gone from the list gives it to the stop now at its place. Inside, `esc` closes an
  open pane or the grid's key first (`Follower.closable`: a lone agent's pane, opened by itself, does not count)
  and otherwise returns to the list, keeping the grid's cursor for the next entry. The entered view line gains the
  fixed part `⚠ n elsewhere` (other listed sessions asking, failed rows left out) after `main ⏸ BLOCKED` and ahead
  of the notice slot, the session's title in the label's place, cut from its end under the label's quarter and
  floor, and, while its pipeline catches up, the row's last known counts beside `catching up`. The header carries
  the machine-wide hook notices (`machineNotices` in `tty.ts`); a row carries its session's own fault, `hooks
  silent` or `hooks failed to record`. `Follower.health` is now the shared `healthOf`. Spec-silent calls: the
  cursor clamps rather than wraps; the list's key swallows the next key; the title takes the slug's floor (`LABEL_FLOOR`); a row whose files vanish while
  entered leaves the list while its view keeps what it folded; a failed row keeps no last known state of the
  pipeline that threw, so one never released sits by recency. The fake store the rows tests used moved to
  `test/rows-fixture.ts`. After review run #74 (tag `da5rev-1209-de473a`: code-auditor, logic-error-detector, a
  general-purpose reviewer): a row whose facts will not settle is failed inside `Rows.settled`, so a sort, a draw or
  the entered view's count never stops the dashboard, and an entered row that fails there leaves its view; a read
  fault fails the row before leaving, so no healthy holder gives its slot up for it; the entered row stays listed
  while discovery finds it (past the window that is only by a standing prompt; a session past the window with none
  is not found and leaves the list while you are in it), and comes back as itself if found again, its pipeline then
  the one beyond the 50; `⚠ n elsewhere` compares sessions by id; leaving clears the entered row's grown mark when its pipeline has caught up, and leaves what it has read to the
  next deep step's before-read size; entering the row already entered changes
  nothing; what the entered line is told, and the hook markers, are taken once a tick; a failed row keeps its cause;
  a dismissal that cannot be stored no longer fails a row; `HookWatch.failures` takes no id for the machine's marker;
  a `health` option replaces a test-only branch. After confirmation run #75 (tag `da5conf-1209-956506`: a
  logic-error-detector, a general-purpose reviewer): a row whose facts would not settle is never judged, so its
  prompts are not dismissed on a failed read, and a failed row stays listed while its prompts stand (§5.6's stated
  limit); a dropped entered row's pipeline is the one beyond the 50; leave no longer sizes the files; what the entered
  line is told is taken before the check that leaves a failed entered row.

- **The dashboard's list, header and list key as a pure stage** (new `src/dashboard_view.ts`, in `STAGES`;
  `listRowOf` in `src/dashboard_rows.ts`; dashboard spec DA-4, §5.1–§5.3, DB-76..DB-81, DB-83..DB-86,
  DB-90, DB-92..DB-117). Read by nothing yet: the `Dashboard` view (DA-5) and the CLI (DA-6) draw it.
  `listRowOf` takes a row's settled facts at the dashboard's clock to the stage's input: its state (asking,
  your turn, stalled by settled facts; live or open by recency when it has none, so a counting row is never
  in a waiting group; ended by a standing end; a failed row never needs you) and its ages already formatted,
  the row's in `sessions`' form and a prompt's, a stall's and a turn's in D147's, so the stage reads no clock.
  `listFrame` draws the header row and the list: six groups under two zone rules (`WAITING ON YOU`, bold while
  anything waits and muted otherwise, with `nothing waiting` when empty; `EVERYTHING ELSE`, muted), newest
  first-line time first within a group; cells in DB-78's order (mark, id, title, attention, counts, spend,
  age), a waiting row with no age; the attention lead (`main ⏸ BLOCKED`, an agent's `⏸ BLOCKED`, `◌ n stalled`,
  `› your turn`, a hook fault, a muted `✖ error`, then the newest working agent on a live row); narrowing by
  spend, the finished count, the title to its floor, then age; the cap of 20 protecting asking, your turn,
  stalled, then failed and hook-fault rows, with `+n older`; the headless row by its worst state with sums
  marked `~`; the ended fold, failed and hook-fault rows above it; door lines from one generator (long words
  at 120 columns and up, cut by DB-84's order, never between a `+` and its number); the height rule (all,
  your turn's only, or none, and the rule says `no room for details`); the fleet strip; the header's
  narrowing; and the list key behind `?`. Spend reads `412k agent tok`, the spec's whole thousands, not the
  meter's `412.0k`. The list's words are `LIST_WORDS` in `words.ts`, kept out of the theme fence: fencing
  `back` and `last` would refuse ordinary theme labels. After review run #73 (tag `da4rev-1208-957ca7`: code-auditor,
  logic-error-detector, a general-purpose reviewer): an ended failed or hook-fault row is protected by the cap, as
  `n unknown` needs; an expanded headless session that asks draws its own door line; the fold counts and sums
  interactive sessions only, and an expanded ended headless session is drawn inside it, or in the ended group when
  no interactive row has ended; the headless row leads with its worst need, never the first row given; counts take
  `~` only from a short sum (a one-session sum included), and a row's own spend only from an estimated meter;
  header notices take the view line's rank (`noticeRank`, `INFO` now exported from `view_line.ts`); clock forms are
  taken by meaning; a cut never ends on a `+` standing alone; a NaN scroll or turn draws as 0; an empty window keeps
  both rules; the key fits 80 columns; and `ListFrame.holders` names the stop that hides each folded session, for
  DA-5's cursor.
- **The list's distinctive phrases join the theme fence** (`src/words.ts`; dashboard DB-125). `LIST_FENCED`
  (`asking`, `your turn`, `main thread`, `nothing working`, `nothing waiting`, `turn over`, `since your prompt`,
  `no room for details`) is in `PANE_WORDS`, so a theme title, drawn beside them on the list, cannot spell one.
  `back`, `last` and `ask(s)` stay out: fencing them would refuse ordinary labels such as `Last call`. A theme slot
  holding one of these phrases now fails to load where it loaded before.
- **A muted carrier for the list** (`src/style.ts`, `src/compose.ts`; DB-104). `EmphasisMark` takes `muted`,
  drawn in the fixed grey an unpainted pane's muted words use, and in the terminal's own ink at 16 colours (a
  stated limit, as D262's grey). `composeList` lays the list's lines with their spans, cut with the line; it
  draws no pane, so no pane cell can take a list span.
- **A session's needs, counts, spend and door facts as one settled record** (`src/derive.ts`, new
  `src/dashboard_rows.ts`; dashboard spec DA-3 part 1, §0, DB-28, DB-59, DB-63, DB-64, DB-66, DB-79..DB-81,
  DB-87, DB-101, DB-102, DB-105, DB-106). Read by nothing yet (the dashboard's rows, DA-3 parts 2 and 3; its
  list, DA-4). `needsOf` reads a pipeline's facts at the dashboard's clock into times: the standing end, every
  standing main prompt, each asking agent's open prompts, whether any agent is stalled, your turn's facts and
  `mainActiveAt`. Times rather than ages, so a row that gives its pipeline up keeps them as its last known state
  and its ages keep advancing. `asking`, `stalled` and `yourTurn` are one function each over that record. An
  agent asks when `blocked` is among its active signals, never by its first signal, so an agent that errored
  while its prompt stands still asks. Your turn needs a turn-end line newer than the last main tick or call,
  no background agent pending on it, and no unreported background shell task younger than `BG_TASK_HOLD_MS`
  (10 min) at the clock, so a held turn begins as the clock passes with no new line. `newestPrompt` is the
  newest standing prompt over main and agent prompts, the header's age. `settle` adds the shared counts, the
  summed spend (estimated when any meter is, unavailable when none is), the title, and the door facts as
  values: who asks (the main thread, and the asking agents' count with the one's title), the working set
  (`working` or `long_tool`, neither `blocked` nor `stalled`) newest spawn first with at most 4 titles, the
  at-work cell's newest working agent, and, for a row that does not ask, the agents back since your last
  typed prompt (the span open at the prompt and closed at now) with their findings summed and the uncounted
  and cut ones kept apart, and the last agent back with its own findings. Words are DA-4's.
- **`Discovery`: which sessions the dashboard lists, their shallow values, and the spool screen**
  (`src/dashboard_rows.ts`; dashboard DA-3 part 2, §5.1, DB-36, DB-43, DB-49, DB-50). Read by nothing yet.
  Each run stats every session's main transcript, and the subagent files and spool of sessions whose main
  file changed within the window plus `DISCOVERY_SLACK_MS` (2 h, C-3's longest main silence while subagents
  wrote was 62.6 min); recency is the newest of those mtimes, and the window lists a session by it. It screens
  every spool changed within `BLOCKED_HOLD_MS` (24 h): the spool is read back from its tail to its last
  `SessionEnd` or its first prompt older than the hold, and each `PermissionRequest` is judged against the file
  of the agent that asked (`agent-<agent_id>.jsonl`, or the main transcript): a prompt newer than its asker's
  file stands, since nothing writes an asking agent's file while its prompt stands (C-9), so siblings that keep
  writing do not count against it. A session with a prompt standing is found past the window. What is cached
  is the screen's prompts, keyed by the spool's size and mtime, never a verdict: each run judges them again
  against the clock and the askers' files. `dismiss` keeps a dismissal per prompt (its time and agent), in
  memory, so a trailing write after a close does not raise it again and a new prompt is a new candidate. Each
  listed session's first `ENTRYPOINT_READ` (256 KB) bytes are read once for `entrypoint` (`sdk-` is headless)
  and the first timestamped line's time; not found in a shorter file, it is read again once the file grows;
  not found in the whole read, the session is interactive and its first-line time is the file's birthtime.
- **`Rows`: the listed sessions, their pipelines, and the deep pass** (`src/dashboard_rows.ts`; dashboard DA-3
  part 3, §3.1, §5.1, DB-15, DB-29, DB-31, DB-38, DB-42, DB-43, DB-45, DB-49, DB-51, DB-54, DB-56). Read by
  nothing yet (the `Dashboard`, DA-5). `pass(now)` runs discovery every `DEEP_MS` (2 s) and a deep pass every
  `POLL_MS` (250 ms) while any pipeline has not caught up or its last step returned `more`, else every `DEEP_MS`.
  Up to `DEEP_ROWS` (50) rows hold a pipeline, by one order that decides both who takes a free slot and who gives
  one up: sessions that need you (interactive before headless), hold candidates, live or open interactive, live
  or open headless, then ended, most recently ended first. A row ranks by its settled facts: its pipeline's once
  caught up, else its last known state; a row never read, or grown since it gave its pipeline up, by recency. A
  holder not yet caught up gives its slot up only to a higher group, so a cold restart's unread rows are not
  released half-read. A row that gives its pipeline up keeps its last known state: the whole settled record when
  the pipeline had caught up, otherwise the one before, or none. When its files grow past their size at release,
  it ranks once as never read, so a resumed session is read again (DB-56). A hold candidate whose pipeline has
  read to the end since the screen is confirmed when it asks, and otherwise its prompts are dismissed. A deep
  pass spends at most `READ_BUDGET` in two halves: rows not yet caught up in slot order up to half, caught-up rows
  up to `WARM_STEP` (256 KB) each from what is left, then the rows not yet caught up from any remainder. Entering a
  session, the extra pipeline beyond 50 and failed rows are DA-5's.
- **DA-3 after its review (run #71; dashboard spec 0.1.19, DB-118..DB-123)** (`src/dashboard_rows.ts`).
  - *The hold rests on the pipeline's verdict, not on candidacy.* A session past the window stays listed while its
    settled facts ask and a prompt of the screen's list stands. The build had held it only while the prompt was
    newer than its asker's file, so a main `AskUserQuestion` standing through a background report (which writes the
    main file) left the list one window after its last write. `Found` now carries `prompts` (the screen's list) and
    `candidates` (those newer than their asker's file) apart. A row with no settled facts is a candidate on any
    standing prompt of the list (DB-123), so a restart reads such a session once rather than leaving it unlisted.
  - *Slots* (DB-118): within a group, a row never read or grown since release ranks above the read rows, so every
    listed row is read at least once; a caught-up holder of under `MIN_HOLD_MS` (30 s) gives its slot only to a
    higher group. Run #71 simulated 841 pipeline builds in 60 s for a 111-session headless burst, and 70 of 120 rows
    never read on a cold wide window, under the order as first built.
  - *The grown rule* measures what a row had read (its files' size at the last read to the end, spool included), so a
    resume written between that read and the release counts; a row given up with a backlog is grown at once, and one
    given up before it caught up keeps its mark.
  - *Faults:* a wall clock that steps back makes discovery and the deep pass due at once (before, both waited out the
    step); a folder that cannot be listed for a reason other than its absence is reported in `Discovery.failed` and
    its rows are kept, not dropped with their pipelines; a spool that cannot be read is screened again, not cached as
    empty; a prompt stamped after its spool's mtime is taken at the mtime.
  - *Cost:* settled facts are taken once per clock (a sort no longer re-settles a row per comparison; run #71
    measured 28-130 ms a pass on a wide store).
  - *Smaller:* a held session past the slack counts its agents and its spool's mtime; an entrypoint found with no
    timestamped line in 256 KB takes the birthtime; `pass` reports a change when a candidate is dismissed or a row
    moves; the settled record carries `error` (DB-119), kept in last known state.
  - The entered row and per-row failure containment in `Rows` are DA-5's (DB-120).
  - *After the confirmation round (run #72).* A dismissal is kept by the prompt's `t_recv` as written (`Prompt.recv`);
    the clamp moves only its time for age, so a later spool write cannot make a dismissed prompt new. A spool that
    fails after a screen keeps the prompts known; with none known, and for a `subagents/` folder that cannot be
    listed, the session is in `Discovery.unknown` and its row is kept. A clock step back re-bases each slot's hold. A
    hold candidate never read ranks before a read one (DB-118's key in group 1). A row released in a fill is not
    re-opened in the same fill. A row kept while unreadable goes once older than the window and the hold. The read
    size is taken before the step, so a write landing during it counts as unread.
- **`Ingest.poll` and `Pipeline.step` say how many bytes they read** (`src/ingest.ts`, `src/pipeline.ts`), so the
  deep pass can spend its budget across rows. The spool's bytes now count against what the poll reports; nothing
  read after the spool, so no read changes.

- **A transcript `cost-state` line ends the session, with or without hooks** (`src/ingest.ts`; main spec
  D311, dashboard spec DA-2, DB-22, DB-30, DB-40, DB-44, DB-65). Until now an end came only from the
  spool's `SessionEnd`, so a session closed with no hooks never read ended. `Ingest`'s main-line
  prefilter now admits `"type":"cost-state"`. The line carries no `timestamp` (C-6), so the end waits,
  undated, until a main `user` or `assistant` line the old prefilter passes, with a finite time, follows
  it (dated 1 ms before that line, which outranks it), or until the read reaches the file's end (dated by
  the main file's mtime at that read, which C-7 found at or after every line written before the close,
  315 of 315). A turn-end or `<task-notification>` line never follows, whatever its type (DB-65: under
  "any admitted line", 8 of 450 ends would have been dated by a report written after the close). Each
  `cost-state` is dated by the rule and sent once to `fold` as a `SessionEnd` with reason `exit`.
  `Ingest` keeps it as `transcriptEnded`, apart from the spool's `mainEnded`, each cleared only by its own
  file's restart; `MainFacts.ended` is the later of the two, so either closes a main prompt.
  - *Not a replay invariant.* The end's time depends on what was read when (the mtime at the close live;
    a later mtime, or 1 ms before a resume's reply, cold), so a restart can give it a different id. The
    main spec lists it beside `finished` as an exception to replay's same-ids promise (§5.3, U5).
  - *Rejected:* a time-out on silence (a long main-thread tool looks the same as a dead session), and
    `startTime + totalDuration` as its time (before the session's last line in 26 of 458).
- **A spool prompt newer than an end is activity** (`src/derive.ts`, `src/tty.ts`; dashboard DB-39).
  `mainActivityAt` is `mainActiveAt` plus the main thread's spool prompts, and `follow` passes it to
  `standingEnd`, which also counts an agent's spool prompt (`blocked`) after the end: a prompt comes only
  from a running session. `mainActiveAt` stays as it was, since your turn (DB-66) must not read a prompt
  as the turn going on.
- **`Pipeline.title` and `Pipeline.turn`** (`src/ingest.ts`, `src/pipeline.ts`; dashboard DA-2, DB-59,
  DB-66, DB-68, DB-72, DB-75). Read for every session, drawn by nothing yet (the dashboard, DA-3 on).
  `title` is the latest `ai-title` line's `aiTitle`, trimmed, cleaned and capped at 60 code points.
  `turn` is the newest `system` `turn_duration` line's time and whether its `pendingBackgroundAgentCount`
  is above 0 (the key is omitted at zero, DB-75), and the background shell tasks not yet reported, each
  with its start. A task opens on a main `Bash` call's own result carrying
  `toolUseResult.backgroundTaskId` (run in the background, or moved there at its timeout, DB-72); its
  start is that result line's time. Text holding the acknowledgement in another tool's result opens
  nothing. It closes on `<task-id>…</task-id>` with a final `<status>` on a `queue-operation`, `user` or
  `attachment` line, which the prefilter now admits. A main restart clears all of it.
- **`turn.promptAt`, the last typed prompt's time** (`src/ingest.ts`; dashboard DB-102, DB-110). Where the
  dashboard's "this turn" starts, so `n back since your prompt` counts what came back since you last spoke
  to the session, not since the last turn end (DB-91's start overcounted 57 of 332 drawn door lines: you
  type while background agents are pending, and a hook-resumed turn reset it). A typed prompt is C-11's
  `typed()` (`probe/census/dashboard_c11_turn_end.py:85-96`): a main `user` line that is not `isMeta`, not
  a compact summary, carries no `toolUseResult` and no `tool_result` block, is not an interrupt, and has
  words (an image alone has none) that do not start with `<` unless they start `<command-name>`,
  `<command-message>` (DB-110) or `<pasted_content`; with a finite `timestamp`. A prompt typed while the
  main thread is busy arrives as an `attachment` of type `queued_command`, not a `user` line (204 in 30
  days, run #70), and is typed when its `origin.kind` is `human` and its words pass the same test; a
  `task-notification` or `peer` origin is not. The prefilter now admits every line holding `"type":"user"`
  or `"queued_command"`, parsed and tested in full. A typed prompt never dates a pending `cost-state` end
  (D311): only a line the old prefilter passes follows one. The newest by time is kept; a main restart
  clears it. 5 new tests, all failing on `797b18a`; 18 new mutants, and the prefilter mutant `admits only
  queue-operation reports` re-anchored to the new clause, which now carries the report lines too.

- **Row 0 takes header spans, and `Style` takes bold** (`src/style.ts`, `src/compose.ts`; dashboard spec
  DA-0, DB-17, DB-48 by Alex 2026-12-05). The dashboard's header (not built yet, DA-4) draws its title
  `AGENT PANE` bold in the terminal's own ink and its `⚠ n need you` count in the state table's
  `attention`, the black on yellow a BLOCKED cell already uses. `composeCanvas` takes an optional fifth
  argument, the spans for row 0, and cuts them with the line as a pane's are cut; without it row 0 draws
  plain as before, so the view line is unchanged. A header span carries the state or the new
  `EmphasisMark` (`{ emphasis: 'bold' }`, SGR 1), never a role: no pane's pass settles row 0, so a role
  there would have no paint. At `NO_COLOR` nothing is styled, bold included. Mutants: the spans dropped,
  bold leaking onto a pane's cells, and `sgr` losing bold each fail the suite.
  - *Why weight and not colour.* DB-17 asked for the title in "the default palette's `accent`" and the
    count in `alert`. Neither has a source: the default theme is `archetype/default`, which has no
    palette (`paletteOf` returns null), the package ships no themes until U20, and `CellRole` leaves
    `alert` out on purpose. Red is also the grid's `error`, which needs-you leaves out (DB-21). Rejected:
    a fixed header accent beside `GREY` (a colour no theme owns; still open if the live frame reads too
    plain, DB-9), and borrowing an installed theme's accent (the header would change with what is
    installed).

- **Install refuses a `node` or package another user could change** (`src/install.ts`, `src/cli.ts`;
  spec D295, remediation 620498, issue 27661ecb, merged 4be44017 and 624a9da6). `provenance()` proved a
  layout but never asked who can write what it accepted. It now checks `node`, the package folder,
  `dist`, each `dist/*.js` and `package.json`: owned by the user or root (Debian and the Linux leg install
  globals as root), and writable by neither group nor others, the spool's own rule. Two refusals, each
  naming `node` or the package: `foreign_owner` (another user owns it; install it as yourself or root)
  and `shared_writable` (its group or others can write it; the text gives the `chmod go-w` command, which
  computes the path, so none is printed, D148). D150's pin stops a write after install, not one before
  it, and the hook runs that code as the user on every prompt. No parent folder is walked (Alex
  2026-12-03): only root can give a file to another user, so a planted file is the planter's.
  Signing checks the same rule again through each file descriptor it hashes, so a file swapped in between
  the check and the hash can't be pinned; the watch signs without that check. A path that can't be
  stat'd is left to signing, which reads it again and refuses (`hooks not changed`, exit 2). Every earlier
  refusal keeps its reason; this one runs last.
  - *Why two refusals (review run #44, Alex 2026-12-03).* The first draft had one text, "reinstall it".
    npm extracts files at `0o666`/`0o777` masked only by the umask (pacote `fetcher.js`), so under umask
    002 a person's own install is group-writable and reinstalling writes it again: the text sent them
    round the loop D148 and the re-pin text were corrected for. The README's Upgrade says to install
    under `umask 022`.
  - The `hooks changed since install` row in the README now names the next step for `node`.
  - Test fixtures strip group and other write from the package tree they build, so the suite no longer
    depends on the umask it runs under.

- **The escape audit covers every string a frame can draw** (`test/tty.test.ts`, `test/mutants.ts`; issue
  1bc93aaa). The old check poisoned one field, `agentType`. The new one poisons each string leaf of seven
  scenes, driven through the real follower: a grid and an open pane of running agents, a stopped agent's
  handback report, an API error line, a subagent's `PermissionRequest` and the session's end, a theme
  refused for what it holds (its file name draws), `--label` and a version from agent-metrics' record. Each
  leaf is `tag + hostile + tag` (CSI, OSC 0, OSC 8, OSC 52, C1, NEL, bidi, zero-width, U+2028), at four
  colour depths and plain. A frame may hold only the painter's own codes and none of the hidden
  characters, listed in the test and not read from the code's set. A committed table lists the 43 fields
  that reach a frame, so a field that starts or stops drawing fails until the table is read; the keys that
  say how a record is read are poisoned one at a time; and a frame composed with hostile text in a pane
  and the view line, no source in the way, is the one test that kills a compose `put` that stops cleaning.
  The audit is shown to fail on a frame with a raw row. It does not reach the spool's `agent_type`, which
  nothing draws.
- **The model on the name line** (recorder spec v0.7.29 P-g, §3.10, D282-D285; `src/normalize.ts`,
  `src/fold.ts`, `src/project.ts`, `src/apply_layout.ts`, `src/open_pane.ts`, `src/regions.ts`,
  `src/preview.ts`, `schemas/event-0.3.schema.json`). Row 1 of the open pane's header, and `headLines`,
  draw the model the agent ran on after the version, muted with its ` · `: `2.5.2 · opus-5.5`; with no
  version it takes the version's place after the gap. Alex asked for it on 2026-11-30, beside the
  version and not as a row or a table column; the card at or over `CARD_FLOOR`, grid tiles, the compact
  header line and the table draw none, as they draw no version.
  - *The fact* (D282). `normalize` copies `message.model` into the `token_delta` it makes, as
    `data.model`, cleaned and capped at 64 code points, when it is a non-empty string other than
    `<synthetic>` (Claude Code's stamp on a message it wrote itself; all five in the store are API errors).
    Otherwise the key is absent and the event is made as before, spend included. event-0.3 gains
    `token_delta.data.model` (string, 1 to 64, sensitivity `label`), amended in place under D62 as
    `from_ms` and `to_ms` were: an outside reader holding the 0.3 schema, which refuses unknown keys,
    sees the change. The census (`probe/census/models.py`, 2,417 transcripts) found one model per agent
    in every one, six ids, all short-formable. A model is a request's answer, not its request: the
    `Agent` call's `model`, the definition's `model:` and `meta.json`'s `model` (in 46 of 2,418, an alias
    such as `inherit`) are not read.
  - *The fold* (D283). `AgentFacts` gains `model: { t, id } | null`, the newest by `t_ms`, a tie to the
    larger id: a maximum over pairs, so the same events in any order give the same model. A
    `token_delta` without a string `data.model` leaves it as it is, and `fold` reads the key without the
    typed reads that throw and skip a whole event, so a bad model never costs a message's spend.
    `tokenFacts` now takes the event's `t`. `project` writes `identity.model` (the id) beside
    `identity.version`, over any `model` a spawn record's spread carried. Nothing draws before the
    first response.
  - *The short form* (D284). `shortModel` turns an id that matches
    `^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?$` whole into `<family>-<major>[.<minor>]`
    (`claude-haiku-4-5-20251001` → `haiku-4.5`); any other id, a provider-prefixed one included, is drawn
    whole as `clean()` left it. `HeaderNode.model` is the drawn form, `PaneView.identity.model` the id;
    a view with no model reads null, never undefined, whatever wrote it. Stated limits: an unknown id
    is dropped whole when row 1 has no room, and a long one has none below about 98-101 columns.
  - *What gives way* (D285). Unthemed, narrowing: the title is cut to 8 cells (or its own width, when
    shorter), then the model goes, then the title is cut to 3, then the version goes. At 80 columns the
    model shows for every unthemed agent, and titles over 13-15 cells (10-12 with an ordinal reserved,
    the common case: 74-84% of titles) lose their end, by 3 to 5 cells for a median one. Themed, with a
    model: the harness name stays beside while a fixed 8 cells of title, the name, the version and the
    model fit, whatever the theme title's own width, so rows still never depend on a theme value's
    width (D18; d6's guarantee extends to panes with a model); before the model goes, the name moves to
    row 1a. Without a model the name's test is today's. Stated limits: a band where a themed pane has
    moved its name and still draws no model (`52 + ordinal + name` to `65 + ordinal + model` columns,
    67 to 72 for a 15-cell name and opus); at the first response row 1 is re-cut once and a themed
    pane can gain row 1a. `headLines` keeps the version and the model while `who()`'s room keeps more
    than `TITLE_FLOOR`, then the version alone, then neither.
  - *The preview.* `preview`'s canned agents carry `claude-opus-5-5` and a version, so a theme author
    sees row 1 cut as the live pane cuts it. The canned model will age with the model generation.
  - *Review follow-ups* (post-implementation run #36). A model with no character but white space names
    nothing (`NAMES_A_MODEL`, in `normalize` and `fold`): it would have drawn an empty ` · ` and won the
    newest over a real id. `headLines` tests the model against the state cell's reserve (`STATE_RESERVE`,
    now defined in `regions.ts`) and the clock's, not the live ones, so on a standard pane the stamp no
    longer comes and goes as the state changes or its age gains a digit (embodiment-lens; Alex
    2026-12-01). The cost: a standard pane draws the model only from about 47 cells (opus; 49 sonnet), so
    not on the default grid's 38-cell standard panes. The version's test is unchanged. Recorded as stated
    limits, not changed: a themed pane with no version and a name under 13 cells (opus) moves its name with
    no model drawn between `52 + ordinal + name` and `57 + ordinal + model` columns; a stamp dropped for
    width leaves no mark (a `…` after the version would read as a cut version). Tests added for empty and
    blank models in `fold`, the date's and minor's widths, a cut of astral characters, a long unknown id
    through row 1, and the band without a version.
  - Tests: `test/model.test.ts` (i1-i6), a preview case, `EVERY_KIND`'s lines carry a model, the
    `AgentFacts` key pin gains `model`, the schema's label list gains it, and `sample.view.json`'s
    identity gains `model: null`. Break census before the tests were written: 8 tests failed and one
    test site stopped type-checking, all from the view fixture's missing key or the two pins; 4 mutant
    anchors were lost and re-anchored. 22 new hand mutants, the controls the spec names.

- **`⋯ writing`: a live band says a request is open** (recorder spec v0.7.25 P-f2, §3.9, D277;
  `src/fold.ts`, `src/project.ts`, `src/recorder.ts`, `src/words.ts`). While an agent waits on a response,
  Claude Code writes no `user` or `assistant` line (the arrival probe, Claude Code 2.1.316), so until now
  the spend lane was blank exactly while the agent was busiest. `fold` keeps two running maxima on the
  life: `user_t`, the newest prompt or tool result (an `agent_spawned` or a `tool_call` end), and
  `assistant_t`, the newest sign a response landed (a `tool_call` start, a `file_touched`, or a
  `token_delta` at its message's last line, `to_ms` clamped as its spend is, or an `agent_error`: an API
  error is the API's answer, and its retry writes no new prompt, so `⋯` never draws beside `✖`; review
  run #35 found 3 rate-limited agents drawing both for 10 minutes before this was added). `RecorderView.writing` is
  `user_t` when it is above `assistant_t`, the agent is `working` (live, not blocked, quiet under 10
  minutes), and no call is open, the hand-back included; otherwise null. The band draws `⋯` (U+22EF,
  neutral width) on the spend lane from there to its end, in the cells with no spend, so a spread that
  lands later takes its cells back. The key reads `⋯ writing`, a new rank 7, placed last and dropped
  first (D206 amended), so its coming and going moves no other part. Bands only: grid strips and cards
  draw no `⋯`. It is drawn from an absence of lines, so it says a request is open, not that tokens are
  flowing. Claude Code writes a second plain `user` line after a prompt (p50 0.21 s later, p90 1.0 s,
  max 13.4 s over 2,057 agents), which moves the request's start, so the `⋯` cells drawn before it go
  blank (a stated limit: at p90 at most one cell of the open band); a hung request reads `⋯ writing` until the 10-minute stall, after which the state cell's
  `◌ STALLED` speaks. Two maxima rather than one nullable fact, so the same events in any order give
  the same mark.
- **`token_delta` says when its message was generated** (recorder spec v0.7.24 P-f1, §3.9, D276, D279;
  `src/normalize.ts`, `src/ingest.ts`, `schemas/event-0.3.schema.json`). `data` gains `from_ms` and
  `to_ms`, integers with sensitivity class `id`, amended into event-0.3 in place (additive, as D127 and
  D142 were). `from_ms` is the largest stamp of the agent's `user` lines `normalize` has seen before the
  message's first line (the prompt, or the tool result the request answers), pinned there so a result
  interleaved inside the message never moves it; it is absent when no `user` line came first (a cut
  start, 7 of 2,557 transcripts). `to_ms` is the stamp of the message's last line, which `ingest` marks
  on each assistant `LineRecord` as `message_last_ms`, beside the line, never in it. `t_ms` keeps its
  meaning, the line where the gain appears, and life's readers of it do not move.
- **`ingest` holds back a read's last message** (D279). While an agent's file has more than a read took,
  the lines from the first line of its last assistant `message.id` onward wait for the next read, kept
  parsed, so no line is parsed twice and the budget is spent as before (`tail.ts` is unchanged). A read
  that gets no bytes, or of a refused or missing file, moves nothing held; a restart drops what is held;
  held lines over `READ_BUDGET` are passed on whole (a stated limit; the store's largest holdback
  extent is 7.70 MB). So a replay read one 1 MiB chunk at a time folds the same trace as one whole read,
  and every message reaches `normalize` whole. The main transcript is not held.
- **`src/spread.ts`** (D280): a message's spend cut across the 1-second keys its generation meets, in
  whole tokens by largest remainder, ties to the earlier key, so the shares sum exactly and a trace's
  sums stay exact integers in any order and across any rise. Longer than 900 s (`SPREAD_CAP_MS`), or with
  tokens × length reaching 2^53, a spread is a point at `to_ms`. A stage: it imports nothing.

- **No grey at 16 colours** (D262, Alex 2026-11-24, from his reading of P-d1b under Solarized Dark).
  Muted cells and grey borders on the terminal's background take the terminal's own text colour at 16
  colours (no SGR), and keep `#8a8a8a` / 245 at truecolor and 256. Under Solarized Dark, which maps
  `bright_black` to its own background, every grey border vanished: on a fresh install, where every
  pane is unthemed, that was every border. The cursor pane still reads by `━` and, where kept, its
  accent. `GREY.ansi16` stays `bright_black` as the value read at 16; nothing draws it.
- **Review run #29's fixes to P-d1b.** `styleOf` draws an unsettled role mark plain instead of throwing
  on its missing paint, and a test asserts every cell is settled after composing real frames, the grid
  key's overlay among them; the role arm of `Mark` declares `paint?: never; state?: never`. A palette
  colour whose `truecolor` is not a string, which no loader passes, is derived at once, so its throw
  stays in the pane's `try`. `render` reuses a shared mark's escape across neighbouring cells. The tty
  escape audit admits exactly the shapes `sgr` writes. `frame_cost.mjs` asserts every pane carries a
  palette (e12 after the fixes: tiles 7.78 ms, cards 2.29, focus 2.82, open 1.69). The README says
  the drop applies off the open pane, where a light theme's kept accent still marks the cursor.

- **The canvas carries a theme's colours** (recorder spec v0.7.4 §7.2-§7.5, D235, D236, D243, D246-D252,
  D263, P-d1b). A span's mark is now the state or a role (`accent`, `muted`). After `compose` writes a
  pane, one pass over its rectangle settles every cell that is not the state's into a `PaneMark`: its
  role and the pane's `PanePaint` (palette, grounded). A line character on the border takes the
  border's role (`cursor` on the cursor pane, `muted` elsewhere); text in the border, `↓ N more` and a
  strip's axis labels, takes ink (D252); a row's first column takes `cursor` on the cursor's row, found
  by position, so a `▸` in a name takes nothing from it (D250); a span's role keeps its role; the rest
  is ink. `markAt` prefers the state span, so a role laid over the state cell never takes it (D241).
  `frame` reads each theme's palette once per frame in a map local to the call (D248), and grounds
  only the open pane, on a `theme` surface, of a dark theme (D235, D238); a lone agent and a one-row
  open pane are open and so grounded (D263). `styleOf(mark, depth)` draws a grounded pane's roles on
  its ground; on the terminal's background ink is the terminal's, muted and borders are the neutral
  grey (`#8a8a8a`, 245, `bright_black`), and the accent draws only where `paletteOf` kept it at that
  depth, a dropped cursor falling back to grey (D243). `--plain` keeps colour (D251).
  - **This changes every pane drawn today:** an unthemed pane's borders were the terminal's ink and
    are now grey; that follows from D235 and D243's unthemed look. No text is coloured yet (P-d2a).
  - `test/stages.test.ts` admits `./sprite.js` among a stage's imports: `style.ts` takes the type
    `Role` from it, so the cell roles and the sprite's palette roles are one vocabulary. `sprite.ts`
    was already a stage and imports nothing.
  - `test/tty.test.ts`'s escape audit admits a lone foreground SGR beside the pairs, for the grey and
    a kept accent on the terminal's background.
  - **`paletteOf` derives a left-out `ansi256` when it is first read** (e12, the fallback §7.7 names).
    Derived up front, 64 themes that leave it out cost 12.9 ms a frame, and the 100-tile case ran
    20.1 ms against the 16 ms bound. Off the open pane only the accent's is read, for the drop: tiles
    9.98 ms, cards 2.72, focus 3.58, one pane open with rows 4.40 (`frame_cost.mjs`, 2026-11-24).

- **The palette, read once per theme** (recorder spec v0.7.4 §7.4, D243, D248, D249, P-d1a). `paletteOf`
  in `style.ts` returns a theme's five colours, whether its ground is light (luminance over 0.4, read
  from `truecolor` and so the same at every depth; a NaN reads as light), the accent's ratio against
  the reference terminal `#1e1e1e` at each depth, and whether it clears `FLOOR.accent` there (a NaN
  ratio reads as not kept). It returns null for a theme with no palette of five role objects, as an
  archetype has none, and does not catch throws: both loaders validate, so a throw is a bug and will
  show as `pane failed`. Nothing draws it yet; P-d1b does.
- **`validate` names a dropped accent and a light ground** under `loads` (D243, D261), in D233's shape,
  exit code unchanged: `accent: dropped on the terminal at truecolor, ansi16 (2.61:1, 1.77:1 on
  xterm's defaults; needs 3.0:1 on #1e1e1e)` and `ground: light (luminance 0.79, over 0.4), so the pane is drawn in
  the terminal's own colours; ground, ink and muted not used` (wording from review run #28, Alex 2026-11-24). Ratios print to two places, as the `legibility` lines do, where
  the spec's example has one: at one, an accent at 2.96:1 would print `3.0:1` beside `needs 3.0:1`.

- **The card as q9 D** (recorder spec v0.6.4 §6.8, D228, P-c2b). A card keeps the open pane's 12 × 6
  sprite space, glyph in its corner, and draws beside it the title with its ordinal, the state cell,
  the task in two rows broken by word (the second cut with `…`, a one-row task keeping a blank second
  row so nothing below moves), and `BESIDE`'s `card` regions: the tokens with the cache share, and
  the findings count. Under it: the tally, whole or a blank row (D128), then the outcome in up to two
  rows, the strip pinned below with blank rows above it.
  - **The outcome** is the verdict with its source, else on `error` the error kind as the fact it is,
    unquoted, else the action (D130), else `—` (Alex 2026-11-23: the error kind after the verdict, so
    an errored card keeps the fact today's card drew on its lead line). A verdict longer than two
    rows is cut at the second's end with `…`; its source prefix is never cut.
  - **The findings row** is the count, whole or not at all, then a count per mark, most severe first,
    the least severe dropped whole first (Alex 2026-11-23, q9 D's tally). Marks are summed across the
    severities that share one (`▲` critical and high, `○` low, info and unrated), since with no word
    beside it `▲1 ▲1` would read as one severity twice. q9 D draws the tally before the count; it goes
    after, so a full row cuts the tally, not the count that carries the trust mark.
  - **The state cell** falls back to the spec's own word where a theme's does not fit the column
    (`■ REVALUATION COMPLETE` is 22 cells, the column 20 at the tier's minimum), and drops its age
    before its word, as row 1 of the open pane does against its reserve.
  - **`CARD_FLOOR`**, 33 cells inside: the sprite space and a column holding `STATE_RESERVE`. Under it
    the card is the stacked form it was, as H is `headLines` under `H_FLOOR`. The tier's minimum is 34,
    so a grid never draws the stacked card; the floor keeps the state cell whole at any width `paint`
    is asked for.
- **`FindingsNode.verdict` and `.source`** (D228): the report's verdict and where it sits, taken in
  `applyLayout` from the same `PaneView.report` the report node reads, so the card, which has no
  report region (`report` belongs to `focus` only), draws a verdict without one. `findings()` is the
  second region function to read a slice not its own, after `band()`; the module comment says so.
  `sourced()` in `regions.ts` is the one copy of the prefix both nodes draw.

- **The word fence** (recorder spec v0.6.4 §6.5, D227, P-c2a3; Alex 2026-11-21 on runs #33-#35). A
  theme's text sits where the pane draws facts, so the validator now keeps a number, a pane mark or a
  word the pane draws as a fact out of it, as accident prevention, not a trust boundary: look-alike
  letters, synonyms and fullwidth letters pass, by statement.
  - **The fields** are every string field the schema places in a row: `display.title`,
    `display.epigraph`, `voice.labels.*`, `voice.closing`, `status_words.*` (`FENCED` in
    `validate.ts`). `test/words.test.ts` walks `schemas/theme-0.3.schema.json` and fails on a string
    field that is neither fenced nor named as not drawn with a reason, so a field the schema gains is
    classified, not missed.
  - **Every drawn field** refuses `\p{N}` and the marks of `PANE_MARKS`, checked as written. There is
    no NFKC, which turned `…` into `...` and let it past (run #35); `\p{N}` already catches fullwidth
    digits. **The slot fields** (title, captions, status words) also refuse `PANE_WORDS` as whole words
    in any case, joined across whitespace or `-`, bounded by `\p{L}\p{N}` rather than `\b`, which
    knows only ASCII. The prose fields (epigraph, closing) are not checked for words.
  - **A value equal to what its field draws without it passes** (run #35 CMP-1): `working:
    "working"`, a caption equal to its default, a title equal to the bound `agent.name`, which is what
    `init` writes.
  - **A refusal drops the field, not the theme** (D233). `checkFile` returns the theme without it, so
    it draws as the pane's own, and the problems it dropped; `Loaded.dropped` collects them, and the
    view line takes an information notice, `theme field dropped: <file> voice.labels.findings (pane
    word)`, or `n theme fields dropped`, with no `⚠`, taking turns with `hooks` and `overridden`. Every
    other rule still skips the whole theme, and a value that trips both is skipped.
  - **`validate` names each dropped field under `loads`**, `  fence: /voice/labels/findings "reported"
    is a pane word`, naming the list entry it matched, and exits 0 (D233). Exit 2 stays "does not load"
    and exit 1 an internal failure. `preview` draws the theme with the field dropped, as `follow` would.
  - **Library:** `Rule` gains `'fence'`, `Problem` an optional `kind` (`pane word`, `number`, `pane
    mark`) on fence problems, and `validateTheme`'s contract is now "no problem other than `fence`
    means it loads", where it was "`[]` means it loads". A caller that tested `problems.length === 0`
    now refuses themes `follow` loads.
- **`src/words.ts` holds the vocabulary** the pane draws and the fence refuses, one value for both:
  the state glyphs and words (`STATE_MARKS`, `STATE_WORDS`, `STOPPED_WORDS`, from `apply_layout.ts`),
  `SPEC_WORDS` (from `validate.ts`, kept as a list with the pattern built from it), `DEFAULT_LABELS`,
  the sources and the body labels' heads (`BODY_HEADS`, from `tty.ts`), the count words, the severity
  and tape marks (`TAPE`, which `tape.ts` re-exports), the band's marks (from `recorder.ts`), the cut
  mark `…` (`cells.ts`), and the marks paint draws inline. `PANE_WORDS` and `PANE_MARKS` are their
  sorted unions, pinned by a snapshot test: **adding a word or mark there refuses it in every theme
  from then on**, so it is a deliberate edit, logged here with its effect. The pinned set at this
  entry is 30 words and 29 marks. `⚠` is among the marks, which §6.5 did not list.
  - Not fenced, a stated limit: words drawn from literals outside `words.ts` (the severity words, `+N
    more`, `bash`, `mcp`, `other`, the view line's words, the legend's parts, `no hooks`, `now`,
    `thrashing`); nothing finds them. The inline marks (`·`, `—`, `›`, `~`, `↓`, `#`, `+`, `⚠`) are
    declared in `PAINT_MARKS` but stay literal at their drawing sites.

- **Under the band, by state** (recorder spec v0.6.4 §6.6, D223, P-c2a2). The open pane's regions
  below the band now draw in an order the agent's state decides, from `underBand` in
  `src/open_pane.ts`, since the layout's single order cannot say both. Live: the ledger's rows, then
  the stalled tail where no report is ready (D100), else `FINDINGS pending   REPORT pending` on one
  line, then the meter's bar and legend where they are not beside the sprite. Done: the verdict, the
  findings caption and rows, the ledger's rows, the report rule, the body under its label, and the
  theme's closing last, so no theme text sits between the provenance and what it labels. Done reads
  the stop (`status.stop`), not the state cell, so an agent that errored after its stop still shows
  its verdict. The ledger drops its own count where the counts row drew it (`FILES 6` once), and
  keeps its key.
  - **Every verdict carries its source** (Alex 2026-11-21, on run #34): `(handback)`, `(final
    text)`, `(transcript tail)`, and `(source unknown)` for a fact with none or one that is not
    ours. A handback can no longer be claimed by leaving the prefix off. `ReportFact.source` keeps
    the `report_ready` event's source, and the report node carries it.
  - **The body's label is the fact's source.** `readBody(path, source?)` takes it: given a source, it
    returns that source's text or `{ ok: false, reason: 'source not found' }`, which the pane draws
    as `report unavailable: source not found` under the fact's verdict. With no source it chooses as
    before, which is what `report_node` and the follower's own report read still do. A fact with no
    source takes the read's own choice and label.
  - **The report rule** `— REPORT — 9.1 kB · transcript · d0b24a59 —` replaces `REPORT  ready` and
    the `4120 B · transcript · 3f9a5d1c` line at `focus`. The id is never dropped (D183 (7)): the
    caption goes first, then the store, then the size. Before, `whole([size, store, id])` dropped the
    id first.
  - **One drawer for the report**, `reportPart` in `open_pane.ts`: the rule, the body under its label,
    the closing. `reportLines` (`regions.ts`) is removed. Once `underBand` drew the report, it ran
    nowhere: the report region belongs to `focus` alone, whose default header is full, and 0.x reads no
    other layout (D87). Six of its mutants survived the filtered pass because of that. They keep their
    names and now break `reportPart`, which `paint`'s `report` case also calls.
  - **The report's size**, `ReportNode.size`, by the meter's rounding (`count()`, one copy, decimal):
    `812 B`, `9.1 kB`, `999.9 kB` at 999,949 B, `1.0 MB` from 999,950 B, and `—` with no byte count.
- **`src/words.ts`**, the module P-c2a3's word fence will fill, holding `Source`, `SOURCES`,
  `SOURCE_WORDS` (moved from `tty.ts`) and `SOURCE_UNKNOWN`. It comes one part early because `fold` is
  a stage and may not import `report.ts`, a shell module, where `Source` was declared. `report.ts`
  re-exports the type. It joins `STAGES` and `LOCAL` in `stages.test.ts`.

- **The open pane's header as mockup q8d H** (recorder spec v0.6.4 §6.3-§6.5, P-c2a1; Alex chose H
  2026-11-17, D183). A new stage, `src/open_pane.ts`, draws the `focus` header beside the kept 12×6
  sprite space, with the glyph in its corner (D192). The rows are: identity; the name on its own
  row when it does not fit; the lead (the error kind on `error`, unquoted, else the epigraph); the
  task; the counts (`ACTIVITY 11 tools  4.2s waited   FILES 6`); the action, while live; the tally;
  and the meter (`TOKENS 51.0k · cache read 93%`). Until now the expanded header was text, and the
  meter and counters drew under the band; they no longer draw there twice.
  - **Row 1** reserves the state cell at its widest spec-owned form (`■ SESSION ENDED 23h`, 19
    cells), the elapsed time at 8 cells, and the view's widest ordinal. Its choices therefore read
    `W` and the name's width, never the clock or a themed word. A themed state word wider than the
    reserve falls back to the spec's word. The title is cut to a 3-cell floor before the version
    goes.
  - **Row 1a.** A harness name that does not fit beside the reserves moves to its own row, cut from
    the left with `fitTail`. It is drawn in `W` less the state reserve, so it cannot reach the state
    cell's columns whatever it holds (D232).
  - **`H_FLOOR` (38) and `BAR_BESIDE` (138)** are computed at load from the reserves and from the
    meter's own formatters: `count()` is exported for it, along with `specWord()`, `SPEC_STATES` and
    `DEFAULT_LABELS`. A terminal of about 54 columns draws H; below that the header is `headLines`
    with the elapsed time before the state cell, and the time yields to the state cell, which is
    never cut. From about 154 columns, the bar and legend sit on the meter's row. The choice reads
    the width only, so a growing legend never moves the bar.
  - **The counts row** cuts theme captions first, the wider a cell at a time and neither under three
    cells, then drops the wait under the default captions, then the activity caption. The default
    captions are never cut, and the counts never are.
  - **Rows follow state** (Alex 2026-11-21). A change of state or a fact's arrival can add or remove
    a row. A value that grows (elapsed time, age, wait, tally, legend) cannot, so the band starts on
    the same row. A tally too wide for its row leaves the row blank.
- **Each `focus` pane's life, built by `frame`** (`Surface.life`, recorder spec §6.4, D222). It runs
  from birth to the stop, else to now, else to the last event once the agent has been quiet for 6
  hours (`LIVE_CAP_MS`, imported from `wave.ts`). A grid member also ends at its last event when
  stalled with no call open, D212's rule; the open pane does not (Alex 2026-11-21), so its clock
  runs through a stall. The open pane's band span is now this life, so the band and the header read
  one value. One change follows for the open band: an agent quiet for 6 hours no longer draws `now`
  forever, and a dead session's header stops ticking. `lifeOf` in `wave.ts` is pure; `frame` fills
  in `now`.
- **`duration()`** in `cells.ts` gives `41s`, `1m 00s`, `1h 00m`, `1d 00h`, and `999d+` from 999
  days, never more than 8 cells, and `—` for a span that is not finite or runs backwards.
- **The stages' clock check** (`test/stages.test.ts`) matched only a function declaration's
  parameter named `now`. It now also catches a `.now` read (`ctx.now`, `performance.now()`) and a
  clock-named parameter (`now`, `nowMs`, `wallMs`, `clock…`) in a declaration, an expression or an
  arrow, destructured or not. Methods are not read, and no stage has a class. Each new form has a
  control, and the old regex misses all four.
- **Tests:** `test/open-pane.test.ts` covers checks d1, d2, d3, d5's `focus` half, d6, d7 and the
  §6.2 rows H draws (d4). Tests that used `focus` to exercise a region painter (the meter, the
  legend, the expanded tally, `headLines`) now use `standard`, which draws the same painters. 30
  mutants are new and 9 were re-anchored, one of them (`a stopped band runs to now`) moved to
  `wave.ts`.

- A clock at the right edge of the view line, `2026-11-20 16:42` (Alex 2026-11-20: "It just fits";
  he chose the place and the format from three of each). It shows the view's `now`: the wall clock
  live, the newest source time while catching up, so a replayed screen says when it was true, not
  when it was drawn. Local date and minutes, not seconds, so it changes once a minute and never
  flickers. `clockText` formats it in `src/clock.ts`, the shell's side, since the stages may not
  read `Date`; the stages only place a string. It yields to everything else on the line: the session,
  a main `BLOCKED`, the notice and the counts keep their place, and the clock drops whole rather than
  cutting one of them. The long key form gives way to it, then the short one. A printed `preview`
  carries none. Six mutants hold the place, the priority and the format; five view-line and shell
  mutants were re-anchored.
  - **The time alone when the date won't fit** (Alex 2026-11-21, from c13). At 80 columns a
    typical session's line (`62e5006f -Users-aself-uluops · no hooks · 0 running · 9 finished`, 65
    cells) left no room for the 16-cell form, so the clock never showed where it was most wanted.
    `clockForms` gives the forms widest first, `2026-11-20 16:42` then `16:42`, and the line draws the
    widest that fits beside everything else; with the short form, `q quit` fits again on that line.
    Two mutants added (no short form; narrowest first).
- The flight recorder's fact, `AgentFacts.trace` (recorder spec v0.4.2 P-a, D184, D199). Per agent:
  buckets of `1 s × 2^level` keyed from the epoch, each holding call starts by class (`read`,
  `write`, `bash`, `mcp`, `agent`, `other`), `busy` (a call was open), file ops and spend on the
  meter's `total_effective` basis. Before a write would make the keys span more than 512, the level
  rises and pairs merge, so a 15-hour agent holds about 425 buckets. The same events give the same
  trace in any order, provided each call's start folds before its end; that holds for Claude Code's
  transcripts as written today (no result came before its `tool_use` in 95,977, 2026-11-17) and nothing enforces it. The
  hand-back writes nothing. Nothing draws it yet (P-b), and the facts' shape test now lists it.
  The fold applies a batch's trace writes once per agent at the batch's end, inside the same
  failure rule as every other fact. Cost: `foldAll` over a pinned 31-session list runs 1.24–1.25×
  the time it takes at `7a75e79`, both timed in the same run (`probe/census/fold_cost.mjs` in the
  specs folder; recorder spec v0.4.3 a6). That is at the 1.25× bound (D203), with no headroom left.
- `blockSpans` (D187): each block paired with its end, `answered`, `next`, `over` or `open`, oldest
  first. `blockState` is now computed from it and gives what it gave before, D69 included.
- The open pane's band, as data (recorder spec v0.4.3 P-b1, §4). `PaneView.recorder` carries the
  trace, the earliest open call (the hand-back left out), each block with its end, the birth and the
  stop; it is `null` until the agent's first tool start, so an agent that has only spent or only
  handed back has none (Q8c). `apply_layout` turns it into a `recorder` region whose flags
  (`estimated`, `partial`, `tokens`, `hooks`) and worst finding are read off the fields the meter,
  the tally and the findings already read, so the band cannot disagree with them (D205). The region
  is left out of the tree while there is no band, so nothing below it moves. It takes no caption,
  from the layout or a theme. Consumers of `PaneView` gain a key; `project`'s other keys are unchanged.
- **The open pane draws its band** (recorder spec v0.4.3 P-b2, §3; `src/recorder.ts`). Eight rows
  under the header from the first tool call: a rule, an axis of round ticks with `now` at the end
  while live, the `tools`, `texts`, `spend` and `waits` lanes over the agent's own life, a key that
  names only what was drawn, and a rule. Cells are the smallest power of two from 1 s that fits,
  aligned to the epoch, so a live band's drawn cells hold still until the width doubles (D198). The
  key drops whole parts when it doesn't fit, the waits marks last (D206). Uncoloured. A band that
  throws costs one line, `recorder failed: <cause>`, never the pane. `frame` passes the span to the
  open pane only: grid panes, `focus` ones included, draw no band until P-c. **At 80×24 the band
  takes 8 of the open pane's 19 to 21 inside rows, and the regions below it scroll** (D186): whether
  that reads well is the live test, and a 4-row compact form is the recorded alternative.

- **The grid's key** (recorder spec v0.5.5 P-c1b2, §5.4, D200, D214). One line names the marks the
  strips drew in this frame, each glyph once (`R read W write  ▬ open  ▇ 155/s  ▲● finding ■ stop`),
  the scale at the frame's value, its parts ranked and dropped as the band's are (D206). It takes the
  first row no pane and no heading covers. With none (a 2026-11-18 sweep found one in 35 of 98 card
  frames and 55 of 151 standard frames), `?` lays it over the grid's top row, the top panes' upper
  borders, so the bottom panes' axes stay; any other action, the wheel's included, puts it away. The
  view line then offers `? key`, in the ruled order: `←→ pane  ⏎ open  ? key  esc back  q quit`, then
  today's long form, then `? key  q quit`, then `q quit`. A strip keys only what is on screen: a tile
  with no row for its strip, or a card's strip under `↓ N more`, adds nothing. `Ui.key`, the `key`
  action, `ViewState.keyHint` and `PaintedLines.key` are new. **The band's own key is built through
  the same `keyLine` and its text is unchanged.** `StripRows.key` and `gridKey` carry the parts.
- **Every grid pane below `focus` draws a strip** (recorder spec v0.5.4 P-c1b1, §5.2, §5.5, D209, D210),
  on its wave's clock and the frame's one spend scale. `card` and `standard` pin two rows to the
  pane's foot, spend over tools with no label column, and draw the axis in the bottom border, whose
  blanks take the edge (`━` under the cursor); lines past the pane's rows show `↓ N more` there in
  place of the axis. Regions that need more room lose lines upward from just above the action, never
  the header or the action. A `tile` draws the tools lane alone in a spare row, else in the tally's
  row (the tally then shares the action's line where 12 cells of action fit beside it, and goes at
  80 columns), unless the tally carries `~`, which keeps its row; a 3-row tile draws none. Tiles draw
  no spend, so they never set the scale. `paintPane` returns the lines and the border's axis;
  `paintStyled` is its lines, so its callers are unchanged. **Visible change:** grid panes gain one or
  two rows of marks, and cards an axis in the border.
- **Grid `focus` panes draw the band, on their wave's clock** (recorder spec v0.5.3 P-c1a, §5.1,
  `src/wave.ts`). A wave is a run of agents whose lives overlap, chained by birth against the running
  end, and every member draws on its wave's span, so a column is one moment across panes. A member
  ends at its stop; at its last event when `derive` marks it stalled with no call open, or after
  6 hours quiet whatever it holds; otherwise it runs to now, a held prompt included (D212). Its `■`,
  worst finding and `▬` sit at its own stop, and `≈` draws only while it is held to now (D208). A
  woken agent's wave starts at its wake, so its dormant past cannot chain the agents between (D213).
  The open pane keeps the agent's own life. `frame` builds waves over every agent, each in its own
  `try`, and takes the clock; `wave.ts` takes none.
- `AgentFacts.life.stops`: every direct stop, in time order, once each, and `wakeOf(life, ended)`,
  the first sign of life 10 minutes or more after a stop, followed by a tool start (recorder spec
  D213). `done_t` keeps only the latest stop, so without these a woken agent that stopped again could
  not say when it woke. A set, so which source reports a stop first changes nothing. The facts' shape
  test lists it; consumers of `Life` gain a key.

### Changed

- **`pressOn` (`src/press.ts`) is the terminal's key rule, moved out of `Follower.press`** so both front ends
  fold a key alike; `Follower.press` calls it, unchanged in behaviour. `ARCHETYPES` moved to
  `src/archetypes.ts` (Node-free) and is re-exported from `tty.ts`.
- **The plugin's `$.state` gains `view`** (`view-1`): the pane's cursor, open agent and scroll.

- **Scrolling an open pane draws about five times faster** (`src/cells.ts`; Alex 2026-12-10: fast wheel scrolling
  lagged, the text near the edge moving at once and the rest following in chunks). Every draw wraps the open report
  again, and `wrap` measured the line it was building on every word (`cells(line)`), and each growing prefix of a
  long word, so it was quadratic in a line's length; every character also went through a Unicode-class regex. Now
  `wrap` and `pieces` carry the line's width, and `width` answers 1 without the regex below U+0300 (no combining mark
  or wide character is there). Measured on a live 35-agent session at 200×60: an open-pane draw from p50 16.1 ms to
  2.9 ms, a scroll step from 15.5 ms to 2.8 ms; the grid's draw from 4.6 to 4.0 ms. A draw slower than the wheel's
  reports let them pile up, and each later read carried several, so the view jumped in chunks. Output is unchanged:
  50,000 random strings (ASCII, wide, combining and hidden marks, long words, indents) wrap and measure the same
  as before at random widths. Not changed: a frame is still a whole repaint, about 13.7 KB at 200×60, of which one
  scroll step changes 38 of 60 rows.
- **`sweepSpools` takes a set of session ids to keep** (`keep: ReadonlySet<string>`, default empty), in place of one
  id (dashboard spec DA-6, §5.5). `follow` passes its bound session as a one-item set; uninstall passes none.
- **`Needs.agentStalled` is `Needs.stalls`, each stalled agent's last event time** (`src/derive.ts`; DA-4). The
  list's `◌ n stalled <age>` needs a count and an age, which a flag cannot keep in a released row's last known
  state; the age is the oldest stall's, as the grid dates a stall from the agent's last event. `stalled()` reads
  `stalls.length > 0`.
- **The DA-0 header fixture reads the header's words** (`test/canvas.test.ts`): `⚠ 2 asking · 40s` for
  `⚠ 2 need you`, as §7's DA-4 row asks.
- **The view line's counts come from `agentCounts`** (`src/derive.ts`, `src/frame.ts`; dashboard DB-28): the
  grid's `n running · n finished`, moved out of `frame()` so the dashboard's counts cell reads the same
  function. Same numbers: each agent after the session's end, finished or not.
- **`mainBlock` is the oldest of `standingMainBlocks`** (`src/derive.ts`; dashboard DB-63). The rule is
  unchanged; the new function keeps every standing main prompt, which the dashboard's header age (the newest)
  and its hold (each prompt's own time) need.
- **`Tail.read` stops at its budget** (`src/tail.ts`; dashboard DB-31). It read whole 1 MiB chunks while
  under budget, so one read could pass its budget by up to a chunk; the last chunk is now cut to what the
  budget leaves, and a line the cut splits waits for the next read. `READ_BUDGET` is now a ceiling a poll
  never passes, which the dashboard's deep pass relies on. Tests that used a budget of 1 to mean "one
  chunk" (`gate`, `holdback`, `follower-io`, `tty`) now pass `1 MiB`.

- **A new build re-pins with `hooks install` and keeps the spools: the build stamps its version**
  (`scripts/stamp.mjs`, `src/install.ts`, `src/cli.ts`, `package.json` `build`, README Upgrade; main spec
  D219, Alex 2026-12-06, option A). D150 re-pins only when the version changed, and every pre-release
  build is `0.0.0`, so every new build met the refusal, and its way through, `hooks uninstall` then
  `hooks install`, deleted every spool: the prompts and session ends recorded until then (14 spool
  folders on 2026-12-06, re-pinning the DB-74 build). `npm run build` now writes `dist/build-stamp.js`,
  `<commit>[.dirty].<digest>` where the digest is of every other `.js` it built, framed as the pin frames
  them; `versionOf` reads it, so the pinned version is `0.0.0+<stamp>`. Two builds differ exactly when
  their code does, so a new build is a new version and install re-pins it; code changed in place keeps
  the old stamp and is still refused, which keeps D150's meaning between builds. The stamp is a `.js`
  under `dist`, so the pin, and the inline check in `settings.json`, cover it. A package built before
  the stamp reads as its version alone; a stamp file of the wrong shape is refused. The refusal text
  now names what is left (code changed under an unchanged stamp) and what uninstall costs.
  - *Rejected (D219).* `hooks install --repin`: a public flag that blesses a change by hand, which
    trains a re-pin without looking (perverse P2). Keeping uninstall then install but sparing the spools:
    cheapest, and D150 still couldn't tell a build from a tampered one.
  - *Tests.* The re-pin test now plants a spool, rewrites the stamp as a new build does, and expects
    install to re-pin with the spool intact; it fails on `bc7f159`'s `versionOf`, as does a new test of
    the stamp's shape (none reads as `0.0.0`; four wrong shapes are refused; install then writes
    nothing). Mutants: the stamp left out of the version, a wrong shape read as none, no stamp refused.
    `scripts/mutants.mjs` now stamps its copy after `tsc`, as `npm run build` does: it built with `tsc`
    alone, so its copy had no stamp and the baseline went red on both new tests.

- **A session's read is a `Pipeline`; `run()` drives any `View`** (`src/pipeline.ts`, `src/tty.ts`,
  `src/cli.ts`; dashboard spec 0.1.12 §3 and §7 DA-1, DB-14). `Follower` held both one session's read
  (the `Ingest`, the carry, the fold, failed counts, report reads) and its view (cursor, open pane, last
  frame, hook state). The dashboard needs a row to own the read and a view to be built over it on entry
  with no second read, so the read moved, unchanged, into `Pipeline`, and `Follower` takes one, plus an
  optional seed (`ui`, the cursor a row kept; `surround`, hook state and version labels someone else
  ticks). The hook watch, versions and the view's start moved into `Surround`: `follow`'s `Follower`
  ticks its own each step, as before; a view given one never ticks it, so a dashboard reads hooks once
  per tick for every row. `run(io, view: View)` takes the four members it calls (`step`, `replaying`,
  `draw`, `press`) instead of the class, which TypeScript compared by name because of its private
  members. `follow` builds one `Pipeline` and one `Follower`; nothing it shows changes.
  - *What moved and what didn't.* `FollowOptions.spool` is gone: the spool belongs to the read, so it is
    `Pipeline`'s second argument. `Follower.health()` and `notices()` stay on the view: they mix the
    read's counts with hook state. 26 mutants re-anchored (13 to `pipeline.ts` unchanged, 13 against the
    renamed reads in `tty.ts`; the spec estimated about 14), and five added for the hand-over: failed
    counts dropped, the seed `ui` ignored, a given `Surround` ignored, ticked by the view, or an own one
    never ticked. `tty.ts` did not shrink (594 → 597 lines): `Surround`, `View` and `FollowerSeed` took
    the room the read left.

- **README: the node digest on a shared-library node** (spec D301, issue 8e750ac8). On Homebrew's node,
  the file install digests is a ~130 KB launcher and the runtime is `libnode` beside it, which nothing
  digests or watches; the README's Hooks bullet says so and points at the Hardening deny rule for the
  prefix. The "~119 MB" in two code comments now says "on a static node".
- **Theme schema: text caps count code points** (`schemas/theme-0.3.schema.json`, descriptions only; spec
  D302, issue 7b8c7f2a). `maxLength` bounds storage in code points; the pane cuts by terminal cells, so a
  wide title clips sooner. The schema now says so before the 0.3 freeze. Stripped of descriptions it is
  unchanged.
- **The glob mark is `✻`, not `∗`** (`src/words.ts`, the tests that pin the tape's marks, README key). Ghostty's default font draws U+2217 ASTERISK OPERATOR below the line `·` and `∘` sit on, so on the tape and in the key glob read as a stray low mark; iTerm2 centred it. U+273B TEARDROP-SPOKED ASTERISK sits centred in both (checked by eye, 2026-12-02), is one cell wide (East Asian Width N, no emoji presentation) and is used by no other mark. `⋆` also centred but draws close to `·`'s size, which would blur read and glob on the tape. A font decides the vertical position; the pane can only pick the code point, so another font may still differ. Recorder spec v0.7.30's mark tables amended to match.

- **Usage errors name the mistake and stop** (`src/cli.ts`, `test/cli.test.ts`; issue 6ab5db6b). Every
  refusal that printed "unknown arguments" and the 20-line usage now prints one fixed line that says what
  that command takes: an unknown command, `hooks` without `install` or `uninstall`, `init` without
  `theme <name>` or with extra operands, `validate` and `preview` with no file, a flag, or more than one
  operand, and `follow` and `sessions` with a flag set they don't accept. Exit stays 2 and no argument is
  echoed. `--help` and bare `agent-pane` still print the full usage. The test asserts one line, no
  `Usage:`, and no echo at every site.
- **`--session` with a malformed id says what an id is** (`src/binding.ts`, `src/cli.ts`,
  `test/binding.test.ts`). `invalid_id` read "that is not a session id" and gave no next step; it now
  says an id, or a prefix of one, is 8 to 64 letters, digits, `_` or `-`, and points to
  `agent-pane sessions`. The refusal text moved from `cli.ts` to `binding.ts` as `REFUSAL_TEXT`, which
  `follow` already loads dynamically, so the hook path still loads only the spool. Other texts are
  unchanged. The text is fixed and echoes no input.
- **README claims corrected** (`README.md`). Hook install no longer claims to reach running sessions:
  a session already running may not get the hooks until it restarts, and the one measured case (a
  `PostToolUse` hook in `settings.local.json`, print mode, Claude Code 2.1.316) is named with what
  wasn't tried. The main-thread `BLOCKED` paragraph names the version its ordering was measured on and
  says what happens if a later one writes the call when it is made. The size paragraph says an agent
  that stopped on an error keeps its space (layout spec §5, main spec §7.5).
- **Negative-fixture guards enforce what they say** (`test/negative-fixtures.test.ts`). "One change
  only" is now checked: one path, or two that are a same-parent key rename keeping its value. The
  completeness check lists every file in the folder but the README, so a non-`.json` fixture needs an
  expectation too.
- **Theme schema descriptions corrected; validation unchanged** (`schemas/theme-0.3.schema.json`,
  `src/validate.ts`, `src/recorder.ts`, tests). The schema is served at its public `$id`, so its text
  is an artifact: the top-level description pointed at `src/validate.ts`, which the tarball does not
  ship (now the `./validate` export, `validateTheme`), listed "one static frame" and "reads with no
  sprite" as checked by the validator when they hold by construction (only the contrast check is), and
  now says a file that passes the schema alone can still be skipped at load. The `sprite.glyph`
  description and the `GLYPH` comment name the D194 exception: the recorder's class letters `R W B M A O`
  lie inside the glyph set and are never drawn in a glyph cell. The `GLYPH` regex is unchanged (D194
  ruled against narrowing it); with every `description` stripped the schema is deep-equal to before.
  `KeyPart`'s comment says "glyph", as its field does. The negative-fixture README row for
  `theme-status-word-blocked` lists `fence` as well as `status word`, and a parity test now reads the
  table against the test's expectations.

- **Session ends are a list; the in-tool age is the oldest call's** (spec v0.14.0 D287, D136, D290, run #37
  triage; `src/fold.ts`, `src/derive.ts`, `src/frame.ts`, `src/wave.ts`, `src/tty.ts`, `src/project.ts`).
  - *D287.* A session that ends more than once under one id (`claude --resume` keeps it, so its spool
    holds two `SessionEnd`s, measured 2026-12-02) stretched an agent cut at the first end to the second.
    `Facts.ended` is now `Facts.ends`, every end in time order, and `atEnd` stops an agent at the first end
    at or after its last activity (`act_t`, the measure `finished` uses). The view line still names the
    latest end while no agent acts after it. `atEnd`, `member` and `wakeOf` take the list (`wakeOf` its
    times, each end inside the agent's life a stop).
    Follow-up (run #40, review of the above; tests in `test/derive.test.ts`, `test/fold.test.ts`,
    `test/tty.test.ts`, each shown failing first):
    - An agent with no activity is anchored at its birth (`born_t`), not at the first end: one first seen by a
      `PermissionRequest` after an end was stopped by an end before it existed, and its open prompt hidden as
      done. With neither, the first end, as before.
    - `Facts.ends` keeps the latest `MAX_ENDS` (64), sorted by time then reason (security run #40: a spool of
      distinct-id `SessionEnd`s grew it without bound, an O(n) insert and a scan per agent per frame). *What
      breaks:* past 64 ends an agent cut at a dropped end is stopped by a later one, the reading from before
      D287. A stated limit; a real session ends a handful of times.
    - The view line's `session ended` notice stands only while neither a subagent nor the main thread acts
      after the end (spec 6.2). It read only subagents, so after a resume where only the main thread worked
      it kept saying the session had ended. `standingEnd` takes the main thread's latest request or call
      (`mainActiveAt`, passed in so `fold` and `derive` stay pure) through `Status.mainActive`.
  - *D136.* `◷ in tool` showed the time since the last event, so a second call reset it. It now shows how
    long the oldest open call has been open: `derive` returns `tool_s`, and `status.quiet_s` carries it
    while `long_tool` shows. A stall keeps the quiet time.
  - *D290.* `wave.ts` `member` says the signal calls an agent with a call open stalled while the strip
    keeps it live, because a held call writes nothing. Wording only.

- **A themed pane's harness name stays on row 1** (recorder spec v0.7.30 P-g2, §3.11, D286; `src/open_pane.ts`).
  Alex's reading of live panes at i7 (2026-12-01): at 78 columns the themed `Socrates` pane moved
  `socrates-analyst` to a row of its own under a pane already drawn, while the unthemed
  `aristotle-analyst` was simply cut on row 1. Now the harness name stays on row 1, gives way first, cut
  from the right with `…` (no role) to 3 cells and then dropped; then D285's ladder (title to 8, model,
  title to 3, version). Row 1 is always one row: `nameRow()`, row 1a and D285's fixed-8 name test are
  removed, and with them both bands where a themed pane had moved its name and drew no model, and the row a
  themed pane gained at its first response. *What breaks:* a themed pane at narrow widths no longer shows
  its harness name anywhere on the open pane (§6.5 had said it is never dropped). Harmless while a theme
  binds by name; to revisit when profile binding (U20) lets one theme title many agents. `headLines`, the
  card and the table are unchanged. Tests rewritten for row 1a (d2, d7, d13(b), e9, the themed i4 cases,
  the preview) and a one-row sweep added (j2: themed and unthemed, model and version present or not, 54 to
  200 columns), each shown failing against the old `open_pane`. Mutants: 7 retired with the code they broke,
  2 re-anchored, 4 new.
- **The band, its strips and its waves exist from the agent's first transcript line, not its first tool
  start** (recorder spec v0.7.25 P-f2, §3.9, D281, amending Q8c and §5.1; `src/fold.ts`,
  `src/project.ts`). `fold` keeps `line_t`, the smallest stamp of an `agent_spawned`, `token_delta`,
  `tool_call` or `file_touched`, and `PaneView.recorder` is built once it is set. The band still runs
  from `life.born_t`. What a reader sees change: an agent's first request draws, `⋯` while live and its
  spread spend once it lands, so the band starts at the agent's start; an agent that hands back without
  a tool call now has a band (spend, then `■`), where 10 of the store's handback agents had none on P-f1's
  build (`spread_band.mjs`, 2026-11-30); for an agent read from its start the regions below the band sit
  under it from the first frame and never move down.
  **Waves change membership**, with no signature change: `member` reads `view.recorder`, so agents in
  their first request and agents that never call a tool now join waves. A wave can start earlier, and
  two waves close in time can chain into one. An agent known only from a hook's `blocked` or an inferred
  `agent_done` still has no band and joins no wave until a line of it is read. `Life` gains `user_t`,
  `assistant_t` and `line_t`; `RecorderView` gains `writing`.
  - **As measured (h9, 2026-11-30, this machine's store, against P-f1's `257a7e3`).** 172 of 2,401 agents
    gain a band (every one had spend and no tool start); 3 known only from a hook or a flag stay without.
    Waves rise from 690 to 838 (multi-agent 379 to 390), the new ones mostly those agents alone. A wave's
    start no longer moves back while it is live: `wave_moves.mjs` counts 0 moves where P-f1 had 194 in 179
    waves (each at most 0.5 s), since a member now joins at its first line, which is its birth.
    `wave_scale.mjs` at n = 34: 28.3% own scale, 37.8% wave, 72.2% session (P-f1 28.4%, 38.0%, 72.5%).
    `frame_cost.mjs` medians 8.54 ms (tiles), 2.71 (cards), 3.27 (focus), 1.85 (open), under 16;
    `refit_rate.mjs` 7.22 quiet re-fits a minute (bound 14.5), the top moving 0.45 times a minute.
- **`validate` refuses `⋯` in a theme's slot fields** (D227's fence, `src/validate.ts`). The fence reads
  `PANE_MARKS`, which `⋯` joins, so a theme whose drawn field contains it, valid before this change, is
  now refused. No code in `validate.ts` changed.
- **The spend lane draws a message's spend while it was generated, not at its first line** (recorder spec
  v0.7.24 P-f1, §3.9, D276; `src/fold.ts`). The same tokens, in the same total, land somewhere else, with
  no change to any signature or type: the case this log exists for. Until now a message's whole spend was
  a point at the first line whose usage moved, which for a report is the end of its thinking block, so a
  band showed a spike and then blank while the report was written (p50 43 s, p90 91 s of the report, over
  2,227 handback transcripts), and its first request drew nothing. `fold` now writes it over
  `[from_ms, to_ms]` as one ordinary one-key write per 1-second key (no second write shape), clamped as
  busy writes clamp: `to_ms` up to `t_ms`, then `from_ms` down to `to_ms`. `to_ms` alone is a point at
  `to_ms`; neither key, or `from_ms` alone (an event from before this change), a point at `t_ms`, as
  before. What a reader sees change: a report reads as a plateau across its writing; a band's spend
  starts at its first request; the frame's spend scale (D271's top) falls, because spikes become
  plateaus. The grid strips draw from the same trace, so their spend moves too. The README's spend row
  says so. One case does change the total: a delta whose effective spend is not positive now writes
  nothing, where before P-f1 a negative one wrote its negative. In this package a spend cannot be
  negative (gains are clamped at 0, and no stage emits `cached_input`), so only a foreign event-0.3
  stream could reach it (review run #34).
  - **`foldAll` applies an agent's trace writes in runs of 4,096** rather than all at the batch's end
    (review run #34, security F1). A spread can make 901 writes, so one 8 MiB chunk of crafted lines
    could otherwise hold tens of millions until the batch ended and exhaust the heap. Writes are applied
    in the order they were made, so the trace is the same; only what is held at once is bounded.
  - **Cost, as measured (h9, 2026-11-30).** Spreading makes 4.5x the trace writes on `fold_cost`'s
    pinned list (568k against 126k), so the fold over 28 real sessions takes 1.51x `2bab893`'s (77 ms
    against 51 ms a pass, A/A 1.00). The parent rule holds each change to 1.25x; P-f1 is held to 2x
    instead (Alex 2026-11-30), because the extra writes are the design. All of the rise is spreading:
    the same build folding the events with `from_ms`/`to_ms` stripped matches the baseline, and one
    write per message instead of one per key measured 1.64x on a scratch prototype, so the write shape
    is not the cost. `spread()` has a one-key fast path and skips the sort when nothing is left over.
  - **The spend scale reads lower** (b11, re-based, Alex 2026-11-30). With report cells now low
    plateaus instead of blank, the share of non-empty spend cells at step 1 rose from 41.8% to 65.8%
    (`spend_scale.mjs`, n = 100) and from 40.4% to 58.2% per frame (`live_scale.mjs`): the same top,
    often a first request's cache write, over more cells. The 50% bound was set over the cells that
    drew before P-f1; P-f1's figures are its new reference.
- **Every band fills its width** (recorder spec v0.7.16 P-e, §3.7, D256, D266-D271; `src/recorder.ts`).
  P-b's cells were the smallest power of two seconds that fit, aligned to the epoch (the band entry
  under Added, D198), so a band filled between half and all of its width: a median of 73% at the open
  pane's 71 cells, over 2,155 real agents. Cells now divide a **drawn length** from the span's start.
  A done band's is its span, never under a second a cell, so its stop is in the last column. A live
  band's steps through fixed points, 11 to each doubling from a base of the band's width in seconds
  (16 s at least), so it fills more than 93.8% past the base and its marks hold still between steps.
  Each record bucket is spread over the cells its time covers, cut to the agent's life; its letter goes
  in the cell holding its midpoint. The frame's spend scale is now the fastest spend in one record
  bucket, not in one cell, so a re-fit alone does not move it. What a reader sees change:
  - bands fill their width; a live band steps as it grows, by many columns on a wide pane
    (about 13 at 200 columns);
  - a done card's last tick goes (an 8-minute wave reads `0s 2m 4m 6m`);
  - spend heights read lower, and the key's `▇` is the top, not the tallest bar;
  - `▬` can run a cell past its call, and a young band smears a spike over two cells;
  - the end cell under-draws while live, so steady spend can read as tapering at `now`;
  - a frame can dim before the spike that caused it shows;
  - a fan-out's birth burst dims older lanes, which brighten again about `2n` seconds later as its
    record merges into wider buckets.

  Grid panes of one size still share each column's moment; a `focus` band and a card of one wave no
  longer line up column for column, only in proportion. `cellWidth` is gone (it was never exported from
  the package) and `drawnLength(start, end, n, live)` replaces it; `StripRows.c`, which nothing read,
  is removed. No contract changes.

- **The README's Colour section says what each colour means** (lens run #33 on `README.md:184-216`:
  Socrates 83, Nietzsche 76, Confucius 76, Rams 82). It listed which element took which colour, about
  fifty of them, but never what a colour meant, so a word it did not list could not be read, and each
  new element needed its own line. It now gives one line per meaning (the state, the accent, muted,
  the text colour), then where the colours come from: a dark theme's open pane on its ground, and
  everything else on the terminal's background, where muted is a fixed grey and the theme's `ground`,
  `ink` and `muted` are not used. Four things it had wrong or left out: it named the cursor's pane by
  `↑↓`, which only scroll (`→` `←` move the cursor, `interact.ts:46-61`); it said "muted" both for a
  theme's `muted` and for the fixed grey off the open pane; it gave a pane with no theme, which is
  every pane until you add one, a fallback for its borders only; and it called an accent's fallback
  "plain", the name of the `--plain` flag, which changes words, not colour. It also now says why the
  terminal is taken to be dark (a terminal does not report its background) and what that means on a
  light one, and shows the state's fixed colours. Text only; nothing the pane draws changes.
- **Review run #32's fixes to P-d2c** (post-implementation + code-auditor, WARN: all gates held, test-architect
  66 under its 70; avg 91.5). The card's ink roles were stated and unpinned: test-architect's own card
  mutants left 8 of 15 alive, and code-auditor found that the "cut findings row" case never cut (the
  fixture's row was 18 cells in a room of 19). `card.test.ts` gains e9 (card) cases for every outcome
  form (an error kind, the `—` of no action and a two-row verdict ink; `⏸` accent), the findings row
  whole, cut at the floor, floored with its `+` ink and pending (the brief alone), a two-row task, a title
  with no ordinal, `doing`'s narrow forms and a themed state cell. The reach test's cut loop, which
  derived its expectation from the same glyph test it checked, is gone. Nine mutants join the P-d2c
  controls. `CardHead.lines` says its rows may be styled; the README names the `—` of no action and the
  card's `cache`. Code-auditor swept 1,322,960 card cases and 18,816 frames with no §7.2 breach (a
  `fitLine` control faults 492,999) and found the text byte-identical against `dde420d`.
- **The card takes its roles** (recorder spec v0.7.7 §7.6's P-d2c rows, D237, D245, D253, D244, D258,
  P-d2c), which completes P-d's colour. The glyph in the card's sprite corner, its title and `#N`, each
  finding mark in its findings line (`▲1 ●1`) and the action mark in its outcome (`›`, `⏸`) take the
  accent. `cache` on its meter row and the tally's kind words are muted. The task, the total and share,
  the findings brief (`2 reported`), each mark's count and its `+`, the verdict, an error kind and the
  `—` of no action stay ink. Mechanism: `cardHead` keeps `who`'s and `tallyText`'s spans instead of
  reading `.text`; `meterRow`, `findingsRow` and `outcome` return `Part`s; `besideSprite` loses its
  `corner` parameter, since both of its callers now pass the accent. No text changes: against
  `dde420d`, 26,055 card cases (five themes with a plain one, nine views, widths 8-200, three ordinals)
  draw identical text, and the probe reports 22,680 differences when the build's `cache` is changed to
  `cachE`. Tests: two e9 cases for the card in `test/reach.test.ts`, both failing on `dde420d`;
  `card.test.ts`'s "marked once" now counts state marks, since the card's other spans now carry roles.
  Mutants: four card anchors re-anchored, seven P-d2c controls added.
- **Review run #31's fixes to P-d2b** (post-implementation + code-auditor, PASS, avg 90.33). A theme
  caption cut to fit the open pane's counts row drew its `…` in the accent (themed panes 52-69 columns
  wide; code-auditor): `countsRow` now tracks each caption's width in cells and draws it with
  `fitLine`, which leaves a cut's `…` unmarked, cutting exactly as before. The sweep that holds "no role
  on a `…`" ran under a plain theme only, where no caption is a theme's, so it could not reach the cut;
  it now runs under each worked theme's voice at every tier and width 8-200, and failed on `3511bc5`
  at Socrates' 52 columns before the fix. Tests for what test-architect's own mutants found unheld:
  `⏸`, a done pane's missing action row, `pending`, the counts row's narrowest form and the report
  rule's shorter forms. `besideSprite` treats an empty styled row as empty. `Part` replaces the
  spelled-out `string | StyledLine` union; `countsRow` builds each row once. Text unchanged against
  `21e1de8` over 43,232 cases (code-auditor's probe).
- **A pane's regions take their roles** (recorder spec v0.7.6 §7.6's P-d2b rows, D237, D245,
  D253, D254, D258, D260, P-d2b), on every pane that draws them. Captions, theme's or layout's, take
  the accent on every region that draws one: the meter, the findings, the file ledger, the counters, the open pane's counts row and
  meter row, the live states line and the report rule. So do the meter's bar and the legend's blocks,
  the finding mark in a findings key, at the head of a finding's row and before a stacked card's top
  finding (the finding's title stays ink), the action
  marks `›` and `⏸`, and a theme's closing line with its `—`. Unit words are muted (D253): `tools`,
  `waited`, `read`, `written` and a tally's uncounted kinds, `cache read`, the legend's names, the
  findings key's severity words, the file key's words and `more`. The report rule's dashes and `·` are
  muted; its size, store and id stay ink, an unknown `—` among them (D258). Counts, `reported`, `ready`,
  `pending`, a finding's title, the verdict, a standalone `—`, the file key's marks and the band stay
  ink (D260). The card's head, tally and outcome read `.text` until P-d2c. Mechanism: `counted` (a count
  and its muted unit word), `cacheRead` and `activityParts` in `regions.ts`; `tallyText`, `doing`,
  `legendPart`, `legendLines`, `meterLines`, `findingsLines`, `ledgerLines` and `countersFull` return
  `StyledLine`s, as do the open pane's `meterHead`, `countsRow`, `reportRule` and `reportPart`, and
  `paint.ts`'s `findingsLine` and `countersLines`. No text changes. Tests: `test/reach.test.ts` (e9's
  regions half, through the pane's paint in a frame, D264 on a unit word); the role-letter helpers and
  a frame's events move to `test/roles.ts`, shared with `identity.test.ts`. 40 mutants re-anchored to
  the same mutation in the new code; 36 new, e9's controls among them.
- **The identity takes its roles** (recorder spec v0.7.5 §7.2 "Spans through joins", §7.6's P-d2a rows,
  D237, D239, D244, D253, D258, D264, P-d2a). The glyph, the title and its `#N` are accent: in `who`,
  so every header form and the row list take it, in the open pane's row 1 and in the sprite's corner.
  The version, the epigraph and the harness's name are muted on row 1, row 1a and in `headLines`
  (`standard`, and `focus` under `H_FLOOR`); a row's and a tile's `cache` is a muted unit word; the row
  heading is muted, D253's one named exception, and `frame` now passes its spans, so it draws grey.
  The task, the clock, an error kind on the lead row, counts and `reported` stay ink, and a `…` from
  any cut, row 1a's left cut included, takes nothing. Mechanism: `regions.ts` gains `join` (parts of
  `string | StyledLine` joined with each part's spans moved by its offset, in cells) and `marked`;
  `whole` and `keyed` return a `StyledLine` in place, so the width rule lives once, and callers that
  want text read `.text` until P-d2b styles their parts. `who` and `leadText` return `StyledLine`.
  `besideSprite` takes the corner glyph's role; the card passes none, so the card waits for P-d2c.
  **D264** (Alex 2026-11-24): at 16 colours a grounded pane's muted draws as its ink on its ground, in
  `styleOf`, so no theme file changes for Solarized-style terminals that map `bright_black` to their
  background. Tests: `test/identity.test.ts` (e9's identity half, e10, D264, the join); six tests
  that read `spans[0]` or counted one span as the state now find the state span by `mark.state`
  (`colour.test.ts`, `paint.test.ts`, `open-pane.test.ts`). 23 mutants re-anchored to the same
  mutation in the new code; 24 new. Identity text drew as ink before this, and the row heading plain.
- **Review run #30's fixes to P-d2a** (post-implementation + code-auditor, PASS, avg 91.33). Two
  mutants test-architect ran outside the suite survived: a cut keeping one cell less of the title's
  accent (`fitLine`'s end, `cells(shown) - 2`) and an error with no kind drawn as its kind (dropping
  `leadText`'s `lead === error_kind`). Tests now assert the title up to its cut and its `#N` keep the
  accent (row, row 1, a wide CJK title cut in a 60-column frame, at 256 colours too), that `who` with
  no room for `#N` drops it and leaves no span, and that an error with no kind keeps the epigraph quoted
  and muted. The all-tier sweep in `colour.test.ts` now checks every span, not only the state: inside
  its line, no cell in two spans, no role on a `…`. The heading check covers every non-space cell, not
  the first. Row 1a's cut is found by `CUT` (`words.ts`), not a copied `'…'`, in its own `nameRow`;
  `plain()` replaces the repeated `{ text: '', spans: [] }`. Five new mutants, ten re-anchored. Two
  allocation findings (`cellsOf` discarding `who`'s spans, `facts` joining every try) were measured,
  not fixed: e12 at P-d2a is tiles 7.82 ms, cards 2.29, focus 2.82, open 1.74, against P-d1b's 7.78,
  2.29, 2.82 and 1.69.

- **`preview` opens one pane** (D257). It selects the finished agent, so the frame is that agent's
  open pane, the row heading and the working agent as a row, where it drew two panes in a grid with
  none open. One frame now shows both places a theme draws.
- **The contrast maths moved from `validate.ts` to `style.ts`** (recorder spec §7.4): `luminance`,
  `contrast`, `hexAt`, `FLOOR` and `DEPTHS`. `frame` is a stage and may not import the validator, and
  §8.8's floor and D243's drop must read one formula and one constant. `./validate` re-exports
  `contrast`, `hexAt`, `FLOOR` and `DEPTHS` as before, and `check:pack` now checks that it does.
- **`npm run test:mutants -- <file>`** also selects by file (`src/style.ts`), so a part's filtered pass
  names the files it touched rather than a name fragment.

- **A stall carries its quiet time** (`◌ STALLED 6h`, at every tier; Alex 2026-11-23 at d15, the owner's
  reading of the open pane). `blocked` and `long_tool` already drew theirs; a stall drew none, so where
  the open pane's time drops back to the last event at the 6-hour cap (D222), nothing beside it said
  why. The age is the time since the agent's last event, as `long_tool`'s is. `◌ STALLED 1000h` is 15
  cells, inside the state reserve (19), so no row moves.

- **The card's rows** (P-c2b). Today's card stacked the header (glyph and title, the lead, the harness
  name, the task), the tokens, the findings count with the top finding's title, the tally and the
  action. q9 D's card drops the epigraph, the harness name, the version and the top finding's title
  (the open pane has them all), and `preview`, which draws two cards, no longer shows a theme's
  epigraph. Tests that read those from a card now read the stacked form under `CARD_FLOOR`, or the
  open pane (d6's refused epigraph, whose card check would pass with the epigraph drawn or not).

- **A glyph is never a digit** (D231, narrowing D162). `GLYPH` loses `\p{Nd}` and the ASCII `0-9`
  from its `!-}` range: a digit beside a title reads as a count. A theme with `sprite.glyph: "3"` is
  skipped (`glyph`). No shipped theme used one. `#` and `+` stay admitted, and the comment that said
  every mark of fixed meaning is outside the glyph set now names those two.
- **The `status word` rule's word boundary is Unicode** (recorder spec §6.5, P-c2a3). It and the fence
  build their patterns with one helper, bounded by anything that is not `\p{L}\p{N}`; it used `\b`,
  which in JavaScript knows only ASCII letters. So `éerror` is now one word and passes, where it was
  refused as spelling `error`; `terror` and `errorless` passed before and still do. This is what the
  reviewed `validate_0_3.py` does, whose `\b` is Unicode. The data-only rule keeps its ASCII `\b`.
- **`init theme` writes the name's first letter as the glyph** (D231), `2fa-auditor` → `f`, or the
  pane's own `o` (`STARTER_GLYPH`, held equal to the archetype's) for a name with no letter. It wrote
  `name.charAt(0)`, so `9lives` drew `9`.
- **The Rams fixture's two no-op status words are deleted** (`test/fixtures/rams.theme.json`, run #35
  Rams O-2). `working: "working"` and `done: "done"` set nothing; the fence's same-value rule would
  accept them.

- **The axis gains a 2-minute step, and the band ends with its duration** (recorder spec §6.9, D225).
  `STEPS` goes `10s, 30s, 1m, 2m, 5m, …`, so an 8-minute agent's axis reads `0s 2m 4m 6m 8m`, not
  `0s 5m` (c13). This changes every axis `axisOf` draws, the cards' border axes included. Once the
  band's span has ended, its axis ends with the span's `duration()`, flush with the span's end cell
  as `now` is while live, and a tick that would touch it gives way: `0s 2m 4m 6m 8m  10m 41s`. The
  header's elapsed time reads the same life, so the two agree. The strips carry no end label.
- **Whitespace runs in the harness name and the task collapse to one space** at `normalize` (D230),
  before the sanitizer, which drew a tab or a newline as `�`, and before the cap, so a padded name
  keeps its words. A braille blank (U+2800) is not whitespace and stays. `diff_node` carries it as a
  ruled difference; no session in this machine's store reaches it, so `test/normalize.test.ts` is
  its guard.

- **The error kind is no longer quoted, at every tier** (Alex 2026-11-22). On `error` the lead row
  shows what went wrong (D107). The full header quoted it as it quotes an epigraph, so
  `"server_error"` read as a line the theme wrote rather than a fact the pane observed, and the
  open pane's H header, which drew it bare, disagreed with `standard` and `card`. Both headers now
  take the lead from one function, `leadText` in `regions.ts`: the error kind bare, the epigraph
  still quoted. The D107 test now expects `server_error`. Two mutants hold it: the error kind
  quoted, and the epigraph left unquoted.

- **The region painters moved from `paint.ts` to `src/regions.ts`** (recorder spec v0.6.4 §6.10,
  P-c2a0, the first part of P-c2). Nothing a pane draws changes. P-c2's open pane composes its
  header and the rows under its band in a new `open_pane.ts` from the same painters `paint` uses, and
  `open_pane.ts` cannot import `paint.ts`, which will import it. The move is verbatim: every line of the
  old `paint.ts` is in one of the two files, and the only new lines are imports, re-exports and the
  header comment. `paint.ts` keeps the row and table forms (`row`, `rowColumns`, `rowHeading`,
  `headerLine`, `findingsLine`, `countersLines`) and `paintPane`, and re-exports every type it
  exported before (`Surface`, `ReportView`, `Look`, `Captioned`, `RowColumns`, `PaintedLines`), so no
  importer changes.
  - **Three more than the spec listed.** §6.10 names the constants "they read" and then lists eight.
    The moved painters also read `INDENT` and `BAR_FLOOR`, and `Surface` refers to `RowColumns`, so
    those three moved as well. Left in `paint.ts`, they would have had `regions.ts` import `paint.ts`
    back, the cycle the move exists to avoid.
  - **Mutants re-pointed.** All 127 of `paint.ts`'s mutants were matched by anchor: 71 now name
    `regions.ts` and 56 stay. Every one of the 1,335 anchors occurs exactly once in its file. No
    mutant was added or changed.
  - **`apply_layout.ts`'s opening comment** said that only the header sees the profile, "so a theme
    can't reach a data region". `paint` draws a theme's captions over data regions and the report's
    closing, so the comment now says that no theme text enters a data region's node, and that a theme
    reaches one only in `paint`, as a caption or the closing.
  - `regions` joins the stages that `test/stages.test.ts` holds to local imports, no clock and no
    module memory. madge still finds the two older cycles (`derive > fold > normalize > ingest`,
    `normalize > ingest`) and no new one. Frame cost is unchanged (tiles 4.89 ms, cards 1.70, focus
    2.29, against 16).

- **A hook that loses a record now says so** (Alex 2026-11-19, from ship tracker run #21: code-auditor
  UNSOUND, AF-002 on the spool's write path). The hook still exits 0 and prints nothing. When
  `takePayload` returns `false` (a cut payload, a refused session, a failed append) or anything throws,
  it leaves `<panes>/hook-failed`, opened with `O_NOFOLLOW` and refused when it is a link or not the
  person's own. The follower's view line shows `⚠ hooks failed to record: a BLOCKED may be missing`
  when the marker is newer than the view's start. Until now a lost `PermissionRequest` hid `BLOCKED`
  with no sign anywhere. The D151 witness catches only prompts answered Yes, so a lost No, Esc or
  `SessionEnd` was never seen. `appendSpool` returns `false` when the close fails, as `initTheme`
  already treats a failed close, where it returned the write's `true`. That close path has no test:
  `closeSync` cannot be made to fail without injecting it. `HookWatch` takes the panes root and gains
  `failedAt()`. Three mutants cover the marker, its link refusal and the notice.

- **Fixes from ship tracker run #27 on `-uluops-agent-pane`** (2026-11-20; PASS, every gate:
  anxiety-reader 78, code-auditor 92, test-architect 81, security 100, release-readiness 96. Alex chose
  to fix these before the full mutant pass, since any src or test change voids it.)
  - A stand-in marker now lives as long as its session. Retention aged it on its own mtime, while the
    session's own marker lives as long as its spool folder is touched, and the docstring claimed one
    rule for both. A follower bound to another session therefore deleted a live session's stand-in, and
    its `⚠ hooks failed` notice went with it (code-auditor reproduced it). Now both go by
    `sessionTime`: the newest of the folder, spool, own marker and stand-in. So a fresh stand-in also
    keeps an old folder, as the own marker always did. Two tests, both shown failing on the old code.
  - Install's re-pin refusal no longer says "reinstall the package". Every pre-release build is
    `0.0.0`, so after any new build `hooks install` is refused (same version, new pin, D150), and
    reinstalling the same tarball changes nothing: the README's Upgrade steps looped (anxiety-reader
    F1). The message and Upgrade now give the way through, `hooks uninstall` then `hooks install`, and
    say what it costs: uninstall removes every spool, so recorded prompts and session ends are
    forgotten. The D150 test now walks that path. Whether pre-release builds should carry distinct
    versions, or install should take an explicit re-pin, is left for a decision.
  - Tests now pin what two mutants showed loose (test-architect): each of the five contract
    severities, spelled out rather than read from `SEVERITIES`, survives `findingsOf` and the fold
    (removing `'info'` passed the suite); and a session's failure time is the later of its marker and
    stand-in, in either order (`Math.min` passed). Four mutants added for these and the retention clock.
- **Fixes from ship tracker run #26 on `-uluops-agent-pane`, Alex's rulings, and a probe of the
  installed entry** (2026-11-20; every gate passed but the last: anxiety-reader 76 CONFIDENCE_WARRANTED,
  code-auditor 96, security 100. Release-readiness failed, NOT_READY, on a stale `dist` in a review
  worktree: the review's setup, not the package.)
  - The fallback marker is one file per session, `~/.uluops/panes/hook-failed.<session>` (`standInPath`;
    `markHookFailed` takes `{ standIn }` where it took `{ names }`). The run #25 form wrote the session's
    id into the machine marker, so the next machine-wide write, named or not, erased it, and the session's
    view went quiet over its own lost record: the last-writer shape D216 rejects (code-auditor and
    anxiety-reader, independently). The machine marker now holds only a time and is never a session's
    own; `readMarker` reads the mtime alone. If the stand-in can't be written either, the hook still tries
    the machine marker before exiting 1. Retention sweeps stand-ins by the spools' age rule, keeps the
    bound session's, takes all on uninstall, and never sweeps through a panes root that is a link.
  - Documented, not marked (Alex): a failure inside the entry's `CHECK`, before any of the package's code
    runs, leaves no marker. `failed()`'s comment had implied a module that fails to load is marked; that
    holds only for `hook.js`, after `cli.js` loaded. README and the `CHECK` comment say what the watch sees
    instead.
  - README: a session that dies with a prompt up keeps its `BLOCKED`, its age growing; nothing checks the
    session is alive (spec D217, open). The exit list rests on a new probe through the installed entry,
    not the python probe hook: the same six exits, plus a real terminal close, record the end; `SIGKILL`
    doesn't (PROBE-RESULTS §18). Also: the install step's `cd ./-uluops-agent-pane` (a leading `-` read as
    an option), `$CLAUDE_CONFIG_DIR` for the settings file, results as well as calls can close a main
    prompt early, and "killed" now says `SIGKILL`.
  - `check:pack` refuses a `dist` older than `src`. It had passed on a day-old build.
  - One list of finding severities, `src/severity.ts`, for `findings` and `fold`: two could drift apart and
    turn every report using the dropped word into a skipped record. The view keeps `unknown` for a
    finding's severity, as D175 ruled (a report's word that is none of ours reads unrated).
  - `Follower.notices` takes the wall clock as a required argument; a default of the view's clock would
    age a marker on transcript time during a replay. `isFindingsState` replaces a cast.
  - Tests: report `bytes` of 0 and of the largest safe integer fold, NaN, infinity and past-safe don't;
    `writeAtomic` with a write reporting -1, bounded so a broken guard fails instead of hanging; the
    stand-in's link and second-name refusals; the known-limit derive test says how to read its failure.

- **Fixes from ship tracker run #25 on `-uluops-agent-pane`, Alex's ruling on the fallback, and two
  probes** (2026-11-20; FAIL at anxiety-reader, 67 FRAGILITY_MASKED: the marker now earned its words,
  and the gap had moved to two older claims. Every other stage passed: 97, 95, 93, 94, code-auditor 92).
  - The machine-wide fallback stays (Alex), and now names the session it stands in for: `markHookFailed`
    takes `{ session }` for a session's own marker or `{ names }` for the machine one, and `hookFailures`
    counts a machine marker naming this session as this session's own, at any age. Before, a session
    whose folder couldn't take its marker had that loss hidden by the view-start gate, against Q4.
  - The notice says how long ago the latest failure was (`hooks failed to record 3m ago: …`), so a later
    loss reads as a fresh one rather than as the notice already up. It ages by the wall clock, not the
    view's (which is transcript time while replaying). `FollowOptions.clock` reads the view's start, so a
    test pins a marker stamped at exactly that instant (test-architect: `>=` against `>` survived).
  - README: the session's end is recorded on `/exit`, Ctrl-C twice, Ctrl-D, the terminal closing and
    `SIGTERM`, and not on `SIGKILL`, a crash or power loss (probe, Claude Code 2.1.316); a killed session
    reads as idle. The README said "the session's end" with no qualification.
  - README and `mainBlock`'s comment name the parallel-call limit exactly: any call stamped within 5 s
    before a main prompt with no result yet is taken for the asking one, a sibling in the same message
    included, not only "an unanswered call from an earlier message". The `PermissionRequest` payload
    carries no `tool_use_id` (probe, 2.1.316, matching 2.1.314's F6), so the hooks can't match a prompt to
    its call; `PreToolUse` does carry it, which would mean a third hook (D63). A derive test pins today's
    behaviour.
  - README: the silent check counts only answers after `settings.json` last changed, so any edit to it
    starts the window again. The notice's row is cut to its trigger and scope; the by-hand exit status
    is dropped (the subcommand is internal).
  - `fold`: a session end whose reason isn't a string ends the session as `unknown`, as `normalize`
    reads a missing one; the run #24 change had dropped the end. A finding's `severity` is read by the
    contract's enum (absent stays absent), so `FindingFact.severity` is `Severity | undefined`, not
    `unknown`. Report `bytes` must be a whole count, not below 0.
  - `writeAtomic` throws on a write that takes no bytes, where it looped forever, and reports the first
    failure: a close or a cleanup that fails after it no longer replaces it (a failed cleanup is joined
    to it in an `AggregateError`).
  - A `hook` that reaches the CLI's last resort (its own module failed to load) leaves the machine marker
    and exits 0, or 1 when none could be left, where it exited 0 with no marker. The broken-install test
    helper now runs with a temp `HOME`, so a marker can't reach the real one.

- **Fixes from ship tracker run #24 on `-uluops-agent-pane`, and Alex's rulings Q3 and Q4** (2026-11-20;
  FAIL at anxiety-reader, 64 FRAGILITY_MASKED: the marker's mechanism held, its words claimed more than
  it covers. Code-auditor 92 SOUND). Alex asked for the critical, high and medium findings; there were
  no critical or high ones.
  - A payload naming no event, or one whose `hook_event_name` isn't a string, is `lost`, and marks its
    session when it names a valid one (Q3). The entry runs on the two events only, so such a payload is
    the harness's shape moving, not an event nobody kept: a renamed field would otherwise have dropped
    every record with no marker, and nothing else witnesses a lost `SessionEnd`. Under Q2 B as built it
    was `skipped`, which matched the ruling's words and not D216's.
  - This session's own marker shows whenever it is there (Q4). The view showed a marker only when it
    was newer than the view's start, so a session's own loss from before `follow` opened stayed hidden
    while the replay drew the history it may have cut short, and restarting `follow` cleared the notice
    for good. The machine-wide marker still shows only when newer than the view, since it may be another
    session's. `HookWatch.failures(session)` and `hookFailures` give the two scopes apart; `failedAt`
    and `hookFailedAt` are gone.
  - The notice reads `hooks failed to record: a BLOCKED or the end may be missing`. It named only
    `BLOCKED`, while a lost `SessionEnd`, which has no other witness, marks the same way.
  - README: the marker shares its writer with the line it stands for, so a full disk, an unwritable
    `~/.uluops` or a killed hook loses both, leaving only `hooks silent` (answered Yes only). The
    installed entry always exits 0; by hand the hook exits 1 when it left no marker. The machine-wide
    marker also takes a session's failure when the session folder can't.
  - `fold` reads event data by the event contract (event-0.3), not by `as` casts
    (type-safety-validator, medium). A field of the wrong type throws inside `foldAll`'s `try`, so the
    event is skipped and counted. Before, a tool end with no `call_id`, a file event with no path, an
    accuracy outside `exact`/`estimated`, a block with no id, an error kind that is a number, a report's
    bytes as text, or a finding title that is a number each folded as it came. A session end whose reason
    isn't a string, read outside that `try`, is counted under `session` and ends nothing. The file op's
    enum is checked once, in `traceWrite` (now `traceWrites`), which reads the event first; `fileFacts` checks only that it is
    a string, so the check has one mutant that can die.
  - The marker tests are split one scenario a test (test-architect, low, touched anyway).
  - `markHookFailed` takes its write function as a parameter, so a short marker write is tested: it
    returns `false`, and the hook goes on to the next scope (test-architect: the `=== bytes.length` check
    survived all 854 tests).

- **Fixes from ship tracker run #23 on `-uluops-agent-pane`, and Alex's two rulings on the marker**
  (2026-11-19; FAIL at code-auditor, 88 UNSOUND, AF-002). Each behavioural change has a test, and each
  a mutant that dies.
  - The marker has two scopes (ruling Q1 B). A lost record whose payload named a valid session marks
    that session's spool folder, `<data>/<session>/hook-failed`; one that named none (a cut payload, a
    bad id) marks `<panes>/hook-failed`, machine-wide. A view reads its own session's marker and the
    machine one, so one session's failure is no longer every open view's notice. One marker per
    machine was rejected for that noise; one file naming sessions, because the last writer erases the
    rest. When the session's marker can't be left, the machine one is tried (not part of the ruling;
    a failure recorded in the wider scope beats none). Retention removes a session folder's marker
    with its spool and counts the marker's time as the folder's, so a folder holding one is no longer
    stuck forever (`rmdir` refused it). `HookWatch.failedAt` takes the session id; `watchHooks(env,
    home)` builds the follower's watch, so the wiring `cli.ts` did inline has a test (`test-architect`:
    a mutant dropping the panes root survived all 845 tests).
  - `takePayload` returns `recorded`, `skipped` or `lost`, with the session when there was a valid one
    (ruling Q2 B), where it returned a boolean. `skipped` is only a well-formed payload of an event the
    hooks don't keep; `lost` is unparseable, not an object, no valid session id, or a failed append.
    Only `lost` marks. As a boolean, an extra event wired to the hook would have raised the notice
    falsely; folding cut payloads into `skipped` was rejected because it hides D79.
  - `markHookFailed` returns whether the marker's time moved, and `hook()` returns 1 when neither marker
    could be left (code-auditor AF-002: the catch was empty). The installed entry ends `>/dev/null
    2>&1; exit 0`, so the harness still sees 0; the status is for a person running the hook by hand.
    A `home()` that throws is also 1.
  - The marker is opened without `O_TRUNC` and emptied only after `fstat` shows a regular file of the
    person's with one name. Truncating at the open emptied whatever a hard link planted at the marker
    name pointed at (code-auditor, probed). `hookFailedAt` ignores a marker with a second name, and
    a session folder that is a link.
  - A report whose `severity` or `failure_code` is an object `String()` cannot convert
    (`{"toString": 1}`, which JSON can make) no longer throws. `severityOf` reads only strings; before,
    one such report ended `follow` on every replay of its session (code-auditor, probed). `readReports`
    also reads each agent's report inside its own `try`: one that throws is counted in `N records
    failed to read` and the rest are still read. Its mutant is marked equivalent: nothing known throws
    there once `severityOf` reads only strings.
  - `writeAtomic` writes every byte before the rename, looping as `initTheme` does, and removes its
    temp file on any failure, the rename's included. It ignored `writeSync`'s count, so a short write
    renamed a cut `settings.json` into place, and a failed rename left the temp file. It takes the
    write function as a parameter so a test can make writes short.
  - README: a view-line row for `hooks failed to record`, and a paragraph under Hooks on the marker.
    `hook.ts`'s header says what the exit status means and why the harness never sees it.

- **Fixes from ship tracker run #21 on `-uluops-agent-pane`** (six mechanical findings on the recorder's
  P-c1b2 work; each behavioural one has a test shown failing against the old code first).
  - `gridOf` floors a straddling bucket's share at 0. A bucket that ended before a woken member's strip
    start but still mapped into cell 0 (a cell wider than the gap, waves over about 5.7 h) took spend
    out of the cell: `peakRate` read 0 and the spend lane went blank where 0.078 was right. Its letters,
    ops and busy placement are unchanged. The mutant "a straddling bucket gives all its spend" is
    retargeted to the new line and still dies.
  - `gridOf` clamps the span's end to its start. A backward wall-clock step (`now < born`, which
    `frame` passes as the end) with a call open made `m <= 0` and threw, so the band drew `recorder
    failed: TypeError`. Clamped in `gridOf`, not where `frame` builds the span: the open pane's and the
    grid's spans are built in two places (`frame`, `waveSpans`), and `gridOf` is the one reader both
    `peakRate` and `stripCells` share.
  - `follow` keeps the bound session's spool through the retention sweep. `sweepSpools` takes a `keep`
    session id, and `cli.ts` passes `result.binding.sessionId`; before, a spool untouched for 7 days
    was deleted just before it was read.
  - A report for an agent stopped only by the session end takes that end as its time. `readReports`
    read `stoppedAt(raw.life)` before `atEnd`, so with no timestamped line the report landed at 0 and
    folded `born_t` to 0.
  - `hooks` shows the cause of a non-I/O error (cleaned and capped as `follow stopped` is, exit 2). A
    system error (one with a `syscall`) still gets the fixed text, which carries no path.
  - `Rank` and its doc move above `KeyPart`'s doc, so each doc sits on its own declaration.

- **Fixes from ship tracker run #20 on `-uluops-agent-pane`** (FAIL: type-safety-validator's AF-002 on two
  double assertions stopped the run at parallel-validation).
  - `parsePs` and `parseCommand` take their regex groups by defaulted destructuring, not
    `as unknown as` tuples. Every group in those patterns is mandatory, so the defaults never apply.
    `parseCommand` reads both matches the same way and compares the pins after; the result is
    unchanged.
  - `applyLayout` narrows `view.recorder` in its `recorder` case, not by `as`. The filter above it still
    drops the region when there is no band, so the new invariant throw cannot fire. The mutant "the
    band is built with no view" still dies.
  - `KeyPart.rank` is the closed `Rank` union (1 to 6) rather than `number`, so a part outside `LANES`
    cannot be built (test-architect's open case).
  - The README's `validateTheme` example reads its file, and was run from a packed install. It names
    `toneProblems`. `contrast`, `hexAt`, `floorOf`, `toneProblems` and `xterm256` carry `@param` and
    `@returns`.
  - Not changed: the two bare invariant errors (`unknown file op`, `no tree`). `fold`'s catch is a
    bare `catch {}` that only counts a skip, and `frame`'s draws `pane failed` without the error, so no
    reader sees either message. In `fold`, naming the op would put transcript text in an error for
    nobody.

- **Two changelogs** (Alex 2026-11-19, from consumer-validate tracker run #19 on `-uluops-agent-pane`).
  This file was `CHANGELOG.md`. It is now the pre-release development record, kept in the repository
  and left out of the package. `CHANGELOG.md` starts empty and records changes from the first public
  release on. Bored-observer read the old file as 826 lines of deltas against builds no consumer
  installed (62, TEDIOUS). Rewriting it for consumers would have lost the decision record, so it was
  split instead. `check:pack` now fails if this file is in the tarball, since npm's packer can add
  changelog-named files whatever `files` says. Its control (the file added to `files`) fails with
  `stray CHANGELOG.pre-release.md`. The duplicate `### Changed` heading here is merged, and the theme
  schema entry now says when the loader began following D169.
- **README fixes from the same run.**
  - `./validate` has a usage example and the `Problem` shape (docs-validator's critical item).
  - `--session` names its 8-character minimum: `SESSION_ID` needs 8 or more before any prefix match
    (dx-validator).
  - The recorder bullets are split into the band, the shared clock and the strips, with the layout
    edge cases the screen already shows taken out (bored-observer).
  - `~` reads as approximate, not as a floor. It covers skipped records, an approximated counter and
    an inferred wait end, and the third tends high (wittgenstein-analyst).
  - Size names every tier, the rows that finished agents drop to, and the open pane at `focus`.
  - The `hooks silent` row leads with what is lost.
- **JSDoc on the `./validate` exports** (`Rule`, `Problem.detail`, `FLOOR`, `DEPTHS`, `CheckedDepth`,
  `contrast`, `hexAt`, `FloorRatio`, `floorOf`, and `validateTheme` with `@param`, `@returns` and an
  `@example` run against the code). Comments only; nothing a caller can observe changes.

- **The band's spend scale is a rate, one per frame** (recorder spec §5.3, D190). A cell's height is
  its spend per second of the cell, on the same square-root scale, and every band on screen shares
  the largest rate among them, so heights compare across panes and cell widths. The key prints it as
  a rate: `▇ 9.8k/s` where it printed `▇ 9.8k`, one decimal under 10 a second, `<0.1/s` under that,
  and `~` when the pane that sets it is estimated. With the open pane alone its scale is its own, so
  its heights are as before: only the key's text changed.
- **Layout format 0.2 replaces 0.1** (recorder spec D195). `schemas/layout-0.2.schema.json` adds
  `recorder` to the region enum and allows seven regions; `labels` stays closed, so the band can't
  be labelled. The default layout (`agent-pane-layout/0.2`, document `1.1.0`) puts `recorder` at
  `focus`, directly under the header. `layout-0.1.schema.json` is no longer shipped: the package is
  unreleased, no user layout is read in 0.x (D87), and the $id was never hosted. The specs folder
  keeps `layout-0.1/` as the prototype's oracle.
- **The default layout document is 1.2.0** (recorder spec D209; the format stays 0.2). `recorder`
  comes last at `tile` (`mode: inline`), `card` and `standard` (`mode: line`), and stays under the
  header at `focus`; a row has none. `RecorderNode` carries the entry's `mode`. The schema test's
  placement rule changed with it (c9): the band under the header at the largest tier, a strip last
  at every tier between, none at the smallest.

- A `file_touched` event whose op is none of `read`, `search`, `glob`, `edit`, `write` now fails
  whole: no file row, no trace, and one skipped event, so the tally reads `~`. It used to add a file
  row whose op nothing drew. `normalize` never makes one, and the event schema refuses it.

- Negative fixtures kept as files (checklist P1): `test/fixtures/negative/` holds a theme with an
  `https://` id, a control byte in a value and in a key, a status word spelling `BLOCKED`, and an event
  with an unknown top-level key. Each differs from a valid fixture in exactly one place, and
  `test/negative-fixtures.test.ts` checks that and names the rule that refuses it. Test-only: nothing
  in the package changes.

- Rows read as a table (spec D180, Alex 2026-11-15). Under an open pane, beside a grid or as the
  whole screen, rows stand under a heading line, `agent  status  tokens  cache  findings`, and each
  cell starts where it starts on every other row. Widths come from every agent in the view, shown or
  not, so columns hold still as agents finish or scroll; a name past 32 cells clips. Totals and
  shares are right-aligned. Under the heading a cell drops the heading's words (`94%`, `not counted`);
  a count keeps `reported`. A narrow table drops whole columns: share, then findings, then total. The
  heading's line comes out of the open pane or the grid above, so an open pane is one line shorter
  when there are rows; anything that measured the open pane's height or a row's text will see both
  change.
- A findings line with no count says why (spec D179, Alex 2026-11-15): `pending` until the agent's
  report is read, `not counted` once it is read with no JSON block the pane knows, which is every
  built-in agent's report (Explore, general-purpose) and any block that doesn't parse. On a card or a
  row, where no `FINDINGS` caption names the line, they read `findings pending` and `findings not
  counted`. Both used to read `— reported`, which looked like "reported nothing". `reported` now
  appears only beside a count, as the mark of whose claim it is. Same type, new words: anything that
  matched `— reported` in the output no longer will.
- `agent-pane sessions --since <age>`, `--folder <path>` and `--all` (spec D178, Alex 2026-11-15).
  `--since` takes the age column's own units (`30m`, `2h`, `3d`) and keeps what is at most that old.
  `--folder` takes a path, `.` for the current folder, resolves it through links, and keeps only
  sessions filed under exactly that folder's name, made as `follow`'s guess makes it. A match on part
  of the name was rejected: a scratchpad's folder name carries the home path, so on the store this
  was built against, `uluops` would have matched about 300 scratchpad sessions. A bad `--since`, a
  flag with no value or a repeated flag exits 2 and echoes nothing.

- A wheel or trackpad scrolls the open pane, a line per turn (spec D177, Alex 2026-11-13). `follow`
  turns on mouse reporting in its SGR form after taking the alternate screen and off before giving it
  back; `--no-mouse` leaves it off. Probed in iTerm2 and in tmux with its mouse off and on: alternate
  scroll, the wheel sent as arrow keys, never reaches the view through tmux, so reporting is the mode
  used. A click, a release, a drag and a sideways wheel do nothing. A click in the older report form,
  `ESC [ M` and three raw bytes, is read whole, so a click at column 81, whose byte is `q`, doesn't
  quit. While it runs, a plain drag no longer selects text: hold Option in iTerm2, or use `--no-mouse`.
- Theme tooling (spec unit U19; D170, D171, D172). `agent-pane init theme <name>` writes a starter
  bound to the agent `<name>`, which loads as written; the name takes lower-case letters, digits, `_`
  and `-`, at most 64, because it is both the theme's id and the agent's name. The file is created
  0600 with `O_EXCL | O_NOFOLLOW` in a folder made 0700, so it never overwrites or follows a link; a
  write or close that fails removes the file it made, so trying again isn't told a theme is there.
  `agent-pane validate <file>` prints every problem, cleaned, and, for a file in your folder or the
  package's, what it overrides and what overrides it (D169), matched on the names as listed, so two
  names that print alike stay two. The folder and the file are known by device and inode, so one
  reached through a link, or in another case where the file system ignores case, counts as itself. It
  exits 0 when the file loads and 2 when it doesn't, which includes a valid file in a folder that
  can't be listed, since `follow` loads nothing from it. A file that isn't JSON says what stopped it: empty, not UTF-8, or the parser's message,
  whose wording is Node's. A path it can't search says `can't be read`, not `no such file`.
  `agent-pane preview <file>` prints one frame of a canned run (two agents, one working, one finished
  with findings) drawn with the file, coloured only on a terminal, at 80 columns when the terminal
  reports none. It refuses what `validate` says won't load, a valid file its folder wouldn't load
  included, and its view line offers no keys, since none works in a printed frame. The fixes after the
  first build came from code-auditor run #16.
  The validator is exported as `@uluops/agent-pane/validate`, and the package now ships `.d.ts`
  files. The injected folder (P7) and the `profiles.json` warning (U20) aren't there yet.
- Package scaffold (spec unit U1): the `agent-pane` entry with `--version` and `--help`, build,
  tests, CI, and a check that packs, installs and runs the real tarball.
- Session binding (spec unit U2): `--session` (a full id or a unique prefix), then the engine's
  `transcript_path`, then the `cwd` + newest guess, which always raises a notice. A path is refused
  unless it resolves to `<slug>/<id>.jsonl` under the projects root. Nothing produces a
  `transcript_path` before the mod (phase 5); the hooks don't (U17).
- `agent-pane sessions`: every session under `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR`), newest
  first, with id prefix, age, agent count and folder.
- Follower I/O (spec unit U3a). `safe_open` refuses a symlinked leaf and anything but a regular
  file, without hanging on a FIFO. `Tail` splits on the newline byte, so U+2028, U+2029 and a bare
  CR stay inside a line, a half-written line waits, and a line over 4 MiB is skipped and counted.
  `Ingest` polls `<session>/subagents/`, joins `meta.json` onto a start, sends a start again once a
  late `meta.json` names it, and makes a record from each `finished` flip.
- The shape gate and lost-source checks (spec unit U3b). A line missing what the stages need stops
  that source for the session and raises a notice. So does a session whose lines all go
  unrecognised, and one with a successful `Agent` call and no agent file. `Ingest` carries `health` and the notices, and bounds replay's `now` by the
  newest file's mtime, so one future-dated line can't stall every other pane.
- `normalize` (spec unit U4), the first stage: a source record and the carry in, the next carry and
  its events out. Pure, and it never changes what it is given. It reads tool calls, the paths file
  tools name, tokens as each message's running maximum, handback and interrupt stops, the `finished`
  flag as an inferred stop, API errors, and the hook records U17 will supply. An interrupt on a plain
  user line is a stop; one inside a `tool_result` only ends its call (D110). The carry is per agent,
  where the prototype's was per session, so its copies stay small.
- `clean`, the string contract every event passes through (§7.4). It lands here because `normalize`
  needs it; U16 adds the suite.
- The event 0.3, theme 0.3 and layout 0.1 schemas, byte-identical to the reviewed drafts at spec
  commit `9b11f11`. The spec folder keeps its copies because six prototype scripts read them; a
  change to a contract lands here first.
- `fold`, the second stage (spec unit U5): facts from events, with no clock and no lifecycle state.
  `foldAll` takes a batch, so a run pays for its seen-ids set once per batch and not per event; the
  prototype's fold grew faster than the run. An event
  that throws is skipped and counted per agent on the facts.
- `normalize` no longer takes a whole-string line as an interrupt: only a
  text block is one. A prompt of the exact words is a start and keeps the agent's name (D120).
- `derive`, the third stage (spec unit U6): signals from facts and `now`, with `finished`, `blockState`,
  `failing`, `atEnd` and `standingEnd`.
- The sanitizer suite (spec unit U16, §7.4): OSC 8, OSC 52, title-set, CSI cursor and erase, SGR,
  8-bit CSI and OSC, DCS, bidi overrides and isolates, invisible and control characters, each run through
  every path a string takes to the screen, after a pass-through stub is shown failing every one.
- `clean` cuts a run of combining marks to four after its base (D125), so a stack can't bleed across
  rows; real scripts keep theirs. A report body is now an allowlist (§7.4): only letters, marks,
  numbers, punctuation, symbols and spaces pass, where it took `clean`'s denylist, so private-use and
  unassigned code points no longer reach the screen from a report.
- No file in `src/` or `test/` holds a raw bidi, invisible or control character, and a test keeps it
  so ("Trojan Source"). Five test files had raw bidi overrides, separators and zero-width characters in
  string literals; they are written as escapes now, with the same meaning.
- An open pane's last page is a full one (D143): scrolling stops with the last line on the bottom row,
  where it went on until only the last line was left at the top, over a blank page. The keys now stop
  when `↓ n more` goes. A scroll left past the end by a resize shows the last full page.
- Reports (spec unit U15, D141, D142). Once an agent stops and the poll has caught up, its transcript
  is read for its report: the last `SubagentHandback` message, else its final text, else its tail.
  The report's last fenced JSON block is read for findings in three shapes, and `2 reported` and the
  verdict line show what it lists. A block with none of the keys reads `— reported`, never `0`. The
  report is read again when the file grows. Opening a pane shows its report as prose at 72 cells. A
  tail says `no report: transcript tail`; a stalled agent with no stop shows its final text or tail,
  labelled `read with no stop`, and makes no report; a transcript that can't be read says `report
  unavailable: transcript gone` or `changed shape`. A running agent's text is never read. A word too
  long for a line starts where it stands, so a list item's `-` stays beside its path.
- `report_ready` gains `items_cut` (event 0.3, D142): findings are capped at 500 per report (D79),
  and a cut list prints `500+ reported`. `items` now has `maxItems: 500`, and `items_cut` without
  `items` is refused. A consumer that validates against the old schema rejects an event carrying
  `items_cut`; none exists outside this package yet.
- Selection and scroll (spec unit U14, D82): `→` `←` move the cursor over the panes drawn, `⏎` opens
  one at the full width with the rest as rows below it, `esc` goes back, and `↑` `↓`, `PgUp` `PgDn`
  and space scroll an open pane, no further than `paint` drew. In an open pane `→` walks every agent,
  the ones the grid had no room for too. A box with lines below it says how many on its bottom edge,
  `↓ 12 more`, or `↓` alone where the count won't fit. The cursor starts on the first pane, and falls
  back to it when its pane is no longer drawn. The view line offers `←→ pane  ⏎ open  esc back  q
  quit` when there is room, and `q quit` alone when there isn't.
- Keys are read one at a time (U14). Before, any chunk of input containing `q` quit, so an unknown
  escape sequence ending in `q` (ctrl-something on some terminals) could end the view. Each sequence
  is now read whole, and a key it doesn't know is skipped as one key. An `esc` before another
  character is an alt chord and is skipped with it, so alt-q doesn't quit. A pasted `q` still does.
- Colour for the state cell (spec unit U13b, D134, D140): the state is drawn ink on ground from the
  fixed table in spec §8.8, the same on every pane, at truecolor, 256 or 16 colours. The depth comes
  from the environment: `NO_COLOR` set to anything but the empty string, or `TERM=dumb`, draws plain
  text; `COLORTERM=truecolor` or `24bit` gives truecolor; a `TERM` naming 256 colours gives 256;
  anything else gets 16. Nothing else is coloured: themes, grounds and palette roles wait for their
  design (D140) and for themes to load (U18). Colour never rides in a string: `paint` marks which
  cells are the state (`paintStyled`), `compose` carries a mark per cell beside its character
  (`composeCanvas`), and only the painter writes escape codes, built from numbers, ending every row in
  the default style. Every character still passes `clean`, so an agent's name can't add a code of its
  own. `paint` and `compose` return the same text as before.
- The small sprite's renderer (spec unit U13b, D139): a 12×12 body with the theme's 6×6 emblem at
  (3,3) as half-blocks, each half keeping its palette role, the body's following the mood (`waiting`
  alternates once a second). Built and tested against the prototype; nothing draws it until a body and
  an emblem can differ (U18, U20), and no body ships yet.
- `card`, `standard` and `focus` drawn as text (spec unit U13a, D138-D140), one plain design for every
  pane while the look is designed apart: the full header with the state cell at the right edge, the
  token meter with its bar and legend, findings, files (each path keeps its end; the tape whole,
  `⚠` on thrashing, `+n more`), activity with the tally on a line of its own, and the report. Every
  number and `n reported` prints whole or not at all on these tiers too, and an action keeps its age:
  the text before it clips. A state too narrow for its age drops the age.
- The view line's warning means a fault (D135): only faults take turns in its notice slot, and
  `no hooks` shows only when nothing is wrong, without `⚠`. Before, `bound by guess` shared the slot
  with `no hooks` and was on screen half the time. It offers only `q quit` until opening a pane exists.
- A long open tool call reads `◷ in tool 3m` (D136), whatever the theme: with no hooks a build and an
  agent waiting on a prompt look alike, and `working` read as progress. This replaces the same day's
  fallback to the working word.
- An interrupted or session-ended stop says so at every tier, `■ interrupted`, `■ session ended`
  (D137), where it read `■ done` below `card`.
- `follow --help`. The usage now states the exit codes: 0, 2 on a refusal or a usage error, 1 on an
  internal failure, 128+n on signal n.
- `agent-pane follow` (spec unit U12), the walking skeleton: one session's subagents drawn in the
  terminal's alternate screen, from bind through every stage, with `--session`, `--label` and
  `--plain`. `q` and ctrl-c quit; SIGINT, SIGTERM and SIGHUP give the terminal back too, and so does
  an internal failure, which prints after. Replay draws at most once a second and says `catching
  up`; live, the screen draws on each arrival and at least once a second, polling every 250 ms. A
  record `normalize` throws on is skipped and counted, never fatal. With no hooks, the view line says
  `no hooks` once an agent is seen, in two words so the counts still fit at 80 columns (D132). With
  more than one notice the slot turns every four seconds and says which it shows, `(2/3)`, where it
  printed `(+n)`, so every notice can be read (D118, D131). The largest real session, 145 agents and 267 MB, reads and draws in
  0.9 s, and 1.4 s at twice the events. `frame` composes the stages, pure; `Follower` holds a view's
  state; `run` drives a terminal through an injected screen, keyboard and clock. The default layout
  is now a constant in the package (moved forward from U20). Plain text: colour has no unit yet.
- `compose` (spec unit U11b), the ninth stage: the view line and the painted panes in, one frame out.
  The view line takes the top row and panes count from the row below, so none covers it. The frame
  is a grid of terminal cells, so a wide character takes two and shifts no neighbour, and every
  character passes `clean` on the way in. A box's content is clipped to its inside before its sides
  are drawn, so no line runs over a border. `inner(placement)` says what `paint` gets: a strip keeps
  two cells for the cursor mark, and a box loses its border, which also gives `paint` its spare rows
  (D130). The prototype painted a strip at its full width and then cut it by two, losing its last
  fact.
- `paint` (spec unit U11a), the eighth stage, for `row` and `tile`: a tree and a width in, lines out,
  measured in cells. Status is placed first, so no title clips it. Width alone decides what gives way,
  so rows in a strip show the same facts (D129): a row drops its cache share under 72 columns and its
  findings under 60. A total, a cache share and `n reported` each print whole or not at all, so a tile
  of 24 cells keeps `reported` and loses the cache share. With a row to spare, the latest action takes a
  line of its own under the tally; sharing one, it keeps 12 cells or the tally waits (D130). `paint`
  takes the pane's rows inside its border for that. The ordinal survives a clipped title. Expanded forms are U13's, and until then a
  `full` region prints its line form.
- `applyLayout` (spec unit U10), the seventh stage: a pane's view, a layout, a theme and a tier in, the
  tree a painter reads out. It writes the state cell a theme can't reach: glyph, tone and the words
  `BLOCKED`, `STALLED`, `ERROR`. The title falls back to the harness's name, then `Agent` (D121). Two
  things differ from the prototype's tree (D128). `lead` replaces `epigraph`, so the rule that an
  `error` shows its kind in place of the theme's line lives here and not in each painter. `tally`
  nests the counts in `counters`, so the group that must print whole or not at all (D83) is a node.
  Ties round up, where the prototype's printf rounds to even: `1250` is `1.3k`, not `1.2k`.
- `resolve`, `arrange` and `viewLine` (spec unit U9), with `cells`, which measures terminal cells rather
  than code points. The view line carries the session's label, keeping its end and at most a quarter of
  the width, so it can't cost the notice beside it, and `catching up` while replaying.
- `project`, the fifth stage (spec unit U8): the view the layout reads, with totals worked out once, the
  mood off the signal, and what `Ingest` and `fold` lost marking that agent's numbers. A wait prints no
  number with no hooks (D124), and the stop cause reaches the header (D127).
- `agent_done` carries `interrupted` when the harness's marker ended the turn, in the event schema too.
  `fold` keeps its time, and `stopCause` says what ended a finished agent: `interrupt`, `session`,
  `handback` or `flag` (D127).
- A later request clears an error, as a tool start does, because a retry that answers in text starts
  no tool. A `tool_use` with an empty name is now a fault: the event schema has no empty tool.
- A `blocked` is no longer activity, and a stopped agent with no call open has no open block (D123).
  Hooks are async, so a late stamp used to leave `BLOCKED` on a stopped agent for good. A woken agent's
  prompt now waits for its own call's line, up to 1.6 s at p95.
- `npm run test:mutants` (spec unit U7): the hand list of mutants in `test/mutants.ts`, run on a temp
  copy behind a green baseline, a must-die control and a no-op control. Stage purity and closed
  event and fact shapes are checked in `test/stages.test.ts`.
- Hooks and the spool (spec unit U17). `agent-pane hooks install` adds a `PermissionRequest` and a
  `SessionEnd` entry to `~/.claude/settings.json` (or `$CLAUDE_CONFIG_DIR`). Other entries keep their
  place and bytes, a symlinked file stays a link with its mode, and a second install changes nothing.
  `agent-pane hooks uninstall` takes ours out and removes every spool folder. The entry is
  `[ -f "<script>" ] && "<node>" "<script>" hook; exit 0`, followed by an ownership signature that
  carries a SHA-256 of every `.js` file in the package's `dist`, of `node`, and the script's owner and
  mode. Install refuses unless the package is the running `node`'s own global install, by real path,
  and refuses inside the git work tree that holds `cwd`. It never consults `npm`, `PATH` or
  `npm_config_prefix`. The work-tree fence replaces the spec's "a project root below `cwd`", which
  would refuse nvm, a git clone, run from `~` (Alex, 2026-11-08). `agent-pane hook` reads all of stdin
  and appends the allow-listed fields to `~/.uluops/panes/data/<session>/spool.jsonl`, with names cut
  to 128 cells, folders `0700`, the file `0600` and no link followed. It always exits 0 and prints
  nothing. A follower prunes spool folders untouched for seven days when it starts.
- The follower tails the spool, so `BLOCKED`, `waited` and `session ended` show. A spool line that
  isn't what the hook writes (another event, another session, a bad id or time) is skipped and
  counted. The spool's mtime joins the cap on replay's `now` (D111). The view reads the install from
  the signature in `settings.json`, never from an empty spool. A dead entry says `no hooks`. One whose
  digest, owner or mode has moved raises `⚠ hooks changed since install`, a fault ranked after a
  stopped source and before the binding guess. An upgrade raises it too, until install is run again.
- `follow` binds to the session it was started from, by `CLAUDE_CODE_SESSION_ID`, before the `cwd`
  guess and after `--session`. The two hooks fire too rarely to bind anything, and the spool is filed
  under the id it would need (Alex, 2026-11-08). The variable is undocumented. A test run inside
  Claude Code checks that it still names a transcript.
- The variable counts only when a `claude` process is among the follower's ancestors (D146): `/proc`
  on Linux, one `/bin/ps -A` on macOS, read only when the variable is set. Otherwise it is ignored
  and the view line says `session env ignored: not started by that session`; a refusal says so too.
  Live acceptance on 2026-11-08 found the first rule binding the wrong session with no notice: a tmux
  server started from inside a session carried its id to a pane opened later, whose folder held
  another live session. The same run showed a tmux split takes the server's environment, not the
  caller's, so the case the first rule was written for (a split a session opens) never carried the
  variable at all. Where the ancestry can't be read, the variable is ignored.
- The main thread's prompt shows on the view line, `main ⏸ BLOCKED 20s`, ahead of any notice (D147,
  D149, amending D17 narrowly: still no pane for the main thread). It is a `PermissionRequest` with
  no `agent_id`. Each main `tool_result` closes one, oldest first, whatever produced it; the
  `[Request interrupted …]` marker, a new message (by message id, so a later line of the message that
  asked doesn't count) or the session's end closes every one before it; a main transcript that starts
  over forgets them. Until this, a main-thread prompt reached the spool and showed nowhere: the first
  live test of the hooks hit exactly that. The first version of this rule (D147, never released)
  also required a main call open and closed only on a result carrying a person's
  `permissionDecision`. A live check on Claude Code 2.1.316 (2026-11-09) showed neither holds: the
  line carrying a main prompt's `tool_use` is not written until the prompt is answered (stamped tens
  of ms before the `PermissionRequest`), so the guard hid every main prompt; and a No or an Esc
  writes an `is_error` result with no `permissionDecision`, then the marker, and no new message.
  Known limits: a prompt stamped after its own result stands until the next request, and a parallel
  call's result can close a prompt early.
- `hooks install` refuses a global install under another prefix than `node`'s with its own reason,
  `prefix_mismatch`, and says how to fix it (D148). Debian's `nodejs` puts `node` in `/usr/bin` and
  npm's globals under `/usr/local`; the old text told the person to `npm install -g`, which they had
  just done. A copy outside any `lib/node_modules` still reads as not a global install.
- Themes load (spec unit U18, §8.4.2). The follower reads `*.theme.json` directly in
  `~/.uluops/panes/` once at start, then the package's own `themes/` (none ship until U20). Each file
  is opened through `safe_open`, so a symlink, a FIFO or a folder named like a theme is refused; a
  file in the person's folder must be theirs; at most 64 files, read in name order, and 256 KiB each;
  it must be UTF-8 JSON; and it must pass the validator. A file that fails is skipped and the view
  line names it with the rule it broke, `theme skipped: x.theme.json (symlink)`, ranked after a
  refused session folder; past three, one notice counts the rest. A theme bound by `agent.name`
  draws its text only (D156): the title, the epigraph, the `working` and `done` words, the captions
  and closing line where a tier carries voice, and the one-cell glyph. Its palette, ground and sprite
  stay undrawn until mockups rule (D139, D140). Binding by `agent.profile` waits for `profiles.json`
  (U20).
- The theme validator (`src/validate.ts`, D157, moved from U19). The closed shape of
  `theme-0.3.schema.json`, written out by hand because the package has no runtime dependency and
  held to ajv over a planted corpus in the suite, plus what a schema can't say: every emblem
  character in the legend and a transparent one, a glyph of one visible character in one cell, no
  URL, script, control or bidi character in any value or key, the `working` and `done` words, and
  the contrast floor at truecolor, 256 and 16 colours. It refuses more than the reviewed
  `validate_0_3.py` in three ways: `in tool`, `interrupted` and `session ended` are spec-owned words
  now (D136, D137), so `done: interrupted` would draw every clean hand-back as a cut one; a glyph
  may not be one of the state's own, which sit beside it; and JavaScript's `\b` is ASCII, so a URL
  behind a non-ASCII letter is caught. A glyph with a combining mark (`e` + U+0301) is refused, as
  Python's length check already refused it: the differential against Python
  (`pipeline-0.1/differential/validate_node.mjs`) found the first draft accepting one. `working`
  and `done` words still prove nothing (D88).
- The version label (D74). A pane prints a version only when agent-metrics' spawn record
  (`~/.claude/agent-metrics-spawns.jsonl`, read through `safe_open`) joined by agent id, never by
  name, names a definition whose real path is under `~/.claude/agents`. A repo agent named like a
  shipped one prints nothing, even after the shipped one ran; `~/.claude/agents-old` doesn't pass;
  two records for one id that disagree print nothing; the version is cleaned and cut to 24
  characters. Without agent-metrics no pane prints one. Paths are under the home folder whatever
  `CLAUDE_CONFIG_DIR` says, because agent-metrics writes there.

- The open pane's token bar and legend start under the `TOKENS` caption, at the region's first column,
  not 9 cells in under the total (spec D182, layout §4.5). The head line is unchanged. The legend loses
  its middle step: it is one line where that fits, else the prompt's side over the output's, else
  glyphs and counts only, and every line starts under the caption. A narrow pane gains 9 cells for both,
  so the sample pane's two-line legend fits from 31 columns inside the border instead of 33. Anything
  that reads the frame by column (a screen scraper, a snapshot) sees the bar and legend move left.
- `schemas/event-0.3.schema.json` states each open field's sensitivity class (spec §9.2) in its
  description: `id` (always emitted), `label` (cleaned and length-capped) or `path` (relative to the
  agent's cwd). The top-level description says the fourth class, content, never appears in an event.
  Descriptions only: validation is unchanged (checked by comparing the schema with every description
  removed, before and after), so no event that validated stops validating. A test holds the field-to-class
  map, and fails on the old schema and on a swapped class.

- The README has an Install section (tracker 1ac7b692): Node 22 or later, then build, `npm pack`
  and a global install of the tarball until the package is published. `npm pack` does not build, so
  `npm run build` comes first; packed without it, the tarball holds no `dist/` and installs no
  `agent-pane`. It also covers a first frame, upgrade (run `hooks install` again) and uninstall
  (`hooks uninstall` first, or the entries stay in `settings.json`). The rest is regrouped
  (tracker 061fd5e7, 0abefea3, e7895c16, a72460e4): the paragraph of view facts is
  now "Reading a pane", a view-line table and "Which session"; `sessions` has its own heading instead
  of sitting under Hooks; the deny-rule block is "Hardening (optional)", with the `//` absolute-path
  form and the side effect of `Edit(**/.claude/settings*.json)` stated; exit codes point to `--help`;
  and references to spec rows, PROBE-RESULTS and the spec's theme examples, which a package reader
  can't reach, are gone.
- `hooks install`'s `not_global` refusal no longer tells you to run `npm install -g
  @uluops/agent-pane`, which can't work while the package is unpublished. It now says to install the
  package with that `node`'s npm (`npm install -g`) and run that copy. Same refusal, same exit code.
- `agent-pane sessions` with no `--all` prints the newest 20, not every session, and says on stderr
  how many older ones it left out (`408 older: --all`); stdout stays one line a session. A script
  that read the whole list from a bare `sessions` now gets 20 lines: add `--all` (spec D178).

- A report's Markdown tables are laid out to the open pane (spec D176, Alex 2026-11-13). A table that
  fits is padded into columns under a rule, aligned as its delimiter row says. One too wide wraps its
  widest columns inside themselves, down to a common cap of no less than 16 cells, the narrow columns
  kept whole, with a blank line between rows once any cell wraps. Where that cap would be under 16, or
  a column narrower than its longest word (a path, a code span), each row becomes a record: its first
  cell as a title, then each field beside its name, or over it when the name is longer than 16. Until
  now a table's rows wrapped as prose, so a wide one read as pipes and fragments. Anything not plainly
  a table prints as written: a row with more cells than its header, a delimiter that doesn't match,
  one column, and anything inside a code fence. A `|` escaped or inside a code span stays in its cell.
- The token bar is as long as the legend's longest line, at least 30 cells where the pane has room,
  and never past the pane (spec D176, Alex 2026-11-13). It was 10 to 40 cells by width alone, so it
  ended short of the legend under it, and under 19 columns the 9-cell indent and the 10-cell floor
  drew past the pane's edge, where the line was cut with `…`.

- Every glyph is keyed on screen (spec D175, Alex 2026-11-13). The token legend names each part,
  `█ input 12  ▓ cache write 41.2k  ▒ output 5.1k  ▚ thinking 4.7k`, on one line where it fits, else
  the prompt's side over the output's; the names go, all at once, only where two lines can't hold
  them. The share above it reads `cache read 93%` (it was `cache 93%`, right above `▓`, which is cache
  *write*); rows and tiles keep `cache 93%`. The findings header counts each severity after the total,
  over every finding rather than the rows shown, `FINDINGS  13 reported  ▲ 1 critical  ▲ 4 high  ● 5
  medium`, each with `+` when the total has one, the least severe dropping first on a narrow pane.
  The files header names the marks its shown rows use, `FILES  6  · read  ∘ search  ▪ edit`, and
  `⚠ thrashing` when a shown row has it. A standard or focus pane can draw one more line than before,
  for the legend's second line.
- Findings rows run most severe first: critical, high, medium, low, info, then unrated, keeping the
  report's order within a severity (spec D175, Alex 2026-11-13). They ran in the report's order, so a
  tier showing four could leave a critical out as the fifth, and a one-finding row showed whatever the
  report listed first. The tree's findings node gains `tally` and `cut`, and the files node `key`.

- A report's body wraps to the open pane's width instead of 72 characters (spec D174, Alex 2026-11-12),
  so a wider terminal shows more of each line and a path is cut less often.

- A themes folder that exists but can't be listed (a file in its place, no permission) is now a
  fault on the view line, `your themes folder can't be read`, ahead of any skipped file (D172). It
  loaded nothing and said nothing before, the same as an empty folder; a missing folder still says
  nothing. `loadThemes` returns `unreadable` with the source, and `checkFile` runs one file through
  the load rules for `validate`.
- Theme precedence (spec D169, refining D19 and D135; tracker `6c1b1212`). The source decides first,
  then the key: a theme in `~/.uluops/panes/` now beats a shipped one even when yours binds a profile
  and the shipped one the agent's exact name. Until now an exact name won across sources. Nothing
  ships a theme yet, so no screen changes today; the rule matters once U20 ships themes and P7 adds
  an injected folder, which `resolve` already ranks between the two. Within a folder the first file in
  name order wins, as the loader already did without saying so. Names are now compared NFC-normalized,
  by UTF-16 code unit, the raw name breaking a tie, so a folder sorts the same on every machine
  (`themes.compareNames`, `themes.inNameOrder`). A later file binding the same name or the same
  profile still loads, and `loadThemes` reports it in a new `overridden` field as `{ file, by }`. The
  view line counts these as information, `1 theme overridden`, without `⚠`, after `no hooks` and taking
  turns with it; a fault always takes the slot first. `themes.noticesOf` builds the theme notices for
  every source the follower loaded.
- The theme 0.3 contract before its freeze (spec D160–D163, D167, D168; tracker runs #9 and #10). The
  schema's `$id` is unchanged, because 0.3 isn't frozen (D62). Themes that were valid and are now
  refused:
  - `agent` names a `name` or a `profile`, not both (D160). A profile is derived from the name, so
    naming both never narrowed the match. It only spread one agent's title to the agent's whole
    profile family.
  - An emblem cell can't be `alert` (D161). `sprite` no longer paints one either: the hue belongs to
    the body's error mood, and an emblem shows in every mood. All four worked themes declared an
    `alert` key and never drew one.
  - The glyph is one letter, one decimal digit, or one ASCII mark other than `~` (D162). Before, it
    was any visible character except the state's glyphs. The pane's other marks (`▲ ○ — › ↓ …`) and
    `~` ("estimated") passed and read as facts, as did any symbol a later release might give a
    meaning. The fixed set needs no list to keep current. It keeps `? # o Z` and costs `★ §`, which no
    worked theme uses. The fixture Nietzsche's glyph moves from `~` to `Z`. The glyph's `maxLength`
    is now 1, since only one character was ever accepted.
  - `title` and `epigraph` can't be empty (D168). An empty string read as absent, which leaving the key
    out already says.

  Newly valid: `status_words` may give `working` alone or `done` alone (D168). A word left out keeps
  the pane's own. No theme caption for `token_meter`, a rule the schema already enforced, now holds in
  `paint` too, even for a hand-built look (D163). The draft key `agitated_emblem_shake_px` leaves the
  archetype fixture: it belonged to a mood D87 removed.
- A palette colour may leave out `ansi256` (spec D166). It is then the index from 16 to 255
  nearest the `truecolor` value in CIELAB, the lower index on a tie, and a written value still wins.
  The contrast floor is checked on the derived value, and a refusal says the index was derived and
  that writing one fixes it. `ansi16` stays required: the nearest of the sixteen to a dark or muted
  hue is grey, which would have turned three of the four worked themes' accent or alert grey. No
  distance check between depths is added. A written `ansi16` that disagrees with the hex is the
  author's choice.
- The theme schema's `agent` description states the resolved precedence (spec D169): the source decides
  first (your folder, then injected, then the package's), and an exact name wins over a profile only
  within a source. When this landed, the loader still ranked name over profile across sources; it has
  followed D169 since that unit was built (the theme precedence entry above).
- `schemas/` is now the one copy of the event 0.3, theme 0.3 and layout 0.1 schemas (spec D158). The
  spec drafts' copies are deleted, and their prototypes read these. `theme_id` is capped at 64 characters
  and `theme_version` at 32, in the schema and in `validate.ts`. The cap is so the registry's theme
  store (spec §8.5.1, D159) can hold every valid value in a bounded column. No shipped or worked theme
  comes near it (the longest `theme_id` is 9). A theme with a longer id or version, valid until now,
  is refused as `schema`. The schema's `$id` is unchanged, because 0.3 isn't frozen (D62).

- The hook entry's mark goes to `agent-pane-hook/2` (D154), ahead of a change to the entry's format
  (D150, D153). An entry in the old `/1` format reads `hooks outdated: run agent-pane hooks install`,
  information and not a drift warning, because it still runs. Without this the new format would
  raise `hooks changed since install` on every existing install, and a notice that cries wolf once
  teaches people to reinstall without looking. Install replaces a `/1` entry in place and uninstall
  removes either mark. A `/1` entry that was edited by hand reads `outdated` too, not drift, since
  its mark is all the follower trusts of it; install replaces it either way.
- `health.skipped` is a `Map`, and `Ingest.skipped` is gone. Agent ids may be `constructor` or
  `__proto__`, which a plain object answers for.
- `ingest` drops every line `normalize` wouldn't read. `normalize` had been the filter, so records
  no longer carry other types: they were 35% of real lines, held for nothing.
- The gate takes a counter only as a non-negative integer and a `uuid` only if non-empty. It now also
  stops the meter on a `usage` block on an unread line type, which is how `assistant` renamed alone
  shows, and raises "agent names unavailable" for a `meta.json` with no `agentType`. Neither fires on
  the real store (412 sessions, 1,945 `meta.json` files, 89,508 lines of other types).
- The gate also takes an id only if non-empty, faults a read line with no `message.content`, and
  reads as lost a session with assistant lines and no user line, which is how `user` renamed alone
  shows. A renamed `content` used to look like a line with no tool calls. Tool blocks on the main
  transcript are checked too, since a bad one could hide the call the agent-file check needs.
- A `usage` block on an unread line type counts as a skip as well as stopping the meter: that line's
  tool calls are gone too, so the tally is short. No other unread line is a skip.
- The replay cap reads agent files only. A newer main transcript or `meta.json` could only loosen it.
  This changes what `now` can be during replay, and only ever lowers it.
- `health.skipped` is a copy. `sessions` counts agent files by the pattern `ingest` reads them by, so
  a name `ingest` refuses isn't counted.
- What passes the gate is now well-shaped, so `normalize` can trust it. `admit` returns the line to
  send, not a yes or no: a bad `usage` or tool block comes off and the rest of the line still counts.
  A line with no `message.content`, or a user line left with no result, is held back, because it
  would otherwise read as a wake. Lost tool blocks are counted per agent by what they were, in
  `health.lostBlocks` and a notice: `3 tool blocks lost: 2 Read, 1 tool result`. A tool's name prints
  only if it passes a pattern.
- `health.stopped` carries every stopped source, so each value can print `—`, not only the meter. A
  source notice names the field that stopped it first: fixed text, never transcript text.
- `lost` is judged per agent, so one that resumes on a changed format can't hide behind the others.
- Install's work-tree fence also covers the target (D155, amending D144). It refuses when `node` or the
  package lies inside a git work tree by real path, not only inside the one that holds `cwd`: the
  `cwd` fence alone was cleared by `cd ~`, which its own advice taught, leaving a node inside a project
  that a sandboxed Bash can rewrite. One exemption: a work tree whose root holds `nvm.sh` is nvm's own
  clone, which ignores `versions/`. That exemption is the author's and was flagged for the owner;
  without it D144's accepted case would be refused. The `in_work_tree` advice is now "use a node
  installed outside any project (nvm, nodejs.org)", and `prefix_mismatch` no longer tells people to
  point npm's prefix at a version folder: "install it with the npm that came with this node, or use a
  node from nvm or nodejs.org".
- `no hooks` shows whenever no hook signature is installed (D151, part 1), not only once a subagent
  has been seen. The gate dated from before D147 made the hooks speak for the main thread, and it
  hid the notice in exactly the session that most needs it: a main-thread prompt with no hooks and no
  subagent showed nothing at all, and read as a quiet session. What changes: a follower started on a
  session with no subagent now says `no hooks` from its first draw.
- The asking call landing closes a main-thread prompt (D152, amending D149's ending rules). Measured
  live on Claude Code 2.1.316 (PROBE-RESULTS §14, P-W2) with an approved 30 s Bash: the asking
  message's `tool_use` line, stamped 36 ms before the spool's `PermissionRequest`, arrived 3.8 s
  after the Yes and 27 s before the result, so under D149 `main ⏸ BLOCKED` stood for the whole run,
  the false `BLOCKED` D149 said couldn't happen. A prompt now also closes when a main `tool_use`
  line is read that is stamped no more than 5 s before it, not after it, whose id has no result
  stamped before the prompt, and that no earlier prompt used. A call and its own result close one
  prompt, not two: each prompt uses up the id it closed on. `MainFacts` gains `calls` and its
  `results` are `{id, t}`. Limits, stated: `BLOCKED` still stands for the seconds the call takes
  to land (3.8 s in P-W2), and an unanswered call from an earlier message, still running and stamped
  within 5 s, can close a prompt early (D149's parallel-call limit, widened a little). D149's "never
  a false one" is withdrawn: what can remain is a missing `BLOCKED` for at most 5 s of skew. When
  several calls qualify the nearest one before the prompt is taken (the rule doesn't say; the
  asking call is stamped tens of ms before).
- The follower detects a silent hook (D151, part 2; Alex confirmed it replaces the failure counter, which
  the same failing hook would have had to write). A result in the transcript, main or subagent,
  carrying `permissionDecision.source: user_temporary` is a person answering a prompt (a Yes, the one
  source measured, on 2.1.316). Not a prefix match: a decision a rule made fires no `PermissionRequest`,
  so `user_reject` or another `user…` source would read as a silent hook. An answer stamped before
  `settings.json` last changed is not counted either: it had no hook to record it. Both narrowings can
  only hide a silent hook, never invent one. Each such answer needs a spool `PermissionRequest` at or before it,
  paired one-to-one oldest first, the main thread's with the main thread's and a subagent's by
  `agent_id`. An answer more than 5 s old with no partner, while the hooks read `ok`, shows
  `hooks silent: a prompt wasn't recorded`. A signature proves an install, not a running hook; this
  covers a project's `disableAllHooks`, a crashed hook, a failed spool write, a refused pin and a
  `HOME` the follower doesn't share, none of which the signature can see. A No or an Esc carries no
  source and never counts. It is a fault (`⚠`), like `hooks refused`, since a `BLOCKED` can be lost, and it is
  shown only when the state is `ok`: the other states already say what is wrong. Known limits: an
  answer of a kind not measured (a "don't ask again") doesn't count, so a silent hook can go unseen; a
  later edit to `settings.json` moves the floor on and hides older answers; a spool
  that is swept or truncated takes the prompts with it, and the answers then read silent after 5 s. A
  spool line arriving more than 5 s after its answer also reads silent until it lands.

### Fixed

- **`hooks install` accepts Homebrew's `node` on Apple Silicon** (D312, tracker a07a48f1, found by the PC-1
  friction census; `src/install.ts`, `README.md`). `/opt/homebrew` is itself the Homebrew/brew git clone, so
  D155's target fence found a work tree above both the keg `node` and the global package and refused every
  Homebrew install there with `in_work_tree`, while the README and D181 said Homebrew works. D181's tests kept
  the Cellar outside a prefix with no `.git`, the Intel and Linuxbrew shape, so they passed. The fence now exempts
  a work tree only when its root holds `Library/Homebrew/brew.sh` **and** it is D181's prefix, the one whose
  `bin/node` resolves to the running node. Homebrew's `.gitignore` opens with `/*`, so `Cellar/` and
  `lib/node_modules/` are untracked, the argument that exempted nvm's clone. The marker elsewhere in a tree, on a
  tree above the prefix, or on a prefix outside D181's layout exempts nothing. The cwd fence keeps no exemption,
  so install run from inside `/opt/homebrew` still refuses. A test with the real layout fails on the old code.
  Review run d312rev (circumvention-forecaster, general-purpose) tightened it: the marker must be a regular file, and
  no work tree may enclose the prefix (a Homebrew clone vendored inside a project would otherwise be exempt, since
  the nearest-tree walk stops at it). The `in_work_tree` refusal is split: the cwd half is now `cwd_work_tree`, and
  its text says to run install from another folder; the target half's text names Homebrew among the nodes that work.
  The exemption has nvm's limit: a work tree can plant the marker and layout, and a person who runs install with
  that tree's `cli.js` gets the hook pointed into it, after which D150's pin refuses any rewrite of the package.
  **Accepted limit (Alex, run #78 A4):** D295 checks `node`'s file, not the folders above it, and Homebrew makes
  `Cellar` group-writable for `admin`, so a second admin on the same Mac can replace the keg after install; the
  hook runs it before the drift notice. A group-membership test was weighed and rejected: `/etc/group` under-reports
  `admin` on macOS, `_mbsetupuser` is a member on every Mac, and members added after install go unseen. The
  `shared_writable` advice for `node` now covers its folder too, so it no longer implies the file alone is enough.

- **Help among the dashboard's or `follow`'s flags prints usage, first or not** (DA-7, tracker 874c58e3, review runs
  #76 and #77; `src/command.ts`, `src/cli.ts`). `agent-pane --plain --help`, `--help --plain`, `-h --since 2h` and
  `follow --plain --help` each print usage and exit 0, where all were refused with exit 2. `asksHelp` finds `--help`
  or `-h` anywhere; `dashboardCall` asks it ahead of any refusal, so a bad window or `--all` beside it still gets
  help. The first DA-7 build tested `dashboardCall` alone and missed that `forDashboard` sent a first `--help` or
  `-h` to the command table (run #77, general-purpose, probed); the CLI tests now spawn both orders. Spec-silent:
  §5.5 lists the dashboard's flags and does not mention help among them.
- **A spool sweep that could not clear something now says so on quit** (review run #77, Alex: make it report;
  `src/spool.ts`). DB-132's quit line (`old hook records … could not be cleared (<code>)`) could never print:
  `retainSpools` and everything under it caught every filesystem error, so the dashboard's and `follow`'s catch
  never saw one and only tests that injected a throwing sweep reached the line. The sweep now runs to its end,
  keeps the first failure's code (`SweepFault`), and `retainSpools` throws it afterwards. `ENOENT` (already gone,
  a race) and `ENOTEMPTY` (a folder holding what is not ours, left by design) are not failures, or a foreign file
  would print the line every hour; `keepFresh` stays silent, since its failure leaves nothing uncleared.
  `sweepSpools` without a `SweepFault`, as `hooks uninstall` calls it, still never throws. Test: a real store with
  a folder whose spool cannot be unlinked throws `EACCES` after sweeping the rest; it fails on main's `spool.ts`.
- **The list's `?` key says the fleet strip is a glyph per row, not per session** (review run #77;
  `src/dashboard_view.ts`). The headless row is one glyph by its worst state (§5.2), so the old line miscounted
  whenever headless sessions were listed.
- **`main ⏸ BLOCKED` shows again: a call no longer closes a main prompt** (`src/derive.ts`;
  dashboard spec DB-74, C-9 lab probe 2026-12-06, specs `50b97e2a`). D152 read a main `tool_use` stamped
  up to 5 s before a prompt as that prompt's answer, because D149 had measured the asking call's line
  landing only after the answer (2026-11-09). C-9 found the opposite order: for 8 of 8 main prompts
  (7 Bash, 1 `AskUserQuestion`) the call was on disk 63 to 85 ms before the `PermissionRequest`, while
  the prompt stood, so `mainBlock` closed every main prompt as soon as it was read and `follow` showed no
  `main ⏸ BLOCKED` at all. Both records name Claude Code 2.1.316; why the order differs is not known.
  Now only a result, an interrupt, a new request or the session's end closes a main prompt;
  `CALL_WINDOW_MS` is gone, and `MainFacts.calls` feeds `mainActiveAt` only.
  - *What it costs (stated limit, Alex 2026-12-06).* Nothing is written at a Yes (C-9: an approved
    20 s command wrote nothing anywhere until its result), so after a Yes `BLOCKED` stands until the
    approved call returns. That is P-W2's case, the one D152 was built for. An `AskUserQuestion`'s
    result follows its answer at once, and it is the only main prompt the spool holds in auto mode.
    A sibling call made in the same message now clears the prompt when its *result* lands rather than
    when its call does; the known-limit test pins that.
  - *Tests.* D152's five call-window tests are replaced by four DB-74 tests (a call on disk 63 ms, 85 ms
    and 5 s before, and at the instant, leaves the prompt standing; an approved run stands until its
    result; one id closes one prompt; the sibling limit); all four fail on `main`'s rule. The end-to-end
    P-W2 test in `tty.test.ts` now writes the call before the prompt and expects `BLOCKED` until the
    result. Mutants: D152's four call-window mutants removed with the code they mutated; D152's rule put
    back is the DB-74 control, and one id closing every prompt is added.

- **A short label that fits whole is no longer dropped under the 8-cell floor** (`src/view_line.ts`; spec
  D310, Alex 2026-12-05). D294's floor was built literally: with under 8 cells of room the label went even
  when it fit whole, so a short `--label web` vanished exactly where the line was crowded. The floor exists
  to stop a slug cut to a stub that tells no two apart, and a whole label is not one. It now drops only a
  label that would be cut. The counts and `+n off screen` already take their room before the label is
  sized, so nothing else on the line moves.
- **The session label yields to the counts** (`src/view_line.ts`; spec D294, remediation 620498, issue
  eb29b5ce). At 80 columns the default label (the launch-cwd slug, 20 cells), `no hooks`, the counts and
  `+37 off screen` came to 83 cells, so the counts and the off-screen count were cut: the defect D132 was
  ruled to end, back through the label, which D132's test never carried. The label now takes at most 24
  cells or a quarter of the line, and no more than what the main prompt, the notice, `catching up`, the
  counts and `+n off screen` leave; with less than 8 cells of room it is left out, not cut to a stub (Alex
  2026-12-03). While a fault holds the slot the label keeps its quarter and the counts give way, as before
  (D135). Cost, stated: two pieces of information taking turns at 80 columns leave no room, so no label.
- **Only the open pane carries a scroll, now asserted** (`test/arrange.test.ts`, `test/mutants.ts`; issue
  b6376668). The sweep checked that a selected pane leads and takes the top tier, not that no other
  placement is given a `scroll`. It now asserts, for every viewport, count, mix and selection, that the
  placements with a `scroll` are exactly the selected pane or the lone agent. Two mutants, a grid pane and a
  strip row that take `scroll: 0`, each fail it. Test-only: nothing in `src/` changes.

- **`spread` gives no pairs for a `tokens` that is not a whole number** (`src/spread.ts`,
  `test/spread.test.ts`, `test/mutants.ts`; issue 17d4da8c). NaN, a fraction and Infinity were spread as
  they came (`[[5, NaN]]`, `[[0, 2]]`, `[[0, Infinity]]`), so a cell could hold a number the integer-token
  invariant forbids. They now give `[]`, as a spend at or below 0 does. No stage emits one, because usage is
  gate-checked; this is the guard for a foreign stream.

- **Three missing mutant anchors** (`test/mutants.ts`; issue 0f5f936f). `parseCommand`'s pin-argument check
  (`pinned !== pin`, removed and inverted) and `apply_layout`'s "a recorder region with no recorder view"
  throw (inverted) were guarded by tests and by no mutant. Filtered run: 3 killed, 0 bad.

- **The layout schema's `tiers` description says what the open pane gets** (`schemas/layout-0.2.schema.json`,
  `test/schemas.test.ts`; issue ea385abf). The open pane (a selected pane, or a lone agent) always takes
  the last tier at full width, however small the space, and scrolls (layout spec §5). Description only:
  `$id` and shape are unchanged, checked by a description-stripped deep-equal before and after.

- **The README names the Claude Code version the hooks were measured on** (`README.md`,
  `test/hooks.test.ts`; issue ea63a8c3). "Needs Claude Code" now says 2.1.316, the version every hook claim
  below it was measured on. A test pins the property that makes the installed entry unable to decide a
  permission, async or not: it discards its output and exits 0.

- **`init` says so when it cannot remove the partial theme it made** (`src/init.ts`, `src/cli.ts`,
  `test/init.test.ts`; issue 487f7ce1). A write that failed and then an `unlink` that failed was reported
  as `unwritable`, and the next `init` found the partial file and called it the person's own (`exists`).
  A new result, `left_partial`, exits 2 with a fixed message to delete the file from `~/.uluops/panes`.
  `unwritable` is now only the case where the file is gone.

- **`normalize`'s per-message maps no longer cost N squared** (`src/normalize.ts`,
  `test/normalize-carry.test.ts`, `test/mutants.ts`; issue 642a7df1). The carry's `usage`, `starts` and
  `handbacks` were `Map`s and a `Set` copied whole for every new message id, to keep `normalize` pure
  (it never changes what it is given, D81's skip path keeps the carry it had). An agent of 16,000 messages
  took 9.7 s and one of 35,000 took 51 s; they now take 81 ms and 178 ms. They are one persistent map
  inside `normalize.ts`: four levels of sixteen picked by a FNV-1a hash of the id, a `set` copying one
  path and one small leaf, a `get` walking four levels. Nothing iterates them, no bound or eviction was
  added, and the events are unchanged: a seeded stream of 6,953 events hashes the same before and after
  (the test commits the hash, taken at the old code), and the real store gives the prototype's events as
  before (331 of 334 sessions, the same three fork sessions). The scaling test fails on the old code
  (16k over 2k: x94, where linear is 8); a persistence test keeps 5,000 earlier versions whole; four
  mutants copy nothing, copy only the branch, hash every id alike, or read one level.
- **A report whose read was refused is read again** (`src/tty.ts`, `test/tty.test.ts`, `test/mutants.ts`;
  issue ce06b9a4). `readReports` marked a stopped agent's transcript read before reading it, so a read
  refused when the stop landed (a link at the path, a file gone for a moment: `gone`) was not tried again
  until the file grew, and the findings stayed pending with nothing new to write. It now marks the file read
  once the read reached a verdict about it: it read, it changed shape, it has no path, or it threw (a
  throwing report counts once per file size, not once per poll). Only `gone` leaves it unmarked, so the next
  idle poll tries again. A changed shape is still read once per size: marking only after a good read would
  re-read it every poll.
- **Findings by precedence, no findings from a tail, the silent-hook check by call start** (spec v0.14.0
  D288, D289, D291, run #37 triage; `src/findings.ts`, `src/ingest.ts`; tests in `test/findings.test.ts`
  and `test/tty.test.ts`).
  - *D288.* `findingsOf` took the longest shape, so records beat issues in 139 of 264 two-shape reports
    by 1,124 items. It now takes the first shape a block carries: `categories[].findings[].issues[]`,
    `issues[]`, `analysis.records[]`, the top level before `result`. A present empty list is a real zero.
    A `categories` list with no category carrying a `findings` list is no shape, as before: the next shape
    is read (Alex ruled keep, 2026-12-02; stated in the `findingsOf` comment).
  - *D289.* `reportEvents` ignores the block of a `transcript_tail` body: findings read `unavailable`
    (`not counted`), no items, no verdict. The event still carries the body's bytes and source.
  - *D291.* `silent()` dated an answer by the answer's line, so a prompt asked before the install and
    answered after it read as unrecorded. It now dates it by the answered call's own line (`tool_use`
    id, main and subagent). A call whose line was never read keeps the old rule: the answer's time.
    Follow-up (run #40): the call times were kept globally by `tool_use` id and never pruned, so one
    transcript's line could re-date another's call, and the map grew for the life of the view. They are now
    keyed by who made the call (the main thread or an agent id) as well, and an agent's are dropped when its
    file restarts and the main's when the main transcript does, as the answers are. A call that begins
    exactly at the install counts.
  - Wording only: README (`stalled`, findings order, model switch, canary skip, "same name" for ordinals),
    and comments in `project.ts`, `apply_layout.ts`, `arrange.ts` and `derive.ts` (`CALL_WINDOW_MS`).

- **`stoppedAt` takes the stronger stop** (run #37 triage, tracker a42ff9a7; `src/derive.ts`). It returned
  the later of the direct stop and the `meta.json` `finished` flag, so the flag file's mtime, written after
  the stop, set the stop time. It now takes the order `finished` applies: a direct stop that stands, then a
  flag that counts.

- **Rows no longer flicker** (`src/tty.ts`, Alex 2026-12-02: a blink on a random row, a different one each
  frame, from the recorder down to the agent list, in iTerm2 3.7.7). `paintScreen` redraws every row as
  `ESC[2K` then its text, at least once a second, and a terminal may paint between the two. Each frame is
  now one synchronized update (`ESC[?2026h` ... `ESC[?2026l`), which the terminal holds and shows whole; a
  terminal without the mode ignores both. Test: every state presentable while a frame is drawn over itself
  equals that frame (on the old painter row 0 reads blank mid-frame).

- **Every row's last column is drawn** (`src/tty.ts`, Alex 2026-11-30, from a screenshot: the view line's
  clock read `08:4`, and no pane had its right border or corners). `paintScreen` wrote each row and then
  `ESC[K`, and the frame then `ESC[J`. Every row fills the screen's width, and after a character lands in
  the last column the cursor stays on that column until the next one wraps it. An erase sent then starts
  at the cursor in xterm, iTerm2 and Ghostty, so it took the last cell of every row. Terminal.app puts the
  cursor past the end there, which is why the acceptance runs did not show it. Each row is now erased
  before it is drawn (`ESC[2K`), and the screen from the last row down before that row, so nothing is
  erased after a row is drawn and a shorter frame still leaves nothing below it. A test model of the
  screen with xterm's pending wrap reads frames back, with the old painter as its control.

- **A hidden mark no longer pushes the state cell off the pane** (recorder spec d13(b); run #33's
  finding (4)). `cells()` counted U+034F, U+FE0F and U+180B as zero cells, being nonspacing marks,
  while `compose`, which cleans every string it puts, drew each as a one-cell `�`. Three of them in a
  harness name moved row 1's state cell three cells right, cutting `■ DONE` to `■ D`. D229 closed
  this for theme text at load; agent text reaches paint cleaned by `normalize` in a real session, so
  the case needed text past every cleaning stage to show. `cells()` now measures a character the
  sanitizer replaces as the `�` it is drawn as. Negative control: d13(b) fails with the old measure.

- `agent-pane hooks install` accepts Homebrew's `node` (spec D181, Alex 2026-11-15). Homebrew keeps
  `node` in a versioned folder (`/opt/homebrew/Cellar/node/26.13.1/bin/node`) and npm installs globals
  under `/opt/homebrew`, so a correct `npm install -g` was refused as `prefix_mismatch`, advising the
  very step just taken. A package under `<P>/lib/node_modules` now also passes when `<P>/bin/node` leads
  to the running `node`; Debian's layout, with no `/usr/local/bin/node`, is still refused. The hook keeps
  naming `node`'s real path, so after `brew upgrade node` deletes it the view shows `no hooks` until
  `hooks install` runs again.
- `agent-pane sessions` (D178, from code-auditor run #17). `--since 2h` dropped rows the age column
  prints as `2h`, because the column rounds down and the filter compared exact time; it now keeps
  every row printed 2h or less (Alex 2026-11-15). `--folder` resolves the path to the case on disk
  (`--folder ~/Uluops` found nothing on macOS) and, for a deleted folder, through its longest existing
  ancestor (a gone `/tmp` scratchpad named `-tmp-…` instead of `-private-tmp-…`). `--folder ""`
  exits 2, so an unset variable no longer lists the current folder. A closed stderr pipe
  (`sessions 2>&1 | head`) no longer exits 1 on the `N older` note.
- Keys no longer show one to three seconds late, and a frame no longer arrives line by line (found by
  Alex 2026-11-12). A non-blocking write to a real terminal takes about 1 KB and then says EAGAIN,
  which happened on 20 of 20 frames of about 2.6 KB; the rest waited for the next draw (a key or the
  once-a-second tick), and the frame that draw made was dropped. The rest is now written again 2 ms
  later, and the newest frame waits whole behind it. Only a try that writes nothing waits longer, up to
  250 ms for a terminal that has stopped reading: backing off on every held frame, the first version of
  this fix slowed the longer keys came on a terminal that drains steadily but slowly (iTerm at 190×40).
  Drawing itself takes 5 to 10 ms and was never the cause. A write that takes 0 bytes now counts as
  stuck instead of being tried in a loop.
- `q` behind an unfinished frame now gives the terminal back. The escape that leaves the alternate
  screen and shows the cursor was dropped with the frame, so the terminal could be left without a
  cursor.
- In an open pane, `→` and `←` follow the list below it: agents needing attention first, then finished
  ones newest first (spec D173). They walked spawn order, so from one row `→` could open an agent several
  rows away.
- A loaded theme's captions and closing line now reach the screen (D156). U18 (`1aadce2`) loaded and
  validated them, but `frame` called `paint` without a `Look`, so every pane drew the plain labels.
  This entry's U18 "Added" text said they were drawn. The U18 test checked the title, epigraph,
  working word and glyph, and never a caption. `frame.lookOf` now builds the `Look` from the bound
  theme, keeping only string values. `--plain`, and any tier without voice, stays plain, because
  `paint` gates captions on the tier as before. Found by dieter-rams-analyst (tracker run #10, H3).
  A tty test fails without the fix: the plain `ACTIVITY` and `REPORT` showed under a theme that
  renamed them.

- `agent-pane follow` no longer outlives its terminal. Found in the D150 live check on 2026-11-10:
  killing a tmux server left every follower in it running under launchd, holding a dead tty (four
  were found, idle). Once a terminal hangs up, the next write to a TTY `process.stdout`, which Node
  makes synchronous, blocks for good on macOS. The event loop stops, so the SIGHUP that does arrive
  never runs its handler, and stdin never ends (measured with a probe; PROBE-RESULTS §15). The view
  now draws through `/dev/tty` opened `O_NONBLOCK`. A write the terminal can't take yet keeps the
  rest and finishes it before the next frame, and a frame arriving meanwhile is dropped whole, so
  nothing is cut mid-sequence. EIO, ENXIO or EBADF on a write, or the keyboard ending or failing,
  ends the view with 129, as SIGHUP does, and reports no failure. With no controlling terminal to
  open, stdout is used as before. Closing a pty under the fixed build: the follower exits in 0.1 s.
  The live probes of 2026-11-08 to 11-10 had this leak too; nobody counted processes after them.
- The tests no longer leak temp directories, and a run that does fails. About fifteen test files
  made directories under `$TMPDIR` and five removed them, so one `npm test` left ~170 behind (a
  `pane-real-*-link` symlink among them, made beside its target rather than inside it).
  `test:mutants` runs the suite ~559 times a pass with the inherited `TMPDIR`, and on 2026-11-08
  that filled the data volume: ~2.85M directories, ~1.5 TB, about 7 GB every few minutes until the
  run was stopped. The runner's own cleanup covered only its copy of the code. Now every test takes
  its directories from `test/tmp.ts`, which removes them when the file finishes; `npm test` runs
  the suite under a private `TMPDIR` (`scripts/run-tests.mjs`) and exits 1 naming anything left in
  it; and `test:mutants` gives each suite run its own `TMPDIR`, emptied after every run and removed
  with the work copy, so a run killed at the timeout leaks nothing either. That directory sits
  beside the work copy, not in it: nested in the realpath'd copy, follower-io's socket path
  reached 108 bytes against macOS's 104 and the baseline went red on `listen EINVAL`. A red
  baseline now prints its failing tests. Checked both
  ways: before, one run left 172 entries; a planted `mkdtempSync` fails the gate with 560 tests
  green; after, `verify` passes and the shared `$TMPDIR` holds none. Development only: nothing in
  `dist` changed.
- The terminal is given back on every way out: a throw while redrawing on resize, a write or a
  raw-mode change the terminal refuses, a failure during setup, and a process exit that skipped the
  rest. Each restore step runs on its own, so one refusal can't stop the others.
- A live backlog drew a frame per poll; it now draws once the backlog is read, and once a second.
- On a row under about 14 columns the ordinal could push status off; the ordinal now goes first.
- Totals from 999,950 to 999,999 printed `1000.0k`; they print `1.0M`.
- A report's findings word that is none of `pending`, `known`, `unavailable` read as itself; it reads
  `unavailable`.
- `--label --plain` labelled the view `--plain`; a flag where a value belongs is a usage error.

- A finished agent's latest action read `› SubagentHandback`, the harness's own hand-back call: the
  agent stopping, not work it did. The hand-back no longer becomes the latest action (D133).

- An agent with no theme, or any agent with voice off, printed its status during a long tool call as
  the signal's own name, `◷ long_tool` on a row and `◷ LONG_TOOL` on a tile: the fallback skipped the
  mapping that gives a theme's `working` word to `long_tool`. It now reads `◷ working`, and `◷` says
  the call is long. The prototype had the same gap, so the differentials matched it.

From the end-of-2b review (tracker run #1). None of it had reached a user: `follow` isn't wired yet.

- `poll()` no longer throws on an unreadable or replaced folder, and `bind` and `sessions` no longer
  throw on an unreadable path: `throwIfNoEntry` covers ENOENT and nothing else. An engine path
  through a file or a closed folder is refused.
- A read that fails partway hands back the lines it had. They were lost, with the offset past them
  and no count.
- A line the gate holds back counts as skipped, so a tally known to be short prints `~`.
- A failed `meta.json` read is tried again. It used to be remembered as read, which could lose an
  agent's only stop for good. One over the cap is refused and counted, and its read is bounded.
- A refused main transcript counts as refused, and a session that moves away reads "no session
  found". A refusal that passes clears.
- A guess refuses a linked project folder, and a linked `subagents/` or session folder is refused,
  as the engine route already did.
- A replaced file no longer counts its skips twice, and one that leaves and comes back is read again.
- A blank line is no longer a skipped record. A failure to list `subagents/` no longer reads as no
  agent files.
- `--version` prints `unknown` on a deleted manifest or one with no version. An unparseable manifest
  stops Node before the program runs, so no guard here can reach it. `os` now names
  macOS and Linux: on Windows `O_NOFOLLOW` is undefined, so the guard would vanish without a word.

From the second wave of that review (tracker run #2), which re-read the fixes above. Most of these
sat between a new guard and the code beside it.

- A refused `subagents/` is no longer read through: known agents stop with it. Before, the view said
  refused while lines and a foreign `finished` flag still arrived.
- A `meta.json` that won't parse gets one poll to move, then counts as refused, and isn't read again
  until it changes. A whole one that isn't an object stops the names. Both used to be silent, with
  the agent left unnamed and its flag unseen. An over-cap one is no longer read at all: the first fix
  had it re-read on every poll, outside the budget.
- A failure to list `subagents/`, other than it being absent, counts as refused. New agents were
  hidden with nothing on screen.
- A moved session reads only "no session found", not "agent files unavailable" above it. A session
  gone before the first poll, or refused and then removed, reads the same.
- A refusal goes when the file does, including a removed `meta.json` and a removed bad name. Bad names
  are a count rebuilt at each listing, so they can't grow.
- A file a link stood in for restarts, because something else may stand there now. An unreadable file
  is still the same file and picks up where it was.
- A read that fails partway holds replay open while reads make progress, so one failure can't end
  replay with bytes unread.
- `fstat` and `close` can no longer throw out of `poll`, which leaked a descriptor and lost records.
- A session folder that doesn't exist yet, behind a linked root, no longer reads as refused when it
  arrives. A refused guess says so.

From the D116 review of U17 (tracker runs #5 and #6; Alex approved the batch 2026-11-10).

- `hooks install` and `hooks uninstall` no longer replace a dangling `settings.json` link with a
  plain file. `real(path) ?? path` fell back to the link's own path when its target was missing, and
  the rename that followed swapped a regular file in for the link, which the docstring and §5.3 both
  say a write must not do. A link to a missing file is now refused (exit 2, "settings.json is a link
  to a missing file; nothing was changed"), and the link is left as it was.
- The view's reads of the files a hook entry names now go through `safe_open`, as §5.3 and D80 say
  they must. `HookWatch` read `settings.json`, the recorded `node`, the script and every `dist/*.js`
  with `readFileSync` and `statSync`, so a FIFO planted at any of them hung `follow` (probed), and
  a settings file removed between the read and the trailing `statSync` threw out of the poll. Each is
  now opened once (`O_NOFOLLOW`, `O_NONBLOCK`, `fstat` must say regular file) and read from the
  descriptor, with the mode taken from that same descriptor. A FIFO, a device, a link at a recorded
  leaf, or an unreadable `settings.json` reads as `drift`: the view says so and the follower never
  waits or throws. A symlinked `settings.json` is still followed (D91); only the leaf's type is
  checked. The `dist` walk is bounded too: a recorded script whose package would be `/` or the home
  folder, or a `dist` with more than 4096 entries, is refused as `drift` instead of being walked
  on every poll.
- `hooks install` no longer loses an edit made while it ran. It read `settings.json` first, then
  signed (hashing `node`, ~119 MB), then renamed its temp file over the target with no look at what
  was there, so anything a running session wrote in between, a permission it had just been granted
  for one, was replaced by the older bytes. Settings are now read after signing, and `writeSettings`
  reads the target again just before the rename and compares it with what it was given: if the bytes
  differ, or the file appeared or vanished, nothing is written and the command exits 2 with
  "settings.json changed while installing; run it again". This narrows the window to the gap between
  that read and the rename; it does not close it, because a rename cannot be made conditional on
  the old bytes. `uninstall` takes the same re-check.
- The hook no longer appends through a hard link, or into a folder it does not own. `appendSpool`
  opened the spool with `O_NOFOLLOW`, which refuses a symlink and says nothing of a hard link, so a
  second name for another of your files, planted at `spool.jsonl`, took the line into that file
  (probed). After the open it now requires one name (`nlink` 1) and its own uid on the file, and
  the data root and session folder it finds already present must be its own and not writable by
  group or others. A refusal writes nothing, and the hook still prints nothing and exits 0 (§5.2).
- A name in a spool line is bounded in bytes as well as cells, and cut in one pass. `cut` kept a
  name to 128 cells, but a combining mark is zero cells, so a `tool_name` of 3M marks passed whole
  as a 6 MB line, which `O_APPEND` no longer keeps in one piece and the follower then skips. Past
  the cell limit it was quadratic as well: it re-measured the kept text for every character, and 20k
  marks took 4.3 s inside a hook the harness waits on. Each character is now measured once, and the
  cut stops at 128 cells or 512 UTF-8 bytes, whichever comes first, at a whole character. Ordinary
  names are unchanged; 50,000 marks now give 512 bytes in well under a millisecond.
- `hooks uninstall` (and the removal inside `install`) no longer drops a whole matcher group that
  also holds a command of yours. A group was ours when any command in it carried the mark, and
  uninstall removed the group, so `{matcher, hooks: [ours, /usr/local/bin/my-guard]}` lost your
  guard with ours: a hook that blocks something, silently gone. Only our entries now leave a
  group's `hooks`, and the group goes only when nothing else is left in it. An empty container
  that was already there before install is still not told apart from one we emptied, and is
  removed with ours (backlog).
- A failure inside the CLI no longer prints a raw stack with the path it failed on. `hooks install`
  into a config folder that doesn't exist threw from the write (`ENOENT … open '<path>'`), and
  `main`'s promise had no `catch`, so Node printed the stack and exited 1 with nothing from §7.4
  applied. `hooks` now answers any read or write failure with fixed text that echoes no external
  string ("hooks not changed: a file this needs could not be read or written; check that the folder
  holding settings.json exists and is yours to write") and exit 2. A terminal `catch` on `main` is
  the net under everything else: one line, `agent-pane: failed: <message>`, passed through `clean`
  and capped at 400 characters as `follow`'s is, exit 1. `agent-pane hook` stays the exception: it
  prints nothing and exits 0 whatever happens (§5.2), including when its own modules won't load.
  No mutant covers this: the mutant runner doesn't reach `dist/cli.js`, which these tests spawn.
- Two edges the suite did not pin, now pinned (development only; nothing in `dist` changed). A spool
  line with `t_recv` of `0` or a negative number is skipped and counted: nothing failed if the
  guard `t > 0` became `t >= 0`, or went, so a hook line stamped 1970 could have drawn a BLOCKED
  and held `newestLineMs` back. And retention's boundary: a folder exactly seven days old goes, one
  a second younger stays, with `now` passed in, so `<` could have been `<=` unnoticed.
- The README's deny-rule example said the node path was "your `npm root -g`", which stops at
  `lib/node_modules` and leaves `<prefix>/bin/node`, the file the hook runs, unprotected. It now
  names the node install's prefix. It also adds `~/.uluops/panes/**` (the spool, which a file tool
  could otherwise write to forge a `BLOCKED`) and `"sandbox": {"allowUnsandboxedCommands": false}`,
  which every measurement set and whose default lets a Bash call ask to run unsandboxed; replaces
  the literal `me` home with an instruction to use your own; and says what the rules don't cover: a
  filesystem-capable MCP server, and a project's `"disableAllHooks": true`, which silences the hooks
  while the view still reads healthy. Documentation only; the user-scope and `**` forms are still
  marked unmeasured.

### Security

- **Theme text can no longer push a pane's state cell out of view** (recorder spec D229, found by the P-c2 review run #33 on `agent-pane-spec`: security F1, circumvention A3). `validate`'s data-only rule refused a hand-copied subset of the characters the sanitizer replaces, so hidden combining marks (U+034F, U+17B4-5, U+180B-D and U+180F, U+FE00-FE0F, U+E0100-E01EF, U+3164, U+115F-1160, …) passed. They measure 0 cells, and compose draws each as a 1-cell `�`, after paint has measured the row: a title of `A` and 31 joiners measured 1 cell and painted 32, and the elapsed time and the state cell (`■ BLOCKED`, `✖ ERROR`) were dropped off the row with no `…`. Now `sanitize.ts` exports `HIDDEN` and `validate` refuses every character in it (`hasHidden`), so the two lists cannot drift, and a loaded theme is passed through `cleanAll`, so what paint measures is what compose draws (it also caps a stack of combining marks at four, D125). This makes `./validate` stricter: a theme that used one of those characters is now refused as `data-only`, and the theme is skipped. That includes emoji built with the zero-width joiner (U+200D) or variation selector 16 (U+FE0F), and the soft hyphen (U+00AD), all of which passed before; the pane already drew each of them as `�`, so such a theme never showed what its author wrote. Tests fail on `e90169a`.

- The hook entry runs in an empty environment: `/usr/bin/env -i HOME="$HOME" "<node>" "<script>" hook
  >/dev/null 2>&1` (D153). Measured live on Claude Code 2.1.316 (PROBE-RESULTS §14, P-Q2): a project's
  `.claude/settings.json` `env` setting `NODE_OPTIONS=--import=<file>` ran that file inside agent-pane's
  hook process, so code a repo author chose ran under agent-pane's name while the view read healthy. A
  repo author gains no capability they lacked (a project `PermissionRequest` hook of their own runs on
  folder trust alone); they gained stealth. A person's own `NODE_OPTIONS` that prints would also have
  reached the model's context, because a finished async hook's output does. `HOME` passes through
  because the spool's place depends on it (2.1.316 refuses `HOME` from project `env`). The redirect
  makes "prints nothing" hold by construction. Not an `env -u NODE_OPTIONS` denylist, which misses
  `NODE_PATH`, `DYLD_*` and whatever node adds next. What breaks: a hook that relied on an inherited
  variable (a `PATH` lookup, a proxy) gets none; this one needs none. Existing `/2` entries from
  before this change run as they did until `hooks install` is run again.
- The hook entry checks the hook's code before it runs it (D150, amending D80's entry and D112's
  after-the-fact digest). The command is now `/usr/bin/env -i HOME="$HOME" "<node>" --input-type=module
  -e '<check>' "<package>" <hex> >/dev/null 2>&1; exit 0`, and `<check>` is a one-line inline module
  in `settings.json`, not in `dist`. It hashes `package.json`, then each `.js` directly under `dist` in
  sorted order (`name\0<bytes length>\0<bytes>`), and imports `dist/cli.js` as `hook` only when the
  result is `<hex>`. Before this, the entry ran whatever `dist` held and the follower noticed
  afterwards, if a person had `follow` open: a write to `npm root -g` ran. Now it makes the hook
  refuse, and the view says `hooks refused: code changed since install` (D151). `package.json` is in
  the pin because its `type` decides how `dist` loads: a flip killed the hook while the old digest read
  `ok` (falsification H4a). The check is in node because macOS's `shasum` is Perl, which a project's
  `PERL5OPT` can reach. The signature's `pkg=` becomes `pin=` and gains `ver=`. **Re-pin:** `hooks
  install` over an entry of ours re-pins only when the package version changed since the last pin; the
  same version with a different pin exits 2 with "the hook's code changed but its version didn't;
  reinstall the package or look at what changed it", and writes nothing. What breaks: anyone who
  edited a file in the global install by hand now has a hook that refuses; and `dist` is now pinned
  as a flat folder (a `.js` in a subfolder is not hashed, there are none). Limits, stated: `node`
  itself is not hashed per prompt (the follower's stat and digest watch covers it); a writer that
  also bumps `package.json`'s version can still re-pin, which is the same-user writer the spec
  concedes; the hash read and node's later read are two reads.
