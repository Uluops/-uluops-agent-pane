# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Package scaffold (spec unit U1): the `agent-pane` entry with `--version` and `--help`, build,
  tests, CI, and a check that packs, installs and runs the real tarball.
- Session binding (spec unit U2): `--session` (a full id or a unique prefix), then the engine's
  `transcript_path`, then the `cwd` + newest guess, which always raises a notice. A path is refused
  unless it resolves to `<slug>/<id>.jsonl` under the projects root. Library only: `follow` wires
  it in later, and nothing produces a `transcript_path` until the hooks land.
- `agent-pane sessions`: every session under `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR`), newest
  first, with id prefix, age, agent count and folder.
- Follower I/O (spec unit U3a). `safe_open` refuses a symlinked leaf and anything but a regular
  file, without hanging on a FIFO. `Tail` splits on the newline byte, so U+2028, U+2029 and a bare
  CR stay inside a line, a half-written line waits, and a line over 4 MiB is skipped and counted.
  `Ingest` polls `<session>/subagents/`, joins `meta.json` onto a start, sends a start again once a
  late `meta.json` names it, and makes a record from each `finished` flip. Library only, until
  `follow` wires it in.
- The shape gate and lost-source checks (spec unit U3b). A line missing what the stages need stops
  that source for the session and raises a notice. So does a session whose lines all go
  unrecognised, one with a successful `Agent` call and no agent file, and a version that never
  writes `finished`. `Ingest` carries `health` and the notices, and bounds replay's `now` by the
  newest file's mtime, so one future-dated line can't stall every other pane.
- The event 0.3, theme 0.3 and layout 0.1 schemas, byte-identical to the reviewed drafts at spec
  commit `9b11f11`. The spec folder keeps its copies because six prototype scripts read them; a
  change to a contract lands here first.

### Changed

- `health.skipped` is a `Map`, and `Ingest.skipped` is gone. Agent ids may be `constructor` or
  `__proto__`, which a plain object answers for.
- `ingest` drops every line `normalize` wouldn't read. `normalize` had been the filter, so records
  no longer carry other types: they were 35% of real lines, held for nothing.
- The gate takes a counter only as a non-negative integer and a `uuid` only if non-empty. It now also
  stops the meter on a `usage` block on an unread line type, which is how `assistant` renamed alone
  shows, and raises "agent names unavailable" for a `meta.json` with no `agentType`. Neither fires on
  a real session (412 read).

### Fixed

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
  A wake clears the wait for a `finished` flag, so a follower started mid-wake raises no false notice.
- A blank line is no longer a skipped record. A failure to list `subagents/` no longer reads as no
  agent files. A socket is refused as not a regular file on macOS, not only on Linux.
- `--version` prints `unknown` on a damaged manifest, not `undefined` or a stack. `os` now names
  macOS and Linux: on Windows `O_NOFOLLOW` is undefined, so the guard would vanish without a word.
