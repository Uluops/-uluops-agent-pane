// One spool line from a hook's payload (spec §5.3, U17): the allow-list both writers share. A settings hook
// appends it to `spool.jsonl` (`spool.ts`); the in-session pane writes it to `spool-r3.jsonl` (main spec §11.1,
// R3-5; D317, D318). Pure, with no Node in it, so `build:plugin` copies it and the two writers cannot disagree.
import { cells } from '@uluops/agent-pane-theme/width';
import { SESSION_ID } from './ids.js';
import { clean } from './sanitize.js';

/** The two hooks (D63). Anything else a payload names is not ours to keep. */
export const HOOK_EVENTS: readonly string[] = ['PermissionRequest', 'SessionEnd'];
/** Names cut here, which is what keeps a spool line short enough for `O_APPEND` to keep whole (D79). */
export const NAME_CELLS = 128;
/** And here, in UTF-8: zero-cell characters (combining marks) cost bytes but no cells. */
export const NAME_BYTES = 512;

/** event-0.3's cap on a block's subject, and the most of a tool name any comparison reads. */
export const SUBJECT_CAP = 120;

/**
 * A tool's name as it is compared. The pane's own spool holds it cut at `SUBJECT_CAP`, a settings hook's at
 * `NAME_CELLS`, and a transcript whole, so two of them are the same tool when these are equal, never the names
 * themselves: a name of 121 characters or more read as two tools, and `BLOCKED` stood after a Yes (run #60).
 */
export const toolKey = (tool: string): string => clean(tool, SUBJECT_CAP);

const ENCODER = new TextEncoder();

/**
 * Cut by cells and by bytes, whole characters only, in one pass. A combining mark is zero cells, so
 * cells alone bound nothing: 3M marks made a 6 MB line, and the old loop re-measured the whole kept
 * text per character (quadratic: 20k marks took 4.3 s). Cells add per code point (`cells` is a sum),
 * so each is measured once, and the loop stops at whichever limit comes first.
 */
function cut(text: string, limit: number): string {
  let kept = '';
  let used = 0;
  let bytes = 0;
  for (const char of text) {
    const size = ENCODER.encode(char).length;
    used += cells(char);
    bytes += size;
    if (used > limit || bytes > NAME_BYTES) break;
    kept += char;
  }
  return kept;
}

function name(value: unknown): string | undefined {
  return typeof value === 'string' ? cut(value, NAME_CELLS) : undefined;
}

/**
 * The allow-list (§5.3): the hook's name, the ids, `tool_name`, `agent_type`, `SessionEnd`'s `reason`,
 * and the time it arrived. No content, no paths, no prompts. Undefined for a payload that isn't one
 * of the two hooks or names no valid session, so nothing is written for it.
 */
export function spoolRecord(payload: unknown, tRecvMs: number): string | undefined {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return undefined;
  const p = payload as Record<string, unknown>;
  const event = p['hook_event_name'];
  const session = p['session_id'];
  if (typeof event !== 'string' || !HOOK_EVENTS.includes(event)) return undefined;
  if (typeof session !== 'string' || !SESSION_ID.test(session)) return undefined;
  const kept: Record<string, string> = { session_id: session };
  // An agent id that fails the pattern names no agent file, so it is dropped, not cut.
  if (typeof p['agent_id'] === 'string' && SESSION_ID.test(p['agent_id'])) kept['agent_id'] = p['agent_id'];
  for (const key of ['tool_name', 'agent_type', ...(event === 'SessionEnd' ? ['reason'] : [])]) {
    const value = name(p[key]);
    if (value !== undefined) kept[key] = value;
  }
  return `${JSON.stringify({ event, t_recv: tRecvMs / 1000, payload: kept })}\n`;
}

