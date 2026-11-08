# @uluops/agent-pane

A pane per subagent of a Claude Code session, in the terminal: who it is, its status, tokens, what
it has read and written, and what it is doing now.

**Status: early build, the walking skeleton.** `agent-pane follow` draws one session's subagents as
rows and tiles. Not yet: opening a pane, scrolling, the report view, themes, colour, and the hooks
that add `BLOCKED` and the session's end. Not published: it will go out restricted and unlicensed until it is polished
(spec D85). Claude Code on macOS and Linux only.

## Use

```bash
agent-pane follow                      # the session this folder launched, newest; says it guessed
agent-pane follow --session 56a1c0de   # one session, by id or a unique prefix
agent-pane follow --label auth-work    # the view line's name for it
agent-pane follow --plain              # plain words everywhere
```

```text
dd2dec1b -Users-me-project · ⚠ no hooks · 0 running · 17 finished   ←→ pane  ⏎ open  esc back
  o workflow-synthesis #2  ■ done  148.9k  cache 94%  — reported
  o circumvention-forecaster  ■ done  165.9k  cache 95%  — reported
  o docs-validator  ■ done  ~79.5k  cache 79%  — reported
```

It reads the session's transcripts and draws in the terminal's alternate screen; `q` or ctrl-c
gives the terminal back. Panes are rows or tiles by how many fit. A pane's size follows its width
and height, never what it says. `~` marks a total known to be short, `—` a value nothing could
have recorded, and `reported` that a count is the agent's own claim. Stdin and stdout must both be a
terminal. With more than one notice, the view line's notice slot turns every four seconds and says
which it shows, `(2/3)`. `no hooks` means `BLOCKED` and the session's end can't show until
`agent-pane hooks install` (not built yet). With no `--session`, it binds to the newest session launched from this folder, which is
wrong under worktrees and with two sessions in one folder, so the view line says it guessed.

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
