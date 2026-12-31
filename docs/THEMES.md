# Themes

The theme format, what the pane draws of it, and what `agent-pane validate` checks. The README's
[Themes](../README.md#themes) has the short of it.

## The format

The theme format, 0.3, is a draft until the public release: a later 0.x may change it, and a theme written now may then
need an edit. `validate` says so if one stops loading.

A theme gives one agent its own title, epigraph, status words for `working` and `done`, captions,
and a one-cell glyph. It can't move or hide a fact, or change a state: `BLOCKED`, `STALLED` and
`ERROR` are the pane's, not the theme's. Its emblem (6 × 6 over its `legend`) is drawn in the window
of the agent's body in the sprite, at cards, `standard` and the open pane; the glyph stands in for the
sprite in rows and grid tiles.

Of its colours, the open pane draws its ground, ink and muted, and its accent colours a selected
border, the title, the glyph where it is drawn, and the accent cells of the emblem or icon. A colour
gives `truecolor` and `ansi16`; `ansi256` can be left out, and is then derived from the hex.

### The fields

A theme file is one JSON object with these keys and no others; any other key fails `schema`. The shape is the theme
package's schema, `@uluops/agent-pane-theme/schemas/theme-0.3.schema.json`. Lengths count characters (code points);
the pane cuts what it draws by terminal cells, so a wide title clips sooner.

| Field | Needed | What it sets |
|---|---|---|
| `spec` | yes | always `"agent-pane-theme/0.3"` |
| `theme_id` | yes | the theme's name: lower-case letters, digits, `.`, `_` and `-`, starting with a letter or digit, at most 64 |
| `theme_version` | yes | its version, three numbers such as `0.1.0` |
| `agent.name` or `agent.profile` | one, never both | what it binds to: one agent by the name Claude Code reports (`my-reviewer`, `Explore`, `plugin:agent`), or every agent of a profile (`socrates`), as under Shipped themes and profiles below |
| `display.title` | yes | the pane's title, up to 32 |
| `display.epigraph` | no | the line under the title, up to 60 |
| `voice.labels.file_ledger`, `.findings`, `.counters`, `.report` | no | captions in place of `FILES`, `FINDINGS`, `ACTIVITY` and `REPORT`, up to 20 each. The token meter takes none |
| `voice.closing` | no | the line under the report, up to 120 |
| `status_words.working`, `status_words.done` | no | the state word while it works and once it is done, up to 24 each; one left out keeps the pane's own |
| `palette.ground`, `.ink`, `.accent`, `.alert`, `.muted` | yes, all five | each a colour: `truecolor` (`#rrggbb`) and `ansi16` (`black` … `white`, or a `bright_` one), with `ansi256` (0 to 255) optional. `alert` is drawn only in the sprite's error mood |
| `sprite.glyph` | yes | the one-cell stand-in: a letter or an ASCII mark other than `~`, never a digit |
| `sprite.legend` | yes | one-character keys, each mapped to `ink`, `accent`, `muted` or `transparent`; at least two, one of them `transparent` |
| `sprite.emblem` | yes | 6 rows of 6 legend characters |
| `sprite.icon` | no | 24 rows of 24 legend characters (see The icon, below) |

The drawn text (title, epigraph, captions, closing and status words) also passes the word fence, below.
A whole theme, which `agent-pane validate` accepts:

```json
{
  "spec": "agent-pane-theme/0.3",
  "theme_id": "my-reviewer",
  "theme_version": "0.1.0",
  "agent": { "name": "my-reviewer" },
  "display": { "title": "Reviewer", "epigraph": "Read it as the next person will." },
  "voice": {
    "labels": { "file_ledger": "PAGES", "findings": "NOTES", "counters": "EFFORT", "report": "THE REVIEW" },
    "closing": "Leave it clearer than you found it."
  },
  "status_words": { "working": "reviewing", "done": "reviewed" },
  "palette": {
    "ground": { "truecolor": "#1c1c1c", "ansi256": 234, "ansi16": "black" },
    "ink":    { "truecolor": "#e4e4e4", "ansi256": 254, "ansi16": "white" },
    "accent": { "truecolor": "#5fafd7", "ansi256": 74,  "ansi16": "cyan" },
    "alert":  { "truecolor": "#d75f5f", "ansi256": 167, "ansi16": "red" },
    "muted":  { "truecolor": "#8a8a8a", "ansi16": "bright_black" }
  },
  "sprite": {
    "glyph": "r",
    "legend": { "#": "ink", "a": "accent", ".": "transparent" },
    "emblem": ["..##..", ".#aa#.", "#a..a#", "#a..a#", ".#aa#.", "..##.."]
  }
}
```

**The icon.** A theme may also carry an `icon`, drawn in place of the body and emblem. It is 24 rows
of 24 characters through the same `legend` as the emblem, which maps one character to each role:

```json
"legend": { ".": "transparent", "a": "accent", "i": "ink", "m": "muted" },
"icon": [
  "........................",
  "........aaaaaaaa........",
  "......aaiiiiiiiiaa......",
  "… 24 rows of 24 …"
]
```

Those four are the only roles: there is no second accent, and `alert` belongs to the error state. The
sprite studio draws icons with more, and folds them before a theme carries one (a second accent
becomes accent, a ground becomes transparent). Where it is drawn:

| Where | Icon |
|---|---|
| rows, grid tiles | the glyph, as without one |
| cards, `standard`, a grid's focus panes | reduced to 12 × 12 (6 rows of half-blocks): each 2 × 2 block takes its most common colour, a tie going to a colour over empty, then muted over ink over accent |
| the open pane, 64 columns or wider inside | whole, 24 × 24 (12 rows) |
| the open pane, narrower | the 12 × 12 |

The icon keeps its colours whatever the agent's state, which the state cell says. Where the accent is
dropped on the terminal (below), it draws as ink, so an icon's accent and ink cells draw alike there;
`agent-pane validate` says so for a theme whose icon paints both. No shipped theme carries an icon yet.

Put a `*.theme.json` directly in `~/.uluops/panes/` and bind it to the name Claude Code reports for
the agent. An unthemed pane shows that name as its title. A themed one is titled by the theme's
`display.title` when it has one, and its `standard` and open panes show the reported name too, the open
pane while there is room:

```json
"agent": { "name": "my-reviewer" }
```

```bash
agent-pane init theme my-reviewer      # a starter for the agent my-reviewer, which loads as written
agent-pane validate ~/.uluops/panes/my-reviewer.theme.json
                                       # every problem and every dropped field, a dropped accent
                                       # and a light ground; in a folder follow reads, what it
                                       # overrides and what overrides it; exits 0 when it loads,
                                       # dropped fields or not, 2 when not
agent-pane preview ~/.uluops/panes/my-reviewer.theme.json
                                       # one frame of a sample run drawn with it: the finished agent
                                       # open, the working one as a row under it; at the terminal's
                                       # own depth, plain when piped, and no keys offered, since
                                       # none works in a printed frame
```

`init` takes lower-case letters, digits, `_` and `-`, starting with a letter or digit, at most 64, since the name is both the theme's
and the agent's. The glyph is the name's first letter (`2fa-auditor` draws `f`), or the pane's own
`o` when the name has none. It writes the file 0600, makes the folder 0700 if it is missing, and never
overwrites; if the write fails, it removes the file it made. A file that isn't JSON gets one more line
from `validate`: empty, not UTF-8, or the parser's message.

The validator is its own package, `@uluops/agent-pane-theme`, which this one depends on and pins exactly;
it holds the theme schema, the colour maths, the width count, the hidden-character table and the pane's
reserved words, so the pane, the sprite studio and the registry run one copy. A global `agent-pane` keeps its copy
to itself, so add the package to your own project (`npm install @uluops/agent-pane-theme`; it is public) and import it from there:

```js
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { validateTheme } from '@uluops/agent-pane-theme';

const file = join(homedir(), '.uluops/panes/my-reviewer.theme.json'); // what `init theme my-reviewer` writes
const problems = validateTheme(JSON.parse(readFileSync(file, 'utf8')));
const loads = problems.every(({ rule }) => rule === 'fence'); // no problem but `fence` means it loads
for (const { rule, at, detail } of problems) console.log(rule, at, detail);
```

Each problem has a `rule` (`schema`, `legend`, `glyph`, `data-only`, `status word`, `legibility` or
`fence`), `at`, a JSON pointer into the file, and `detail`; a `fence` problem also has a `kind`
(`pane word`, `number` or `pane mark`). Both `at` and `detail` can carry the file's own
keys, so clean them before showing them to anyone else. The contrast helpers `validate` prints its summary
from (`contrast`, `FLOOR`, `DEPTHS`, `hexAt`, `xterm256`) are that package's `/colour` subpath; its
README lists every export.

Themes load once, when the dashboard or `follow` starts: restart it to see a change. A
file is skipped, and the view line names it with the reason, when it is a symlink, isn't yours, is
over 256 KiB, isn't JSON, nests more than 32 levels, or fails the validator: the schema, a glyph that isn't one letter or ASCII
mark other than `~` (never a digit, which beside a title reads as a count), a URL, or a control or
invisible character anywhere (one the pane would not draw as itself), a `working` or `done` word that
spells a state (`blocked`, `error`, `interrupted`, `in tool` and the like), or colours under the
contrast floor. At most 64 files are read. A themes folder that is there but can't be listed is said on the
view line too, and `validate` exits 2 for a file in it, since nothing there loads; a missing one says
nothing.

**Shipped themes and profiles.** The package's `themes/` holds 57 themes made in the sprite studio, 32
bound by profile (a family of agents: every `socrates-…`) and 25 by name, and loads under the same rules. Which UluOps agent belongs to which
profile and archetype comes from `profiles.json`, generated from the ADL corpus and committed, so an
agent named `socrates-analyst` takes the `socrates` profile's theme. A name is all the pane has, so your
own agent given a corpus agent's name takes that agent's profile too. `validate` prints the rung a theme
binds on, as information: `binds by name: scout (not in the shipped profiles: your own agent, or a
misspelled one)`, or `binds by profile: socrates (2 agents in the shipped profiles)`.

**The word fence.** Theme text sits where the pane draws facts, so a few things are kept out of it,
to stop a theme reading as a fact by accident: a number in a caption, the word `done` as a working
word, a mark such as `·` or `…` in a title. It drops the field, not the theme: the field draws as the
pane's own (no epigraph, the default caption, the pane's state word, no closing, the agent's name as
the title), the rest of the theme loads, and the view line says so as information, without `⚠`:
`theme field dropped: socrates.theme.json voice.labels.findings (pane word)`, or a count for several.
`validate` lists each under `loads`, with the word it matched, and still exits 0:

```
socrates.theme.json: loads
  fence: /voice/labels/findings "reported" is a pane word
  binds by profile: socrates (2 agents in the shipped profiles)
```

The last line says how the theme would bind, as information. Its forms: `binds by name: scout (not in
the shipped profiles: your own agent, or a misspelled one)`, `binds by name: docs-validator (in the
shipped profiles, archetype validator)`, `binds by profile: socrates (2 agents in the shipped
profiles)`, `binds by profile: mine (no agent in the shipped profiles carries it)`, and `binds to
nothing` for a theme with neither key.

**What the palette leaves undrawn.** Only the open pane stands on a theme's ground, so `ground`, `ink`
and `muted` draw there and nowhere else; every other pane, and every row, stands on the terminal's,
which is taken to be dark. So `validate` measures the accent against `#1e1e1e` at each depth, and names
the depths where it falls under 3.0:1, where it is dropped: off the open pane, a selected border draws
grey instead. On a dark theme's open pane the accent stands on the theme's own ground, which the
contrast floor already holds it to, so it is drawn there at every depth. A theme whose ground is light
(luminance over 0.4) is drawn on the terminal's background, its ground, ink and muted unused, and its
accent, where kept, still marks the cursor and everything else the accent marks. Neither is a problem: the theme loads and `validate` exits 0.

```
kuhn.theme.json: loads
  accent: dropped on the terminal at truecolor, ansi256 (2.85:1, 2.97:1; needs 3.0:1 on #1e1e1e)
  ground: light (luminance 0.87, over 0.4), so the pane is drawn in the terminal's own colours; ground, ink and muted not used
  binds by profile: kuhn (2 agents in the shipped profiles)
```

A sprite off the open pane's ground needs both colours of a half-block cell named, so its outline is a
fixed light ink, again assuming a dark terminal; on a light one the outline is faint. A dropped accent
draws as that ink, and where an emblem cell and the body would then share one colour in one cell, the
emblem's half alone is drawn, so its edge stays apart from the outline. At 16 colours a finished
agent's body draws in ink, not grey.

`#1e1e1e` is darker than most terminal themes' backgrounds, so an accent just over 3.0:1 can read
under it on yours; and the 16-colour ratio uses xterm's default sixteen, which terminal themes remap,
so at 16 colours the line can be wrong either way. At 16 colours the pane draws no grey: borders and labels
off the open pane take the terminal's own text colour, since some terminal themes (Solarized Dark among
them) map `bright_black`, the 16-colour grey, to their own background. For the same reason an open
pane draws its muted words in its `ink` at 16 colours, so a `muted.ansi16` of `bright_black`, as each
worked theme's is, is not read there.

- **Every drawn field** (the title, epigraph, captions, closing and status words) refuses a number in
  any script and the pane's marks (`·`, `—`, `…`, `›`, `~`, `#`, `+`, the state and severity glyphs,
  the band's marks). The glyph has its own rule above, which admits `#` and `+`.
- **The title, captions and status words** also refuse the words the pane draws as facts, whole words
  in any case, joined across spaces or hyphens: the state words, `working` and `done`, the default
  captions (`FINDINGS`, `REPORT`, …), the report's sources (`handback`, `final text`,
  `transcript tail`), and the count words (`reported`, `pending`, `ready`, `read`, `written`, …). The
  epigraph and closing are prose and are not checked for words.
- **A value equal to what the field draws without it passes**: `working: "working"`, a caption equal
  to its default, a title equal to the bound agent name (as `init` writes it).
- **What it is not:** a trust boundary. Look-alike letters from other scripts, synonyms (`ALL CLEAR`)
  and fullwidth letters pass it. The pane vouches for its own marks: the state cell, the rules, and
  the source in front of every verdict. A themed word or caption is the theme author's text.

When two of your files bind the same agent name, or the same profile, the first in name order wins,
so a prefix chooses: `10-socrates.theme.json` comes before `socrates.theme.json`. Use two digits, since
`10-` sorts before `9-`. The order is by character code after Unicode normalization, never your locale,
so `B` comes before `a` and a folder sorts the same on every machine. The other file still loads, and
the view line counts it, `1 theme overridden`, without `⚠`. Your own themes come before any other
source's, whichever key binds them: a profile theme of yours beats a shipped theme for one agent of
that profile.

A pane prints a definition's version only where agent-metrics is installed and its spawn record says
the file that ran is under `~/.claude/agents`. A repo's own agent, even one named like yours, prints
none. The model is read from the transcript, so an agent has one from its first real response: it is
what the API answered with (`message.model`), not the `model:` the definition or the `Agent` call
asked for. An agent whose only responses are Claude Code's own `<synthetic>` (API errors) shows none.
