# Changelog

All notable changes to `@uluops/agent-pane` from its first public release on are recorded in this
file. The package has not been published yet. Its development before then is recorded in
[`CHANGELOG.pre-release.md`](CHANGELOG.pre-release.md) in the repository.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- A session that ends more than once under one id (`claude --resume` keeps it, so its spool holds two
  `SessionEnd`s) no longer stretches an agent across the gap. `Facts.ended` is now `Facts.ends`, every end
  in time order, and `atEnd` stops an agent at the first end at or after its last activity (`act_t`, the
  measure `finished` uses); an agent cut at the first end keeps that stop through a later resume and end
  (D287). The view line still names the latest end while no agent acts after it. A library caller of
  `atEnd`, `member` or `wakeOf` passes the list of ends, not one (`wakeOf` takes their times).
- `◷ in tool` now shows how long the oldest open call has been open, not the time since the last event, so
  a second call starting no longer resets it (D136). A stall keeps the quiet time. `derive` returns the age
  as `tool_s`; `status.quiet_s` carries it while `long_tool` shows.

### Fixed

- `stoppedAt` returned the later of the direct stop and the `meta.json` `finished` flag, so the flag file's
  mtime, written after the stop, set the stop time. It now takes the stronger stop in the order `finished`
  applies: a direct stop that stands, then a flag that counts.

### Documentation

- `wave.ts` `member` now says the signal calls an agent with a call open stalled while the strip keeps it
  live, because a held call writes nothing (D290).
