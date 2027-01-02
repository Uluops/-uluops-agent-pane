# Changelog

All notable changes to `@uluops/agent-pane` from its first publish to npm on, restricted releases included, are
recorded in this file. Its development before then is recorded in `CHANGELOG.pre-release.md` in the repository,
which does not ship in the package.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2027-01-01

### Changed

- **Public.** The package is public on npm and the repository on GitHub: installing needs no npm login, and the
  plugin no GitHub access. The README no longer says otherwise.
- **The formats are fixed.** 0.1.0 said the theme format 0.3 and the event and layout schemas were drafts that might
  change before the public release. This is that release: theme 0.3, event 0.3 and layout 0.2 are fixed, and a
  change to one of them would be a new version of that format.
- **The README** has screenshots of the grid, an open pane and a themed pane, and names `hook`, the command Claude
  Code runs, among the commands the Node check lets through.

## [0.1.0] - 2026-12-31

The first publish, restricted to the `uluops` npm organization, under the MIT license. Claude Code on macOS and
Linux, with Node 22 or later.

### Added

- `agent-pane`, the dashboard: your recent Claude Code sessions, the ones that wait on you first, and `⏎` to enter one.
- `agent-pane follow`: one session for its whole life, a pane per subagent, with its status, tokens, files and
  current activity, drawn as rows, tiles, cards or larger panes by how many fit.
- `agent-pane hooks install` and `hooks uninstall`: two optional hooks that add `⏸ BLOCKED` and the session's end.
  They are pinned to the code they were installed with, so after an upgrade `h` in the view, or `hooks install`, pins
  them again.
- A Claude Code plugin that draws the panes beside the chat (`/agent-pane`), with `⏸` and reports and no `settings.json`
  hooks to install. It installs from the repository's marketplace, not from npm. It was measured in live sessions on
  Claude Code 2.1.316, and tried live on 2.1.354 (2026-12-31: panes for running and finished subagents, and agents
  started before it loaded); against later builds it is type-checked and run in the plugin test runtime.
- `agent-pane sessions`, `init theme`, `validate` and `preview`: list sessions, start a theme of your own, check it,
  and see a sample frame drawn with it.
- The event and layout schemas, importable as `@uluops/agent-pane/schemas/*`.
- Themes for 57 UluOps agents and families, and your own from `~/.uluops/panes/`. The theme 0.3 format is a draft and
  may change before the public release; so may the event and layout schemas.
