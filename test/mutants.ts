// The hand list (spec D96): each entry breaks one named guarantee, and `npm run test:mutants` must see the
// suite fail. A name from `pipeline-0.1/test_pipeline.py` keeps that name, so the census in
// `pipeline-0.1/differential/mutant_census.py` can show nothing was dropped. `equivalent` says why a mutant
// can't change behaviour; the runner fails if one of those dies.
export interface Mutant {
  readonly file: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly equivalent?: string;
}

const NORMALIZE = 'src/normalize.ts';
const ADAPTER = 'src/adapter_a.ts';
const CATCH_UP = 'src/catch_up.ts';
// R3-4: the in-session pane's view, and the key rule both front ends fold by.
const PANE_R3 = 'src/pane_r3.ts';
const PRESS = 'src/press.ts';
const BODY = 'src/body.ts';
const ASKS = 'src/asks.ts';
const SPOOL_RECORD = 'src/spool_record.ts';
// The marking `ingest` and `catch_up` share since run #47 (`marked`, `messageOf`, `isStart`).
const LINES = 'src/lines.ts';
const FOLD = 'src/fold.ts';
const SPREAD = 'src/spread.ts';
const DERIVE = 'src/derive.ts';
const SANITIZE = 'src/sanitize.ts';
const PROJECT = 'src/project.ts';
const RESOLVE = 'src/resolve.ts';
const ARRANGE = 'src/arrange.ts';
const VIEW_LINE = 'src/view_line.ts';
const CELLS = 'src/cells.ts';
const LAYOUT = 'src/apply_layout.ts';
const PAINT = 'src/paint.ts';
const REGIONS = 'src/regions.ts';
const OPEN_PANE = 'src/open_pane.ts';
const RECORDER = 'src/recorder.ts';
const COMPOSE = 'src/compose.ts';
const FRAME = 'src/frame.ts';
const WAVE = 'src/wave.ts';
const ROWS = 'src/dashboard_rows.ts';
const VIEW = 'src/dashboard_view.ts';
const DASH = 'src/dashboard.ts';
const COMMAND = 'src/command.ts';
// No CLI mutants: its tests spawn the built `dist/cli.js`, which the runner's copy doesn't mutate, so its
// must-die control refuses them. Spawned tests in `test/cli.test.ts` hold the CLI.
const TTY = 'src/tty.ts';
const PIPELINE = 'src/pipeline.ts';
const STYLE = 'src/style.ts';
const SPRITE = 'src/sprite.ts';
const INTERACT = 'src/interact.ts';
const FINDINGS = 'src/findings.ts';
const REPORT = 'src/report.ts';
const SPOOL = 'src/spool.ts';
const INSTALL = 'src/install.ts';
const RUN = 'src/install_run.ts';
const INGEST = 'src/ingest.ts';
const TAIL = 'src/tail.ts';
const WHOLE = 'src/whole.ts';
const BINDING = 'src/binding.ts';
const SESSIONS = 'src/sessions.ts';
const ANCESTRY = 'src/ancestry.ts';
const WORDS = 'src/words.ts';
const THEMES = 'src/themes.ts';
const INIT = 'src/init.ts';
const CHECK = 'src/check.ts';
// U20a-1: the shipped data (D326 to D328).
const ARCHETYPES_TS = 'src/archetypes.ts';
const STYLE_TS = 'src/style.ts';
const PREVIEW = 'src/preview.ts';
const VERSIONS = 'src/versions.ts';
const TABLE = 'src/table.ts';

export const MUTANTS: readonly Mutant[] = [
  {
    file: NORMALIZE,
    name: `line time ignored`,
    from: `const t = lineTime(line);
  const state`,
    to: `const t = 0;
  const state`,
  },
  {
    file: NORMALIZE,
    name: `bash parsed for paths`,
    from: `  const op = Object.hasOwn(FILE_TOOLS, tool) ? FILE_TOOLS[tool] : undefined;
  const input = isDoc(block['input']) ? block['input'] : {};
  const path = input[(Object.hasOwn(PATH_KEY, tool) ? PATH_KEY[tool] : undefined) ?? 'file_path'];`,
    to: `  const op = Object.hasOwn(FILE_TOOLS, tool) ? FILE_TOOLS[tool] : 'read';
  const input = isDoc(block['input']) ? block['input'] : {};
  const path = input[(Object.hasOwn(PATH_KEY, tool) ? PATH_KEY[tool] : undefined) ?? 'file_path'] ?? input['command'];`,
  },
  {
    file: NORMALIZE,
    name: `notebook edits unseen`,
    from: `  NotebookEdit: 'edit',
`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `glob pattern counted as a path`,
    from: `Glob: 'path'`,
    to: `Glob: 'pattern'`,
  },
  {
    file: NORMALIZE,
    name: `outside path loses a segment`,
    from: `path.split('/').slice(-2).join('/')`,
    to: `path.split('/').slice(-1).join('/')`,
  },
  {
    file: NORMALIZE,
    name: `any decision is an answer`,
    from: `ANSWERED_BY.includes(said['source']) ? { answered: true } : {}`,
    to: `Object.keys(said).length > 0 ? { answered: true } : {}`,
  },
  {
    file: NORMALIZE,
    name: `any user source is an answer`,
    from: `ANSWERED_BY.includes(said['source']) ? { answered: true } : {}`,
    to: `String(said['source'] ?? '').startsWith('user') ? { answered: true } : {}`,
  },
  {
    file: NORMALIZE,
    name: `a denial is no answer`,
    from: `['user_temporary', 'user_reject']`,
    to: `['user_temporary']`,
  },
  {
    file: NORMALIZE,
    name: `wake shares an id`,
    from: `\`start:\${uuid}\${`,
    to: `\`start:\${agent}\${`,
  },
  {
    file: NORMALIZE,
    name: `a late name keeps the first id`,
    from: `record.joined?.late === true ? ':named' : ''`,
    to: `''`,
  },
  {
    file: NORMALIZE,
    name: `token_delta names its request`,
    from: `const data = { ...gain, accuracy, ...spanOf(state.starts.get(id), to),`,
    to: `const data = { request_id: id, ...gain, accuracy, ...spanOf(state.starts.get(id), to),`,
  },
  {
    file: NORMALIZE,
    name: `file_touched names its call`,
    from: `data: { path: relative(path, cwd), op }`,
    to: `data: { path: relative(path, cwd), op, call_id: call }`,
  },
  {
    file: NORMALIZE,
    name: `blocked gives a reason`,
    from: `{ block_id: block, subject: toolKey(`,
    to: `{ block_id: block, reason: 'permission', subject: toolKey(`,
  },
  {
    file: NORMALIZE,
    name: `events name an adapter`,
    from: `{ source: { inferred } }`,
    to: `{ source: { inferred, adapter: 'x' } }`,
  },
  {
    file: NORMALIZE,
    name: `a context reading comes back`,
    from: `return { state: next, made: [{ type: 'token_delta',`,
    to: `return { state: next, made: [{ type: 'context_usage', agent, key: \`ctx:\${String(line['uuid'])}\`, data: {}, t }, { type: 'token_delta',`,
  },
  {
    file: NORMALIZE,
    name: `session end says nothing`,
    from: `if (record.event === 'SessionEnd') {`,
    to: `if (false) {`,
  },
  {
    file: NORMALIZE,
    name: `api error line unmapped`,
    from: `if (flagged !== true || typeof error !== 'string' || error === '') return [];`,
    to: `return [];`,
  },
  {
    file: NORMALIZE,
    name: `identity not joined`,
    from: `const { agent, task_summary: summary } = record.joined ?? {};`,
    to: `const { agent, task_summary: summary } = {} as { agent?: unknown; task_summary?: unknown };`,
  },
  {
    file: NORMALIZE,
    name: `version enters the event`,
    from: `const { version: _version, ...label } = (agent ?? {}) as Doc;`,
    to: `const label = (agent ?? {}) as Doc;`,
  },
  {
    file: NORMALIZE,
    name: `name overruns its cap`,
    from: `name: clean(name, 128)`,
    to: `name`,
  },
  {
    file: NORMALIZE,
    name: `inference unmarked`,
    from: `      ...(inferred === true ? { source: { inferred } } : {}),
`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `deltas sum every line`,
    from: `const seen = high ?? { input: 0, cache_creation: 0, cache_read: 0, output: 0, thinking: 0 };`,
    to: `const seen = { input: 0, cache_creation: 0, cache_read: 0, output: 0, thinking: 0 };`,
  },
  {
    file: NORMALIZE,
    name: `a lower line takes tokens back`,
    from: `state.usage.set(id, {
            input: Math.max(now.input, seen.input),
            cache_creation: Math.max(now.cache_creation, seen.cache_creation),
            cache_read: Math.max(now.cache_read, seen.cache_read),
            output: Math.max(now.output, seen.output),
            thinking: Math.max(now.thinking, seen.thinking),
          })`,
    to: `state.usage.set(id, now)`,
  },
  {
    file: NORMALIZE,
    name: `canary never reaches the event`,
    from: `const accuracy = looksCumulative(run) ? 'estimated' : 'exact';`,
    to: `const accuracy = 'exact';`,
  },
  {
    file: NORMALIZE,
    name: `canary always quiet`,
    from: `return run.count >= CANARY_RUN && run.rising;`,
    to: `return false;`,
  },
  {
    file: NORMALIZE,
    name: `events skip the string contract`,
    from: `return cleanAll(event);`,
    to: `return event;`,
  },
  {
    file: NORMALIZE,
    name: `ids use a counter`,
    from: `event_id: \`\${session.slice(0, 8)}:\${agent}:\${key}\`,`,
    to: `event_id: \`\${session.slice(0, 8)}:\${carry.size}:\${key}\`,`,
  },
  {
    file: NORMALIZE,
    name: `adapter leaks the input`,
    from: `data: { call_id: call, tool, phase: 'start' }`,
    to: `data: { call_id: call, tool, phase: 'start', command: String(block['input']) }`,
  },
  {
    file: NORMALIZE,
    name: `reason overruns its cap`,
    from: `clean(said(payload['reason'], 'unknown'), 60)`,
    to: `said(payload['reason'], 'unknown')`,
  },
  {
    file: NORMALIZE,
    name: `a first line is no start`,
    from: `return [{ type: 'agent_spawned', agent, key, data: spawned(record), t }];`,
    to: `return [];`,
  },
  {
    file: NORMALIZE,
    name: `a tool result is a start`,
    from: `  if (results.length > 0) return made;
`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `handback result ends nothing`,
    from: `if (state.handbacks.has(call)) made.push(`,
    to: `if (false) made.push(`,
  },
  {
    file: NORMALIZE,
    name: `any result ends the agent`,
    from: `if (state.handbacks.has(call)) made.push(`,
    to: `if (true) made.push(`,
  },
  {
    file: NORMALIZE,
    name: `handback call not remembered`,
    from: `next = { ...next, handbacks: next.handbacks.set(block['id'] as string, true) };`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `a persistent map's leaf is set in place, not copied (642a7df1)`,
    from: `copy[at] = new Map(copy[at] as ReadonlyMap<string, V> | undefined).set(id, value);`,
    to: `copy[at] = ((copy[at] as Map<string, V> | undefined) ?? new Map<string, V>()).set(id, value);`,
  },
  {
    file: NORMALIZE,
    name: `a persistent map's branch is set in place, not copied (642a7df1)`,
    from: `branch === undefined ? new Array<Slot<V>>(FANOUT).fill(undefined) : branch.slice();`,
    to: `branch === undefined ? new Array<Slot<V>>(FANOUT).fill(undefined) : (branch as Slot<V>[]);`,
  },
  {
    file: NORMALIZE,
    name: `every id hashes to one bucket, so a leaf is the whole map (642a7df1)`,
    from: `  return h >>> 0;
}

function put`,
    to: `  return 0;
}

function put`,
  },
  {
    file: NORMALIZE,
    name: `a persistent map reads only the first level (642a7df1)`,
    from: `level < LEVELS && here !== undefined`,
    to: `level < 1 && here !== undefined`,
  },
  {
    file: COMPOSE,
    name: `compose draws a canvas character without cleaning it (1bc93aaa)`,
    from: `for (const char of clean(text, row.length)) {`,
    to: `for (const char of Array.from(text).slice(0, row.length)) {`,
  },
  {
    file: NORMALIZE,
    name: `interruption unseen`,
    from: `if (interrupted(blocks)) {`,
    to: `if (false) {`,
  },
  {
    file: NORMALIZE,
    name: `a long prompt is an interruption`,
    from: `return Array.from(text).length <= 80 && !text.slice(0, -1).includes(']');`,
    to: `return !text.slice(0, -1).includes(']');`,
  },
  {
    file: NORMALIZE,
    name: `a mention is an interruption`,
    from: `return Array.from(text).length <= 80 && !text.slice(0, -1).includes(']');`,
    to: `return Array.from(text).length <= 80;`,
  },
  {
    file: NORMALIZE,
    name: `start hook comes back`,
    from: `  if (record.event === 'SessionEnd') {`,
    to: `  if (record.event === 'SubagentStart' && agent !== '') {
    return [{ type: 'agent_spawned', agent, key: \`start:\${t}\`, data: { agent: { name: 'unknown' } }, t }];
  }
  if (record.event === 'SessionEnd') {`,
  },
  {
    file: NORMALIZE,
    name: `stop hook comes back`,
    from: `  if (record.event === 'SessionEnd') {`,
    to: `  if (record.event === 'SubagentStop' && agent !== '') {
    return [{ type: 'agent_done', agent, key: \`stop:\${t}\`, data: {}, t }];
  }
  if (record.event === 'SessionEnd') {`,
  },
  {
    file: NORMALIZE,
    name: `other line types are read`,
    from: `  if (type !== 'user' && type !== 'assistant') return { carry, made: [] };
`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `type filter lets system through`,
    from: `if (type !== 'user' && type !== 'assistant') return`,
    to: `if (type !== 'user' && type !== 'assistant' && type !== 'system') return`,
  },
  {
    file: NORMALIZE,
    name: `flag unseen`,
    from: `if (record.event === 'Finished' && agent !== '') {`,
    to: `if (false) {`,
  },
  {
    file: NORMALIZE,
    name: `flag reads as observed`,
    from: `data: {}, t, inferred: true }`,
    to: `data: {}, t }`,
  },
  {
    file: NORMALIZE,
    name: `a whole-string line is an interrupt`,
    from: `if (interrupted(blocks)) {`,
    to: `if (interrupted(blocks) || isMarker(isDoc(line['message']) ? line['message']['content'] : undefined)) {`,
  },
  {
    file: NORMALIZE,
    name: `one agent shares another's carry`,
    from: `const state = carry.get(agent) ?? FRESH;`,
    to: `const state = [...carry.values()][0] ?? FRESH;`,
  },
  {
    file: NORMALIZE,
    name: `a repeat line makes a delta`,
    from: `  if (!moved) return { state: next, made: [] };
`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `the canary reads every line of a message`,
    from: `    high === undefined
      ? {
          count:`,
    to: `    true
      ? {
          count:`,
  },
  {
    file: NORMALIZE,
    name: `the canary keeps no last`,
    from: `last: now.output,`,
    to: `last: 0,`,
  },
  {
    file: NORMALIZE,
    name: `a falling run still rises`,
    from: `outputs.rising && (outputs.count === 0 || outputs.last <= now.output)`,
    to: `outputs.rising`,
  },
  {
    file: NORMALIZE,
    name: `the canary trips a run early`,
    from: `const CANARY_RUN = 5;`,
    to: `const CANARY_RUN = 4;`,
  },
  {
    file: NORMALIZE,
    name: `a fall counts as a gain`,
    from: `output: Math.max(0, now.output - seen.output),`,
    to: `output: now.output - seen.output,`,
  },
  {
    file: NORMALIZE,
    name: `thinking is not read`,
    from: `thinking: count(details['thinking_tokens']),`,
    to: `thinking: 0,`,
  },
  {
    file: NORMALIZE,
    name: `a tool name reaches the prototype chain`,
    from: `const op = Object.hasOwn(FILE_TOOLS, tool) ? FILE_TOOLS[tool] : undefined;`,
    to: `const op = FILE_TOOLS[tool];`,
  },
  {
    file: NORMALIZE,
    name: `a path under cwd keeps its prefix`,
    from: `if (cwd !== '' && path.startsWith(\`\${cwd}/\`)) return path.slice(cwd.length + 1);
`,
    to: ``,
  },
  {
    file: NORMALIZE,
    name: `a sibling folder passes for cwd`,
    from: `path.startsWith(\`\${cwd}/\`)`,
    to: `path.startsWith(cwd)`,
  },
  {
    file: NORMALIZE,
    name: `a file call with no path is touched`,
    from: `if (op !== undefined && typeof path === 'string' && path !== '') {`,
    to: `if (op !== undefined) {`,
  },
  {
    file: NORMALIZE,
    name: `a task summary overruns its cap`,
    from: `clean(collapse(summary), 200)`,
    to: `summary`,
  },
  {
    file: NORMALIZE,
    name: `an error kind overruns its cap`,
    from: `clean(error, 64)`,
    to: `error`,
  },
  {
    file: NORMALIZE,
    name: `a subject overruns its cap`,
    from: `toolKey(said(payload['tool_name'], ''))`,
    to: `said(payload['tool_name'], '')`,
  },
  {
    file: NORMALIZE,
    name: `a tool_result is_error is an error`,
    from: `if (flagged !== true ||`,
    to: `if ((flagged !== true && !blocksOf(line).some((b) => b['is_error'] === true)) ||`,
  },
  {
    file: NORMALIZE,
    name: `a flag with no agent makes an event`,
    from: `if (record.event === 'Finished' && agent !== '') {`,
    to: `if (record.event === 'Finished') {`,
  },
  {
    file: NORMALIZE,
    name: `a prompt with no agent makes a block`,
    from: `if (record.event === 'PermissionRequest' && agent !== '') {`,
    to: `if (record.event === 'PermissionRequest') {`,
  },
  {
    file: NORMALIZE,
    name: `a hook time stays in seconds`,
    from: `const t = Math.round(record.t_recv * 1000);`,
    to: `const t = record.t_recv;`,
  },
  {
    file: NORMALIZE,
    name: `normalize changes the carry it was given`,
    from: `const next = side.state === state ? carry : new Map(carry).set(agent, side.state);`,
    to: `const next = (carry as Map<string, AgentCarry>).set(agent, side.state);`,
  },
  {
    file: FOLD,
    name: `fold takes duplicates`,
    from: `    if (seen.has(event.event_id)) continue;
`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a failed event counts each time`,
    from: `    seen.add(event.event_id); // First, so a failed event that comes again counts once.
    const { t_ms: t, agent_instance_id: id } = event;`,
    to: `    const { t_ms: t, agent_instance_id: id } = event;`,
  },
  {
    file: FOLD,
    name: `fold mutates in place`,
    from: `const instances = new Map(facts.instances);`,
    to: `const instances = facts.instances as Map<string, AgentFacts>;`,
  },
  {
    file: FOLD,
    name: `fold changes the seen it was given`,
    from: `const seen = new Set(facts.seen);`,
    to: `const seen = facts.seen as Set<string>;`,
  },
  {
    file: FOLD,
    name: `fold changes the skips it was given`,
    from: `const skipped = new Map(facts.skipped);`,
    to: `const skipped = facts.skipped as Map<string, number>;`,
  },
  {
    file: FOLD,
    name: `fold keeps module memory`,
    from: `export function foldAll(`,
    to: `let calls = 0;

export function foldAll(`,
  },
  {
    file: FOLD,
    name: `any event reopens done`,
    from: `act_t: acts ? high(life.act_t, t) : life.act_t,`,
    to: `act_t: high(life.act_t, t),`,
  },
  {
    file: FOLD,
    name: `activity cannot reopen`,
    from: `act_t: acts ? high(life.act_t, t) : life.act_t,`,
    to: `act_t: life.act_t,`,
  },
  {
    file: FOLD,
    name: `a late block reopens`,
    from: `const started = type === 'agent_spawned' || callStart;`,
    to: `const started = type === 'blocked' || type === 'agent_spawned' || callStart;`,
  },
  {
    file: FOLD,
    name: `a tool end is activity`,
    from: `const started = type === 'agent_spawned' || callStart;`,
    to: `const started = type === 'agent_spawned' || type === 'tool_call';`,
  },
  {
    file: FOLD,
    name: `a start is not activity`,
    from: `const started = type === 'agent_spawned' || callStart;`,
    to: `const started = callStart;`,
  },
  {
    file: FOLD,
    name: `handback reopens`,
    from: `const acts = started && data['tool'] !== HANDBACK;`,
    to: `const acts = started;`,
  },
  {
    file: FOLD,
    name: `arrival decides the stop`,
    from: `done_t: direct ? high(life.done_t, t) : life.done_t,`,
    to: `done_t: direct ? t : started ? null : life.done_t,`,
  },
  {
    file: FOLD,
    name: `last event wins the time`,
    from: `last_t: high(life.last_t, t),`,
    to: `last_t: t,`,
  },
  {
    file: FOLD,
    name: `the first time is the latest arrival`,
    from: `born_t: life.born_t === null ? t : Math.min(life.born_t, t),`,
    to: `born_t: t,`,
  },
  {
    file: FOLD,
    name: `first seen rises`,
    from: `Math.min(life.born_t, t)`,
    to: `Math.max(life.born_t, t)`,
  },
  {
    file: FOLD,
    name: `replaced findings pile up`,
    from: `findings: items.map((item) => ({ severity: maybeOneOf(item, 'severity', SEVERITIES), title: text(item, 'title') })),`,
    to: `findings: [...agent.findings, ...items.map((item) => ({ severity: maybeOneOf(item, 'severity', SEVERITIES), title: text(item, 'title') }))],`,
  },
  {
    file: FOLD,
    name: `bash not counted`,
    from: `bash: tools.bash + (bash ? 1 : 0),`,
    to: `bash: tools.bash,`,
  },
  {
    file: FOLD,
    name: `bash counted by exact case`,
    from: `tool.toLowerCase() === 'bash'`,
    to: `tool === 'Bash'`,
  },
  {
    file: FOLD,
    name: `mcp not counted`,
    from: `mcp: tools.mcp + (mcp ? 1 : 0),`,
    to: `mcp: tools.mcp,`,
  },
  {
    file: FOLD,
    name: `mcp matched anywhere in a name`,
    from: `tool.startsWith('mcp__')`,
    to: `tool.includes('mcp')`,
  },
  {
    file: FOLD,
    name: `unlisted tools not counted`,
    from: `const other = !bash && !mcp && !QUIET.has(tool);`,
    to: `const other = false;`,
  },
  {
    file: FOLD,
    name: `quiet tools counted as other`,
    from: `const other = !bash && !mcp && !QUIET.has(tool);`,
    to: `const other = !bash && !mcp;`,
  },
  {
    file: FOLD,
    name: `the quiet list is a name list of the uncounted`,
    from: `const other = !bash && !mcp && !QUIET.has(tool);`,
    to: `const other = tool === 'Monitor';`,
  },
  {
    file: FOLD,
    name: `calls not counted`,
    from: `count: tools.count + 1,`,
    to: `count: tools.count,`,
  },
  {
    file: FOLD,
    name: `other not added`,
    from: `other: tools.other + (other ? 1 : 0),`,
    to: `other: tools.other,`,
  },
  {
    file: FOLD,
    name: `a call never opens`,
    from: `open: open.set(call, { tool, t }),`,
    to: `open,`,
  },
  {
    file: FOLD,
    name: `a call never closes`,
    from: `    open.delete(call);
`,
    to: ``,
  },
  {
    file: FOLD,
    name: `any end closes every call`,
    from: `    open.delete(call);
`,
    to: `    open.clear();
`,
  },
  {
    file: FOLD,
    name: `latest forgets the tool`,
    from: `    latest: tool === HANDBACK ? agent.latest : tool,
`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a file forgets the tool`,
    from: `const tool = (agent.latest ?? '').split(' ')[0] || op;`,
    to: `const tool = op;`,
  },
  {
    file: FOLD,
    name: `latest forgets the file`,
    from: `    latest: \`\${tool} \${path}\`,
`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a file keeps one op`,
    from: `ops: [...(old?.ops ?? []), op]`,
    to: `ops: [op]`,
  },
  {
    file: FOLD,
    name: `files go oldest first`,
    from: `files: [{ path, ops: [...(old?.ops ?? []), op] }, ...rows],`,
    to: `files: [...rows, { path, ops: [...(old?.ops ?? []), op] }],`,
  },
  {
    file: FOLD,
    name: `a path repeats in the ledger`,
    from: `const rows = agent.files.filter((file) => file.path !== path);`,
    to: `const rows = agent.files;`,
  },
  {
    file: FOLD,
    name: `tool end ends a block`,
    from: `const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
    to: `const moved = type === 'tool_call' || type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
  },
  {
    file: FOLD,
    name: `tool start ends a block`,
    from: `const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
    to: `const moved = (type === 'tool_call' && data['phase'] === 'start') || type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
  },
  {
    file: FOLD,
    name: `a request does not end a block`,
    from: `const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
    to: `const moved = type === 'agent_done' || type === 'agent_error';`,
  },
  {
    file: FOLD,
    name: `a stop does not end a block`,
    from: `const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
    to: `const moved = type === 'token_delta' || type === 'agent_error';`,
  },
  {
    file: FOLD,
    name: `an error does not end a block`,
    from: `const moved = type === 'token_delta' || type === 'agent_done' || type === 'agent_error';`,
    to: `const moved = type === 'token_delta' || type === 'agent_done';`,
  },
  {
    file: FOLD,
    name: `answer never recorded`,
    from: `answers: answered ? inOrder(life.answers, t) : life.answers,`,
    to: `answers: life.answers,`,
  },
  {
    file: FOLD,
    name: `any tool end is an answer`,
    from: `const answered = type === 'tool_call' && data['answered'] === true;`,
    to: `const answered = type === 'tool_call' && data['phase'] === 'end';`,
  },
  {
    file: FOLD,
    name: `a truthy mark is an answer`,
    from: `data['answered'] === true`,
    to: `Boolean(data['answered'])`,
  },
  {
    file: FOLD,
    name: `ticks keep arrival order`,
    from: `ticks: moved ? inOrder(life.ticks, t) : life.ticks,`,
    to: `ticks: moved ? [...life.ticks, t] : life.ticks,`,
  },
  {
    file: FOLD,
    name: `answers keep arrival order`,
    from: `answers: answered ? inOrder(life.answers, t) : life.answers,`,
    to: `answers: answered ? [...life.answers, t] : life.answers,`,
  },
  {
    file: FOLD,
    name: `a report title comes back`,
    from: `      ref: text(data, 'report_id'),
`,
    to: `      ref: text(data, 'report_id'),
      title: data['title'],
`,
  },
  {
    file: FOLD,
    name: `a touched map returns to the facts`,
    from: `    blocks: new Map(),
    life: {`,
    to: `    blocks: new Map(),
    touched: {},
    life: {`,
  },
  {
    file: FOLD,
    name: `event times are kept`,
    from: `instances.set(id, { ...applied(agent, event), life: lived(agent.life, event) });`,
    to: `instances.set(id, { ...applied(agent, event), life: lived(agent.life, event), last_by_type: t } as AgentFacts);`,
  },
  {
    file: FOLD,
    name: `the canary latches`,
    from: `accuracy: oneOf(data, 'accuracy', ACCURACIES)`,
    to: `accuracy: agent.tokens.accuracy === 'estimated' ? 'estimated' : oneOf(data, 'accuracy', ACCURACIES)`,
  },
  {
    file: FOLD,
    name: `accuracy is never read`,
    from: `accuracy: oneOf(data, 'accuracy', ACCURACIES)`,
    to: `accuracy: agent.tokens.accuracy`,
  },
  {
    file: FOLD,
    name: `last start not kept`,
    from: `start_t: type === 'agent_spawned' ? high(life.start_t, t) : life.start_t,`,
    to: `start_t: life.start_t,`,
  },
  {
    file: FOLD,
    name: `any start of work is a start`,
    from: `start_t: type === 'agent_spawned' ? high(life.start_t, t) : life.start_t,`,
    to: `start_t: started ? high(life.start_t, t) : life.start_t,`,
  },
  {
    file: FOLD,
    name: `flag is a direct stop`,
    from: `const direct = type === 'agent_done' && !flag;`,
    to: `const direct = type === 'agent_done';`,
  },
  {
    file: FOLD,
    name: `a direct stop is a flag`,
    from: `const flag = type === 'agent_done' && event.source?.inferred === true;`,
    to: `const flag = type === 'agent_done';`,
  },
  {
    file: FOLD,
    name: `an error keeps no time`,
    from: `error_t: type === 'agent_error' ? high(life.error_t, t) : life.error_t,`,
    to: `error_t: life.error_t,`,
  },
  {
    file: FOLD,
    name: `a tick sets the error time`,
    from: `error_t: type === 'agent_error' ? high(life.error_t, t) : life.error_t,`,
    to: `error_t: moved ? high(life.error_t, t) : life.error_t,`,
  },
  { file: FOLD, name: `a wake erases the identity`, from: "const identity: Doc = { ...agent.identity, ...rest,", to: "const identity: Doc = { ...rest," },
  {
    file: FOLD,
    name: `a placeholder name sticks`,
    from: `...(name === 'unknown' && known ? {} : { name })`,
    to: `...((name === 'unknown' && known) || agent.identity['name'] === 'unknown' ? {} : { name })`,
  },
  { file: FOLD, name: `first label wins`, from: "const identity: Doc = { ...agent.identity, ...rest, ...(name === 'unknown' && known ? {} : { name }), ...task };", to: "const identity: Doc = { ...rest, ...(name === 'unknown' && known ? {} : { name }), ...task, ...agent.identity };" },
  {
    file: FOLD,
    name: `unknown erases a name`,
    from: `...(name === 'unknown' && known ? {} : { name })`,
    to: `...{ name }`,
  },
  {
    file: FOLD,
    name: `no start keeps the placeholder`,
    from: `const known = agent.identity['name'] !== '?';`,
    to: `const known = true;`,
  },
  {
    file: FOLD,
    name: `a wake erases the task`,
    from: `const task = Object.hasOwn(data, 'task_summary') ? { task_summary: data['task_summary'] } : {};`,
    to: `const task = { task_summary: data['task_summary'] };`,
  },
  {
    file: FOLD,
    name: `tokens forget the sum`,
    from: `agent.tokens[key] + count(data[key])`,
    to: `count(data[key])`,
  },
  {
    file: FOLD,
    name: `cached input is not summed`,
    from: `'input', 'cached_input', 'cache_creation'`,
    to: `'input', 'cache_creation'`,
  },
  {
    file: FOLD,
    name: `thinking is not summed`,
    from: `'cache_read', 'output', 'thinking'`,
    to: `'cache_read', 'output'`,
  },
  {
    file: FOLD,
    name: `a block is not kept`,
    from: `blocks: new Map(agent.blocks).set(text(data, 'block_id'), { subject: data['subject'], t }),`,
    to: `blocks: agent.blocks,`,
  },
  {
    file: FOLD,
    name: `a second block replaces the first`,
    from: `new Map(agent.blocks).set(`,
    to: `new Map().set(`,
  },
  {
    file: FOLD,
    name: `an error kind is not kept`,
    from: `return { ...agent, error_kind: text(data, 'kind') };`,
    to: `return agent;`,
  },
  {
    file: FOLD,
    name: `the first error kind stands`,
    from: `error_kind: text(data, 'kind')`,
    to: `error_kind: agent.error_kind ?? text(data, 'kind')`,
  },
  {
    file: FOLD,
    name: `a report needs its items`,
    from: `  if (value === undefined) return [];`,
    to: `  if (value === undefined) throw new Error('absent');`,
  },
  {
    file: FOLD,
    name: `the whole digest is kept`,
    from: `.slice(0, 8)`,
    to: ``,
  },
  {
    file: FOLD,
    name: `the report count is recounted`,
    from: `      findings: data['findings'],
`,
    to: `      findings: items.length,
`,
  },
  {
    file: FOLD,
    name: `facts lose their life`,
    from: `life: lived(agent.life, event) });`,
    to: `life: agent.life });`,
  },
  {
    file: FOLD,
    name: `facts lose their event`,
    from: `{ ...applied(agent, event), life`,
    to: `{ ...agent, life`,
  },
  {
    file: FOLD,
    name: `the ends are kept by arrival, not by time (D287)`,
    from: `const at = ends.findIndex(after);`,
    to: `const at = -1;`,
  },
  {
    file: FOLD,
    name: `the ends are kept latest first (D287)`,
    from: `const after = (e: SessionEnd) => e.t > end.t ||`,
    to: `const after = (e: SessionEnd) => e.t < end.t ||`,
  },
  {
    file: FOLD,
    name: `a session end makes an instance`,
    from: `      ends = endsWith(ends, { t, reason: typeof reason === 'string' ? reason : 'unknown' });
      continue;
`,
    to: `      ends = endsWith(ends, { t, reason: typeof reason === 'string' ? reason : 'unknown' });
`,
  },
  {
    file: FOLD,
    name: `a failed event is fatal`,
    from: `    } catch {
      skipped.set(id, (skipped.get(id) ?? 0) + 1); // Never fatal, so one bad event can't stop a restart.
    }`,
    to: `    } catch (error) {
      throw error;
    }`,
  },
  {
    file: FOLD,
    name: `a failed event is not counted`,
    from: `      skipped.set(id, (skipped.get(id) ?? 0) + 1); // Never fatal, so one bad event can't stop a restart.
`,
    to: ``,
  },
  {
    file: FOLD,
    name: `an equal time lands first`,
    from: `(times[at - 1] as number) > t`,
    to: `(times[at - 1] as number) >= t`,
    equivalent: `Equal numbers: which of two equal times comes first changes no array.`,
  },
  {
    file: FOLD,
    name: `time order turns around`,
    from: `(times[at - 1] as number) > t`,
    to: `(times[at - 1] as number) < t`,
  },
  {
    file: FOLD,
    name: `a running max takes the latest`,
    from: `return held === null ? t : Math.max(held, t);`,
    to: `return t;`,
  },
  {
    file: DERIVE,
    name: `silence stalls at 30 s`,
    from: `const STALLED_MS = 600000;`,
    to: `const STALLED_MS = 30000;`,
  },
  {
    file: DERIVE,
    name: `long tool at the wrong time`,
    from: `const LONG_TOOL_MS = 20000;`,
    to: `const LONG_TOOL_MS = 21000;`,
  },
  {
    file: DERIVE,
    name: `age shows at the wrong time`,
    from: `const AGE_SHOWN_MS = 10000;`,
    to: `const AGE_SHOWN_MS = 11000;`,
  },
  {
    file: DERIVE,
    name: `idle comes back`,
    from: `working: !stopped && !blocked && !stalled,`,
    to: `working: !stopped && !blocked && !stalled && quiet < 30000,`,
  },
  {
    file: DERIVE,
    name: `open tool holds off stalled`,
    from: `const stalled = !stopped && !blocked && quiet >= STALLED_MS;`,
    to: `const stalled = !stopped && !blocked && openTools.length === 0 && quiet >= STALLED_MS;`,
  },
  {
    file: DERIVE,
    name: `long_tool outranks stalled`,
    from: `const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'done', 'stalled', 'long_tool', 'working'];`,
    to: `const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'done', 'long_tool', 'stalled', 'working'];`,
  },
  {
    file: DERIVE,
    name: `blocked outranks error`,
    from: `const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'done', 'stalled', 'long_tool', 'working'];`,
    to: `const PRECEDENCE: readonly Signal[] = ['blocked', 'error', 'done', 'stalled', 'long_tool', 'working'];`,
  },
  {
    file: DERIVE,
    name: `done outranks blocked`,
    from: `const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'done', 'stalled', 'long_tool', 'working'];`,
    to: `const PRECEDENCE: readonly Signal[] = ['error', 'done', 'blocked', 'stalled', 'long_tool', 'working'];`,
  },
  {
    file: DERIVE,
    name: `stalled outranks done`,
    from: `const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'done', 'stalled', 'long_tool', 'working'];`,
    to: `const PRECEDENCE: readonly Signal[] = ['error', 'blocked', 'stalled', 'done', 'long_tool', 'working'];`,
    equivalent: `\`done\` and \`stalled\` exclude each other, so their order is never read.`,
  },
  {
    file: DERIVE,
    name: `a block times out`,
    from: `const blocked = openBlocks.length > 0;`,
    to: `const blocked = openBlocks.length > 0 && now - Math.min(...openBlocks) < STALLED_MS;`,
  },
  {
    file: DERIVE,
    name: `block age lost`,
    from: `block_s: blocked ? Math.floor((now - openBlocks.reduce((least, t) => Math.min(least, t))) / 1000) : null,`,
    to: `block_s: null,`,
  },
  {
    file: DERIVE,
    name: `block age from the newest`,
    from: `Math.floor((now - openBlocks.reduce((least, t) => Math.min(least, t))) / 1000)`,
    to: `Math.floor((now - openBlocks.reduce((least, t) => Math.max(least, t))) / 1000)`,
  },
  {
    file: DERIVE,
    name: `error never clears`,
    from: `return error !== null && (acted === null || error >= acted) && (asked === null || error >= asked);`,
    to: `return error !== null;`,
  },
  {
    file: DERIVE,
    name: `a retried request leaves ERROR`,
    from: ` && (asked === null || error >= asked);`,
    to: `;`,
  },
  {
    file: DERIVE,
    name: `a request at the same moment clears`,
    from: `error >= asked`,
    to: `error > asked`,
  },
  {
    file: FOLD,
    name: `a request time is not kept`,
    from: `request_t: type === 'token_delta' ? high(life.request_t, t) : life.request_t,`,
    to: `request_t: life.request_t,`,
  },
  {
    file: FOLD,
    name: `any tick is a request`,
    from: `request_t: type === 'token_delta' ?`,
    to: `request_t: moved ?`,
  },
  {
    file: NORMALIZE,
    name: `the marker runs a character longer`,
    from: `Array.from(text).length <= 80`,
    to: `Array.from(text).length <= 81`,
  },
  {
    file: NORMALIZE,
    name: `the marker runs a character shorter`,
    from: `Array.from(text).length <= 80`,
    to: `Array.from(text).length <= 79`,
  },
  {
    file: NORMALIZE,
    name: `a hook time truncates`,
    from: `Math.round(record.t_recv * 1000)`,
    to: `Math.floor(record.t_recv * 1000)`,
  },
  {
    file: DERIVE,
    name: `an error at the same moment clears`,
    from: `error >= acted`,
    to: `error > acted`,
  },
  {
    file: DERIVE,
    name: `done waits again`,
    from: `done: stopped,`,
    to: `done: stopped && quiet >= 10000,`,
  },
  {
    file: DERIVE,
    name: `derive reads outside its slice`,
    from: `const { life, tools } = agent;
  const quiet = now - (life.last_t as number);`,
    to: `const { life, tools } = agent;
  const quiet = now - (life.last_t as number) + agent.files.length * 0;`,
  },
  {
    file: DERIVE,
    name: `a change tick returns to derive`,
    from: `    block_s: blocked ? Math.floor`,
    to: `    tick: 0,
    block_s: blocked ? Math.floor`,
  },
  {
    file: DERIVE,
    name: `inferred reads as fact`,
    from: `inferred: spans.some((span) => span.end !== 'open'),`,
    to: `inferred: false,`,
  },
  {
    file: DERIVE,
    name: `one answer closes every block`,
    from: `to: answers.splice(at, 1)[0] as number`,
    to: `to: answers[at] as number`,
  },
  {
    file: DERIVE,
    name: `answer before the block ends it`,
    from: `const at = answers.findIndex((t) => t > block.t);`,
    to: `const at = answers.length > 0 ? 0 : -1;`,
  },
  {
    file: DERIVE,
    name: `an answer at the same moment ends it`,
    from: `answers.findIndex((t) => t > block.t)`,
    to: `answers.findIndex((t) => t >= block.t)`,
  },
  {
    file: DERIVE,
    name: `answer reads as exact`,
    from: `inferred: spans.some((span) => span.end !== 'open'),`,
    to: `inferred: spans.some((span) => span.end !== 'open' && span.end !== 'answered'),`,
  },
  {
    file: DERIVE,
    name: `tick outranks the answer`,
    from: `const next = life.ticks.find((t) => t > block.t);
    if (at !== -1) {`,
    to: `const next = life.ticks.find((t) => t > block.t);
    if (at !== -1 && next === undefined) {`,
  },
  {
    file: DERIVE,
    name: `block ends on an earlier line`,
    from: `const next = life.ticks.find((t) => t > block.t);`,
    to: `const next = life.ticks[0];`,
  },
  {
    file: DERIVE,
    name: `a tick at the same moment ends it`,
    from: `life.ticks.find((t) => t > block.t)`,
    to: `life.ticks.find((t) => t >= block.t)`,
  },
  {
    file: DERIVE,
    name: `block end takes the last line`,
    from: `const next = life.ticks.find((t) => t > block.t);`,
    to: `const next = [...life.ticks].reverse().find((t) => t > block.t);`,
  },
  {
    file: DERIVE,
    name: `a tick ends a block for no time`,
    from: `return { id, subject, from, to: next, end: 'next' };`,
    to: `return { id, subject, from, to: from, end: 'next' };`,
  },
  {
    file: DERIVE,
    name: `a tick reads as exact`,
    from: `inferred: spans.some((span) => span.end !== 'open'),`,
    to: `inferred: spans.some((span) => span.end !== 'open' && span.end !== 'next'),`,
  },
  {
    file: DERIVE,
    name: `a stopped agent stays blocked`,
    from: `const over = finished(life) && tools.open.size === 0;`,
    to: `const over = false;`,
  },
  {
    file: DERIVE,
    name: `an open call does not hold a block`,
    from: `const over = finished(life) && tools.open.size === 0;`,
    to: `const over = finished(life);`,
  },
  {
    file: DERIVE,
    name: `a running agent's block ends with no call open`,
    from: `const over = finished(life) && tools.open.size === 0;`,
    to: `const over = tools.open.size === 0;`,
  },
  {
    file: DERIVE,
    name: `a late block reads as exact`,
    from: `inferred: spans.some((span) => span.end !== 'open'),`,
    to: `inferred: spans.some((span) => span.end !== 'open' && span.end !== 'over'),`,
  },
  {
    file: DERIVE,
    name: `blocks in arrival order`,
    from: `[...blocks].sort(([, a], [, b]) => a.t - b.t)`,
    to: `[...blocks]`,
  },
  {
    file: DERIVE,
    name: `newest block first`,
    from: `[...blocks].sort(([, a], [, b]) => a.t - b.t)`,
    to: `[...blocks].sort(([, a], [, b]) => b.t - a.t)`,
  },
  {
    file: DERIVE,
    name: `blockState changes the answers`,
    from: `const answers = [...life.answers];`,
    to: `const answers = life.answers as number[];`,
  },
  {
    file: DERIVE,
    name: `flag never counts`,
    from: `return direct || (flag !== null && !covered && (acted === null || flag >= acted));`,
    to: `return direct;`,
  },
  {
    file: DERIVE,
    name: `flag outranks a direct stop`,
    from: `flag !== null && !covered &&`,
    to: `flag !== null &&`,
  },
  {
    file: DERIVE,
    name: `flag ignores the wake`,
    from: `(acted === null || flag >= acted)`,
    to: `true`,
  },
  {
    file: DERIVE,
    name: `a flag at the same moment ignored`,
    from: `flag >= acted`,
    to: `flag > acted`,
  },
  {
    file: DERIVE,
    name: `any stop finishes`,
    from: `const direct = done !== null && (acted === null || done >= acted);`,
    to: `const direct = done !== null;`,
  },
  {
    file: DERIVE,
    name: `a stop at the same moment ignored`,
    from: `const direct = done !== null && (acted === null || done >= acted);`,
    to: `const direct = done !== null && (acted === null || done > acted);`,
  },
  {
    file: DERIVE,
    name: `any stop covers`,
    from: `const covered = done !== null && (started === null || done >= started);`,
    to: `const covered = done !== null;`,
  },
  {
    file: DERIVE,
    name: `a stop at the start does not cover`,
    from: `done >= started`,
    to: `done > started`,
  },
  {
    file: DERIVE,
    name: `flag stop has no time`,
    from: `  if (flag !== null && finished(life)) return flag;
  return done ?? flag;`,
    to: `  return done;`,
  },
  {
    file: DERIVE,
    name: `stoppedAt ignores a direct stop at the moment of the last activity`,
    from: `  if (done !== null && (acted === null || done >= acted)) return done;`,
    to: `  if (done !== null && (acted === null || done > acted)) return done;`,
  },
  {
    file: DERIVE,
    name: `the flag's time outranks a direct stop that stands (a42ff9a7)`,
    from: `  if (done !== null && (acted === null || done >= acted)) return done;
  if (flag !== null && finished(life)) return flag;`,
    to: `  if (flag !== null && finished(life)) return flag;
  if (done !== null && (acted === null || done >= acted)) return done;`,
  },
  {
    file: DERIVE,
    name: `session end not applied`,
    from: `  return { ...agent, life: { ...life, done_t: end.t, end_t: end.t, ticks: inOrder(life.ticks, end.t) } };
`,
    to: `  return agent;
`,
  },
  {
    file: DERIVE,
    name: `session end leaves blocks open`,
    from: `done_t: end.t, end_t: end.t, ticks: inOrder(life.ticks, end.t)`,
    to: `done_t: end.t, end_t: end.t`,
  },
  {
    file: DERIVE,
    name: `session end stops nothing`,
    from: `done_t: end.t, end_t: end.t, ticks: inOrder(life.ticks, end.t)`,
    to: `end_t: end.t, ticks: inOrder(life.ticks, end.t)`,
  },
  {
    file: DERIVE,
    name: `a session end reads as its stop`,
    from: `  if (end !== null && done === end) return 'session';
`,
    to: ``,
  },
  {
    file: DERIVE,
    name: `a running agent has a cause`,
    from: `  if (!finished(life)) return null;
  const { act_t: acted, done_t: done, end_t`,
    to: `  const { act_t: acted, done_t: done, end_t`,
  },
  {
    file: DERIVE,
    name: `a session end keeps no mark`,
    from: `done_t: end.t, end_t: end.t, ticks`,
    to: `done_t: end.t, ticks`,
  },
  {
    file: DERIVE,
    name: `an interrupt reads as a handback`,
    from: `return done === interrupt ? 'interrupt' : 'handback';`,
    to: `return 'handback';`,
  },
  {
    file: DERIVE,
    name: `a handback reads as an interrupt`,
    from: `return done === interrupt ? 'interrupt' : 'handback';`,
    to: `return interrupt !== null ? 'interrupt' : 'handback';`,
  },
  {
    file: DERIVE,
    name: `a stale direct stop outranks the flag`,
    from: `if (done === null || (acted !== null && done < acted)) return 'flag';`,
    to: `if (done === null) return 'flag';`,
  },
  {
    file: DERIVE,
    name: `a flag never reads as the cause`,
    from: `if (done === null || (acted !== null && done < acted)) return 'flag';`,
    to: `if (acted !== null && done !== null && done < acted) return 'flag';`,
  },
  {
    file: FOLD,
    name: `an interrupt keeps no time`,
    from: `interrupt_t: direct && data['interrupted'] === true ? high(life.interrupt_t, t) : life.interrupt_t,`,
    to: `interrupt_t: life.interrupt_t,`,
  },
  {
    file: FOLD,
    name: `any stop is an interrupt`,
    from: `interrupt_t: direct && data['interrupted'] === true ?`,
    to: `interrupt_t: direct ?`,
  },
  {
    file: FOLD,
    name: `a truthy mark is an interrupt`,
    from: `direct && data['interrupted'] === true ?`,
    to: `direct && Boolean(data['interrupted']) ?`,
  },
  {
    file: FOLD,
    name: `an interrupt forgets the earlier time`,
    from: `high(life.interrupt_t, t) : life.interrupt_t`,
    to: `t : life.interrupt_t`,
  },
  {
    file: NORMALIZE,
    name: `an interrupt carries no mark`,
    from: `key: \`stop:\${uuid}\`, data: { interrupted: true }, t`,
    to: `key: \`stop:\${uuid}\`, data: {}, t`,
  },
  {
    file: DERIVE,
    name: `session end moves an earlier stop`,
    from: `const end = finished(life) ? null : endOf(life, ends);`,
    to: `const end = endOf(life, ends);`,
  },
  {
    file: DERIVE,
    name: `end notice survives a resume`,
    from: `return resumed ? null : ended;`,
    to: `return ended;`,
  },
  {
    file: DERIVE,
    name: `end notice yields to any event`,
    from: `life.act_t !== null && life.act_t > ended.t`,
    to: `life.last_t !== null && life.last_t >= ended.t`,
  },
  {
    file: DERIVE,
    name: `activity at the end clears the notice`,
    from: `life.act_t > ended.t`,
    to: `life.act_t >= ended.t`,
  },
  {
    file: DERIVE,
    name: `a stopped agent stalls`,
    from: `const stalled = !stopped && !blocked && quiet >= STALLED_MS;`,
    to: `const stalled = !blocked && quiet >= STALLED_MS;`,
  },
  {
    file: DERIVE,
    name: `a blocked agent stalls`,
    from: `const stalled = !stopped && !blocked && quiet >= STALLED_MS;`,
    to: `const stalled = !stopped && quiet >= STALLED_MS;`,
  },
  {
    file: DERIVE,
    name: `a stopped tool is long`,
    from: `oldestTool !== null && !stopped && now - oldestTool`,
    to: `oldestTool !== null && now - oldestTool`,
  },
  {
    file: DERIVE,
    name: `long_tool from the newest call`,
    from: `(oldest === null || t < oldest ? t : oldest)`,
    to: `(oldest === null || t > oldest ? t : oldest)`,
  },
  {
    file: DERIVE,
    name: `long_tool a moment late`,
    from: `now - oldestTool >= LONG_TOOL_MS`,
    to: `now - oldestTool > LONG_TOOL_MS`,
  },
  {
    file: DERIVE,
    name: `stalled a moment late`,
    from: `quiet >= STALLED_MS`,
    to: `quiet > STALLED_MS`,
  },
  {
    file: DERIVE,
    name: `a stalled agent is working`,
    from: `working: !stopped && !blocked && !stalled,`,
    to: `working: !stopped && !blocked,`,
  },
  {
    file: DERIVE,
    name: `a blocked agent is working`,
    from: `working: !stopped && !blocked && !stalled,`,
    to: `working: !stopped && !stalled,`,
  },
  {
    file: DERIVE,
    name: `a stopped agent is working`,
    from: `working: !stopped && !blocked && !stalled,`,
    to: `working: !blocked && !stalled,`,
  },
  {
    file: DERIVE,
    name: `age shows on a stopped agent`,
    from: `quiet >= AGE_SHOWN_MS && !stopped`,
    to: `quiet >= AGE_SHOWN_MS`,
  },
  {
    file: DERIVE,
    name: `age a moment late`,
    from: `quiet >= AGE_SHOWN_MS && !stopped`,
    to: `quiet > AGE_SHOWN_MS && !stopped`,
  },
  {
    file: DERIVE,
    name: `age rounds up`,
    from: `Math.floor(quiet / 1000)`,
    to: `Math.ceil(quiet / 1000)`,
  },
  {
    file: DERIVE,
    name: `reads a clock`,
    from: `const quiet = now - (life.last_t as number);`,
    to: `const quiet = Date.now() - (life.last_t as number);`,
  },
  {
    file: PROJECT,
    name: `a hookless wait prints zero`,
    from: `waited_ms: health.hooks ? blocks.waited_ms : null,`,
    to: `waited_ms: blocks.waited_ms,`,
  },
  {
    file: PROJECT,
    name: `findings shown while running`,
    from: `report === null || !finished(life) ? 'pending'`,
    to: `report === null ? 'pending'`,
  },
  {
    file: PROJECT,
    name: `pending lost before the report`,
    from: `report === null || !finished(life) ? 'pending'`,
    to: `report === null || !finished(life) ? (finished(life) ? 'unavailable' : 'pending')`,
  },
  {
    file: PROJECT,
    name: `findings shown in reverse`,
    from: `items: shown.map(({ severity, title }) => ({ severity, title })),`,
    to: `items: [...shown].reverse().map(({ severity, title }) => ({ severity, title })),`,
  },
  {
    file: PROJECT,
    name: `findings lose their trust mark`,
    from: `trust: state === 'known' ? 'agent-reported' : null,`,
    to: `trust: null,`,
  },
  {
    file: PROJECT,
    name: `writes counted as reads`,
    from: `writes: tally(agent.files, WRITE_OPS),`,
    to: `writes: tally(agent.files, READ_OPS),`,
  },
  {
    file: PROJECT,
    name: `other not in the view`,
    from: `other: tools.other,`,
    to: `other: 0,`,
  },
  {
    file: PROJECT,
    name: `thrashing one edit early`,
    from: `const THRASHING_EDITS = 8;`,
    to: `const THRASHING_EDITS = 7;`,
  },
  {
    file: PROJECT,
    name: `a change tick returns to the view`,
    from: `    recorder: recorder(agent, signals),
  };
}`,
    to: `    recorder: recorder(agent, signals),
    changed: [],
  } as PaneView;
}`,
  },
  {
    file: PROJECT,
    name: `a context key comes back`,
    from: `    recorder: recorder(agent, signals),
  };
}`,
    to: `    recorder: recorder(agent, signals),
    context: { fill: null },
  } as PaneView;
}`,
  },
  {
    file: PROJECT,
    name: `mood ignores the signal`,
    from: `mood: DEFAULT_MOOD[signals.signal],`,
    to: `mood: 'working',`,
  },
  {
    file: PROJECT,
    name: `an error shows a calm sprite`,
    from: `  error: 'error',
  blocked: 'waiting',`,
    to: `  error: 'calm',
  blocked: 'waiting',`,
  },
  {
    file: PROJECT,
    name: `a mood stage comes back`,
    from: `export function project(`,
    to: `export function mood(signals: Signals): string {
  return DEFAULT_MOOD[signals.signal];
}

export function project(`,
  },
  {
    file: PROJECT,
    name: `a moment comes back`,
    from: `mood: DEFAULT_MOOD[signals.signal],
`,
    to: `mood: DEFAULT_MOOD[signals.signal],
      moment: null,
`,
  },
  {
    file: PROJECT,
    name: `version falls back to the facts`,
    from: `version: typeof version === 'string' ? version : null,`,
    to: `version: typeof version === 'string' ? version : (_transcriptVersion as string) ?? null,`,
  },
  {
    file: PROJECT,
    name: `health's versions unread`,
    from: `const version = health.versions.get(id);`,
    to: `const version = undefined as unknown;`,
  },
  {
    file: PROJECT,
    name: `one version for every agent`,
    from: `const version = health.versions.get(id);`,
    to: `const version = [...health.versions.values()][0];`,
  },
  {
    file: PROJECT,
    name: `a non-string version reaches paint`,
    from: `version: typeof version === 'string' ? version : null,`,
    to: `version: version as string,`,
  },
  {
    file: PROJECT,
    name: `total includes cache_read`,
    from: `total_effective: fresh + k.cache_creation + k.output,`,
    to: `total_effective: fresh + k.cache_creation + k.output + k.cache_read,`,
  },
  {
    file: PROJECT,
    name: `shape gate unseen`,
    from: `available: health.tokens,`,
    to: `available: true,`,
  },
  {
    file: PROJECT,
    name: `lost records leave the tokens exact`,
    from: `accuracy: skipped > 0 ? 'estimated' : k.accuracy,`,
    to: `accuracy: k.accuracy,`,
  },
  {
    file: PROJECT,
    name: `lost records leave the tally unmarked`,
    from: `tally_estimated: skipped > 0 || lostBlocks > 0,`,
    to: `tally_estimated: lostBlocks > 0,`,
  },
  {
    file: PROJECT,
    name: `skips are read for every agent`,
    from: `const skipped = health.skipped.get(id) ?? 0;`,
    to: `const skipped = [...health.skipped.values()].reduce((sum, n) => sum + n, 0);`,
  },
  {
    file: PROJECT,
    name: `an estimate becomes exact`,
    from: `accuracy: skipped > 0 ? 'estimated' : k.accuracy,`,
    to: `accuracy: skipped > 0 ? 'estimated' : 'exact',`,
  },
  {
    file: PROJECT,
    name: `stalled sprite goes idle`,
    from: `  stalled: 'working',
`,
    to: `  stalled: 'idle',
`,
  },
  {
    file: PROJECT,
    name: `a lost block leaves the tally unmarked`,
    from: `tally_estimated: skipped > 0 || lostBlocks > 0,`,
    to: `tally_estimated: skipped > 0,`,
  },
  {
    file: PROJECT,
    name: `a lost block shorts the tokens`,
    from: `accuracy: skipped > 0 ? 'estimated' : k.accuracy,`,
    to: `accuracy: skipped > 0 || lostBlocks > 0 ? 'estimated' : k.accuracy,`,
  },
  {
    file: PROJECT,
    name: `lost blocks are read for every agent`,
    from: `[...(health.lostBlocks.get(id)?.values() ?? [])]`,
    to: `[...health.lostBlocks.values()].flatMap((kinds) => [...kinds.values()])`,
  },
  {
    file: PROJECT,
    name: `an empty kind list shorts the tally`,
    from: `tally_estimated: skipped > 0 || lostBlocks > 0,`,
    to: `tally_estimated: skipped > 0 || health.lostBlocks.has(id),`,
  },
  {
    file: PROJECT,
    name: `the stop cause does not reach the header`,
    from: `      stop: stopCause(life),
`,
    to: `      stop: null,
`,
  },
  {
    file: PROJECT,
    name: `an error kind does not reach the lead`,
    from: `error_kind: agent.error_kind,`,
    to: `error_kind: null,`,
  },
  {
    file: PROJECT,
    name: `the uncached input ignores the cached`,
    from: `const fresh = k.input - k.cached_input;`,
    to: `const fresh = k.input;`,
  },
  {
    file: PROJECT,
    name: `a zero prompt side divides`,
    from: `cache_share: promptSide > 0 ? k.cache_read / promptSide : 0,`,
    to: `cache_share: k.cache_read / promptSide,`,
  },
  {
    file: PROJECT,
    name: `cache share leaves the fresh out`,
    from: `const promptSide = fresh + k.cache_creation + k.cache_read;`,
    to: `const promptSide = k.cache_creation + k.cache_read;`,
  },
  {
    file: PROJECT,
    name: `output is left out of the total`,
    from: `total_effective: fresh + k.cache_creation + k.output,`,
    to: `total_effective: fresh + k.cache_creation,`,
  },
  {
    file: PROJECT,
    name: `the tape is not capped`,
    from: `      .slice(-TAPE_CELLS)
`,
    to: ``,
  },
  {
    file: PROJECT,
    name: `the tape takes the oldest`,
    from: `.slice(-TAPE_CELLS)`,
    to: `.slice(0, TAPE_CELLS)`,
  },
  {
    file: PROJECT,
    name: `reads count as thrashing`,
    from: `ops.filter((op) => WRITE_OPS.includes(op)).length >= THRASHING_EDITS`,
    to: `ops.length >= THRASHING_EDITS`,
  },
  {
    file: PROJECT,
    name: `a tally counts ops, not paths`,
    from: `return rows.filter((row) => row.ops.some((op) => ops.includes(op))).length;`,
    to: `return rows.flatMap((row) => row.ops).filter((op) => ops.includes(op)).length;`,
  },
  {
    file: PROJECT,
    name: `an estimated wait reads as exact`,
    from: `waited_estimated: blocks.inferred,`,
    to: `waited_estimated: false,`,
  },
  {
    file: PROJECT,
    name: `the newest block is named`,
    from: `open_block: blocks.open[0]?.subject ?? null,`,
    to: `open_block: blocks.open.at(-1)?.subject ?? null,`,
  },
  {
    file: PROJECT,
    name: `an open block loses its subject`,
    from: `open_block: blocks.open[0]?.subject ?? null,`,
    to: `open_block: null,`,
  },
  {
    file: PROJECT,
    name: `latest is not in the view`,
    from: `latest: agent.latest,`,
    to: `latest: null,`,
  },
  {
    file: PROJECT,
    name: `age is not in the view`,
    from: `age_s: signals.age_s,`,
    to: `age_s: null,`,
  },
  {
    file: PROJECT,
    name: `the block age is lost to the view`,
    from: `      block_s: signals.block_s,
      latest`,
    to: `      block_s: null,
      latest`,
  },
  {
    file: PROJECT,
    name: `the status loses the block age`,
    from: `      block_s: signals.block_s,
      error_kind`,
    to: `      block_s: null,
      error_kind`,
  },
  {
    file: PROJECT,
    name: `an unknown op prints undefined`,
    from: `TAPE[op] ?? ''`,
    to: `TAPE[op]`,
    equivalent: `No op outside the five reaches a tape: normalize only makes those.`,
  },
  {
    file: RESOLVE,
    name: `resolve reads the task`,
    from: `  for (const source of SOURCES) {`,
    to: `  void (arguments[0] as { task_summary?: unknown }).task_summary;
  for (const source of SOURCES) {`,
  },
  { file: RESOLVE, name: `profile beats exact name`, from: "    if (byName !== undefined) return { theme: byName.theme, rung: 'name', source };\n", to: "" },
  {
    file: RESOLVE,
    name: `shipped beats user`,
    from: `const SOURCES: readonly Candidate['source'][] = ['user', 'injected', 'shipped'];`,
    to: `const SOURCES: readonly Candidate['source'][] = ['shipped', 'injected', 'user'];`,
  },
  {
    file: RESOLVE,
    name: `injected beats user`,
    from: `const SOURCES: readonly Candidate['source'][] = ['user', 'injected', 'shipped'];`,
    to: `const SOURCES: readonly Candidate['source'][] = ['injected', 'user', 'shipped'];`,
  },
  {
    file: RESOLVE,
    name: `shipped beats injected`,
    from: `const SOURCES: readonly Candidate['source'][] = ['user', 'injected', 'shipped'];`,
    to: `const SOURCES: readonly Candidate['source'][] = ['user', 'shipped', 'injected'];`,
  },
  {
    file: RESOLVE,
    name: `key before source`,
    from: `  for (const source of SOURCES) {
    const own = candidates.filter((c) => c.source === source);`,
    to: `  for (const source of ['all']) {
    void source;
    const own = SOURCES.flatMap((s) => candidates.filter((c) => c.source === s));`,
  },
  {
    file: RESOLVE,
    name: `the last file in a source wins`,
    from: `const own = candidates.filter((c) => c.source === source);`,
    to: `const own = candidates.filter((c) => c.source === source).reverse();`,
  },
  {
    file: RESOLVE,
    name: `a blank name binds a blank theme`,
    from: `Boolean(name) && theme.agent?.name === name`,
    to: `theme.agent?.name === name`,
  },
  {
    file: RESOLVE,
    name: `a blank profile binds a blank theme`,
    from: `Boolean(profile) && theme.agent?.profile === profile`,
    to: `theme.agent?.profile === profile`,
  },
  { file: RESOLVE, name: `a profile is never read`, from: "    if (byProfile !== undefined) return { theme: byProfile.theme, rung: 'profile', source };\n", to: "" },
  { file: RESOLVE, name: `the archetype is never read`, from: "const typed = agentType === 'default' ? undefined : archetypes.get(agentType);", to: "const typed = undefined as Theme | undefined;" },
  { file: RESOLVE, name: `no default stands behind the archetype`, from: "return { theme: archetypes.get('default') as Theme, rung: null, source: null };", to: "return { theme: undefined as unknown as Theme, rung: null, source: null };" },
  {
    file: ARRANGE,
    name: `ordinals not numbered`,
    from: `out.set(id, count > 1 ? count : null);`,
    to: `out.set(id, null);`,
  },
  {
    file: ARRANGE,
    name: `the first of a name is numbered`,
    from: `out.set(id, count > 1 ? count : null);`,
    to: `out.set(id, count);`,
  },
  {
    file: ARRANGE,
    name: `selection ignored`,
    from: `const chosen = panes.length === 1 ? (panes[0] as PaneRef).id : ui.selected;`,
    to: `const chosen = panes.length === 1 ? (panes[0] as PaneRef).id : undefined;`,
  },
  {
    file: ARRANGE,
    name: `lone agent stays in the grid`,
    from: `const chosen = panes.length === 1 ? (panes[0] as PaneRef).id : ui.selected;`,
    to: `const chosen = ui.selected;`,
  },
  {
    file: ARRANGE,
    name: `finished panes always shrink`,
    from: `if (whole !== null && (live.length === 0 || (apart !== null && whole.tier === apart.tier))) {`,
    to: `if (whole !== null && live.length === 0) {`,
  },
  {
    file: ARRANGE,
    name: `finished panes shrink live ones`,
    from: `if (whole !== null && (live.length === 0 || (apart !== null && whole.tier === apart.tier))) {`,
    to: `if (whole !== null) {`,
  },
  {
    file: ARRANGE,
    name: `oldest finished shown first`,
    from: `return [...panes].sort((a, b) => (b.finished_at ?? 0) - (a.finished_at ?? 0));`,
    to: `return [...panes];`,
  },
  {
    file: ARRANGE,
    name: `overflow not counted`,
    from: `overflow: everyone.length - fits,`,
    to: `overflow: 0,`,
  },
  {
    file: ARRANGE,
    name: `blocked can scroll away`,
    from: `const everyone = [...attentionFirst(live), ...done];`,
    to: `const everyone = [...live, ...done];`,
  },
  {
    file: ARRANGE,
    name: `panes overlap`,
    from: `y: Math.floor(k / wide) * h, w, h }`,
    to: `y: 0, w, h }`,
  },
  {
    file: ARRANGE,
    name: `a grid pane carries a scroll`,
    from: `y: Math.floor(k / wide) * h, w, h }`,
    to: `y: Math.floor(k / wide) * h, w, h, ...(tier.id === (tiers.at(-1) as Tier).id ? { scroll: 0 } : {}) }`,
  },
  {
    file: ARRANGE,
    name: `a strip row carries a scroll`,
    from: `x: 0, y: y + n, w: cols, h: 1 }`,
    to: `x: 0, y: y + n, w: cols, h: 1, scroll: 0 }`,
  },
  {
    file: ARRANGE,
    name: `narrow columns`,
    from: `const wide = Math.ceil(n / down);`,
    to: `const wide = Math.min(across, n);`,
  },
  {
    file: ARRANGE,
    name: `smallest tier first`,
    from: `for (const tier of tiers.slice(1).reverse()) {`,
    to: `for (const tier of tiers.slice(1)) {`,
  },
  {
    file: ARRANGE,
    name: `arrange reads the view`,
    from: `  const row = (tiers[0] as Tier).id;
`,
    to: `  const row = (tiers[0] as Tier).id;
  void panes.map((pane) => (pane as unknown as { tokens?: unknown }).tokens);
`,
  },
  {
    file: ARRANGE,
    name: `selected pane not top tier`,
    from: `tier: (tiers.at(-1) as Tier).id, x: 0, y: 0, w: cols, h, scroll: ui.scroll ?? 0`,
    to: `tier: (tiers[1] as Tier).id, x: 0, y: 0, w: cols, h, scroll: ui.scroll ?? 0`,
  },
  {
    file: ARRANGE,
    name: `spawn order follows arrival`,
    from: `return [...instances.keys()].sort((a, b) => born(a) - born(b) || (a < b ? -1 : a > b ? 1 : 0));`,
    to: `return [...instances.keys()];`,
  },
  {
    file: ARRANGE,
    name: `a spawn tie follows arrival`,
    from: `born(a) - born(b) || (a < b ? -1 : a > b ? 1 : 0)`,
    to: `born(a) - born(b)`,
  },
  {
    file: ARRANGE,
    name: `the selected pane loses its scroll`,
    from: `scroll: ui.scroll ?? 0 }`,
    to: `scroll: 0 }`,
  },
  {
    file: ARRANGE,
    name: `a selected pane fills the screen`,
    from: `const h = rows - room - headed;`,
    to: `const h = rows;`,
  },
  {
    file: ARRANGE,
    name: `beside a selection, attention is forgotten`,
    from: `const shown = [...attentionFirst(rest.filter((p) => p.signal !== 'done')), ...newest(`,
    to: `const shown = [...rest.filter((p) => p.signal !== 'done'), ...newest(`,
  },
  {
    file: ARRANGE,
    name: `beside a selection, the oldest lead`,
    from: `...newest(rest.filter((p) => p.signal === 'done'))];`,
    to: `...rest.filter((p) => p.signal === 'done')];`,
  },
  {
    file: ARRANGE,
    name: `beside a selection, nothing is counted`,
    from: `overflow: rest.length - room,`,
    to: `overflow: 0,`,
  },
  {
    file: ARRANGE,
    name: `a stalled pane needs no attention`,
    from: `const ATTENTION: readonly Signal[] = ['error', 'blocked', 'stalled'];`,
    to: `const ATTENTION: readonly Signal[] = ['error', 'blocked'];`,
  },
  {
    file: ARRANGE,
    name: `an error needs no attention`,
    from: `const ATTENTION: readonly Signal[] = ['error', 'blocked', 'stalled'];`,
    to: `const ATTENTION: readonly Signal[] = ['blocked', 'stalled'];`,
  },
  {
    file: ARRANGE,
    name: `the row tier is the top one`,
    from: `const row = (tiers[0] as Tier).id;`,
    to: `const row = (tiers.at(-1) as Tier).id;`,
  },
  {
    file: ARRANGE,
    name: `finished rows are not counted`,
    from: `overflow: done.length - room,`,
    to: `overflow: 0,`,
  },
  {
    file: ARRANGE,
    name: `finished panes take every row`,
    from: `const room = Math.min(done.length, Math.floor(rows / 3));
  const headed`,
    to: `const room = Math.min(done.length, rows);
  const headed`,
  },
  {
    file: ARRANGE,
    name: `a grid fits by width alone`,
    from: `if (n === 0 || across === 0 || down === 0 || across * down < n) continue;`,
    to: `if (n === 0 || across === 0 || down === 0) continue;`,
  },
  { file: LAYOUT, name: `layout: reads a clock`, from: `const UNRATED = SEVERITY_MARKS.unrated;`, to: `const UNRATED = SEVERITY_MARKS.unrated;
const born = Date.now();` },
  {
    file: LAYOUT,
    name: `layout: branches on the profile`,
    from: `  const regions = entries.map((entry): RegionNode => {`,
    to: `  if (profile.theme_id === 'rams') return { spec: 'agent-pane-tree/0.1', tier: ctx.tier, voice: false, surface: 'theme', regions: [] };
  const regions = entries.map((entry): RegionNode => {`,
  },
  {
    file: LAYOUT,
    name: `layout: omits an absent epigraph`,
    from: `  // Every key is always present. A profile changes values here, never the shape.
  return {
    region: 'header',`,
    to: `  if (!display.epigraph) return { region: 'header', title: display.title } as HeaderNode;
  return {
    region: 'header',`,
  },
  {
    file: LAYOUT,
    name: `layout: header carries a typeface`,
    from: `    ordinal,
    lead:`,
    to: `    ordinal,
    face: (display as Record<string, unknown>)['face'] ?? null,
    lead:`,
  },
  {
    file: LAYOUT,
    name: `layout: colours findings by theme`,
    from: `        return findings(entry, layout, view.findings, view.report);`,
    to: `        return { ...findings(entry, layout, view.findings, view.report), hue: profile.theme_id } as RegionNode;`,
  },
  {
    file: LAYOUT,
    name: `layout: sorts the view in place`,
    from: `  const limit = entry.limit ?? rows.length;
  const shown = rows.slice(0, limit);`,
    to: `  const limit = entry.limit ?? rows.length;
  (rows as unknown[]).reverse();
  const shown = rows.slice(0, limit);`,
  },
  {
    file: LAYOUT,
    name: `layout: keeps memory between calls`,
    from: `function count(value: number): string {
`,
    to: `const CALLS: number[] = [];
function count(value: number): string {
  CALLS.push(value);
  return String(CALLS.length);
`,
  },
  {
    file: LAYOUT,
    name: `layout: theme renames blocked`,
    from: `word: state.word || stopped || themed || signal,`,
    to: `word: themed || state.word || stopped || signal,`,
  },
  { file: LAYOUT, name: `layout: findings print a false zero`, from: `const text = f.state === 'known' ? \`\${f.count}\${f.cut ? '+' : ''} \${COUNT_WORDS.reported}\` : f.state === 'pending' ? COUNT_WORDS.pending : COUNT_WORDS.uncounted;`, to: `const text = \`\${f.count} \${COUNT_WORDS.reported}\`;` },
  { file: LAYOUT, name: `layout: done claims success`, from: `done: { glyph: STATE_MARKS.done, tone: 'neutral', word: STATE_WORDS.done },`, to: `done: { glyph: '✔', tone: 'ok' as Tone, word: STATE_WORDS.done },` },
  {
    file: LAYOUT,
    name: `layout: voice off keeps persona words`,
    from: `const words = plain ? {} : (profile.status_words ?? {});`,
    to: `const words = profile.status_words ?? {};`,
  },
  {
    file: LAYOUT,
    name: `layout: block age dropped`,
    from: `age: signal === 'blocked' ? age(status.block_s) : signal === 'long_tool' || signal === 'stalled' ? age(status.quiet_s) : null,`,
    to: `age: signal === 'long_tool' || signal === 'stalled' ? age(status.quiet_s) : null,`,
  },
  {
    file: LAYOUT,
    name: `layout: ordinal dropped`,
    from: `    ordinal,
    lead:`,
    to: `    ordinal: null,
    lead:`,
  },
  {
    file: LAYOUT,
    name: `layout: stopped meter prints a number`,
    from: `text: t.available ? mark + count(t.total_effective) : '—'`,
    to: `text: mark + count(t.total_effective)`,
  },
  {
    file: LAYOUT,
    name: `layout: stopped meter prints a share`,
    from: `text: t.available ? \`\${Math.round(t.cache_share * 100)}%\` : '—'`,
    to: `text: \`\${Math.round(t.cache_share * 100)}%\``,
  },
  {
    file: LAYOUT,
    name: `layout: hides the tally estimate`,
    from: `estimated: a.tally_estimated,`,
    to: `estimated: false,`,
  },
  {
    file: LAYOUT,
    name: `layout: hides the estimate mark`,
    from: `const mark = t.accuracy === 'exact' ? '' : '~';`,
    to: `const mark = '';`,
  },
  {
    file: LAYOUT,
    name: `layout: cache_read joins the bar`,
    from: `    ['thinking', t.thinking],
  ];`,
    to: `    ['thinking', t.thinking],
    ['cache_read', t.cache_read],
  ];`,
  },
  {
    file: LAYOUT,
    name: `layout: the tree carries a change tick`,
    from: `    surface: layout.surface ?? 'theme',
    regions,`,
    to: `    surface: layout.surface ?? 'theme',
    changed: [],
    regions,`,
  },
  {
    file: LAYOUT,
    name: `layout: counts thinking twice`,
    from: `['output', t.output - t.thinking],`,
    to: `['output', t.output],`,
  },
  {
    file: LAYOUT,
    name: `layout: ignores the tier`,
    from: `const tier = layout.tiers.find(({ id }) => id === ctx.tier);`,
    to: `const tier = layout.tiers.at(-1) as LayoutTier;`,
  },
  { file: LAYOUT, name: `layout: drops the sprite level`, from: "sprite: { level: entry.sprite ?? 'small',", to: "sprite: { level: 'small'," },
  {
    file: LAYOUT,
    name: `title ignores the harness name`,
    from: `title: display.title || (NAMELESS.includes(name) ? 'Agent' : name),`,
    to: `title: display.title || 'Agent',`,
  },
  {
    file: LAYOUT,
    name: `title prints a placeholder`,
    from: `title: display.title || (NAMELESS.includes(name) ? 'Agent' : name),`,
    to: `title: display.title || name,`,
  },
  {
    file: LAYOUT,
    name: `title beats the theme`,
    from: `title: display.title || (NAMELESS.includes(name) ? 'Agent' : name),`,
    to: `title: NAMELESS.includes(name) ? (display.title || 'Agent') : name,`,
  },
  {
    file: LAYOUT,
    name: `an unknown name reads as a name`,
    from: `const NAMELESS: readonly string[] = ['?', 'unknown'];`,
    to: `const NAMELESS: readonly string[] = ['?'];`,
  },
  {
    file: LAYOUT,
    name: `a question mark reads as a name`,
    from: `const NAMELESS: readonly string[] = ['?', 'unknown'];`,
    to: `const NAMELESS: readonly string[] = ['unknown'];`,
  },
  {
    file: LAYOUT,
    name: `error keeps the theme's lead`,
    from: `lead: (signal === 'error' ? status.error_kind : null) || display.epigraph || null,`,
    to: `lead: display.epigraph || null,`,
  },
  {
    file: LAYOUT,
    name: `a stale kind takes the lead`,
    from: `lead: (signal === 'error' ? status.error_kind : null) || display.epigraph || null,`,
    to: `lead: status.error_kind || display.epigraph || null,`,
  },
  {
    file: LAYOUT,
    name: `an error with no kind loses the epigraph`,
    from: `lead: (signal === 'error' ? status.error_kind : null) || display.epigraph || null,`,
    to: `lead: signal === 'error' ? status.error_kind : display.epigraph || null,`,
  },
  {
    file: LAYOUT,
    name: `the error kind leaves the status`,
    from: `      error_kind: status.error_kind,
      stop:`,
    to: `      error_kind: null,
      stop:`,
  },
  {
    file: LAYOUT,
    name: `the stop cause is dropped`,
    from: `      stop: status.stop,
`,
    to: `      stop: null,
`,
  },
  {
    file: LAYOUT,
    name: `every block age shows`,
    from: `age: signal === 'blocked' ? age(status.block_s) : signal === 'long_tool' || signal === 'stalled' ? age(status.quiet_s) : null,`,
    to: `age: age(status.block_s),`,
  },
  {
    file: LAYOUT,
    name: `a zero age reads as none`,
    from: `if (seconds === null) return null;`,
    to: `if (!seconds) return null;`,
  },
  {
    file: LAYOUT,
    name: `a minute reads as seconds`,
    from: `if (seconds < 60) return \`\${seconds}s\`;`,
    to: `if (seconds <= 60) return \`\${seconds}s\`;`,
  },
  {
    file: LAYOUT,
    name: `an hour reads as minutes`,
    from: `return seconds < 3600 ?`,
    to: `return seconds <= 3600 ?`,
  },
  {
    file: LAYOUT,
    name: `minutes round up`,
    from: `\`\${Math.floor(seconds / 60)}m\``,
    to: `\`\${Math.ceil(seconds / 60)}m\``,
  },
  {
    file: LAYOUT,
    name: `hours round up`,
    from: `\`\${Math.floor(seconds / 3600)}h\``,
    to: `\`\${Math.ceil(seconds / 3600)}h\``,
  },
  {
    file: LAYOUT,
    name: `a thousand prints whole`,
    from: `if (value < 1000) return String(value);`,
    to: `if (value <= 1000) return String(value);`,
  },
  {
    file: LAYOUT,
    name: `a million prints in thousands`,
    from: `if (value < 999_950) return`,
    to: `if (value < 1_000_000) return`,
  },
  {
    file: LAYOUT,
    name: `the layout's labels are ignored`,
    from: `return layout.labels?.[key] ?? DEFAULT_LABELS[key];`,
    to: `return DEFAULT_LABELS[key];`,
  },
  {
    file: LAYOUT,
    name: `a meter of nothing divides by zero`,
    from: `const whole = parts.reduce((sum, [, value]) => sum + value, 0) || 1;`,
    to: `const whole = parts.reduce((sum, [, value]) => sum + value, 0);`,
  },
  {
    file: LAYOUT,
    name: `the total prints its parts`,
    from: `total: { value: t.total_effective, text:`,
    to: `total: { value: t.total_effective + t.cache_read, text:`,
  },
  {
    file: LAYOUT,
    name: `the ledger hides what it left`,
    from: `more: Math.max(0, rows.length - limit),`,
    to: `more: 0,`,
  },
  {
    file: LAYOUT,
    name: `the ledger counts what it showed`,
    from: `    count: rows.length,
    rows: shown,`,
    to: `    count: Math.min(rows.length, limit),
    rows: shown,`,
  },
  {
    file: LAYOUT,
    name: `the ledger goes negative`,
    from: `more: Math.max(0, rows.length - limit),`,
    to: `more: rows.length - limit,`,
  },
  {
    file: LAYOUT,
    name: `the ledger ignores its limit`,
    from: `const shown = rows.slice(0, limit);`,
    to: `const shown = rows;`,
  },
  {
    file: LAYOUT,
    name: `findings ignore their limit`,
    from: `rows: sorted.slice(0, limit).map(`,
    to: `rows: sorted.map(`,
  },
  { file: LAYOUT, name: `unrated reads as medium`, from: `const UNRATED = SEVERITY_MARKS.unrated;`, to: `const UNRATED = SEVERITY_MARKS.medium;` },
  {
    file: LAYOUT,
    name: `the wait hides its estimate`,
    from: `\`\${a.waited_estimated ? '~' : ''}\${(a.waited_ms / 1000).toFixed(1)}s\``,
    to: `\`\${(a.waited_ms / 1000).toFixed(1)}s\``,
  },
  {
    file: LAYOUT,
    name: `no hooks prints a zero wait`,
    from: `const waited = a.waited_ms === null ? '—' :`,
    to: `const waited = !a.waited_ms ? '—' :`,
  },
  {
    file: LAYOUT,
    name: `the wait prints in milliseconds`,
    from: `(a.waited_ms / 1000).toFixed(1)`,
    to: `a.waited_ms.toFixed(1)`,
  },
  {
    file: LAYOUT,
    name: `no report reads as ready`,
    from: `ready: r?.ready ?? false,`,
    to: `ready: r?.ready ?? true,`,
  },
  {
    file: LAYOUT,
    name: `the tally leaves its group`,
    from: `    tally: {
      tool_calls: a.tool_calls,`,
    to: `    bash: a.bash,
    tally: {
      tool_calls: a.tool_calls,`,
  },
  {
    file: LAYOUT,
    name: `the surface is always the theme's`,
    from: `surface: layout.surface ?? 'theme',`,
    to: `surface: 'theme',`,
  },
  {
    file: LAYOUT,
    name: `every tier has a voice`,
    from: `voice: Boolean(tier.voice) && (layout.voice ?? true),`,
    to: `voice: layout.voice ?? true,`,
  },
  {
    file: LAYOUT,
    name: `voice off leaves the tree a voice`,
    from: `voice: Boolean(tier.voice) && (layout.voice ?? true),`,
    to: `voice: Boolean(tier.voice),`,
  },
  {
    file: LAYOUT,
    name: `a region defaults to inline`,
    from: `    region: 'counters',
    mode: entry.mode ?? 'full',`,
    to: `    region: 'counters',
    mode: entry.mode ?? 'inline',`,
  },
  {
    file: PAINT,
    name: `title can hide state`,
    from: `const name = who(header, width - cells(status) - GAP.length);`,
    to: `const name = \`\${header.glyph} \${header.title}\`;`,
  },
  {
    file: PAINT,
    name: `row can hide state`,
    from: `const name = who(header, title);`,
    to: `const name = \`\${header.glyph} \${header.title}\`;`,
  },
  {
    file: PAINT,
    name: `paint ignores width`,
    from: `if (drawn === null || band === undefined) return { lines: lines.map((line) => fitLine(line, width)) };`,
    to: `if (drawn === null || band === undefined) return { lines: lines.map((line) => (typeof line === 'string' ? { text: line, spans: [] } : line)) };`,
  },
  {
    file: REGIONS,
    name: `other unpainted`,
    from: `Object.entries({ bash, mcp, other })`,
    to: `Object.entries({ bash, mcp })`,
  },
  {
    file: REGIONS,
    name: `bare zero beside uncounted calls`,
    from: `, ...uncounted.map(([kind, calls]) => counted(\`+\${mark}\${calls}\`, kind))]`,
    to: `]`,
  },
  {
    file: REGIONS,
    name: `uncounted calls unmarked`,
    from: `counted(\`+\${mark}\${calls}\`, kind)`,
    to: `counted(\`+\${calls}\`, kind)`,
  },
  {
    file: REGIONS,
    name: `block age not painted`,
    from: `['⏸', String(open), blockAge]`,
    to: `['⏸', String(open), null]`,
  },
  {
    file: REGIONS,
    name: `tally mark not painted`,
    from: `const mark = estimated ? '~' : '';`,
    to: `const mark = '';`,
  },
  {
    file: REGIONS,
    name: `every tally is marked`,
    from: `const mark = estimated ? '~' : '';`,
    to: `const mark = '~';`,
  },
  {
    file: PAINT,
    name: `a row keeps its cache share under the step`,
    from: `width >= ROW_CACHE_FROM ? cacheText(meter) : undefined,`,
    to: `cacheText(meter),`,
  },
  {
    file: PAINT,
    name: `a row keeps its findings under the step`,
    from: `width >= ROW_FINDINGS_FROM ? found?.brief : undefined,`,
    to: `found?.brief,`,
  },
  {
    file: PAINT,
    name: `the cache step moves down`,
    from: `const ROW_CACHE_FROM = 72;`,
    to: `const ROW_CACHE_FROM = 71;`,
  },
  {
    file: PAINT,
    name: `the cache step moves up`,
    from: `const ROW_CACHE_FROM = 72;`,
    to: `const ROW_CACHE_FROM = 73;`,
  },
  {
    file: PAINT,
    name: `the findings step moves down`,
    from: `const ROW_FINDINGS_FROM = 60;`,
    to: `const ROW_FINDINGS_FROM = 59;`,
  },
  {
    file: PAINT,
    name: `the findings step moves up`,
    from: `const ROW_FINDINGS_FROM = 60;`,
    to: `const ROW_FINDINGS_FROM = 61;`,
  },
  {
    file: REGIONS,
    name: `the title clips the ordinal`,
    from: `return join([fitLine(name, limit - cells(number)), ' ', marked(\`#\${ordinal}\`, 'accent')], '');`,
    to: `return fitLine(marked(name.text + number, 'accent'), limit);`,
  },
  {
    file: REGIONS,
    name: `the ordinal is lost`,
    from: `const number = ordinal === null ? '' : \` #\${ordinal}\`;`,
    to: `const number = '';`,
  },
  {
    file: REGIONS,
    name: `no glyph prints null`,
    from: `glyph === null ? title : \`\${glyph} \${title}\``,
    to: `\`\${glyph} \${title}\``,
  },
  {
    file: PAINT,
    name: `findings go before the cache share`,
    from: `const tries = [[total, cache, found], [total, found], [total]];`,
    to: `const tries = [[total, cache, found], [total, cache], [total]];`,
  },
  {
    file: PAINT,
    name: `a fact is cut, not dropped`,
    from: `return tries.map((parts) => join(parts.filter((part) => part !== undefined))).find((line) => cells(line.text) <= room) ?? plain();`,
    to: `return join((tries[0] as (Part | undefined)[]).filter((part) => part !== undefined));`,
  },
  {
    file: PAINT,
    name: `the total never drops`,
    from: `?? plain();
}

/** The cache share`,
    to: `?? join([total as Part]);
}

/** The cache share`,
  },
  {
    file: PAINT,
    name: `a row prints status in capitals`,
    from: `StyledLine {
  const status = state(header, false, width);`,
    to: `StyledLine {
  const status = state(header, true, width);`,
  },
  {
    file: PAINT,
    name: `a tile prints status as worded`,
    from: `function headerLine(header: HeaderNode, width: number): StyledLine {
  const status = state(header, true, width);`,
    to: `function headerLine(header: HeaderNode, width: number): StyledLine {
  const status = state(header, false, width);`,
  },
  {
    file: REGIONS,
    name: `the status loses its age`,
    from: `const full = [status.glyph, word, status.age].filter((part) => part !== null).join(' ');`,
    to: `const full = [status.glyph, word].join(' ');`,
  },
  {
    file: REGIONS,
    name: `the title's floor drops`,
    from: `const TITLE_FLOOR = 8;`,
    to: `const TITLE_FLOOR = 0;`,
  },
  {
    file: PAINT,
    name: `cells are code points`,
    from: `const title = width - cells(status) - GAP.length - (shown.text === '' ? 0 : cells(shown.text) + GAP.length);`,
    to: `const title = width - status.length - GAP.length - (shown.text === '' ? 0 : shown.text.length + GAP.length);`,
  },
  {
    file: PAINT,
    name: `an empty facts line keeps its gap`,
    from: `(shown.text === '' ? 0 : cells(shown.text) + GAP.length)`,
    to: `(cells(shown.text) + GAP.length)`,
  },
  {
    file: REGIONS,
    name: `the action hides its age`,
    from: `const [mark, what, when] = open === null ? ['›', latest ?? '—', age] :`,
    to: `const [mark, what, when] = open === null ? ['›', latest ?? '—', null] :`,
  },
  {
    file: REGIONS,
    name: `the open block is ignored`,
    from: `const [mark, what, when] = open === null ?`,
    to: `const [mark, what, when] = true ?`,
  },
  {
    file: REGIONS,
    name: `no action prints null`,
    from: `latest ?? '—'`,
    to: `String(latest)`,
  },
  {
    file: PAINT,
    name: `a row's line can overrun`,
    from: `    return { lines: [fitLine(line, width)] };`,
    to: `    return { lines: [typeof line === 'string' ? { text: line, spans: [] } : line] };`,
  },
  {
    file: PAINT,
    name: `a tile drops its findings`,
    from: `facts(region.total.text, cacheText(region), inline?.brief, width)`,
    to: `facts(region.total.text, cacheText(region), undefined, width)`,
  },
  {
    file: PAINT,
    name: `a card loses its findings line`,
    from: `        else if (region.mode === 'line') lines.push(findingsLine(region, width));
`,
    to: ``,
  },
  {
    file: PAINT,
    name: `a card's findings drop the top row`,
    from: `return top === undefined || room < 3 ? text :`,
    to: `return true ? text :`,
  },
  {
    file: PAINT,
    name: `a tile drops its counters`,
    from: `        lines.push(...(region.mode === 'full' ? countersFull(region, cap, width) : countersLines(region, width, rows !== undefined && lines.length + 2 + reserve <= rows)));
`,
    to: ``,
  },
  {
    file: PAINT,
    name: `the facts' room counts code points`,
    from: `const room = width - cells(status) - TITLE_FLOOR - 2 * GAP.length;`,
    to: `const room = width - status.length - TITLE_FLOOR - 2 * GAP.length;`,
  },
  {
    file: PAINT,
    name: `a tile's title counts code points`,
    from: `const name = who(header, width - cells(status) - GAP.length);`,
    to: `const name = who(header, width - status.length - GAP.length);`,
  },
  {
    file: PAINT,
    name: `the tally is not measured`,
    from: `const shared = cells(tally.text) + GAP.length + ACTION_FLOOR <= width;`,
    to: `const shared = true;`,
  },
  {
    file: REGIONS,
    name: `the action loses its floor`,
    from: `const ACTION_FLOOR = 12;`,
    to: `const ACTION_FLOOR = 11;`,
  },
  {
    file: REGIONS,
    name: `the action's floor grows`,
    from: `const ACTION_FLOOR = 12;`,
    to: `const ACTION_FLOOR = 13;`,
  },
  {
    file: PAINT,
    name: `a spare row goes unused`,
    from: `rows !== undefined && lines.length + 2 + reserve <= rows`,
    to: `false`,
  },
  {
    file: PAINT,
    name: `the action takes a row it hasn't got`,
    from: `rows !== undefined && lines.length + 2 + reserve <= rows`,
    to: `rows !== undefined && lines.length + 1 + reserve <= rows`,
  },
  {
    file: PAINT,
    name: `a spare row prints a tally too wide for it`,
    from: `if (spare) return cells(tally.text) <= width ? [tally, action] : [action];`,
    to: `if (spare) return [tally, action];`,
  },
  {
    file: PAINT,
    name: `a spare row leaves the action beside the tally`,
    from: `if (spare) return cells(tally.text) <= width ? [tally, action] : [action];`,
    to: `if (spare) return [join([tally, action])];`,
  },
  {
    file: COMPOSE,
    name: `compose skips the backstop`,
    from: `for (const char of clean(text, row.length)) {`,
    to: `for (const char of text) {`,
  },
  {
    file: COMPOSE,
    name: `scroll ignored`,
    from: `const from = Math.min(pane.scroll ?? 0, Math.max(0, pane.lines.length - (h - 2)));`,
    to: `const from = 0;`,
  },
  {
    file: COMPOSE,
    name: `panes cover the view line`,
    from: `    const y = pane.y + 1;
`,
    to: `    const y = pane.y;
`,
  },
  {
    file: COMPOSE,
    name: `scroll runs past the last line`,
    from: `Math.min(pane.scroll ?? 0, Math.max(0, pane.lines.length - (h - 2)))`,
    to: `pane.scroll ?? 0`,
  },
  {
    file: COMPOSE,
    name: `the strip's mark eats the row`,
    from: `return h === 1 ? { width: w - 2, rows: 1 }`,
    to: `return h === 1 ? { width: w, rows: 1 }`,
  },
  {
    file: COMPOSE,
    name: `a box's rows include its border`,
    from: `{ width: w - 2, rows: h - 2 };`,
    to: `{ width: w - 2, rows: h };`,
  },
  {
    file: COMPOSE,
    name: `a box's width includes its border`,
    from: `: { width: w - 2, rows: h - 2 };`,
    to: `: { width: w, rows: h - 2 };`,
  },
  {
    file: COMPOSE,
    name: `content runs over the border`,
    from: `const [text, spans] = fitted(shown[k - 1] ?? '', space.width, pane.spans?.[from + k - 1]);`,
    to: `const [text, spans] = [shown[k - 1] ?? '', pane.spans?.[from + k - 1]];`,
  },
  {
    file: COMPOSE,
    name: `the sides are drawn first`,
    from: `      put(canvas, marks, x + 1, y + k, text, spans);
      put(canvas, marks, x, y + k, '│');
      put(canvas, marks, x + w - 1, y + k, '│');`,
    to: `      put(canvas, marks, x, y + k, '│');
      put(canvas, marks, x + w - 1, y + k, '│');
      put(canvas, marks, x + 1, y + k, shown[k - 1] ?? '');`,
  },
  {
    file: COMPOSE,
    name: `a strip runs over its neighbour`,
    from: `fitted(pane.lines[0] ?? '', space.width, pane.spans?.[0])`,
    to: `[pane.lines[0] ?? '', pane.spans?.[0]]`,
  },
  {
    file: COMPOSE,
    name: `the view line runs on`,
    from: `const [top, topSpans] = fitted(line, cols, header);`,
    to: `const [top, topSpans] = [line, header ?? []];`,
  },
  {
    file: COMPOSE,
    name: `characters are cells`,
    from: `const size = cells(char);`,
    to: `const size = char === '' ? 0 : 1;`,
  },
  {
    file: COMPOSE,
    name: `a wide character's half survives`,
    from: `  if (row[at] === '' && at > 0) {
    row[at - 1] = ' ';
    marks[at - 1] = null;
  }
`,
    to: ``,
  },
  {
    file: COMPOSE,
    name: `a wide character's tail survives`,
    from: `  if (at + 1 < row.length && row[at + 1] === '' && cells(row[at] as string) === 2) {
    row[at + 1] = ' ';
    marks[at + 1] = null;
  }
`,
    to: ``,
  },
  {
    file: COMPOSE,
    name: `a wide character keeps no continuation`,
    from: `if (size === 2) set(row, marks, at + 1, '', mark);`,
    to: ``,
  },
  {
    file: COMPOSE,
    name: `half a character at the edge`,
    from: `if (at >= 0 && at < row.length) set(row, marks, at, ' ', null);`,
    to: ``,
  },
  {
    file: COMPOSE,
    name: `a combining mark takes a frame cell`,
    from: `    if (size === 0) {
`,
    to: `    if (size === -1) {
`,
  },
  {
    file: COMPOSE,
    name: `the cursor never shows on a strip`,
    from: `pane.id === cursor ? '▸ ' : '  '`,
    to: `'  '`,
  },
  {
    file: COMPOSE,
    name: `the cursor never shows on a box`,
    from: `pane.id === cursor ? '━' : '─'`,
    to: `'─'`,
  },
  {
    file: COMPOSE,
    name: `the bottom border is missed`,
    from: `put(canvas, marks, x, y + h - 1, \`└\${below(pane.lines.length - from - (h - 2), w - 2, line, pane.bottom)}┘\`);`,
    to: ``,
  },
  {
    file: COMPOSE,
    name: `the right side is missed`,
    from: `      put(canvas, marks, x + w - 1, y + k, '│');
`,
    to: ``,
  },
  {
    file: COMPOSE,
    name: `trailing space kept`,
    from: `return canvas.chars.map((row) => row.join('').trimEnd());`,
    to: `return canvas.chars.map((row) => row.join(''));`,
  },
  { file: LAYOUT, name: `an unthemed long tool prints its signal name`, from: `long_tool: { glyph: STATE_MARKS.long_tool, tone: 'neutral', word: STATE_WORDS.long_tool },`, to: `long_tool: { glyph: STATE_MARKS.long_tool, tone: 'neutral', word: null },` },
  {
    file: FRAME,
    name: `a session's end is not applied`,
    from: `const agent = atEnd(raw, facts.ends);`,
    to: `const agent = raw;`,
  },
  {
    file: FRAME,
    name: `the view line takes the whole screen`,
    from: `{ cols: viewport.cols, rows: viewport.rows - 1 }`,
    to: `{ cols: viewport.cols, rows: viewport.rows }`,
  },
  {
    file: FRAME,
    name: `a failed pane stops the frame`,
    from: `    } catch {
      const name`,
    to: `    } catch (error) {
      throw error;
      const name`,
  },
  {
    file: FRAME,
    name: `a failed pane is silent`,
    from: `lines: [\`\${typeof name === 'string' ? name : 'Agent'}  pane failed\`]`,
    to: `lines: []`,
  },
  {
    file: FRAME,
    name: `panes paint at their outside`,
    from: `const space = placement.tier === rowTier && columns !== undefined ? { ...inner(placement), columns } : inner(placement);`,
    to: `const space = placement.tier === rowTier && columns !== undefined ? { width: placement.w, columns } : { width: placement.w };`,
  },
  { file: FRAME, name: `the ordinal is dropped`, from: "{ tier, ordinal: numbers.get(id) ?? null,", to: "{ tier, ordinal: null," },
  {
    // Re-anchored by DA-3: the counts moved out of `frame()` into `derive.ts`'s `agentCounts` (DB-28).
    file: DERIVE,
    name: `finished counts as running`,
    from: `return { running: instances.size - stopped, finished: stopped };`,
    to: `return { running: instances.size, finished: 0 };`,
  },
  {
    file: FRAME,
    name: `the session's end goes unsaid`,
    from: `...(gone === null ? [] : [{ kind: 'ended', text: \`session ended: \${gone.reason}\` }])`,
    to: ``,
  },
  {
    file: FRAME,
    name: `replay goes unsaid`,
    from: `replaying: status.replaying,`,
    to: `replaying: false,`,
  },
  {
    file: FRAME,
    name: `overflow goes unsaid`,
    from: `hidden: plan.overflow,`,
    to: `hidden: 0,`,
  },
  {
    file: FRAME,
    name: `painted counts are lost`,
    from: `painted: new Map(placed.filter(({ id }) => id !== '').map(({ id, lines }) => [id, lines.length])),`,
    to: `painted: new Map(),`,
  },
  {
    file: PIPELINE,
    name: `a normalize failure is fatal`,
    from: `      } catch {
        // The record is what failed`,
    to: `      } catch (error) {
        throw error;
        // The record is what failed`,
  },
  {
    file: PIPELINE,
    name: `a nameless failure is fatal`,
    from: `const agent = typeof named === 'string' ? named : 'unknown';`,
    to: `const agent = (record as { payload: { agent_id: string } }).payload.agent_id;`,
  },
  {
    file: TTY,
    name: `fold skips go unmarked`,
    from: `for (const part of [skipped, pipeline.facts.skipped, pipeline.failed]) add(all, part);`,
    to: `for (const part of [skipped, pipeline.failed]) add(all, part);`,
  },
  {
    file: TTY,
    name: `normalize skips go unmarked`,
    from: `for (const part of [skipped, pipeline.facts.skipped, pipeline.failed]) add(all, part);`,
    to: `for (const part of [skipped, pipeline.facts.skipped]) add(all, part);`,
  },
  {
    file: TTY,
    name: `skips overwrite instead of adding`,
    from: `into.set(id, (into.get(id) ?? 0) + n);`,
    to: `into.set(id, n);`,
  },
  { file: TTY, name: `no hooks waits for an agent (the pre-D151 rule)`, from: "      ...this.surround.noHooks(),\n", to: "      ...(this.pipeline.facts.instances.size > 0 ? this.surround.noHooks() : []),\n" },
  { file: TTY, name: `no hooks never said`, from: "      ...this.surround.noHooks(),\n", to: "" },
  {
    file: TTY,
    name: `the label passes unclean`,
    from: `options.label === undefined ? binding.label : clean(options.label, LABEL_CAP)`,
    to: `options.label === undefined ? binding.label : options.label`,
    equivalent: `\`compose\` cleans every character and \`viewLine\` caps the label at 24 cells, so the screen can't differ; kept because §8.4.6 says a label is cleaned like a name`,
  },
  {
    file: TTY,
    name: `plain is ignored`,
    from: `options.plain === true ? { ...DEFAULT_LAYOUT, voice: false } : DEFAULT_LAYOUT`,
    to: `DEFAULT_LAYOUT`,
  },
  {
    file: TTY,
    name: `the terminal is never given back`,
    from: `      screen.write(io.mouse === true ? MOUSE_OFF + LEAVE : LEAVE);
`,
    to: ``,
  },
  {
    file: TTY,
    name: `raw mode stays on`,
    from: `    if (keyboard.isTTY) attempt(() => keyboard.setRawMode(false));
`,
    to: ``,
  },
  {
    file: TTY,
    name: `stop runs twice`,
    from: `    if (over) return;
    over = true;`,
    to: `    over = true;`,
  },
  {
    file: INTERACT,
    name: `ctrl-c doesn't quit`,
    from: `  '\\u0003': 'quit',
`,
    to: ``,
  },
  {
    file: INTERACT,
    name: `any key quits`,
    from: `const press = Object.hasOwn(SINGLE, char) ? SINGLE[char] : undefined;`,
    to: `const press = 'quit';`,
  },
  { file: TTY, name: `a resize waits for the tick`, from: "    lastRows = undefined;\n    draw();\n  });", to: "    lastRows = undefined;\n  });" },
  {
    file: TTY,
    name: `replay draws every poll`,
    from: `if ((replaying && due) || (!replaying && ((changed && !more) || due || wasReplaying))) draw();`,
    to: `if (replaying || changed || due || wasReplaying) draw();`,
  },
  {
    file: TTY,
    name: `live never redraws to age`,
    from: `if ((replaying && due) || (!replaying && ((changed && !more) || due || wasReplaying))) draw();`,
    to: `if ((replaying && due) || (!replaying && ((changed && !more) || wasReplaying))) draw();`,
  },
  {
    file: TTY,
    name: `the poll waits while there is more`,
    from: `pending = io.later(tick, more ? 0 : POLL_MS);`,
    to: `pending = io.later(tick, POLL_MS);`,
  },
  {
    file: TTY,
    name: `live polls at once`,
    from: `pending = io.later(tick, more ? 0 : POLL_MS);`,
    to: `pending = io.later(tick, 0);`,
  },
  {
    file: TTY,
    name: `a failure is thrown, not kept`,
    from: `      failure = error;
      stop(1);`,
    to: `      stop(1);
      throw error;`,
  },
  {
    file: TTY,
    name: `the cursor stays visible`,
    from: `const ENTER = '\\u001b[?1049h\\u001b[?25l';`,
    to: `const ENTER = '\\u001b[?1049h';`,
  },
  {
    file: TTY,
    name: `the poll is slow`,
    from: `export const POLL_MS = 250;`,
    to: `export const POLL_MS = 1000;`,
  },
  {
    file: TTY,
    name: `the hand-over drops failed (DA-1)`,
    from: `const failed = [...this.pipeline.failed.values()].reduce(`,
    to: `const failed = [...new Map<string, number>().values()].reduce(`,
  },
  {
    file: TTY,
    name: `a seed ui is ignored (DA-1)`,
    from: `this.ui = seed.ui ?? {};`,
    to: `this.ui = {};`,
  },
  {
    file: TTY,
    name: `a given surround is ignored (DA-1)`,
    from: `this.surround = seed.surround ?? new Surround(`,
    to: `this.surround = new Surround(`,
  },
  {
    file: TTY,
    name: `a view ticks a surround it was given (DA-1)`,
    from: `if (this.ownSurround) this.surround.tick();`,
    to: `this.surround.tick();`,
  },
  {
    file: TTY,
    name: `a view never ticks its own surround (DA-1)`,
    from: `if (this.ownSurround) this.surround.tick();`,
    to: ``,
  },
  {
    file: OPEN_PANE,
    name: `the report line prints a title`,
    from: `rule(cap, [report.size, store, id])`,
    to: `rule(String((report as unknown as { title?: unknown }).title), [report.size, store, id])`,
  },
  {
    file: OPEN_PANE,
    name: `closing line ignores voice`,
    from: "voiced && look.closing !== null ?",
    to: "look.closing !== null ?",
  },
  {
    file: OPEN_PANE,
    name: `report body lost`,
    from: "return [reportRule(report, cap, width), ...lines, ...closing];",
    to: "return [reportRule(report, cap, width), ...closing];",
  },
  {
    file: REGIONS,
    name: `bar drifts from its width`,
    from: `  for (const n of order.slice(0, width - got.reduce((sum, g) => sum + g, 0))) got[n] = (got[n] as number) + 1;
`,
    to: ``,
  },
  {
    file: REGIONS,
    name: `expanded tally unmarked`,
    from: `  const mark = counters.tally.estimated ? '~' : '';
  return { calls`,
    to: `  const mark = '';
  return { calls`,
  },
  {
    file: REGIONS,
    name: `expanded pane loses the action`,
    from: `, join([INDENT, doing(counters, width - INDENT.length)], '')];`,
    to: `];`,
  },
  {
    file: REGIONS,
    name: `voice leaks to small tiers`,
    from: `const own = tree.voice && CAPTIONED.has(region.region) ? look.labels[region.region as Captioned] : undefined;`,
    to: `const own = CAPTIONED.has(region.region) ? look.labels[region.region as Captioned] : undefined;`,
  },
  {
    file: REGIONS,
    name: `the meter takes a caption`,
    from: `const own = tree.voice && CAPTIONED.has(region.region) ? look.labels[region.region as Captioned] : undefined;`,
    to: `const own = tree.voice ? look.labels[region.region as Captioned] : undefined;`,
  },
  {
    file: REGIONS,
    name: `the expanded tally is cut`,
    from: `...(cells(tally.text) + INDENT.length <= width ? [join([INDENT, tally], '')] : [])`,
    to: `join([INDENT, tally], '')`,
  },
  { file: REGIONS, name: `the expanded tally rides the calls line`, from: `  const capped = whole([marked(cap, 'accent'), calls, waited], width)`, to: `  const capped = whole([marked(cap, 'accent'), calls, tallyText(counters.tally), waited], width)` },
  {
    file: REGIONS,
    name: `a part is cut, not dropped`,
    from: `    if (cells(line.text) <= width) return line;
  }
  return plain();`,
    to: `    if (cells(line.text) <= width) return line;
  }
  return join(parts, gap);`,
  },
  {
    file: REGIONS,
    name: `the full header drops the version`,
    from: `const version = header.version === null ? plain() : join([' ', marked(header.version, 'muted')], '');`,
    to: `const version = { text: '', spans: [] };`,
  },
  {
    file: REGIONS,
    name: `the full header drops the lead`,
    from: `const lead = said === null ? [] : [said];`,
    to: `const lead: string[] = [];`,
  },
  {
    file: REGIONS,
    name: `the name repeats the title`,
    from: `const name = header.name === header.title ? [] : [marked(header.name, 'muted')];`,
    to: `const name = [marked(header.name, 'muted')];`,
  },
  {
    file: REGIONS,
    name: `the full header drops the task`,
    from: `...(header.task === null ? [] : [styled(header.task)])`,
    to: ``,
  },
  {
    file: REGIONS,
    name: `status leaves the right edge`,
    from: `const at = (left.text === '' ? 0 : cells(left.text) + Math.max(GAP.length, width - cells(left.text) - cells(clock) - cells(status))) + cells(clock);`,
    to: `const at = (left.text === '' ? 0 : cells(left.text) + GAP.length) + cells(clock);`,
  },
  {
    file: REGIONS,
    name: `the bar has no floor`,
    from: `Math.max(0, Math.min(width, span))`,
    to: `Math.min(width, span)`,
  },
  {
    file: REGIONS,
    name: `remainders go to the last`,
    from: `|| a - b);`,
    to: `|| b - a);`,
  },
  {
    file: REGIONS,
    name: `a stopped meter draws a bar`,
    from: `  if (!meter.available) return [head];
`,
    to: ``,
  },
  {
    file: REGIONS,
    name: `the legend shows empty parts`,
    from: `const parts = segments.filter((s) => s.value > 0);`,
    to: `const parts = segments;`,
  },
  {
    file: REGIONS,
    name: `a path keeps its start`,
    from: `\`\${INDENT}\${fitTail(path, room)}\${GAP}\${marks}\``,
    to: `\`\${INDENT}\${fit(path, room)}\${GAP}\${marks}\``,
  },
  {
    file: REGIONS,
    name: `thrashing goes unmarked`,
    from: `const marks = \`\${tape}\${thrashing ? ' ⚠' : ''}\`;`,
    to: `const marks = tape;`,
  },
  {
    file: REGIONS,
    name: `the ledger hides what it left out`,
    from: `const more = ledger.more > 0 ? [join([INDENT, counted(\`+\${ledger.more}\`, 'more')], '')] : [];`,
    to: `const more: StyledLine[] = [];`,
  },
  {
    file: PAINT,
    name: `a card cuts its count`,
    from: `  if (cells(text) > width) return '';
`,
    to: ``,
  },
  {
    file: OPEN_PANE,
    name: `a report shows no verdict`,
    from: "...(verdict === null ? [] : [verdict]), ...(found",
    to: "...(found",
  },
  {
    file: OPEN_PANE,
    name: `a waiting report shows its id`,
    from: `  if (!report.ready) return [join([marked(cap, 'accent'), '—']), ...lines];
`,
    to: ``,
  },
  { file: PAINT, name: `the full header is the line header`, from: "region.mode === 'full' ? (tree.tier === STANDARD_TIER", to: "false ? (tree.tier === STANDARD_TIER" },
  {
    file: REGIONS,
    name: `the action age is cut`,
    from: `if (room >= 1) return join([drawn, \` \${fit(what, room)}\${tail}\`], '');`,
    to: `if (room >= 1) return join([drawn, fit(\` \${what}\${tail}\`, width - cells(mark))], '');`,
  },
  {
    file: REGIONS,
    name: `no room drops the age`,
    from: `return cells(\`\${mark}\${tail}\`) <= width ? join([drawn, tail], '') : drawn;`,
    to: `return drawn;`,
  },
  {
    file: REGIONS,
    name: `a state is cut, not its age dropped`,
    from: `return cells(full) <= width ? full : \`\${status.glyph} \${word}\`;`,
    to: `return full;`,
  },
  {
    file: REGIONS,
    name: `a lone status is padded`,
    from: `const at = (left.text === '' ? 0 :`,
    to: `const at = (false ? 0 :`,
  },
  {
    file: PAINT,
    name: `a shared action loses its room`,
    from: `join([tally, doing(counters, width - cells(tally.text) - GAP.length)])`,
    to: `join([tally, doing(counters, width)])`,
  },
  {
    file: VIEW_LINE,
    name: `information takes a fault's turn`,
    from: `const turning = faults.length > 0 ? faults : notes;`,
    to: `const turning = notes;`,
  },
  {
    file: VIEW_LINE,
    name: `information warns`,
    from: `const mark = faults.length > 0 ? '⚠ ' : '';`,
    to: `const mark = '⚠ ';`,
  },
  {
    file: VIEW_LINE,
    name: `faults never warn`,
    from: `const mark = faults.length > 0 ? '⚠ ' : '';`,
    to: `const mark = '';`,
  },
  { file: VIEW_LINE, name: `hooks counts as a fault`, from: `const INFO: readonly string[] = ['hooks', 'guess', 'dropped', 'overridden'];`, to: `const INFO: readonly string[] = ['guess', 'dropped', 'overridden'];` },
  {
    file: VIEW_LINE,
    name: `quitting alone is never offered`,
    from: `const KEYS = ['   ←→ pane  ⏎ open  esc back  q quit', '   q quit'];`,
    to: `const KEYS = ['   ←→ pane  ⏎ open  esc back  q quit'];`,
  },
  { file: LAYOUT, name: `an interrupt reads done`, from: `new Map(Object.entries(STOPPED_WORDS));`, to: `new Map(Object.entries(STOPPED_WORDS).filter(([cause]) => cause !== 'interrupt'));` },
  { file: LAYOUT, name: `a session end reads done`, from: `new Map(Object.entries(STOPPED_WORDS));`, to: `new Map(Object.entries(STOPPED_WORDS).filter(([cause]) => cause !== 'session'));` },
  {
    file: LAYOUT,
    name: `a theme words the stop`,
    from: `word: state.word || stopped || themed || signal,`,
    to: `word: state.word || themed || stopped || signal,`,
  },
  {
    file: LAYOUT,
    name: `a woken agent keeps its stop word`,
    from: `const stopped = signal === 'done' ? (STOPPED.get(status.stop) ?? null) : null;`,
    to: `const stopped = STOPPED.get(status.stop) ?? null;`,
  },
  {
    file: LAYOUT,
    name: `a long call shows no age`,
    from: `: signal === 'long_tool' || signal === 'stalled' ? age(status.quiet_s) : null,`,
    to: `: signal === 'stalled' ? age(status.quiet_s) : null,`,
  },
  {
    file: PROJECT,
    name: `the quiet age is lost`,
    from: `quiet_s: signals.signal === 'long_tool' ? signals.tool_s : signals.age_s,`,
    to: `quiet_s: null,`,
  },
  {
    file: PROJECT,
    name: `an unknown findings word passes through`,
    from: `isFindingsState(said) ? said : 'unavailable'`,
    to: `(said as FindingsState)`,
  },
  {
    file: REGIONS,
    name: `the ordinal outlives the status`,
    from: `if (number === '' || limit - cells(number) < 1) return fitLine(name, limit);`,
    to: `if (number === '') return fitLine(name, limit);`,
  },
  {
    file: TTY,
    name: `a refused restore step stops the rest`,
    from: `    } catch {
      // A dead terminal can refuse any of these; the rest still run, and \`done\` still settles.
    }`,
    to: `    } finally {
      // mutant
    }`,
  },
  {
    file: TTY,
    name: `a setup failure escapes`,
    from: `  guarded(() => {
    screen.write(io.mouse === true ? ENTER + MOUSE_ON : ENTER);`,
    to: `  (() => {
    screen.write(io.mouse === true ? ENTER + MOUSE_ON : ENTER);`,
  },
  {
    file: TTY,
    name: `a tick after stop runs`,
    from: `  const guarded = <A extends unknown[]>(step: (...args: A) => void) => (...args: A) => {
    if (over) return;`,
    to: `  const guarded = <A extends unknown[]>(step: (...args: A) => void) => (...args: A) => {`,
  },
  {
    file: TTY,
    name: `the next poll is never cancelled`,
    from: `    attempt(() => pending?.cancel());
`,
    to: ``,
  },
  {
    file: TTY,
    name: `a live backlog draws every poll`,
    from: `(!replaying && ((changed && !more) || due || wasReplaying))`,
    to: `(!replaying && (changed || due || wasReplaying))`,
  },
  {
    file: PIPELINE,
    name: `an empty poll folds anyway`,
    from: `    if (events.length > 0) this.folded = foldAll(this.folded, events);
    // Reports are read`,
    to: `    this.folded = foldAll(this.folded, events);
    // Reports are read`,
    equivalent: `\`foldAll\` over no events returns facts equal in content to its input; only object identity differs, and nothing reads it`,
  },
  {
    file: VIEW_LINE,
    name: `the slot never turns`,
    from: `const at = turning.length === 0 ? 0 : (view.turn ?? 0) % turning.length;`,
    to: `const at = 0;`,
  },
  {
    file: VIEW_LINE,
    name: `the turn runs past the last notice`,
    from: `const at = turning.length === 0 ? 0 : (view.turn ?? 0) % turning.length;`,
    to: `const at = view.turn ?? 0;`,
  },
  {
    file: VIEW_LINE,
    name: `the slot counts from one`,
    from: `(\${at + 1}/\${turning.length})`,
    to: `(\${at}/\${turning.length})`,
  },
  {
    file: FRAME,
    name: `the turn never reaches the line`,
    from: `turn: status.turn ?? 0,`,
    to: `turn: 0,`,
  },
  {
    file: TTY,
    name: `the shell never turns the slot`,
    from: `turn: Math.floor(wallMs / TURN_MS), mainBlocked,`,
    to: `turn: 0, mainBlocked,`,
  },
  {
    file: TTY,
    name: `the slot turns every second`,
    from: `export const TURN_MS = 4000;`,
    to: `export const TURN_MS = 1000;`,
  },
  {
    file: FOLD,
    name: `the hand-back is the latest action`,
    from: `latest: tool === HANDBACK ? agent.latest : tool,`,
    to: `latest: tool,`,
  },
  {
    file: TTY,
    name: `the hooks notice is long again`,
    from: `const NO_HOOKS: ViewNotice = { kind: 'hooks', text: 'no hooks' };`,
    to: `const NO_HOOKS: ViewNotice = { kind: 'hooks', text: 'no hook records: BLOCKED and the session end can’t show (agent-pane hooks install)' };`,
  },
  {
    file: VIEW_LINE,
    name: `view line drops the overflow`,
    from: `  if (view.hidden > 0) parts.push(\`+\${view.hidden} off screen\`);
`,
    to: ``,
  },
  {
    file: VIEW_LINE,
    name: `notices not ranked`,
    from: `const notes = [...view.notices].sort((a, b) => noticeRank(a) - noticeRank(b));`,
    to: `const notes = [...view.notices];`,
  },
  {
    file: VIEW_LINE,
    name: `session pushed off by a notice`,
    from: `parts.unshift(label === '' ? view.session.slice(0, 8) : \`\${view.session.slice(0, 8)} \${label}\`);`,
    to: `parts.push(label === '' ? view.session.slice(0, 8) : \`\${view.session.slice(0, 8)} \${label}\`);`,
  },
  { file: VIEW_LINE, name: `skipped ranks last`, from: `['source', 'drift', 'bind', 'skipped', 'ended', 'session', 'theme', 'file', 'report', 'hooks', 'guess', 'dropped', 'overridden']`, to: `['source', 'drift', 'bind', 'ended', 'session', 'theme', 'file', 'report', 'hooks', 'guess', 'dropped', 'overridden', 'skipped']` },
  { file: VIEW_LINE, name: `hooks ranks second`, from: `['source', 'drift', 'bind', 'skipped', 'ended', 'session', 'theme', 'file', 'report', 'hooks', 'guess', 'dropped', 'overridden']`, to: `['source', 'hooks', 'drift', 'bind', 'skipped', 'ended', 'session', 'theme', 'file', 'report', 'guess', 'dropped', 'overridden']`, equivalent: `D135: information never competes with a fault, and \`hooks\` still ranks ahead of the other information (D169, D345), so where it ranks among the faults decides nothing on screen` },
  {
    file: VIEW_LINE,
    name: `an unknown notice ranks first`,
    from: `return at === -1 ? NOTICE_RANK.length : at;`,
    to: `return at;`,
  },
  {
    file: VIEW_LINE,
    name: `an unknown notice raises`,
    from: `return at === -1 ? NOTICE_RANK.length : at;`,
    to: `if (at === -1) throw new Error(\`unknown \${kind}\`);
  return at;`,
  },
  {
    file: VIEW_LINE,
    name: `a third stage takes the clock`,
    from: `export function viewLine(view: ViewState, cols: number): string {`,
    to: `export function viewLine(view: ViewState, cols: number, now = 0): string {`,
  },
  {
    file: VIEW_LINE,
    name: `view line overruns`,
    from: `return fit(text + pick(cols), cols);`,
    to: `return text + pick(cols);`,
  },
  {
    file: VIEW_LINE,
    name: `keys always print`,
    from: `(view.keys === false ? '' : (offers.find((offer) => cells(text + offer) <= room) ?? ''));`,
    to: `(offers[0] ?? '') + (room < 0 ? '' : '');`,
  },
  {
    file: VIEW_LINE,
    name: `keys never print`,
    from: `(view.keys === false ? '' : (offers.find((offer) => cells(text + offer) <= room) ?? ''));`,
    to: `(room < 0 ? '' : '');`,
  },
  {
    file: VIEW_LINE,
    name: `further notices are not counted`,
    from: `\${turning.length > 1 ? \` (\${at + 1}/\${turning.length})\` : ''}`,
    to: ``,
  },
  {
    file: VIEW_LINE,
    name: `the count includes the one shown`,
    from: `(\${at + 1}/\${turning.length})`,
    to: `(\${at + 1}/\${turning.length - 1})`,
  },
  {
    file: VIEW_LINE,
    name: `a lone notice says (+0)`,
    from: `turning.length > 1 ?`,
    to: `turning.length > 0 ?`,
  },
  {
    file: VIEW_LINE,
    name: `the whole id prints`,
    from: `\`\${view.session.slice(0, 8)} \${label}\``,
    to: `\`\${view.session} \${label}\``,
  },
  {
    file: VIEW_LINE,
    name: `the whole id prints with no label`,
    from: `label === '' ? view.session.slice(0, 8)`,
    to: `label === '' ? view.session`,
  },
  {
    file: VIEW_LINE,
    name: `the label is dropped`,
    from: `parts.unshift(label === '' ? view.session.slice(0, 8) : \`\${view.session.slice(0, 8)} \${label}\`);`,
    to: `parts.unshift(view.session.slice(0, 8));`,
  },
  {
    file: VIEW_LINE,
    name: `a label keeps its head`,
    from: `fitTail(view.label, budget)`,
    to: `fit(view.label, budget)`,
  },
  {
    file: VIEW_LINE,
    name: `a label has no cap`,
    from: `const label = cells(view.label) <= budget ? view.label : budget < LABEL_FLOOR ? '' : fitTail(view.label, budget);`,
    to: `const label = view.label;`,
  },
  {
    file: VIEW_LINE,
    name: `D294: the label takes room the counts need`,
    from: `const budget = faults.length > 0 ? quarter : Math.min(quarter, room);`,
    to: `const budget = quarter;`,
  },
  {
    file: VIEW_LINE,
    name: `D294: a fault takes the label's room too`,
    from: `const budget = faults.length > 0 ? quarter : Math.min(quarter, room);`,
    to: `const budget = Math.min(quarter, room);`,
  },
  {
    file: VIEW_LINE,
    name: `D294: a stub of a label is drawn`,
    from: `const label = cells(view.label) <= budget ? view.label : budget < LABEL_FLOOR ? '' : fitTail(view.label, budget);`,
    to: `const label = cells(view.label) <= budget ? view.label : budget < 0 ? '' : fitTail(view.label, Math.max(budget, 0));`,
  },
  {
    file: VIEW_LINE,
    name: `D310: a whole label under the floor goes`,
    from: `const label = cells(view.label) <= budget ? view.label : budget`,
    to: `const label = budget`,
  },
  {
    file: VIEW_LINE,
    name: `D310: a label one cell over the room counts as whole`,
    from: `const label = cells(view.label) <= budget ? view.label`,
    to: `const label = cells(view.label) <= budget + 1 ? view.label`,
  },
  {
    file: VIEW_LINE,
    name: `D294: the room forgets the separator`,
    from: `cells(\` · \${parts.join(' · ')}\`)`,
    to: `cells(parts.join(' · '))`,
  },
  {
    file: VIEW_LINE,
    name: `a label ignores the width`,
    from: `Math.min(LABEL_CELLS, Math.floor(cols / 4))`,
    to: `LABEL_CELLS`,
  },
  {
    file: VIEW_LINE,
    name: `a label ignores the cap`,
    from: `Math.min(LABEL_CELLS, Math.floor(cols / 4))`,
    to: `Math.floor(cols / 4)`,
  },
  {
    file: VIEW_LINE,
    name: `replay does not show`,
    from: `  if (view.replaying) parts.push('catching up');
`,
    to: ``,
  },
  {
    file: VIEW_LINE,
    name: `replay always shows`,
    from: `if (view.replaying) parts.push('catching up');`,
    to: `parts.push('catching up');`,
  },
  {
    file: VIEW_LINE,
    name: `a zero overflow shows`,
    from: `if (view.hidden > 0) parts`,
    to: `if (view.hidden >= 0) parts`,
  },
  {
    file: VIEW_LINE,
    name: `counts are dropped`,
    from: `  parts.push(\`\${view.running} running · \${view.finished} finished\`);
`,
    to: ``,
  },
  {
    file: CELLS,
    name: `fit overruns by the mark`,
    from: `export function fit(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
  if (limit < 1) return '';
  let used = 1;`,
    to: `export function fit(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
  if (limit < 1) return '';
  let used = 0;`,
  },
  {
    file: CELLS,
    name: `fit cuts what fits`,
    from: `export function fit(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
`,
    to: `export function fit(text: string, limit: number): string {
`,
  },
  {
    file: CELLS,
    name: `fit gives a mark at zero`,
    from: `export function fit(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
  if (limit < 1) return '';
`,
    to: `export function fit(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
`,
  },
  {
    file: CELLS,
    name: `fitTail overruns by the mark`,
    from: `export function fitTail(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
  if (limit < 1) return '';
  let used = 1;`,
    to: `export function fitTail(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
  if (limit < 1) return '';
  let used = 0;`,
  },
  {
    file: CELLS,
    name: `fitTail gives a mark at zero`,
    from: `export function fitTail(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
  if (limit < 1) return '';
`,
    to: `export function fitTail(text: string, limit: number): string {
  if (cells(text) <= limit) return text;
`,
  },
  {
    file: CELLS,
    name: `fitTail keeps the head`,
    from: `for (const char of Array.from(text).reverse()) {`,
    to: `for (const char of Array.from(text)) {`,
  },
  {
    file: SANITIZE,
    name: `clean cuts by UTF-16 unit`,
    from: `Array.from(text).slice(0, limit).join('')`,
    to: `text.slice(0, limit)`,
  },
  {
    file: SANITIZE,
    name: `clean skips the cap`,
    from: `const cut = text.length > limit ? Array.from(text).slice(0, limit).join('') : text;`,
    to: `const cut = text;`,
  },
  {
    file: SANITIZE,
    name: `cleanAll skips arrays`,
    from: `if (Array.isArray(value)) return value.map((item) => cleanAll(item));
`,
    to: `if (Array.isArray(value)) return value;
`,
  },
  {
    file: SANITIZE,
    name: `cleanAll skips nested objects`,
    from: `Object.entries(value).map(([key, item]) => [key, cleanAll(item)])`,
    to: `Object.entries(value)`,
  },
  {
    file: SANITIZE,
    name: `cleanAll skips strings`,
    from: `if (typeof value === 'string') return clean(value);
`,
    to: ``,
  },
  {
    file: PAINT,
    name: `a row marks the state by code points`,
    from: `return join([name, stated(status, 0, status, header), shown].filter((part) => part.text !== ''));`,
    to: `return stated([name.text, status, shown.text].filter((part) => part !== '').join(GAP), name.text === '' ? 0 : name.text.length + GAP.length, status, header);`,
  },
  {
    file: PAINT,
    name: `a header line marks the gap as state`,
    from: `return join([name, stated(status, 0, status, header)].filter((part) => part.text !== ''));`,
    to: `return stated([name.text, status].filter((part) => part !== '').join(GAP), name.text === '' ? 0 : cells(name.text), status, header);`,
  },
  {
    file: REGIONS,
    name: `the full header marks its title as state`,
    from: `const top = join([left, \`\${' '.repeat(at - cells(clock) - cells(left.text))}\${clock}\`, stated(status, 0, status, header)], '');`,
    to: `const top = join([stated(left.text, 0, status, header), \`\${' '.repeat(at - cells(clock) - cells(left.text))}\${clock}\`, status], '');`,
  },
  {
    file: REGIONS,
    name: `a cut line marks its ellipsis as state`,
    from: `const end = shown === text ? cells(text) : cells(shown) - 1;`,
    to: `const end = cells(shown);`,
  },
  {
    file: REGIONS,
    name: `every state marks neutral`,
    from: `spans: [{ at, cells: cells(status), mark: { state: header.status.tone } }]`,
    to: `spans: [{ at, cells: cells(status), mark: { state: 'neutral' } }]`,
  },
  {
    file: PAINT,
    name: `table: every state marks neutral`,
    from: `cells: cells(parts.status), mark: { state: header.status.tone } }]`,
    to: `cells: cells(parts.status), mark: { state: 'neutral' } }]`,
  },
  {
    file: COMPOSE,
    name: `a strip marks the cursor instead of its state`,
    from: `\`\${pane.id === cursor ? '▸ ' : '  '}\${text}\`, spans, 2);`,
    to: `\`\${pane.id === cursor ? '▸ ' : '  '}\${text}\`, spans, 0);`,
  },
  {
    file: COMPOSE,
    name: `a scrolled pane marks the wrong line`,
    from: `pane.spans?.[from + k - 1]`,
    to: `pane.spans?.[k - 1]`,
  },
  {
    file: COMPOSE,
    name: `a blanked half keeps its mark`,
    from: `    row[at - 1] = ' ';
    marks[at - 1] = null;
`,
    to: `    row[at - 1] = ' ';
`,
  },
  {
    file: COMPOSE,
    name: `compose marks a cut line’s ellipsis`,
    from: `const end = cells(shown) - 1;`,
    to: `const end = cells(shown);`,
  },
  {
    file: COMPOSE,
    name: `the canvas drops every mark`,
    from: `const mark = markAt(spans, at - x - shift);`,
    to: `const mark = null;`,
  },
  {
    file: FRAME,
    name: `frame drops the spans`,
    from: `spans: lines.map((l) => l.spans)`,
    to: `spans: []`,
  },
  {
    file: TTY,
    name: `colour without a depth`,
    from: `this.depth = options.depth ?? 'none';`,
    to: `this.depth = options.depth ?? 'ansi16';`,
  },
  {
    file: TTY,
    name: `the follower never colours`,
    from: `screenRows(this.last.canvas, this.depth)`,
    to: `screenRows(this.last.canvas, 'none')`,
  },
  {
    file: STYLE,
    name: `NO_COLOR ignored`,
    from: `  if ((env['NO_COLOR'] ?? '') !== '') return 'none';
`,
    to: ``,
  },
  {
    file: STYLE,
    name: `an empty NO_COLOR turns colour off`,
    from: `(env['NO_COLOR'] ?? '') !== ''`,
    to: `env['NO_COLOR'] !== undefined`,
  },
  {
    file: STYLE,
    name: `a dumb terminal draws colour`,
    from: `if (term === 'dumb') return 'none';`,
    to: `if (term === 'dumb') return 'ansi16';`,
  },
  {
    file: STYLE,
    name: `any COLORTERM claims truecolor`,
    from: `/^(truecolor|24bit)$/i.test(env['COLORTERM'] ?? '')`,
    to: `(env['COLORTERM'] ?? '') !== ''`,
  },
  {
    file: STYLE,
    name: `any TERM gives 256`,
    from: `/256col/i.test(term)`,
    to: `term !== ''`,
  },
  {
    file: STYLE,
    name: `bright colours start at 90 twice`,
    from: `(n < 8 ? 30 : 82)`,
    to: `(n < 8 ? 30 : 90)`,
  },
  {
    file: STYLE,
    name: `a truecolor ground draws as ink`,
    from: `\`\${ground ? 48 : 38};2;\${r};\${g};\${b}\``,
    to: `\`38;2;\${r};\${g};\${b}\``,
  },
  {
    file: STYLE,
    name: `a 256 colour past 255 draws`,
    from: `n >= 0 && n <= 255`,
    to: `n >= 0`,
  },
  {
    file: STYLE,
    name: `a fractional 256 colour draws`,
    from: `Number.isInteger(n) && n >= 0`,
    to: `n >= 0`,
  },
  {
    file: STYLE,
    name: `a hex with more around it draws`,
    from: `const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;`,
    to: `const HEX = /#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i;`,
  },
  {
    file: STYLE,
    name: `an unknown sixteen draws`,
    from: `  if (n < 0) return null;
`,
    to: ``,
  },
  {
    file: STYLE,
    name: `the neutral pair inverts`,
    from: `neutral: { fg: { truecolor: '#e6e6e6', ansi256: 254, ansi16: 'white' }, bg: { truecolor: '#2a2a2a', ansi256: 236, ansi16: 'black' } },`,
    to: `neutral: { bg: { truecolor: '#e6e6e6', ansi256: 254, ansi16: 'white' }, fg: { truecolor: '#2a2a2a', ansi256: 236, ansi16: 'black' } },`,
  },
  {
    file: STYLE,
    name: `stalled draws as blocked at sixteen`,
    from: `bg: { truecolor: '#ff9f43', ansi256: 215, ansi16: 'yellow' }`,
    to: `bg: { truecolor: '#ff9f43', ansi256: 215, ansi16: 'bright_yellow' }`,
  },
  {
    file: STYLE,
    name: `a style runs on into plain text`,
    from: `out += open === '' ? want : RESET + want;`,
    to: `out += want;`,
  },
  {
    file: STYLE,
    name: `a line ends coloured`,
    from: `return open === '' ? out : out + RESET;`,
    to: `return out;`,
  },
  {
    file: STYLE,
    name: `a coloured trailing space is trimmed`,
    from: ` && !coloured(marks[end - 1])`,
    to: ``,
  },
  {
    file: STYLE,
    name: `an unknown tone throws`,
    from: `Object.hasOwn(STATE_STYLE, mark.state) ? STATE_STYLE[mark.state] : {}`,
    to: `STATE_STYLE[mark.state]`,
  },
  // P-d1b (recorder spec §7.2-§7.5): the canvas, e1-e3, e5's drawn half and e8.
  { file: STYLE, name: `P-d1b: every trailing blank is coloured (e1)`, from: `const coloured = (mark: CellMark | null | undefined) => mark != null && sgr(styleOf(mark, depth), depth) !== '';`, to: `const coloured = (mark: CellMark | null | undefined) => true;` },
  { file: TTY, name: `P-d1b: --plain turns colour off (e1, D251)`, from: `this.depth = options.depth ?? 'none';`, to: `this.depth = options.plain === true ? 'none' : (options.depth ?? 'none');` },
  { file: COMPOSE, name: `P-d1b: a box is never settled (e2)`, from: `    settle(canvas, marks, pane, y, cursor);
  }
  // Only row 0`, to: `    }
  // Only row 0` },
  { file: COMPOSE, name: `P-d1b: a row is never settled (e2, e3)`, from: `      settle(canvas, marks, pane, y, cursor);
      continue;`, to: `      continue;` },
  { file: COMPOSE, name: `P-d1b: span roles left unsettled (e2)`, from: `if (mark !== null && 'role' in mark && !('paint' in mark)) role = mark.role;`, to: `if (mark !== null && 'role' in mark && !('paint' in mark)) continue;` },
  { file: COMPOSE, name: `P-d1b: the accent on every border (e3)`, from: `const edge: CellRole = selected ? 'cursor' : 'muted';`, to: `const edge: CellRole = 'cursor';` },
  { file: COMPOSE, name: `P-d1b: border text takes the border's role (e3, D252)`, from: ` && LINES.has(row[x] ?? '')) role = edge;`, to: `) role = edge;` },
  { file: COMPOSE, name: `P-d1b: ▸ found by character (e3, D250)`, from: `role = selected && x === pane.x ? 'cursor' : 'ink';`, to: `role = row[x] === '▸' ? 'cursor' : 'ink';` },
  { file: COMPOSE, name: `P-d1b: the pass takes the state cell (e8, D241)`, from: `      if (mark !== null && 'state' in mark) continue;
`, to: `` },
  { file: COMPOSE, name: `P-d1b: markAt takes the first span, not the state (e8)`, from: `    if ('state' in span.mark) return span.mark;
`, to: `` },
  { file: STYLE, name: `P-d1b: every themed pane grounded in styleOf (e2)`, from: "if (palette !== null && grounded) {\n    // D264: at 16 colours a theme's muted is its ink on its ground, since", to: "if (palette !== null) {\n    // D264: at 16 colours a theme's muted is its ink on its ground, since" },
  { file: STYLE, name: `P-d1b: grounded ink drawn plain (e2)`, from: `const fg = mark.role === 'ink' ? palette.ink :`, to: `const fg = mark.role === 'ink' ? undefined :` },
  { file: STYLE, name: `P-d1b: the drop removed when drawn (e5, D243)`, from: `const accent = palette !== null && palette.kept[depth] ? palette.accent : undefined;`, to: `const accent = palette !== null ? palette.accent : undefined;` },
  { file: STYLE, name: `P-d1b: muted drawn plain on the terminal`, from: `const fg = mark.role === 'muted' ? grey :`, to: `const fg = mark.role === 'muted' ? undefined :` },
  { file: STYLE, name: `P-d1b: a dropped cursor draws plain, not grey (e3)`, from: `mark.role === 'cursor' ? (accent ?? grey) :`, to: `mark.role === 'cursor' ? accent :` },
  { file: STYLE, name: `P-d1b: the grey drawn at 16 colours (D262)`, from: `const grey = depth === 'ansi16' ? undefined : GREY;`, to: `const grey = GREY;` },
  { file: STYLE, name: `P-d1b: no grey at 256 either (D262)`, from: `const grey = depth === 'ansi16' ? undefined : GREY;`, to: `const grey = depth === 'truecolor' ? GREY : undefined;` },
  { file: FRAME, name: `P-d1b: every themed pane grounded (e2)`, from: `const grounded = placement.scroll !== undefined && tree.surface === 'theme' && palette !== null && !palette.light;`, to: `const grounded = palette !== null;` },
  { file: FRAME, name: `P-d1b: surface not read (e2, e13)`, from: `placement.scroll !== undefined && tree.surface === 'theme' && palette`, to: `placement.scroll !== undefined && palette` },
  { file: FRAME, name: `P-d1b: a light theme grounded (e2, D238)`, from: ` && palette !== null && !palette.light;`, to: ` && palette !== null;` },
  { file: FRAME, name: `P-d1b: frame passes no paint`, from: `paint: { palette, grounded }, `, to: `` },
  // Review run #29's fixes.
  { file: STYLE, name: `P-d1b: styleOf throws on an unsettled role (run #29)`, from: `  if (!('paint' in mark)) return {};
`, to: `` },
  { file: STYLE, name: `P-d1b: render reuses the last escape for every cell (run #29)`, from: `const want = mark === last ? lastWant :`, to: `const want = at > 0 ? lastWant :` },
  // P-d2a (recorder spec §7.2, §7.6): the identity, e9's identity half, e10 and D264.
  { file: REGIONS, name: `P-d2a: the join leaves spans unshifted (e9)`, from: `for (const span of line.spans) spans.push({ ...span, at: span.at + at });`, to: `for (const span of line.spans) spans.push(span);` },
  { file: REGIONS, name: `P-d2a: the join counts characters, not cells`, from: `    const at = cells(text);
    for (const span`, to: `    const at = text.length;
    for (const span` },
  { file: REGIONS, name: `P-d2a: whole drops the spans of what it keeps`, from: `if (cells(line.text) <= width) return line;`, to: `if (cells(line.text) <= width) return { text: line.text, spans: [] };` },
  { file: REGIONS, name: `P-d2a: the name drawn in ink (e9, e10)`, from: `const name = marked(glyph === null ? title : \`\${glyph} \${title}\`, 'accent');`, to: `const name = join([glyph === null ? title : \`\${glyph} \${title}\`]);` },
  { file: REGIONS, name: `P-d2a: #N drawn in ink (e9)`, from: `' ', marked(\`#\${ordinal}\`, 'accent')], '');`, to: `' ', \`#\${ordinal}\`], '');` },
  { file: REGIONS, name: `P-d2a: headLines' version drawn in ink (e9)`, from: `join([' ', marked(header.version, 'muted')], '')`, to: `join([' ', header.version], '')` },
  { file: REGIONS, name: `P-d2a: the epigraph drawn in ink (e9)`, from: `: marked(\`"\${header.lead}"\`, 'muted');`, to: `: { text: \`"\${header.lead}"\`, spans: [] };` },
  { file: REGIONS, name: `P-d2a: the error kind marked as muted (e9, D258)`, from: `return failed ? plain(header.lead) :`, to: `return failed ? marked(header.lead, 'muted') :` },
  { file: REGIONS, name: `P-d2a: headLines' harness name drawn in ink (e9)`, from: `[marked(header.name, 'muted')]`, to: `[join([header.name])]` },
  { file: REGIONS, name: `P-d2a: the task marked as muted (e9, D244)`, from: `[styled(header.task)]`, to: `[marked(header.task, 'muted')]` },
  { file: REGIONS, name: `P-d2a, P-d2c: the corner glyph drawn in ink, the open pane's and the card's (e9)`, from: "const name = marked(glyph === null ? title : `${glyph} ${title}`, 'accent');", to: "const name = join([glyph === null ? title : `${glyph} ${title}`]);" },
  { file: OPEN_PANE, name: `P-d2a: row 1's title drawn in ink (e9)`, from: `fitLine(marked(header.title, 'accent'), Math.max(floor, room))`, to: `fitLine(join([header.title]), Math.max(floor, room))` },
  { file: OPEN_PANE, name: `P-d2a: row 1's harness name in the accent (e9)`, from: `fitLine(marked(header.name, 'muted'), spare)`, to: `fitLine(marked(header.name, 'accent'), spare)` },
  { file: OPEN_PANE, name: `P-d2a: row 1's version in the accent (e9)`, from: `const version = after(GAP, header.version, 'muted');`, to: `const version = after(GAP, header.version, 'accent');` },
  { file: OPEN_PANE, name: `P-d2a: row 1's role spans dropped (e9)`, from: `return { text: top.text, spans: [...text.spans, ...top.spans] };`, to: `return top;` },
  { file: OPEN_PANE, name: `P-d2a: the H lead drawn plain (e9)`, from: `[fitLine(said, width)]`, to: `[fit(said.text, width)]` },
  { file: PAINT, name: `P-d2a: a row's cache word drawn in ink (e9, D253)`, from: `join([marked('cache', 'muted'), meter.cache.text], ' ')`, to: `join(['cache', meter.cache.text], ' ')` },
  { file: PAINT, name: `P-d2a: a table row's name drawn in ink (e10)`, from: `spans: [...name.spans, {`, to: `spans: [{` },
  { file: PAINT, name: `P-d2a: the heading drawn plain (e10)`, from: `return marked(tableLine(HEADING, c, width, HEADING.name), 'muted');`, to: `return { text: tableLine(HEADING, c, width, HEADING.name), spans: [] };` },
  // P-d2a review (tracker run #30): the survivors test-architect found, and the assertions added for them.
  { file: REGIONS, name: `P-d2a: a cut keeps one cell less of its span (run #30)`, from: `const end = shown === text ? cells(text) : cells(shown) - 1;`, to: `const end = shown === text ? cells(text) : cells(shown) - 2;` },
  { file: REGIONS, name: `P-d2a: any lead on error drawn as its kind (run #30)`, from: `const failed = header.status.signal === 'error' && header.lead === header.status.error_kind;`, to: `const failed = header.status.signal === 'error';` },
  { file: REGIONS, name: `P-d2a: #N kept with no room for it (run #30)`, from: `if (number === '' || limit - cells(number) < 1) return fitLine(name, limit);`, to: `if (number === '' || limit - cells(number) < 0) return fitLine(name, limit);` },
  { file: REGIONS, name: `P-d2a: a joined span one cell too long (run #30)`, from: `spans.push({ ...span, at: span.at + at });`, to: `spans.push({ ...span, at: span.at + at, cells: span.cells + 1 });` },
  { file: PAINT, name: `P-d2a: the heading muted over its first word only (run #30)`, from: `return marked(tableLine(HEADING, c, width, HEADING.name), 'muted');`, to: `return join([marked(HEADING.name, 'muted'), tableLine(HEADING, c, width, HEADING.name).slice(HEADING.name.length)], '');` },
  // P-d2b (recorder spec §7.6, e9's regions half): captions, marks, the bar, unit words, the rule and the closing.
  { file: REGIONS, name: `P-d2b: a count's unit word drawn in ink (e9, D253)`, from: `join([count, marked(unit, 'muted')], ' ')`, to: `join([count, unit], ' ')` },
  { file: REGIONS, name: `P-d2b: a count marked as accent (e9 control)`, from: `join([count, marked(unit, 'muted')], ' ')`, to: `join([marked(count, 'accent'), marked(unit, 'muted')], ' ')` },
  { file: REGIONS, name: `P-d2b: the action mark drawn in ink (e9, D245)`, from: `const drawn = marked(mark, 'accent');`, to: `const drawn = join([mark]);` },
  { file: REGIONS, name: `P-d2b: a legend block drawn in ink (e9, D237)`, from: `return join([marked(BLOCKS[s.component] ?? '?', 'accent'), marked(NAMES`, to: `return join([BLOCKS[s.component] ?? '?', marked(NAMES` },
  { file: REGIONS, name: `P-d2b: a legend name drawn in ink (e9, D253)`, from: `marked(NAMES[s.component] ?? s.component, 'muted')`, to: `(NAMES[s.component] ?? s.component)` },
  { file: REGIONS, name: `P-d2b: the compact legend's block drawn in ink (e9)`, from: `=> marked(BLOCKS[s.component] ?? '?', 'accent');`, to: `=> join([BLOCKS[s.component] ?? '?']);` },
  { file: REGIONS, name: `P-d2b: the bar drawn in ink (e9, D237)`, from: `return [head, marked(bar(meter.segments, Math.max(0, Math.min(width, span))), 'accent'), ...legend];`, to: `return [head, bar(meter.segments, Math.max(0, Math.min(width, span))), ...legend];` },
  { file: REGIONS, name: `P-d2b: the meter's caption drawn in ink (e9)`, from: `const head = join([marked(cap, 'accent'), pad,`, to: `const head = join([cap, pad,` },
  { file: REGIONS, name: `P-d2b: \`cache read\` drawn in ink (e9, D253)`, from: `join([marked('cache read', 'muted'), meter.cache.text], ' ')`, to: `join(['cache read', meter.cache.text], ' ')` },
  { file: REGIONS, name: `P-d2b: \`▲\` in the findings key drawn ink (e9 control)`, from: `join([marked(glyph, 'accent'), \`\${count}\${found.cut ? '+' : ''}\`, marked(word, 'muted')], ' ')`, to: `join([glyph, \`\${count}\${found.cut ? '+' : ''}\`, marked(word, 'muted')], ' ')` },
  { file: REGIONS, name: `P-d2b: \`high\` in the findings key drawn ink (e9 control)`, from: `\`\${count}\${found.cut ? '+' : ''}\`, marked(word, 'muted')], ' ')`, to: `\`\${count}\${found.cut ? '+' : ''}\`, word], ' ')` },
  { file: REGIONS, name: `P-d2b: a finding's mark drawn in ink (e9, D245)`, from: `join([INDENT, marked(row.glyph, 'accent'), \` \${row.title}\`], '')`, to: `join([INDENT, row.glyph, \` \${row.title}\`], '')` },
  { file: REGIONS, name: `P-d2b: the findings caption drawn in ink (e9)`, from: `return [keyed(marked(cap, 'accent'), found.text, key, width),`, to: `return [keyed(cap, found.text, key, width),` },
  { file: REGIONS, name: `P-d2b: \`reported\` marked as muted (e9 control)`, from: `keyed(marked(cap, 'accent'), found.text, key, width)`, to: `keyed(marked(cap, 'accent'), marked(found.text, 'muted'), key, width)` },
  { file: REGIONS, name: `P-d2b: the ledger's caption drawn in ink (e9)`, from: `: keyed(marked(cap, 'accent'), String(ledger.count), key, width);`, to: `: keyed(cap, String(ledger.count), key, width);` },
  { file: REGIONS, name: `P-d2b: a ledger key word drawn in ink (e9, D253)`, from: `join([glyph, marked(word, 'muted')], ' ')`, to: `join([glyph, word], ' ')` },
  { file: REGIONS, name: `P-d2b: a ledger key mark marked as accent (e9 control)`, from: `join([glyph, marked(word, 'muted')], ' ')`, to: `join([marked(glyph, 'accent'), marked(word, 'muted')], ' ')` },
  { file: REGIONS, name: `P-d2b: \`more\` drawn in ink (e9, D253)`, from: `counted(\`+\${ledger.more}\`, 'more')`, to: `join([\`+\${ledger.more}\`, 'more'], ' ')` },
  { file: REGIONS, name: `P-d2b: the counters' caption drawn in ink (e9)`, from: `const capped = whole([marked(cap, 'accent'), calls, waited], width);`, to: `const capped = whole([cap, calls, waited], width);` },
  { file: OPEN_PANE, name: `P-d2b: the meter row's caption drawn in ink (e9)`, from: `const total = join([marked(meter.label, 'accent'), meter.total.text], ' ');`, to: `const total = join([meter.label, meter.total.text], ' ');` },
  { file: OPEN_PANE, name: `P-d2b: the bar beside drawn in ink (e9, D237)`, from: `return join([head, marked(bar(meter.segments, BAR_FLOOR), 'accent'),`, to: `return join([head, bar(meter.segments, BAR_FLOOR),` },
  { file: OPEN_PANE, name: `P-d2b: the counts row's activity caption drawn in ink (e9)`, from: `[] : [activity]), calls], ' ');`, to: `[] : [join([activity.text])]), calls], ' ');` },
  { file: OPEN_PANE, name: `P-d2b: the counts row's files caption drawn in ink (e9)`, from: `...(shown ? [join([files, String(ledger.count)], ' ')] : [])`, to: `...(shown ? [join([files.text, String(ledger.count)], ' ')] : [])` },
  { file: OPEN_PANE, name: `P-d2b: the report rule's caption drawn in ink (e9)`, from: `...(cap === null ? [] : [marked(cap, 'accent'), dash]),`, to: `...(cap === null ? [] : [cap, dash]),` },
  { file: OPEN_PANE, name: `P-d2b: the report rule's dashes drawn in ink (e9, D254)`, from: `const dash = marked('—', 'muted');`, to: `const dash = '—';` },
  { file: OPEN_PANE, name: `P-d2b: the report rule's \`·\` drawn in ink (e9, D254)`, from: `[marked('·', 'muted'), fact]`, to: `['·', fact]` },
  { file: OPEN_PANE, name: `P-d2b: the report rule's id muted (e9 control, D258)`, from: `(n === 0 ? [fact] : [marked('·', 'muted'), fact])`, to: `(n === 0 ? [marked(fact, 'muted')] : [marked('·', 'muted'), marked(fact, 'muted')])` },
  { file: OPEN_PANE, name: `P-d2b: the closing drawn in ink (e9, D254)`, from: `marked(\`— \${look.closing}\`, 'accent')`, to: `\`— \${look.closing}\`` },
  { file: OPEN_PANE, name: `P-d2b: the closing's \`—\` muted, not its line's (e9, D254)`, from: `marked(\`— \${look.closing}\`, 'accent')`, to: `join([marked('—', 'muted'), marked(look.closing, 'accent')], ' ')` },
  { file: OPEN_PANE, name: `P-d2b: a standalone \`—\` marked as accent (e9 control)`, from: `return [join([marked(cap, 'accent'), '—']), ...lines];`, to: `return [join([marked(cap, 'accent'), marked('—', 'accent')]), ...lines];` },
  { file: OPEN_PANE, name: `P-d2b: a waiting report's caption drawn in ink (e9)`, from: `return [join([marked(cap, 'accent'), '—']), ...lines];`, to: `return [join([cap, '—']), ...lines];` },
  { file: OPEN_PANE, name: `P-d2b: the live findings caption drawn in ink (e9)`, from: `[join([marked(cap(found), 'accent'), found.text], ' ')]`, to: `[join([cap(found), found.text], ' ')]` },
  { file: OPEN_PANE, name: `P-d2b: the live report caption drawn in ink (e9)`, from: `[join([marked(cap(report), 'accent'),`, to: `[join([cap(report),` },
  { file: OPEN_PANE, name: `P-d2b: \`ready\` marked as muted (e9 control)`, from: `ready ? COUNT_WORDS.ready : COUNT_WORDS.pending], ' ')`, to: `marked(ready ? COUNT_WORDS.ready : COUNT_WORDS.pending, 'muted')], ' ')` },
  { file: PAINT, name: `P-d2b: a stacked card's finding mark drawn in ink (e9)`, from: `fitLine(join([marked(top.glyph, 'accent'), top.title], ' '), room)`, to: `fitLine(join([top.glyph, top.title], ' '), room)` },
  { file: PAINT, name: `P-d2b: the band's rows muted (e9 control, D260)`, from: `lines.push(...recorderLines(region, surface.span, width, surface.scale).lines);`, to: `lines.push(...recorderLines(region, surface.span, width, surface.scale).lines.map((line) => marked(line, 'muted')));` },
  { file: OPEN_PANE, name: `P-d2b: a cut caption's … marked with it (run #31)`, from: `fitLine(marked(text, 'accent'), at)`, to: `marked(fit(text, at), 'accent')` },
  { file: OPEN_PANE, name: `P-d2b: the narrowest counts row's files caption in ink (run #31)`, from: `[join([drawn(label), String(ledger.count)], ' ')]`, to: `[join([label, String(ledger.count)], ' ')]` },
  { file: OPEN_PANE, name: `P-d2b: \`pending\` marked as muted (run #31)`, from: `ready ? COUNT_WORDS.ready : COUNT_WORDS.pending], ' ')`, to: `ready ? COUNT_WORDS.ready : marked(COUNT_WORDS.pending, 'muted')], ' ')` },
  { file: REGIONS, name: `P-d2b: \`⏸\` drawn in ink (run #31)`, from: `const drawn = marked(mark, 'accent');`, to: `const drawn = mark === '⏸' ? join([mark]) : marked(mark, 'accent');` },
  { file: FRAME, name: `P-d2a: the heading's spans not passed (e10)`, from: `lines: [heading.text], spans: [heading.spans] });`, to: `lines: [heading.text] });` },
  { file: STYLE, name: `P-d2a: muted drawn as muted at 16 colours (D264)`, from: `const muted = depth === 'ansi16' ? palette.ink : palette.muted;`, to: `const muted = palette.muted;` },
  { file: STYLE, name: `P-d2a: muted drawn as ink at every depth (D264)`, from: `const muted = depth === 'ansi16' ? palette.ink : palette.muted;`, to: `const muted = palette.ink;` },
  {
    file: SPRITE,
    name: `sprite shrinks`,
    from: `for (let y = 0; y < grid.length; y += 2) {`,
    to: `for (let y = 0; y < grid.length; y += 4) {`,
  },
  {
    file: SPRITE,
    name: `the emblem sits off its origin`,
    from: `[x + EMBLEM_AT] = paint;`,
    to: `[x + EMBLEM_AT - 1] = paint;`,
  },
  {
    file: SPRITE,
    name: `the emblem draws past 6×6`,
    from: `      .slice(0, EMBLEM_SIZE)
      .forEach((char, x) => {
        const paint`,
    to: `      .forEach((char, x) => {
        const paint`,
  },
  {
    file: SPRITE,
    name: `the body reads past 12 rows`,
    from: `  body.slice(0, SIZE).forEach`,
    to: `  body.forEach`,
  },
  {
    file: SPRITE,
    name: `waiting stops alternating`,
    from: `% roles.length`,
    to: `% 1`,
  },
  {
    file: SPRITE,
    name: `an error body is calm`,
    from: `  error: ['alert'],`,
    to: `  error: ['ink'],`,
  },
  {
    file: SPRITE,
    name: `transparent draws`,
    from: `return role !== undefined && ROLES.has(role);`,
    to: `return role !== undefined;`,
  },
  {
    file: SPRITE,
    name: `half-blocks flip`,
    from: `'10': '▀', '01': '▄'`,
    to: `'10': '▄', '01': '▀'`,
  },
  {
    file: INTERACT,
    name: `interact wraps wrong`,
    from: `ids[(at + (key === 'next' ? 1 : -1) + ids.length) % ids.length]`,
    to: `ids[Math.min(Math.max(at + (key === 'next' ? 1 : -1), 0), ids.length - 1)]`,
  },
  {
    file: INTERACT,
    name: `a key scrolls past the last line`,
    from: `Math.min(scroll + (key === 'page_down' ? page : 1), last)`,
    to: `scroll + (key === 'page_down' ? page : 1)`,
  },
  {
    file: INTERACT,
    name: `scroll ignores the line count`,
    from: `const last = Math.max(0, (view.lines ?? 0) - page);`,
    to: `const last = 10 ** 9;`,
  },
  {
    file: INTERACT,
    name: `no count lets scroll go anywhere`,
    from: `(view.lines ?? 0)`,
    to: `(view.lines ?? 10 ** 9)`,
  },
  {
    file: INTERACT,
    name: `a page is one line`,
    from: `(key === 'page_down' ? page : 1)`,
    to: `1`,
  },
  {
    file: INTERACT,
    name: `page up is a line`,
    from: `(key === 'page_up' ? page : 1)`,
    to: `1`,
  },
  {
    file: INTERACT,
    name: `next leaves the open pane`,
    from: `return opened ? { ...ui, cursor: to, selected: to, scroll: 0 } : { ...ui, cursor: to };`,
    to: `return { ...ui, cursor: to };`,
  },
  {
    file: INTERACT,
    name: `next opens a pane`,
    from: `return opened ? { ...ui, cursor: to, selected: to, scroll: 0 } : { ...ui, cursor: to };`,
    to: `return { ...ui, cursor: to, selected: to, scroll: 0 };`,
  },
  {
    file: INTERACT,
    name: `a new open pane keeps the scroll`,
    from: `opened ? { ...ui, cursor: to, selected: to, scroll: 0 } :`,
    to: `opened ? { ...ui, cursor: to, selected: to } :`,
  },
  {
    file: INTERACT,
    name: `next walks from the cursor, not the open pane`,
    from: `const here = opened ? ui.selected : ui.cursor;`,
    to: `const here = ui.cursor;`,
  },
  {
    file: INTERACT,
    name: `no panes reach the modulo`,
    from: `  if (ids.length === 0 && (key === 'next' || key === 'prev' || key === 'open')) return ui;
`,
    to: ``,
  },
  {
    file: INTERACT,
    name: `open keeps the scroll`,
    from: `return { ...ui, cursor: ids[at] as string, selected: ids[at] as string, scroll: 0 };`,
    to: `return { ...ui, cursor: ids[at] as string, selected: ids[at] as string };`,
  },
  {
    file: INTERACT,
    name: `close leaves the pane open`,
    from: `return { ...ui, selected: null, scroll: 0 };`,
    to: `return { ...ui, scroll: 0 };`,
  },
  {
    file: INTERACT,
    name: `a page of no lines scrolls none`,
    from: `const page = Math.max(1, view.page ?? 1);`,
    to: `const page = view.page ?? 1;`,
  },
  {
    file: INTERACT,
    name: `scroll goes above the top`,
    from: `Math.max(0, scroll - (key === 'page_up' ? page : 1))`,
    to: `scroll - (key === 'page_up' ? page : 1)`,
  },
  {
    file: INTERACT,
    name: `application-mode arrows are unknown`,
    from: `  '\\u001bOC': 'next',
`,
    to: ``,
  },
  {
    file: INTERACT,
    name: `enter does not open`,
    from: `  '\\r': 'open',
`,
    to: ``,
  },
  {
    file: INTERACT,
    name: `space is not a page`,
    from: `  ' ': 'page_down',
`,
    to: ``,
  },
  {
    file: INTERACT,
    name: `a double esc is an alt chord`,
    from: `if (next === undefined || next === '\\u001b') {`,
    to: `if (next === undefined) {`,
  },
  {
    file: INTERACT,
    name: `a CSI ends at a digit`,
    from: `if (code >= 0x40 && code <= 0x7e) return n + 1;`,
    to: `if (code >= 0x30 && code <= 0x7e) return n + 1;`,
  },
  {
    file: INTERACT,
    name: `an alt chord is read as its key`,
    from: `: next === 'O' ? Math.min(chunk.length, n + 3) : n + 2;`,
    to: `: next === 'O' ? Math.min(chunk.length, n + 3) : n + 1;`,
  },
  {
    file: PRESS,
    name: `an open pane walks only drawn panes`,
    from: `const ids = opened ? last.order : drawn;`,
    to: `const ids = drawn;`,
  },
  {
    file: PRESS,
    name: `scroll ignores what paint drew`,
    from: `const view = open === undefined ? {} : { lines, page };`,
    to: `const view = {};`,
  },
  {
    file: PRESS,
    name: `a page is the whole box`,
    from: `const page = open === undefined ? 1 : Math.max(1, open.h - 2);`,
    to: `const page = open === undefined ? 1 : open.h;`,
  },
  { file: PRESS, name: `a stale scroll is not clamped`, from: "const scroll = Math.min(ui.scroll ?? 0, Math.max(0, lines - page));", to: "const scroll = ui.scroll ?? 0;" },
  {
    file: TTY,
    name: `a key before a quit is lost`,
    from: `      view.press(press);
      moved = true;`,
    to: `      moved = true;`,
  },
  { file: TTY, name: `keys do not redraw`, from: "    if (moved) drawSoon();\n", to: "" },
  {
    file: FRAME,
    name: `the cursor never falls back`,
    from: `: (drawn[0] ?? null);`,
    to: `: null;`,
  },
  {
    file: FRAME,
    name: `an off-screen cursor stays`,
    from: `&& drawn.includes(ui.cursor) ?`,
    to: `?`,
  },
  {
    file: COMPOSE,
    name: `the mark counts lines above the box`,
    from: `pane.lines.length - from - (h - 2)`,
    to: `pane.lines.length - (h - 2)`,
  },
  {
    file: COMPOSE,
    name: `the mark never shows`,
    from: `  if (more <= 0) return line.repeat(Math.max(0, width));
  const mark`,
    to: `  if (true) return line.repeat(Math.max(0, width));
  const mark`,
  },
  {
    file: COMPOSE,
    name: `the mark overruns a narrow edge`,
    from: `cells(text) + 2 <= width`,
    to: `cells(text) <= width`,
  },
  { file: PRESS, name: `a chunk's keys each start from the frame`, from: "drawn.includes(ui.cursor) ? ui.cursor : last.cursor;", to: "drawn.includes(ui.cursor) ? last.cursor : last.cursor;" },
  {
    file: FINDINGS,
    name: `false zero from a keyless block`,
    from: `findings: items === null ? 'unavailable' : 'known',`,
    to: `findings: 'known',`,
  },
  {
    file: FINDINGS,
    name: `keyless block is empty`,
    from: `return roots.flatMap(shapes)[0] ?? null;`,
    to: `return roots.flatMap(shapes)[0] ?? [];`,
  },
  {
    file: FINDINGS,
    name: `reader misses the nested shape`,
    from: `if (groups.length > 0) found.push(`,
    to: `if (false) found.push(`,
  },
  {
    file: FINDINGS,
    name: `reader misses the wrapper`,
    from: `const roots = [block, ...(isDoc(block['result']) ? [block['result']] : [])];`,
    to: `const roots = [block];`,
  },
  {
    file: FINDINGS,
    name: `findings lost from the report`,
    from: `    ...(items === null ? {} : { items: shown }),`,
    to: `    ...(items === null ? {} : { items: [] }),`,
  },
  {
    file: FINDINGS,
    name: `an unread block carries an empty list`,
    from: `    ...(items === null ? {} : { items: shown }),`,
    to: `    ...({ items: shown }),`,
  },
  {
    file: FINDINGS,
    name: `the report loses its titles`,
    from: `return severity === undefined ? row : { ...row, severity };`,
    to: `return severity === undefined ? {} : { severity };`,
  },
  {
    file: FINDINGS,
    name: `report_ready gives a format`,
    from: `    report_id: m.report_id,
    bytes: m.bytes,`,
    to: `    report_id: m.report_id,
    format: 'markdown',
    bytes: m.bytes,`,
  },
  {
    file: FINDINGS,
    name: `failure code grades nothing`,
    from: `return code.slice(-2, -1) === '/' ? GRADE.get(code.slice(-2)) : undefined;`,
    to: `return undefined;`,
  },
  {
    file: FINDINGS,
    name: `failure code outranks severity`,
    from: `if (isSeverity(own)) return own;`,
    to: `if (isSeverity(own) && !item['failure_code']) return own;`,
  },
  {
    file: FINDINGS,
    name: `a category's findings assumed a list`,
    from: `isDoc(c) && Array.isArray(c['findings'])`,
    to: `isDoc(c) && 'findings' in c`,
  },
  {
    file: FINDINGS,
    name: `an issues value assumed a list`,
    from: `members(group).flatMap((finding) => members(finding['issues']))`,
    to: `members(group).flatMap((finding) => (finding['issues'] ?? []) as Doc[])`,
  },
  {
    file: FINDINGS,
    name: `a list's members assumed dicts`,
    from: `return Array.isArray(value) ? value.filter(isDoc) : [];`,
    to: `return Array.isArray(value) ? (value as Doc[]) : [];`,
  },
  // D342: an untitled finding is named by its id, kind and place.
  { file: FINDINGS, name: `D342: no label, untitled as before`, from: `named ?? labelOf(item) ?? 'untitled'`, to: `named ?? 'untitled'` },
  { file: FINDINGS, name: `D342: the id left out`, from: `[first(item, ['id', 'record_id']), `, to: `[` },
  { file: FINDINGS, name: `D342: a numeric id is no id`, from: `return typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined;`, to: `return undefined;` },
  { file: FINDINGS, name: `D342: a blank string names the item`, from: `return value.trim() === '' ? undefined : value;`, to: `return value;` },
  { file: FINDINGS, name: `D342: the line dropped from the place`, from: `line === undefined ? file : \`\${file}:\${line}\``, to: `file` },
  { file: FINDINGS, name: `D342: the failure code outranks the class`, from: `['classification', 'class', 'failure_code', 'code']`, to: `['failure_code', 'classification', 'class', 'code']` },
  { file: FINDINGS, name: `D342: joined by the field separator`, from: `parts.join(', ')`, to: `parts.join(' · ')` },
  {
    file: FINDINGS,
    name: `any title prints`,
    from: `const named = [item['title'], item['category']].find((x): x is string => typeof x === 'string' && x !== '');`,
    to: `const named = (item['title'] || item['category'] || 'untitled') as string;`,
  },
  {
    file: FINDINGS,
    name: `the cap keeps everything`,
    from: `(items ?? []).slice(0, FINDINGS_CAP).map(`,
    to: `(items ?? []).map(`,
  },
  {
    file: FINDINGS,
    name: `a cut list says nothing`,
    from: `    ...(items !== null && items.length > FINDINGS_CAP ? { items_cut: true } : {}),
`,
    to: ``,
  },
  {
    file: FINDINGS,
    name: `exactly 500 reads as cut`,
    from: `items.length > FINDINGS_CAP ?`,
    to: `items.length >= FINDINGS_CAP ?`,
  },
  {
    file: FINDINGS,
    name: `a broken block throws`,
    from: `      try {
        return JSON.parse(body.slice(start, fences[j])) as Doc;
      } catch {
        // Not this closer: a fence inside a JSON string is stepped over.
      }`,
    to: `      return JSON.parse(body.slice(start, fences[j])) as Doc;`,
  },
  {
    file: FINDINGS,
    name: `no limit on the fences searched`,
    from: `const fences = all.slice(-FENCE_CAP);`,
    to: `const fences = all;`,
  },
  {
    file: FINDINGS,
    name: `one fence fewer is searched`,
    from: `const fences = all.slice(-FENCE_CAP);`,
    to: `const fences = all.slice(1 - FENCE_CAP);`,
  },
  {
    file: FINDINGS,
    name: `one fence more is searched`,
    from: `const fences = all.slice(-FENCE_CAP);`,
    to: `const fences = all.slice(-FENCE_CAP - 1);`,
  },
  {
    file: FINDINGS,
    name: `the first fences are searched, not the last`,
    from: `const fences = all.slice(-FENCE_CAP);`,
    to: `const fences = all.slice(0, FENCE_CAP);`,
  },
  {
    file: FINDINGS,
    name: `a span is parsed without its \`{\``,
    from: `    if (!OBJECT_AHEAD.test(body)) continue;
`,
    to: ``,
  },
  {
    file: FINDINGS,
    name: `the \`{\` must follow with no whitespace`,
    from: `const OBJECT_AHEAD = /\\s*\\{/y;`,
    to: `const OBJECT_AHEAD = /\\{/y;`,
  },
  {
    file: FINDINGS,
    name: `the first object, not the last`,
    from: `for (let i = fences.length - 1; i >= 0; i -= 1) {`,
    to: `for (let i = 0; i < fences.length; i += 1) {`,
  },
  {
    file: FINDINGS,
    name: `only the next fence can close`,
    from: `for (let j = i + 1; j < fences.length; j += 1) {`,
    to: `for (let j = i + 1; j < Math.min(fences.length, i + 2); j += 1) {`,
  },
  {
    file: FINDINGS,
    name: `the json tag is read in lower case only`,
    from: `body.slice(start, start + 4).toLowerCase() === 'json'`,
    to: `body.slice(start, start + 4) === 'json'`,
  },
  {
    file: FINDINGS,
    name: `a verdict takes any value`,
    from: `.filter((value): value is string => typeof value === 'string')`,
    to: `.filter((value) => value !== undefined)`,
  },
  {
    file: BODY,
    name: `a handback is ignored`,
    from: `    handback,
    final_text: final,`,
    to: `    handback: undefined,
    final_text: final,`,
  },
  {
    file: BODY,
    name: `the first handback wins`,
    from: `handback = input['message'];`,
    to: `handback ??= input['message'];`,
  },
  {
    file: BODY,
    name: `the first text wins`,
    from: `final = block['text'];`,
    to: `final ??= block['text'];`,
  },
  {
    file: BODY,
    name: `any message is a handback`,
    from: `isDoc(input) && typeof input['message'] === 'string' && input['message'] !== ''`,
    to: `isDoc(input) && input['message']`,
  },
  {
    file: BODY,
    name: `the tail keeps everything`,
    from: `      tail.splice(0, Math.max(0, tail.length - TAIL_ENTRIES));
`,
    to: ``,
  },
  {
    file: BODY,
    name: `a tail entry is uncut`,
    from: `text.length > TAIL_ENTRY_CAP ? \`\${text.slice(0, TAIL_ENTRY_CAP)}…\` : text`,
    to: `text`,
  },
  {
    file: BODY,
    name: `tool results stay out of the tail`,
    from: `if (block['type'] === 'tool_result') {`,
    to: `if (false) {`,
  },
  {
    file: BODY,
    name: `nothing readable is an empty tail`,
    from: `transcript_tail: tail.length > 0 ? tail.join('\\n\\n') : undefined,`,
    to: `transcript_tail: tail.join('\\n\\n'),`,
  },
  {
    file: REPORT,
    name: `a refused file reads as empty`,
    from: `        gone = true;
`,
    to: ``,
  },
  {
    file: REPORT,
    name: `a locator from another session resolves`,
    from: `session !== sessionId || `,
    to: ``,
  },
  {
    file: REPORT,
    name: `a locator may carry more parts`,
    from: `rest.length > 0 || `,
    to: ``,
  },
  {
    file: REPORT,
    name: `the agent id is unchecked`,
    from: `|| !ID.test(agent)`,
    to: ``,
  },
  {
    file: BODY,
    name: `the first line’s time is the read’s`,
    from: `if (Number.isFinite(time)) lastMs = time;`,
    to: `if (Number.isFinite(time)) lastMs ??= time;`,
  },
  {
    file: SANITIZE,
    name: `a body is never cut`,
    from: `const shown = encoded.length > cap ? new TextDecoder().decode(encoded.subarray(0, cap)) : text;`,
    to: `const shown = text;`,
  },
  {
    file: SANITIZE,
    name: `a cut body says nothing`,
    from: `return encoded.length > cap ? [...lines, truncatedNote(cap, encoded.length)] : lines;`,
    to: `return lines;`,
  },
  {
    file: SANITIZE,
    name: `tabs reach the screen`,
    from: `clean(line.replaceAll('\\t', TAB).replace(UNPRINTABLE, '�'), Number.MAX_SAFE_INTEGER)`,
    to: `clean(line.replace(UNPRINTABLE, '�'), Number.MAX_SAFE_INTEGER)`,
  },
  {
    file: SANITIZE,
    name: `body lines go uncleaned`,
    from: `clean(line.replaceAll('\\t', TAB).replace(UNPRINTABLE, '�'), Number.MAX_SAFE_INTEGER)`,
    to: `line.replaceAll('\\t', TAB).replace(UNPRINTABLE, '�')`,
  },
  {
    file: CELLS,
    name: `wrap forgets the space`,
    from: `used + 1 + size > room`,
    to: `used + size > room`,
  },
  {
    file: CELLS,
    name: `a wrapped line loses its indent`,
    from: `      out.push(indent + line);`,
    to: `      out.push(line);`,
  },
  {
    file: CELLS,
    name: `a long word overruns`,
    from: `    if (size > room) {`,
    to: `    if (false) {`,
  },
  {
    file: CELLS,
    name: `a wide character overruns a narrow line`,
    from: `cells(raw) > width ? fit(raw, width) : raw`,
    to: `raw`,
  },
  {
    file: REGIONS,
    name: `a body stops at 72 cells`,
    from: `...layoutBody(view.lines, width)]`,
    to: `...layoutBody(view.lines, Math.min(72, width))]`,
  },
  {
    file: REGIONS,
    name: `a body loses its label`,
    from: `...(view.label === null ? [] : [view.label]),`,
    to: ``,
  },
  {
    file: OPEN_PANE,
    name: `a pane with no report shows no body`,
    from: `if (!report.ready) return [join([marked(cap, 'accent'), '—']), ...lines];`,
    to: `if (!report.ready) return [join([marked(cap, 'accent'), '—'])];`,
  },
  {
    file: FOLD,
    name: `a cut report reads whole`,
    from: `cut: data['items_cut'] === true,`,
    to: `cut: false,`,
  },
  {
    file: PROJECT,
    name: `project drops the cut`,
    from: `cut: state === 'known' && report?.cut === true,`,
    to: `cut: report?.cut === true,`,
  },
  { file: LAYOUT, name: `a cut count prints no floor`, from: `\`\${f.count}\${f.cut ? '+' : ''} \${COUNT_WORDS.reported}\``, to: `\`\${f.count} \${COUNT_WORDS.reported}\`` },
  {
    file: FRAME,
    name: `the open pane gets no body`,
    from: `const body = bodies.get(placement.id);`,
    to: `const body = undefined;`,
  },
  {
    file: PIPELINE,
    name: `reports are never read`,
    from: `    if (!more) this.readReports();
`,
    to: ``,
  },
  {
    file: PIPELINE,
    name: `reports are read mid-replay`,
    from: `    if (!more) this.readReports();
`,
    to: `    this.readReports();
`,
    equivalent: `Reading before the poll catches up reads a file the next poll still grows, so the report is read again then: the facts end the same, at more reads. A cost, which tests don't measure, not a behaviour.`,
  },
  {
    file: PIPELINE,
    name: `a running agent’s report is read`,
    from: `      if (!finished(atEnd(raw, this.folded.ends).life)) continue;
`,
    to: ``,
  },
  {
    file: PIPELINE,
    name: `a report is never read again`,
    from: `this.readAt.get(id) === consumed`,
    to: `this.readAt.has(id)`,
  },
  {
    file: PIPELINE,
    name: `a refused read marks the report read`,
    from: `if (read === undefined || read.ok || read.reason !== 'gone') this.readAt.set(id, consumed);`,
    to: `this.readAt.set(id, consumed);`,
  },
  {
    file: PIPELINE,
    name: `a changed-shape read is retried every poll`,
    from: `if (read === undefined || read.ok || read.reason !== 'gone') this.readAt.set(id, consumed);`,
    to: `if (read !== undefined && read.ok) this.readAt.set(id, consumed);`,
    equivalent: `A changed-shape file read again at every poll is refused the same way each time and makes no fact, so the frames are the same at more reads. A cost, which tests don't measure, not a behaviour.`,
  },
  {
    file: TTY,
    name: `a running pane reads its text`,
    from: `    if (!stopped && derive(agent, now).signal !== 'stalled') return new Map();
`,
    to: ``,
  },
  {
    file: BODY,
    name: `a read with no stop says nothing`,
    from: `sourceLabel(asked) : !stopped ?`,
    to: `sourceLabel(asked) : false ?`,
  },
  {
    file: BODY,
    name: `a tail reads as a report`,
    from: `source === 'transcript_tail' ? sourceLabel(source) : null`,
    to: `null`,
  },
  { file: BODY, name: `a gone transcript is a blank pane`, from: `if (!read.ok) return { label: \`\${BODY_HEADS.unavailable}: \${UNREAD[read.reason]}\`, lines: [] };`, to: `if (!read.ok) return { label: null, lines: [] };` },
  {
    file: TTY,
    name: `the cached body outlives its file`,
    from: `const key = \`\${stopped}:\${asked}:\${stat?.ino}:\${stat?.size}:\${stat?.mtimeMs}\`;`,
    to: `const key = \`\${stopped}:\${asked}\`;`,
  },
  {
    file: INTERACT,
    name: `the last page is one line (D143)`,
    from: `const last = Math.max(0, (view.lines ?? 0) - page);`,
    to: `const last = Math.max(0, (view.lines ?? 0) - 1);`,
  },
  {
    file: COMPOSE,
    name: `a stale scroll shows one line (D143)`,
    from: `Math.max(0, pane.lines.length - (h - 2))`,
    to: `Math.max(0, pane.lines.length - 1)`,
  },
  {
    file: PRESS,
    name: `a stale scroll is clamped to one line (D143)`,
    from: `Math.max(0, lines - page));`,
    to: `Math.max(0, lines - 1));`,
  },
  {
    file: CELLS,
    name: `a long word starts on a line of its own`,
    from: `const left = line === '' ? room : room - used - 1;`,
    to: `const left = line === '' ? room : 0;`,
  },
  {
    file: CELLS,
    name: `a wide character takes one free cell`,
    from: `firstCells + cells(chars[taken] as string) <= left`,
    to: `firstCells + 1 <= left`,
  },
  {
    file: SANITIZE,
    name: `combining marks stack uncapped (D125)`,
    from: `replaceHidden(cut).replace(STACKED, '$1');`,
    to: `replaceHidden(cut);`,
  },
  {
    file: SANITIZE,
    name: `five marks are kept (D125)`,
    from: `const STACKED = /([\\p{Mn}\\p{Me}]{4})[\\p{Mn}\\p{Me}]+/gu;`,
    to: `const STACKED = /([\\p{Mn}\\p{Me}]{5})[\\p{Mn}\\p{Me}]+/gu;`,
  },
  {
    file: SANITIZE,
    name: `marks are counted before hidden characters go`,
    from: `replaceHidden(cut).replace(STACKED, '$1')`,
    to: `replaceHidden(cut.replace(STACKED, '$1'))`,
  },
  {
    file: SANITIZE,
    name: `a body keeps what is unprintable`,
    from: `.replace(UNPRINTABLE, '�'), Number.MAX_SAFE_INTEGER)`,
    to: `, Number.MAX_SAFE_INTEGER)`,
  },
  {
    file: SANITIZE,
    name: `a body keeps private use`,
    from: `const UNPRINTABLE = /[^\\p{L}\\p{M}\\p{N}\\p{P}\\p{S}\\p{Zs}]/gu;`,
    to: `const UNPRINTABLE = /[^\\p{L}\\p{M}\\p{N}\\p{P}\\p{S}\\p{Zs}\\p{Co}]/gu;`,
  },
  {
    file: SPOOL_RECORD,
    name: `the spool keeps the whole payload`,
    from: `const kept: Record<string, string> = { session_id: session };`,
    to: `const kept: Record<string, string> = { ...(p as Record<string, string>), session_id: session };`,
  },
  {
    file: SPOOL_RECORD,
    name: `any hook event is spooled`,
    from: `if (typeof event !== 'string' || !HOOK_EVENTS.includes(event)) return undefined;`,
    to: `if (typeof event !== 'string') return undefined;`,
  },
  {
    file: SPOOL_RECORD,
    name: `a spool record takes any session id`,
    from: `if (typeof session !== 'string' || !SESSION_ID.test(session)) return undefined;`,
    to: `if (typeof session !== 'string') return undefined;`,
  },
  {
    file: SPOOL,
    name: `a spool path takes any session id`,
    from: `return SESSION_ID.test(sessionId) ? join(dataRoot(panes), sessionId, SPOOL_FILE) : undefined;`,
    to: `return join(dataRoot(panes), sessionId, SPOOL_FILE);`,
  },
  {
    file: SPOOL_RECORD,
    name: `a bad agent id is kept`,
    from: `if (typeof p['agent_id'] === 'string' && SESSION_ID.test(p['agent_id'])) kept['agent_id'] = p['agent_id'];`,
    to: `if (typeof p['agent_id'] === 'string') kept['agent_id'] = p['agent_id'];`,
  },
  {
    file: SPOOL_RECORD,
    name: `names go uncut`,
    from: `return typeof value === 'string' ? cut(value, NAME_CELLS) : undefined;`,
    to: `return typeof value === 'string' ? value : undefined;`,
  },
  {
    file: SPOOL_RECORD,
    name: `a reason rides on every event`,
    from: `...(event === 'SessionEnd' ? ['reason'] : [])`,
    to: `'reason'`,
  },
  {
    file: SPOOL,
    name: `the spool open follows a link`,
    from: `constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;`,
    to: `constants.O_CREAT | constants.O_NONBLOCK;`,
  },
  {
    file: SPOOL,
    name: `a FIFO spool blocks the open`,
    from: `constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;`,
    to: `constants.O_CREAT | constants.O_NOFOLLOW;`,
  },
  {
    file: SPOOL,
    name: `a linked spool folder is used`,
    from: `return stat.isDirectory() && stat.uid === process.getuid?.() && (stat.mode`,
    to: `return (stat.isDirectory() || stat.isSymbolicLink()) && stat.uid === process.getuid?.() && (stat.mode`,
  },
  {
    file: SPOOL,
    name: `retention ignores age`,
    from: `if (olderThanMs !== 'all' && nowMs - Math.max(`,
    to: `if (olderThanMs !== 'all' && false && nowMs - Math.max(`,
  },
  {
    file: SPOOL,
    name: `retention takes any name`,
    from: `if (!entry.isDirectory() || !SESSION_ID.test(entry.name)) continue;`,
    to: `if (!entry.isDirectory()) continue;`,
  },
  {
    file: SPOOL,
    name: `retention follows a link`,
    from: `if (!entry.isDirectory() || !SESSION_ID.test(entry.name)) continue;`,
    to: `if (!(entry.isDirectory() || entry.isSymbolicLink()) || !SESSION_ID.test(entry.name)) continue;`,
  },
  {
    file: SPOOL,
    name: `retention takes what isn't ours`,
    from: `    rmdirSync(dir); // Fails on anything left inside: that is not ours.`,
    to: `    for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
    rmdirSync(dir);`,
  },
  {
    file: SPOOL,
    name: `retention counts only the spool file's age`,
    from: `  const times = [lstatSync(dir).mtimeMs];`,
    to: `  const times: number[] = [];`,
  },
  {
    file: INSTALL,
    name: `a dangling settings link is written over`,
    from: `if (resolved === undefined && statOf(path)?.isSymbolicLink() === true) return { ok: false, reason: 'dangling_link' };`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `a FIFO at the recorded path is dead, not drift`,
    from: `return error instanceof Refused ? 'drift' : 'dead';`,
    to: `return 'dead';`,
  },
  {
    file: INSTALL,
    name: `a refused settings file reads as no hooks`,
    from: `this.refused = read?.ok === false && read.reason === 'unreadable';`,
    to: `this.refused = false;`,
  },
  {
    file: INSTALL,
    name: `D295: another user's node or package installs (the owner test removed)`,
    from: `  if (owner !== undefined) return { ok: false, refusal: owner.refusal, member: owner.member };\n`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `D295: a root-owned global install is refused`,
    from: `if (s.uid !== uid && s.uid !== 0) return 'foreign_owner';`,
    to: `if (s.uid !== uid) return 'foreign_owner';`,
  },
  {
    file: INSTALL,
    name: `D295: a group-writable file passes (mask narrowed to others)`,
    from: `if ((s.mode & 0o022) !== 0) return 'shared_writable';`,
    to: `if ((s.mode & 0o002) !== 0) return 'shared_writable';`,
  },
  {
    file: INSTALL,
    name: `D295: an other-writable file passes (mask narrowed to group)`,
    from: `if ((s.mode & 0o022) !== 0) return 'shared_writable';`,
    to: `if ((s.mode & 0o020) !== 0) return 'shared_writable';`,
  },
  {
    file: INSTALL,
    name: `D295: package.json is not walked`,
    from: `[...folders, join(pkg, 'package.json'), join(theme, 'package.json')]`,
    to: `[...folders, join(theme, 'package.json')]`,
  },
  {
    file: INSTALL,
    name: `D295: only the folders are walked, not dist/*.js`,
    from: `if (name.endsWith('.js')) paths.push([join(dist, name), 'package']);`,
    to: `if (name.endsWith('.js')) void name;`,
  },
  {
    file: INSTALL,
    name: `D295: every dist file is walked, not only .js`,
    from: `if (name.endsWith('.js')) paths.push([join(dist, name), 'package']);`,
    to: `paths.push([join(dist, name), 'package']);`,
  },
  {
    file: INSTALL,
    name: `D295: a writable bit outranks a foreign owner`,
    from: `return found.find((f) => f.refusal === 'foreign_owner') ?? found[0];`,
    to: `return found[0];`,
  },
  {
    file: INSTALL,
    name: `D295: node is named as the package`,
    from: `[[node, 'node'], `,
    to: `[[node, 'package'], `,
  },
  {
    file: INSTALL,
    name: `D295 M1: signing does not check the package files it hashes`,
    from: `      guard?.(fd, 'package');\n`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `D295 M1: signing does not check node through the fd it hashes`,
    from: `node: fileDigest(target.node, guard && ((fd) => guard(fd, 'node'))),`,
    to: `node: fileDigest(target.node),`,
  },
  {
    file: INSTALL,
    name: `the watch ignores a refused settings file`,
    from: `    if (this.refused) return 'unreadable';
`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `the settings mode is a second stat`,
    from: `mode: mode(opened.stat) }`,
    to: `mode: mode(statSync(target)) }`,
  },
  {
    file: INSTALL,
    name: `a refused package root reads as dead`,
    from: `      if (error instanceof Refused) return 'drift';
      throw error;`,
    to: `      if (error instanceof Refused) return 'dead';
      throw error;`,
  },
  {
    file: INSTALL,
    name: `packageKey allows the root`,
    from: `if (packageDir === sep || packageDir === homedir()) throw`,
    to: `if (packageDir === homedir()) throw`,
  },
  {
    file: INSTALL,
    name: `packageKey allows the home folder`,
    from: `if (packageDir === sep || packageDir === homedir()) throw`,
    to: `if (packageDir === sep) throw`,
  },
  {
    file: INSTALL,
    name: `packageKey walks any number of entries`,
    from: `        if ((seen += 1) > PACKAGE_ENTRY_CAP) throw new Refused('too_many_entries');
        const path = join(dir, name);`,
    to: `        const path = join(dir, name);`,
  },
  {
    file: INSTALL,
    name: `pinOf hashes any number of entries`,
    from: `    if (entries.length > PACKAGE_ENTRY_CAP) throw new Refused('too_many_entries');
`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `a recorded file is read by path, not by the open fd`,
    from: `  const fd = openRegular(path);
  try {
    onFd?.(fd);
    hash.update(readFileSync(fd));
  } finally {
    closeQuietly(fd);
  }`,
    to: `  hash.update(readFileSync(path));`,
  },
  {
    file: INSTALL,
    name: `a settings write over a changed file`,
    from: `  if (currentText(read.path) !== read.text) return 'conflict';
`,
    to: ``,
  },
  {
    file: SPOOL,
    name: `a hard link takes the spool append`,
    from: `const ours = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();`,
    to: `const ours = stat.isFile() && stat.uid === process.getuid?.();`,
  },
  {
    file: SPOOL,
    name: `a session folder others can write to is used`,
    from: `&& (stat.mode & 0o022) === 0;`,
    to: `;`,
  },
  {
    file: SPOOL,
    name: `a folder of someone else's is used`,
    from: `stat.isDirectory() && stat.uid === process.getuid?.() && `,
    to: `stat.isDirectory() && `,
    equivalent: `a folder owned by another user can't be made without root, so the suite can't present one`,
  },
  {
    file: SPOOL,
    name: `a spool file of someone else's is appended to`,
    from: `const ours = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();`,
    to: `const ours = stat.isFile() && stat.nlink === 1;`,
    equivalent: `a file owned by another user can't be made without root, so the suite can't present one`,
  },
  {
    file: SPOOL_RECORD,
    name: `a name is cut by cells alone`,
    from: `if (used > limit || bytes > NAME_BYTES) break;`,
    to: `if (used > limit) break;`,
  },
  {
    file: SPOOL_RECORD,
    name: `a name is cut by bytes alone`,
    from: `if (used > limit || bytes > NAME_BYTES) break;`,
    to: `if (bytes > NAME_BYTES) break;`,
  },
  {
    file: SPOOL_RECORD,
    name: `a name cut re-measures the kept text`,
    from: `    used += cells(char);
`,
    to: `    used = cells(kept + char);
`,
    equivalent: `the byte cap ends the loop within 512 characters, so re-measuring is bounded and cuts the same text`,
  },
  {
    file: INSTALL,
    name: `uninstall drops a shared group whole`,
    from: `      const rest = ((group as Json)['hooks'] as unknown[]).filter((h) => !isOurEntry(h));`,
    to: `      const rest: unknown[] = [];`,
  },
  {
    file: INGEST,
    name: `a spool line at time zero is read`,
    from: `Number.isFinite(t) &&
      t > 0 &&`,
    to: `Number.isFinite(t) &&
      t >= 0 &&`,
  },
  {
    file: INGEST,
    name: `a spool line before time zero is read`,
    from: `Number.isFinite(t) &&
      t > 0 &&`,
    to: `Number.isFinite(t) &&`,
  },
  { file: SPOOL, name: `retention keeps a folder exactly at the limit`, from: `r3Time(panes, entry.name) ?? -Infinity) < olderThanMs`, to: `r3Time(panes, entry.name) ?? -Infinity) <= olderThanMs` },
  {
    file: INSTALL,
    name: `any package passes for the global one`,
    from: `if (pkg !== expected && !linked) {`,
    to: `if (false) {`,
  },
  {
    file: INSTALL,
    name: `a linked cli.js passes`,
    from: `if (real(script) !== script) return refuse('not_global'); // A linked cli.js is not the package's own.`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `no work-tree fence`,
    from: `if (tree !== undefined && (isUnder(node, tree) || isUnder(pkg, tree))) return refuse('cwd_work_tree');`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `the fence checks node only`,
    from: `(isUnder(node, tree) || isUnder(pkg, tree))`,
    to: `isUnder(node, tree)`,
  },
  {
    file: INSTALL,
    name: `the work tree is cwd only`,
    from: `    if (dirname(dir) === dir) return undefined;`,
    to: `    return undefined;`,
  },
  {
    file: INSTALL,
    name: `a worktree's .git file is no work tree`,
    from: `if (lstatSync(join(dir, '.git'), { throwIfNoEntry: false }) !== undefined) return dir;`,
    to: `if (lstatSync(join(dir, '.git'), { throwIfNoEntry: false })?.isDirectory() === true) return dir;`,
  },
  {
    file: INSTALL,
    name: `shell metacharacters pass`,
    from: `if (!SAFE_PATH.test(node) || !SAFE_PATH.test(script)) return refuse('unsafe_path');`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `any node layout passes`,
    from: `if (basename(dirname(node)) !== 'bin') return refuse('node_layout');`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `the digest covers cli.js only`,
    from: `for (const name of names) if (name.endsWith('.js')) add(`,
    to: `for (const name of names) if (name === 'cli.js') add(`,
  },
  {
    file: INSTALL,
    name: `a mode change is no drift`,
    from: `&& a.smode === b.smode &&`,
    to: `&&`,
  },
  {
    file: INSTALL,
    name: `a node change is no drift`,
    from: `return a.pin === b.pin && a.node === b.node`,
    to: `return a.pin === b.pin`,
  },
  // D150: the guard `[ -f script ] &&` is gone; the inline check is the guard. These three are the check's.
  { file: INSTALL, name: `the check is skipped: the import runs unconditionally`, from: `g("node_modules/@uluops/agent-pane-theme/");if(h.digest("hex")===x){`, to: `g("node_modules/@uluops/agent-pane-theme/");if(true){` },
  { file: INSTALL, name: `package.json is left out of the pin`, from: `    add(\`\${root}package.json\`, join(packageDir, root, 'package.json'));
`, to: `` },
  // D338: the theme package the hook also runs is in the pin, the check, the owner walk and the watch's key.
  { file: INSTALL, name: `D338: the theme package is left out of the pin`, from: `return pinOver(packageDir, ['', \`\${THEME_DIR}/\`], guard);`, to: `return pinOver(packageDir, [''], guard);` },
  // D338 (amended 2026-12-18): a /2 entry is checked by its own pin, and reads outdated only while that passes.
  { file: INSTALL, name: `D338: a /2 entry is checked against the /3 pin`, from: `(entry.v2 === true ? pinOfV2(packageDir) : pinOf(packageDir))`, to: `pinOf(packageDir)` },
  { file: INSTALL, name: `D338: a /2 entry whose check passes reads ok`, from: `return entry.v2 === true ? 'outdated' : 'ok';`, to: `return 'ok';` },
  { file: INSTALL, name: `D338: every /2 entry reads outdated, as D338 was first written`, from: `if ((entry.v2 === true ? pinOfV2(packageDir) : pinOf(packageDir)) !== entry.signature.pin) return 'refused';`, to: `if (entry.v2 === true) return 'outdated';
    if (pinOf(packageDir) !== entry.signature.pin) return 'refused';` },
  { file: INSTALL, name: `D338: a /2 pin is compared with a /3 one at re-pin`, from: `e.legacy !== true && e.v2 !== true && e.node !== ''`, to: `e.legacy !== true && e.node !== ''` },
  { file: INSTALL, name: `D338: a /2 install's watch key needs the theme package`, from: `packageKey(packageDir, first.v2 !== true)`, to: `packageKey(packageDir)` },
  { file: INSTALL, name: `D338: the inline check skips the theme package`, from: `g("");g("node_modules/@uluops/agent-pane-theme/");`, to: `g("");` },
  { file: INSTALL, name: `D338: the folders on the theme package's path are not walked`, from: `const folders = [pkg, join(pkg, 'node_modules'), join(pkg, 'node_modules', '@uluops'), theme];`, to: `const folders = [pkg];` },
  { file: INSTALL, name: `D338: the theme package's dist is not walked for owners`, from: `for (const dist of [join(pkg, 'dist'), join(theme, 'dist')])`, to: `for (const dist of [join(pkg, 'dist')])` },
  { file: INSTALL, name: `D338: the watch's key leaves out the theme package's dist`, from: `    walk(join(theme, 'dist'));
`, to: `` },
  { file: INSTALL, name: `a re-pin is allowed at the same version`, from: `e.signature.ver === now.ver && e.signature.pin !== now.pin`, to: `e.signature.ver !== now.ver && e.signature.pin !== now.pin` },
  {
    file: INSTALL,
    name: `install drops others' groups`,
    from: `if (!isOurs(group)) return [group];`,
    to: `if (!isOurs(group)) return [];`,
  },
  {
    file: INSTALL,
    name: `ours goes before theirs`,
    from: `hooks[event] = [...(Array.isArray(existing) ? existing : []), group];`,
    to: `hooks[event] = [group, ...(Array.isArray(existing) ? existing : [])];`,
  },
  {
    file: INSTALL,
    name: `install twice adds twice`,
    from: `  const base = withoutOurs(settings);`,
    to: `  const base = settings;`,
  },
  {
    file: INSTALL,
    name: `settings replace the link`,
    from: `const target = resolved ?? path;`,
    to: `const target = path;`,
  },
  {
    file: INSTALL,
    name: `settings lose their mode`,
    from: `  chmodSync(temp, fileMode);
`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `a no-op uninstall writes a file`,
    from: `if (read.value === next || read.text === text) return 'unchanged';`,
    to: `if (read.text === text) return 'unchanged';`,
  },
  {
    file: INSTALL,
    name: `one event is a whole install`,
    from: `if (this.entries.length < EVENTS.length) return 'none';`,
    to: `if (this.entries.length < 1) return 'none';`,
  },
  {
    file: INSTALL,
    name: `a missing file is drift, not dead`,
    from: `if (keys.some((k) => k === undefined)) return 'dead';`,
    to: `if (keys.some((k) => k === undefined)) return 'drift';`,
  },
  {
    file: INSTALL,
    name: `an edited entry of ours is trusted`,
    from: `if (this.entries.some((e) => e.node === '')) return 'drift'; // Ours, but not as install wrote it.`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `the digest is never rechecked`,
    from: `if (this.checked?.key !== joined) this.checked`,
    to: `if (this.checked === undefined) this.checked`,
  },
  {
    file: INGEST,
    name: `the spool takes any session`,
    from: `      payload['session_id'] === this.binding.sessionId &&
`,
    to: ``,
  },
  {
    file: INGEST,
    name: `the spool takes any agent id`,
    from: `(payload['agent_id'] === undefined || (typeof payload['agent_id'] === 'string' && SESSION_ID.test(payload['agent_id'])))`,
    to: `true`,
  },
  {
    file: INGEST,
    name: `the spool takes any event`,
    from: `      HOOK_EVENTS.includes(event) &&
`,
    to: ``,
  },
  {
    file: INGEST,
    name: `the spool's mtime caps nothing`,
    from: `      this.seeFile(read.mtimeMs); // The spool from U17 (D111): no hook line is later than its file.
`,
    to: ``,
  },
  {
    file: INGEST,
    name: `a hook line is no source time`,
    from: `    this.newestLineMs = Math.max(this.newestLineMs, t * 1000);
    const pane = this.spools[spool]`,
    to: `    const pane = this.spools[spool]`,
  },
  {
    file: INGEST,
    name: `a bad spool line is not counted`,
    from: `    if (!valid) {
      this.skippedLines.set(SPOOL_SKIPS, (this.skippedLines.get(SPOOL_SKIPS) ?? 0) + 1);
      return;`,
    to: `    if (!valid) {
      return;`,
  },
  {
    file: TTY,
    name: `drift is silent`,
    from: `...(hookState === 'drift' ? [HOOK_DRIFT] : []),`,
    to: ``,
  },
  { file: TTY, name: `a dead hook reads as live`, from: "return this.hookState === 'none' || this.hookState === 'dead';", to: "return this.hookState === 'none';" },
  {
    file: TTY,
    name: `waits never show`,
    from: `const hooks = hookState === 'ok' || hookState === 'drift' || hookState === 'outdated';`,
    to: `const hooks = false;`,
  },
  { file: TTY, name: `the install is never looked at`, from: "    this.hookState = this.hooks.state();\n", to: "" },
  {
    file: PIPELINE,
    name: `the spool is never read`,
    from: `this.ingest = new Ingest(binding, spool);`,
    to: `this.ingest = new Ingest(binding);`,
  },
  {
    file: VIEW_LINE,
    name: `drift ranks last`,
    from: `['source', 'drift', 'bind',`,
    to: `['source', 'bind',`,
  },
  {
    file: BINDING,
    name: `the engine id binds by prefix`,
    from: `const [match] = listSessions(roots).filter((s) => s.id === id);`,
    to: `const [match] = listSessions(roots).filter((s) => s.id.startsWith(id));`,
  },
  {
    file: BINDING,
    name: `the engine id beats --session`,
    from: `  if (session !== undefined) return bindFlag(roots, session);
  const engine = engineSession !== undefined && engineSession !== '';
  if (engine && engineVouched === true) return bindEngineId(roots, engineSession);`,
    to: `  const engine = engineSession !== undefined && engineSession !== '';
  if (engine && engineVouched === true) return bindEngineId(roots, engineSession);
  if (session !== undefined) return bindFlag(roots, session);`,
  },
  {
    file: BINDING,
    name: `the engine id takes any text`,
    from: `if (!SESSION_ID.test(id)) return refuse('engine_invalid');`,
    to: ``,
  },
  {
    file: BINDING,
    name: `an empty engine id binds nothing`,
    from: `const engine = engineSession !== undefined && engineSession !== '';`,
    to: `const engine = engineSession !== undefined;`,
  },
  // --- D146: the session variable counts only under a claude ancestor ---------------------------
  { file: BINDING, name: `the variable binds without an ancestor`, from: `if (engine && engineVouched === true) return`, to: `if (engine) return` },
  { file: BINDING, name: `an unchecked ancestry vouches`, from: `if (engine && engineVouched === true) return`, to: `if (engine && engineVouched !== false) return` },
  { file: BINDING, name: `an ignored variable is not flagged`, from: `return engine ? { ...rest, engineIgnored: true } : rest;`, to: `return rest;` },
  { file: BINDING, name: `an ignored variable says nothing`, from: `const ignored = result.engineIgnored === true ? [ENGINE_IGNORED] : [];`, to: `const ignored: Notice[] = [];` },
  { file: BINDING, name: `a guess hides the ignored variable`, from: `? [GUESSED, ...ignored]`, to: `? [GUESSED]` },
  { file: ANCESTRY, name: `a process named claude is not claude`, from: `return name === 'claude' || ARGV0.test(args)`, to: `return ARGV0.test(args)` },
  { file: ANCESTRY, name: `claude anywhere on a command line is claude`, from: String.raw`const ARGV0 = /^(?:\S*\/)?claude(?:\s|$)/;`, to: String.raw`const ARGV0 = /claude(?:\s|$)/;` },
  { file: ANCESTRY, name: `an npm install is not claude`, from: ` || NPM_PACKAGE.test(args);`, to: `;` },
  { file: ANCESTRY, name: `pid 1 is walked`, from: `hops < MAX_HOPS && pid > 1;`, to: `hops < MAX_HOPS && pid > 0;` },
  { file: ANCESTRY, name: `the walk takes one hop too many`, from: `hops < MAX_HOPS && pid > 1;`, to: `hops <= MAX_HOPS && pid > 1;` },
  { file: ANCESTRY, name: `an unseen pid vouches`, from: `    if (proc === undefined) return false;
    if (isClaude(proc)) return true;`, to: `    if (proc === undefined) return true;
    if (isClaude(proc)) return true;` },
  { file: ANCESTRY, name: `stat ppid read from the state field`, from: `const ppid = Number(stat.slice(close + 2).split(' ')[1]);`, to: `const ppid = Number(stat.slice(close + 2).split(' ')[0]);` },
  { file: ANCESTRY, name: `comm ends at the first paren`, from: `const close = stat.lastIndexOf(')');`, to: `const close = stat.indexOf(')');` },
  { file: ANCESTRY, name: `cmdline keeps its NULs`, from: String.raw`.replace(/\0+$/, '').replace(/\0/g, ' ');`, to: String.raw`.replace(/\0+$/, '');` },
  { file: ANCESTRY, name: `ps rows keep the name column's padding`, from: String.raw`/^\s*(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/`, to: String.raw`/^\s*(\d+)\s+(\d+)\s+(\S+)\s?(.*)$/` },
  {
    file: ANCESTRY,
    name: `ps found on PATH`,
    from: `const PS = '/bin/ps';`,
    to: `const PS = 'ps';`,
    equivalent: 'tests never plant a ps on PATH; the absolute path is held by reading, as SAFE_PATH-style hardening',
  },
  // --- D148: a global install under another prefix says so -----------------------------------------
  { file: INSTALL, name: `a prefix mismatch reads as not global`, from: `if (!isNpmGlobal(pkg, script)) return refuse('prefix_mismatch');`, to: `if (!isNpmGlobal(pkg, script)) return refuse('not_global');` },
  { file: INSTALL, name: `every wrong copy reads as a prefix mismatch`, from: `if (!pkg.endsWith(sep + PACKAGE)) return refuse('not_global');`, to: `if (!pkg.endsWith(sep + PACKAGE)) return refuse('prefix_mismatch');` },
  // --- D356: npm's own link, under any prefix -----------------------------------------------------
  { file: INSTALL, name: `D356: any global folder passes, linked or not`, from: `if (!isNpmGlobal(pkg, script)) return refuse('prefix_mismatch');`, to: `` },
  { file: INSTALL, name: `D356: npm's link proves nothing`, from: `if (!isNpmGlobal(pkg, script)) return`, to: `return` },
  { file: INSTALL, name: `D356: a file in the link's place passes`, from: `?.isSymbolicLink() === true && real(bin) === script`, to: `?.isSymbolicLink() === true || real(bin) !== undefined` },
  { file: INSTALL, name: `D356: a link to another copy passes`, from: `?.isSymbolicLink() === true && real(bin) === script`, to: `?.isSymbolicLink() === true` },
  // --- D147, D149: the main thread's prompt on the view line ---------------------------------------
  // D147's own failure, put back: a prompt counts only once something of its call is on disk.
  // Re-anchored by DA-3: `mainBlock` is now the oldest of `standingMainBlocks`, which holds the rule.
  { file: DERIVE, name: `a main prompt needs its call on disk (the D147 guard)`, from: `export function standingMainBlocks({ blocks, tools, starts, results, interrupts, ticks, ended }: MainFacts): number[] {
`, to: `export function standingMainBlocks({ blocks, tools, starts, results, interrupts, ticks, ended }: MainFacts): number[] {
  if (ticks.length === 0 && results.length === 0) return [];
` },
  { file: DERIVE, name: `a result at the prompt's instant answers it`, from: `left.findIndex((r) => r.t > block &&`, to: `left.findIndex((r) => r.t >= block &&` },
  { file: DERIVE, name: `the asking request ends its own prompt`, from: `ticks.some((t) => t > block) ||`, to: `ticks.some((t) => t >= block) ||` },
  { file: DERIVE, name: `an end at the prompt's instant leaves it`, from: `(ended !== null && ended >= block);`, to: `(ended !== null && ended > block);` },
  { file: DERIVE, name: `one result closes every main prompt`, from: `const [answer] = left.splice(at, 1) as [MainResult];`, to: `const answer = left[at] as MainResult;` },
  { file: DERIVE, name: `main prompts in arrival order`, from: `for (const block of [...blocks].sort((a, b) => a - b)) {`, to: `for (const block of [...blocks]) {` },
  { file: DERIVE, name: `main results in arrival order`, from: `const left = [...results].sort((a, b) => a.t - b.t);`, to: `const left = [...results];` },
  { file: DERIVE, name: `no result ends a main prompt`, from: `const left = [...results].sort((a, b) => a.t - b.t);`, to: `const left: MainResult[] = [];` },
  { file: DERIVE, name: `an interrupt ends no main prompt`, from: `interrupts.some((t) => t > block) || `, to: `` },
  { file: DERIVE, name: `an interrupt from before ends the prompt`, from: `interrupts.some((t) => t > block)`, to: `interrupts.some((t) => t >= 0)` },
  { file: INGEST, name: `a repeat line of one message is a new request`, from: `if (!this.mainMessages.has(message['id'])) {`, to: `if (true) {` },
  // D147's rule, put back: only a result a person's source is on answers, so a No or an Esc leaves it.
  { file: INGEST, name: `only a sourced result answers (the D147 rule)`, from: `if (block['type'] === 'tool_result') this.mainResults.push({ id: typeof block['tool_use_id'] === 'string' ? block['tool_use_id'] : null, t });`, to: `if (block['type'] === 'tool_result' && line['permissionDecision'] !== undefined) this.mainResults.push({ id: null, t });` },
  { file: INGEST, name: `a main result is never kept`, from: `if (block['type'] === 'tool_result') this.mainResults.push({ id: typeof block['tool_use_id'] === 'string' ? block['tool_use_id'] : null, t });`, to: `` },
  // DB-138: a Yes closes a main prompt at its call's start.
  { file: DERIVE, name: `a start closes no main prompt (DB-138)`, from: `if (yes !== undefined && (`, to: `if (false && yes !== undefined && (` },
  { file: DERIVE, name: `any tool's start closes a main prompt (DB-138)`, from: `s.name === tools.get(block) && `, to: `` },
  { file: DERIVE, name: `a start from before closes a main prompt (DB-138)`, from: `begun.find((s) => s.t > block && `, to: `begun.find((s) => ` },
  { file: DERIVE, name: `a start at the prompt's instant closes it (DB-138)`, from: `begun.find((s) => s.t > block && `, to: `begun.find((s) => s.t >= block && ` },
  { file: DERIVE, name: `a start is never used up (DB-138)`, from: `      used.add(yes.id);\n`, to: `` },
  { file: DERIVE, name: `a start outranks an earlier result (DB-138)`, from: `(at === -1 || yes.t <= (left[at] as MainResult).t)`, to: `true` },
  { file: DERIVE, name: `starts in arrival order (DB-138)`, from: `const begun = [...starts].sort((a, b) => a.t - b.t);`, to: `const begun = [...starts];` },
  { file: INGEST, name: `a start line is not read (DB-138)`, from: ` || text.includes('"type":"call-started"');`, to: `;` },
  { file: INGEST, name: `a restarted transcript keeps its starts (DB-138)`, from: `    this.mainStarts = [];\n`, to: `` },
  { file: INGEST, name: `a prompt's tool is not kept (DB-138)`, from: `if (tool !== null) this.mainTools.set(asked, tool);`, to: `` },
  // D299: the pairing slack.
  { file: DERIVE, name: `no pairing slack (43c81c5f)`, from: `(p) => p <= t + PAIRING_SLACK_MS)`, to: `(p) => p <= t)` },
  { file: DERIVE, name: `any later prompt accounts for an answer (43c81c5f)`, from: `(p) => p <= t + PAIRING_SLACK_MS)`, to: `() => true)` },
  // D298, D355: a fork's inherited lines.
  { file: LINES, name: `a fork's inherited lines are read (D355)`, from: `  return { state: 'inherited', line: undefined };`, to: `  return { state: 'inherited', line };` },
  { file: LINES, name: `fork-context-ref says nothing (D355)`, from: ` && line['type'] !== 'fork-context-ref')`, to: `)` },
  { file: LINES, name: `isFork says nothing (D355)`, from: `state === 'unread' && !isFork && `, to: `state === 'unread' && ` },
  { file: LINES, name: `the parent's result stays on the fork's prompt (D355)`, from: `content: blocks.filter((b) => b['type'] !== 'tool_result')`, to: `content: blocks` },
  { file: LINES, name: `a mention of the mark ends the inherited lines (D355)`, from: `.startsWith(FORK_PROMPT)`, to: `.includes(FORK_PROMPT)` },
  { file: LINES, name: `an unrecognized fork prompt loses the agent (D355)`, from: `  if (line['type'] === 'assistant' && line['attributionAgent'] === 'fork') return { state: 'own', line };\n`, to: `` },
  { file: INGEST, name: `the follower ignores isFork (D355)`, from: `    agent.isFork = value['isFork'] === true;\n`, to: `` },
  { file: INGEST, name: `a restarted fork is read as its own (D355)`, from: `        agent.fork = 'unread';\n`, to: `` },
  { file: CATCH_UP, name: `catch-up ignores isFork (D355)`, from: `isDoc(input.meta) && input.meta['isFork'] === true`, to: `false` },
  { file: CATCH_UP, name: `a fork's report can be its parent's words (D355)`, from: `bodyOf(own)`, to: `bodyOf(whole === '' ? [] : whole.split('\\n'))` },
  // DB-74 (C-9): a call closes no main prompt. D152's rule, put back, is the control: it closed every prompt
  // whose call is on disk before it, which on C-9's build is every main prompt.
  // Re-anchored by DA-3 to `standingMainBlocks`.
  { file: DERIVE, name: `D152's call window put back (DB-74 control)`, from: `export function standingMainBlocks({ blocks, tools, starts, results, interrupts, ticks, ended }: MainFacts): number[] {
  const standing: number[] = [];
  const left = [...results].sort((a, b) => a.t - b.t);
  const begun = [...starts].sort((a, b) => a.t - b.t);
  const used = new Set<string>(); // Ids a prompt already used up by its start or its result.
  const over = (block: number) =>
    interrupts.some((t) => t > block) || ticks.some((t) => t > block) || (ended !== null && ended >= block);
  for (const block of [...blocks].sort((a, b) => a - b)) {
`, to: `export function standingMainBlocks({ blocks, tools, starts, calls, results, interrupts, ticks, ended }: MainFacts): number[] {
  const standing: number[] = [];
  const left = [...results].sort((a, b) => a.t - b.t);
  const begun = [...starts].sort((a, b) => a.t - b.t);
  const used = new Set<string>(); // Ids a prompt already used up by its start or its result.
  const over = (block: number) =>
    interrupts.some((t) => t > block) || ticks.some((t) => t > block) || (ended !== null && ended >= block);
  for (const block of [...blocks].sort((a, b) => a - b)) {
    const asked = calls
      .filter((c) => !used.has(c.id) && c.t >= block - 5000 && c.t <= block && !results.some((r) => r.id === c.id && r.t < block))
      .sort((a, b) => b.t - a.t)[0];
    if (asked !== undefined) {
      used.add(asked.id);
      continue;
    }
` },
  { file: DERIVE, name: `a result id closes every prompt it meets`, from: `      if (answer.id !== null) used.add(answer.id);
`, to: `` },
  { file: INGEST, name: `a main call is never kept`, from: `if (block['type'] === 'tool_use' && typeof block['id'] === 'string') this.mainCalls.push({ id: block['id'], t });`, to: `` },
  { file: INGEST, name: `a restarted main transcript keeps its calls`, from: `    this.mainCalls = [];
`, to: `` },
  { file: INGEST, name: `the interrupt marker is never kept`, from: `    if (interrupted(blocks)) this.mainInterrupts.push(t);
`, to: `` },
  { file: INGEST, name: `the interrupt marker never passes the filter`, from: ` || text.includes('[Request interrupted')`, to: `` },
  { file: INGEST, name: `a subagent prompt blocks the main thread`, from: `if (who === null) {
        this.mainBlocks.push`, to: `if (true) {
        this.mainBlocks.push` },
  { file: INGEST, name: `the session end leaves the main prompt`, from: `    this.mainEnded = Math.max(this.mainEnded ?? 0, t * 1000);
`, to: `` },
  { file: INGEST, name: `a restarted main transcript keeps its answers`, from: `    if (main.restarted) this.resetMain();
`, to: `` },
  { file: INGEST, name: `a restarted main transcript keeps its prompts`, from: `  private resetMain(): void {
    this.mainBlocks = [];
`, to: `  private resetMain(): void {
` },
  { file: INGEST, name: `a restarted spool keeps its main prompts`, from: `      this.skippedLines.delete(SPOOL_SKIPS);
      this.mainBlocks = [];
      this.mainTools = new Map();
      this.agentPrompts.clear();
`, to: `      this.skippedLines.delete(SPOOL_SKIPS);
      this.agentPrompts.clear();
` },
  { file: INGEST, name: `a text-only request is never read`, from: `const watched = tools || text.includes('"usage"') ||`, to: `const watched = tools ||` },
  { file: INGEST, name: `a text line is gated`, from: `    if (tools) this.gate.checkMain(line);`, to: `    this.gate.checkMain(line);` },
  { file: VIEW_LINE, name: `the main prompt is never drawn`, from: `  if (view.mainBlocked !== undefined && view.mainBlocked !== null) parts.push(\`main ⏸ BLOCKED \${view.mainBlocked}\`);
`, to: `` },
  { file: INSTALL, name: `the target's own work tree is not checked`, from: `if (own !== undefined && !isNvmClone(own) && !isHomebrewPrefix(own, brewPrefix)) return refuse('in_work_tree');`, to: `` },
  // D312: Homebrew's prefix-clone is exempt only with its marker, only at the root, only as D181's prefix.
  { file: INSTALL, name: `every work tree is Homebrew's prefix`, from: `if (lstatSync(join(tree, 'Library', 'Homebrew', 'brew.sh'), { throwIfNoEntry: false })?.isFile() !== true) return false;`, to: `` },
  { file: INSTALL, name: `any path named brew.sh is the marker`, from: `?.isFile() !== true) return false;`, to: `=== undefined) return false;` },
  { file: INSTALL, name: `an enclosing work tree is ignored`, from: `return above === tree || workTreeOf(above) === undefined;`, to: `return true;` },
  { file: INSTALL, name: `brew.sh exempts a tree that is not the prefix`, from: `if (prefix === undefined || tree !== prefix) return false;`, to: `if (prefix === undefined) return false;` },
  { file: INSTALL, name: `brew.sh exempts outside D181's layout`, from: `const brewPrefix = linked || (pkg.endsWith(sep + PACKAGE) && isUnder(node, join(prefix, 'Cellar'))) ? prefix : undefined;`, to: `const brewPrefix = prefix;` },
  { file: INSTALL, name: `Homebrew's exemption is never granted`, from: `&& !isHomebrewPrefix(own, brewPrefix)`, to: `` },
  { file: INSTALL, name: `every work tree is nvm's clone`, from: `return lstatSync(join(tree, 'nvm.sh'), { throwIfNoEntry: false }) !== undefined;`, to: `return true;` },
  // D151 part 2.
  { file: TTY, name: `a hung-up terminal is a failure`, from: `      if (terminalGone(error)) {`, to: `      if (false) {` },
  { file: TTY, name: `a frame starts before the last one is out`, from: `      if (rest !== undefined && rest.length > 0) next = bytes;
      else rest = bytes;`, to: `      rest = bytes;` },
  // 2026-11-12 (Alex): keys showed late and frames finished line by line; and the open pane's walk order (D173).
  { file: TTY, name: `a frame behind an unfinished one is dropped`, from: `      if (rest !== undefined && rest.length > 0) next = bytes;`, to: `      if (rest !== undefined && rest.length > 0) return false;` },
  { file: TTY, name: `the frame waiting is never written`, from: `      rest = next;
      next = undefined;`, to: `      rest = undefined;
      next = undefined;` },
  { file: TTY, name: `what the terminal could not take waits for the next draw`, from: `    if (flushing === undefined && screen.flush !== undefined && screen.flush() !== 'done') flushing = io.later(guarded(settle(FLUSH_MS * 2)), FLUSH_MS);`, to: `` },
  { file: TTY, name: `a terminal that drains slowly backs off anyway`, from: `    if (did === 'moved') flushing = io.later(guarded(settle(FLUSH_MS * 2)), FLUSH_MS);`, to: `    if (did === 'moved') flushing = io.later(guarded(settle(Math.min(wait * 2, POLL_MS))), wait);` },
  { file: TTY, name: `a frame the terminal took part of is never tried again`, from: `    if (did === 'moved') flushing = io.later(guarded(settle(FLUSH_MS * 2)), FLUSH_MS);
`, to: `` },
  { file: TTY, name: `a write that takes nothing is tried at once again`, from: `        if (wrote <= 0) return moved ? 'moved' : 'stuck';
`, to: `` },
  { file: TTY, name: `a stuck terminal is tried as often forever`, from: `guarded(settle(Math.min(wait * 2, POLL_MS)))`, to: `guarded(settle(wait))` },
  { file: TTY, name: `a stuck terminal is tried ever more rarely`, from: `guarded(settle(Math.min(wait * 2, POLL_MS)))`, to: `guarded(settle(wait * 2))` },
  { file: TTY, name: `the way out waits behind a held frame`, from: `      for (let n = 0; n < LEAVE_TRIES && screen.flush !== undefined && screen.flush() !== 'done'; n++);
`, to: `` },
  { file: FRAME, name: `an open pane walks spawn order`, from: `    order: listOrder(panes),`, to: `    order: panes.map((pane) => pane.id),` },
  { file: ARRANGE, name: `the walk keeps finished panes in spawn order`, from: `...newest(panes.filter((p) => p.signal === 'done'))].map((p) => p.id);`, to: `...panes.filter((p) => p.signal === 'done')].map((p) => p.id);` },
  { file: ARRANGE, name: `the walk forgets attention`, from: `  return [...attentionFirst(panes.filter((p) => p.signal !== 'done')), ...newest(`, to: `  return [...panes.filter((p) => p.signal !== 'done'), ...newest(` },
  { file: ARRANGE, name: `the walk puts finished panes first`, from: `  return [...attentionFirst(panes.filter((p) => p.signal !== 'done')), ...newest(panes.filter((p) => p.signal === 'done'))].map((p) => p.id);`, to: `  return [...newest(panes.filter((p) => p.signal === 'done')), ...attentionFirst(panes.filter((p) => p.signal !== 'done'))].map((p) => p.id);` },
  { file: TTY, name: `a frame the terminal couldn't take is dropped`, from: `          if ((error as { code?: unknown }).code === 'EAGAIN') return moved ? 'moved' : 'stuck';`, to: `          if ((error as { code?: unknown }).code === 'EAGAIN') { rest = undefined; return moved ? 'moved' : 'stuck'; }` },
  { file: TTY, name: `a terminal that goes away keeps the view`, from: `    keyboard.on('end', onGone);
`, to: `` },
  { file: TTY, name: `a terminal read error keeps the view`, from: `    keyboard.on('error', onGone);
`, to: `` },
  { file: INGEST, name: `the silent check's pairing ignores the spool`, from: `.map((a) => a.t),
        prompts,`, to: `.map((a) => a.t),
        [],` },
  { file: INGEST, name: `an answer from before the install counts`, from: `>= since).map(`, to: `>= -Infinity).map(` },
  { file: INGEST, name: `an answer is dated by its own line, not its call (D291)`, from: `: (this.callStart.get(who)?.get(a.call) ?? a.t)`, to: `: a.t` },
  { file: FINDINGS, name: `findings take the longest shape again (D288)`, from: `return roots.flatMap(shapes)[0] ?? null;`, to: `const all = roots.flatMap(shapes); return all.length === 0 ? null : all.reduce((best, list) => (list.length > best.length ? list : best));` },
  { file: FINDINGS, name: `a transcript tail is read for findings (D289)`, from: `m.source === 'transcript_tail' ? undefined : found`, to: `found` },
  { file: INGEST, name: `any source starting user is an answer`, from: `!ANSWERED.has(said['source'])`, to: `!String(said['source']).startsWith('user')` },
  { file: TTY, name: `the silent check is given no install time`, from: `this.pipeline.silent(now, this.surround.installedAt())`, to: `this.pipeline.silent(now)` },
  // D219: the build stamp rides in the version re-pin compares.
  { file: INSTALL, name: `the build stamp is left out of the version (D219)`, from: `const ver = stamp === undefined ? version : \`\${version}+\${stamp}\`;`, to: `const ver = version;` },
  { file: INSTALL, name: `a stamp of the wrong shape reads as none (D219)`, from: `if (found === null) throw new Refused('version');`, to: `if (found === null) return undefined;` },
  { file: INSTALL, name: `a package with no stamp is refused (D219)`, from: `if ((error as { code?: unknown }).code === 'ENOENT') return undefined;`, to: `` },
  { file: INSTALL, name: `the watch knows no install time`, from: `return this.changedMs;`, to: `return undefined;` },
  { file: INSTALL, name: `a /1 entry reads as drift`, from: `if (this.entries.some((e) => e.legacy === true)) return 'outdated'; // D154: the old format is not drift.`, to: `if (this.entries.some((e) => e.legacy === true)) return 'drift';` },
  { file: INSTALL, name: `parseCommand trusts a pin argument that is not the pin recorded`, from: `  if (pinned !== pin) return undefined; // The pin argument is the pin recorded.`, to: `` },
  { file: INSTALL, name: `parseCommand accepts only a pin argument that is not the pin recorded`, from: `if (pinned !== pin)`, to: `if (pinned === pin)` },
  { file: FRAME, name: `frame drops the main prompt`, from: `mainBlocked: status.mainBlocked ?? null,`, to: `mainBlocked: null,` },
  // U18: the loader (§8.4.2) and the version label (D74). The validator's (D157) moved with it to @uluops/agent-pane-theme (D336).
  { file: FRAME, name: `a theme's captions never reach paint`, from: `report: body }) }, lookOf(theme));`, to: `report: body }) }, PLAIN_LOOK);` },
  { file: FRAME, name: `a theme's closing line is dropped`, from: `closing: typeof closing === 'string' ? closing : null };`, to: `closing: null };` },
  { file: FRAME, name: `a caption need not be a string`, from: `if (typeof text === 'string') words[region] = text;`, to: `words[region] = text as string;` },
  { file: SPRITE, name: `an emblem cell paints alert (D161)`, from: `const ROLES: ReadonlySet<string> = new Set(['accent', 'ink', 'muted']);`, to: `const ROLES: ReadonlySet<string> = new Set(['accent', 'alert', 'ink', 'muted']);` },
  { file: THEMES, name: `a theme loads uncleaned (D229)`, from: `return { theme: cleanAll(without(value, dropped.map(({ at }) => at))) as Theme, dropped };`, to: `return { theme: without(value, dropped.map(({ at }) => at)) as Theme, dropped };` },
  // P-d1a (recorder spec §7.4): the palette as drawing reads it, the report lines, and preview's open pane.
  { file: STYLE, name: `P-d1a: the shape guard reads the palette only`, from: `if (!isObject(written) || !ROLES.every((role) => isObject(written[role]))) return null;`, to: `if (!isObject(written)) return null;` },
  { file: STYLE, name: `P-d1a: an array is a palette`, from: `const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);`, to: `const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;` },
  { file: STYLE, name: `P-d1a: ansi256 not derived for a palette`, from: `lazyColour(written[role] as WrittenColour)`, to: `(written[role] as Colour)` },
  { file: STYLE, name: `P-d1b: a lazy ansi256 derives the wrong index (e12)`, from: `derived ??= nearest256(written.truecolor);`, to: `derived ??= 16;` },
  { file: STYLE, name: `P-d1b: a written ansi256 is derived anyway when lazy`, from: `if (written.ansi256 !== undefined) return colourOf(written);`, to: `if (false) return colourOf(written);` },
  { file: CHECK, name: `P-d1a: the accent line printed for a kept accent (e7)`, from: `if (dropped.length > 0) {`, to: `if (true) {` },
  { file: CHECK, name: `P-d1a: the 16-colour basis unnamed`, from: `\${depth === 'ansi16' ? " on xterm's defaults" : ''}`, to: `` },
  { file: CHECK, name: `P-d1a: the ground line never printed (e4)`, from: `  if (palette.light) {`, to: `  if (false) {` },
  // `toneProblems`, moved here from `validate.ts` (D336): the ink floor, and a NaN ratio is a problem (D341).
  { file: CHECK, name: `toneProblems: the accent floor for the ink one`, from: `if (!(ratio >= FLOOR.ink)) out.push(`, to: `if (!(ratio >= FLOOR.accent)) out.push(` },
  { file: CHECK, name: `toneProblems: a NaN ratio passes`, from: `if (!(ratio >= FLOOR.ink)) out.push(`, to: `if (ratio < FLOOR.ink) out.push(` },
  { file: CHECK, name: `P-d1a: the palette lines never reach validate`, from: `    lines.push(...paletteLines(checked.theme));
`, to: `` },
  { file: PREVIEW, name: `P-d1a: preview with no selection (e7, D257)`, from: `{ selected: 'p_done' }`, to: `{}` },
  { file: THEMES, name: `a symlink reads as unreadable`, from: `    if (opened.refusal === 'symlink') return { rule: 'symlink' };
`, to: `` },
  { file: THEMES, name: `anyone's file loads`, from: `if (uid !== undefined && stat.uid !== uid)`, to: `if (false)` },
  { file: THEMES, name: `the byte cap is one short`, from: `const buffer = Buffer.alloc(THEME_BYTES + 1);`, to: `const buffer = Buffer.alloc(THEME_BYTES);` },
  {
    file: THEMES,
    name: `fstat's size is not checked`,
    from: `    if (stat.size > THEME_BYTES) return { rule: 'over 256 KiB' };
`,
    to: ``,
    equivalent: `the read stops one byte past the cap and refuses the same file: fstat only saves reading it`,
  },
  { file: THEMES, name: `65 files load`, from: `if (index >= THEME_FILES)`, to: `if (index > THEME_FILES)` },
  { file: THEMES, name: `bad UTF-8 is replaced`, from: `text = STRICT.decode(bytes);`, to: `text = bytes.toString('utf8');` },
  { file: THEMES, name: `a bad theme loads`, from: `  if (broken !== undefined) return { rule: broken.rule, problems };
`, to: `` },
  { file: THEMES, name: `a file's name is shown raw`, from: `const file = clean(raw, NAME_CAP);`, to: `const file = raw;` },
  { file: THEMES, name: `every skip takes a notice`, from: `skipped.length > NAMED ?`, to: `false ?` },
  { file: THEMES, name: `every file in the folder is read`, from: `readdirSync(folder).filter((name) => name.endsWith(SUFFIX))`, to: `readdirSync(folder)` },
  { file: THEMES, name: `names are not normalized`, from: `const [x, y] = [a.normalize('NFC'), b.normalize('NFC')];`, to: `const [x, y] = [a, b];` },
  { file: THEMES, name: `names sort by the locale`, from: `if (x !== y) return x < y ? -1 : 1;`, to: `if (x !== y) return x.localeCompare(y);` },
  {
    file: THEMES,
    name: `names sort by code point`,
    from: `if (x !== y) return x < y ? -1 : 1;`,
    to: `if (x !== y) {
    const [p, q] = [[...x].map((c) => c.codePointAt(0) ?? 0), [...y].map((c) => c.codePointAt(0) ?? 0)];
    for (let i = 0; i < Math.min(p.length, q.length); i += 1) if (p[i] !== q[i]) return (p[i] ?? 0) - (q[i] ?? 0);
    return p.length - q.length;
  }`,
  },
  { file: THEMES, name: `the raw name never breaks a tie`, from: `return a < b ? -1 : a > b ? 1 : 0;`, to: `return 0;` },
  { file: THEMES, name: `a folder's names are read unsorted`, from: `return [...names].sort(compareNames);`, to: `return [...names];` },
  { file: THEMES, name: `a folder's names are read backwards`, from: `return [...names].sort(compareNames);`, to: `return [...names].sort((a, b) => compareNames(b, a));` },
  { file: THEMES, name: `an overridden file is not reported`, from: `if (by !== undefined) overridden.push({ file, by: by.file, rawFile: raw, rawBy: by.raw });`, to: `if (by !== undefined) void by;` },
  { file: THEMES, name: `an overridden file is dropped`, from: `    themes.push({ source, theme });
`, to: `    if (first.name.get(theme.agent?.name ?? '') === undefined && first.profile.get(theme.agent?.profile ?? '') === undefined) themes.push({ source, theme });
` },
  {
    file: THEMES,
    name: `overriding keys on the value alone`,
    from: `    const by = first[key].get(bound);
    if (by !== undefined) overridden.push({ file, by: by.file, rawFile: raw, rawBy: by.raw });
    else first[key].set(bound, { file, raw });`,
    to: `    void key;
    const by = first.name.get(bound);
    if (by !== undefined) overridden.push({ file, by: by.file, rawFile: raw, rawBy: by.raw });
    else first.name.set(bound, { file, raw });`,
  },
  {
    file: THEMES,
    name: `a skipped file overrides`,
    from: `      skipped.push({ file, raw, rule: checked.rule });`,
    to: `      skipped.push({ file, raw, rule: checked.rule });
      const g = read(join(folder, raw), undefined);
      const p = 'bytes' in g ? parse(g.bytes) : undefined;
      const t = (p !== undefined && 'value' in p ? p.value : undefined) as Theme | undefined;
      if (t?.agent !== undefined && t.agent !== null) {
        const k = t.agent.name !== undefined ? 'name' : 'profile';
        const v = t.agent.name ?? t.agent.profile ?? '';
        if (!first[k].has(v)) first[k].set(v, { file, raw });
      }`,
  },
  { file: THEMES, name: `every override names the one before it`, from: `    else first[key].set(bound, { file, raw });`, to: `    first[key].set(bound, { file, raw });` },
  { file: THEMES, name: `one overridden theme reads as plural`, from: `n === 1 ? '1 theme overridden' : `, to: `` },
  { file: THEMES, name: `overrides are counted in one source only`, from: `overriddenNotices(loads.flatMap((l) => l.overridden))`, to: `overriddenNotices(loads[0]?.overridden ?? [])` },
  { file: THEMES, name: `overrides are never counted`, from: `    ...overriddenNotices(loads.flatMap((l) => l.overridden)),
`, to: `` },
  // U19: an unreadable folder (D172), init (D171), validate (§8.4.4) and preview (D170).
  { file: THEMES, name: `a missing folder is unreadable`, from: `=== 'ENOENT' ? [] : 'unreadable'`, to: `=== 'ENOENT' ? 'unreadable' : 'unreadable'` },
  { file: THEMES, name: `an unreadable folder is empty`, from: `=== 'ENOENT' ? [] : 'unreadable'`, to: `=== 'ENOENT' ? [] : []` },
  { file: THEMES, name: `an unreadable folder says nothing`, from: `    ...folders,
    ...themeNotices(`, to: `    ...themeNotices(` },
  { file: THEMES, name: `an unreadable folder ranks after the skips`, from: `    ...folders,
    ...themeNotices(loads.flatMap((l) => l.skipped)),
`, to: `    ...themeNotices(loads.flatMap((l) => l.skipped)),
    ...folders,
` },
  { file: THEMES, name: `only the first problem is kept`, from: `return { rule: broken.rule, problems };`, to: `return { rule: broken.rule, problems: [broken] };` },
  { file: INIT, name: `init overwrites`, from: `constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW`, to: `constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW` },
  {
    file: INIT,
    name: `init follows a link`,
    from: `constants.O_EXCL | constants.O_NOFOLLOW`,
    to: `constants.O_EXCL`,
    equivalent: `O_CREAT with O_EXCL already fails on any existing path, a link included, live or dangling; O_NOFOLLOW is kept as the spec's second statement of it (D80)`,
  },
  { file: INIT, name: `init takes a dot`, from: `/^[a-z0-9][a-z0-9_-]*$/`, to: `/^[a-z0-9][a-z0-9._-]*$/` },
  { file: INIT, name: `init takes upper case`, from: `/^[a-z0-9][a-z0-9_-]*$/`, to: `/^[a-z0-9][a-z0-9_-]*$/i` },
  { file: INIT, name: `init takes any length`, from: `name.length <= INIT_NAME_MAX && `, to: `` },
  { file: INIT, name: `the themes folder is made open`, from: `mkdirSync(folder, { recursive: true, mode: 0o700 });`, to: `mkdirSync(folder, { recursive: true, mode: 0o755 });` },
  { file: INIT, name: `the starter is made readable to all`, from: `constants.O_NOFOLLOW, 0o600);`, to: `constants.O_NOFOLLOW, 0o644);` },
  { file: INIT, name: `the starter's title is not cut`, from: `display: { title: name.slice(0, TITLE_MAX) },`, to: `display: { title: name },` },
  { file: INIT, name: `the starter binds by profile`, from: `    agent: { name },`, to: `    agent: { profile: name },` },
  { file: INIT, name: `a file where the folder goes reads as a theme there`, from: `    // EEXIST here is a file where the folder should be, not a theme: that is unwritable, not "exists".
    return 'unwritable';`, to: `    return 'exists';` },
  { file: CHECK, name: `validate reads the folder as given`, from: `return statSync(path, { bigint: true, throwIfNoEntry: false });`, to: `return lstatSync(path, { bigint: true, throwIfNoEntry: false });` },
  { file: CHECK, name: `validate holds the package's files to the person's uid`, from: `checkFile(path, source === 'shipped' ? undefined : folders.uid)`, to: `checkFile(path, folders.uid)` },
  { file: CHECK, name: `validate never says what overrides a file`, from: `    if (rawFile === listed) lines.push(\`  overridden by \${by}\`);
`, to: `` },
  { file: CHECK, name: `validate never says what a file overrides`, from: `    if (rawBy === listed) lines.push(\`  overrides \${file}\`);
`, to: `` },
  { file: CHECK, name: `the 65th file loads in validate`, from: `return { loads: false, lines, checked, reason: \`\${name}: not loaded`, to: `return { loads: true, lines, checked, reason: \`\${name}: not loaded` },
  { file: CHECK, name: `a file without the suffix loads in its folder`, from: `rename it to end in \${SUFFIX}\`;
    keptOut();
    lines.push(line);
    return { loads: false,`, to: `rename it to end in \${SUFFIX}\`;
    keptOut();
    lines.push(line);
    return { loads,` },
  { file: CHECK, name: `every problem is printed`, from: `checked.problems.slice(0, PROBLEMS_SHOWN)`, to: `checked.problems` },
  { file: CHECK, name: `a problem's place prints raw`, from: `lines.push(\`  \${problem.rule}: \${clean(problem.at, NAME_CAP)}`, to: `lines.push(\`  \${problem.rule}: \${problem.at}` },
  { file: CHECK, name: `the file's name prints raw`, from: `const name = clean(raw, NAME_CAP);`, to: `const name = raw;` },
  { file: CHECK, name: `an unreadable folder goes unsaid in validate`, from: `  if (load.unreadable !== undefined) {`, to: `  if (false) {` },
  { file: PREVIEW, name: `preview binds by name only`, from: `  if (profile !== undefined) return { name: 'preview-agent', agent_type: 'analyst', profile };
`, to: `` },
  { file: PREVIEW, name: `preview has no finished agent`, from: `    at(2500, 'p_done', 'agent_done', {}),
`, to: `` },
  { file: PREVIEW, name: `preview colours a pipe`, from: `return tty ? depthOf(env) : 'none';`, to: `return depthOf(env);` },
  { file: PREVIEW, name: `preview takes a pipe's width`, from: `return tty && columns !== undefined && columns > 0 ? columns : PREVIEW_COLS;`, to: `return columns !== undefined && columns > 0 ? columns : PREVIEW_COLS;` },
  // U19 audit, run #16: each puts back the behaviour a finding reported, or the hints and detail Alex ruled.
  { file: PREVIEW, name: `a terminal with no size is 0 wide`, from: `return tty && columns !== undefined && columns > 0 ? columns : PREVIEW_COLS;`, to: `return tty ? (columns ?? PREVIEW_COLS) : PREVIEW_COLS;` },
  { file: PREVIEW, name: `a printed frame offers keys`, from: `notices: [], keys: false };`, to: `notices: [] };` },
  { file: FRAME, name: `the frame always offers keys`, from: `      keys: status.keys ?? true,`, to: `      keys: true,` },
  { file: VIEW_LINE, name: `keys are offered where none works`, from: `(room: number) => (view.keys === false ? '' :`, to: `(room: number) => (` },
  { file: CHECK, name: `preview draws what its folder refuses`, from: `return report.loads && report.checked !== undefined`, to: `return report.checked !== undefined` },
  { file: CHECK, name: `the cap is matched on the printed name`, from: `skip.raw === listed && skip.rule`, to: `skip.file === name && skip.rule` },
  { file: CHECK, name: `overridden-by is matched on the printed name`, from: `if (rawFile === listed) lines`, to: `if (file === name) lines` },
  { file: CHECK, name: `overrides is matched on the printed name`, from: `if (rawBy === listed) lines`, to: `if (by === name) lines` },
  { file: CHECK, name: `a search refusal reads as missing`, from: `return code === 'ENOENT' || code === 'ENOTDIR' ? 'no such file' : "can't be read";`, to: `return 'no such file';` },
  { file: CHECK, name: `not JSON says nothing more`, from: `    if (checked.detail !== undefined) lines.push(\`  \${clean(checked.detail)}\`);
`, to: `` },
  { file: CHECK, name: `the parser's message prints raw`, from: `lines.push(\`  \${clean(checked.detail)}\`)`, to: `lines.push(\`  \${checked.detail}\`)` },
  { file: CHECK, name: `a file that does not load gives preview no reason`, from: `const verdict = loads ? {} : { reason: lines[0] as string };`, to: `const verdict = {};` },
  { file: THEMES, name: `an empty file gets the parser's word`, from: `  if (bytes.length === 0) return { detail: 'the file is empty' };
`, to: `` },
  { file: THEMES, name: `bad UTF-8 gets the parser's word`, from: `    return { detail: 'not UTF-8' };`, to: `    text = bytes.toString('utf8');` },
  { file: CHECK, name: `a folder is matched by its spelling`, from: `same(here, idOf(folders.user)) ? 'user'`, to: `dirname(path) === folders.user ? 'user'` },
  { file: CHECK, name: `a file goes by the name given`, from: `const listed = listedName(folder, raw, path);`, to: `const listed = raw;` },
  { file: CHECK, name: `the listed name is never looked for`, from: `return names.find((entry) => same(idOf(join(folder, entry)), self)) ?? raw;`, to: `return raw;` },
  { file: CHECK, name: `a file in an unlistable folder loads`, from: `so nothing loads from it\`;
    keptOut();
    lines.push(line);
    return { loads: false,`, to: `so nothing loads from it\`;
    keptOut();
    lines.push(line);
    return { loads,` },
  { file: INIT, name: `a failed write leaves its file`, from: `    unlinkSync(path);
`, to: `` },
  { file: INIT, name: `a short write is taken as whole`, from: `for (let at = 0; at < bytes.length; ) at += writeSync(fd, bytes, at);`, to: `writeSync(fd, bytes);` },
  { file: INIT, name: `a failed close throws`, from: `  try {
    closeSync(fd);
  } catch {`, to: `  closeSync(fd);
  if (false) {` },
  { file: INIT, name: `a failed close counts as written`, from: `    written = false;
  }
  if (written)`, to: `  }
  if (written)` },
  { file: VERSIONS, name: `agents-old passes for agents`, from: `!real.startsWith(this.root + sep)`, to: `!real.startsWith(this.root)` },
  { file: VERSIONS, name: `the definition's path is not resolved`, from: `const real = realpathOf(path);`, to: `const real: string | undefined = realpathOf(path) === undefined ? undefined : path;` },
  { file: VERSIONS, name: `the agents root is not resolved`, from: `this.root = realpathOf(root);`, to: `this.root = root;` },
  { file: VERSIONS, name: `a relative path passes`, from: `if (this.root === undefined || !isAbsolute(path)) return null;`, to: `if (this.root === undefined) return null;` },
  { file: VERSIONS, name: `a disagreeing record is believed`, from: `held.path === read.claim.path && held.version === read.claim.version;`, to: `true;` },
  { file: VERSIONS, name: `no record is decided as none`, from: `if (claim === undefined) return null; // A record`, to: `if (claim === undefined) { this.decided.set(id, null); return null; } // A record` },
  { file: VERSIONS, name: `a version is not cleaned`, from: `const label = clean(version.trim(), VERSION_CAP);`, to: `const label = version.trim();` },
  { file: TTY, name: `loaded themes never reach resolve`, from: `themes: options.themes ?? [],`, to: `themes: [],` },
  { file: TTY, name: `skipped themes say nothing`, from: `      ...this.themeNotices,
`, to: `` },
  { file: TTY, name: `the spawn record is never polled`, from: `    this.versions?.poll();
`, to: `` },
  { file: TTY, name: `a version never reaches the view`, from: `if (version !== null) versions.set(id, version);`, to: `` },
  { file: VIEW_LINE, name: `a skipped theme ranks with unknowns`, from: `'session', 'theme', 'file'`, to: `'session', 'file'` },
  { file: VIEW_LINE, name: `overridden themes are a fault`, from: `const INFO: readonly string[] = ['hooks', 'guess', 'dropped', 'overridden'];`, to: `const INFO: readonly string[] = ['hooks', 'guess', 'dropped'];` },
  { file: VIEW_LINE, name: `overridden ranks ahead of no hooks`, from: `'report', 'hooks', 'guess', 'dropped', 'overridden']`, to: `'report', 'overridden', 'guess', 'dropped', 'hooks']` },
  // D175 (Alex 2026-11-13): findings most severe first, counted by severity; the meter and ledger keyed.
  {
    file: LAYOUT,
    name: `findings keep the report's order`,
    from: `const sorted = [...f.items].sort((a, b) => rank(a.severity) - rank(b.severity));`,
    to: `const sorted = [...f.items];`,
  },
  {
    file: LAYOUT,
    name: `findings run least severe first`,
    from: `const sorted = [...f.items].sort((a, b) => rank(a.severity) - rank(b.severity));`,
    to: `const sorted = [...f.items].sort((a, b) => rank(b.severity) - rank(a.severity));`,
  },
  {
    file: LAYOUT,
    name: `layout: sorts the findings in place`,
    from: `const sorted = [...f.items].sort(`,
    to: `const sorted = (f.items as { severity: unknown; title: string }[]).sort(`,
  },
  {
    file: LAYOUT,
    name: `an unknown severity ranks first`,
    from: `return at === -1 ? RANKS.length - 1 : at;`,
    to: `return at === -1 ? 0 : at;`,
  },
  {
    file: LAYOUT,
    name: `critical and high rank as one`,
    from: `const RANKS: readonly string[] = ['critical', 'high', 'medium', 'low', 'info', 'unrated'];`,
    to: `const RANKS: readonly string[] = ['high', 'critical', 'medium', 'low', 'info', 'unrated'];`,
  },
  {
    file: LAYOUT,
    name: `the severity counts are of the rows shown`,
    from: `count: sorted.filter(({ severity }) => rank(severity) === at).length,`,
    to: `count: sorted.slice(0, limit).filter(({ severity }) => rank(severity) === at).length,`,
  },
  {
    file: LAYOUT,
    name: `a severity with none is counted`,
    from: `})).filter(({ count }) => count > 0);`,
    to: `}));`,
  },
  {
    file: LAYOUT,
    name: `the severity counts forget the cut`,
    from: `cut: f.cut === true,`,
    to: `cut: false,`,
  },
  {
    file: LAYOUT,
    name: `the file key reads rows it doesn't show`,
    from: `shown.some(({ tape }) => tape.includes(glyph))`,
    to: `rows.some(({ tape }) => tape.includes(glyph))`,
  },
  {
    file: LAYOUT,
    name: `the file key names every mark`,
    from: `const marks = Object.entries(TAPE).filter(([, glyph]) => shown.some(({ tape }) => tape.includes(glyph)));`,
    to: `const marks = Object.entries(TAPE);`,
  },
  {
    file: LAYOUT,
    name: `the file key never says thrashing`,
    from: `...(shown.some(({ thrashing }) => thrashing) ? [THRASHING] : [])`,
    to: `...([] as Key[])`,
  },
  {
    file: LAYOUT,
    name: `the file key says thrashing for a row it doesn't show`,
    from: `...(shown.some(({ thrashing }) => thrashing) ? [THRASHING] : [])`,
    to: `...(rows.some(({ thrashing }) => thrashing) ? [THRASHING] : [])`,
  },
  {
    file: REGIONS,
    name: `the legend names nothing`,
    from: `return join([marked(BLOCKS[s.component] ?? '?', 'accent'), marked(NAMES[s.component] ?? s.component, 'muted'), s.text], ' ');`,
    to: `return join([marked(BLOCKS[s.component] ?? '?', 'accent'), s.text], ' ');`,
  },
  {
    file: REGIONS,
    name: `a legend that fits one line splits`,
    from: `if (cells(one.text) <= width) return [one];`,
    to: `if (cells(one.text) < width) return [one];`,
  },
  {
    file: REGIONS,
    name: `the legend never splits`,
    from: `if (sides.every((line) => cells(line.text) <= width)) return sides;`,
    to: `if (sides.length < 0) return sides;`,
  },
  {
    file: REGIONS,
    name: `the legend is indented again (D182)`,
    from: `if (cells(one.text) <= width) return [one];`,
    to: `if (cells(one.text) <= width) return [join(['  ', one], '')];`,
  },
  {
    file: REGIONS,
    name: `the split legend is indented again (D182)`,
    from: `if (sides.every((line) => cells(line.text) <= width)) return sides;`,
    to: `if (sides.every((line) => cells(line.text) <= width)) return sides.map((line) => join(['  ', line], ''));`,
  },
  {
    file: REGIONS,
    name: `a split legend one cell short`,
    from: `if (sides.every((line) => cells(line.text) <= width))`,
    to: `if (sides.every((line) => cells(line.text) < width))`,
  },
  {
    file: REGIONS,
    name: `a side with nothing takes a line`,
    from: `named(parts.filter((s) => !PROMPT_SIDE.has(s.component)))].filter((line) => line.text !== '');`,
    to: `named(parts.filter((s) => !PROMPT_SIDE.has(s.component)))];`,
    equivalent: `With one side empty the one-line legend IS the other side, so whenever two lines are tried that side overflows and \`whole()\` takes over: the empty line is never returned. Found surviving 2026-11-17 (P-a full pass); paint.ts unchanged since 7a75e79. Kept as the stated rule that a side with nothing takes no line.`,
  },
  {
    file: REGIONS,
    name: `cache write sits with output`,
    from: `new Set(['uncached_input', 'cache_creation'])`,
    to: `new Set(['uncached_input'])`,
  },
  {
    file: REGIONS,
    name: `the meter's share says cache, beside cache write`,
    from: `marked('cache read', 'muted')`,
    to: `marked('cache', 'muted')`,
  },
  {
    file: REGIONS,
    name: `the findings header has no key`,
    from: `return [keyed(marked(cap, 'accent'), found.text, key, width),`,
    to: `return [keyed(marked(cap, 'accent'), found.text, [], width),`,
  },
  {
    file: REGIONS,
    name: `a cut report's severity counts read as exact`,
    from: `\`\${count}\${found.cut ? '+' : ''}\``,
    to: `\`\${count}\``,
  },
  {
    file: REGIONS,
    name: `the files header has no key`,
    from: `: keyed(marked(cap, 'accent'), String(ledger.count), key, width);`,
    to: `: keyed(marked(cap, 'accent'), String(ledger.count), [], width);`,
  },
  {
    file: REGIONS,
    name: `a key's glyph goes unsaid in the files header`,
    from: `const key = ledger.key.map(({ glyph, word }) => join([glyph, marked(word, 'muted')], ' '));`,
    to: `const key = ledger.key.map(({ word }) => marked(word, 'muted'));`,
  },
  // D176 (Alex 2026-11-13): a report's pipe tables laid out to the pane; the meter bar as long as its legend.
  {
    file: TABLE,
    name: `an escaped pipe splits its cell`,
    from: `if (char === '\\\\' && text[n + 1] === '|' && open === 0) {`,
    to: `if (false) {`,
  },
  {
    file: TABLE,
    name: `a pipe in code splits its cell`,
    from: `} else if (char === '|' && open === 0) {`,
    to: `} else if (char === '|') {`,
  },
  {
    file: TABLE,
    name: `an open code span still makes a row`,
    from: `if (open !== 0) return undefined;`,
    to: ``,
  },
  {
    file: TABLE,
    name: `a code span closes on any run`,
    from: `open = open === 0 ? run : open === run ? 0 : open;`,
    to: `open = open === 0 ? run : 0;`,
  },
  {
    file: TABLE,
    name: `the trailing pipe makes a cell`,
    from: `if (text.endsWith('|') && !text.endsWith('\\\\|')) text = text.slice(0, -1);`,
    to: ``,
  },
  {
    file: TABLE,
    name: `right alignment reads as left`,
    from: `return mark.endsWith(':') ? 'right' : 'left';`,
    to: `return 'left';`,
  },
  {
    file: TABLE,
    name: `centred reads as right`,
    from: `if (mark.startsWith(':') && mark.endsWith(':')) return 'center';`,
    to: ``,
  },
  {
    file: TABLE,
    name: `centred pads one side`,
    from: `if (align === 'center') return ' '.repeat(Math.floor(space / 2)) + text + ' '.repeat(Math.ceil(space / 2));`,
    to: `if (align === 'center') return ' '.repeat(space) + text;`,
  },
  {
    file: TABLE,
    name: `a delimiter of another count makes a table`,
    from: ` || marks.length !== head.length || `,
    to: ` || `,
  },
  {
    file: TABLE,
    name: `a cell with nowhere to go is dropped`,
    from: `    fits &&= row.length <= head.length;
`,
    to: ``,
  },
  {
    file: TABLE,
    name: `a short row is not padded`,
    from: `read.map((row) => [...row, ...Array<string>(head.length - row.length).fill('')])`,
    to: `read`,
  },
  {
    file: TABLE,
    name: `one column is a table`,
    from: `marks.length < 2 || `,
    to: ``,
  },
  {
    file: TABLE,
    name: `a table inside a fence is laid out`,
    from: `const found = fenced || at < asWritten ? undefined`,
    to: `const found = at < asWritten ? undefined`,
  },
  {
    file: TABLE,
    name: `a fence never closes`,
    from: `if (FENCE.test(line)) fenced = !fenced;`,
    to: `if (FENCE.test(line)) fenced = true;`,
  },
  {
    file: TABLE,
    name: `a table always fits`,
    from: `if (sum(want) <= room) return want;`,
    to: `return want;`,
  },
  {
    file: TABLE,
    name: `a column may go to 15 cells`,
    from: `if (cap < MIN_COLUMN) return undefined;`,
    to: `if (cap < MIN_COLUMN - 1) return undefined;`,
  },
  {
    file: TABLE,
    name: `the cells left over go nowhere`,
    from: `for (let column = 0; column < widths.length && left > 0; column += 1) {`,
    to: `for (let column = 0; column < 0; column += 1) {`,
  },
  {
    file: TABLE,
    name: `an empty column takes no cell`,
    from: `const want = natural.map((width) => Math.max(1, width));`,
    to: `const want = [...natural];`,
  },
  {
    file: TABLE,
    name: `a word longer than its column is cut`,
    from: `return widths === undefined || widths.some(`,
    to: `return widths === undefined || false && widths.some(`,
  },
  {
    file: TABLE,
    name: `wrapped rows run together`,
    from: `...(wraps && n > 0 ? [''] : [])`,
    to: `...([] as string[])`,
  },
  {
    file: TABLE,
    name: `every row gets a blank line`,
    from: `...(wraps && n > 0 ? [''] : [])`,
    to: `...(n > 0 ? [''] : [])`,
  },
  {
    file: TABLE,
    name: `columns keep trailing spaces`,
    from: `.join(GAP).trimEnd(),`,
    to: `.join(GAP),`,
  },
  {
    file: TABLE,
    name: `a record drops its title`,
    from: `    ...wrap(row[0] as string, width),`,
    to: ``,
  },
  {
    file: TABLE,
    name: `a long field name sits beside`,
    from: `const beside = name <= NAME_BESIDE && width - label >= MIN_COLUMN;`,
    to: `const beside = width - label >= MIN_COLUMN;`,
  },
  {
    file: TABLE,
    name: `a record value overruns the pane`,
    from: `const [first = '', ...rest] = wrap(cell, width - label);`,
    to: `const [first = '', ...rest] = wrap(cell, width);`,
  },
  {
    file: REGIONS,
    name: `the bar keeps its 40-cell cap`,
    from: `const span = Math.max(BAR_FLOOR, ...legend.map((line) => cells(line.text)));`,
    to: `const span = 40;`,
  },
  {
    file: REGIONS,
    name: `the bar has no 30-cell floor`,
    from: `const span = Math.max(BAR_FLOOR, `,
    to: `const span = Math.max(0, `,
  },
  {
    file: REGIONS,
    name: `the bar overruns the pane`,
    from: `Math.max(0, Math.min(width, span))`,
    to: `Math.max(0, span)`,
  },
  {
    file: REGIONS,
    name: `the bar is indented again (D182)`,
    from: `return [head, marked(bar(meter.segments, Math.max(0, Math.min(width, span))), 'accent'), ...legend];`,
    to: `return [head, join([' '.repeat(METER_INDENT), marked(bar(meter.segments, Math.max(0, Math.min(width, span))), 'accent')], ''), ...legend];`,
  },
  {
    file: REGIONS,
    name: `a report body is not laid out`,
    from: `...layoutBody(view.lines, width)]`,
    to: `...view.lines]`,
  },
  {
    file: INTERACT,
    name: `the wheel is ignored`,
    from: `const WHEEL: Readonly<Record<number, Press>> = { 64: 'up', 65: 'down' };`,
    to: `const WHEEL: Readonly<Record<number, Press>> = {};`,
  },
  {
    file: INTERACT,
    name: `the wheel runs backwards`,
    from: `{ 64: 'up', 65: 'down' }`,
    to: `{ 64: 'down', 65: 'up' }`,
  },
  {
    file: INTERACT,
    name: `a modified wheel is ignored`,
    from: `const MODIFIERS = 4 | 8 | 16;`,
    to: `const MODIFIERS = 0;`,
  },
  {
    file: INTERACT,
    name: `a ctrl wheel is ignored`,
    from: `const MODIFIERS = 4 | 8 | 16;`,
    to: `const MODIFIERS = 4 | 8;`,
  },
  {
    file: INTERACT,
    name: `a release scrolls too`,
    from: `(mouse[2] === 'M' ?`,
    to: `(mouse[2] !== '' ?`,
  },
  {
    file: INTERACT,
    name: `an SGR report is never read`,
    from: `const mouse = SGR_MOUSE.exec(sequence);`,
    to: `const mouse = null as RegExpExecArray | null;`,
  },
  {
    file: INTERACT,
    name: `an old-form report is not read whole`,
    from: `n = Math.min(chunk.length, n + 6);`,
    to: `n = Math.min(chunk.length, n + 3);`,
  },
  {
    file: INTERACT,
    name: `an old-form report is not recognised`,
    from: `if (next === '[' && chunk[n + 2] === 'M') {`,
    to: `if (next === '[' && chunk[n + 2] === 'Z') {`,
  },
  {
    file: INTERACT,
    name: `the old form keeps its 32`,
    from: `(chunk.charCodeAt(n + 3) - 32)`,
    to: `(chunk.charCodeAt(n + 3) - 0)`,
  },
  {
    file: TTY,
    name: `the mouse never turns on`,
    from: `screen.write(io.mouse === true ? ENTER + MOUSE_ON : ENTER);`,
    to: `screen.write(ENTER);`,
  },
  {
    file: TTY,
    name: `the mouse is always on`,
    from: `screen.write(io.mouse === true ? ENTER + MOUSE_ON : ENTER);`,
    to: `screen.write(ENTER + MOUSE_ON);`,
  },
  {
    file: TTY,
    name: `the mouse is left on`,
    from: `screen.write(io.mouse === true ? MOUSE_OFF + LEAVE : LEAVE);`,
    to: `screen.write(LEAVE);`,
  },
  {
    file: TTY,
    name: `the mouse goes off after the main screen`,
    from: `MOUSE_OFF + LEAVE : LEAVE`,
    to: `LEAVE + MOUSE_OFF : LEAVE`,
  },
  {
    file: TTY,
    name: `reporting without its SGR form`,
    from: `const MOUSE_ON = '\\u001b[?1000h\\u001b[?1006h';`,
    to: `const MOUSE_ON = '\\u001b[?1000h';`,
  },
  {
    file: SESSIONS,
    name: `--folder matches part of a folder name`,
    from: `(slug === undefined || s.slug === slug)`,
    to: `(slug === undefined || s.slug.includes(slug))`,
  },
  {
    file: SESSIONS,
    name: `--since keeps the first age past its rows`,
    from: `nowMs - s.mtimeMs < sinceMs`,
    to: `nowMs - s.mtimeMs <= sinceMs`,
  },
  {
    file: SESSIONS,
    name: `--since drops a file from the future`,
    from: `nowMs - s.mtimeMs < sinceMs`,
    to: `nowMs - s.mtimeMs < sinceMs && s.mtimeMs <= nowMs`,
  },
  {
    file: SESSIONS,
    name: `older counts what the filters left out`,
    from: `older: kept.length - shown.length`,
    to: `older: sessions.length - shown.length`,
  },
  {
    file: SESSIONS,
    name: `the cut keeps the oldest`,
    from: `kept.slice(0, limit)`,
    to: `kept.slice(-limit)`,
  },
  {
    file: SESSIONS,
    name: `sessions shows 21`,
    from: `export const SESSIONS_SHOWN = 20;`,
    to: `export const SESSIONS_SHOWN = 21;`,
  },
  {
    file: SESSIONS,
    name: `--since takes 0 or a leading zero`,
    from: `/^([1-9][0-9]{0,4})([mhd])$/`,
    to: `/^([0-9][0-9]{0,4})([mhd])$/`,
  },
  {
    file: SESSIONS,
    name: `--since takes six digits`,
    from: `/^([1-9][0-9]{0,4})([mhd])$/`,
    to: `/^([1-9][0-9]{0,5})([mhd])$/`,
  },
  {
    file: SESSIONS,
    name: `--since takes a trailing character`,
    from: `/^([1-9][0-9]{0,4})([mhd])$/`,
    to: `/^([1-9][0-9]{0,4})([mhd])/`,
  },
  {
    file: SESSIONS,
    name: `--since takes a leading character`,
    from: `/^([1-9][0-9]{0,4})([mhd])$/`,
    to: `/([1-9][0-9]{0,4})([mhd])$/`,
  },
  {
    file: SESSIONS,
    name: `--since reads an hour as a minute`,
    from: `h: 3_600_000,`,
    to: `h: 60_000,`,
  },
  {
    file: SESSIONS,
    name: `a folder name turns only its first character`,
    from: `cwd.replace(/[^A-Za-z0-9]/g, '-')`,
    to: `cwd.replace(/[^A-Za-z0-9]/, '-')`,
  },
  {
    file: SESSIONS,
    name: `a folder name keeps an underscore`,
    from: `cwd.replace(/[^A-Za-z0-9]/g, '-')`,
    to: `cwd.replace(/[^A-Za-z0-9_]/g, '-')`,
  },
  {
    file: BINDING,
    name: `the cwd guess files under the raw path`,
    from: `const slug = slugOf(cwd);`,
    to: `const slug = cwd;`,
  },
  {
    file: SESSIONS,
    name: `--since drops the rows printed N`,
    from: `return (Number(match[1]) + 1) * (AGE_UNIT`,
    to: `return Number(match[1]) * (AGE_UNIT`,
  },
  {
    file: SESSIONS,
    name: `--folder keeps the case typed`,
    from: `return slugOf(join(realpathSync.native(head), ...rest));`,
    to: `return slugOf(join(realpathSync(head), ...rest));`,
  },
  {
    file: SESSIONS,
    name: `--folder follows no link`,
    from: `return slugOf(join(realpathSync.native(head), ...rest));`,
    to: `realpathSync.native(head); return slugOf(join(head, ...rest));`,
  },
  {
    file: SESSIONS,
    name: `--folder resolves a gone folder as typed`,
    from: `rest.unshift(basename(head));`,
    to: `return slugOf(whole);`,
  },
  {
    file: SESSIONS,
    name: `--folder ignores the current folder`,
    from: `const whole = resolve(cwd, path);`,
    to: `const whole = resolve(path);`,
  },
  { file: LAYOUT, name: `layout: a block-less report reads pending`, from: `: f.state === 'pending' ? COUNT_WORDS.pending : COUNT_WORDS.uncounted;`, to: `: COUNT_WORDS.pending;` },
  {
    file: LAYOUT,
    name: `layout: a card's findings line has no name`,
    from: `brief: f.state === 'known' ? text : \`findings \${text}\`,`,
    to: `brief: text,`,
  },
  {
    file: PAINT,
    name: `a tile's findings have no name`,
    from: `cacheText(region), inline?.brief, width)`,
    to: `cacheText(region), inline?.text, width)`,
  },
  {
    file: PAINT,
    name: `a row's findings have no name`,
    from: `width >= ROW_FINDINGS_FROM ? found?.brief : undefined`,
    to: `width >= ROW_FINDINGS_FROM ? found?.text : undefined`,
  },
  {
    file: PAINT,
    name: `a card's findings have no name`,
    from: `function findingsLine({ brief: text, rows }: FindingsNode, width: number): Part {`,
    to: `function findingsLine({ text, rows }: FindingsNode, width: number): Part {`,
  },
  {
    file: PAINT,
    name: `table: no cap on the name`,
    from: `return { name: Math.min(NAME_CAP, widest('name')), status:`,
    to: `return { name: widest('name'), status:`,
  },
  {
    file: PAINT,
    name: `table: a heading no wider than its cells`,
    from: `const widest = (key: keyof RowCells) => Math.max(cells(HEADING[key]), ...trees`,
    to: `const widest = (key: keyof RowCells) => Math.max(0, ...trees`,
  },
  {
    file: PAINT,
    name: `table: totals start where they start`,
    from: `if (shape.total) fields.push(padStart(parts.total, c.total));`,
    to: `if (shape.total) fields.push(padEnd(parts.total, c.total));`,
  },
  {
    file: PAINT,
    name: `table: shares start where they start`,
    from: `if (shape.cache) fields.push(padStart(parts.cache, CACHE_CELLS));`,
    to: `if (shape.cache) fields.push(parts.cache);`,
  },
  {
    file: PAINT,
    name: `table: findings drop before the cache`,
    from: `[[true, true, true], [true, false, true], [true, false, false]]`,
    to: `[[true, true, true], [true, true, false], [true, false, false]]`,
  },
  {
    file: PAINT,
    name: `table: the total never drops`,
    from: `return { name: Math.min(c.name, Math.max(0, width - c.status - GAP.length)), total: false,`,
    to: `return { name: Math.min(c.name, Math.max(0, width - c.status - GAP.length)), total: true,`,
  },
  {
    file: PAINT,
    name: `table: status marked where the name ends`,
    from: `{ at: shape.name + GAP.length, cells: cells(parts.status)`,
    to: `{ at: cells(name.text) + GAP.length, cells: cells(parts.status)`,
  },
  {
    file: PAINT,
    name: `table: cells keep the heading's words`,
    from: `findings: found?.text ?? '',`,
    to: `findings: found?.brief ?? '',`,
  },
  {
    file: PAINT,
    name: `rows are not a table`,
    from: `const line = surface.columns === undefined ? row(header, find<TokenNode>('token_meter'), found, width) : tableRow(tree, surface.columns, width);`,
    to: `const line = row(header, find<TokenNode>('token_meter'), found, width);`,
  },
  {
    file: FRAME,
    name: `columns sized by the rows shown`,
    from: `? rowColumns([...seen.keys()].flatMap((id) => {`,
    to: `? rowColumns(plan.placements.filter((p) => p.tier === rowTier).map((p) => p.id).flatMap((id) => {`,
  },
  {
    file: FRAME,
    name: `a strip has no heading`,
    from: `if (plan.heading !== undefined && columns !== undefined) {`,
    to: `if (false) {`,
  },
  {
    file: FRAME,
    name: `the heading is counted as a pane`,
    from: `new Map(placed.filter(({ id }) => id !== '').map(`,
    to: `new Map(placed.map(`,
  },
  {
    file: ARRANGE,
    name: `the heading takes an agent's row`,
    from: `placements: [open, ...strip(shown.slice(0, room), h + headed, cols, row)],`,
    to: `placements: [open, ...strip(shown.slice(0, room), h, cols, row)],`,
  },
  {
    file: ARRANGE,
    name: `an empty view has a heading`,
    from: `const top = rows >= 2 && everyone.length > 0 ? 1 : 0;`,
    to: `const top = rows >= 2 ? 1 : 0;`,
  },
  {
    file: ARRANGE,
    name: `a row strip has no heading line`,
    from: `placements: strip(everyone.slice(0, fits), top, cols, row),`,
    to: `placements: strip(everyone.slice(0, fits), 0, cols, row),`,
  },
  {
    file: INSTALL,
    name: `any prefix's package passes for this node's`,
    from: `&& real(join(pkg.slice(0, -PACKAGE.length), 'bin', 'node')) === node;`,
    to: `;`,
  },
  {
    file: INSTALL,
    name: `a Homebrew prefix is another node's`,
    from: `if (pkg !== expected && !linked) {`,
    to: `if (pkg !== expected) {`,
  },
  {
    file: INSTALL,
    name: `the prefix's link is read at the keg`,
    from: `real(join(pkg.slice(0, -PACKAGE.length), 'bin', 'node')) === node`,
    to: `real(join(dirname(dirname(node)), 'bin', 'node')) === node`,
  },
  // The recorder (spec v0.4.2, P-a). blockState's sum filter over blockSpans (§3.4):
  {
    file: DERIVE,
    name: `an over span counts as waited`,
    from: `span.end === 'answered' || span.end === 'next'`,
    to: `span.end === 'answered' || span.end === 'next' || span.end === 'over'`,
  },
  {
    file: DERIVE,
    name: `an open span counts as waited`,
    from: `span.end === 'answered' || span.end === 'next'`,
    to: `span.end === 'answered' || span.end === 'next' || span.end === 'open'`,
  },
  {
    file: DERIVE,
    name: `an open span reads as inferred`,
    from: `inferred: spans.some((span) => span.end !== 'open'),`,
    to: `inferred: spans.length > 0,`,
  },
  // The trace (§2). The first three are a1-a3's controls.
  {
    file: FOLD,
    name: `trace pairs from its first bucket, not the epoch`,
    from: `const j = Math.floor(key / 2);`,
    to: `const j = Math.floor((key - (buckets[0]?.[0] ?? 0)) / 2) + (buckets[0]?.[0] ?? 0);`,
  },
  {
    file: FOLD,
    name: `trace never merges`,
    from: `const K = 512;`,
    to: `const K = Infinity;`,
  },
  {
    file: FOLD,
    name: `a merge drops the odd bucket`,
    from: `if (last !== undefined && last[0] === j) last[1] = merged(last[1], bucket);`,
    to: `if (last !== undefined && last[0] === j) continue;`,
  },
  {
    file: FOLD,
    name: `a merge loses busy`,
    from: `busy: a.busy || b.busy,`,
    to: `busy: a.busy && b.busy,`,
  },
  {
    file: FOLD,
    name: `a late end is not clamped`,
    from: `return [{ from: start.t, to: Math.max(start.t, t), change: busied }];`,
    to: `return [{ from: start.t, to: t, change: busied }];`,
  },
  {
    file: FOLD,
    name: `busy only at the end`,
    from: `return [{ from: start.t, to: Math.max(start.t, t), change: busied }];`,
    to: `return [{ from: Math.max(start.t, t), to: Math.max(start.t, t), change: busied }];`,
  },
  {
    file: FOLD,
    name: `the hand-back marks busy`,
    from: `if (start === undefined || start.tool === HANDBACK) return [];`,
    to: `if (start === undefined) return [];`,
  },
  {
    file: FOLD,
    name: `the hand-back counts as a start`,
    from: `return tool === HANDBACK ? [] : [{ from: t, to: t, change: STARTED[classOf(tool)] }];`,
    to: `return [{ from: t, to: t, change: STARTED[classOf(tool)] }];`,
  },
  {
    file: FOLD,
    name: `NotebookEdit and Write start a read`,
    from: `if (op !== undefined) return READ_OPS.has(op) ? 'read' : 'write';`,
    to: `if (op !== undefined) return 'read';`,
  },
  {
    file: FOLD,
    name: `spend counts cache reads`,
    from: `+ count(data['cache_creation']) + count(data['output']);`,
    to: `+ count(data['cache_creation']) + count(data['output']) + count(data['cache_read']);`,
  },
  {
    file: SPREAD,
    name: `a zero spend makes a bucket`,
    from: `  if (!Number.isSafeInteger(tokens) || tokens <= 0) return [];
`,
    to: `  if (!Number.isSafeInteger(tokens)) return [];
`,
  },
  {
    file: FOLD,
    name: `a write to the last key starts it afresh`,
    from: `buckets[buckets.length - 1] = [lo, change(tail[1])];`,
    to: `buckets[buckets.length - 1] = [lo, change(EMPTY)];`,
  },
  {
    file: FOLD,
    name: `a write to an earlier key starts it afresh`,
    from: `buckets[start] = [lo, change(one[1])];`,
    to: `buckets[start] = [lo, change(EMPTY)];`,
  },
  {
    file: FOLD,
    name: `a fill starts held keys afresh`,
    from: `middle.push([key, change(held[1])]);`,
    to: `middle.push([key, fresh]);`,
  },
  {
    file: FOLD,
    name: `the trace is written in place`,
    from: `let buckets: (readonly [number, Bucket])[] = [...trace.buckets];`,
    to: `let buckets = trace.buckets as (readonly [number, Bucket])[];`,
  },
  {
    file: FOLD,
    name: `an unknown op writes nothing and fails nothing`,
    from: `    return [{ from: t, to: t, change: TOUCHED[oneOf(data, 'op', OPS)] }];`,
    to: `    const op = data['op'];
    return OPS.some((o) => o === op) ? [{ from: t, to: t, change: TOUCHED[op as FileOp] }] : [];`,
  },
  {
    file: PROJECT,
    name: `P-f2: Q8c's gate, the band from the first tool start (h8)`,
    from: `if (life.line_t === null) return null;`,
    to: `if (!trace.buckets.some(([, bucket]) => Object.values(bucket.starts).some((n) => n > 0))) return null;`,
  },
  {
    file: PROJECT,
    name: `the hand-back counts as the open call`,
    from: `.filter(({ tool }) => tool !== HANDBACK)`,
    to: `.filter(() => true)`,
  },
  {
    file: PROJECT,
    name: `the latest open call, not the earliest`,
    from: `opens.reduce((least, t) => Math.min(least, t))`,
    to: `opens.reduce((least, t) => Math.max(least, t))`,
  },
  {
    file: PROJECT,
    name: `a woken agent keeps its old stop`,
    from: `stop: finished(life) ? stoppedAt(life) : null,`,
    to: `stop: stoppedAt(life),`,
  },
  {
    file: PROJECT,
    name: `the band gets no spans`,
    from: `spans: blockSpans(agent).map(({ from, to, end }) => ({ from, to, end })),`,
    to: `spans: [],`,
  },
  {
    file: PROJECT,
    name: `the band keeps the block ids`,
    from: `spans: blockSpans(agent).map(({ from, to, end }) => ({ from, to, end })),`,
    to: `spans: blockSpans(agent),`,
  },
  {
    file: LAYOUT,
    name: `the band is built with no view`,
    from: `const entries = tier.regions.filter((entry) => entry.region !== 'recorder' || view.recorder !== null);`,
    to: `const entries = tier.regions;`,
  },
  {
    file: LAYOUT,
    name: `the band worst is the least severe`,
    from: `const [first] = [...view.findings.items].sort((a, b) => rank(a.severity) - rank(b.severity));`,
    to: `const [first] = [...view.findings.items].sort((a, b) => rank(b.severity) - rank(a.severity));`,
  },
  {
    file: LAYOUT,
    name: `the band worst is the first the report lists`,
    from: `const [first] = [...view.findings.items].sort((a, b) => rank(a.severity) - rank(b.severity));`,
    to: `const [first] = view.findings.items;`,
  },
  {
    file: LAYOUT,
    name: `the band worst is the raw word`,
    from: `worst: first === undefined ? null : (RANKS[rank(first.severity)] as Severity),`,
    to: `worst: first === undefined ? null : (first.severity as Severity),`,
  },
  {
    file: LAYOUT,
    name: `the band is never estimated`,
    from: `estimated: view.tokens.accuracy === 'estimated',`,
    to: `estimated: false,`,
  },
  {
    file: LAYOUT,
    name: `the band partial flag reads the waits`,
    from: `partial: view.activity.tally_estimated,`,
    to: `partial: view.activity.waited_estimated,`,
  },
  {
    file: LAYOUT,
    name: `the band always has tokens`,
    from: `tokens: view.tokens.available,`,
    to: `tokens: true,`,
  },
  {
    file: LAYOUT,
    name: `the band always has hooks`,
    from: `hooks: view.activity.waited_ms !== null,`,
    to: `hooks: true,`,
  },
  {
    file: PAINT,
    name: `the band prints its caption`,
    from: `if (region.mode === 'full' && surface.span !== undefined) lines.push(...recorderLines(region, surface.span, width, surface.scale).lines);`,
    to: `lines.push(caption(tree, look, region as never));
        if (region.mode === 'full' && surface.span !== undefined) lines.push(...recorderLines(region, surface.span, width, surface.scale).lines);`,
  },
  {
    file: RECORDER,
    name: `cells on a linear ladder (f9: the ladder doubles)`,
    from: `const point = (j: number) => Math.ceil(base * 2 ** (j / STEPS_PER_DOUBLING));`,
    to: `const point = (j: number) => Math.ceil(base * (1 + j / STEPS_PER_DOUBLING));`,
  },
  {
    file: RECORDER,
    name: `cells drawn counted up, not floored (f6)`,
    from: `const m = Math.min(n, Math.floor(((e - s) * n) / T) + 1);`,
    to: `const m = Math.min(n, Math.max(1, Math.ceil(((e - s) * n) / T)));`,
  },
  {
    file: RECORDER,
    name: `cells anchored to the end, not the span start`,
    from: `const u = (t: number) => (Math.floor(t) - s) * n;`,
    to: `const u = (t: number) => (Math.floor(t) - (e - T)) * n;`,
  },
  {
    file: RECORDER,
    name: `the floor is gone`,
    from: `if (n < FLOOR) return { lines: [], top: 0 };`,
    to: `if (n < 1) return { lines: [], top: 0 };`,
  },
  {
    file: RECORDER,
    name: `a wide bucket puts its letter last (f9: the midpoint)`,
    from: `add(cells[clamp(Math.floor((ua + uz) / (2 * T)))] as Cell, { ...bucket, busy: false }, 0);`,
    to: `add(cells[clamp(Math.floor((uz - 1) / T))] as Cell, { ...bucket, busy: false }, 0);`,
  },
  {
    file: RECORDER,
    name: `a wide bucket repeats its letter`,
    from: `cell.busy ||= bucket.busy;
      cell.spend +=`,
    to: `cell.busy ||= bucket.busy;
      for (const k of CLASS_ORDER) cell.starts[k] += bucket.starts[k];
      cell.spend +=`,
  },
  {
    file: RECORDER,
    name: `a wide bucket spends its whole sum in every cell (f9: the overlap share)`,
    from: `cell.spend += (bucket.spend * (Math.min(uz, (i + 1) * T) - Math.max(ua, i * T))) / (uz - ua);`,
    to: `cell.spend += bucket.spend;`,
  },
  {
    file: RECORDER,
    name: `reads outrank writes`,
    from: `const CLASS_ORDER: readonly ToolClass[] = ['write', 'bash', 'mcp', 'agent', 'other', 'read'];`,
    to: `const CLASS_ORDER: readonly ToolClass[] = ['read', 'write', 'bash', 'mcp', 'agent', 'other'];`,
  },
  {
    file: RECORDER,
    name: `reads outrank writes on the texts lane`,
    from: `const OP_ORDER: readonly FileOp[] = ['write', 'edit', 'glob', 'search', 'read'];`,
    to: `const OP_ORDER: readonly FileOp[] = ['read', 'search', 'glob', 'edit', 'write'];`,
  },
  {
    file: RECORDER,
    name: `spend on a straight line`,
    from: `Math.ceil(7 * Math.sqrt(v / top))`,
    to: `Math.ceil(7 * (v / top))`,
  },
  {
    file: RECORDER,
    name: `an open call draws from at(open), not its start bucket (f5)`,
    from: `for (let i = at(Math.max(Math.floor(node.open / w) * w, born)); i <= last; i += 1)`,
    to: `for (let i = at(node.open); i <= last; i += 1)`,
  },
  {
    file: RECORDER,
    name: `the finding sits on the stop`,
    from: `if (node.worst !== null) tools[Math.max(0, stop - 1)] = WORST[node.worst];`,
    to: `if (node.worst !== null) tools[stop] = WORST[node.worst];`,
  },
  {
    file: RECORDER,
    name: `the stop draws over the finding`,
    from: `    tools[stop] = STOP;
    if (node.worst !== null) tools[Math.max(0, stop - 1)] = WORST[node.worst];`,
    to: `    if (node.worst !== null) tools[Math.max(0, stop - 1)] = WORST[node.worst];
    tools[stop] = STOP;`,
  },
  {
    file: RECORDER,
    name: `a stop and finding while live`,
    from: `  if (node.stop !== null) {
    const stop = at(node.stop);`,
    to: `  if (true) {
    const stop = at(node.stop ?? e);`,
  },
  { file: RECORDER, name: `tools never marked partial`, from: `lane(COUNT_WORDS.tools, node.partial, tools, n),`, to: `lane(COUNT_WORDS.tools, false, tools, n),` },
  {
    file: RECORDER,
    name: `spend never marked estimated`,
    from: `lane('spend', node.estimated, spendLane, n)`,
    to: `lane('spend', false, spendLane, n)`,
  },
  {
    file: RECORDER,
    name: `any block marks the waits estimated`,
    from: `node.hooks ? lane('waits', ended, waits, n)`,
    to: `node.hooks ? lane('waits', node.spans.length > 0, waits, n)`,
  },
  {
    file: RECORDER,
    name: `a stopped meter draws its spend`,
    from: `node.tokens ? lane('spend', node.estimated, spendLane, n) : label('spend', false) + '—'.repeat(n),`,
    to: `lane('spend', node.estimated, spendLane, n),`,
  },
  {
    file: RECORDER,
    name: `no hooks draws empty waits`,
    from: `node.hooks ? lane('waits', ended, waits, n) : across('waits', false, 'no hooks', n),`,
    to: `lane('waits', ended, waits, n),`,
  },
  {
    file: RECORDER,
    name: `an open block on a stopped agent still held`,
    from: `end === 'open' && node.stop === null && held ? '≈' : null`,
    to: `end === 'open' ? '≈' : null`,
  },
  {
    file: RECORDER,
    name: `up to twelve ticks`,
    from: `STEPS.find((x) => Math.floor(length / x) + 1 <= 6)`,
    to: `STEPS.find((x) => Math.floor(length / x) + 1 <= 12)`,
  },
  {
    file: RECORDER,
    name: `the key drops its last part, not its lowest`,
    from: `ranks = ranks.filter((rank) => rank !== lowest);`,
    to: `ranks = ranks.slice(0, -1);`,
  },
  {
    file: RECORDER,
    name: `the key keeps a part that does not fit`,
    from: `while (ranks.length > 0 && cells(joined()) > n) {`,
    to: `while (ranks.length > 0 && cells(joined()) > n + 40) {`,
  },
  {
    file: REGIONS,
    name: `a band that throws takes the pane`,
    from: `  } catch (error) {
    return { lines: [\`recorder failed: \${clean(String(error), 400)}\`] };`,
    to: `  } catch (error) {
    throw error;`,
  },
  {
    file: FRAME,
    name: `every pane gets a span`,
    from: `if (open) return { tree, band, span: life, life };`,
    to: `if (false) return { tree, band, span: life, life };`,
  },
  {
    file: WAVE,
    name: `a stopped band runs to now`,
    from: `if (finished(life)) return { start: life.born_t, end: stoppedAt(life) };`,
    to: `if (finished(life)) return { start: life.born_t, end: null };`,
  },
  {
    file: FOLD,
    name: `a flag stop is a stop for the wake`,
    from: `stops: direct ? inSet(life.stops, t) : life.stops,`,
    to: `stops: type === 'agent_done' ? inSet(life.stops, t) : life.stops,`,
  },
  {
    file: FOLD,
    name: `stops are a list, not a set`,
    from: `return times.includes(t) ? times : inOrder(times, t);`,
    to: `return inOrder(times, t);`,
  },
  {
    file: FOLD,
    name: `any gap is a wake`,
    from: `if (next !== undefined && next - stop >= DORMANT_MS) return next;`,
    to: `if (next !== undefined && next - stop >= 0) return next;`,
  },
  {
    file: FOLD,
    name: `a wake needs no tool start`,
    from: `    if (life.act_t === null || life.act_t <= stop) continue;
`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a session end is no stop for the wake`,
    from: `const stops = ends.reduce((held, end) => (life.born_t !== null && end > life.born_t ? inSet(held, end) : held), life.stops);`,
    to: `const stops = life.stops;`,
  },
  {
    file: FOLD,
    name: `an end before the birth is a stop`,
    from: `life.born_t !== null && end > life.born_t ? inSet(held, end)`,
    to: `end >= 0 ? inSet(held, end)`,
  },
  {
    file: FOLD,
    name: `the first stop decides, not the latest`,
    from: `for (let k = stops.length - 1; k >= 0; k -= 1) {`,
    to: `for (let k = 0; k < stops.length; k += 1) {`,
  },
  {
    file: FOLD,
    name: `a quick reply hides the wake before it`,
    from: `    if (next !== undefined && next - stop >= DORMANT_MS) return next;
  }`,
    to: `    if (next !== undefined) return next - stop >= DORMANT_MS ? next : null;
  }`,
  },
  {
    file: WAVE,
    name: `a woken member starts at its birth`,
    from: `const born = wake !== null && wake > band.born ? wake : band.born;`,
    to: `const born = band.born;`,
  },
  {
    file: WAVE,
    name: `no cap on a live member`,
    from: `return { born, end: silent || quiet >= LIVE_CAP_MS ? (raw.last_t as number) : null };`,
    to: `return { born, end: silent ? (raw.last_t as number) : null };`,
  },
  {
    file: WAVE,
    name: `a stalled member with a call open ends`,
    from: `signals.active.includes('stalled') && band.open === null`,
    to: `signals.active.includes('stalled')`,
  },
  {
    file: WAVE,
    name: `stalled read from the signal`,
    from: `signals.active.includes('stalled') && band.open === null`,
    to: `signals.signal === 'stalled' && band.open === null`,
  },
  {
    file: WAVE,
    name: `a stopped member runs on`,
    from: `  if (band.stop !== null) return { born, end: band.stop };
`,
    to: ``,
  },
  {
    file: WAVE,
    name: `born at the running end starts a wave`,
    from: `if (wave.length > 0 && m.born > running) close();`,
    to: `if (wave.length > 0 && m.born >= running) close();`,
  },
  {
    file: WAVE,
    name: `a wave is live only when every member is`,
    from: `const live = wave.some((m) => m.held);`,
    to: `const live = wave.every((m) => m.held);`,
  },
  {
    file: WAVE,
    name: `a wave ends at its last member's end`,
    from: `const end = Math.max(...wave.map((m) => m.end));`,
    to: `const end = (wave.at(-1) as Member).end;`,
  },
  {
    file: WAVE,
    name: `a wave starts at its last member`,
    from: `const start = Math.min(...wave.map((m) => m.born));`,
    to: `const start = (wave.at(-1) as Member).born;`,
  },
  {
    file: RECORDER,
    name: `a straddling bucket gives all its spend to the strip: the support cut at s (f4, f9)`,
    from: `const a = Math.max(k * w, born);`,
    to: `const a = Math.max(k * w, born, s);`,
  },
  {
    file: RECORDER,
    name: `a block before the strip is drawn`,
    from: `    if (to !== null && to < s) continue;
`,
    to: ``,
  },
  {
    file: RECORDER,
    name: `an earlier block holds cell 0`,
    from: `    if (!before) mark(i, HELD);`,
    to: `    mark(i, HELD);`,
  },
  {
    file: RECORDER,
    name: `≈ ignores held`,
    from: `end === 'open' && node.stop === null && held ? '≈' : null`,
    to: `end === 'open' && node.stop === null ? '≈' : null`,
  },
  {
    file: RECORDER,
    name: `the frame's scale is ignored`,
    from: `const top = scale?.top ?? own;`,
    to: `const top = own;`,
  },
  {
    file: RECORDER,
    name: `stripCells' own top from cell rates (D271)`,
    from: `const top = scale?.top ?? own;`,
    to: `const top = scale?.top ?? Math.max(0, ...rates);`,
  },
  {
    file: RECORDER,
    name: `a rate is a cell's spend`,
    from: `rates: cells.map(({ spend }) => spend / (c / 1000))`,
    to: `rates: cells.map(({ spend }) => spend)`,
  },
  {
    file: RECORDER,
    name: `an estimated top says nothing`,
    from: `\`▇ \${estimated ? '~' : ''}\${rate(top)}\``,
    to: `\`▇ \${rate(top)}\``,
  },
  {
    file: RECORDER,
    name: `no decimal below ten a second`,
    from: `  if (perSecond >= 0.1) return \`\${perSecond.toFixed(1)}/s\`;
`,
    to: ``,
  },
  {
    file: RECORDER,
    name: `a slow rate prints 0`,
    from: `  return '<0.1/s';`,
    to: `  return \`\${Math.round(perSecond)}/s\`;`,
  },
  {
    file: RECORDER,
    name: `busy runs past the stop`,
    from: `const last = stop === null ? m - 1 : at(stop);`,
    to: `const last = m - 1;`,
  },
  {
    file: RECORDER,
    name: `the stop parts of the key while running`,
    from: `if (node.stop !== null) parts.push({ rank: 3, order: FINDING_ORDER.length, glyph: STOP, text: \`\${STOP} stop\` });`,
    to: `parts.push({ rank: 3, order: FINDING_ORDER.length, glyph: STOP, text: \`\${STOP} stop\` });`,
  },
  {
    file: FRAME,
    name: `the bands keep their own scales`,
    from: `const banded = span === null ? {} : { span, ...(scale === undefined ? {} : { scale }) };`,
    to: `const banded = span === null ? {} : { span };`,
  },
  {
    file: FRAME,
    name: `the last band sets the scale`,
    from: `if (top > 0 && (scale === undefined || top > scale.top)) scale = { top, estimated: entry.band.estimated };`,
    to: `if (top > 0) scale = { top, estimated: entry.band.estimated };`,
  },
  {
    file: FRAME,
    name: `a member runs to its stop when held`,
    from: `return end === null ? [] : [{ id, born: end.born, end: end.end ?? now, held: end.end === null }];`,
    to: `return end === null ? [] : [{ id, born: end.born, end: end.end ?? now, held: false }];`,
  },
  {
    file: FRAME,
    name: `a grid pane draws no band`,
    from: `return { tree, band, span: waves.get(placement.id) ?? null, life };`,
    to: `return { tree, band, span: null, life };`,
  },
  // P-c1b1 (recorder spec c4's strip clauses, c5, c6, c7, c9).
  {
    file: RECORDER,
    name: `a strip keeps the band's label column`,
    from: `(node.mode === 'full' ? width - LABEL : width)`,
    to: `(width - LABEL)`,
  },
  {
    file: RECORDER,
    name: `a tile strip sets the top`,
    from: `if (node.mode === 'inline' || n < FLOOR) return 0;`,
    to: `if (n < FLOOR) return 0;`,
  },
  {
    file: RECORDER,
    name: `a line strip draws tools over spend`,
    from: `lines: [node.tokens ? cellsOf(spend) : '—'.repeat(n), cellsOf(tools)]`,
    to: `lines: [cellsOf(tools), node.tokens ? cellsOf(spend) : '—'.repeat(n)]`,
  },
  {
    file: RECORDER,
    name: `a strip without tokens draws blank spend`,
    from: `lines: [node.tokens ? cellsOf(spend) : '—'.repeat(n), cellsOf(tools)]`,
    to: `lines: [node.tokens ? cellsOf(spend) : ' '.repeat(n), cellsOf(tools)]`,
  },
  {
    file: RECORDER,
    name: `a line strip draws no axis`,
    from: `top, axis: axisOf(strip, n, m, at), key: parts };`,
    to: `top, key: parts };`,
  },
  {
    file: RECORDER,
    name: `strip cells on the epoch, not the span start (D198 kept)`,
    from: `const u = (t: number) => (Math.floor(t) - s) * n;`,
    to: `const u = (t: number) => (Math.floor(t) - Math.floor(s / 1000) * 1000) * n;`,
  },
  {
    file: RECORDER,
    name: `the ladder takes 10 steps a doubling (f9: the 11)`,
    from: `const STEPS_PER_DOUBLING = 11;`,
    to: `const STEPS_PER_DOUBLING = 10;`,
  },
  {
    file: RECORDER,
    name: `the ladder base at n, under 16 s too (f9: the 16)`,
    from: `const LADDER_FLOOR = 16;`,
    to: `const LADDER_FLOOR = 8;`,
  },
  {
    file: RECORDER,
    name: `a ladder point floored (f9: the ceil)`,
    from: `const point = (j: number) => Math.ceil(`,
    to: `const point = (j: number) => Math.floor(`,
  },
  {
    file: RECORDER,
    name: `the ladder's base in 1024 ms seconds (f9: the base's 1000)`,
    from: `const base = Math.max(n, LADDER_FLOOR) * BASE;`,
    to: `const base = Math.max(n, LADDER_FLOOR) * 1024;`,
  },
  {
    file: RECORDER,
    name: `a live band drawn as done (f9: the live branch)`,
    from: `if (!live) return Math.max(n * BASE, length);`,
    to: `if (true) return Math.max(n * BASE, length);`,
  },
  {
    file: RECORDER,
    name: `a done band not floored at n seconds (f9: the max with n × 1000)`,
    from: `if (!live) return Math.max(n * BASE, length);`,
    to: `if (!live) return Math.max(1, length);`,
  },
  {
    file: RECORDER,
    name: `the trace's level in place of the display level (f9, D270)`,
    from: `level = Math.max(node.trace.level, level);`,
    to: `level = node.trace.level;`,
  },
  {
    file: RECORDER,
    name: `the display level one too coarse (f9, D270)`,
    from: `while (BASE * 2 ** (level + 1) * n <= T) level += 1;`,
    to: `while (BASE * 2 ** level * n <= T) level += 1;`,
  },
  {
    file: RECORDER,
    name: `no birth cut: the support from k·w (f4, f9)`,
    from: `const a = Math.max(k * w, born);`,
    to: `const a = k * w;`,
  },
  {
    file: RECORDER,
    name: `no stop cut: a stopped member's last bucket runs past ■ (f9)`,
    from: `const z = stop !== null ? Math.min((k + 1) * w, stop) : strip.live ? (k + 1) * w : Math.min((k + 1) * w, e);`,
    to: `const z = stop !== null ? (k + 1) * w : strip.live ? (k + 1) * w : Math.min((k + 1) * w, e);`,
  },
  {
    file: RECORDER,
    name: `the live support cut at now (f2, f9)`,
    from: `const z = stop !== null ? Math.min((k + 1) * w, stop) : strip.live ? (k + 1) * w : Math.min((k + 1) * w, e);`,
    to: `const z = stop !== null ? Math.min((k + 1) * w, stop) : strip.live ? Math.min((k + 1) * w, e) : Math.min((k + 1) * w, e);`,
  },
  {
    file: RECORDER,
    name: `the support's cases in another order: live before stopped (f7, f9)`,
    from: `const z = stop !== null ? Math.min((k + 1) * w, stop) : strip.live ? (k + 1) * w : Math.min((k + 1) * w, e);`,
    to: `const z = strip.live ? (k + 1) * w : stop !== null ? Math.min((k + 1) * w, stop) : Math.min((k + 1) * w, e);`,
  },
  {
    file: RECORDER,
    name: `letters in the support's first cell (f5's first-cell control)`,
    from: `add(cells[clamp(Math.floor((ua + uz) / (2 * T)))] as Cell, { ...bucket, busy: false }, 0);`,
    to: `add(cells[clamp(Math.floor(ua / T))] as Cell, { ...bucket, busy: false }, 0);`,
  },
  {
    file: RECORDER,
    name: `a point at its own time, past ■ (f5, f9)`,
    from: `const p = u(Math.min(a, stop ?? e));`,
    to: `const p = u(a);`,
  },
  {
    file: RECORDER,
    name: `the clamp gone above (f6, f9)`,
    from: `const clamp = (i: number) => Math.min(m - 1, Math.max(0, i));`,
    to: `const clamp = (i: number) => Math.max(0, i);`,
  },
  {
    file: RECORDER,
    name: `the top a rate over the support, not w (D271, f9)`,
    from: `top = Math.max(top, (bucket.spend * (uz - Math.max(ua, 0))) / (uz - ua) / (w / 1000));`,
    to: `top = Math.max(top, (bucket.spend * (uz - Math.max(ua, 0))) / (uz - ua) / ((uz - ua) / n / 1000));`,
  },
  {
    file: RECORDER,
    name: `a straddler counted whole toward the top (D271, f9)`,
    from: `top = Math.max(top, (bucket.spend * (uz - Math.max(ua, 0))) / (uz - ua) / (w / 1000));`,
    to: `top = Math.max(top, bucket.spend / (w / 1000));`,
  },
  {
    file: RECORDER,
    name: `a pre-wake bucket counted toward the top (D271, f9)`,
    from: `if (uz <= 0) continue;`,
    to: `if (uz <= 0) {
      top = Math.max(top, bucket.spend / (w / 1000));
      continue;
    }`,
  },
  {
    file: RECORDER,
    name: `the trace's w in place of the display w for the top (D271, f9)`,
    from: `top = Math.max(top, (bucket.spend * (uz - Math.max(ua, 0))) / (uz - ua) / (w / 1000));`,
    to: `top = Math.max(top, (bucket.spend * (uz - Math.max(ua, 0))) / (uz - ua) / (BASE * 2 ** node.trace.level / 1000));`,
  },
  {
    file: RECORDER,
    name: `each trace bucket's spend for its display bucket's (D271, f9)`,
    from: `    add(cell, bucket, bucket.spend);
    out.set(k, cell);`,
    to: `    add(cell, bucket, 0);
    cell.spend = Math.max(cell.spend, bucket.spend);
    out.set(k, cell);`,
  },
  {
    file: RECORDER,
    name: `peakRate from cell rates (D271, f8)`,
    from: `return gridOf(node, strip, n).top;`,
    to: `return Math.max(0, ...gridOf(node, strip, n).rates);`,
  },
  {
    file: COMPOSE,
    name: `the axis offset by one cell`,
    from: `const shown = fit(axis, Math.max(0, width));`,
    to: `const shown = \` \${fit(axis, Math.max(0, width - 1))}\`;`,
  },
  {
    file: COMPOSE,
    name: `the axis keeps its blanks`,
    from: `return shown.replaceAll(' ', line) + line.repeat(Math.max(0, width - cells(shown)));`,
    to: `return shown + line.repeat(Math.max(0, width - cells(shown)));`,
  },
  {
    file: COMPOSE,
    name: `the axis loses the cursor's edge`,
    from: `return shown.replaceAll(' ', line) + line.repeat(Math.max(0, width - cells(shown)));`,
    to: `return shown.replaceAll(' ', '─') + line.repeat(Math.max(0, width - cells(shown)));`,
  },
  {
    file: COMPOSE,
    name: `the axis outranks lost lines`,
    from: `if (more <= 0 && axis !== undefined) {`,
    to: `if (axis !== undefined) {`,
  },
  {
    file: PAINT,
    name: `the tally keeps its row from a tile strip`,
    from: `countersLines(region, width, rows !== undefined && lines.length + 2 + reserve <= rows)`,
    to: `countersLines(region, width, rows !== undefined && lines.length + 2 <= rows)`,
  },
  {
    file: PAINT,
    name: `a tile strip takes the action's row`,
    from: `    if (rows === undefined || lines.length + drawn.lines.length > rows) return { lines: lines.map((line) => fitLine(line, width)) };
    lines.push(...drawn.lines);`,
    to: `    if (rows === undefined) return { lines: lines.map((line) => fitLine(line, width)) };
    if (lines.length + drawn.lines.length > rows) lines.pop();
    lines.push(...drawn.lines);`,
  },
  {
    file: PAINT,
    name: `a 3-row tile draws a strip`,
    from: `if (rows === undefined || lines.length + drawn.lines.length > rows) return`,
    to: `if (rows === undefined || lines.length > rows) return`,
  },
  {
    file: PAINT,
    name: `a tile strip takes a partial agent's tally row`,
    from: `band.mode === 'line' ? drawn.lines.length : band.partial ? 0 : 1;`,
    to: `band.mode === 'line' ? drawn.lines.length : 1;`,
  },
  {
    file: PAINT,
    name: `a card strip appended, not pinned`,
    from: `    while (lines.length < room) lines.push('');
`,
    to: ``,
  },
  {
    file: PAINT,
    name: `a card's cut taken from the end`,
    from: `let over = action ?? lines.length;`,
    to: `let over = lines.length;`,
  },
  {
    file: PAINT,
    name: `a card's cut takes the header`,
    from: `while (lines.length > room && over - 1 >= headed) {`,
    to: `while (lines.length > room && over - 1 >= 0) {`,
  },
  {
    file: FRAME,
    name: `the frame drops a card's axis`,
    from: `paint: { palette, grounded }, ...(bottom === undefined ? {} : { bottom }) };`,
    to: `paint: { palette, grounded } };`,
  },
  {
    file: LAYOUT,
    name: `a strip forgets its mode`,
    from: `    region: 'recorder',
    mode: entry.mode ?? 'full',`,
    to: `    region: 'recorder',
    mode: 'full',`,
  },
  // P-c1b2: the grid's key (recorder spec §5.4, D214; c8, c11). The first five are c8's named controls.
  {
    file: FRAME,
    name: `the key is placed as a pane`,
    from: `placed.push({ id: '', tier: 'key', x: 0, y, w: viewport.cols, h: 1, lines: [line] });`,
    to: `placed.push({ id: 'key', tier: 'key', x: 0, y, w: viewport.cols, h: 1, lines: [line] });`,
  },
  {
    file: FRAME,
    name: `the key goes over the bottom row`,
    from: `const top = Math.min(...plan.placements.map((p) => p.y));`,
    to: `const top = Math.max(...plan.placements.map((p) => p.y + p.h - 1));`,
  },
  {
    file: RECORDER,
    name: `the key names a class the strip never drew`,
    from: `    if (drawn(tools, LETTER[k])) parts.push({ rank: 5, order, glyph: LETTER[k], text: \`\${LETTER[k]} \${CLASS_WORD[k]}\` });`,
    to: `    if (k !== 'other') parts.push({ rank: 5, order, glyph: LETTER[k], text: \`\${LETTER[k]} \${CLASS_WORD[k]}\` });`,
  },
  {
    file: RECORDER,
    name: `the classes are one compound part, merged by text`,
    from: `  CLASS_KEY.forEach((k, order) => {
    if (drawn(tools, LETTER[k])) parts.push({ rank: 5, order, glyph: LETTER[k], text: \`\${LETTER[k]} \${CLASS_WORD[k]}\` });
  });`,
    to: `  const letters = CLASS_KEY.filter((k) => drawn(tools, LETTER[k])).map((k) => \`\${LETTER[k]} \${CLASS_WORD[k]}\`);
  if (letters.length > 0) parts.push({ rank: 5, order: 0, glyph: '', text: letters.join(' ') });`,
  },
  {
    file: VIEW_LINE,
    name: `? key on the long form only`,
    from: `const HINTED = ['   ←→ pane  ⏎ open  ? key  esc back  q quit', KEYS[0] as string, '   ? key  q quit', KEYS[1] as string];`,
    to: `const HINTED = ['   ←→ pane  ⏎ open  ? key  esc back  q quit', KEYS[0] as string, KEYS[1] as string];`,
  },
  {
    file: VIEW_LINE,
    name: `? key ahead of the long form`,
    from: `const HINTED = ['   ←→ pane  ⏎ open  ? key  esc back  q quit', KEYS[0] as string, '   ? key  q quit', KEYS[1] as string];`,
    to: `const HINTED = ['   ←→ pane  ⏎ open  ? key  esc back  q quit', '   ? key  q quit', KEYS[0] as string, KEYS[1] as string];`,
  },
  {
    file: VIEW_LINE,
    name: `the hint is never read`,
    from: `const offers = view.keyHint === true ? HINTED : KEYS;`,
    to: `const offers = KEYS;`,
  },
  {
    file: FRAME,
    name: `the merge keys by text`,
    from: `const at = part.glyph === '' ? \`text:\${part.text}\` : part.glyph;`,
    to: `const at = part.text;`,
  },
  {
    file: FRAME,
    name: `the merge keeps every pane's parts`,
    from: `if (!parts.has(at)) parts.set(at,`,
    to: `parts.set(\`\${parts.size}\`,`,
  },
  {
    file: FRAME,
    name: `the scale is the first pane's, not the frame's`,
    from: `part.glyph === '▇' && scale !== undefined ? scalePart(scale) : part`,
    to: `part`,
  },
  {
    file: FRAME,
    name: `the heading is a free row`,
    from: `const covered = (y: number) => y === plan.heading || plan.placements`,
    to: `const covered = (y: number) => plan.placements`,
  },
  {
    file: FRAME,
    name: `a free row is ignored`,
    from: `const y = free ?? (ui.key === true ? top : undefined);`,
    to: `const y = ui.key === true ? top : undefined;`,
  },
  {
    file: FRAME,
    name: `? is ignored`,
    from: `const y = free ?? (ui.key === true ? top : undefined);`,
    to: `const y = free;`,
  },
  {
    file: FRAME,
    name: `the hint is never set`,
    from: `hinted = free === undefined;`,
    to: `hinted = false;`,
  },
  {
    file: FRAME,
    name: `the key is not padded over the top row`,
    from: `const line = text + ' '.repeat(Math.max(0, viewport.cols - 2 - cells(text)));`,
    to: `const line = text;`,
  },
  {
    file: FRAME,
    name: `the frame drops the panes' key parts`,
    from: `if (key !== undefined) keyed.push(key);`,
    to: ``,
  },
  {
    file: RECORDER,
    name: `glyphs sharing a word stay apart`,
    from: `if (glyph !== '' && last !== undefined && last.glyphs !== '' && last.word === word) last.glyphs += glyph;`,
    to: `if (false) last.glyphs += glyph;`,
  },
  {
    file: RECORDER,
    name: `the key drops the highest rank first`,
    from: `    const lowest = Math.max(...ranks);`,
    to: `    const lowest = Math.min(...ranks);`,
  },
  {
    file: RECORDER,
    name: `the files part loses its prefix`,
    from: `const PREFIX: Readonly<Partial<Record<Rank, string>>> = { 6: 'files ' };`,
    to: `const PREFIX: Readonly<Partial<Record<Rank, string>>> = {};`,
  },
  {
    file: RECORDER,
    name: `a rank's parts ignore their order`,
    from: `for (const { glyph, text } of [...parts].sort((a, b) => a.order - b.order)) {`,
    to: `for (const { glyph, text } of parts) {`,
  },
  {
    file: RECORDER,
    name: `a tile keys a scale it never drew`,
    from: `const spent = node.tokens && top > 0 && node.mode !== 'inline';`,
    to: `const spent = node.tokens && top > 0;`,
  },
  {
    file: PAINT,
    name: `a strip under ↓ N more still keys`,
    from: `...(drawn.key === undefined || !shown ? {} : { key: drawn.key }),`,
    to: `...(drawn.key === undefined ? {} : { key: drawn.key }),`,
  },
  {
    file: PAINT,
    name: `a tile with no row for its strip still keys`,
    from: `    if (rows === undefined || lines.length + drawn.lines.length > rows) return { lines: lines.map((line) => fitLine(line, width)) };`,
    to: `    if (rows === undefined || lines.length + drawn.lines.length > rows) return { lines: lines.map((line) => fitLine(line, width)), ...(drawn.key === undefined ? {} : { key: drawn.key }) };`,
  },
  {
    file: INTERACT,
    name: `? is not a key`,
    from: `  '?': 'key',
`,
    to: ``,
  },
  {
    file: INTERACT,
    name: `? only ever shows the key`,
    from: `if (key === 'key') return { ...ui, key: ui.key !== true };`,
    to: `if (key === 'key') return { ...ui, key: true };`,
  },
  {
    file: INTERACT,
    name: `another action leaves the key up`,
    from: `  const { key: _shown, ...rest } = move(ui, key, ids, view);
  return rest;`,
    to: `  return move(ui, key, ids, view);`,
  },
  // The hook failure marker (ship tracker run #21, Alex 2026-11-19).
  {
    file: 'src/hook.ts',
    name: `a lost record leaves no marker`,
    from: `  if (session !== undefined && (markHookFailed(panes, { session }) || markHookFailed(panes, { standIn: session }))) return 0;
  return markHookFailed(panes) ? 0 : 1;`,
    to: `  return 0;`,
  },
  {
    file: SPOOL,
    name: `the marker follows a link`,
    from: `constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);`,
    to: `constants.O_WRONLY | constants.O_CREAT | constants.O_NONBLOCK, 0o600);`,
  },
  {
    file: TTY,
    name: `a hook failure never shows`,
    from: `      ...(failedAt === undefined ? [] : [hookFailed(`,
    to: `      ...(true ? [] : [hookFailed(`,
  },
  // Ship run #23 and Alex's 2026-11-19 rulings (Q1 B per-session marker, Q2 B recorded / skipped / lost).
  {
    file: 'src/hook.ts',
    name: `an event the hook doesn't keep is a lost record`,
    from: `if (!HOOK_EVENTS.includes(event)) return { outcome: 'skipped' };`,
    to: `if (!HOOK_EVENTS.includes(event)) return { outcome: 'lost' };`,
  },
  {
    file: 'src/hook.ts',
    name: `a bad session id is skipped, not lost`,
    from: `if (typeof session !== 'string' || !SESSION_ID.test(session)) return { outcome: 'lost' };`,
    to: `if (typeof session !== 'string' || !SESSION_ID.test(session)) return { outcome: 'skipped' };`,
  },
  {
    file: 'src/hook.ts',
    name: `a failed append is not lost`,
    from: `  if (line === undefined || !appendSpool(panesRoot(home), session, line)) return { outcome: 'lost', session };`,
    to: `  if (line === undefined) return { outcome: 'lost', session };
  appendSpool(panesRoot(home), session, line);`,
  },
  {
    file: 'src/hook.ts',
    name: `a lost record never marks its session`,
    from: `(markHookFailed(panes, { session }) || markHookFailed(panes, { standIn: session }))`,
    to: `markHookFailed(panes, { standIn: session })`,
  },
  {
    file: 'src/hook.ts',
    name: `a session marker that fails is not retried elsewhere`,
    from: `  if (session !== undefined && (markHookFailed(panes, { session }) || markHookFailed(panes, { standIn: session }))) return 0;`,
    to: `  if (session !== undefined) return markHookFailed(panes, { session }) ? 0 : 1;`,
  },
  {
    file: 'src/hook.ts',
    name: `nowhere to mark still exits 0`,
    from: `  return markHookFailed(panes) ? 0 : 1;`,
    to: `  markHookFailed(panes);
  return 0;`,
  },
  {
    file: SPOOL,
    name: `every marker is the machine's`,
    from: `  return sessionId !== undefined && SESSION_ID.test(sessionId) ? join(dataRoot(panes), sessionId, HOOK_FAILED_FILE) : join(panes, HOOK_FAILED_FILE);`,
    to: `  return join(panes, HOOK_FAILED_FILE);`,
  },
  {
    file: SPOOL,
    name: `the marker is emptied before it is checked`,
    from: `    if (mine) ftruncateSync(fd);`,
    to: `    ftruncateSync(fd);`,
  },
  {
    file: SPOOL,
    name: `a hard link takes the marker`,
    from: `const mine = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();`,
    to: `const mine = stat.isFile() && stat.uid === process.getuid?.();`,
  },
  {
    file: SPOOL,
    name: `a marker of someone else's is written`,
    from: `const mine = stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid?.();`,
    to: `const mine = stat.isFile() && stat.nlink === 1;`,
    equivalent: `a file owned by another user can't be made without root, so the suite can't present one`,
  },
  {
    file: SPOOL,
    name: `a hard-linked marker is read`,
    from: `    return stat.nlink === 1 && stat.uid === process.getuid?.() ? stat.mtimeMs : undefined;`,
    to: `    return stat.uid === process.getuid?.() ? stat.mtimeMs : undefined;`,
  },
  {
    file: SPOOL,
    name: `a marker of someone else's is read`,
    from: `    return stat.nlink === 1 && stat.uid === process.getuid?.() ? stat.mtimeMs : undefined;`,
    to: `    return stat.nlink === 1 ? stat.mtimeMs : undefined;`,
    equivalent: `a file owned by another user can't be made without root, so the suite can't present one`,
  },
  {
    file: SPOOL,
    name: `a view never reads its session's marker`,
    from: `? readMarker(markerPath(panes, sessionId)) : undefined;`,
    to: `? undefined : undefined;`,
  },
  {
    file: SPOOL,
    name: `a session marker is read through a linked folder`,
    from: `const own = valid && ownDir(dataRoot(panes)) && ownDir(join(dataRoot(panes), sessionId)) ?`,
    to: `const own = valid ?`,
  },
  { file: SPOOL, name: `retention leaves a session folder holding a marker`, from: `    for (const name of [SPOOL_FILE, HOOK_FAILED_FILE, SPOOL_R3_FILE]) {
      const file = join(dir, name);`, to: `    for (const name of [SPOOL_FILE, SPOOL_R3_FILE]) {
      const file = join(dir, name);` },
  { file: SPOOL, name: `a fresh marker doesn't keep its folder`, from: `  for (const name of [SPOOL_FILE, HOOK_FAILED_FILE, SPOOL_R3_FILE]) {
    const file = lstatSync`, to: `  for (const name of [SPOOL_FILE, SPOOL_R3_FILE]) {
    const file = lstatSync` },
  {
    file: INSTALL,
    name: `the follower's watch has no panes root`,
    from: `  return new HookWatch(settingsPath(env, home), panesRoot(home));`,
    to: `  return new HookWatch(settingsPath(env, home));`,
  },
  {
    file: INSTALL,
    name: `a short settings write is renamed into place`,
    from: `      const took = write(fd, bytes, at);
      if (took <= 0) throw new Error('a write took no bytes'); // Looping on it would never end.
      at += took;
    }`,
    to: `      write(fd, bytes, at);
      break;
    }`,
  },
  {
    file: INSTALL,
    name: `a failed settings write leaves its temp file`,
    from: `    rmSync(temp, { force: true }); // O_EXCL made the temp file for this call: nothing of the person's.`,
    to: ``,
  },
  {
    file: TTY,
    name: `the view asks about no session's marker`,
    from: `this.surround.failures(this.pipeline.binding.sessionId)`,
    to: `this.surround.failures('')`,
  },
  {
    file: PIPELINE,
    name: `one report that throws ends the follower`,
    from: `      } catch {
        // A throwing report counts once per file size, not once per poll.
        this.readAt.set(id, consumed);
        this.failures.set(id, (this.failures.get(id) ?? 0) + 1);
      }`,
    to: `      } catch (error) {
        throw error;
      }`,
    equivalent: `no read is known to throw once severityOf takes only strings (its own mutant holds that); the guard is for the next agent-written shape that does`,
  },
  {
    file: FINDINGS,
    name: `a severity is read with String()`,
    from: `  const own = text(item['severity']).toLowerCase();`,
    to: `  const own = String(item['severity'] || '').toLowerCase();`,
  },
  {
    file: FINDINGS,
    name: `a failure code is read with String()`,
    from: `  const code = text(item['failure_code']);`,
    to: `  const code = String(item['failure_code'] || '');`,
  },
  // Ship run #24: fold's typed reads, Q3 (no event name is lost) and Q4 (a session's own marker always shows).
  {
    file: FOLD,
    name: `a field that isn't a string is read as one`,
    from: `  if (typeof value !== 'string') throw new Error(\`\${key}: not a string\`);`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a field that isn't a number is read as one`,
    from: `  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(\`\${key}: not a count\`);`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a value outside the contract's list is read as one`,
    from: `  if (found === undefined) throw new Error(\`\${key}: not one of \${values.join(', ')}\`);
  return found;`,
    to: `  return found ?? (data[key] as T);`,
  },
  {
    file: FOLD,
    name: `a field that isn't an object is read as one`,
    from: `  if (!isDoc(value)) throw new Error(\`\${key}: not an object\`);`,
    to: ``,
  },
  {
    file: FOLD,
    name: `a list that isn't of objects is read as one`,
    from: `  if (!Array.isArray(value) || !value.every(isDoc)) throw new Error(\`\${key}: not a list of objects\`);
  return value;`,
    to: `  return value as readonly Doc[];`,
    equivalent: `whatever this check refuses throws at the next read anyway (a non-list has no map; a non-object finding fails text(item, 'title')), so the event is skipped either way; the check types the list and names the fault`,
  },
  {
    file: FOLD,
    name: `a session end's reason is taken whatever it is`,
    from: `ends = endsWith(ends, { t, reason: typeof reason === 'string' ? reason : 'unknown' });`,
    to: `ends = endsWith(ends, { t, reason: reason as string });`,
  },
  {
    file: 'src/hook.ts',
    name: `a payload naming no event is skipped`,
    from: `if (typeof event !== 'string') return { outcome: 'lost', ...valid };`,
    to: `if (typeof event !== 'string') return { outcome: 'skipped' };`,
  },
  {
    file: 'src/hook.ts',
    name: `a payload naming no event marks no session`,
    from: `if (typeof event !== 'string') return { outcome: 'lost', ...valid };`,
    to: `if (typeof event !== 'string') return { outcome: 'lost' };`,
  },
  {
    file: TTY,
    name: `a session's own old failure is hidden`,
    from: `    const times = [failures.session, machine].filter((t): t is number => t !== undefined);`,
    to: `    const times = [failures.session !== undefined && failures.session >= this.openedAt ? failures.session : undefined, machine].filter((t): t is number => t !== undefined);`,
  },
  {
    file: TTY,
    name: `an old machine-wide failure shows`,
    from: `const machine = failures.machine !== undefined && failures.machine >= this.surround.openedAt ? failures.machine : undefined;`,
    to: `const machine = failures.machine;`,
  },
  {
    file: TTY,
    name: `the notice names only BLOCKED`,
    from: `ago: a BLOCKED or the end may be missing\` });`,
    to: `ago: a BLOCKED may be missing\` });`,
  },
  {
    file: SPOOL,
    name: `a short marker write counts as marked`,
    from: `    marked = mine && write(fd, bytes) === bytes.length;`,
    to: `    marked = mine && write(fd, bytes) >= 0;`,
  },
  // Ship run #25: the fallback names its session, the notice's age, the fold lows, writeAtomic's progress and first error.
  // Ship run #26: the stand-in is one file per session, so no later failure erases it.
  {
    file: 'src/hook.ts',
    name: `the fallback goes machine-wide, not to the session's stand-in`,
    from: ` || markHookFailed(panes, { standIn: session })`,
    to: ``,
  },
  {
    file: SPOOL,
    name: `the stand-in is never read`,
    from: `const standIn = standInFile === undefined ? undefined : readMarker(standInFile);`,
    to: `const standIn = undefined;`,
  },
  {
    file: SPOOL,
    name: `stand-ins share one file`,
    from: "join(panes, `${HOOK_FAILED_FILE}.${sessionId}`)",
    to: `join(panes, HOOK_FAILED_FILE)`,
  },
  {
    file: SPOOL,
    name: `a stand-in is named for any id`,
    from: `  return SESSION_ID.test(sessionId) ? join(panes,`,
    to: `  return true ? join(panes,`,
  },
  {
    file: SPOOL,
    name: `a session's own marker wins over a stand-in it was given`,
    from: `const standIn = session === undefined && at.standIn !== undefined ?`,
    to: `const standIn = at.standIn !== undefined ?`,
    equivalent: `hook() passes standIn only after the session's own marker failed, never both at once`,
  },
  {
    file: SPOOL,
    name: `stand-ins are never swept`,
    from: `  sweepStandIns(panes, nowMs, olderThanMs, keep, fault);
`,
    to: ``,
  },
  { file: SPOOL, name: `the bound session's stand-in is swept`, from: `|| keep.has(id)) continue;
    const file = join(panes, entry.name);`, to: `) continue;
    const file = join(panes, entry.name);` },
  { file: SPOOL, name: `a stand-in name with an invalid id is swept`, from: `id === undefined || !SESSION_ID.test(id) || keep.has(id)) continue;
    const file = join(panes`, to: `id === undefined || keep.has(id)) continue;
    const file = join(panes` },
  {
    file: SPOOL,
    name: `a fresh stand-in is swept`,
    from: `nowMs - (sessionTime(panes, id) ?? lstatSync(file).mtimeMs) >= olderThanMs`,
    to: `true`,
  },
  // Ship run #27: a session and its stand-in share one retention clock; the session's time is the later
  // of its marker and stand-in; every contract severity is one.
  {
    file: SPOOL,
    name: `a live session does not keep its stand-in`,
    from: `(sessionTime(panes, id) ?? lstatSync(file).mtimeMs)`,
    to: `lstatSync(file).mtimeMs`,
  },
  { file: SPOOL, name: `a fresh stand-in does not keep its session's folder`, from: `Math.max(touched(dir), standInTime(panes, entry.name) ?? -Infinity, r3Time`, to: `Math.max(touched(dir), r3Time` },
  {
    file: SPOOL,
    name: `the session's failure time is the earlier of its marker and stand-in`,
    from: `Math.max(...times), machine:`,
    to: `Math.min(...times), machine:`,
  },
  {
    file: 'src/severity.ts',
    name: `'info' is not a severity`,
    from: `'low', 'info']`,
    to: `'low']`,
  },
  // The view line's clock (Alex 2026-11-20): right edge, yields to the line, the long keys yield to it.
  {
    file: VIEW_LINE,
    name: `the clock shows one cell short of room`,
    from: `cells(text) + CLOCK_GAP + cells(form) <= cols);`,
    to: `cells(text) + CLOCK_GAP + cells(form) <= cols + 1);`,
  },
  {
    file: VIEW_LINE,
    name: `the keys never give way to the clock`,
    from: `const keys = pick(cols - CLOCK_GAP - cells(clock));`,
    to: `const keys = pick(cols);`,
  },
  {
    file: FRAME,
    name: `the frame drops the clock`,
    from: `      ...(status.clock === undefined ? {} : { clock: status.clock }),
`,
    to: ``,
  },
  {
    file: TTY,
    name: `the live view carries no clock`,
    from: `mainBlocked, mainActive: mainActivityAt(pipeline.mainThread), agentsUnfound: pipeline.agentsUnfound, clock: clockForms(now) };`,
    to: `mainBlocked, mainActive: mainActivityAt(pipeline.mainThread), agentsUnfound: pipeline.agentsUnfound };`,
  },
  {
    file: 'src/clock.ts',
    name: `the clock's month is off by one`,
    from: `two(at.getMonth() + 1)`,
    to: `two(at.getMonth())`,
  },
  {
    file: 'src/clock.ts',
    name: `the clock reads UTC, not local time`,
    from: `two(at.getHours())`,
    to: `two(at.getUTCHours())`,
  },
  {
    file: 'src/clock.ts',
    name: `the clock has no short form`,
    from: ' ${time}`, time];',
    to: ' ${time}`];',
  },
  {
    file: VIEW_LINE,
    name: `the clock takes its narrowest form first`,
    from: `const clock = (view.clock ?? []).find(`,
    to: `const clock = [...(view.clock ?? [])].reverse().find(`,
  },
  {
    file: SPOOL,
    name: `the sweep follows a linked panes root`,
    from: `    if (!lstatSync(panes).isDirectory()) return;`,
    to: `    if (false) return;`,
  },
  {
    file: TTY,
    name: `the notice gives no age`,
    from: `text: \`hooks failed to record \${ago} ago: a BLOCKED`,
    to: `text: \`hooks failed to record: a BLOCKED`,
  },
  {
    file: TTY,
    name: `a machine-wide marker at the view's start is hidden`,
    from: `failures.machine >= this.surround.openedAt ? failures.machine : undefined;`,
    to: `failures.machine > this.surround.openedAt ? failures.machine : undefined;`,
  },
  {
    file: TTY,
    name: `the notice ages by the transcript clock`,
    from: `notices: this.notices(now, wallMs), turn:`,
    to: `notices: this.notices(now), turn:`,
  },
  {
    file: FOLD,
    name: `a severity outside the contract is kept`,
    from: `severity: maybeOneOf(item, 'severity', SEVERITIES)`,
    to: `severity: item['severity'] as Severity`,
  },
  {
    file: FOLD,
    name: `a count may be negative`,
    from: `!Number.isSafeInteger(value) || value < 0)`,
    to: `!Number.isSafeInteger(value))`,
  },
  {
    file: FOLD,
    name: `a count may be fractional`,
    from: `!Number.isSafeInteger(value) || value < 0)`,
    to: `!Number.isFinite(value) || value < 0)`,
  },
  {
    file: INSTALL,
    name: `a write that takes no bytes is looped on`,
    from: `      if (took <= 0) throw new Error('a write took no bytes'); // Looping on it would never end.\n`,
    to: ``,
  },
  {
    file: INSTALL,
    name: `a close failure replaces the first`,
    from: `    failure ??= { error }; // A close can be where a full disk first says so.`,
    to: `    failure = { error };`,
  },
  // P-c2a1: the open pane's header as q8d H (recorder spec §6.3-§6.5; d1-d7's controls, and the rows H builds).
  { file: OPEN_PANE, name: `the harness name drawn when it equals the title (d1)`, from: `const named = header.name !== header.title;`, to: `const named = true;` },
  { file: OPEN_PANE, name: `H_FLOOR set to 30 (d1)`, from: `export const H_FLOOR = TITLE_MIN + cells(ORDINAL_AT_FLOOR) + GAP.length + DURATION_CELLS + GAP.length + STATE_RESERVE;`, to: `export const H_FLOOR = 30;` },
  { file: OPEN_PANE, name: `spans left unshifted beside the sprite (d1)`, from: "else lines.push(join([head, ' '.repeat(Math.max(0, at - cells(head.text))), line], ''));", to: "else lines.push({ text: join([head, ' '.repeat(Math.max(0, at - cells(head.text))), line], '').text, spans: typeof line === 'string' ? [] : line.spans });" },
  { file: OPEN_PANE, name: `row 1's cuts decided on the current elapsed width (d2)`, from: `const left = width - GAP.length - DURATION_CELLS - GAP.length - STATE_RESERVE;`, to: `const left = width - GAP.length - cells(elapsed(surface)) - GAP.length - STATE_RESERVE;` },
  { file: OPEN_PANE, name: `the state cell cut before the title (d7)`, from: `const status = stateCell(header);`, to: `const status = fit(stateCell(header), 5);` },
  {
    file: OPEN_PANE,
    name: `a fit that reads a label's width (d6)`,
    from: `          counts.line,`,
    to: `          ...(cells(caption(tree, look, counters)) > 8 ? [caption(tree, look, counters)] : []),
          counts.line,`,
  },
  { file: OPEN_PANE, name: `a fit that reads the title's width (d6)`, from: `const floor = Math.min(cells(header.title), TITLE_MIN);`, to: `const floor = cells(header.title);` },
  {
    file: OPEN_PANE,
    name: `a fit that reads the legend's width (d2)`,
    from: `const barBeside = meter !== undefined && meter.available && width >= BAR_BESIDE;`,
    to: `const barBeside = meter !== undefined && meter.available && width >= cells(meterHead(meter, width)) + 64 + cells(meter.segments.filter((s) => s.value > 0).map(legendPart).join(GAP));`,
  },
  { file: OPEN_PANE, name: `a themed word past the reserve is kept (d7)`, from: `const shown = cells(own) <= room ? own : \`\${glyph} \${specWord(signal, stop).toUpperCase()}\`;`, to: `const shown = own;` },
  {
    file: OPEN_PANE,
    name: `an age past the state reserve is kept`,
    from: `  return cells(aged) <= room ? aged : shown;`,
    to: `  return aged;`,
    equivalent: `Only \`blocked\`, \`long_tool\` and \`stalled\` carry an age, and all three draw spec words (\`STATE\` gives them one, which wins over a theme's): \`⏸ BLOCKED 1000h\` and \`◌ STALLED 1000h\` are 15 cells, under the 19-cell reserve \`■ SESSION ENDED 23h\` sets. The card's room is never under that reserve (\`CARD_FLOOR\`), so it holds there too. Kept as §6.5's rule for a state that gains an age and a narrower spec word later.`,
  },
  { file: REGIONS, name: `the error kind quoted as an epigraph (D107)`, from: `return failed ? plain(header.lead) : marked(\`"\${header.lead}"\`, 'muted');`, to: `return marked(\`"\${header.lead}"\`, 'muted');` },
  { file: REGIONS, name: `the epigraph loses its quotes`, from: `return failed ? plain(header.lead) : marked(\`"\${header.lead}"\`, 'muted');`, to: `return failed ? plain(header.lead) : marked(header.lead, 'muted');` },
  { file: OPEN_PANE, name: `a done pane keeps its action row (d1)`, from: `...(live ? [doing(counters, width)] : []),`, to: `doing(counters, width),` },
  { file: OPEN_PANE, name: `a tally too wide is cut, not blank (D128)`, from: `cells(tallyText(counters.tally).text) <= width ? tallyText(counters.tally) : '',`, to: `tallyText(counters.tally),` },
  { file: OPEN_PANE, name: `a default caption is cut like a theme's`, from: `text !== null && text !== label && at > TITLE_MIN ? at : 0`, to: `text !== null && at > TITLE_MIN ? at : 0` },
  // Retired 2026-12-17: `the glyph leaves its corner (D192)`. The corner glyph beside the sprite is gone: since U20a-2 the sprite stands where it was (D328), and the glyph draws only in rows, tiles and the text header, held by `P-d2a, P-d2c` (now on `regions.ts`).
  { file: OPEN_PANE, name: `counters removed from BESIDE at focus (d5)`, from: `focus: ['token_meter', 'counters'],`, to: `focus: ['token_meter'],` },
  { file: OPEN_PANE, name: `the widest ordinal not reserved`, from: `surface.ordinal === undefined || surface.ordinal === 0 ? 0 : surface.ordinal + 1`, to: `0` },
  { file: WAVE, name: `the open pane ends a stall at its last event (d3)`, from: `const silent = grid && signals.active.includes('stalled') && open === null;`, to: `const silent = signals.active.includes('stalled') && open === null;` },
  {
    file: FRAME,
    name: `a life from the first tool call (d3)`,
    from: `return own === null ? null : { start: own.start,`,
    to: `return own === null ? null : { start: view.recorder === null ? own.start : Math.min(...view.recorder.trace.buckets.filter(([, b]) => Object.values(b.starts).some((n) => n > 0)).map(([k]) => k * 1000 * 2 ** view.recorder!.trace.level)),`,
  },
  { file: WAVE, name: `a life with no 6-hour cap (d3)`, from: `return { start: life.born_t, end: silent || quiet >= LIVE_CAP_MS ? (life.last_t as number) : null };`, to: `return { start: life.born_t, end: silent ? (life.last_t as number) : null };` },
  { file: CELLS, name: `a duration's minute reads as seconds`, from: `  if (s < 60) return \`\${s}s\`;`, to: `  if (s <= 60) return \`\${s}s\`;` },
  { file: CELLS, name: `a duration's seconds lose their pad`, from: `\${Math.floor(s / 60)}m \${pad2(s % 60)}s`, to: `\${Math.floor(s / 60)}m \${s % 60}s` },
  { file: CELLS, name: `999 days drawn as days`, from: `return days >= 999 ? '999d+'`, to: `return days > 999 ? '999d+'` },
  { file: REGIONS, name: `the elapsed time pushes the state cell into a cut`, from: `const clock = elapsed === '' || cells(elapsed) + GAP.length + cells(status) > width ? '' : \`\${elapsed}\${GAP}\`;`, to: `const clock = elapsed === '' ? '' : \`\${elapsed}\${GAP}\`;` },
  {
    file: FRAME,
    name: `the open band keeps its own span, not the life (d3)`,
    from: `if (open) return { tree, band, span: life, life };`,
    to: `if (open) return { tree, band, span: { start: band.born, end: band.stop ?? now, live: band.stop === null, held: band.stop === null }, life };`,
  },
  { file: FRAME, name: `grid focus members get no life (d3)`, from: `const life = placement.tier === H_TIER ? lifeSpan(placement.id, !open) : null;`, to: `const life = open ? lifeSpan(placement.id, false) : null;` },
  { file: FRAME, name: `frame reserves no ordinal`, from: `const ordinal = Math.max(0, ...[...numbers.values()].map((n) => (n === null ? 0 : cells(\`#\${n}\`))));`, to: `const ordinal = 0;` },
  { file: OPEN_PANE, name: `the beside regions drawn again under the band (d5)`, from: `(open.beside.has(kind) ? undefined :`, to: `(false ? undefined :` },
  // P-c2a2: under the band (recorder spec §6.6), the axis and the size (§6.9), D230, d13(b).
  { file: REGIONS, name: `the prefix omitted for a handback (d9)`, from: "return `(${source === null ? SOURCE_UNKNOWN : SOURCE_WORDS[source]}) ${said}`;", to: "return source === 'handback' ? said : `(${source === null ? SOURCE_UNKNOWN : SOURCE_WORDS[source]}) ${said}`;" },
  { file: REGIONS, name: `a verdict with no source draws no prefix (d9)`, from: "return `(${source === null ? SOURCE_UNKNOWN : SOURCE_WORDS[source]}) ${said}`;", to: "return source === null ? said : `(${SOURCE_WORDS[source]}) ${said}`;" },
  { file: REGIONS, name: `the ledger keeps its count under the band (d9)`, from: `const head = countedThere ? whole(key, width) :`, to: `const head = false ? whole(key, width) :` },
  { file: OPEN_PANE, name: `the closing between the rule and the body (d9)`, from: `return [reportRule(report, cap, width), ...lines, ...closing];`, to: `return [reportRule(report, cap, width), ...closing, ...lines];` },
  { file: OPEN_PANE, name: `the rule drops its store before its label (d9)`, from: `rule(null, [report.size, store, id]), rule(null, [report.size, id])`, to: `rule(cap, [report.size, id]), rule(null, [report.size, id])` },
  { file: OPEN_PANE, name: `the rule drops its id last but one (d9, D183 (7))`, from: `rule(null, [report.size, id]), rule(null, [id])];`, to: `rule(null, [report.size, id]), rule(null, [report.size])];` },
  { file: OPEN_PANE, name: `the stalled tail under the states line, not in its place (d9, D100)`, from: `const middle = !ready && body.length > 0 ? body : states.text === '' ? [] : [states];`, to: `const middle = [...(states.text === '' ? [] : [states]), ...body];` },
  { file: OPEN_PANE, name: `a live report not ready says nothing (d9)`, from: `ready ? COUNT_WORDS.ready : COUNT_WORDS.pending]`, to: `ready ? COUNT_WORDS.ready : '—']` },
  { file: OPEN_PANE, name: `done read off the state cell, not the stop (d9)`, from: `if (header.status.stop === null) {`, to: `if (header.status.signal !== 'done') {` },
  { file: OPEN_PANE, name: `the verdict after the findings (d9)`, from: `return [...(verdict === null ? [] : [verdict]), ...(found === undefined ? [] : findingsLines(found, cap(found), width)),`, to: `return [...(found === undefined ? [] : findingsLines(found, cap(found), width)), ...(verdict === null ? [] : [verdict]),` },
  { file: OPEN_PANE, name: `the ledger draws its count under the counts row's (d9)`, from: `ledgerLines(ledger, cap(ledger), width, open.filesCounted)`, to: `ledgerLines(ledger, cap(ledger), width)` },
  { file: LAYOUT, name: `the report node drops its source (d9)`, from: `    source: r?.source ?? null,
    size: size(`, to: `    source: null,
    size: size(` },
  { file: LAYOUT, name: `the report's size as raw bytes (d11)`, from: `size: size(r?.bytes ?? null),`, to: "size: `${r?.bytes ?? 0} B`," },
  { file: LAYOUT, name: `a report size on a 1,024 base (d11)`, from: `  if (bytes === null) return '—';\n  const text = count(bytes);`, to: "  if (bytes === null) return '—';\n  if (bytes < 1024) return `${bytes} B`;\n  const text = count(bytes);" },
  { file: LAYOUT, name: `no byte count drawn as 0 B (d11)`, from: `  if (bytes === null) return '—';`, to: `  if (bytes === null) return '0 B';` },
  { file: LAYOUT, name: `a megabyte drawn as a bare count (d11)`, from: `unit === 'k' || unit === 'M' ?`, to: `unit === 'k' ?` },
  { file: FOLD, name: `the fact drops the report's source (d9)`, from: `source: SOURCES.find((source) => source === data['source']) ?? null,`, to: `source: null,` },
  { file: FOLD, name: `a source not ours kept as given (d9)`, from: `source: SOURCES.find((source) => source === data['source']) ?? null,`, to: `source: (data['source'] as Source | undefined) ?? null,` },
  { file: BODY, name: `a source asked for falls back to another's text (d9)`, from: `const chosen = source ?? SOURCES.find(`, to: `const chosen = (source !== undefined && found[source] !== undefined ? source : undefined) ?? SOURCES.find(` },
  { file: BODY, name: `a missing source reads as a changed shape (d9)`, from: `reason: source === undefined ? 'changed_shape' : 'source not found'`, to: `reason: 'changed_shape'` },
  { file: TTY, name: `the body read ignores the fact's source (d9)`, from: `viewOf(readBody(path, asked), stopped, asked)`, to: `viewOf(readBody(path), stopped, asked)` },
  { file: TTY, name: `the body's label from the read, not the fact (d9)`, from: `viewOf(readBody(path, asked), stopped, asked)`, to: `viewOf(readBody(path, asked), stopped)` },
  { file: RECORDER, name: `STEPS without 120 s (d10)`, from: `[10, 30, 60, 120, 300,`, to: `[10, 30, 60, 300,` },
  { file: RECORDER, name: `no end label once the span has ended (d10, d3)`, from: `const last = live ? 'now' : ended ? duration(e - s) : '';`, to: `const last = live ? 'now' : '';` },
  { file: RECORDER, name: `the card's axis carries the end label (d10)`, from: `axis: axisOf(strip, n, m, at), key: parts`, to: `axis: axisOf(strip, n, m, at, true), key: parts` },
  { file: RECORDER, name: `the end label at the axis's last cell, not the span's (d10)`, from: `const nowAt = last === '' ? n + 1 : Math.max(0, m - cells(last));`, to: `const nowAt = last === '' ? n + 1 : live ? Math.max(0, m - 3) : n - cells(last);` },
  { file: NORMALIZE, name: `normalize without the collapse (d13(c), D230)`, from: `const collapse = (text: string) => text.replace(/\\s+/gu, ' ');`, to: `const collapse = (text: string) => text;` },
  { file: NORMALIZE, name: `the task collapsed after it is cleaned (d13(c))`, from: `clean(collapse(summary), 200)`, to: `collapse(clean(summary, 200))` },
  { file: OPEN_PANE, name: `the meter's bar under the band while it is beside (d1)`, from: `(open.barBeside ? [] : meterLines(meter, cap(meter), width).slice(1))`, to: `meterLines(meter, cap(meter), width).slice(1)` },
  { file: THEMES, name: `a fence problem skips the theme (D233)`, from: `const broken = problems.find(({ rule }) => rule !== 'fence');`, to: `const [broken] = problems;` },
  { file: THEMES, name: `a dropped field still draws (d8 fallback)`, from: `cleanAll(without(value, dropped.map(({ at }) => at)))`, to: `cleanAll(value)` },
  { file: THEMES, name: `dropped fields are never noticed (d8)`, from: `    ...droppedNotices(loads.flatMap((l) => l.dropped)),
`, to: `` },
  { file: THEMES, name: `several dropped fields are each listed`, from: `  if (dropped.length > 1) return [{ kind: 'dropped', text: \`\${dropped.length} theme fields dropped\` }];
`, to: `` },
  { file: THEMES, name: `the notice names the pointer raw`, from: `\${one.at.slice(1).replaceAll('/', '.')}`, to: `\${one.at}` },
  { file: THEMES, name: `a dropped field is a fault notice`, from: `return [{ kind: 'dropped', text: \`theme field dropped:`, to: `return [{ kind: 'theme', text: \`theme field dropped:` },
  { file: VIEW_LINE, name: `a dropped field takes a fault's turn`, from: `const INFO: readonly string[] = ['hooks', 'guess', 'dropped', 'overridden'];`, to: `const INFO: readonly string[] = ['hooks', 'guess', 'overridden'];` },
  { file: CHECK, name: `validate hides a dropped field (D233)`, from: `    for (const problem of checked.dropped) lines.push(\`  fence: \${clean(problem.at, NAME_CAP)} \${clean(problem.detail)}\`);
`, to: `` },
  { file: CHECK, name: `a dropped field's place prints raw`, from: `lines.push(\`  fence: \${clean(problem.at, NAME_CAP)}`, to: `lines.push(\`  fence: \${problem.at}`, equivalent: `a fence problem's pointer is always a key of \`FENCED\` (validate.ts), a constant of the package and never the file's own text, so cleaning it changes nothing; the matched entry, which is the file's, is in \`detail\` and stays cleaned` },
  { file: INIT, name: `init writes a digit glyph (D231)`, from: `glyph: /[a-z]/.exec(name)?.[0] ?? STARTER_GLYPH,`, to: `glyph: name.charAt(0),` },
  { file: INIT, name: `a letterless name's glyph is not the pane's own`, from: `export const STARTER_GLYPH = 'o';`, to: `export const STARTER_GLYPH = '*';` },
  // P-c2b: the card (recorder spec §6.8, d5's card half, d12, D228; Alex 2026-11-23 on the error kind and the tally).
  { file: OPEN_PANE, name: `findings removed from BESIDE at card (d5)`, from: `card: ['token_meter', 'findings'],`, to: `card: ['token_meter'],` },
  { file: OPEN_PANE, name: `the card's verdict read from where a report node keeps it (d12 control)`, from: `const verdict = found === undefined ? null : sourced(found.verdict, found.source);`, to: `const verdict = found === undefined ? null : sourced((found as unknown as { readonly verdict_summary?: unknown }).verdict_summary, found.source);` },
  { file: OPEN_PANE, name: `the card's state cell keeps the open pane's reserve (d12 fallback)`, from: `const status = stateCell(header, room);`, to: `const status = stateCell(header);` },
  { file: OPEN_PANE, name: `the second row is not cut with … (d12)`, from: `return rows.length <= 2 ? rows : [rows[0] as string, fit(rows.slice(1).join(' '), width)];`, to: `return rows.slice(0, 2);` },
  { file: OPEN_PANE, name: `a one-row task gives up its second row (d12)`, from: `    task[1] ?? '',
`, to: `` },
  { file: OPEN_PANE, name: `severities that share a mark are drawn apart`, from: `marks.set(glyph, (marks.get(glyph) ?? 0) + count);`, to: `marks.set(glyph, count);` },
  { file: OPEN_PANE, name: `the most severe mark drops first`, from: `join(tally.slice(0, n), ' ')`, to: `join(tally.slice(tally.length - n), ' ')` },
  { file: OPEN_PANE, name: `the card's findings count clips`, from: `return cells(found.brief) <= width ? found.brief : '';`, to: `return fit(found.brief, width);` },
  { file: OPEN_PANE, name: `an error kind drawn on a pane that is not in error`, from: `const failed = header.status.signal === 'error' ? header.status.error_kind : null;`, to: `const failed = header.status.error_kind;` },
  { file: OPEN_PANE, name: `the error kind outranks the verdict`, from: `if (verdict !== null) return twoRows(verdict, width);`, to: `if (verdict !== null && header.status.signal !== 'error') return twoRows(verdict, width);` },
  { file: OPEN_PANE, name: `no action draws \`› —\`, not \`—\``, from: `return [counters.latest === null && counters.open_block === null ? '—' : doing(counters, width)];`, to: `return [doing(counters, width)];` },
  { file: OPEN_PANE, name: `the card has no floor`, from: `  if (width < CARD_FLOOR) return null;
`, to: `` },
  { file: OPEN_PANE, name: `CARD_FLOOR under the state reserve`, from: `export const CARD_FLOOR = COLUMN_AT + STATE_RESERVE;`, to: `export const CARD_FLOOR = COLUMN_AT + STATE_RESERVE - 4;` },
  { file: OPEN_PANE, name: `the card's tally clips (D128)`, from: `lines.push(cells(tally.text) <= width ? tally : '');`, to: `lines.push(fitLine(tally, width));` },
  // P-d2c: the card in colour (recorder spec §7.6, e9's card rows; each a control for test/reach.test.ts).
  { file: OPEN_PANE, name: `P-d2c: the card's title and #N drawn in ink (e9)`, from: `    who({ ...header, glyph: null }, room),`, to: `    who({ ...header, glyph: null }, room).text,` },
  { file: OPEN_PANE, name: `P-d2c: the card's \`cache\` drawn in ink (e9, D253)`, from: `join([marked('cache', 'muted'), meter.cache.text], ' ')`, to: `join(['cache', meter.cache.text], ' ')` },
  { file: OPEN_PANE, name: `P-d2c: the card's finding marks drawn in ink (e9, D245)`, from: `join([marked(glyph, 'accent'), \`\${count}\${found.cut ? '+' : ''}\`], '')`, to: `join([glyph, \`\${count}\${found.cut ? '+' : ''}\`], '')` },
  { file: OPEN_PANE, name: `P-d2c: the card's findings brief in the accent (e9 control: data is ink)`, from: `const line = join([found.brief, join(tally.slice(0, n), ' ')]);`, to: `const line = join([marked(found.brief, 'accent'), join(tally.slice(0, n), ' ')]);` },
  { file: OPEN_PANE, name: `P-d2c: the card's tally drawn without its roles (e9)`, from: `lines.push(cells(tally.text) <= width ? tally : '');`, to: `lines.push(cells(tally.text) <= width ? tally.text : '');` },
  { file: OPEN_PANE, name: `P-d2c: the card's action mark drawn in ink (e9, D245)`, from: `? '—' : doing(counters, width)];`, to: `? '—' : doing(counters, width).text];` },
  // Review run #32: each survived the suite before card.test.ts's e9 (card) cases (test-architect, code-auditor).
  { file: OPEN_PANE, name: `P-d2c: the card's error kind in the accent (e9, D258)`, from: `if (failed !== null) return twoRows(failed, width);`, to: `if (failed !== null) return twoRows(failed, width).map((row) => marked(row, 'accent'));` },
  { file: OPEN_PANE, name: `P-d2c: the card's \`—\` of no action in the accent (e9)`, from: `return [counters.latest === null && counters.open_block === null ? '—' : doing(counters, width)];`, to: `return [counters.latest === null && counters.open_block === null ? marked('—', 'accent') : doing(counters, width)];` },
  { file: OPEN_PANE, name: `P-d2c: a floor's \`+\` in the accent (e9)`, from: `join([marked(glyph, 'accent'), \`\${count}\${found.cut ? '+' : ''}\`], '')`, to: `join([marked(glyph, 'accent'), \`\${count}\`, found.cut ? marked('+', 'accent') : ''], '')` },
  { file: OPEN_PANE, name: `P-d2c: a cut findings row loses its marks' roles (e9)`, from: `const line = join([found.brief, join(tally.slice(0, n), ' ')]);`, to: `const line = join([found.brief, n < tally.length ? tally.slice(0, n).map((t) => t.text).join(' ') : join(tally.slice(0, n), ' ')]);` },
  { file: OPEN_PANE, name: `P-d2c: the brief alone in the accent (e9)`, from: `return cells(found.brief) <= width ? found.brief : '';`, to: `return cells(found.brief) <= width ? marked(found.brief, 'accent') : '';` },
  { file: OPEN_PANE, name: `P-d2c: the task's second row in the accent (e9, D244)`, from: `    task[1] ?? '',
`, to: `    marked(task[1] ?? '', 'accent'),
` },
  { file: OPEN_PANE, name: `P-d2c: the verdict's second row muted (e9)`, from: `if (verdict !== null) return twoRows(verdict, width);`, to: `if (verdict !== null) return twoRows(verdict, width).map((row, n) => (n === 1 ? marked(row, 'muted') : row));` },
  { file: REGIONS, name: `P-d2c: a title with no ordinal drawn in ink (e9)`, from: `if (number === '' || limit - cells(number) < 1) return fitLine(name, limit);`, to: `if (number === '' || limit - cells(number) < 1) return fitLine(name.text, limit);` },
  { file: REGIONS, name: `P-d2c: the action's narrow form drops the mark's accent (e9)`, from: `return cells(\`\${mark}\${tail}\`) <= width ? join([drawn, tail], '') : drawn;`, to: `return cells(\`\${mark}\${tail}\`) <= width ? join([mark, tail], '') : drawn;` },
  { file: OPEN_PANE, name: `P-d2c: the card's verdict in the accent (e9 control: the verdict is ink)`, from: `if (verdict !== null) return twoRows(verdict, width);`, to: `if (verdict !== null) return twoRows(verdict, width).map((row) => marked(row, 'accent'));` },
  { file: PAINT, name: `the card drawn as the stacked form`, from: `const card = tree.tier === CARD_TIER && header.mode === 'full'`, to: `const card = tree.tier === 'none' && header.mode === 'full'` },
  { file: PAINT, name: `a short card cuts the sprite's rows`, from: `    headed = card.headed;
`, to: `` },
  { file: PAINT, name: `a short card cuts its outcome`, from: `    action = card.action;
`, to: `` },
  { file: LAYOUT, name: `the findings node carries no verdict (D228)`, from: `verdict: typeof r?.verdict_summary === 'string' && r.verdict_summary !== '' ? r.verdict_summary : null,`, to: `verdict: null,` },
  { file: LAYOUT, name: `the findings node drops the verdict's source (D228)`, from: `    source: r?.source ?? null,
  };`, to: `    source: null,
  };` },
  // d15 (Alex 2026-11-23): a stall carries its quiet time, so the time's drop at the 6-hour cap says why.
  { file: LAYOUT, name: `a stall draws no quiet time (d15)`, from: `signal === 'long_tool' || signal === 'stalled' ? age(status.quiet_s)`, to: `signal === 'long_tool' ? age(status.quiet_s)` },
  // P-f1: the trace (recorder spec §3.9, D276, D279, D280; h1-h4, h6, h7). Each names the check that kills it.
  { file: SPREAD, name: `P-f1: float shares (h1)`, from: `let share = Math.floor(part / length);`, to: `let share = part / length;` },
  { file: SPREAD, name: `P-f1: no 900 s cap (h1)`, from: `length > SPREAD_CAP_MS || `, to: `` },
  { file: SPREAD, name: `P-f1: no 2^53 cap on the product (h1)`, from: ` || tokens * length >= 2 ** 53`, to: `` },
  { file: SPREAD, name: `P-f1: ties go to the later key (h1)`, from: `|| a - b);`, to: `|| b - a);` },
  { file: FOLD, name: `P-f1: spend drawn at the message's last line, not over it (h2)`, from: `return from === undefined ? [to, to] : [Math.min(from, to), to];`, to: `return [to, to];` },
  { file: FOLD, name: `P-f1: to_ms not raised to t_ms (h7)`, from: `const to = Math.max(given, t);`, to: `const to = given;` },
  { file: FOLD, name: `P-f1: the clamp's order reversed (h7)`, from: `  const to = Math.max(given, t);
  return from === undefined ? [to, to] : [Math.min(from, to), to];`, to: `  const to = Math.max(given, t);
  return from === undefined ? [to, to] : [Math.min(from, given), to];` },
  {
    file: FOLD,
    name: `P-f1: from_ms not lowered to to_ms`,
    from: `return from === undefined ? [to, to] : [Math.min(from, to), to];`,
    to: `return from === undefined ? [to, to] : [from, to];`,
    equivalent: `spread() draws a span with from > to as a point at to, which is what the clamp makes of it; the clamp stays because the spec states the rule on the event, not on spread()'s arguments`,
  },
  { file: FOLD, name: `P-f1: to_ms alone drawn at t_ms (h7)`, from: `return from === undefined ? [to, to] :`, to: `return from === undefined ? [t, t] :` },
  { file: FOLD, name: `P-f1: from_ms alone spread to t_ms (h7)`, from: `if (given === undefined) return [t, t];`, to: `if (given === undefined) return from === undefined ? [t, t] : [Math.min(from, t), t];` },
  { file: FOLD, name: `P-f1: a time that is not whole is read as one (h7)`, from: `if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error(\`\${key}: not a time\`);`, to: `if (typeof value !== 'number') throw new Error(\`\${key}: not a time\`);` },
  { file: NORMALIZE, name: `P-f1: the start not pinned, so a result inside the message moves it (h6)`, from: `const data = { ...gain, accuracy, ...spanOf(state.starts.get(id), to),`, to: `const data = { ...gain, accuracy, ...spanOf(state.user_t, to),` },
  { file: NORMALIZE, name: `P-f1: the start taken at the message's first line (h6, h2)`, from: `starts: state.starts.set(id, state.user_t) };`, to: `starts: state.starts.set(id, lineTime(line)) };` },
  { file: NORMALIZE, name: `P-f1: a cut start given from_ms 0 (h6)`, from: `return start === null || start === undefined ? { to_ms: to } :`, to: `return start === null || start === undefined ? { from_ms: 0, to_ms: to } :` },
  { file: NORMALIZE, name: `P-f1: the message's last stamp dropped (h4, h6)`, from: `const tokens = tokenEvent(line, agent, t, pinned(line, state), record.message_last_ms);`, to: `const tokens = tokenEvent(line, agent, t, pinned(line, state), undefined);` },
  { file: NORMALIZE, name: `P-f1: the newest user stamp, not the largest (h6)`, from: `state.user_t !== null && state.user_t >= t ? state`, to: `state.user_t === t ? state` },
  { file: INGEST, name: `P-f1: no holdback (h4)`, from: `let cut = read.more ? lastMessageStart(lines) : lines.length;`, to: `let cut = lines.length;` },
  { file: INGEST, name: `P-f1: a restart keeps what is held (h4)`, from: `        agent.held = []; // And so are the held ones.
`, to: `` },
  { file: INGEST, name: `P-f1: a read with no bytes passes on what is held (h4)`, from: `if (read.bytes === 0 && (read.more || read.refusal !== undefined)) return;`, to: `if (read.bytes === 0 && read.refusal !== undefined) return;
    if (read.bytes === 0) {
      for (const record of marked(agent.held)) records.push(record);
      agent.held = [];
      return;
    }` },
  { file: INGEST, name: `P-f1: a refused read passes on what is held (h4)`, from: `(read.more || read.refusal !== undefined)`, to: `read.more` },
  { file: INGEST, name: `P-f1: no cap on what is held (h4)`, from: `    if (cut < lines.length && lines.slice(cut).reduce((sum, held) => sum + held.bytes, 0) > READ_BUDGET) cut = lines.length;
`, to: `` },
  { file: INGEST, name: `P-f1: held from the last assistant line, not its message's first (h4)`, from: `    if (other === id) first = k;
    else if (other !== undefined) break;`, to: `    break;` },
  { file: LINES, name: `P-f1: a message marked with its first stamp, not its last (h4)`, from: `    if (id !== undefined) last.set(id, lineTime(record.line));`, to: `    if (id !== undefined && !last.has(id)) last.set(id, lineTime(record.line));` },
  // Review run #34's follow-ups (security F1; the negative spend).
  { file: FOLD, name: `P-f1: held writes kept to the batch's end (run #34 F1, the 256 MB heap test)`, from: `if (list.length >= HELD_WRITES) {`, to: `if (false) {` },
  { file: FOLD, name: `P-f1: a run of held writes applied and then lost (run #34 F1)`, from: `          instances.set(id, { ...folded, trace: written(folded.trace, list) });
`, to: `` },
  { file: SPREAD, name: `P-f1: a negative spend written (run #34)`, from: `  if (!Number.isSafeInteger(tokens) || tokens <= 0) return [];`, to: `  if (!Number.isSafeInteger(tokens) || tokens === 0) return [];` },
  { file: SPREAD, name: `P-f1: a spend that is not a whole number written`, from: `  if (!Number.isSafeInteger(tokens) || tokens <= 0) return [];`, to: `  if (tokens <= 0) return [];` },
  // The paint writes over the last frame and erases nothing (Alex 2026-11-30 last column; 2026-12-21 tmux without `sync`).
  { file: TTY, name: `rows are erased before they are drawn, a blank row between the erase and the text`, from: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\${SYNC_OFF}\`;`, to: `return \`\${SYNC_ON}\\u001b[H\${filled.map((row) => \`\\u001b[2K\${row}\`).join('\\r\\n')}\${SYNC_OFF}\`;` },
  { file: TTY, name: `each row erased after it is drawn, taking its last cell`, from: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\${SYNC_OFF}\`;`, to: `return \`\${SYNC_ON}\\u001b[H\${filled.map((row) => \`\${row}\\u001b[K\`).join('\\r\\n')}\${SYNC_OFF}\`;` },
  { file: TTY, name: `the screen erased after the last row, taking its last cell`, from: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\${SYNC_OFF}\`;`, to: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\\u001b[J\${SYNC_OFF}\`;` },
  { file: TTY, name: `a frame drawn outside a synchronized update`, from: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\${SYNC_OFF}\`;`, to: `return \`\\u001b[H\${filled.join('\\r\\n')}\`;` },
  { file: TTY, name: `a synchronized update never ended, so the terminal shows nothing new`, from: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\${SYNC_OFF}\`;`, to: `return \`\${SYNC_ON}\\u001b[H\${filled.join('\\r\\n')}\`;` },
  { file: TTY, name: `a short row isn't padded, so the last frame shows past its end`, from: `    if (short <= 0) return row;`, to: `    return row;` },
  { file: TTY, name: `a frame shorter than the screen isn't padded with blank rows`, from: `Math.max(rows.length, height)`, to: `rows.length` },
  { file: TTY, name: `a row's pad counts its SGR codes as cells`, from: `cells(row.replace(SGR_CODES, ''))`, to: `cells(row)` },
  { file: TTY, name: `a styled row's pad is drawn in its style`, from: `row.endsWith(RESET) || !row.includes('\\u001b') ? row : row + RESET`, to: `row` },
  // P-f2, the drawing (recorder spec §3.9, D277, D281; checks h5, h8).
  { file: PROJECT, name: `P-f2: the gate on born_t, so a hook alone has a band (h8)`, from: `if (life.line_t === null) return null;`, to: `if (life.born_t === null) return null;` },
  { file: FOLD, name: `P-f2: spend is not a transcript line (h8)`, from: `const line = type === 'agent_spawned' || type === 'token_delta' || type === 'tool_call'`, to: `const line = type === 'agent_spawned' || type === 'tool_call'` },
  { file: FOLD, name: `P-f2: a file is not a transcript line (h8)`, from: `type === 'tool_call' || type === 'file_touched';`, to: `type === 'tool_call';` },
  { file: FOLD, name: `P-f2: the latest line, not the first (h8)`, from: `line ? (life.line_t === null ? t : Math.min(life.line_t, t)) : life.line_t`, to: `line ? t : life.line_t` },
  { file: FOLD, name: `P-f2: a result opens no request (h5)`, from: `const user = type === 'agent_spawned' || (type === 'tool_call' && !callStart);`, to: `const user = type === 'agent_spawned';` },
  { file: FOLD, name: `P-f2: the prompt opens no request (h5)`, from: `const user = type === 'agent_spawned' || (type === 'tool_call' && !callStart);`, to: `const user = type === 'tool_call' && !callStart;` },
  { file: FOLD, name: `P-f2: spend answers at its own line, not its message's last (h5)`, from: `type === 'token_delta' ? spendSpan(data, t)[1] :`, to: `type === 'token_delta' ? t :` },
  { file: FOLD, name: `P-f2: spend answers at an unclamped to_ms (h5)`, from: `type === 'token_delta' ? spendSpan(data, t)[1] :`, to: `type === 'token_delta' ? (maybeTime(data, 'to_ms') ?? t) :` },
  { file: FOLD, name: `P-f2: a file answers nothing (h5)`, from: `callStart || type === 'file_touched' || type === 'agent_error' ? t : null`, to: `callStart || type === 'agent_error' ? t : null` },
  { file: FOLD, name: `P-f2: a call answers nothing (h5)`, from: `callStart || type === 'file_touched' || type === 'agent_error' ? t : null`, to: `type === 'file_touched' || type === 'agent_error' ? t : null` },
  { file: FOLD, name: `P-f2: the newest prompt by arrival, not the largest (h5's shuffles)`, from: `user_t: user ? high(life.user_t, t) : life.user_t,`, to: `user_t: user ? t : life.user_t,` },
  { file: FOLD, name: `P-f2: the newest answer by arrival, not the largest (h5's shuffles)`, from: `assistant_t: answeredAt === null ? life.assistant_t : high(life.assistant_t, answeredAt),`, to: `assistant_t: answeredAt === null ? life.assistant_t : answeredAt,` },
  { file: FOLD, name: `P-f2: one nullable fact, set by a prompt and cleared by an answer (h5's shuffles)`, from: `assistant_t: answeredAt === null ? life.assistant_t : high(life.assistant_t, answeredAt),`, to: `assistant_t: answeredAt === null ? (user ? null : life.assistant_t) : Number.MAX_SAFE_INTEGER,` },
  { file: PROJECT, name: `P-f2: writing with a call open (h5, the parallel windows)`, from: `signals.active.includes('working') && tools.open.size === 0 ? asked : null`, to: `signals.active.includes('working') ? asked : null` },
  { file: PROJECT, name: `P-f2: writing while the hand-back is open (h5)`, from: `signals.active.includes('working') && tools.open.size === 0 ? asked : null`, to: `signals.active.includes('working') && opens.length === 0 ? asked : null` },
  { file: PROJECT, name: `P-f2: writing whatever the signal (h5)`, from: `open && signals.active.includes('working') && tools.open.size === 0`, to: `open && tools.open.size === 0` },
  { file: PROJECT, name: `P-f2: writing while stalled (h5)`, from: `open && signals.active.includes('working') && tools.open.size === 0`, to: `open && !signals.active.includes('blocked') && !signals.active.includes('done') && tools.open.size === 0` },
  { file: PROJECT, name: `P-f2: a request open at an equal stamp (h5)`, from: `(answered === null || asked > answered)`, to: `(answered === null || asked >= answered)` },
  { file: RECORDER, name: `P-f2: ⋯ over spend (h5)`, from: `if (out[i] === ' ') out[i] = WRITING;`, to: `out[i] = WRITING;` },
  { file: RECORDER, name: `P-f2: ⋯ from the band's first cell (h5)`, from: `withWriting(spend, at(node.writing), m)`, to: `withWriting(spend, 0, m)` },
  { file: RECORDER, name: `P-f2: ⋯ stops a cell short of the end (h5)`, from: `for (let i = from; i < m; i += 1)`, to: `for (let i = from; i < m - 1; i += 1)` },
  { file: RECORDER, name: `P-f2: ⋯ with no meter (h5)`, from: `node.writing !== null && node.tokens ? withWriting`, to: `node.writing !== null ? withWriting` },
  { file: RECORDER, name: `P-f2: ⋯ writing left out of the key (h5)`, from: `  if (spendLane !== spend && drawn(spendLane, WRITING)) parts.push({ rank: 7, order: 0, glyph: WRITING, text: \`\${WRITING} writing\` });
`, to: `` },
  { file: RECORDER, name: `P-f2: ⋯ writing ranked with the open call (h5, D206)`, from: `parts.push({ rank: 7, order: 0, glyph: WRITING`, to: `parts.push({ rank: 4, order: 1, glyph: WRITING` },
  { file: RECORDER, name: `P-f2: ⋯ writing first in the key (h5)`, from: `const LANES: readonly Rank[] = [5, 4, 6, 2, 1, 3, 7];`, to: `const LANES: readonly Rank[] = [7, 5, 4, 6, 2, 1, 3];` },
  // Review run #35's follow-ups (code-auditor F1; the optimizer's and test-architect's).
  { file: FOLD, name: `P-f2: an API error answers nothing (run #35 F1)`, from: `callStart || type === 'file_touched' || type === 'agent_error' ? t : null`, to: `callStart || type === 'file_touched' ? t : null` },
  { file: RECORDER, name: `P-f2: ⋯ on the strips too (h5, bands only)`, from: `  if (node.mode === 'inline') return { lines: [cellsOf(tools)], top, key: parts };`, to: `  if (node.writing !== null && node.tokens) for (let i = at(node.writing); i < m; i += 1) if (spend[i] === ' ') spend[i] = WRITING;
  if (node.mode === 'inline') return { lines: [cellsOf(tools)], top, key: parts };` },
  // P-g: the model on the name line (recorder spec §3.10, D282-D285; checks i1-i6, test/model.test.ts).
  { file: NORMALIZE, name: `P-g: <synthetic> copied as a model (i1)`, from: `NAMES_A_MODEL.test(model) && model !== SYNTHETIC ?`, to: `NAMES_A_MODEL.test(model) ?` },
  { file: NORMALIZE, name: `P-g: a blank model copied (i1, run #36)`, from: `NAMES_A_MODEL.test(model) && model !== SYNTHETIC ?`, to: `model !== '' && model !== SYNTHETIC ?` },
  { file: FOLD, name: `P-g: fold takes an empty model (i2, run #36)`, from: `typeof named === 'string' && NAMES_A_MODEL.test(named) &&`, to: `typeof named === 'string' &&` },
  { file: FOLD, name: `P-g: fold takes a blank model (i2, run #36)`, from: `typeof named === 'string' && NAMES_A_MODEL.test(named) &&`, to: `typeof named === 'string' && named !== '' &&` },
  { file: NORMALIZE, name: `P-g: the model not cleaned (i1)`, from: `{ model: clean(model, 64) }`, to: `{ model }` },
  { file: NORMALIZE, name: `P-g: a bad model drops the event and its spend (i1)`, from: `  if (!moved) return { state: next, made: [] };
  const accuracy`, to: `  if (!moved || modelOf(message['model'])['model'] === undefined) return { state: next, made: [] };
  const accuracy` },
  { file: FOLD, name: `P-g: the first model seen wins (i2)`, from: `(model === null || t > model.t || (t === model.t && named > model.id))`, to: `model === null` },
  { file: FOLD, name: `P-g: a later arrival wins a tie (i2)`, from: `|| t > model.t ||`, to: `|| t >= model.t ||` },
  { file: FOLD, name: `P-g: a model-less token_delta writes null (i2)`, from: `model: newer ? { t, id: named } : model };`, to: `model: newer ? { t, id: named } : null };` },
  { file: FOLD, name: `P-g: a typed read of data.model, which skips the event (i2)`, from: `const named = data['model'];`, to: `const named = data['model'] === undefined ? undefined : text(data, 'model');` },
  { file: LAYOUT, name: `P-g: the short form without its date clause (i3)`, from: `(?:-\\d{8})?$/;`, to: `$/;` },
  { file: LAYOUT, name: `P-g: the short form without its ^ anchor (i3)`, from: `= /^claude-`, to: `= /claude-` },
  { file: LAYOUT, name: `P-g: the short form without its $ anchor (i3)`, from: `(?:-\\d{8})?$/;`, to: `(?:-\\d{8})?/;` },
  { file: LAYOUT, name: `P-g: HeaderNode.model copied raw from the view (i6)`, from: `model: typeof identity.model === 'string' ? shortModel(identity.model) : null,`, to: `model: identity.model,` },
  { file: LAYOUT, name: `a recorder region with a recorder view throws`, from: `if (recorder === null) throw new Error('a recorder region with no recorder view');`, to: `if (recorder !== null) throw new Error('a recorder region with no recorder view');` },
  { file: PROJECT, name: `P-g: identity.model left to a spawn record's spread (i6)`, from: `model: agent.model?.id ?? null }`, to: `model: agent.model?.id ?? (identity['model'] as string | undefined) ?? null }` },
  { file: OPEN_PANE, name: `P-g: the model dropped before the title is cut (i4)`, from: `>= Math.min(cells(header.title), TITLE_FLOOR);`, to: `>= cells(header.title);` },
  { file: OPEN_PANE, name: `P-g: the floor at 3 for the model (i4)`, from: `- cells(model.text) >= Math.min(cells(header.title), TITLE_FLOOR);`, to: `- cells(model.text) >= floor;` },
  { file: REGIONS, name: `P-g: the dot drawn in ink (i4)`, from: `marked(\` · \${header.model}\`, 'muted')`, to: `join([' · ', marked(header.model, 'muted')], '')` },
  { file: REGIONS, name: `P-g: headLines keeps the model whenever it keeps the version (i5)`, from: `const kept = reserved - cells(stamp.text) > TITLE_FLOOR ? stamp : version;`, to: `const kept = stamp;` },
  { file: REGIONS, name: `P-g: headLines tests the model against the live state cell (i5, run #36)`, from: `const kept = reserved - cells(stamp.text) > TITLE_FLOOR ? stamp : version;`, to: `const kept = room - cells(stamp.text) > TITLE_FLOOR ? stamp : version;` },
  { file: REGIONS, name: `P-g: headLines' model test ignores the clock's reserve (i5, run #36)`, from: `const reserved = width - (elapsed === '' ? 0 : DURATION_CELLS + GAP.length) - STATE_RESERVE - GAP.length;`, to: `const reserved = width - STATE_RESERVE - GAP.length;` },
  { file: PREVIEW, name: `P-g: the canned agents name no model (i6)`, from: `const MODEL = 'claude-opus-5-5';`, to: `const MODEL = undefined;` },
  { file: PREVIEW, name: `P-g: the canned agents carry no version (i6)`, from: `versions: new Map([['p_done', VERSION], ['p_work', VERSION]])`, to: `versions: new Map()` },
  // P-g2: the harness name stays on row 1 (recorder spec §3.11, D286; checks j1-j3). Seven mutants retired with the
  // code they broke: row 1a's three (its …, its ink, its reach into the state cell's columns) and P-g's four on the
  // name's beside-test (D285's fixed 8, its min-title form, its no-model form, moving only when the model fits).
  { file: OPEN_PANE, name: `P-g2: the name cut from the left (j1)`, from: `fitLine(marked(header.name, 'muted'), spare)`, to: `fitLine(marked(cells(header.name) > spare ? '…' + Array.from(header.name).slice(-(spare - 1)).join('') : header.name, 'muted'), spare)` },
  { file: OPEN_PANE, name: `P-g2: the name kept below NAME_MIN (j1)`, from: `named && spare >= Math.min(NAME_MIN, cells(header.name)) ?`, to: `named && spare >= 1 ?` },
  { file: OPEN_PANE, name: `P-g2: a short name dropped though it fits whole (j4, run #38)`, from: `named && spare >= Math.min(NAME_MIN, cells(header.name)) ?`, to: `named && spare >= NAME_MIN ?` },
  { file: OPEN_PANE, name: `P-g2: the name's room ignores the ordinal (j1, run #38)`, from: `const spare = left - ordinal - cells(header.title)`, to: `const spare = left - cells(header.title)` },
  { file: OPEN_PANE, name: `P-g2: the name's room ignores the gap (j1, run #38)`, from: `cells(header.title) - GAP.length - cells(version.text) - cells(model.text);`, to: `cells(header.title) - cells(version.text) - cells(model.text);` },
  { file: OPEN_PANE, name: `P-g2: the name's room ignores the model (j1, run #38)`, from: `- GAP.length - cells(version.text) - cells(model.text);
  const name =`, to: `- GAP.length - cells(version.text);
  const name =` },
  { file: OPEN_PANE, name: `P-g2: the title cut to 8 before the name (j1, the order)`, from: `const spare = left - ordinal - cells(header.title) - GAP.length`, to: `const spare = left - ordinal - Math.min(cells(header.title), TITLE_FLOOR) - GAP.length` },
  { file: OPEN_PANE, name: `P-g2: the name given its whole width, never cut (j3)`, from: `fitLine(marked(header.name, 'muted'), spare)`, to: `marked(header.name, 'muted')` },
  // Run #40 follow-up (D287, D291, spec 6.2): the end's anchor, the cap, the main thread's resume, the call times.
  { file: DERIVE, name: `an agent with no activity is anchored at no time, so an end before its birth stops it (D287)`, from: `const anchor = life.act_t ?? life.born_t;`, to: `const anchor = life.act_t;` },
  { file: FOLD, name: `Facts.ends has no cap (D287)`, from: `return made.length > MAX_ENDS ? made.slice(made.length - MAX_ENDS) : made;`, to: `return made;` },
  { file: FOLD, name: `Facts.ends keeps the earliest 64, not the latest (D287)`, from: `return made.length > MAX_ENDS ? made.slice(made.length - MAX_ENDS) : made;`, to: `return made.length > MAX_ENDS ? made.slice(0, MAX_ENDS) : made;` },
  { file: DERIVE, name: `the main thread's later work does not clear the session end (spec 6.2)`, from: `if (mainActive !== null && mainActive > ended.t) return null;`, to: `` },
  { file: DERIVE, name: `a main thread's work at the end clears it (spec 6.2)`, from: `if (mainActive !== null && mainActive > ended.t) return null;`, to: `if (mainActive !== null && mainActive >= ended.t) return null;` },
  { file: DERIVE, name: `a main call is no main activity (spec 6.2)`, from: `return [...ticks, ...calls.map((c) => c.t)].reduce`, to: `return [...ticks, ...calls.map(() => 0)].reduce` },
  { file: TTY, name: `the view line is given no main activity (spec 6.2)`, from: `mainActive: mainActivityAt(pipeline.mainThread), agentsUnfound`, to: `mainActive: null, agentsUnfound` },
  { file: INGEST, name: `an agent's call times survive its file restarting (D291)`, from: `        this.callStart.delete(agent.id);\n`, to: `` },
  { file: INGEST, name: `the main's call times survive its transcript restarting (D291)`, from: `    this.callStart.delete(null);\n`, to: `` },
  { file: INGEST, name: `an agent's answer reads the main thread's call times (D291)`, from: `(this.callStart.get(who)?.get(a.call) ?? a.t)`, to: `(this.callStart.get(null)?.get(a.call) ?? a.t)` },  // DA-0 (DB-48): the header's title is bold, its count is attention, and no pane cell changes.
  { file: COMPOSE, name: `DA-0: row 0 drops the header spans`, from: `put(canvas, marks, 0, 0, top, topSpans);`, to: `put(canvas, marks, 0, 0, top);` },
  { file: STYLE, name: `DA-0: bold leaks onto a grounded pane's cells`, from: `return fg === undefined ? {} : { fg, bg: palette.ground };`, to: `return fg === undefined ? {} : { fg, bg: palette.ground, bold: true };` },
  { file: STYLE, name: `DA-0: sgr drops bold`, from: `style.bold === true ? '1' : null`, to: `null` },
  // DA-2 (dashboard spec §7, D311, DB-31, DB-39, DB-59..DB-72): each control the spec's DA-2 row names, as a mutant.
  { file: TAIL, name: `DA-2: Tail.read reads whole chunks past its budget`, from: `Math.min(chunk.length, stat.size - this.offset, budget - bytes)`, to: `Math.min(chunk.length, stat.size - this.offset)` },
  { file: INGEST, name: `DA-2: the spool is read with the whole budget, before the transcript has been read`, from: `    const reads = this.spools.map((spool) => {
      const read = spool.read(left);`, to: `    const reads = this.spools.map((spool) => {
      const read = spool.read(budget);` },
  { file: INGEST, name: `DA-2: a cost-state needs a request before it`, from: `if (type === 'cost-state') this.endsPending += 1;`, to: `if (type === 'cost-state' && this.mainTicks.length > 0) this.endsPending += 1;` },
  { file: INGEST, name: `DA-2: an end is dated by the request before it`, from: `if (type === 'cost-state') this.endsPending += 1;`, to: `if (type === 'cost-state') { this.endsPending += 1; this.dateEnds(this.mainTicks[this.mainTicks.length - 1] ?? 0, records); }` },
  { file: INGEST, name: `DA-2: a following line's time need not be finite`, from: `(type === 'user' || type === 'assistant') && Number.isFinite(t)) this.dateEnds`, to: `(type === 'user' || type === 'assistant')) this.dateEnds` },
  { file: INGEST, name: `DA-2: any line the prefilter passes follows a cost-state (DB-65)`, from: `if (this.endsPending > 0 && follows && (type === 'user' || type === 'assistant') && Number.isFinite(t))`, to: `if (this.endsPending > 0 && Number.isFinite(t))` },
  { file: INGEST, name: `DA-2: a user or assistant line follows whatever it holds (DB-65)`, from: `this.watchSession(line, text, watched && !notified, records);`, to: `this.watchSession(line, text, watched, records);` },
  { file: INGEST, name: `DA-2: a pending end is never dated at the file's end`, from: `if (this.endsPending > 0 && !main.more && main.refusal === undefined) this.dateEnds(`, to: `if (false) this.dateEnds(` },
  { file: INGEST, name: `DA-2: a pending end is dated before the file's end`, from: `if (this.endsPending > 0 && !main.more && main.refusal === undefined) this.dateEnds(`, to: `if (this.endsPending > 0 && main.refusal === undefined) this.dateEnds(` },
  { file: INGEST, name: `DA-2: a restarted main transcript keeps its end`, from: `    this.transcriptEnded = null;\n`, to: `` },
  { file: INGEST, name: `DA-2: a restarted main transcript keeps a pending end`, from: `    this.endsPending = 0;\n    this.latestTitle`, to: `    this.latestTitle` },
  { file: INGEST, name: `DA-2: a spool restart drops the transcript end`, from: `      this.mainEnded = null;
      this.paneEnd = null;`, to: `      this.mainEnded = null;
      this.transcriptEnded = null;
      this.paneEnd = null;` },
  { file: INGEST, name: `DA-2: the main thread's end ignores the transcript`, from: `const ended = spool === null ? transcript : transcript === null ? spool : Math.max(spool, transcript);`, to: `const ended = spool;` },
  { file: INGEST, name: `DA-2: the earlier of the two ends stands`, from: `transcript === null ? spool : Math.max(spool, transcript);`, to: `transcript === null ? spool : Math.min(spool, transcript);` },
  { file: DERIVE, name: `DA-2: a main spool prompt is no activity (DB-39)`, from: `return prompt === null ? active : active === null ? prompt : Math.max(prompt, active);`, to: `return active;` },
  { file: DERIVE, name: `DA-2: an agent's spool prompt is no activity (DB-39)`, from: ` || [...blocks.values()].some((block) => block.t > ended.t),`, to: `,` },
  { file: INGEST, name: `DA-2: the first title wins`, from: `      this.latestTitle = title === '' ? undefined : title;`, to: `      this.latestTitle ??= title === '' ? undefined : title;` },
  { file: INGEST, name: `DA-2: a title is not cleaned`, from: `const title = clean(line['aiTitle'].trim(), TITLE_CAP);`, to: `const title = Array.from(line['aiTitle'].trim()).slice(0, TITLE_CAP).join('');` },
  { file: INGEST, name: `DA-2: a title has no cap`, from: `const title = clean(line['aiTitle'].trim(), TITLE_CAP);`, to: `const title = clean(line['aiTitle'].trim(), Infinity);` },
  { file: INGEST, name: `DA-2: a restarted main transcript keeps its title`, from: `    this.latestTitle = undefined;\n`, to: `` },
  { file: INGEST, name: `DA-2: the turn-end line never passes the filter`, from: ` || text.includes('"subtype":"turn_duration"')`, to: `` },
  { file: INGEST, name: `DA-2: the pending count is never read`, from: `this.turnEnd = { t, agentsPending: typeof count === 'number' && count > 0 };`, to: `this.turnEnd = { t, agentsPending: false };` },
  { file: INGEST, name: `DA-2: a turn-end line's time need not parse`, from: `line['subtype'] === 'turn_duration' && Number.isFinite(t) &&`, to: `line['subtype'] === 'turn_duration' &&` },
  { file: INGEST, name: `DA-2: a restarted main transcript keeps its turn end`, from: `    this.turnEnd = null;\n`, to: `` },
  { file: INGEST, name: `DA-2: a restarted main transcript keeps its tasks`, from: `    this.tasks.clear();\n`, to: `` },
  {
    file: INGEST,
    name: `DA-2: the acknowledgement phrase in any tool result opens a task (DB-72)`,
    from: `      const task = isDoc(result) ? result['backgroundTaskId'] : undefined;
      for (const block of blocksOf(line)) {
        if (block['type'] !== 'tool_result' || typeof block['tool_use_id'] !== 'string' || !this.bashCalls.delete(block['tool_use_id'])) continue;`,
    to: `      const task = /running in background with ID: (\\w+)/.exec(text)?.[1];
      for (const block of blocksOf(line)) {
        if (block['type'] !== 'tool_result' || typeof block['tool_use_id'] !== 'string') continue;`,
  },
  { file: INGEST, name: `DA-2: a task opens only on run_in_background (DB-72)`, from: `if (block['type'] === 'tool_use' && block['name'] === 'Bash' && typeof block['id'] === 'string') this.bashCalls.add`, to: `if (block['type'] === 'tool_use' && block['name'] === 'Bash' && typeof block['id'] === 'string' && isDoc(block['input']) && block['input']['run_in_background'] === true) this.bashCalls.add` },
  { file: INGEST, name: `DA-2: only a queue-operation line reports a task`, from: `new Set(['queue-operation', 'user', 'attachment'])`, to: `new Set(['queue-operation'])` },
  // Re-anchored by DA-2 part 2: a `user` or `queued_command` line now passes as a possible typed prompt, so the
  // report lines pass by that clause too, and the mutant narrows both.
  { file: INGEST, name: `DA-2: the prefilter admits only queue-operation reports`, from: `notified || prompt ||`, to: `(notified && text.includes('"type":"queue-operation"')) ||` },
  { file: INGEST, name: `DA-2: a report on any line type closes a task`, from: `if (this.tasks.size > 0 && REPORT_LINES.has(type) && text.includes(NOTIFICATION))`, to: `if (this.tasks.size > 0 && text.includes(NOTIFICATION))` },
  // DA-2 part 2: the last typed prompt (dashboard DB-102, DB-110).
  { file: INGEST, name: `DA-2: any user line is typed (DB-102)`, from: `&& typedPrompt(line)) this.promptAt = t;`, to: `&& (line['type'] === 'user' || typedPrompt(line))) this.promptAt = t;` },
  { file: INGEST, name: `DA-2: an isMeta line is typed`, from: `  if (line['isMeta'] === true) return false;\n`, to: `` },
  { file: INGEST, name: `DA-2: a compact summary is typed`, from: ` || line['isCompactSummary'] === true) return false;`, to: `) return false;` },
  { file: INGEST, name: `DA-2: a line with a toolUseResult is typed`, from: `  if (line['toolUseResult'] !== undefined && line['toolUseResult'] !== null) return false;\n`, to: `` },
  { file: INGEST, name: `DA-2: a tool result is typed`, from: `  if (blocksOf(line).some((block) => block['type'] === 'tool_result')) return false;\n  const message`, to: `  const message` },
  { file: INGEST, name: `DA-2: an interrupt is typed`, from: `if (text === '' || text.startsWith('[Request interrupted')) return false;`, to: `if (text === '') return false;` },
  { file: INGEST, name: `DA-2: an image-only prompt is typed (DB-110)`, from: `if (text === '' || text.startsWith('[Request`, to: `if (text.startsWith('[Request` },
  { file: INGEST, name: `DA-2: a slash command is not typed`, from: `['<command-name>', '<command-message>', '<pasted_content']`, to: `['<command-message>', '<pasted_content']` },
  { file: INGEST, name: `DA-2: a <command-message> line is not typed (DB-110)`, from: `'<command-name>', '<command-message>', '<pasted_content'`, to: `'<command-name>', '<pasted_content'` },
  { file: INGEST, name: `DA-2: a paste is not typed`, from: `'<command-message>', '<pasted_content']`, to: `'<command-message>']` },
  { file: INGEST, name: `DA-2: a queued prompt is never typed (DB-110)`, from: `return isDoc(origin) && origin['kind'] === 'human' && typedText(queued['prompt']);`, to: `return false;` },
  { file: INGEST, name: `DA-2: a queued prompt of any origin is typed (DB-110)`, from: `return isDoc(origin) && origin['kind'] === 'human' && typedText`, to: `return typedText` },
  { file: INGEST, name: `DA-2: the prefilter admits no typed user line`, from: `const prompt = text.includes('"type":"user"') || `, to: `const prompt = ` },
  { file: INGEST, name: `DA-2: the prefilter admits no queued prompt (DB-110)`, from: ` || text.includes('"queued_command"');`, to: `;` },
  { file: INGEST, name: `DA-2: a typed prompt follows an end (D311)`, from: `this.watchSession(line, text, watched && !notified, records);`, to: `this.watchSession(line, text, (watched || prompt) && !notified, records);` },
  { file: INGEST, name: `DA-2: a restarted main transcript keeps its last prompt`, from: `    this.promptAt = null;\n  }`, to: `  }` },
  { file: INGEST, name: `DA-2: the first typed prompt read is kept`, from: `(this.promptAt === null || t >= this.promptAt)`, to: `this.promptAt === null` },
  { file: INGEST, name: `DA-2: a typed prompt's time need not parse`, from: `if (Number.isFinite(t) && (this.promptAt === null`, to: `if ((this.promptAt === null` },
  // DA-3 part 1: the shared counts, asking, stalled and your turn, the newest standing prompt, the door facts (dashboard §7).
  { file: DERIVE, name: `DA-3: the counts read raw lives, before the session's end`, from: `if (finished(atEnd(agent, ends).life)) stopped += 1;`, to: `if (finished(agent.life)) stopped += 1;` },
  { file: DERIVE, name: `DA-3: an agent asks only when blocked is its first signal`, from: `    const { active } = derive(agent, now);\n    if (active.includes('blocked')) agentPrompts.push`, to: `    const { active, signal } = derive(agent, now);\n    if (signal === 'blocked') agentPrompts.push` },
  { file: DERIVE, name: `DA-3: a stalled session that asks reads stalled`, from: `return needs.ended === null && !asking(needs) && needs.stalls.length > 0;`, to: `return needs.ended === null && needs.stalls.length > 0;` },
  { file: DERIVE, name: `DA-3: an ended session still asks`, from: `return needs.ended === null && (needs.mainPrompts.length > 0`, to: `return (needs.mainPrompts.length > 0` },
  { file: DERIVE, name: `DA-3: the pending count is ignored (DB-66)`, from: `if (endedAt === null || agentsPending) return false;`, to: `if (endedAt === null) return false;` },
  { file: DERIVE, name: `DA-3: your turn does not exclude asking`, from: `if (needs.ended !== null || asking(needs) || stalled(needs)) return false;`, to: `if (needs.ended !== null || stalled(needs)) return false;` },
  { file: DERIVE, name: `DA-3: your turn does not exclude stalled`, from: `if (needs.ended !== null || asking(needs) || stalled(needs)) return false;`, to: `if (needs.ended !== null || asking(needs)) return false;` },
  { file: DERIVE, name: `DA-3: your turn does not exclude an end`, from: `if (needs.ended !== null || asking(needs) || stalled(needs)) return false;`, to: `if (asking(needs) || stalled(needs)) return false;` },
  { file: DERIVE, name: `DA-3: a turn-end line no newer than the last tick or call is your turn`, from: `  if (needs.mainActiveAt !== null && needs.mainActiveAt >= endedAt) return false;\n`, to: `` },
  { file: DERIVE, name: `DA-3: the task's age is taken at the turn-end line (DB-64)`, from: `for (const start of tasks.values()) if (now - start < BG_TASK_HOLD_MS) return false;`, to: `for (const start of tasks.values()) if (endedAt - start < BG_TASK_HOLD_MS) return false;` },
  { file: DERIVE, name: `DA-3: the main thread's prompts are mainBlock's oldest alone`, from: `    mainPrompts: standingMainBlocks(main),`, to: `    mainPrompts: [mainBlock(main)].filter((t): t is number => t !== null),` },
  { file: DERIVE, name: `DA-3: the newest prompt leaves out the agents'`, from: `[...needs.mainPrompts, ...needs.agentPrompts.flat()]`, to: `[...needs.mainPrompts]` },
  { file: ROWS, name: `DA-3: the turn's span is dropped`, from: ` && (start === null || at > start))`, to: `)` },
  { file: ROWS, name: `DA-3: the span starts at the last turn end (DB-102)`, from: `const start = turn.promptAt ?? since;`, to: `const start = turn.endedAt ?? since;` },
  { file: ROWS, name: `DA-3: an agent back after now counts this turn`, from: `at !== null && at <= now && (start`, to: `at !== null && (start` },
  { file: ROWS, name: `DA-3: a pending agent is summed as known`, from: `} else if (state === 'pending') sum.pending += 1;`, to: `} else if (state === 'pending') sum.known += 1;` },
  { file: ROWS, name: `DA-3: a cut count is no floor`, from: `      if (cut) sum.cut = true;\n`, to: `` },
  { file: ROWS, name: `DA-3: an asking row keeps its totals (DB-101)`, from: `back: asks ? null : sumBack(`, to: `back: sumBack(` },
  { file: ROWS, name: `DA-3: the working list is oldest first`, from: `  working.reverse(); // Newest spawn first: \`spawnOrder\` is oldest first.\n`, to: `` },
  { file: ROWS, name: `DA-3: the working set is every agent not finished (DB-105)`, from: `if (active.some((s) => WORKING.includes(s)) && !active.some((s) => NOT_WORKING.includes(s))) working.push`, to: `if (!finished(agent.life)) working.push` },
  { file: ROWS, name: `DA-3: the last back is the first stop`, from: `b.at > l.at ||`, to: `b.at < l.at ||` },
  { file: ROWS, name: `DA-3: an estimated meter reads exact`, from: `      if (view.tokens.accuracy === 'estimated') spend.estimated = true;\n`, to: `` },
  { file: ROWS, name: `DA-3: who asks leaves the one agent unnamed`, from: `agent: askers.length === 1 ? (askers[0] ?? null) : null`, to: `agent: null` },
  // DA-3 part 2: discovery, the shallow values, the spool screen and its dismissals (dashboard §5.1).
  { file: ROWS, name: `DA-3: recency is the main file's alone`, from: `        if (stat !== undefined && stat.mtimeMs > recency) recency = stat.mtimeMs;\n`, to: `` },
  { file: ROWS, name: `DA-3: discovery has no slack`, from: `now - main < windowMs + DISCOVERY_SLACK_MS ||`, to: `now - main < windowMs ||` },
  { file: ROWS, name: `DA-3: the discovery read is half as long`, from: `export const ENTRYPOINT_READ = 256 * 1024;`, to: `export const ENTRYPOINT_READ = 128 * 1024;` },
  { file: ROWS, name: `DA-3: the discovery read has no bound`, from: `Buffer.alloc(Math.min(stat.size, ENTRYPOINT_READ))`, to: `Buffer.alloc(stat.size)` },
  { file: ROWS, name: `DA-3: a short file is never read again`, from: `if (known !== undefined && (stat === undefined || stat.size <= known.readSize)) return known;`, to: `if (known !== undefined) return known;` },
  { file: ROWS, name: `DA-3: a prompt is judged against the main file`, from: "statOf(p.agent === null ? transcript : join(folder, 'subagents', `agent-${p.agent}.jsonl`))", to: `statOf(transcript)` },
  { file: ROWS, name: `DA-3: a prompt stands whatever its asker wrote`, from: `return asker !== undefined && p.t > asker.mtimeMs;`, to: `return asker !== undefined;` },
  { file: ROWS, name: `DA-3: a missing asker asks`, from: `return asker !== undefined && p.t > asker.mtimeMs;`, to: `return asker === undefined || p.t > asker.mtimeMs;` },
  { file: ROWS, name: `DA-3: the screen reads past a SessionEnd`, from: `if (doc['event'] === 'SessionEnd') break read;`, to: `if (doc['event'] === 'SessionEnd') continue;` },
  { file: ROWS, name: `DA-3: the screen reads past the first prompt older than the hold`, from: `        if (now - t >= BLOCKED_HOLD_MS) break read;
`, to: ``, equivalent: `Since R3-5 \`standing\` drops every prompt past the hold, and a \`SessionEnd\` further back is older than every prompt kept, so reading on changes no output: the stop only bounds the read.` },
  { file: ROWS, name: `DA-3: a dismissal is ignored (DB-49)`, from: `now - p.t < BLOCKED_HOLD_MS && !dismissed?.has(key(p))`, to: `now - p.t < BLOCKED_HOLD_MS` },
  { file: ROWS, name: `DA-3: a cached prompt is never aged (DB-50)`, from: `now - p.t < BLOCKED_HOLD_MS && !dismissed?.has(key(p))`, to: `!dismissed?.has(key(p))` },
  { file: ROWS, name: `DA-3: the hold runs from the oldest prompt`, from: `now - p.t < BLOCKED_HOLD_MS && !dismissed`, to: `now - (cached as Screened).prompts[0]!.t < BLOCKED_HOLD_MS && !dismissed` },
  { file: ROWS, name: `DA-3: every spool is screened`, from: `if (stat === undefined || now - stat.mtimeMs >= BLOCKED_HOLD_MS) continue;`, to: `if (stat === undefined) continue;` },
  { file: ROWS, name: `DA-3: every pass reads the spool again`, from: `if (cached === undefined || cached.size !== stat.size || cached.mtimeMs !== stat.mtimeMs) {`, to: `if (true) {` },
  // DA-3 part 3: rows, the slot order, release, the grown rank, the candidate verdict, the deep pass (dashboard §3.1, §5.1).
  { file: ROWS, name: `DA-3: a released row ranks as never read (DB-51)`, from: `const facts = row.grown ? undefined : this.settled(row, now);`, to: `const facts = row.grown || row.pipeline === undefined ? undefined : this.settled(row, now);` },
  { file: ROWS, name: `DA-3: a holder not yet caught up gives its slot to any row ranked above it (DB-51)`, from: `        const settledIn = lowest.caughtUp && now - lowest.heldSince >= MIN_HOLD_MS;\n`, to: `        const settledIn = lowest.caughtUp || true;\n` },
  { file: ROWS, name: `DA-3: a half-read pipeline's facts are kept (DB-29)`, from: `    if (row.caughtUp) {\n      row.last = this.settled(row, now);`, to: `    if (row.pipeline !== undefined) row.last = settle(row.pipeline, this.options.health(row.pipeline), this.options.titles, now, row.found.firstLineAt);\n    if (row.caughtUp) {` },
  { file: ROWS, name: `DA-3: a released row never counts as grown (DB-56)`, from: `      if (row.pipeline === undefined && row.releasedSize !== undefined && this.sizeOf(one) > row.releasedSize) row.grown = true;\n`, to: `` },
  { file: ROWS, name: `DA-3: a row discovery no longer finds stays listed`, from: `      this.byId.delete(id);\n`, to: `` },
  { file: ROWS, name: `DA-3: a candidate is never dismissed (DB-49)`, from: `    this.options.discovery.dismiss(row.found.id, row.found.prompts);\n`, to: `` },
  { file: ROWS, name: `DA-3: a candidate is judged before it reads to the end (DB-43)`, from: `if (row.found.prompts.length === 0 || !row.caughtUp || !row.readToEnd) return false;`, to: `if (row.found.prompts.length === 0) return false;` },
  { file: ROWS, name: `DA-3: caught-up rows read first (DB-54)`, from: `const cold = order.filter((row) => !row.caughtUp);\n    const warm = order.filter((row) => row.caughtUp);`, to: `const cold = order.filter((row) => row.caughtUp);\n    const warm = order.filter((row) => !row.caughtUp);` },
  { file: ROWS, name: `DA-3: rows read in recency order`, from: `const order = this.rows(now).filter((row) => row.pipeline !== undefined && row !== this.inside);`, to: `const order = this.rows(now).filter((row) => row.pipeline !== undefined && row !== this.inside).sort((a, b) => b.found.recency - a.found.recency);` },
  { file: ROWS, name: `DA-3: the slot order is recency alone`, from: `    const headless = found.headless ? 1 : 0;\n`, to: `    return [0, 0, 0, -found.recency];\n    const headless = found.headless ? 1 : 0;\n` },
  { file: ROWS, name: `DA-3: the cold half has no bound`, from: `step(row, Math.min(left, coldLeft));`, to: `step(row, left);` },
  { file: ROWS, name: `DA-3: a caught-up row reads past WARM_STEP`, from: `for (const row of warm) step(row, Math.min(WARM_STEP, left));`, to: `for (const row of warm) step(row, left);` },
  { file: ROWS, name: `DA-3: an ended row ranks as live`, from: `return [4, 0, read, -facts.needs.ended.t];`, to: `return [2, 0, read, -found.recency];` },
  { file: ROWS, name: `DA-3: a need ranks as its state`, from: `    if (facts !== undefined && (asking(facts.needs) || stalled(facts.needs))) return [0, headless, 0, -found.recency];\n`, to: `` },
  { file: ROWS, name: `DA-3: the deep pass keeps DEEP_MS while behind (DB-42)`, from: `(behind ? POLL_MS : DEEP_MS)`, to: `DEEP_MS` },
  { file: ROWS, name: `DA-3: the deep pass runs at POLL_MS always`, from: `(behind ? POLL_MS : DEEP_MS)`, to: `POLL_MS` },
  // Run #71's fixes and rulings (DB-118 slot rule, DB-119 error flag; the hold on the verdict; review findings).
  { file: ROWS, name: `DA-3: a held row is listed by candidacy alone`, from: `    return settled !== undefined && asking(settled.needs);\n  }\n\n  private sizeOf`, to: `    return false;\n  }\n\n  private sizeOf` },
  { file: ROWS, name: `DA-3: a clock step back waits out the step`, from: `if (now < this.discoveredAt || now - this.discoveredAt >= DEEP_MS) {`, to: `if (now - this.discoveredAt >= DEEP_MS) {` },
  { file: ROWS, name: `DA-3: a listing failure drops its rows`, from: `const unread = (failed.has('') || failed.has(row.found.slug) || unknown.has(id))`, to: `const unread = (unknown.has(id))` },
  { file: ROWS, name: `DA-3: settled facts are taken at every call`, from: `    if (row.memo !== undefined && row.memo.now === now) return row.memo.settled;\n`, to: `` },
  { file: ROWS, name: `DA-3: a release counts the files' size as read`, from: `row.releasedSize = row.readSize ?? this.sizeOf(row.found);`, to: `row.releasedSize = this.sizeOf(row.found);` },
  { file: ROWS, name: `DA-3: a backlog left at release is not growth`, from: `row.grown = row.more || this.sizeOf(row.found) > row.releasedSize;`, to: `row.grown = this.sizeOf(row.found) > row.releasedSize;` },
  { file: ROWS, name: `DA-3: a release clears grown`, from: `    row.pipeline = undefined;\n    row.more = false;\n    row.memo = undefined;\n  }`, to: `    row.pipeline = undefined;\n    row.more = false;\n    row.memo = undefined;\n    if (!row.caughtUp) row.grown = false;\n  }` },
  { file: ROWS, name: `DA-3: a new holder gives its slot up at once (DB-118)`, from: `const settledIn = lowest.caughtUp && now - lowest.heldSince >= MIN_HOLD_MS;`, to: `const settledIn = lowest.caughtUp;` },
  { file: ROWS, name: `DA-3: a row that needs a read waits its turn by recency (DB-118)`, from: `const read = row.needsRead ? 0 : 1;`, to: `const read = 1;` },
  { file: ROWS, name: `DA-3: needs you ignores headless`, from: `return [0, headless, 0, -found.recency];`, to: `return [0, 0, 0, -found.recency];` },
  { file: ROWS, name: `DA-3: a dismissal is no change`, from: `    row.found = { ...row.found, prompts: [], candidates: [] };\n    return true;`, to: `    row.found = { ...row.found, prompts: [], candidates: [] };\n    return false;` },
  { file: ROWS, name: `DA-3: a moved row is no change`, from: `} else if (row.found.recency !== one.recency ||`, to: `} else if (false && row.found.recency !== one.recency ||` },
  { file: ROWS, name: `DA-3: a failed screen is cached`, from: `if (!opened.ok) return opened.refusal === 'missing' ? { prompts: [], closed: false } : undefined;`, to: `if (!opened.ok) return { prompts: [], closed: false };` },
  { file: ROWS, name: `DA-3: a prompt's time is not clamped`, from: `const t = Math.min(doc['t_recv'] * 1000, stat.mtimeMs);`, to: `const t = doc['t_recv'] * 1000;` },
  { file: ROWS, name: `DA-3: a held session's agents are not counted`, from: `now - main < windowMs + DISCOVERY_SLACK_MS || prompts.length > 0`, to: `now - main < windowMs + DISCOVERY_SLACK_MS` },
  { file: ROWS, name: `DA-3: a listing failure reads as empty`, from: `return code === 'ENOENT' || code === 'ENOTDIR' ? [] : undefined;`, to: `return [];` },
  { file: ROWS, name: `DA-3: an entrypoint read keeps a null first-line time`, from: `firstLineAt: firstLineAt ?? (stat.size >= ENTRYPOINT_READ ? stat.birthtimeMs : null)`, to: `firstLineAt` },
  { file: ROWS, name: `DA-3: the grown rule leaves the spool out`, from: `    for (const spool of found.spools) total += statOf(spool)?.size ?? 0;
`, to: `` },
  { file: ROWS, name: `DA-3: an error is never kept (DB-119)`, from: `    if (active.includes('error')) error = true;\n`, to: `` },
  {
    file: ROWS,
    name: `DA-3: long_tool leaves the working set`,
    from: `const WORKING: readonly Signal[] = ['working', 'long_tool'];`,
    to: `const WORKING: readonly Signal[] = ['working'];`,
    equivalent: `\`derive\` holds \`working\` whenever an agent is not stopped, blocked or stalled, and \`long_tool\` only when it is not stopped; outside blocked and stalled, \`long_tool\` never holds without \`working\` (run #71).`,
  },
  { file: INGEST, name: `DA-3: the spool's bytes are not counted`, from: `      const read = spool.read(left);
      left -= read.bytes;
      return read;`, to: `      const read = spool.read(left);
      return read;` },
  { file: PIPELINE, name: `DA-3: a step reports no bytes`, from: `return { more, changed: records.length > 0, bytes };`, to: `return { more, changed: records.length > 0, bytes: 0 };` },
  { file: ROWS, name: `DA-3: a never-read row is a candidate only by the asker test (DB-123)`, from: ` || (found.prompts.length > 0 && row.last === undefined && !row.caughtUp)`, to: `` },
  { file: ROWS, name: `DA-3: a candidate is judged while its step returns more (DB-43)`, from: `|| !row.caughtUp || !row.readToEnd) return false;`, to: `|| !row.caughtUp) return false;` },
  // Run #72's fixes.
  { file: ROWS, name: `DA-3: a dismissal is keyed by the clamped time`, from: "const key = (p: Prompt) => `${p.recv ?? p.t}:${p.agent ?? ''}`;", to: "const key = (p: Prompt) => `${p.t}:${p.agent ?? ''}`;" },
  { file: ROWS, name: `DA-3: a failed screen forgets what was known`, from: `          if (cached === undefined) this.unknownNow.add(id);
        } else {`, to: `          if (cached === undefined) this.unknownNow.add(id);
          cached = undefined;
        } else {` },
  { file: ROWS, name: `DA-3: a failed first screen is not unknown`, from: `        if (cached === undefined) this.unknownNow.add(id);\n`, to: `` },
  { file: ROWS, name: `DA-3: an unlistable subagents folder reads as none`, from: `      if (listed === undefined) this.unknownNow.add(id);\n`, to: `` },
  { file: ROWS, name: `DA-3: heldSince is not re-based on a step back`, from: `    if (now < this.discoveredAt || now < this.deepAt) for (const row of this.byId.values()) row.heldSince = Math.min(row.heldSince, now);\n`, to: `` },
  { file: ROWS, name: `DA-3: the deep pass waits out a clock step back`, from: `if (now < this.deepAt || now - this.deepAt`, to: `if (now - this.deepAt` },
  { file: ROWS, name: `DA-3: a row released in a fill can take a slot back in it`, from: `if (row.pipeline !== undefined || released.has(row) || row.failed !== undefined) continue;`, to: `if (row.pipeline !== undefined || row.failed !== undefined) continue;` },
  { file: ROWS, name: `DA-3: candidates ignore the read key (DB-118)`, from: `return [1, 0, read, -found.recency];`, to: `return [1, 0, 0, -found.recency];` },
  { file: ROWS, name: `DA-3: an unread row is kept forever`, from: ` && now - row.found.recency < this.options.windowMs + BLOCKED_HOLD_MS;`, to: `;` },
  { file: ROWS, name: `DA-3: an unknown session is dropped`, from: ` || unknown.has(id))`, to: `)` },
  { file: ROWS, name: `DA-3: the read size is taken after the step`, from: `        row.readSize = before;`, to: `        row.readSize = this.sizeOf(row.found);` },
  // DA-4 (dashboard §5.1, §5.2, §7): the list, the header, the door line, the height rule, the cap, the builder, DB-104.
  { file: VIEW, name: `DA-4: stalled sorts above your turn`, from: `export const GROUPS: readonly ListState[] = ['asking', 'your-turn', 'stalled',`, to: `export const GROUPS: readonly ListState[] = ['asking', 'stalled', 'your-turn',` },
  { file: VIEW, name: `DA-4: the asking count takes stalled rows`, from: `const askingRows = listed.filter((r) => r.state === 'asking' && !r.failed);`, to: `const askingRows = listed.filter((r) => (r.state === 'asking' || r.state === 'stalled') && !r.failed);` },
  { file: VIEW, name: `DA-4: the header's age is the oldest prompt's`, from: `.sort((a, b) => (b.promptAt ?? -Infinity) - (a.promptAt ?? -Infinity))[0];`, to: `.sort((a, b) => (a.promptAt ?? -Infinity) - (b.promptAt ?? -Infinity))[0];` },
  { file: VIEW, name: `DA-4: the waiting zone is needs you (DB-76)`, from: `const WAITING: readonly ListState[] = ['asking', 'your-turn'];`, to: `const WAITING: readonly ListState[] = ['asking', 'stalled'];` },
  { file: VIEW, name: `DA-4: the cap protects needs you alike (DB-71)`, from: `const at = ['asking', 'your-turn', 'stalled'].indexOf(worst(rows));`, to: `const at = ['asking', 'stalled', 'your-turn'].indexOf(worst(rows));` },
  { file: VIEW, name: `DA-4: counting rows are protected`, from: `return at >= 0 ? at : rows.some(faulty) ? 3 : 4;`, to: `return at >= 0 ? at : rows.some((r) => faulty(r) || !r.settled) ? 3 : 4;` },
  { file: VIEW, name: `DA-4: failed and hook-fault rows are not protected`, from: `return at >= 0 ? at : rows.some(faulty) ? 3 : 4;`, to: `return at >= 0 ? at : 4;` },
  { file: VIEW, name: `DA-4: an expanded headless row is protected again (DB-113)`, from: `(unit.kind === 'row' && (unit.expanded || (unit.row.state === 'ended' && !faulty(unit.row))))) return 4;`, to: `(unit.kind === 'row' && unit.row.state === 'ended' && !faulty(unit.row))) return 4;` },
  { file: VIEW, name: `DA-4: an empty waiting zone drops its rule (DB-77)`, from: `body.push(rule(words, cols, waiting.length > 0 ? BOLD : MUTED));`, to: `if (waiting.length > 0) body.push(rule(words, cols, BOLD));` },
  { file: VIEW, name: `DA-4: WAITING ON YOU is always bold (DB-94)`, from: `body.push(rule(words, cols, waiting.length > 0 ? BOLD : MUTED));`, to: `body.push(rule(words, cols, BOLD));` },
  { file: VIEW, name: `DA-4: no room for details is drawn always (DB-109)`, from: '`${W.waiting}${dropped ? ` · ${W.noRoom}` : \'\'}`', to: '`${W.waiting} · ${W.noRoom}`' },
  { file: VIEW, name: `DA-4: door lines never drop by height (DB-83)`, from: `const show = base + asks + turnsDoor <= height ? 'all' : base + turnsDoor <= height ? 'your-turn' : 'none';`, to: `const show = 'all';` },
  { file: VIEW, name: `DA-4: with room for one kind, asking lines draw (DB-114)`, from: `(show === 'your-turn' && kind === 'your-turn')`, to: `(show === 'your-turn' && kind === 'asking')` },
  { file: VIEW, name: `DA-4: a waiting row draws its recency age (DB-90)`, from: `age: WAITING.includes(row.state) ? '' : row.ages.row,`, to: `age: row.ages.row,` },
  { file: VIEW, name: `DA-4: the strip takes ended rows (DB-86)`, from: ` && u.kind !== 'fold' && stateOf(u) !== 'ended')`, to: ` && u.kind !== 'fold')` },
  { file: VIEW, name: `DA-4: an expanded headless row takes a second strip glyph (DB-113)`, from: `.filter((u) => !(u.kind === 'row' && u.expanded) && u.kind !== 'fold'`, to: `.filter((u) => u.kind !== 'fold'` },
  { file: VIEW, name: `DA-4: the strip goes whole, never shortening to +n (DB-117)`, from: `for (let n = full - 1; n >= 1; n -= 1) steps.push({ ...narrow, strip: n });`, to: `` },
  { file: VIEW, name: `DA-4: the strip gives way before the clock's date (DB-103)`, from: `const narrow: Step = { ...base, keys: 1, window: false, form: 1 };`, to: `const narrow: Step = { ...base, keys: 1, window: false, form: 0 };` },
  { file: VIEW, name: `PC-5: information notices go with the title (DB-117)`, from: `if (notice !== null && (o.info || faults.length > 0))`, to: `if (notice !== null && (o.title || faults.length > 0))` },
  { file: VIEW, name: `PC-5: information notices never give way`, from: `if (notice !== null && (o.info || faults.length > 0))`, to: `if (notice !== null)` },
  { file: VIEW, name: `PC-5: information gives way before the time`, from: `steps.push(bare, { ...bare, form: 2 }, { ...bare, info: false }`, to: `steps.push(bare, { ...bare, info: false }`},
  { file: VIEW, name: `DA-4: n unknown leaves out counting rows`, from: `const unknown = listed.filter((r) => !r.settled || faulty(r)).length;`, to: `const unknown = listed.filter((r) => faulty(r)).length;` },
  { file: VIEW, name: `DA-4: the headless row sits by DB-6's state, not its worst (DB-97)`, from: `return unit.kind === 'row' ? unit.row.state : unit.kind === 'headless' ? worst(unit.rows) : 'ended';`, to: `return unit.kind === 'row' ? unit.row.state : unit.kind === 'headless' ? 'open' : 'ended';` },
  { file: VIEW, name: `DA-4: a failed ended row goes inside the fold (DB-98)`, from: `if (row.state === 'ended' && !faulty(row)) (expanded ? tucked : folded).push(row);`, to: `if (row.state === 'ended') (expanded ? tucked : folded).push(row);` },
  { file: VIEW, name: `DA-4: a your-turn row with nothing back draws a door line (DB-96)`, from: `if (back === null || back.count === 0) return null;`, to: `if (back === null) return null;` },
  { file: VIEW, name: `DA-4: none counted reads — reported (DB-106)`, from: `return back.unavailable === 0 ? COUNT_WORDS.pending : COUNT_WORDS.uncounted;`, to: `return back.unavailable === 0 ? COUNT_WORDS.pending : \`— \${COUNT_WORDS.reported}\`;` },
  { file: VIEW, name: `DA-4: a sum leaving agents out reads exact (DB-92)`, from: `back.pending + back.unavailable > 0 || back.cut ? '+' : ''`, to: `back.cut ? '+' : ''` },
  { file: VIEW, name: `DA-4: a pending last agent keeps its word (DB-106)`, from: `if (findings.state === 'pending' || back.count === 1 || back.known === 0) return null;`, to: `if (back.count === 1 || back.known === 0) return null;` },
  { file: VIEW, name: `DA-4: the tier is by fit (DB-101)`, from: `const long = cols >= WIDE;`, to: `const long = true;` },
  { file: VIEW, name: `DA-4: an asking door line carries totals (DB-101)`, from: "tries.push(`${asker(door.asks, long)} · ${workers(door.working, all)}`);", to: "tries.push(`${asker(door.asks, long)} · ${workers(door.working, all)}${door.back === null ? '' : ` · ${door.back.count} back, ${door.back.reported} reported`}`);" },
  { file: VIEW, name: `DA-4: a cut takes a + from its number (DB-84)`, from: `if (!next.startsWith(' ') && token.includes('+')) kept = kept.slice(0, start);`, to: `` },
  { file: VIEW, name: `DA-4: a list title is painted (DB-93)`, from: `const spans: HeaderSpan[] = d.muted ? [{ at: 2, cells: cells(text) - 2, mark: MUTED }] : [];`, to: `const spans: HeaderSpan[] = d.muted ? [{ at: 2, cells: cells(text) - 2, mark: MUTED }] : [{ at: INDENT, cells: 3, mark: BOLD }];` },
  { file: VIEW, name: `DA-4: a title is measured before clean`, from: `return { text: clean(row.title), tail: false };`, to: `return { text: row.title, tail: false };` },
  { file: VIEW, name: `DA-4: spend takes the grid meter's decimal`, from: "if (value < 999_500) return `${Math.round(value / 1000)}k`;", to: "if (value < 999_500) return `${(value / 1000).toFixed(1)}k`;" },
  { file: VIEW, name: `DA-4: narrowing drops the finished count before spend`, from: `{ spend: true, finished: true, age: true },\n    { spend: false, finished: true, age: true },`, to: `{ spend: true, finished: true, age: true },\n    { spend: true, finished: false, age: true },` },
  { file: ROWS, name: `DA-4: a failed row can ask (§5.6)`, from: `else if (needs !== undefined && !faults.failed) {`, to: `else if (needs !== undefined) {` },
  { file: ROWS, name: `DA-4: a last known state is not stale (DB-58)`, from: `stale: settled !== undefined && !row.caughtUp,`, to: `stale: false,` },
  { file: ROWS, name: `DA-4: a prompt's age is from the newest`, from: `least === null || t < least ? t : least`, to: `least === null || t > least ? t : least` },
  { file: ROWS, name: `DA-4: an error makes a row ask`, from: `    if (asking(needs)) state = 'asking';`, to: `    if (asking(needs) || settled?.error === true) state = 'asking';` },
  { file: STYLE, name: `DA-4 (DB-104): muted is grey at 16 colours`, from: `mark.emphasis === 'muted' && depth !== 'ansi16' ? { fg: GREY } : {}`, to: `mark.emphasis === 'muted' ? { fg: GREY } : {}` },
  { file: STYLE, name: `DA-4 (DB-104): muted draws plain`, from: `mark.emphasis === 'muted' && depth !== 'ansi16' ? { fg: GREY } : {}`, to: `{}` },
  { file: COMPOSE, name: `DA-4 (DB-104): list rows drop their spans`, from: `    put(canvas, marks, 0, y, text, cut);`, to: `    put(canvas, marks, 0, y, text);` },
  { file: DERIVE, name: `DA-4: a stall's time is the prompt's clock, not the agent's last event`, from: `if (active.includes('stalled')) stalls.push(agent.life.last_t as number);`, to: `if (active.includes('stalled')) stalls.push(now);` },
  // Review run #73 (tag da4rev-1208-957ca7): each fix reverted.
  { file: VIEW, name: `run #73: an ended fault row is unprotected by the cap`, from: `(unit.row.state === 'ended' && !faulty(unit.row))))) return 4;`, to: `unit.row.state === 'ended')) return 4;` },
  { file: VIEW, name: `run #73: an expanded headless row draws no door line`, from: `  if (!WAITING.includes(row.state)) return null;`, to: `  if (!WAITING.includes(row.state) || row.headless) return null;` },
  { file: VIEW, name: `run #73: expanded ended headless sessions join the fold's count`, from: `(expanded ? tucked : folded).push(row);`, to: `folded.push(row);` },
  { file: VIEW, name: `run #73: with no fold, an expanded ended headless session is not drawn`, from: `  if (folded.length === 0) for (const row of tucked) loose.push({ kind: 'row', row, expanded: true });\n`, to: `` },
  { file: VIEW, name: `run #73: the headless lead is the first row in input order`, from: `const lead = needy ?? rows.find((r) => r.failed);`, to: `const lead = rows.find((r) => r.state === state || r.failed);` },
  { file: VIEW, name: `run #73: counts take ~ from an estimated meter`, from: `  const mark = unit && short(rows) ? '~' : '';`, to: `  const mark = unit && (short(rows) || estimated(rows)) ? '~' : '';` },
  { file: VIEW, name: `run #73: a one-session sum drops its ~`, from: `  const mark = unit && short(rows) ? '~' : '';`, to: `  const mark = rows.length > 1 && short(rows) ? '~' : '';` },
  { file: VIEW, name: `run #73: a row's own spend takes ~ when stale`, from: `estimated(rows) || (unit && short(rows))`, to: `estimated(rows) || short(rows)` },
  { file: VIEW, name: `run #73: the cursor's row is not kept in view below the window`, from: `  if (at >= 0 && at + 1 > scroll + room) scroll = Math.max(0, at + 1 - room);\n`, to: `` },
  { file: VIEW, name: `run #73: header notices keep input order`, from: `.map((n) => ({ ...n, text: clean(n.text) })).sort((a, b) => noticeRank(a) - noticeRank(b));`, to: `.map((n) => ({ ...n, text: clean(n.text) }));` },
  { file: VIEW, name: `run #73: clock forms are taken by index`, from: `const clocks = [given[0], given[given.length - 1]];`, to: `const clocks = given;` },
  { file: VIEW, name: `run #73: a cut may end on a lone +`, from: `  if (kept.endsWith('+')) kept = kept.slice(0, kept.lastIndexOf(' ') + 1).trimEnd();\n`, to: `` },
  { file: VIEW, name: `run #73: a NaN scroll is used as given`, from: `let scroll = Math.min(whole(view.scroll), Math.max(0, body.length - room));`, to: `let scroll = Math.min(Math.max(0, view.scroll), Math.max(0, body.length - room));` },
  { file: VIEW, name: `run #73: an empty window drops its rules`, from: `    body.push(rule(W.waiting, cols, MUTED), quiet, rule(W.rest, cols, MUTED));\n`, to: `` },
  { file: VIEW, name: `run #73: holders leave out the shut fold`, from: `    if (u.kind === 'fold' && !view.foldOpen) for (const r of [...u.rows, ...u.tucked]) holders.set(r.id, FOLD_STOP);\n`, to: `` },
  // DA-5 (dashboard §3, §5.1 Entering, §5.3, §5.4, §5.6): entering, the extra pipeline, failure, keys, the cursor, the view line.
  { file: ROWS, name: `DA-5: entering frees the slot`, from: `    this.extra = row.pipeline === undefined;\n`, to: `    if (row.pipeline !== undefined) this.release(row, now);\n    this.extra = true;\n` },
  { file: ROWS, name: `DA-5: leaving releases nothing`, from: `    if (held.length > DEEP_ROWS) this.release(held[held.length - 1] as Row, now);`, to: `` },
  { file: ROWS, name: `DA-5: leaving spares a holder not caught up`, from: `    if (held.length > DEEP_ROWS) this.release(held[held.length - 1] as Row, now);`, to: `    if (held.length > DEEP_ROWS && (held[held.length - 1] as Row).caughtUp) this.release(held[held.length - 1] as Row, now);` },
  { file: ROWS, name: `DA-5: the order releases the entered row`, from: `        if (lowest === this.inside) this.extra = true;\n        else {`, to: `        {` },
  { file: ROWS, name: `DA-5: the deep pass reads the entered row`, from: `const order = this.rows(now).filter((row) => row.pipeline !== undefined && row !== this.inside);`, to: `const order = this.rows(now).filter((row) => row.pipeline !== undefined);` },
  { file: ROWS, name: `DA-5: a failed row is rebuilt without growing`, from: `(now < row.failed.at || now - row.failed.at >= RETRY_MS) && this.sizeOf(one) > row.failed.size) row.failed = undefined;`, to: `(now < row.failed.at || now - row.failed.at >= RETRY_MS)) row.failed = undefined;` },
  { file: ROWS, name: `DA-5: a failed row is rebuilt at once on growth`, from: `(now < row.failed.at || now - row.failed.at >= RETRY_MS) && this.sizeOf(one) > row.failed.size) row.failed = undefined;`, to: `this.sizeOf(one) > row.failed.size) row.failed = undefined;` },
  { file: ROWS, name: `DA-5: a failed row takes a slot at once`, from: `if (row.pipeline !== undefined || released.has(row) || row.failed !== undefined) continue;`, to: `if (row.pipeline !== undefined || released.has(row)) continue;` },
  { file: ROWS, name: `DA-5: entering keeps the failed mark`, from: `    if (row.failed !== undefined) {\n      row.failed = undefined;\n      row.pipeline = undefined;\n    }\n`, to: `` },
  { file: DASH, name: `DA-5: esc always leaves`, from: `if (action === 'close' && !inside.view.closable) {`, to: `if (action === 'close') {` },
  { file: DASH, name: `DA-5: leaving keeps no cursor`, from: `this.cursors.set(inside.row.found.id, cursor === undefined ? {} : { cursor });`, to: `this.cursors.set(inside.row.found.id, {});` },
  { file: DASH, name: `DA-5: the cursor follows its place`, from: `    if (cursor !== null && frame.stops.includes(cursor)) return cursor;\n`, to: `` },
  { file: DASH, name: `DA-5: landing ignores the holders`, from: `    if (holder !== undefined && frame.stops.includes(holder)) return holder;\n`, to: `` },
  { file: DASH, name: `DA-5: any fold takes the cursor`, from: `    if (cursor !== null && frame.stops.includes(cursor)) return cursor;\n`, to: `    if (cursor !== null && frame.stops.includes(cursor) && !frame.stops.includes(FOLD_STOP)) return cursor;\n    if (frame.stops.includes(FOLD_STOP)) return FOLD_STOP;\n` },
  { file: DASH, name: `DA-5: no last known counts`, from: `const known = row.caughtUp || row.last === undefined ? null : { running: row.last.running, finished: row.last.finished };`, to: `const known = null;` },
  { file: DASH, name: `DA-5: the list's key passes keys through`, from: `    if (this.key) {\n      this.key = false;\n      return;\n    }`, to: `    if (this.key) this.key = false;` },
  { file: TTY, name: `DA-5: closable without the agent`, from: `return key === true || (selected !== undefined && selected !== null && this.pipeline.facts.instances.has(selected));`, to: `return key === true || (selected !== undefined && selected !== null);` },
  { file: VIEW_LINE, name: `DA-5: elsewhere is a notice`, from: "  if (view.elsewhere !== undefined && view.elsewhere > 0) parts.push(`⚠ ${view.elsewhere} asking elsewhere`);\n  const notes = [...view.notices].sort(", to: "  const notes = [...view.notices, ...(view.elsewhere !== undefined && view.elsewhere > 0 ? [{ kind: 'session', text: `${view.elsewhere} elsewhere` }] : [])].sort(" },
  { file: VIEW_LINE, name: `DA-5: elsewhere is dropped from the view line`, from: "  if (view.elsewhere !== undefined && view.elsewhere > 0) parts.push(`⚠ ${view.elsewhere} asking elsewhere`);\n", to: "" },
  { file: VIEW_LINE, name: `DA-5: a title keeps its tail`, from: `fit(title, budget)`, to: `fitTail(title, budget)` },
  { file: FRAME, name: `DA-5: the view line ignores the last known counts`, from: `const counts = status.replaying && status.known !== undefined && status.known !== null ? status.known : agentCounts(facts);`, to: `const counts = agentCounts(facts);` },
  { file: FRAME, name: `DA-5: Status.elsewhere is dropped`, from: `      elsewhere: status.elsewhere ?? 0,\n`, to: `` },
  { file: ROWS, name: `DA-5: a step's throw escapes the pass`, from: `      try {\n        result = row.pipeline.step(budget);\n      } catch (error) {\n        // A throwing step must not escape the pass (DB-120): the row is marked, and the others read on.\n        this.fail(row, now, error);\n        changed = true;\n        return;\n      }`, to: `      result = row.pipeline.step(budget);` },
  { file: DASH, name: `DA-5: an entered step's throw is not caught`, from: `      try {\n        ({ more, changed } = inside.view.step());\n      } catch (error) {\n        this.readFault(now, error);\n        more = false;\n        changed = true;\n      }`, to: `      ({ more, changed } = inside.view.step());` },
  { file: DASH, name: `DA-5: an entered draw's throw is not caught`, from: `      } catch (error) {\n        // The entered grid threw: back to the list`, to: `      } catch (error) {\n        throw error;\n        // The entered grid threw: back to the list` },
  { file: DASH, name: `DA-5: elsewhere counts the session you are in`, from: `if (other.found.id === row.found.id || other.failed !== undefined) return false;`, to: `if (other.failed !== undefined) return false;` },
  { file: DASH, name: `DA-5: elsewhere counts a failed row`, from: `if (other.found.id === row.found.id || other.failed !== undefined) return false;`, to: `if (other.found.id === row.found.id) return false;` },
  { file: DASH, name: `DA-5: the deep pass's more asks for a re-poll`, from: `      changed = true;\n    }\n    return { more, changed };`, to: `      changed = true;\n    }\n    return { more: more || this.rows.rows(now).some((r) => r.pipeline !== undefined && !r.caughtUp), changed };` },
  { file: TTY, name: `DA-5: a session's own failure marks the header`, from: `  const machine = surround.failures()?.machine;`, to: `  const machine = surround.failures()?.machine ?? surround.failures('a')?.session;` },
  // Review run #74 (tag da5rev-1209-de473a): each fix reverted.
  { file: ROWS, name: `run #74: settle is not contained`, from: `    try {\n      settled = pipeline !== undefined && pipeline.caughtUp ? settle(pipeline, this.options.health(pipeline), this.options.titles, now, row.found.firstLineAt) : row.last;\n    } catch (error) {`, to: `    {\n      settled = pipeline !== undefined && pipeline.caughtUp ? settle(pipeline, this.options.health(pipeline), this.options.titles, now, row.found.firstLineAt) : row.last;\n    } if (false as boolean) {\n      const error = undefined;` },
  { file: DASH, name: `run #74: a fault leaves before it fails`, from: `    this.rows.fail(inside.row, now, error);\n    this.leave(now);`, to: `    this.leave(now);\n    this.rows.fail(inside.row, now, error);` },
  { file: DASH, name: `run #74: a grid throw fails the row`, from: `    this.viewFailed.set(inside.row.found.id, causeText(error));\n    this.leave(now);`, to: `    this.rows.fail(inside.row, now, error);\n    this.leave(now);` },
  { file: DASH, name: `run #74: a grid throw leaves no mark`, from: `    this.viewFailed.set(inside.row.found.id, causeText(error));\n`, to: `` },
  { file: DASH, name: `run #74: a good draw keeps the mark`, from: `        this.viewFailed.delete(inside.row.found.id);\n`, to: `` },
  { file: DASH, name: `run #74: the entered row failing outside its view keeps it entered`, from: `    if (inside === null || (inside.row.failed === undefined && inside.row.pipeline !== undefined)) return false;`, to: `    return false;` },
  { file: ROWS, name: `run #74: the entered row is not kept listed`, from: `(row === this.inside || this.listed(row, now))`, to: `this.listed(row, now)` },
  { file: ROWS, name: `run #74: a dropped entered row comes back as a new row`, from: `      let row = this.byId.get(one.id) ?? (this.inside?.found.id === one.id ? this.inside : undefined);`, to: `      let row = this.byId.get(one.id);` },
  { file: DASH, name: `run #74: elsewhere compares rows, not sessions`, from: `if (other.found.id === row.found.id || other.failed !== undefined) return false;`, to: `if (other === row || other.failed !== undefined) return false;`, equivalent: `The entered session has one Row: kept listed while found, and found again as itself ('a dropped entered row comes back as a new row'). The id compare is defence should that change.` },
  { file: ROWS, name: `run #74: re-entry resets the extra pipeline`, from: `    if (this.inside === row && row.pipeline !== undefined) return row.pipeline;\n`, to: `` },
  { file: ROWS, name: `run #74: leaving keeps the entered row's bookkeeping`, from: `      row.grown = false;\n      row.memo = undefined;\n    }`, to: `      row.memo = undefined;\n    }` },
  { file: ROWS, name: `run #74: leaving releases the row left`, from: `    if (held.length > DEEP_ROWS) this.release(held[held.length - 1] as Row, now);`, to: `    if (held.length > DEEP_ROWS) this.release(row, now);` },
  { file: ROWS, name: `run #74: a dismiss throw escapes the pass`, from: `    try {\n      this.options.discovery.dismiss(row.found.id, row.found.prompts);\n    } catch {\n      return false;\n    }`, to: `    this.options.discovery.dismiss(row.found.id, row.found.prompts);` },
  { file: ROWS, name: `run #74: a failed row keeps no cause`, from: `cause: causeOf(cause) };`, to: `cause: '' };` },
  { file: DASH, name: `run #74: hook markers are read per draw`, from: `    if (!this.markers.has(id)) this.markers.set(id, this.surround.failures(id));`, to: `    this.markers.set(id, this.surround.failures(id));` },
  { file: DASH, name: `run #74: hooks silent is never asked`, from: `    if (this.surround.hooksNow === 'ok' && pipeline !== undefined && pipeline.caughtUp && pipeline.silent?.(now, this.surround.installedAt()) === true) return HOOKS_SILENT;\n`, to: `` },
  { file: TTY, name: `run #74: Follower.draw ignores the context`, from: `const told = context === undefined ? status : { ...status, elsewhere: context.elsewhere, title: context.title, known: context.known };`, to: `const told = status;` },
  // Confirmation run #75 (tag da5conf-1209-956506): each fix reverted.
  { file: ROWS, name: `run #75: judge dismisses a failed row`, from: `    if (row.failed !== undefined) return false;\n    if (settled !== undefined && asking(settled.needs)) {`, to: `    if (settled !== undefined && asking(settled.needs)) {` },
  { file: ROWS, name: `run #75: listed drops a failed row`, from: `    if (row.failed !== undefined) return true;\n    if (row.unasked !== undefined) return true; // Not dismissed yet: \`judge\` is waiting on a second read.
    const settled = this.settled(row, now);\n    if (row.failed !== undefined) return true;\n`, to: `    if (row.unasked !== undefined) return true; // Not dismissed yet: \`judge\` is waiting on a second read.
    const settled = this.settled(row, now);\n` },
  { file: ROWS, name: `run #75: a dropped entered row keeps its slot`, from: `      if (row === this.inside) this.extra = true;\n`, to: `` },
  { file: ROWS, name: `run #75: leave sizes the files at leaving`, from: `      row.grown = false;\n      row.memo = undefined;\n    }`, to: `      row.grown = false;\n      row.readSize = this.sizeOf(row.found);\n      row.memo = undefined;\n    }` },
  { file: VIEW, name: `run #75: view failed hides behind a need`, from: `  return lead.text === '' ? plain(mark) : { text: \`\${lead.text} · \${mark}\`, spans: lead.spans };`, to: `  return lead.text === '' ? plain(mark) : lead;` },
  { file: VIEW, name: `run #75: view failed counts as unknown`, from: `const faulty = (row: ListRow) => row.failed || row.hookFault !== null;`, to: `const faulty = (row: ListRow) => row.failed || row.hookFault !== null || row.viewFailed;` },
  // DA-6 (dashboard spec §5.5): the command line's decisions, and the dashboard's spool retention.
  { file: COMMAND, name: `DA-6: no arguments off a terminal is refused`, from: `  if (args.length === 0 && !terminal) return { kind: 'usage' };\n`, to: `` },
  { file: COMMAND, name: `DA-6: the dashboard opens off a terminal`, from: `  if (!terminal) return { kind: 'refused', text: DASHBOARD_NO_TTY };\n`, to: `` },
  { file: COMMAND, name: `DA-6: the default window is 2h`, from: `export const DEFAULT_WINDOW = '1h';`, to: `export const DEFAULT_WINDOW = '2h';` },
  { file: COMMAND, name: `DA-6: --all opens the dashboard`, from: `const given = flags(args, ['--since'], ['--plain', '--no-mouse']);`, to: `const given = flags(args, ['--since'], ['--plain', '--no-mouse', '--all']);` },
  { file: COMMAND, name: `DA-6: --plain is dropped`, from: `plain: given.has('--plain')`, to: `plain: false` },
  { file: COMMAND, name: `DA-6: --no-mouse is dropped`, from: `mouse: !given.has('--no-mouse')`, to: `mouse: true` },
  { file: COMMAND, name: `DA-6: a bad window opens the dashboard`, from: `  if (windowMs === undefined) return { kind: 'refused', text: SINCE_REFUSED };\n`, to: `` },
  { file: COMMAND, name: `DA-6: a word opens the dashboard`, from: `return first === undefined || ((first.startsWith('--') || first === '-h') &&`, to: `return first === undefined || (true &&` },
  { file: COMMAND, name: `run #77: -h first is not the dashboard's`, from: `(first.startsWith('--') || first === '-h')`, to: `first.startsWith('--')` },
  { file: COMMAND, name: `DA-6: the terminal is checked before the window`, from: `  const windowMs = parseSince(since);\n  if (windowMs === undefined) return { kind: 'refused', text: SINCE_REFUSED };\n  if (!terminal) return { kind: 'refused', text: DASHBOARD_NO_TTY };`, to: `  if (!terminal) return { kind: 'refused', text: DASHBOARD_NO_TTY };\n  const windowMs = parseSince(since);\n  if (windowMs === undefined) return { kind: 'refused', text: SINCE_REFUSED };` },
  // DA-7 (issue 874c58e3): --help among the dashboard's flags is usage, ahead of every refusal.
  { file: COMMAND, name: `DA-7: --help among flags is refused`, from: `  if (asksHelp(args)) return { kind: 'usage' };\n`, to: `` },
  { file: COMMAND, name: `DA-7: -h among flags is not help`, from: `args.includes('--help') || args.includes('-h')`, to: `args.includes('--help')` },
  { file: COMMAND, name: `run #77: help only in first place`, from: `args.includes('--help') || args.includes('-h')`, to: `args[0] === '--help' || args[0] === '-h'` },
  { file: COMMAND, name: `DA-7: help is asked after the flags are checked`, from: `  if (asksHelp(args)) return { kind: 'usage' };\n  const given = flags(args, ['--since'], ['--plain', '--no-mouse']);\n  if (given === undefined) return { kind: 'refused', text: DASHBOARD_USAGE };\n`, to: `  const given = flags(args, ['--since'], ['--plain', '--no-mouse']);\n  if (given === undefined) return { kind: 'refused', text: DASHBOARD_USAGE };\n  if (asksHelp(args)) return { kind: 'usage' };\n` },
  { file: DASH, name: `DA-6: the dashboard sweeps before discovery`, from: `    changed = this.rows.pass(now).changed || changed;\n    this.retain(now);\n`, to: `    this.retain(now);\n    changed = this.rows.pass(now).changed || changed;\n` },
  { file: DASH, name: `DA-6: the dashboard sweeps every tick`, from: `    if (this.sweptAt !== null && now >= this.sweptAt && now - this.sweptAt < SWEEP_MS) return;\n`, to: `` },
  { file: DASH, name: `DA-6: a clock stepped back waits the hour`, from: `this.sweptAt !== null && now >= this.sweptAt && now`, to: `this.sweptAt !== null && now` },
  { file: DASH, name: `DA-6: a failed sweep stops the dashboard`, from: `    try {\n      sweep(now, keep);\n      this.sweepFault = null;\n    } catch (error) {\n      this.sweepFault = errorCode(error);\n    }`, to: `    sweep(now, keep);\n    this.sweepFault = null;` },
  { file: DASH, name: `DA-6: a failed sweep is tried every tick`, from: `    this.sweptAt = now;\n    try {`, to: `    try {` },
  { file: ROWS, name: `DA-6: retention sweeps while a folder is unread`, from: `    if (this.options.discovery.failed.size > 0) return undefined;\n`, to: `` },
  { file: ROWS, name: `DA-6: retention keeps only the listed rows`, from: `    if (this.inside !== undefined) ids.add(this.inside.found.id);\n`, to: `` },
  { file: SPOOL, name: `DA-6: a kept session's folder is swept`, from: `    if (keep.has(entry.name)) continue; // A session being read stays, however old its spool.\n`, to: `` },
  // Review run #76: the dashboard's wiring, moved out of `cli.ts` so these can be held.
  { file: COMMAND, name: `run #76: one terminal is enough`, from: `return stdin.isTTY === true && stdout.isTTY === true;`, to: `return stdin.isTTY === true || stdout.isTTY === true;` },
  { file: COMMAND, name: `run #76: the dashboard binds as a guess`, from: `return { source: 'flag', sessionId: found.id,`, to: `return { source: 'guess', sessionId: found.id,` },
  { file: COMMAND, name: `run #76: the default window is wired`, from: `windowMs: call.windowMs },`, to: `windowMs: 7_200_000 },` },
  { file: COMMAND, name: `run #76: no sweep is wired`, from: `    sweep: parts.sweep,\n`, to: `` },
  { file: COMMAND, name: `run #76: the pipeline gets no spool`, from: `parts.pipeline(bindingOf(found), found.spools)`, to: `parts.pipeline(bindingOf(found), [])` },
  { file: COMMAND, name: `run #76: the label is the id`, from: `label: found.slug,`, to: `label: found.id,` },
  // Review run #77 (Alex: make it report): a sweep that could not clear something says so; gone and foreign are not failures.
  { file: SPOOL, name: `run #77: a failed sweep is swallowed`, from: `  if (fault.code !== null) throw Object.assign(`, to: `  if (false) throw Object.assign(` },
  { file: SPOOL, name: `run #77: a foreign folder is a failure`, from: `const NOT_FAILURES: readonly string[] = ['ENOENT', 'ENOTEMPTY'];`, to: `const NOT_FAILURES: readonly string[] = ['ENOENT'];` },
  { file: SPOOL, name: `run #77: removeSpool notes nothing`, from: `  } catch (error) {\n    noteFault(fault, error);\n    return false;`, to: `  } catch (error) {\n    return false;` },
  { file: SPOOL, name: `run #77: the throw stops the sweep at once`, from: `function noteFault(fault: SweepFault | undefined, error: unknown): void {\n  if (fault === undefined || fault.code !== null) return;`, to: `function noteFault(fault: SweepFault | undefined, error: unknown): void {\n  if (fault === undefined || fault.code !== null) return;\n  if (!['ENOENT', 'ENOTEMPTY'].includes(String((error as { code?: unknown }).code))) throw error;` },
  // Review run #76, Alex's ruling: a reader keeps the folders of the sessions it reads fresh.
  { file: SPOOL, name: `run #76: retention keeps nothing fresh`, from: `  keepFresh(panes, keep, nowMs, fault);\n`, to: `` },
  { file: SPOOL, name: `run #76: keepFresh sets the spool file`, from: `      if (lstatSync(dir).isDirectory()) lutimesSync(dir, at, at);`, to: `      if (lstatSync(dir).isDirectory()) lutimesSync(join(dir, SPOOL_FILE), at, at);` },
  { file: DASH, name: `run #76: a failed sweep is not recorded`, from: `      this.sweepFault = errorCode(error);\n`, to: `` },
  { file: DASH, name: `run #76: a good sweep keeps the failure`, from: `      sweep(now, keep);\n      this.sweepFault = null;\n`, to: `      sweep(now, keep);\n` },
  { file: DASH, name: `run #76: the failure carries its message`, from: `  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(code) ? code : 'error';`, to: `  return error instanceof Error ? error.message : 'error';` },
  // Alex 2026-12-12, the third scroll lag: key frames held to KEY_DRAW_MS; an equal frame is not written again.
  { file: TTY, name: `scroll lag: every key draws a frame`, from: `    if (moved) drawSoon();`, to: `    if (moved) draw();` },
  { file: TTY, name: `scroll lag: a held key draw is dropped`, from: `    else keyDraw = io.later(guarded(draw), wait);`, to: `    else return;` },
  { file: TTY, name: `scroll lag: an equal frame is written`, from: `    if (painted === lastRows) return;\n`, to: `` },
  {
    file: TTY,
    name: `scroll lag: stop leaves the held draw`,
    from: `    attempt(() => keyDraw?.cancel());\n`,
    to: ``,
    equivalent: `The held draw runs through \`guarded\`, which returns once the view is over, so a draw left queued writes nothing; the cancel only frees the timer, as \`pending\`'s does.`,
  },
  { file: TTY, name: `scroll lag: a resize skips an equal frame`, from: `  const onResize = guarded(() => {\n    lastRows = undefined;\n`, to: `  const onResize = guarded(() => {\n` },
  // D314: the `h` offer (install, and since review run #45 the re-pin, offered and never automatic) and `upgradeDue`.
  { file: INTERACT, name: `D314: h is no key`, from: `  h: 'hooks',\n`, to: `` },
  { file: INTERACT, name: `D314: h moves the cursor`, from: `  if (key === 'hooks') return ui;\n`, to: `` },
  { file: INTERACT, name: `run #45: an h among other bytes installs`, from: `(press !== 'hooks' || chunk === 'h')`, to: `true` },
  { file: TTY, name: `D314: no offer is drawn`, from: `    if (this.offer?.kind === 'ready') return [HOOKS_OFFER];\n`, to: `` },
  { file: TTY, name: `D314: an npx copy is offered h`, from: `    if (this.offer?.kind === 'global') return [HOOKS_NEED_GLOBAL];\n`, to: `    if (this.offer?.kind === 'global') return [HOOKS_OFFER];\n` },
  { file: TTY, name: `D314: h installs over drift`, from: `return this.offerable ? 'install' :`, to: `return this.hookState !== 'ok' ? 'install' :` },
  { file: TTY, name: `D314: dead entries get no offer`, from: `    return this.hookState === 'none' || this.hookState === 'dead';`, to: `    return this.hookState === 'none';` },
  { file: TTY, name: `D314: the state is read a tick later`, from: `    this.hookState = 'none';\n    this.refresh();\n`, to: `` },
  { file: TTY, name: `D314: a refused h is forgotten`, from: `    this.refusedWith = done.ok ? null : done.text;`, to: `    this.refusedWith = null;` },
  { file: TTY, name: `D314: a throwing install ends the view`, from: `    try {\n      done = offer.install();\n    } catch {`, to: `    try {\n      done = offer.install();\n    } finally {}\n    if (false) {` },
  { file: TTY, name: `D314: the follower ignores h`, from: `    if (action === 'hooks') {\n      this.surround.installHooks();\n      return;\n    }\n    const last = this.last;`, to: `    const last = this.last;` },
  { file: TTY, name: `run #45: h trusts the last tick`, from: `    if (offer?.kind !== 'ready') return;\n    this.refresh();\n`, to: `    if (offer?.kind !== 'ready') return;\n` },
  { file: TTY, name: `run #45: a refusal outlives running hooks`, from: `    if (this.hookState === 'ok' || this.hookState === 'drift' || this.hookState === 'outdated') this.refusedWith = null;\n`, to: `` },
  { file: TTY, name: `run #45: any refused is offered a re-pin`, from: `    return this.hookState === 'refused' && this.upgradeFrom !== undefined;`, to: `    return this.hookState === 'refused';` },
  { file: TTY, name: `run #45: the upgrade is never asked`, from: `    else if (before !== 'refused' && this.offer?.kind === 'ready') this.upgradeFrom = this.offer.upgrade?.();\n`, to: `` },
  { file: TTY, name: `run #45: the re-pin offer is not drawn`, from: `    return [this.refusedWith !== null ? HOOKS_NOT_REPINNED : HOOKS_REPIN];`, to: `    return [HOOK_REFUSED];` },
  { file: TTY, name: `run #45: refused is not said`, from: `    if (!this.repinnable) return [HOOK_REFUSED];\n`, to: `    if (!this.repinnable) return [];\n` },
  { file: DASH, name: `D314: the dashboard passes h to the row`, from: `    if (action === 'hooks') {\n      this.surround.installHooks();\n      return;\n    }\n    const inside = this.entered;`, to: `    const inside = this.entered;` },
  { file: DASH, name: `D314: the dashboard has no offer`, from: `this.clock(), options.hookOffer);`, to: `this.clock());` },
  { file: INSTALL, name: `D314: any version is due`, from: `return same && from !== '' && from !== ver ? from : undefined;`, to: `return same && from !== '' ? from : undefined;` },
  { file: INSTALL, name: `D314: another node's entries are re-pinned`, from: `e.node !== '' && e.node === target.node && e.script`, to: `e.node !== '' && e.script` },
  { file: INSTALL, name: `D314: another package's entries are re-pinned`, from: ` && e.script === target.script && e.signature.ver === from);`, to: ` && e.signature.ver === from);` },
  { file: INSTALL, name: `D314: one event is enough`, from: `  if (found.length < EVENTS.length) return undefined;\n  const [first] = found as [Parsed, ...Parsed[]];\n  const from = first.signature.ver;`, to: `  if (found.length < 1) return undefined;\n  const [first] = found as [Parsed, ...Parsed[]];\n  const from = first.signature.ver;` },
  { file: INSTALL, name: `D314: a /1 entry is due`, from: `found.every((e) => e.legacy !== true && e.node !== '' &&`, to: `found.every((e) => e.node !== '' || e.legacy === true) && found.every((e) => e.legacy === true ||` },
  { file: INSTALL, name: `D314: mixed versions are due`, from: `e.script === target.script && e.signature.ver === from);`, to: `e.script === target.script);` },
  { file: RUN, name: `run #45: an npx copy is offered an install`, from: `if (checked.refusal === 'not_global' || checked.refusal === 'prefix_mismatch') return { kind: 'global' };`, to: `if (checked.refusal === 'prefix_mismatch') return { kind: 'global' };` },
  { file: RUN, name: `run #46: a refused copy is offered h`, from: `    return { kind: 'refused', reason: refusalWords(checked) };\n  }\n  const target = checked.target;`, to: `    return { kind: 'global' };\n  }\n  const target = checked.target;` },
  { file: RUN, name: `run #46: the refusal is misnamed`, from: `      return \`\${what} writable by its group or others\`;`, to: `      return \`\${what} owned by another user\`;` },
  { file: TTY, name: `run #46: a refused copy says code changed`, from: `    if (this.offer?.kind === 'refused') return [{ kind: 'drift', text: \`hooks refused: \${this.offer.reason}\` }];\n`, to: `` },
  { file: TTY, name: `run #46: a refused copy with no hooks says only no hooks`, from: `    if (this.offer?.kind === 'refused') return [HOOKS_NEED_FIX];\n`, to: `` },
  { file: TTY, name: `run #46: the press trusts the cached upgrade`, from: `    if (this.hookState === 'refused') this.upgradeFrom = offer.upgrade?.();\n`, to: `` },
  { file: RUN, name: `run #45: the offer names no upgrade`, from: `        return read.ok ? install.upgradeDue(read.value, target, install.versionOf(where.packageDir)) : undefined;`, to: `        return undefined;` },
  { file: RUN, name: `run #45: install skips the D150 refusal`, from: `  if (install.repinRefused(read.value, signature)) return { ok: false, text: \`not installed: \${REPIN_REFUSED}\` };\n`, to: `` },
  // R3-2 (main spec §11.1, D316): Adapter A.
  { file: ADAPTER, name: `R3-2: an agent whose spawn was not seen is read`, from: `carry.agents[id] : undefined;`, to: `carry.agents[id] : { name: 'unknown', task: '', cwd: '', turns: [], spent: {} };` },
  { file: ADAPTER, name: `R3-2: a spawn heard twice starts twice`, from: `    if (known !== undefined) return { carry, made: [] };\n`, to: `` },
  { file: ADAPTER, name: `R3-2: a turn's end counts its steps again`, from: `const left = less(spentOf(event.usage), agent.spent[event.turnId] ?? NONE);`, to: `const left = spentOf(event.usage);` },
  { file: ADAPTER, name: `R3-2: a lost step's spend is dropped`, from: `if (anything(left)) made.push(`, to: `if (false) made.push(` },
  { file: ADAPTER, name: `R3-2: a turn's steps are not summed`, from: `const sum = plus(known.spent[event.turnId] ?? NONE, spent);`, to: `const sum = spent;` },
  { file: ADAPTER, name: `R3-2: an abort is not an interrupt`, from: `event.reason === 'aborted' ? { interrupted: true } : {}`, to: `{}` },
  { file: ADAPTER, name: `R3-2: an API error is unsaid`, from: `  if (event.reason === 'error') made.push(`, to: `  if (false) made.push(` },
  { file: ADAPTER, name: `R3-2: a wake is not read`, from: `known.turns.length === 0 ? [] :`, to: `true ? [] :` },
  { file: ADAPTER, name: `R3-2: the spawn's own run is a wake`, from: `known.turns.length === 0 ? [] :`, to: `false ? [] :` },
  { file: ADAPTER, name: `R3-2: a turn heard twice wakes twice`, from: `      if (known.turns.includes(event.turnId)) return { carry, made: [] };\n`, to: `` },
  { file: ADAPTER, name: `R3-2: spend drawn at the step's end`, from: `const at = Math.min(Math.max(event.first, event.from), event.t);`, to: `const at = event.t;` },
  { file: ADAPTER, name: `R3-2: a step's span is dropped`, from: `const span = { from_ms: Math.min(event.from, at), to_ms: event.t };`, to: `const span = {};` },
  { file: ADAPTER, name: `R3-2: spend is estimated`, from: `accuracy: 'exact'`, to: `accuracy: 'estimated'` },
  { file: ADAPTER, name: `R3-2: a path is carried whole`, from: `path: relative(path, agent.cwd)`, to: `path` },
  { file: ADAPTER, name: `R3-2: no file is touched`, from: `  if (op !== undefined && typeof path === 'string' && path !== '') {`, to: `  if (false) {` },
  { file: ADAPTER, name: `R3-2: ids lose the adapter's mark`, from: `:A:\${key}`, to: `:\${key}` },
  { file: ADAPTER, name: `R3-2: a blank agent id is an agent`, from: `typeof id !== 'string' || id === '' || id === 'session'`, to: `typeof id !== 'string' || id === 'session'` },
  { file: ADAPTER, name: `R3-2: the session member is an agent`, from: `typeof id !== 'string' || id === '' || id === 'session'`, to: `typeof id !== 'string' || id === ''` },
  { file: ADAPTER, name: `R3-2: a blank type is a name`, from: `name: name === '' ? 'unknown' : name,`, to: `name,` },
  { file: ADAPTER, name: `R3-2: a blank task is a summary`, from: `const task = agent.task !== '' ?`, to: `const task = true ?` },
  { file: ADAPTER, name: `R3-2: a bad count is taken`, from: `Number.isFinite(n) && n > 0 ? Math.floor(n) : 0`, to: `Number.isFinite(n) ? n : 0` },
  { file: ADAPTER, name: `R3-2: a step that spent nothing is an event`, from: `      if (!anything(spent)) return { carry, made: [] };\n`, to: `` },
  { file: ADAPTER, name: `R3-2: a blank end reason is kept`, from: `clean(event.reason || 'unknown', 60)`, to: `clean(event.reason, 60)` },
  { file: ADAPTER, name: `R3-2: the carry is changed in place`, from: `  return { agents: { ...carry.agents, [id]: agent } };`, to: `  (carry.agents as Record<string, AgentCarry>)[id] = agent;\n  return carry;` },
  { file: CATCH_UP, name: `R3-3: a half-written last line is read`, from: `const end = input.text.lastIndexOf('\\n');`, to: `const end = input.text.length;` },
  { file: CATCH_UP, name: `R3-3: a line that does not parse goes uncounted`, from: `      if (kinds.length === 0) skipped += 1;\n`, to: `` },
  { file: CATCH_UP, name: `R3-3: the start goes unnamed`, from: `isStart(line) && joined !== undefined ? { ...base, joined } : base`, to: `base` },
  { file: CATCH_UP, name: `R3-3: every line is named a start`, from: `isStart(line) && joined !== undefined ? { ...base, joined } : base`, to: `joined !== undefined ? { ...base, joined } : base`, equivalent: `normalize reads joined only where it makes agent_spawned, from a plain user line (spawned(), src/normalize.ts); on any other line it is never read, so no event changes. Kept to say the name is the start's alone, as Ingest's isStart has it.` },
  { file: CATCH_UP, name: `R3-3: no message is marked with its last stamp`, from: `for (const record of marked(records)) stages.push(record);`, to: `for (const record of records) stages.push(record);` },
  { file: CATCH_UP, name: `R3-3: the name is kept raw`, from: `return clean(name === '' ? 'unknown' : collapse(name), 128);`, to: `return name;` },
  { file: LINES, name: `run #47: a tool result is a start`, from: `return line['type'] === 'user' && !blocksOf(line).some((b) => b['type'] === 'tool_result');`, to: `return line['type'] === 'user';` },
  { file: CATCH_UP, name: `R3-3: a finished agent is not finished`, from: `finished && input.metaMtimeMs !== undefined`, to: `false` },
  { file: CATCH_UP, name: `R3-3: the finish comes after the lines`, from: `  const stages: (LineRecord | FinishedRecord)[] =\n    finished && input.metaMtimeMs !== undefined\n      ? [{ event: 'Finished', t_recv: input.metaMtimeMs / 1000, payload: { session_id: input.session, agent_id: input.agent } }]\n      : [];`, to: `  const stages: (LineRecord | FinishedRecord)[] = [];` },
  { file: CATCH_UP, name: `R3-3: the carry is not carried`, from: `    carry = next.carry;\n    for (const event of next.events)`, to: `    for (const event of next.events)` },
  { file: CATCH_UP, name: `R3-3: the cap is not $.fs.read's`, from: `export const TRANSCRIPT_CAP = 4 * 1024 * 1024;`, to: `export const TRANSCRIPT_CAP = 8 * 1024 * 1024;` },
  { file: PANE_R3, name: `R3-4 D320: a state glyph in agent text is kept`, from: `  return text.replace(STATE_GLYPHS, NEUTRAL);`, to: `  return text;` },
  { file: PANE_R3, name: `R3-4 D320: ~ is not a state glyph`, from: `const STATE_GLYPHS = /[⏸⚠~]/gu;`, to: `const STATE_GLYPHS = /[⏸⚠]/gu;` },
  { file: PANE_R3, name: `R3-4 D320: the name is not neutralised`, from: `typeof v === 'string' ? neutral(v) : v`, to: `v` },
  { file: PANE_R3, name: `R3-4 D316: a caught-up agent does not say so`, from: "task_summary: caught ? `${CAUGHT_UP}${task}` : task", to: `task_summary: task` },
  { file: PANE_R3, name: `R3-4: an over-cap agent's tokens are not short`, from: `skipped: new Map(over.map(([id]) => [id, 1]))`, to: `skipped: new Map()` },
  { file: PANE_R3, name: `R3-4: the view line offers the terminal's keys`, from: `notices: heldNotices(held), keys: false };`, to: `notices: heldNotices(held) };` },
  { file: PANE_R3, name: `R3-4: no archetype binds an unthemed agent`, from: `archetypes: ARCHETYPES };`, to: `archetypes: new Map() };` },
  {
    file: PANE_R3,
    name: `R3-4: a wide character's right half is drawn as a cell`,
    from: "      if (chars[x] === '') continue;\n",
    to: "",
    equivalent: "compose's `put` gives a right half (`''`) its left half's mark and `set` blanks both halves together (src/compose.ts), so the half joins its left's run and adds no text. The one mark whose character is not the cell's own, a sprite cell's, is one cell wide on a narrow half-block (`paintedRow`, src/open_pane.ts). The skip stays as the guard should a later path mark the halves apart (full mutant pass, 2026-12-20).",
  },
  { file: PANE_R3, name: `R3-4: neighbouring cells never split by style`, from: `      if (key !== null && hereKey !== key) {`, to: `      if (false) {` },
  { file: PANE_R3, name: `R3-4: a run is not cleaned at the last step`, from: `  const shown = clean(text, Number.MAX_SAFE_INTEGER);`, to: `  const shown = text;`, equivalent: `every cell reaching runsOf passed clean in compose (src/compose.ts, "Every character on screen passes clean here"), so a second clean changes nothing; kept as the last-step guard §7.4 asks for, should a later path bypass compose.` },
  { file: PANE_R3, name: `R3-4 D321: a page move is a row`, from: `  if (size >= page) return`, to: `  if (false) return` },
  { file: PANE_R3, name: `R3-4 D321: an overshoot is not clamped first`, from: `scroll: Math.min(ui.scroll ?? 0, last) };`, to: `scroll: ui.scroll ?? 0 };` },
  { file: PANE_R3, name: `R3-4 D321: the page is the whole pane`, from: `  return open === undefined ? 1 : Math.max(1, open.h - 2);`, to: `  return open === undefined ? 1 : Math.max(1, open.h);` },
  { file: PANE_R3, name: `R3-4 D321: the Buttons overflow the body`, from: `    if (used + need > cols) break;`, to: `` },
  { file: PANE_R3, name: `R3-4 D321: open is offered with a pane open`, from: `b.action === 'open' ? !opened && last.plan.placements.length > 0`, to: `b.action === 'open' ? last.plan.placements.length > 0` },
  { file: PANE_R3, name: `R3-4: trailing blank rows are drawn`, from: `  while (end > 1 && (runs[end - 1] as readonly Run[]).every`, to: `  while (false && (runs[end - 1] as readonly Run[]).every` },
  { file: PANE_R3, name: `R3-4: the label is not the folder's slug`, from: `  return clean(cwd.replace(/[^A-Za-z0-9]/g, '-'), 128);`, to: `  return clean(cwd, 128);` },
  { file: PANE_R3, name: `R3-4 D321: next and prev are offered with one agent`, from: `  const moves = last.order.length > 1;`, to: `  const moves = true;` },
  { file: PRESS, name: `R3-4: an open pane walks only the drawn panes`, from: `  const ids = opened ? last.order : drawn;`, to: `  const ids = drawn;` },
  { file: PRESS, name: `R3-4: a stale cursor is kept`, from: `drawn.includes(ui.cursor) ? ui.cursor : last.cursor;`, to: `true ? ui.cursor : last.cursor;` },
  // R3-5 (a): reports in the in-session pane.
  { file: BODY, name: `R3-5: a held cut is not said`, from: `return held.bytes > BODY_CAP && view.lines.length > 0 ?`, to: `return false && view.lines.length > 0 ?` },
  { file: BODY, name: `R3-5: a held body answers any source`, from: `if (asked !== undefined && asked !== held.source) return`, to: `if (false) return` },
  { file: BODY, name: `R3-5: capped cuts inside a character`, from: `while (end > 0 && ((encoded[end] as number) & 0xc0) === 0x80) end -= 1;`, to: `` },
  { file: BODY, name: `R3-5: capped reports the cut size`, from: `return { text: new TextDecoder().decode(encoded.subarray(0, end)), bytes: encoded.length };`, to: `return { text: new TextDecoder().decode(encoded.subarray(0, end)), bytes: end };` },
  { file: BODY, name: `R3-5: digestOf hashes the UTF-16 length`, from: `return { bytes: encoded.length, sha256:`, to: `return { bytes: text.length, sha256:` },
  { file: BODY, name: `R3-5: reportReady's locator is the agent alone`, from: "locator: `${session}/${agent}`, source };", to: "locator: agent, source };" },
  { file: PANE_R3, name: `R3-5: a running agent's pane shows a body`, from: `if (!stopped && derive(agent, now).signal !== 'stalled') return new Map();`, to: `` },
  { file: PANE_R3, name: `R3-5: an over-cap agent's pane says nothing of the cap`, from: "if (!listed && caught?.over === true) return new Map([[open, { label: `${BODY_HEADS.unavailable}: ${OVER_CAP_BODY}`, lines: [] }]]);", to: `` },
  { file: PANE_R3, name: `R3-5: a stopped agent's body ignores the fact's source`, from: `const asked = stopped ? (agent.report?.source ?? undefined) : undefined;\n  return new Map([[open, heldView(`, to: `const asked = undefined;\n  return new Map([[open, heldView(` },
  { file: PANE_R3, name: `R3-5: the frame gets no bodies`, from: `, heldBodies(held, facts, seat.ui.selected, seat.now));`, to: `);` },
  { file: CATCH_UP, name: `R3-5: catch-up keeps no body`, from: `const body = read.ok ? { ...read.body, ...capped(read.body.text) } : null;`, to: `const body = null;` },
  { file: CATCH_UP, name: `R3-5: a caught-up agent is never done`, from: `done: life !== undefined && stoppedLife(life),`, to: `done: false,` },
  { file: CATCH_UP, name: `R3-5: a report is timed by its stop, not its last line`, from: `reportAt: (read.ok ? read.body.lastMs : null) ??`, to: `reportAt: null ??` },

  // R3-5 (b): ⏸ and the R3 spool, and both R1 readers taking it.
  { file: ASKS, name: `R3-5 D319: any call ends an ask`, from: `if (how.kind === 'call' && (ended || ask.key !== how.key)) return ask;`, to: `if (how.kind === 'call' && ended) return ask;` },
  { file: ASKS, name: `R3-5 D319: a call ends every open ask`, from: `if (how.kind === 'call' && (ended || ask.key !== how.key)) return ask;`, to: `if (how.kind === 'call' && ask.key !== how.key) return ask;` },
  { file: ASKS, name: `R3-5 D319: a request ends an ask asked after it`, from: `if (ask.cleared !== null || ask.t > t) return ask;`, to: `if (ask.cleared !== null) return ask;` },
  { file: ASKS, name: `R3-5: an ended ask makes no answer`, from: `      if (ask.cleared !== null) out.push(`, to: `      if (false) out.push(` },
  { file: ASKS, name: `R3-5: the ask cap is not kept`, from: `if (count(asks) >= ASKS_CAP) return`, to: `if (false) return` },
  { file: ASKS, name: `R3-5: input key order changes the digest`, from: `      .sort()\n`, to: `` },
  { file: ASKS, name: `R3-5 D317: spool lines out of time order`, from: `  payloads.sort((a, b) => a.t - b.t);\n`, to: `` },
  { file: ASKS, name: `R3-5 D317: the main thread's asks are not written`, from: `  for (const a of asks.main) if (a.cleared === null) ask(null, a);
`, to: `` },
  { file: ASKS, name: `R3-5 D318: a held record is written unchecked`, from: `const line = Number.isFinite(t) && t > 0 ? spoolRecord(payload, t) : undefined;`, to: `const line = \`\${JSON.stringify({ event: payload['hook_event_name'], t_recv: t / 1000, payload })}\\n\`;` },
  { file: PANE_R3, name: `R3-5: an ask makes an agent not drawn`, from: `Object.entries(asks.agents).filter(([id]) => drawn.has(id))`, to: `Object.entries(asks.agents)` },
  { file: PANE_R3, name: `R3-5: asks are not folded`, from: `    out.push(...askEvents({ ...asks, agents: shown }, ''));\n`, to: `` },
  { file: PANE_R3, name: `R3-5 D124: waits are not vouched for`, from: `return { tokens: true, hooks: true,`, to: `return { tokens: true, hooks: false,` },
  { file: PANE_R3, name: `R3-5 D317: a refused spool is not said`, from: `...(asks.spool === 'none' || asks.spool === 'written' ? [] : [{ kind: asks.spool === 'no-data' ? 'hooks' : 'drift', text: spool[asks.spool] }]),`, to: `` },
  { file: INGEST, name: `R3-5: only the first spool is read`, from: `.map(spoolReader);`, to: `.slice(0, 1).map(spoolReader);` },
  { file: INGEST, name: `R3-5: a restart leaves the other spools where they were`, from: `this.spools = this.spools.map((spool, k) => (reads[k]?.restarted === true ? spool : spoolReader(spool.path)));`, to: `` },
  { file: ROWS, name: `R3-5 run #48: a spool with no standing prompt wipes the other's`, from: `      if (cached !== undefined) append(prompts, cached.prompts);
`, to: `      if (cached !== undefined) append(prompts, cached.prompts);
      if (cached !== undefined && cached.prompts.length === 0) prompts.length = 0;
` },
  { file: SPOOL, name: `R3-5 D317: R3's spool is not among a session's`, from: `return hooks === undefined || r3 === undefined ? [] : [hooks, r3];`, to: `return hooks === undefined || r3 === undefined ? [] : [hooks];` },
  // Review run #48's fixes on R3-5.
  { file: ASKS, name: `run #48 F9: an agent id is read through the prototype`, from: `  return Object.hasOwn(asks.agents, who) ? asks.agents[who] : undefined;`, to: `  return asks.agents[who];` },
  { file: ASKS, name: `run #48 P6: answered asks stay in the spool`, from: `for (const a of list) if (a.cleared === null) ask(who, a);`, to: `for (const a of list) ask(who, a);` },
  { file: ASKS, name: `run #48: the main thread's asks never end`, from: `  const list = who === null ? asks.main : listOf(asks, who);`, to: `  const list = who === null ? undefined : listOf(asks, who);` },
  { file: ASKS, name: `run #48: an answer in the ask's millisecond is not moved on`, from: `t_ms: Math.max(ask.cleared, ask.t + 1)`, to: `t_ms: ask.cleared` },
  { file: WHOLE, name: `#67: a rewrite is never seen`, from: `!whole.subarray(0, this.last.length).equals(this.last)`, to: `false` },
  { file: WHOLE, name: `#67: a shared buffer is kept as what was read`, from: `Buffer.from(whole)`, to: `whole` },
  { file: INGEST, name: `run #48 F4: the follower reads its spools as append-only`, from: `path.endsWith(SPOOL_R3_FILE) ? new Whole(path) : new Tail(path)`, to: `new Tail(path)` },
  { file: SPOOL, name: `run #48 F2: a reader's start makes no data root`, from: `  // one and never makes a folder itself (R3-5, run #48 F2). Housekeeping like the rest: its failure stops nothing.\n  ensureDataRoot(panes);\n`, to: `  // one and never makes a folder itself (R3-5, run #48 F2). Housekeeping like the rest: its failure stops nothing.\n` },
  { file: SPOOL, name: `run #48 F2: the data root takes the umask`, from: `  return ensureDir(dataRoot(panes));\n}`, to: `  try {\n    mkdirSync(dataRoot(panes), { recursive: true });\n  } catch {\n    return false;\n  }\n  return true;\n}` },
  { file: SPOOL, name: `run #48 F3: retention leaves the pane's files`, from: `  return removed + sweepR3(panes, nowMs, olderThanMs, keep, fault);`, to: `  return removed;` },
  { file: SPOOL, name: `run #48 F3: the pane's file in a session folder is left`, from: `    for (const name of [SPOOL_FILE, HOOK_FAILED_FILE, SPOOL_R3_FILE]) {\n      const file = join(dir, name);`, to: `    for (const name of [SPOOL_FILE, HOOK_FAILED_FILE]) {\n      const file = join(dir, name);` },
  { file: SPOOL, name: `run #48 F3: a kept session's pane file is swept`, from: `|| keep.has(id)) continue;\n    try {`, to: `) continue;\n    try {` },
  { file: SPOOL, name: `run #48 F3: the pane's file is aged alone, not with its session`, from: `nowMs - (sessionTime(panes, id) ?? lstatSync(join(root, entry.name)).mtimeMs) < olderThanMs`, to: `nowMs - lstatSync(join(root, entry.name)).mtimeMs < olderThanMs` },
  { file: PANE_R3, name: `run #48 P4: a lost ask is not said`, from: "    ...(lost > 0 ? [{ kind: 'source', text: `${lost} ask${lost === 1 ? '' : 's'} lost` }] : []),\n", to: `` },
  { file: PANE_R3, name: `run #48 F2: no data root says nothing`, from: `    'no-data': 'prompts show here only, until agent-pane runs in a shell',\n`, to: `` },
  // U20a-1: the shipped data (spec D326 to D328).
  { file: FOLD, name: `U20a-1 D328: the start record is not joined to profiles.json`, from: `  return { ...agent, identity: withProfile(identity) };`, to: `  return { ...agent, identity };` },
  { file: FOLD, name: `U20a-1 D328: the join overwrites the start record's own fields`, from: "const type = identity['agent_type'] != null ? {} : { agent_type: row.agent_type };", to: "const type = { agent_type: row.agent_type };" },
  { file: FOLD, name: `U20a-1 D328: the join drops the profile`, from: "const profile = identity['profile'] != null || row.profile === undefined ? {} : { profile: row.profile };", to: "const profile = {};" },
  { file: FOLD, name: `U20a-1 D328: the join reads through the prototype`, from: `  const row = typeof name === 'string' ? PROFILES.get(name) : undefined;`, to: `  const row = typeof name === 'string' ? (Object.fromEntries(PROFILES) as Record<string, (typeof PROFILES extends ReadonlyMap<string, infer P> ? P : never) | undefined>)[name] : undefined;` },
  { file: PANE_R3, name: `U20a-1 D327: the in-session pane draws no shipped theme`, from: `themes: SHIPPED_CANDIDATES, archetypes: ARCHETYPES };`, to: `themes: [], archetypes: ARCHETYPES };` },
  { file: ARCHETYPES_TS, name: `U20a-1 D326: only the default archetype binds`, from: `  [...BODIES.keys()].map(`, to: `  [...BODIES.keys()].filter((type) => type === 'default').map(` },
  { file: CHECK, name: `U20a-1 D292: validate says nothing of the rung`, from: `    lines.push(bindLine(checked.theme));
`, to: `` },
  { file: CHECK, name: `U20a-1 D292: a known name reads as unknown`, from: `    return row === undefined
`, to: `    return row !== null
` },
  // U20a-2: sprites drawn and the look rule (spec §8.7, D293, D328).
  { file: OPEN_PANE, name: `U20a-2 D328: every agent draws the default body`, from: `const body = (header.body !== null ? BODIES.get(header.body) : undefined) ?? BODIES.get('default') ?? [];`, to: `const body = BODIES.get('default') ?? [];` },
  { file: OPEN_PANE, name: `U20a-2 D328: the theme's emblem is not drawn`, from: `const drawn = sprite(body, header.emblem, header.sprite.mood, header.sprite.second);`, to: `const drawn = sprite(body, null, header.sprite.mood, header.sprite.second);` },
  { file: STYLE_TS, name: `U20a-2: a two-role cell draws whole`, from: "return bottom === null || !same(top, bottom) ? '\u2580' : '\u2588';", to: "return bottom === null ? '\u2580' : '\u2588';" },
  { file: OPEN_PANE, name: `U20a-2: waiting does not alternate`, from: "const drawn = sprite(body, header.emblem, header.sprite.mood, header.sprite.second);", to: "const drawn = sprite(body, header.emblem, header.sprite.mood, 0);" },
  { file: OPEN_PANE, name: `U20a-2 D293: the source is never dropped`, from: `[[id, \`by \${look.rung}\`, ...(look.source === null ? [] : [SOURCE_WORDS[look.source]])], [id, \`by \${look.rung}\`], [id]]`, to: `[[id, \`by \${look.rung}\`, ...(look.source === null ? [] : [SOURCE_WORDS[look.source]])], [id]]` },
  { file: OPEN_PANE, name: `U20a-2 D293: the id is cut to the width`, from: `?? id, 'muted');`, to: `?? id.slice(0, width), 'muted');` },
  { file: PAINT, name: `U20a-2 D293: the open pane has no look rule`, from: `[...underBand(tree, surface, look, open), lookRule(header.look, width)]`, to: `[...underBand(tree, surface, look, open)]` },
  { file: RESOLVE, name: `U20a-2 D293: a typed archetype reads as no match`, from: `if (typed !== undefined) return { theme: typed, rung: 'archetype', source: 'shipped' };`, to: `if (typed !== undefined) return { theme: typed, rung: null, source: null };` },
  { file: STYLE_TS, name: `U20a-2: a split cell's lower half is not drawn behind it`, from: "const back = char === '\u2580' && bottom !== null ? bottom : ground;", to: "const back = ground;" },
  { file: STYLE_TS, name: `U20a-2: a sprite on the terminal takes the dropped accent`, from: "return palette !== null && palette.kept[depth] ? palette.accent : SPRITE_INK;", to: "return palette !== null ? palette.accent : SPRITE_INK;" },
  { file: STYLE_TS, name: `U20a-2: NO_COLOR draws a split cell as written`, from: "{ char: halves.top !== null && halves.bottom !== null ? '\u2588' : halfBlock(halves.top, halves.bottom), style: {} }", to: "{ char: halfBlock(halves.top, halves.bottom), style: {} }" },
  { file: COMPOSE, name: `U20a-2: a sprite cell is settled as ink`, from: `        if (!('paint' in mark) || mark.paint === undefined) marks[x] = spriteOf(mark.halves);\n        continue;\n`, to: `` },
  { file: OPEN_PANE, name: `U20a-2: standard draws no sprite`, from: `  if (width < CARD_FLOOR) return headLines(header, width);\n  const room`, to: `  return headLines(header, width);\n  const room` },
  { file: PAINT, name: `U20a-2: standard draws the text header`, from: `(tree.tier === STANDARD_TIER ? standardHead(region, width) : headLines(region, width))`, to: `headLines(region, width)` },
  // U20b: a theme's icon (spec §8.7 `icon`, D331-D333).
  { file: SPRITE, name: `U20b D332: a role tie goes to the earlier role`, from: `if (n > most || (n === most && rank > held)) {`, to: `if (n > most || (n === most && rank > held && held === 0)) {` },
  { file: SPRITE, name: `U20b D332: a tie with empty stays empty`, from: `const rank = role === null ? 0 : RANK[role];`, to: `const rank = role === null ? 9 : RANK[role];` },
  { file: SPRITE, name: `U20b D332: the 12×12 is the icon's top-left quarter`, from: `const role = big[y * step + dy]?.[x * step + dx] ?? null;`, to: `const role = big[y + dy]?.[x + dx] ?? null;` },
  { file: SPRITE, name: `U20b D332: muted outranks nothing`, from: `{ accent: 1, ink: 3, muted: 4 }`, to: `{ accent: 1, ink: 3, muted: 0 }` },
  { file: SPRITE, name: `U20b D331: the icon is drawn at 12 only`, from: `return cellsOf(rolesOf(icon, ICON_SIZE));`, to: `return cellsOf(iconSmall(icon));` },
  {
    file: SPRITE,
    name: `U20b: a row is read whole before it is cut`,
    from: `return Array.from(line.slice(0, size * 2)).slice(0, size);`,
    to: `return Array.from(line).slice(0, size);`,
  },
  { file: CHECK, name: `U20b: validate never says an icon's accent and ink draw alike`, from: `if (paintsBoth(theme, 'accent', 'ink')) lines.push(`, to: `if (false) lines.push(` },
  { file: OPEN_PANE, name: `U20b D331: the icon is never drawn`, from: `  if (header.icon !== null) {\n    // One layer`, to: `  if (header.icon !== null && SPRITE_COLS < 0) {\n    // One layer` },
  { file: OPEN_PANE, name: `U20b D331: a grid focus draws the 24×24 too`, from: `surface.open === true && header.icon !== null`, to: `header.icon !== null` },
  { file: OPEN_PANE, name: `U20b D331: the 24×24 from 45, the card's measure`, from: `export const ICON_BESIDE = ICON_COLUMN_AT + H_FLOOR;`, to: `export const ICON_BESIDE = ICON_COLUMN_AT + STATE_RESERVE;` },
  { file: OPEN_PANE, name: `U20b D331: the column does not move beside the 24×24`, from: `const at = size + GAP.length;`, to: `const at = COLUMN_AT;` },
  { file: OPEN_PANE, name: `U20b D331: the 24×24 is cut to six rows`, from: `for (let row = 0; row < Math.max(art.length, column.length); row += 1) {`, to: `for (let row = 0; row < Math.max(SPRITE_ROWS, column.length); row += 1) {` },
  { file: LAYOUT, name: `U20b D331: an empty icon draws a blank`, from: `return icon === null || icon.rows.length === 0 ? null : icon;`, to: `return icon;` },
  { file: FRAME, name: `U20b D331: the open pane is not told it is open`, from: `...(placement.scroll !== undefined ? { open: true } : {})`, to: `` },
  // PC-5 (Alex 2026-12-23): what a new user is told; D345: a guess is information.
  { file: VIEW_LINE, name: `PC-5 D345: a guess takes a fault's turn`, from: `export const INFO: readonly string[] = ['hooks', 'guess', 'dropped', 'overridden'];`, to: `export const INFO: readonly string[] = ['hooks', 'dropped', 'overridden'];` },
  { file: VIEW_LINE, name: `PC-5 D345: a guess ranks ahead of the hooks offer`, from: `'report', 'hooks', 'guess', 'dropped', 'overridden']`, to: `'report', 'guess', 'hooks', 'dropped', 'overridden']` },
  { file: BINDING, name: `PC-5 D345: a guess is a bind fault`, from: `const GUESSED: Notice = { kind: 'guess',`, to: `const GUESSED: Notice = { kind: 'bind',` },
  { file: TTY, name: `PC-5: h that worked says nothing`, from: `this.hooksOnSince = done.ok && this.hooksNow === 'ok' ? 'new' : null;`, to: `this.hooksOnSince = null;` },
  { file: TTY, name: `PC-5: hooks on never goes`, from: `if (shown >= 0 && shown < HOOKS_ON_MS) return [HOOKS_ON];`, to: `if (shown >= 0) return [HOOKS_ON];` },
  { file: TTY, name: `PC-5: a clock stepped back holds hooks on up`, from: `if (shown >= 0 && shown < HOOKS_ON_MS) return [HOOKS_ON];`, to: `if (shown < HOOKS_ON_MS) return [HOOKS_ON];` },
  { file: TTY, name: `PC-5: hooks on is said while they no longer run`, from: `if (this.hooksOnSince === null || this.hookState !== 'ok') return [];`, to: `if (this.hooksOnSince === null) return [];` },
  { file: TTY, name: `PC-5: follow never says hooks on`, from: `      ...this.surround.justOn(wallMs),
`, to: `` },
  { file: TTY, name: `PC-5: the dashboard never says hooks on`, from: `    ...surround.justOn(wallMs),
`, to: `` },
  { file: TTY, name: `PC-5: the refusal's own words for the line are dropped`, from: `this.refusedLine = done.ok ? null : (done.line ?? null);`, to: `this.refusedLine = null;` },
  { file: TTY, name: `PC-5: h is offered over hooks that are on`, from: `return this.offerable && this.offer?.kind === 'ready';`, to: `return this.offer?.kind === 'ready';` },
  { file: TTY, name: `PC-5: h is offered by a copy that can't install`, from: `return this.offerable && this.offer?.kind === 'ready';`, to: `return this.offerable;` },
  { file: RUN, name: `PC-5: a missing settings folder is an I/O error`, from: `  if (!existsSync(dirname(where.settings))) return { ok: false, text: NO_SETTINGS_FOLDER, line: NO_SETTINGS_FOLDER_LINE };
`, to: `` },
  { file: RUN, name: `PC-5: the missing folder has no words for the line`, from: `, text: NO_SETTINGS_FOLDER, line: NO_SETTINGS_FOLDER_LINE };`, to: `, text: NO_SETTINGS_FOLDER };` },
  { file: COMMAND, name: `PC-5: Node 20 passes`, from: `export const NODE_FLOOR = 22;`, to: `export const NODE_FLOOR = 20;` },
  { file: COMMAND, name: `PC-5: a Node version that can't be read is refused`, from: `return major === undefined || Number(major) >= NODE_FLOOR`, to: `return Number(major) >= NODE_FLOOR` },
  { file: COMMAND, name: `PC-5: an empty listing forgets one of two filters`, from: `if (filters.since && filters.folder) return`, to: `if (false) return` },
  { file: ROWS, name: `PC-5: an unlisted folder counts as none`, from: `this.any = met || failed.size > 0;`, to: `this.any = met;` },
  { file: ROWS, name: `PC-5: a session outside the window counts as none`, from: `this.any = met || failed.size > 0;`, to: `this.any = found.length > 0 || failed.size > 0;` },
  { file: VIEW, name: `PC-5: a day's window is told to try a day`, from: `empty.windowMs < DAY_MS ?`, to: `empty.windowMs <= DAY_MS ?` },
  { file: VIEW, name: `PC-5: no sessions yet reads as none in the window`, from: `const said = empty.older
`, to: `const said = empty.older || true
` },
  { file: VIEW, name: `PC-5: the empty list never offers h`, from: `return empty.offer ? [...said,`, to: `return false ? [...said,` },
  { file: DASH, name: `PC-5: the dashboard never learns there are none`, from: `older: discovery.any ?? true`, to: `older: true` },
  { file: DASH, name: `PC-5: the empty list offers h whatever the hooks`, from: `offer: this.surround.offered,`, to: `offer: true,` },
  { file: FRAME, name: `PC-5: no subagents is said while replaying`, from: `if (facts.instances.size === 0 && !status.replaying) {`, to: `if (facts.instances.size === 0) {` },
  { file: FRAME, name: `PC-5: an ended session is still waiting for subagents`, from: `noAgents(gone !== null, status`, to: `noAgents(false, status` },
  { file: FRAME, name: `PC-5: the long form is cut where the short one fits`, from: `return cells(long) <= room ? long :`, to: `return cells(long) <= room + 200 ? long :` },
  // PC-7 (Alex 2026-12-23): what a fault says, and theme faults on the dashboard.
  { file: INSTALL, name: `PC-7: an unreadable settings file is drift`, from: `if (this.refused) return 'unreadable';`, to: `if (this.refused) return 'drift';` },
  { file: TTY, name: `PC-7: the dashboard is silent on unreadable settings`, from: `    ...(state === 'unreadable' ? [HOOK_UNREADABLE] : []),`, to: `` },
  { file: TTY, name: `PC-7: follow is silent on unreadable settings`, from: `      ...(hookState === 'unreadable' ? [HOOK_UNREADABLE] : []),`, to: `` },
  { file: TTY, name: `PC-7: the frame never learns agent files are missing`, from: `agentsUnfound: pipeline.agentsUnfound`, to: `agentsUnfound: false` },
  { file: FRAME, name: `PC-7: missing agent files read as no subagents yet`, from: `unfound ? NO_AGENTS.unfound : ended`, to: `ended` },
  { file: DASH, name: `PC-7: the header leaves out theme faults`, from: `...(this.options.themeNotices ?? []).filter(({ kind }) => kind === 'theme')`, to: `` },
  { file: DASH, name: `PC-7: the header takes every theme notice`, from: `.filter(({ kind }) => kind === 'theme')`, to: `` },
  { file: CHECK, name: `PC-7: a theme kept out still says loads`, from: `    if (loads) lines[0] = \`\${name}: valid, but not loaded\`;`, to: `` },
  { file: CHECK, name: `PC-7: a theme that is not valid is called valid`, from: `    if (loads) lines[0] = \`\${name}: valid`, to: `    lines[0] = \`\${name}: valid` },
  { file: CHECK, name: `PC-7: preview always points at validate`, from: `return more ? \`\${reason}; agent-pane`, to: `return true ? \`\${reason}; agent-pane` },
  { file: CHECK, name: `PC-7: preview never points at validate`, from: `return more ? \`\${reason}; agent-pane`, to: `return false ? \`\${reason}; agent-pane` },
  { file: 'src/cli.ts', name: `PC-7: a missing module is an internal error`, from: `=== 'ERR_MODULE_NOT_FOUND'`, to: `=== 'NEVER'` },
  { file: INGEST, name: `PC-7: one skipped line is plural`, from: `transcript line\${skipped === 1 ? '' : 's'} skipped`, to: `transcript lines skipped` },
  { file: INGEST, name: `PC-7: one refused file is plural`, from: `file\${this.refused === 1 ? '' : 's'} can't`, to: `files can't` },
  // Review runs #55 to #57: settings kept, h only as offered, and nothing claimed that can't be seen.
  { file: INSTALL, name: `run #55: a misshapen hooks value is overwritten`, from: `  return !isObject(hooks) || EVENTS.some(`, to: `  return EVENTS.some(` },
  { file: INSTALL, name: `run #55: a misshapen event is overwritten`, from: `  return !isObject(hooks) || EVENTS.some((event) => hooks[event] !== undefined && !Array.isArray(hooks[event]));`, to: `  return !isObject(hooks);` },
  { file: RUN, name: `run #55: install never asks the shape`, from: `  if (install.hooksMisshapen(read.value)) return { ok: false, text: SETTINGS_REFUSED.hooks_shape };\n`, to: `` },
  { file: INSTALL, name: `run #56: the watch ignores disableAllHooks`, from: `    if (this.disabled) return 'disabled';`, to: `` },
  { file: INSTALL, name: `run #56: any disableAllHooks value turns hooks off`, from: `settings['disableAllHooks'] === true`, to: `settings['disableAllHooks'] !== undefined` },
  { file: RUN, name: `run #56: install never says the hooks are disabled`, from: `disabled: install.hooksDisabled(read.value)`, to: `disabled: false` },
  { file: TTY, name: `run #56: the dashboard is silent on disableAllHooks`, from: `    ...(state === 'disabled' ? [HOOKS_DISABLED] : []),\n`, to: `` },
  { file: TTY, name: `run #56: follow is silent on disableAllHooks`, from: `      ...(hookState === 'disabled' ? [HOOKS_DISABLED] : []),\n`, to: `` },
  { file: TTY, name: `run #55: h acts with its offer off screen`, from: `if (this.keyAct === null || this.keyAct !== this.keyDrawn) return;`, to: `if (this.keyAct === null) return;` },
  { file: TTY, name: `run #55: h re-pins where it offered an install`, from: `if (this.keyAct === null || this.keyAct !== this.keyDrawn) return;`, to: `if (this.keyAct === null || this.keyDrawn === null) return;` },
  { file: TTY, name: `run #55: colour hides the offer from h`, from: `row.replace(SGR, '').includes(text)`, to: `row.includes(text)` },
  { file: TTY, name: `run #55: a follower never says what it drew`, from: `    this.surround.drew(rows);\n`, to: `` },
  { file: DASH, name: `run #55: the dashboard never says what it drew`, from: `    this.surround.drew(rows, LIST_HOOKS_OFFER);`, to: `` },
  { file: DASH, name: `run #55: the empty list's offer does not count`, from: `this.surround.drew(rows, LIST_HOOKS_OFFER);`, to: `this.surround.drew(rows);` },
  { file: TTY, name: `run #57: the re-pin offer drops its condition`, from: `text: 'if you just upgraded, h re-pins hooks'`, to: `text: 'version changed · h re-pins hooks'` },
  { file: TTY, name: `run #57: refused hooks still see prompts`, from: `['none', 'dead', 'refused', 'disabled']`, to: `['none', 'dead', 'disabled']` },
  { file: VIEW, name: `run #57: nothing waiting is claimed with hooks off`, from: `view.promptsUnseen === true ? PROMPTS_UNSEEN : W.nothingWaiting`, to: `W.nothingWaiting` },
  { file: DASH, name: `run #57: a session the pane records counts as unseen`, from: `row.state !== 'ended' && listed[at]?.found.paneSpool !== true`, to: `row.state !== 'ended'` },
  { file: DASH, name: `run #57: an empty list claims nothing waits`, from: `const unseen = rows.length === 0 || rows.some(`, to: `const unseen = rows.some(` },
  { file: DASH, name: `run #57: an ended session counts as unseen`, from: `row.state !== 'ended' && listed[at]?.found`, to: `listed[at]?.found` },
  { file: ROWS, name: `run #57: the pane's file is not noticed`, from: `paneSpool: stats[1]?.stat !== undefined`, to: `paneSpool: false` },
  { file: ROWS, name: `run #57: the settings hooks' file passes for the pane's`, from: `paneSpool: stats[1]?.stat`, to: `paneSpool: stats[0]?.stat` },
  { file: SPOOL, name: `run #55: a reader leaves the pane's file unprotected`, from: ` && r3Time(panes, id) !== undefined) mkdirSync(dir, { mode: 0o700 });`, to: ` && false) mkdirSync(dir, { mode: 0o700 });` },
  { file: SPOOL, name: `run #55: a folder is made for a session with no record`, from: ` && r3Time(panes, id) !== undefined) mkdirSync(dir`, to: `) mkdirSync(dir` },
  { file: SESSIONS, name: `run #55: sessions go by the transcript alone`, from: `[...agentFiles(session), ...spoolsOf(session.id)]`, to: `[]` },
  { file: SESSIONS, name: `run #55: sessions ignore the spools`, from: `[...agentFiles(session), ...spoolsOf(session.id)]`, to: `[...agentFiles(session)]` },
  { file: SESSIONS, name: `run #55: an unreadable folder is no fault`, from: `if (code !== 'ENOENT') failed?.(`, to: `if (false) failed?.(` },
  { file: SESSIONS, name: `run #55: a missing store is a fault`, from: `if (code !== 'ENOENT') failed?.(`, to: `failed?.(` },
  { file: COMMAND, name: `run #55: nothing listed for a fault exits 0`, from: `code: shown === 0 ? 2 : 0 }`, to: `code: 0 }` },
  { file: COMMAND, name: `run #55: uninstall exits 0 with records left`, from: `hook-failed files yourself\`, code: 2 };`, to: `hook-failed files yourself\`, code: 0 };` },
  { file: SPOOL, name: `PC-8: the machine marker outlives an uninstall`, from: `if (lstatSync(marker, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(marker);`, to: `` },
  { file: SPOOL, name: `PC-8: a linked marker is deleted`, from: `if (lstatSync(marker, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(marker);`, to: `if (lstatSync(marker, { throwIfNoEntry: false }) !== undefined) unlinkSync(marker);` },
  { file: SPOOL, name: `PC-8: a dotfile-managed panes folder is removed`, from: `[dataRoot(root), panes, uluops]`, to: `[dataRoot(root), root, uluops]` },
  { file: SPOOL, name: `PC-8: ~/.uluops is left behind empty`, from: `[dataRoot(root), panes, uluops]`, to: `[dataRoot(root), panes]` },
  { file: SPOOL, name: `PC-8: a link in place of a folder is a fault`, from: `if (lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true) rmdirSync(dir);`, to: `rmdirSync(dir);` },
  { file: SPOOL, name: `PC-8: a marker that would not go is no fault`, from: `unlinkSync(marker);\n  } catch (error) {\n    noteFault(fault, error);`, to: `unlinkSync(marker);\n  } catch (error) {\n    void error;` },
  { file: SESSIONS, name: `PC-8: a missing config folder is not gone`, from: `throwIfNoEntry: false }) === undefined;`, to: `throwIfNoEntry: false }) === null;` },
  { file: SESSIONS, name: `PC-8: another fault reads as gone`, from: `  } catch {\n    return false;\n  }\n}\n\nexport function realpathOrSelf`, to: `  } catch {\n    return true;\n  }\n}\n\nexport function realpathOrSelf` },
  { file: COMMAND, name: `PC-8: a missing config folder reads as no sessions`, from: `if (configGone) return`, to: `if (false) return` },
  { file: COMMAND, name: `PC-8: uninstall names the wrong settings.json`, from: `const settings = \`\${configDir ? '$CLAUDE_CONFIG_DIR' : '~/.claude'}/settings.json\`;`, to: `const settings = '~/.claude/settings.json';` },
  { file: VIEW, name: `PC-8: the empty list hides why`, from: `if (empty.configGone === true) return`, to: `if (false) return` },
  { file: DASH, name: `PC-8: the dashboard never asks for the folder`, from: `configGone: this.options.configGone?.() ?? false`, to: `configGone: false` },
  // Ship run #58: one question in both spools, reads that throw, a freeze, a deleted folder.
  { file: INGEST, name: `#58: both spools' copies are two prompts`, from: `if (!a.at.has(spool) && apart <= ASK_TWIN_MS`, to: `if (false && apart <= ASK_TWIN_MS` },
  { file: INGEST, name: `#58: one spool's two prompts are one`, from: `if (!a.at.has(spool) && apart`, to: `if (apart` },
  { file: INGEST, name: `#58: any two copies are one, however far apart`, from: `apart <= ASK_TWIN_MS && `, to: `` },
  { file: INGEST, name: `#58: a restart forgets which copy stood`, from: `for (const ask of asks) ask.read.clear();`, to: `asks.length = 0;` },
  { file: INGEST, name: `#58: a restart reads every prompt as taken`, from: `for (const ask of asks) ask.read.clear();`, to: `void asks;` },
  { file: INGEST, name: `#58: another tool's prompt is a copy`, from: `JSON.stringify([who, tool, n])`, to: `JSON.stringify([who, n])` },
  { file: INGEST, name: `#58: another agent's prompt is a copy`, from: `JSON.stringify([who, tool, n])`, to: `JSON.stringify([tool, n])` },
  { file: WHOLE, name: `#58: a spool that can't be read throws`, from: `    } catch {\n      return { ...none, mtimeMs, refusal: 'unreadable' };\n    } finally {`, to: `    } finally {` },
  { file: SPOOL, name: `#58: a session not kept fresh is not said`, from: `      // (ship run #58). Gone is no fault.\n      noteFault(fault, error);`, to: `      void error;` },
  { file: SESSIONS, name: `#58: a deleted folder throws`, from: `  try {\n    return process.cwd();\n  } catch {\n    return undefined;\n  }`, to: `  return process.cwd();` },
  { file: BINDING, name: `#58: a deleted folder guesses`, from: `if (cwd === undefined) return refuse('cwd_gone');`, to: `if (cwd === undefined) return refuse('no_session');` },
  { file: ROWS, name: `#68: one read dismisses a prompt`, from: `if (now - row.unasked < DISMISS_AFTER_MS) return false;`, to: `` },
  { file: ROWS, name: `#68: asking again keeps the wait`, from: `    if (settled !== undefined && asking(settled.needs)) {\n      row.unasked = undefined;`, to: `    if (settled !== undefined && asking(settled.needs)) {` },
  { file: ROWS, name: `#68: a row waiting on a second read is dropped`, from: `    if (row.unasked !== undefined) return true;`, to: `` },
  { file: ROWS, name: `#68: a pane that has gone still counts`, from: ` && this.screened.get(stats[1].path)?.closed !== true`, to: `` },
  { file: INGEST, name: `#68: a plugin turned off ends the session`, from: `if (payload['reason'] !== PANE_OFF) this.paneEnd`, to: `this.paneEnd` },
  { file: INGEST, name: `#68: the pane's end silences the hooks' question`, from: `!more && !this.hooksAsked`, to: `!more` },
  { file: INGEST, name: `#68: the hooks' own end leaves the pane's held`, from: `if (!pane) this.hooksAsked = event === 'PermissionRequest';`, to: `if (!pane && event === 'PermissionRequest') this.hooksAsked = true;` },
  { file: INGEST, name: `#68: a pane's end outlives the file it was in`, from: `      this.paneEnd = null;\n      this.hooksAsked = false;`, to: `      this.hooksAsked = false;` },
  { file: INGEST, name: `#68: a report pairs the last id, not the first`, from: `open ??= id`, to: `open = id` },
  { file: REPORT, name: `#68: only the first step of a transcript is read`, from: `({ more } = read);`, to: `more = false;` },
  { file: INSTALL, name: `#68: a folder in dist is signed over`, from: `!entry.isFile() || entry.name`, to: `entry.name` },
  { file: INSTALL, name: `#68: a package.json in dist is signed over`, from: `return !entry.isFile() || entry.name.toLowerCase() === 'package.json';`, to: `return !entry.isFile();` },
  { file: INSTALL, name: `#68: the hook runs beside a folder in dist`, from: `if(!e.isFile()||e.name`, to: `if(e.name` },
  { file: INSTALL, name: `#68: the hook runs beside a package.json in dist`, from: `if(!e.isFile()||e.name.toLowerCase()==="package.json")throw 0;`, to: `if(!e.isFile())throw 0;` },
  { file: INSTALL, name: `#68: the watch re-hashes for a .js only`, from: `        parts.push(\`\${name}:`, to: `        if (name.endsWith('.js')) parts.push(\`\${name}:` },
  { file: INSTALL, name: `#68: a versioned Homebrew node is refused`, from: `linked || (pkg.endsWith(sep + PACKAGE) && isUnder(node, join(prefix, 'Cellar')))`, to: `linked` },
  { file: INSTALL, name: `#58: hooks install skips the work-tree fence in a deleted folder`, from: `if (cwd === undefined) return refuse('cwd_gone');\n  const tree = workTreeOf(cwd);`, to: `const tree = cwd === undefined ? undefined : workTreeOf(cwd);` },
  { file: TABLE, name: `#58: each line of a refused table is tried as a start`, from: `if (found !== undefined) asWritten = found.end;`, to: `` },
  { file: TABLE, name: `#58: a table of any size is laid out`, from: `if (!fits || cost > room) return`, to: `if (!fits) return` },
  { file: TABLE, name: `#62: each table has the whole limit`, from: `      room -= found.cost;\n`, to: `` },
  { file: TABLE, name: `#62: a long heading costs no more than its columns`, from: `(read.length + 1) * heading.length`, to: `(read.length + 1) * head.length` },
  { file: TABLE, name: `#65: a table that costs all that is left is refused`, from: `cost > room`, to: `cost >= room` },
  { file: WHOLE, name: `#67: a file past the cap is read`, from: `size > SPOOL_R3_CAP`, to: `false` },
  { file: WHOLE, name: `#67: half a line is taken as one`, from: `now.subarray(0, now.lastIndexOf(NEWLINE) + 1)`, to: `now` },
  { file: ASKS, name: `#65: ended asks fill the cap`, from: `count(held) >= ASKS_CAP ? standing(held) : held`, to: `held` },
  { file: ASKS, name: `#65: an ask with no time is written`, from: `Number.isFinite(t) && t > 0 ? spoolRecord(payload, t) : undefined`, to: `spoolRecord(payload, t)` },
  { file: PANE_R3, name: `#65: a missing data root is a warning`, from: `asks.spool === 'no-data' ? 'hooks' : 'drift'`, to: `'drift'` },
  { file: PANE_R3, name: `#65: a failed spool write says nothing`, from: `    failed: 'agent-pane in a shell may miss these prompts: the write failed',\n`, to: `` },
  { file: RUN, name: `#65: install signs without the owner guard`, from: `install.signatureOf(checked.target, install.ownerGuard)`, to: `install.signatureOf(checked.target)` },
  { file: TABLE, name: `#64: a table of no rows draws nothing`, from: `  if (table.rows.length === 0) return table.head.flatMap((name) => wrap(name, width));\n`, to: `` },
  { file: TABLE, name: `#58: a table of any width is laid out`, from: `let fits = head.length <= MAX_COLUMNS;`, to: `let fits = true;` },
  { file: INGEST, name: `#60: the spools' tool names are compared as cut`, from: `? toolKey(payload['tool_name']) : null`, to: `? payload['tool_name'] : null` },
  { file: INGEST, name: `#60: a start's tool name is compared whole`, from: `name: toolKey(name), t });`, to: `name, t });` },
  { file: PAINT, name: `#61: the open pane's report is spread into one call`, from: `append(lines, [...underBand(tree, surface, look, open), lookRule(header.look, width)]);`, to: `lines.push(...underBand(tree, surface, look, open), lookRule(header.look, width));` },
  { file: CELLS, name: `#61: a long word's pieces are spread into one call`, from: `append(out, tail.slice(0, -1).map((piece) => indent + piece));`, to: `out.push(...tail.slice(0, -1).map((piece) => indent + piece));` },
];
