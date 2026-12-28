// `agent-pane preview <file>` (D170): one frame of a canned run, painted with the file as the person's only
// theme, through the same `frame` as `follow`. The run is code, not a file, so preview reads nothing but
// the theme: two agents bound to the theme's own key, one working and one finished with findings.
import type { Viewport } from './compose.js';
import { DEFAULT_LAYOUT } from './default_layout.js';
import type { ViewHealth } from './project.js';
import { foldAll, NO_FACTS } from './fold.js';
import { frame } from './frame.js';
import type { PaneEvent } from './normalize.js';
import type { Theme } from './resolve.js';
import { depthOf, screenRows, type Depth } from './style.js';
import { ARCHETYPES } from './tty.js';

/** D170: the terminal's width, else this; always this many rows, so the open pane, the row heading, one
 *  row and the view line fit (D257). */
export const PREVIEW_COLS = 80;
export const PREVIEW_ROWS = 24;

const T0 = 1_800_000_000_000;
const SESSION = 'preview0';

/** Bound to whatever key the theme binds, so the frame shows the theme, not the archetype. */
function identity(theme: Theme): Record<string, string> {
  const profile = theme.agent?.profile;
  if (profile !== undefined) return { name: 'preview-agent', agent_type: 'analyst', profile };
  return { name: theme.agent?.name ?? 'preview-agent', agent_type: 'analyst' };
}

/** The canned agents' model and version. The model ages with the model generation (recorder spec §3.10). */
const MODEL = 'claude-opus-5-5';
const VERSION = '1.0.0';

export function cannedRun(theme: Theme): PaneEvent[] {
  let n = 0;
  const at = (dt: number, agent: string, type: string, data: Record<string, unknown>): PaneEvent => ({
    spec: 'agent-pane-event/0.3',
    event_id: `p${(n += 1)}`,
    t_ms: T0 + dt,
    session_id: SESSION,
    agent_instance_id: agent,
    type,
    data,
  });
  const agent = identity(theme);
  return [
    at(0, 'p_done', 'agent_spawned', { agent, task_summary: 'Review the session store' }),
    at(100, 'p_work', 'agent_spawned', { agent, task_summary: 'Trace the login flow' }),
    at(300, 'p_done', 'tool_call', { call_id: 'd1', tool: 'Read', phase: 'start' }),
    at(310, 'p_done', 'file_touched', { path: 'src/session/store.ts', op: 'read' }),
    at(500, 'p_done', 'tool_call', { call_id: 'd1', tool: 'Read', phase: 'end' }),
    at(600, 'p_work', 'tool_call', { call_id: 'w1', tool: 'Read', phase: 'start' }),
    at(610, 'p_work', 'file_touched', { path: 'src/auth/login.ts', op: 'read' }),
    at(800, 'p_work', 'tool_call', { call_id: 'w1', tool: 'Read', phase: 'end' }),
    at(900, 'p_done', 'token_delta', { input: 4200, cache_creation: 3100, cache_read: 0, output: 640, accuracy: 'exact', model: MODEL }),
    at(1000, 'p_work', 'token_delta', { input: 2100, cache_creation: 0, cache_read: 5200, output: 180, accuracy: 'exact', model: MODEL }),
    at(1200, 'p_work', 'tool_call', { call_id: 'w2', tool: 'Grep', phase: 'start' }),
    at(2500, 'p_done', 'agent_done', {}),
    at(2600, 'p_done', 'report_ready', {
      report_id: 'preview',
      bytes: 1200,
      sha256: '0'.repeat(64),
      store: 'transcript',
      locator: `${SESSION}/p_done`,
      source: 'handback',
      findings: 'known',
      items: [
        { title: 'Two writers share one session row', severity: 'high' },
        { title: 'The expiry check reads a stale clock', severity: 'medium' },
      ],
      verdict_summary: 'Give the row one writer.',
    }),
  ];
}

/** D170: colour and width are a terminal's only. A pipe gets plain text at 80, whatever the variables say. */
export function previewDepth(tty: boolean, env: Readonly<Record<string, string | undefined>>): Depth {
  return tty ? depthOf(env) : 'none';
}

/** A terminal with no size reports 0 columns (`docker exec -t`, an early `ssh -t`): that is unknown, not 0. */
export function previewCols(tty: boolean, columns: number | undefined): number {
  return tty && columns !== undefined && columns > 0 ? columns : PREVIEW_COLS;
}

/** The frame as the screen would show it: plain text at `none`, coloured at any other depth. */
export function previewRows(theme: Theme, cols: number, depth: Depth): readonly string[] {
  const events = cannedRun(theme);
  const facts = foldAll(NO_FACTS, events);
  const now = T0 + 3000;
  const viewport: Viewport = { cols, rows: PREVIEW_ROWS };
  // A version and a model on both agents, so a theme author sees row 1 cut as the live pane cuts it (D285).
  const health: ViewHealth = { tokens: true, hooks: true, skipped: new Map(), lostBlocks: new Map(), versions: new Map([['p_done', VERSION], ['p_work', VERSION]]) };
  // No key works in a printed frame, so the view line offers none (§7.5).
  const status = { session: SESSION, label: 'preview', replaying: false, notices: [], keys: false };
  const looks = { layout: DEFAULT_LAYOUT, themes: [{ source: 'user' as const, theme }], archetypes: ARCHETYPES };
  // D257: `p_done` opens on the theme's ground and `p_work` draws as a row on the terminal's background,
  // so one frame shows both places a theme draws.
  return screenRows(frame(facts, health, now, viewport, { selected: 'p_done' }, status, looks).canvas, depth);
}
