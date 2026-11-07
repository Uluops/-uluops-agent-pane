# @uluops/agent-pane

Lists Claude Code sessions today. It is being built into a pane per subagent, in the terminal:
identity, status, tokens by component, read and write counts, and the agent's report once it
finishes.

**Status: early build.** The package carries its three contracts and `agent-pane sessions`. Nothing
follows a session yet. Not published: it will go out restricted and unlicensed until it is polished
(spec D85). Claude Code on macOS and Linux only.

## Use

```bash
agent-pane sessions
```

```text
56a1c0de    3m     4  -Users-me-project
9f2b7e11    2h     0  -Users-me-other
```

One line a session, newest first: the id's first eight characters, age, agent count, and the folder
it launched from. It reads `~/.claude/projects`, or `$CLAUDE_CONFIG_DIR/projects` when that is set,
and only names and file times, never a transcript's content. `--version` and `--help` do what they
say.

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
npm run test:mutants   # the hand mutants, on a temp copy: run when a stage changes
```

The design lives in `uluops-specifications/specs/cross-repo/drafts/agent-panes/`; build units are
spec §11.
