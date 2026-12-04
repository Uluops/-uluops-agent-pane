# Negative fixtures

Documents that must be refused, kept as files (checklist P1). Each is a valid fixture with exactly one
change, and `test/negative-fixtures.test.ts` checks both: that the change is the only difference from its
base, and that the named rules, and only those, refuse it. A file added here without an entry in that test fails it.

| File | Base | The one change | Refused by |
|---|---|---|---|
| `theme-url.theme.json` | `socrates.theme.json` | `theme_id` is `https://example.com/socrates` | `schema` (pattern) and `data-only` |
| `theme-control-in-value.theme.json` | `socrates.theme.json` | `display.title` holds U+0007 (BEL) | `data-only` |
| `theme-control-in-key.theme.json` | `socrates.theme.json` | the `voice.labels` key `findings` holds U+001B (ESC) | `schema` (unknown key) and `data-only` |
| `theme-status-word-blocked.theme.json` | `socrates.theme.json` | `status_words.working` is `BLOCKED` | `status word` and `fence` |
| `event-unknown-top-level-key.event.json` | first line of `fleet-run.events.jsonl` | a top-level `planted: true` | the event 0.3 schema (`additionalProperties`) |

The control bytes are written as `\u0007` and `\u001b` escapes, so the files hold no raw control
characters. The same plants also run, built in code, in `test/cli.test.ts` (from `validate_0_3.py`'s
control) and `test/schemas.test.ts`.
