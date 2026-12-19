# Negative fixtures

Documents that must be refused, kept as files (checklist P1). Each is a valid fixture with exactly one
change, and `test/negative-fixtures.test.ts` checks both: that the change is the only difference from its
base, and that the schema refuses it. A file added here without an entry in that test fails it. The theme
fixtures moved to `@uluops/agent-pane-theme` with the validator (D336).

| File | Base | The one change | Refused by |
|---|---|---|---|
| `event-unknown-top-level-key.event.json` | first line of `fleet-run.events.jsonl` | a top-level `planted: true` | the event 0.3 schema (`additionalProperties`) |

Control-byte plants in themes run, built in code, in `test/cli.test.ts` (from `validate_0_3.py`'s control).
