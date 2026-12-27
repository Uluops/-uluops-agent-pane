#!/usr/bin/env node
// Writes `profiles.json` from the UluOps ADL corpus (main spec D28, §8.4.3, U20a-1).
//
// The rendered agent files carry neither `agentType` nor `thinker`, so the pane can't learn an agent's archetype
// or family from what the harness runs. This maps each definition's name to `{agent_type, profile}`: `agent_type`
// is `agent.interface.agentType`, `profile` is `agent.cognitive_lens.thinker` where the definition has one. The
// file is committed; building or publishing never reads the corpus, so no sibling repo is needed (D28).
//
// The corpus is read as text, three keys by their indentation, because the package takes no YAML dependency for
// one maintainer script. That is narrow on purpose: a file must hold exactly one `agent:` block whose
// `interface:` names `name` and `agentType` once each, or the run is refused naming the file, rather than
// guessing. Only `udl/adl/v3/*.agent.yaml` is read, the corpus the agents are rendered from.
//
// The run prints which agents joined or left each profile and archetype against the committed file; the
// release's CHANGELOG records it, since a shipped profile theme outranks other sources' name themes (D169).
//
// Usage: npm run gen:profiles -- <uluops-agent-workflows checkout> [--check]
//   --check: write nothing; exit 1 when the committed file differs from what the corpus gives.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'profiles.json');
export const SPEC = 'agent-pane-profiles/0.1';

const scalar = (raw) => raw.trim().replace(/^(["'])(.*)\1$/, '$2');

/** `{name, agent_type, profile?}` from one ADL file's text, or a string naming why it can't be read. */
export function readDefinition(text) {
  const lines = text.split('\n');
  const at = (re) => lines.map((l, i) => (re.test(l) ? i : -1)).filter((i) => i >= 0);
  const agent = at(/^agent:\s*$/);
  if (agent.length !== 1) return `${agent.length} top-level agent: blocks`;
  // The `agent:` block runs to the next line at column 0 that isn't blank or a comment.
  let end = lines.length;
  for (let i = agent[0] + 1; i < lines.length; i += 1) if (/^[^\s#]/.test(lines[i])) { end = i; break; }
  const block = lines.slice(agent[0] + 1, end);
  const section = (name) => {
    const start = block.findIndex((l) => l === `  ${name}:`);
    if (start === -1) return null;
    const out = [];
    for (let i = start + 1; i < block.length && (/^ {4}/.test(block[i]) || /^\s*(#.*)?$/.test(block[i])); i += 1) out.push(block[i]);
    return out;
  };
  const one = (lines_, key) => {
    const hits = lines_.filter((l) => l.startsWith(`    ${key}:`));
    return hits.length === 1 ? scalar(hits[0].slice(`    ${key}:`.length)) : hits.length;
  };
  const iface = section('interface');
  if (iface === null) return 'no agent.interface';
  const name = one(iface, 'name');
  const type = one(iface, 'agentType');
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) return `agent.interface.name: ${name}`;
  if (typeof type !== 'string' || !/^[a-z][a-z-]*$/.test(type)) return `agent.interface.agentType: ${type}`;
  const lens = section('cognitive_lens');
  const thinker = lens === null ? 0 : one(lens, 'thinker');
  if (typeof thinker === 'number' && thinker > 1) return `${thinker} agent.cognitive_lens.thinker lines`;
  if (typeof thinker === 'string' && !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(thinker)) return `agent.cognitive_lens.thinker: ${thinker}`;
  return { name, agent_type: type, ...(typeof thinker === 'string' ? { profile: thinker } : {}) };
}

/** Who joined or left each group between two agent maps, as printable lines. */
export function changesOf(before, after) {
  const lines = [];
  for (const [key, label] of [['profile', 'profile'], ['agent_type', 'archetype']]) {
    const groups = new Set([...Object.values(before), ...Object.values(after)].map((a) => a[key]).filter(Boolean));
    for (const group of [...groups].sort()) {
      const was = new Set(Object.keys(before).filter((n) => before[n][key] === group));
      const now = new Set(Object.keys(after).filter((n) => after[n][key] === group));
      const joined = [...now].filter((n) => !was.has(n)).sort();
      const left = [...was].filter((n) => !now.has(n)).sort();
      if (joined.length > 0) lines.push(`${label} ${group}: joined ${joined.join(', ')}`);
      if (left.length > 0) lines.push(`${label} ${group}: left ${left.join(', ')}`);
    }
  }
  return lines;
}

function generate(corpus) {
  const dir = join(corpus, 'udl', 'adl', 'v3');
  if (!existsSync(dir)) throw new Error(`${dir}: not found (pass an uluops-agent-workflows checkout)`);
  const agents = {};
  const problems = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.agent.yaml')).sort()) {
    const got = readDefinition(readFileSync(join(dir, file), 'utf8'));
    if (typeof got === 'string') problems.push(`${file}: ${got}`);
    else if (Object.hasOwn(agents, got.name)) problems.push(`${file}: ${got.name} defined twice`);
    else agents[got.name] = got.profile === undefined ? { agent_type: got.agent_type } : { agent_type: got.agent_type, profile: got.profile };
  }
  if (problems.length > 0) throw new Error(`refused, nothing written\n  ${problems.join('\n  ')}`);
  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['-C', corpus, 'rev-parse', '--short', 'HEAD']).toString().trim();
    // AUDIT-OK(no_empty_catch): not a checkout: the commit stays unknown.
  } catch {}
  const sorted = Object.fromEntries(Object.keys(agents).sort().map((n) => [n, agents[n]]));
  return { spec: SPEC, source: { repo: 'uluops-agent-workflows', path: 'udl/adl/v3', commit }, agents: sorted };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const corpus = args.find((a) => !a.startsWith('--'));
  if (corpus === undefined) {
    console.error('usage: npm run gen:profiles -- <uluops-agent-workflows checkout> [--check]');
    process.exit(2);
  }
  let made;
  try { made = generate(resolve(corpus)); } catch (e) { console.error(`gen:profiles: ${e.message}`); process.exit(1); }
  const before = existsSync(OUT) ? readJson(OUT) : { agents: {} };
  const changes = changesOf(before.agents ?? {}, made.agents);
  const text = JSON.stringify(made, null, 2) + '\n';
  const n = Object.keys(made.agents).length;
  const withProfile = Object.values(made.agents).filter((a) => a.profile).length;
  if (args.includes('--check')) {
    const same = existsSync(OUT) && JSON.stringify({ ...before, source: undefined }) === JSON.stringify({ ...made, source: undefined });
    console.log(same ? `gen:profiles: profiles.json is current (${n} agents)` : `gen:profiles: profiles.json is stale:\n  ${changes.join('\n  ') || 'changed fields'}`);
    process.exit(same ? 0 : 1);
  }
  writeFileSync(OUT, text);
  console.log(`gen:profiles: ${n} agents, ${withProfile} with a profile, from ${made.source.commit}`);
  for (const line of changes) console.log(`  ${line}`);
}
