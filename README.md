# @uluops/agent-pane

A pane per subagent of a Claude Code session, in the terminal: who it is, its status, tokens, what
it has read and written, and what it is doing now.

**Status: early build, the walking skeleton.** `agent-pane follow` draws one session's subagents as
rows, tiles, cards and larger panes, by how many fit, in one plain design for every agent, with only the state coloured. Not yet: themes, the hooks
that add `BLOCKED` and the session's end, `--host-surface`, and the `init`, `validate`, `preview` and
`hooks` commands. Not published: it will go out restricted and unlicensed until it is polished
(spec D85). Claude Code on macOS and Linux only.

## Use

```bash
agent-pane follow                      # the session this folder launched, newest; says it guessed
agent-pane follow --session 56a1c0de   # one session, by id or a unique prefix
agent-pane follow --label auth-work    # the view line's name for it
agent-pane follow --plain              # plain words everywhere
NO_COLOR=1 agent-pane follow           # no colour at all
```

| Key | Does |
|---|---|
| `→` `←` | move the cursor over the panes drawn; in an open pane, go to the next agent, off-screen ones too |
| `⏎` | open the cursor's pane at the full width, the others as rows below it |
| `esc` | back to the grid |
| `↑` `↓`, `PgUp` `PgDn` or space | scroll an open pane; `↓ 12 more` on its bottom edge says what is below |
| `q`, ctrl-c | quit |

```text
dd2dec1b -Users-me-project · no hooks · 0 running · 17 finished   q quit
  o workflow-synthesis #2  ■ done  148.9k  cache 94%  — reported
  o circumvention-forecaster  ■ done  165.9k  cache 95%  — reported
  o docs-validator  ■ done  ~79.5k  cache 79%  — reported
```

It reads the session's transcripts and draws in the terminal's alternate screen; `q` or ctrl-c
gives the terminal back. The state is the one coloured thing, from a fixed table, so it reads the same
on every pane: at 16, 256 or truecolor by what `TERM` and `COLORTERM` say, and none with `NO_COLOR` or
`TERM=dumb`. Panes are rows or tiles by how many fit. A pane's size follows its width
and height, never what it says. `~` marks a total known to be short, `—` a value that isn't known: not
read yet (`— reported` until the agent's report is) or nothing could record it (a wait, with no hooks).
`reported` says a count is the agent's own claim, read from its report's last JSON block once it stops; `500+` is a report cut at 500. Opening a stopped agent's pane shows its report; a stalled agent with no stop shows its last text, labelled `read with no stop`. `◷ in tool 3m` is a tool call open that long: with
no hooks a long build and an agent waiting on a prompt look alike. `■ done` is a clean stop;
`■ interrupted` and `■ session ended` say how one wasn't. Stdin and stdout must both be a
terminal. `⚠` on the view line is something to look at; with more than one,
the slot turns every four seconds and says which it shows, `(2/3)`. `no hooks`, without `⚠`, is
information: `BLOCKED` and the session's end can't show until `agent-pane hooks install` (not built
yet). It exits 0, 2 on a refusal or a usage error, 1 on an internal failure, which it prints, and
128+n on signal n. With no `--session`, it binds to the newest session launched from this folder, which is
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
