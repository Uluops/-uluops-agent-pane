// Stage 2: facts from events (spec §5.4). No clock and no interpretation: "working" is never said
// here. Times are running maxima, or kept in time order, so `derive` can compare them and which
// source arrived first decides nothing. Pure from outside: what it's given is never changed.
//
// `fold` is `foldAll` of one event. A run is folded in batches because the only cost that grows with
// the whole session is `seen`, and a batch copies it once: the prototype copied and scanned it per
// event, which is what made its fold super-linear (MS-6).
import type { Doc } from './gate.js';
import { count, FILE_TOOLS, HANDBACK, type PaneEvent } from './normalize.js';

/** Tools known to have no side effects of their own, so any other tool counts as `other`. */
const QUIET: ReadonlySet<string> = new Set([
  ...Object.keys(FILE_TOOLS),
  'Agent',
  HANDBACK,
  'TodoWrite',
  'ToolSearch',
  'Skill',
  'AskUserQuestion',
  'WebFetch',
  'WebSearch',
]);
const TOKEN_KEYS = ['input', 'cached_input', 'cache_creation', 'cache_read', 'output', 'thinking'] as const;

type TokenKey = (typeof TOKEN_KEYS)[number];

export type TokenFacts = Readonly<Record<TokenKey, number>> & { readonly accuracy: 'exact' | 'estimated' };

export interface FileFact {
  readonly path: string;
  readonly ops: readonly string[];
}

export interface ToolFacts {
  readonly open: ReadonlyMap<string, { readonly tool: string; readonly t: number }>;
  readonly count: number;
  readonly bash: number;
  readonly mcp: number;
  readonly other: number;
}

export interface BlockFact {
  readonly subject: unknown;
  readonly t: number;
}

export interface ReportFact {
  readonly ready: true;
  readonly ref: string;
  readonly bytes: number;
  readonly store: string;
  readonly sha256_prefix: string;
  readonly findings: unknown;
  /** The block listed more than its kept findings (D79, D142). */
  readonly cut: boolean;
  readonly verdict_summary: unknown;
}

export interface FindingFact {
  readonly severity: unknown;
  readonly title: string;
}

export interface Life {
  readonly born_t: number | null;
  readonly last_t: number | null;
  /** The last tool start or start. A handback isn't activity, and nor is a block (D123). */
  readonly act_t: number | null;
  /** The last request, whatever it did: a retry that answers in text starts no tool. */
  readonly request_t: number | null;
  readonly start_t: number | null;
  /** The last stop a line or the session said. */
  readonly done_t: number | null;
  /** The last stop that was an interrupt, so a pane can say what ended the agent (D127). */
  readonly interrupt_t: number | null;
  /** Set when reading, by `atEnd`: the session's end, where that is what stopped the agent. */
  readonly end_t: number | null;
  /** The last stop only a `meta.json` flag said, kept apart because it's weaker. */
  readonly flag_t: number | null;
  readonly error_t: number | null;
  /** Each new request, in time order: a sign a prompt is over. Tool calls aren't one. */
  readonly ticks: readonly number[];
  /** Each result a person answered, in time order. */
  readonly answers: readonly number[];
}

export interface AgentFacts {
  readonly id: string;
  readonly identity: Doc;
  readonly tokens: TokenFacts;
  readonly files: readonly FileFact[];
  readonly findings: readonly FindingFact[];
  readonly report: ReportFact | null;
  readonly tools: ToolFacts;
  readonly latest: string | null;
  readonly error_kind: string | null;
  readonly blocks: ReadonlyMap<string, BlockFact>;
  readonly life: Life;
}

export interface Facts {
  readonly seen: ReadonlySet<string>;
  readonly instances: ReadonlyMap<string, AgentFacts>;
  readonly ended: { readonly t: number; readonly reason: string } | null;
  /** Events that failed here, per agent: a short total, which `health` turns into `~` (D81). */
  readonly skipped: ReadonlyMap<string, number>;
}

export const NO_FACTS: Facts = { seen: new Set(), instances: new Map(), ended: null, skipped: new Map() };

function newAgent(id: string): AgentFacts {
  return {
    id,
    identity: { name: '?' },
    tokens: { input: 0, cached_input: 0, cache_creation: 0, cache_read: 0, output: 0, thinking: 0, accuracy: 'exact' },
    files: [],
    findings: [],
    report: null,
    tools: { open: new Map(), count: 0, bash: 0, mcp: 0, other: 0 },
    latest: null,
    error_kind: null,
    blocks: new Map(),
    life: {
      born_t: null,
      last_t: null,
      act_t: null,
      request_t: null,
      start_t: null,
      done_t: null,
      interrupt_t: null,
      end_t: null,
      flag_t: null,
      error_t: null,
      ticks: [],
      answers: [],
    },
  };
}

function spawnedFacts(agent: AgentFacts, data: Doc): AgentFacts {
  // Merge, never reset: a later start with no label (a wake) can't erase what an earlier one carried.
  // `unknown` is the placeholder for no name, so it only fills a name that isn't set yet.
  const { name, ...rest } = data['agent'] as Doc;
  const known = agent.identity['name'] !== '?';
  const task = Object.hasOwn(data, 'task_summary') ? { task_summary: data['task_summary'] } : {};
  return {
    ...agent,
    identity: { ...agent.identity, ...rest, ...(name === 'unknown' && known ? {} : { name }), ...task },
  };
}

function tokenFacts(agent: AgentFacts, data: Doc): AgentFacts {
  const sum = (key: TokenKey) => agent.tokens[key] + count(data[key]);
  const added = Object.fromEntries(TOKEN_KEYS.map((key) => [key, sum(key)])) as Record<TokenKey, number>;
  // The canary's word on the run so far, not a latch: it clears when output falls (§5.5).
  return { ...agent, tokens: { ...added, accuracy: data['accuracy'] as TokenFacts['accuracy'] } };
}

function fileFacts(agent: AgentFacts, data: Doc): AgentFacts {
  const path = data['path'] as string;
  const op = data['op'] as string;
  const old = agent.files.find((file) => file.path === path);
  const rows = agent.files.filter((file) => file.path !== path);
  const tool = (agent.latest ?? '').split(' ')[0] || op;
  return {
    ...agent,
    files: [{ path, ops: [...(old?.ops ?? []), op] }, ...rows],
    latest: `${tool} ${path}`,
  };
}

function toolFacts(agent: AgentFacts, data: Doc, t: number): AgentFacts {
  const { tools } = agent;
  const call = data['call_id'] as string;
  const open = new Map(tools.open);
  if (data['phase'] !== 'start') {
    open.delete(call);
    return { ...agent, tools: { ...tools, open } };
  }
  const tool = data['tool'] as string;
  const bash = tool.toLowerCase() === 'bash';
  const mcp = tool.startsWith('mcp__');
  const other = !bash && !mcp && !QUIET.has(tool);
  return {
    ...agent,
    // The hand-back is the agent stopping, not something it did, so the latest action stays put (D133).
    latest: tool === HANDBACK ? agent.latest : tool,
    tools: {
      open: open.set(call, { tool, t }),
      count: tools.count + 1,
      bash: tools.bash + (bash ? 1 : 0),
      mcp: tools.mcp + (mcp ? 1 : 0),
      other: tools.other + (other ? 1 : 0),
    },
  };
}

function reportFacts(agent: AgentFacts, data: Doc): AgentFacts {
  const items = (data['items'] ?? []) as readonly Doc[];
  // A later report replaces the earlier one, findings and all.
  return {
    ...agent,
    findings: items.map((item) => ({ severity: item['severity'], title: item['title'] as string })),
    report: {
      ready: true,
      ref: data['report_id'] as string,
      bytes: data['bytes'] as number,
      store: data['store'] as string,
      sha256_prefix: (data['sha256'] as string).slice(0, 8),
      findings: data['findings'],
      cut: data['items_cut'] === true,
      verdict_summary: data['verdict_summary'],
    },
  };
}

function applied(agent: AgentFacts, event: PaneEvent): AgentFacts {
  const { data, t_ms: t } = event;
  switch (event.type) {
    case 'agent_spawned':
      return spawnedFacts(agent, data);
    case 'token_delta':
      return tokenFacts(agent, data);
    case 'file_touched':
      return fileFacts(agent, data);
    case 'tool_call':
      return toolFacts(agent, data, t);
    case 'blocked':
      return {
        ...agent,
        blocks: new Map(agent.blocks).set(data['block_id'] as string, { subject: data['subject'], t }),
      };
    case 'agent_error':
      // The latest kind rides into the full header's lead slot on `error` (D107).
      return { ...agent, error_kind: data['kind'] as string };
    case 'report_ready':
      return reportFacts(agent, data);
    default:
      return agent;
  }
}

function high(held: number | null, t: number): number {
  return held === null ? t : Math.max(held, t);
}

/** In time order, whichever arrived first, so replays give the same facts and not just the same set. */
export function inOrder(times: readonly number[], t: number): readonly number[] {
  let at = times.length;
  while (at > 0 && (times[at - 1] as number) > t) at -= 1;
  return [...times.slice(0, at), t, ...times.slice(at)];
}

function lived(life: Life, event: PaneEvent): Life {
  const { type, data, t_ms: t } = event;
  // A block isn't activity: its stamp is taken by an async hook, and can land after the agent's last
  // line. A real wake needs no help, because a call's own line comes before its prompt (D123).
  const started = type === 'agent_spawned' || (type === 'tool_call' && data['phase'] === 'start');
  const acts = started && data['tool'] !== HANDBACK;
  // Any sign the agent has moved on, for a block with no answer on record. Tool calls don't count, at
  // either end: a parallel call's result lands during the prompt, and its tool_use line can too (P0b).
  // Only a new request means the prompt is over. From 2.1.311 a repeat line of one message emits no
  // delta (0 of 16,135); 2.1.280 and 281 wrote partial output on later lines, so there one can end a
  // block early (§5.2.2).
  const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';
  const answered = type === 'tool_call' && data['answered'] === true;
  const flag = type === 'agent_done' && event.source?.inferred === true;
  const direct = type === 'agent_done' && !flag;
  return {
    born_t: life.born_t === null ? t : Math.min(life.born_t, t),
    last_t: high(life.last_t, t),
    act_t: acts ? high(life.act_t, t) : life.act_t,
    request_t: type === 'token_delta' ? high(life.request_t, t) : life.request_t,
    start_t: type === 'agent_spawned' ? high(life.start_t, t) : life.start_t,
    done_t: direct ? high(life.done_t, t) : life.done_t,
    interrupt_t: direct && data['interrupted'] === true ? high(life.interrupt_t, t) : life.interrupt_t,
    end_t: life.end_t,
    flag_t: flag ? high(life.flag_t, t) : life.flag_t,
    error_t: type === 'agent_error' ? high(life.error_t, t) : life.error_t,
    ticks: moved ? inOrder(life.ticks, t) : life.ticks,
    answers: answered ? inOrder(life.answers, t) : life.answers,
  };
}

export function foldAll(facts: Facts, events: readonly PaneEvent[]): Facts {
  const seen = new Set(facts.seen);
  const instances = new Map(facts.instances);
  const skipped = new Map(facts.skipped);
  let { ended } = facts;
  for (const event of events) {
    if (seen.has(event.event_id)) continue;
    seen.add(event.event_id); // First, so a failed event that comes again counts once.
    const { t_ms: t, agent_instance_id: id } = event;
    if (event.type === 'session_ended') {
      if (ended === null || t >= ended.t) ended = { t, reason: event.data['reason'] as string };
      continue;
    }
    const agent = instances.get(id) ?? newAgent(id);
    try {
      instances.set(id, { ...applied(agent, event), life: lived(agent.life, event) });
    } catch {
      skipped.set(id, (skipped.get(id) ?? 0) + 1); // Never fatal, so one bad event can't stop a restart.
    }
  }
  return { seen, instances, ended, skipped };
}

export function fold(facts: Facts, event: PaneEvent): Facts {
  return foldAll(facts, [event]);
}
