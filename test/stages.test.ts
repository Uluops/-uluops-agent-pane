// What holds across the stages, and no one stage's tests can say: nothing impure gets in, and nothing
// grows a key. Stages are data in, data out (pipeline §1); the shell does the reading and the timing.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { derive } from '../src/derive.js';
import { foldAll, NO_FACTS, type AgentFacts } from '../src/fold.js';
import { EMPTY_CARRY, normalize, type Carry, type PaneEvent, type StageRecord } from '../src/normalize.js';

const root = new URL('../../', import.meta.url);
const STAGES = ['append', 'normalize', 'fold', 'derive', 'resolve', 'project', 'arrange', 'apply_layout', 'paint', 'regions', 'open_pane', 'compose', 'frame', 'default_layout', 'view_line', 'sanitize', 'cells', 'style', 'sprite', 'interact', 'table', 'recorder', 'wave', 'severity', 'words', 'spread', 'dashboard_view', 'shipped'];
const LOCAL = new Set(['./append.js', './gate.js', './ingest.js', './normalize.js', './fold.js', './derive.js', './sanitize.js', './cells.js', './arrange.js', './project.js', './resolve.js', './apply_layout.js', './compose.js', './paint.js', './regions.js', './open_pane.js', './view_line.js', './style.js', './interact.js', './table.js', './recorder.js', './wave.js', './severity.js', './words.js', './sprite.js', './spread.js', './dashboard_view.js', './shipped.js']);
// D339: the one package a stage may import, by subpath only. It is pure, has no runtime dependency, and is
// copied into the plugin (D337), so a stage that imports it still runs anywhere the core runs.
const THEME = /^@uluops\/agent-pane-theme\/(?:colour|width|hidden|words)$/;
const CLOCKS = /\bDate\.|\bnew Date\b|\bperformance\.|\bprocess\.|\bMath\.random\b|\bconsole\.|\bsetTimeout\b|\bsetInterval\b|\brequire\(|\bfetch\(/;

/** Comments may talk about clocks. Code may not. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function impure(source: string): string[] {
  const body = code(source);
  const imports = [...body.matchAll(/from '([^']+)'/g)].map((m) => m[1] as string);
  return [
    ...imports.filter((from) => !LOCAL.has(from) && !THEME.test(from)).map((from) => `imports ${from}`),
    ...(CLOCKS.test(body) ? ['reaches outside'] : []),
    ...(/^(?:export )?(?:let|var) /m.test(body) ? ['keeps module memory'] : []),
    // `derive` reads time, and `frame` takes it only to hand it to `derive` and to build each `focus` pane's
    // life (recorder spec §6.4). No other stage may: `Surface.life` rests on that (D190).
    ...(takesClock(body) && !body.includes('export function derive(') && !body.includes('export function frame(') ? ['takes the clock'] : []),
  ];
}

/** A clock's names: `now`, `nowMs`, `wallMs`, `clock` and the like. A local `const now` (`normalize`'s token
 *  totals) and the drawn word `'now'` are not parameters, so neither counts. */
const CLOCK_NAME = /^(?:now|now[A-Z_]\w*|\w*Now|wall|wall[A-Z_]\w*|\w*Wall|clock|clock[A-Z_]\w*|\w*Clock)$/;

/** The parameter names of every function form: declarations, expressions, methods and arrows. A name is an
 *  identifier at a binding position, not after `.` or a type's `:`. */
function parameterNames(body: string): string[] {
  const lists = [
    ...[...body.matchAll(/\bfunction\b\s*\w*\s*(?:<[^>]*>)?\s*\(([^)]*)\)/g)].map((m) => m[1] as string),
    ...[...body.matchAll(/\(([^()]*)\)\s*(?::\s*[^=;{]+?)?\s*=>/g)].map((m) => m[1] as string),
    ...[...body.matchAll(/(?:^|[^\w.$])([A-Za-z_$][\w$]*)\s*=>/g)].map((m) => m[1] as string),
  ];
  return lists.flatMap((list) => [...list.matchAll(/(?<![.\w$])(?<!:\s*)([A-Za-z_$][\w$]*)\s*(?=[?]?\s*[:,=)}]|$)/g)].map((m) => m[1] as string));
}

/** A stage takes the clock when it reads one off an object (`ctx.now`, `performance.now()`) or names a
 *  parameter for one, whatever the function's form (recorder spec §6.10: the check matched only a
 *  declaration's parameter named `now`). */
const takesClock = (body: string) => /\.now\b/.test(body) || parameterNames(body).some((name) => CLOCK_NAME.test(name));

test('a stage imports only other stages, reads no clock, and keeps no module memory', () => {
  for (const stage of STAGES) {
    const source = readFileSync(new URL(`src/${stage}.ts`, root), 'utf8');
    assert.deepEqual(impure(source), [], stage);
  }
});

test('the purity check can fail', () => {
  assert.deepEqual(impure("import fs from 'node:fs';"), ['imports node:fs']);
  assert.deepEqual(impure('const now = Date.now();'), ['reaches outside', 'takes the clock']);
  assert.deepEqual(impure('const x = Math.random();'), ['reaches outside']);
  assert.deepEqual(impure('let seen = 0;'), ['keeps module memory']);
  // D339: the theme package by subpath passes; its validator root, a nested path and any other package do not.
  assert.deepEqual(impure("import { cells } from '@uluops/agent-pane-theme/width';"), []);
  assert.deepEqual(impure("import { validateTheme } from '@uluops/agent-pane-theme';"), ['imports @uluops/agent-pane-theme']);
  assert.deepEqual(impure("import x from '@uluops/agent-pane-theme/dist/colour.js';"), ['imports @uluops/agent-pane-theme/dist/colour.js']);
  assert.deepEqual(impure("import x from '@uluops/sprites/colour';"), ['imports @uluops/sprites/colour']);
  assert.deepEqual(impure('function viewLine(view, cols, now = 0) {}'), ['takes the clock']);
  // P-c2a1 (recorder spec §6.10): each form the old check missed.
  assert.deepEqual(impure('const end = ctx.now;'), ['takes the clock'], 'a clock read off an object');
  assert.deepEqual(impure('const t = Date.now();'), ['reaches outside', 'takes the clock'], 'Date.now() read below frame');
  assert.deepEqual(impure('export function life(span: Span, wallMs: number) {}'), ['takes the clock'], 'a parameter named otherwise');
  assert.deepEqual(impure('function life(span: Span, nowMs = 0) {}'), ['takes the clock'], 'a parameter named otherwise, with a default');
  assert.deepEqual(impure('const life = (span: Span, now: number): number => span.end;'), ['takes the clock'], 'an arrow function');
  assert.deepEqual(impure('const life = now => now;'), ['takes the clock'], 'a bare arrow parameter');
  assert.deepEqual(impure('function life({ start, now }: Span) {}'), ['takes the clock'], 'a destructured parameter');
  assert.deepEqual(impure('class P { life(view: View, clock: number) { return clock; } }'), [], 'a method is not a function form the check reads');
  // Not a clock: a local named `now` (normalize's token totals), the word the band draws, a field typed `now`.
  assert.deepEqual(impure("const now = tokensOf(usage); const word = 'now'; const n = (x: number, at: number) => x + at;"), []);
  assert.deepEqual(impure('// Date.now() in a comment is fine\n/* let x */'), []);
});

const SID = 'aaaaaaaa-0000-4000-8000-000000000001';
const at = (second: number) => new Date(Date.UTC(2026, 10, 7, 0, 0, second)).toISOString();
const line = (type: string, uuid: string, second: number, message: object, more: object = {}): StageRecord => ({
  event: 'line',
  session_id: SID,
  agent: 'a',
  line: { type, uuid, timestamp: at(second), message, ...more },
});
const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 };
const use = (id: string, name: string, input = {}) => ({ type: 'tool_use', id, name, input });
const result = (id: string) => ({ type: 'tool_result', tool_use_id: id });

/** One record for each kind of event `normalize` can make, each carrying every field it can. */
const EVERY_KIND: StageRecord[] = [
  {
    ...(line('user', 'u', 0, { content: 'go' }) as object),
    joined: { agent: { name: 'scout', agent_type: 'explorer', version: '1.0.0' }, task_summary: 'look' },
  } as unknown as StageRecord,
  line('assistant', 'a1', 1, { id: 'm1', model: 'claude-opus-5-5', usage, content: [use('t1', 'Read', { file_path: '/w/a.ts' })] }, { cwd: '/w' }),
  line('user', 'r1', 2, { content: [result('t1')] }, { permissionDecision: { source: 'user_temporary' } }),
  line('assistant', 'a2', 3, { id: 'm2', model: 'claude-opus-5-5', usage, content: [use('h', 'SubagentHandback')] }),
  line('user', 'r2', 4, { content: [result('h')] }),
  line('user', 'i', 5, { content: [{ type: 'text', text: '[Request interrupted by user]' }] }),
  line('assistant', 'e', 6, { id: 'm3', content: [] }, { isApiErrorMessage: true, error: 'server_error' }),
  { event: 'Finished', t_recv: 7, payload: { session_id: SID, agent_id: 'a' } },
  { event: 'PermissionRequest', t_recv: 8, payload: { session_id: SID, agent_id: 'a', tool_name: 'Bash' } },
  { event: 'SessionEnd', t_recv: 9, payload: { session_id: SID, reason: 'exit' } },
];

function eventsOf(records: readonly StageRecord[]): PaneEvent[] {
  let carry: Carry = EMPTY_CARRY;
  return records.flatMap((record) => {
    const next = normalize(record, carry);
    carry = next.carry;
    return next.events;
  });
}

test('every event normalize makes passes the closed event schema, so none can grow a key', () => {
  const schema = JSON.parse(readFileSync(new URL('schemas/event-0.3.schema.json', root), 'utf8')) as object;
  const validate = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
  const events = eventsOf(EVERY_KIND);
  const kinds = new Set(events.map((e) => e.type));
  for (const kind of ['agent_spawned', 'token_delta', 'file_touched', 'tool_call', 'agent_done', 'agent_error', 'blocked', 'session_ended']) {
    assert.ok(kinds.has(kind), `no ${kind} in the sample, so this proves nothing about it`);
  }
  assert.ok(events.some((e) => e.type === 'token_delta' && e.data['model'] === 'claude-opus-5-5'), 'no token_delta names a model, so this proves nothing about data.model');
  for (const event of events) assert.ok(validate(event), `${event.type}: ${JSON.stringify(validate.errors)}`);
});

test('facts and signals keep their shape: a new key has to be argued for here', () => {
  const report = {
    report_id: 'r',
    bytes: 1,
    sha256: '0'.repeat(64),
    store: 'transcript',
    locator: 'x',
    findings: 'unavailable',
  };
  const events = [
    ...eventsOf(EVERY_KIND),
    { ...(eventsOf(EVERY_KIND)[0] as PaneEvent), event_id: 'r', type: 'report_ready', data: report },
  ];
  const facts = foldAll(NO_FACTS, events);
  assert.deepEqual(Object.keys(facts).sort(), ['ends', 'instances', 'seen', 'skipped']);
  const agent = facts.instances.get('a') as AgentFacts;
  const keys = (doc: object) => Object.keys(doc).sort();
  assert.deepEqual(keys(agent), [
    // `trace` (recorder spec D184): the flight recorder's bounded record of when things happened. The
    // other facts keep totals and maxima, so nothing else can say when a write or the spend landed.
    // `model` (D283): the newest model a token_delta named, with its time, so arrival order can't change it.
    // `identity` can't hold it: a spawn record's spread merges into identity, and a newest model is a maximum.
    'blocks', 'error_kind', 'files', 'findings', 'id', 'identity', 'latest', 'life', 'model', 'report', 'tokens', 'tools', 'trace',
  ]);
  assert.deepEqual(keys(agent.trace), ['buckets', 'level']);
  const [, bucket] = agent.trace.buckets[0] ?? [0, {}];
  assert.deepEqual(keys(bucket), ['busy', 'ops', 'spend', 'starts']);
  assert.deepEqual(keys(agent.life), [
    // `stops` (recorder spec D213): `done_t` keeps the latest stop only, so a wake before it would be lost.
    // `user_t`, `assistant_t` (D277): two maxima say a request is open in any order, one nullable fact can't.
    // `line_t` (D281): `born_t` counts a hook's stamp too, so it can't say a transcript line was read.
    'act_t', 'answers', 'assistant_t', 'born_t', 'done_t', 'end_t', 'error_t', 'flag_t', 'interrupt_t', 'last_t', 'line_t', 'request_t', 'start_t', 'stops', 'ticks', 'user_t',
  ]);
  assert.deepEqual(keys(agent.tools), ['bash', 'count', 'mcp', 'open', 'other']);
  assert.deepEqual(keys(agent.report ?? {}), [
    // `cut` (D142): the block listed more than the 500 kept. `source` (recorder spec §6.6): the verdict's
    // prefix and the body's label are one value, so the fact has to keep it.
    'bytes', 'cut', 'findings', 'ready', 'ref', 'sha256_prefix', 'source', 'store', 'verdict_summary',
  ]);
  assert.deepEqual(keys(derive(agent, 1e13)), ['active', 'age_s', 'block_s', 'signal', 'tool_s']);
});

test('derive reads only the timing slice of the facts', () => {
  const agent = foldAll(NO_FACTS, eventsOf(EVERY_KIND)).instances.get('a') as AgentFacts;
  const slice = new Proxy(agent, {
    get(target, key, receiver) {
      if (key !== 'life' && key !== 'tools' && key !== 'blocks') throw new Error(`derive read ${String(key)}`);
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  assert.deepEqual(derive(slice, 1e13), derive(agent, 1e13));
});

/** Characters that change how source reads without changing how it runs ("Trojan Source"), or that no
 *  editor shows: bidi controls, every format character, separators, controls but the newline, private
 *  use. A test that needs one writes its escape. */
function hidden(source: string): string[] {
  return [...source.matchAll(/[\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu)].map((m) => `U+${(m[0].codePointAt(0) as number).toString(16).padStart(4, '0')}`);
}

test('no source or test file holds a raw bidi, invisible or control character', () => {
  const files = ['src', 'test'].flatMap((dir) =>
    readdirSync(new URL(`${dir}/`, root)).filter((name) => name.endsWith('.ts')).map((name) => `${dir}/${name}`),
  );
  assert.ok(files.length > 40, `walked ${files.length} files`);
  for (const file of files) assert.deepEqual(hidden(readFileSync(new URL(file, root), 'utf8')), [], file);
  // The check can fail: each kind is caught, and its escape is not.
  assert.deepEqual(hidden('a\u202eb \u200b \u2028 \ue000 \u0007 \u009b'), ['U+202e', 'U+200b', 'U+2028', 'U+e000', 'U+0007', 'U+009b']);
  assert.deepEqual(hidden("'\\u202e'"), []);
});
