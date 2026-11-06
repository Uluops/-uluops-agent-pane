# @uluops/agent-pane

A pane per Claude Code subagent, in the terminal: identity, status, tokens by component, read and
write counts, and the agent's report once it finishes.

**Status: scaffold.** The package carries its three contracts and an `agent-pane` entry that
answers `--version` and `--help`. Nothing follows a session yet. Published restricted and
unlicensed until it is polished (spec D85). Claude Code on macOS and Linux only.

## Contracts

| Schema | `$id` | Describes |
|---|---|---|
| `schemas/event-0.3.schema.json` | `https://uluops.ai/schemas/agent-pane/event/0.3.json` | the normalized event stream |
| `schemas/theme-0.3.schema.json` | `https://uluops.ai/schemas/agent-pane/theme/0.3.json` | a theme (data only) |
| `schemas/layout-0.1.schema.json` | `https://uluops.ai/schemas/agent-pane/layout/0.1.json` | a layout |

All three are drafts. Themes freeze at the public release, not before (D62, D106).

## Develop

```bash
npm ci
npm run verify   # typecheck, build, tests, then a real pack-install-run of the tarball
```

The design lives in `uluops-specifications/specs/cross-repo/drafts/agent-panes/`; build units are
spec §11.
