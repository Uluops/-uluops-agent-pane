// U20a-1: the shipped data (main spec D326 to D328). The sprite studio's hand-off is held to its manifest, the
// generated module to its sources, the profile join to `profiles.json`, and the shipped themes to both front ends.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ARCHETYPES } from '../src/archetypes.js';
import { bindLine } from '../src/check.js';
import { foldAll, NO_FACTS, withProfile } from '../src/fold.js';
import type { PaneEvent } from '../src/normalize.js';
import { resolve, type Candidate } from '../src/resolve.js';
import { BODIES, PROFILES, SHIPPED_THEMES } from '../src/shipped.js';
import { validateTheme } from '@uluops/agent-pane-theme';
import { tempDir } from './tmp.js';

const root = new URL('../../', import.meta.url);
const at = (path: string) => fileURLToPath(new URL(path, root));
type Script = Record<string, (...args: never[]) => unknown>;
const script = async (name: string): Promise<Script> => (await import(new URL(`scripts/${name}`, root).href)) as Script;

interface Entry {
  readonly kind: 'bodies' | 'themes';
  readonly name: string;
  readonly sha256: string;
}

/** Every listed file whose bytes under `base` don't match the manifest, by the take script's own reading of it. */
async function drift(base: string): Promise<string[]> {
  const take = await script('take-handoff.mjs');
  const folders = take['FOLDERS'] as unknown as Record<string, string>;
  const manifest = JSON.parse(readFileSync(join(base, 'handoff-manifest.json'), 'utf8')) as unknown;
  const entries = (take['entriesOf'] as (m: unknown) => Entry[])(manifest);
  // Not vacuous. The count is the acknowledged manifest's (ACKNOWLEDGED below pins which one).
  assert.equal(entries.length, 64, 'seven bodies and 57 themes are listed');
  return entries.flatMap(({ kind, name, sha256 }) => {
    const bytes = readFileSync(join(base, folders[kind] as string, name));
    return `sha256:${createHash('sha256').update(bytes).digest('hex')}` === sha256 ? [] : [`${kind}/${name}`];
  });
}

test('D326: every committed hand-off file matches the manifest it came with', async () => {
  assert.deepEqual(await drift(at('.')), []);
  // Nothing else sits in the two folders: a stray file would ship (themes/) or compile in (archetypes/) unrecorded.
  const manifest = JSON.parse(readFileSync(at('handoff-manifest.json'), 'utf8')) as Record<string, object>;
  assert.equal(readdirSync(at('archetypes')).length, Object.keys(manifest['bodies'] ?? {}).length);
  assert.equal(readdirSync(at('themes')).length, Object.keys(manifest['themes'] ?? {}).length);
});

/** The manifest this package acknowledged (spec D326; `draft/sprite-studio` `7450a431`). A re-take changes it here
 *  and in D326 in the same change, with `@uluops/sprites` bumped to the release carrying it (FI-1, X-1). */
const ACKNOWLEDGED = 'sha256:85785ac44dfb52539120f9c4b9cca2962db8ae1e725c9b68bacf4fc237cd86a9';

test('D326 (FI-1): the committed manifest is the one acknowledged, so the three-way equality is with that manifest', () => {
  const bytes = readFileSync(at('handoff-manifest.json'));
  assert.equal(`sha256:${createHash('sha256').update(bytes).digest('hex')}`, ACKNOWLEDGED);
});

test('SG-1: the committed hand-off is all published and passed, and an unpublished or failed entry is refused', async () => {
  const take = await script('take-handoff.mjs');
  const unpassed = take['unpassed'] as (m: unknown) => string[];
  const manifest = JSON.parse(readFileSync(at('handoff-manifest.json'), 'utf8')) as { bodies: Record<string, Record<string, unknown>>; themes: Record<string, Record<string, unknown>> };
  assert.deepEqual(unpassed(manifest), []);
  const body = manifest.bodies['analyst'] as Record<string, unknown>;
  const theme = manifest.themes['socrates'] as Record<string, unknown>;
  const changed = (kind: 'bodies' | 'themes', name: string, entry: Record<string, unknown>) => unpassed({ ...manifest, [kind]: { ...manifest[kind], [name]: entry } });
  assert.deepEqual(changed('bodies', 'analyst', { ...body, published: false }), ['bodies/analyst: not published']);
  assert.deepEqual(changed('bodies', 'analyst', { ...body, gates: { ...(body['gates'] as object), window: 'fail' } }), ['bodies/analyst: a gate or the verdict did not pass']);
  assert.deepEqual(changed('themes', 'socrates', { ...theme, host: { verdict: 'fail' } }), ['themes/socrates: a gate did not pass']);
  assert.deepEqual(changed('themes', 'socrates', { ...theme, agent_pane_validate: 'refused' }), ['themes/socrates: a gate did not pass']);
});

test('D326 control: one changed byte in a theme is caught', async () => {
  const base = tempDir('ap-handoff-');
  for (const part of ['archetypes', 'themes', 'handoff-manifest.json']) cpSync(at(part), join(base, part), { recursive: true });
  const victim = join(base, 'themes', 'socrates.theme.json');
  writeFileSync(victim, readFileSync(victim, 'utf8').replace('"', ' "'));
  assert.deepEqual(await drift(base), ['themes/socrates.theme.json']);
});

test('D327: src/shipped.ts is what its sources generate; run `npm run gen:shipped` when this fails', async () => {
  const gen = await script('gen-shipped.mjs');
  const made = await (gen['shippedSource'] as (r?: string) => Promise<string>)();
  assert.equal(readFileSync(at('src/shipped.ts'), 'utf8'), made);
});

test('D327 control: a theme removed from the folder changes the generated module', async () => {
  const base = tempDir('ap-gen-');
  for (const part of ['profiles.json', 'archetypes', 'themes']) cpSync(at(part), join(base, part), { recursive: true });
  symlinkSync(at('dist'), join(base, 'dist'));
  rmSync(join(base, 'themes', 'socrates.theme.json'));
  const gen = await script('gen-shipped.mjs');
  const made = await (gen['shippedSource'] as (r?: string) => Promise<string>)(base);
  // The change is the theme removed, not any difference (run #50): Socrates' id leaves, the others stay.
  const ids = (source: string) => [...source.matchAll(/"theme_id":"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(made), ids(readFileSync(at('src/shipped.ts'), 'utf8')).filter((id) => id !== 'socrates'));
});

test('D327: a source that holds a comment terminator is escaped in the generated module (run #50)', async () => {
  const base = tempDir('ap-gen-esc-');
  for (const part of ['archetypes', 'themes']) cpSync(at(part), join(base, part), { recursive: true });
  symlinkSync(at('dist'), join(base, 'dist'));
  const profiles = JSON.parse(readFileSync(at('profiles.json'), 'utf8')) as { source?: Record<string, unknown> };
  writeFileSync(join(base, 'profiles.json'), JSON.stringify({ ...profiles, source: { ...profiles.source, repo: 'x*/y' } }));
  const gen = await script('gen-shipped.mjs');
  const made = await (gen['shippedSource'] as (r?: string) => Promise<string>)(base);
  assert.ok(made.includes('"x*\\/y"'), 'escaped');
  assert.ok(!made.includes('x*/y'), 'never raw');
});

test('D327: the compiled themes are the ones the folder holds, each valid, none binding a key another binds', () => {
  assert.deepEqual(SHIPPED_THEMES.map((t) => `${t.theme_id}.theme.json`).sort(), readdirSync(at('themes')).sort());
  for (const theme of SHIPPED_THEMES) assert.deepEqual(validateTheme(theme), [], theme.theme_id);
  const keys = SHIPPED_THEMES.map((t) => JSON.stringify(t.agent));
  assert.equal(new Set(keys).size, keys.length);
});

test('D326: seven archetype bodies, executor among them; an archetype theme for each, with no emblem', () => {
  assert.deepEqual([...BODIES.keys()].sort(), ['analyst', 'default', 'executor', 'explorer', 'forecaster', 'generator', 'validator']);
  for (const rows of BODIES.values()) {
    assert.equal(rows.length, 12);
    for (const row of rows) assert.match(row, /^[.b]{12}$/);
  }
  assert.deepEqual([...ARCHETYPES.keys()].sort(), [...BODIES.keys()].sort());
  for (const [type, theme] of ARCHETYPES) {
    assert.equal(theme.theme_id, `archetype/${String(type)}`);
    assert.equal(theme.sprite?.emblem, undefined);
  }
});

test('D28: profiles.json holds the corpus census: 275 agents, 154 with a profile, every type a body', () => {
  const doc = JSON.parse(readFileSync(at('profiles.json'), 'utf8')) as { spec: string; agents: Record<string, { agent_type: string; profile?: string }> };
  assert.equal(doc.spec, 'agent-pane-profiles/0.1');
  // Census pins, deliberately: a regenerated profiles.json changes them in the same commit, so the change is read
  // (gen:profiles prints who joined or left), never absorbed.
  assert.equal(PROFILES.size, 275);
  assert.equal([...PROFILES.values()].filter((p) => p.profile !== undefined).length, 154);
  for (const { agent_type } of PROFILES.values()) assert.ok(BODIES.has(agent_type), agent_type);
  assert.deepEqual(Object.keys(doc.agents).length, PROFILES.size);
});

test('D328: the join fills agent_type and profile for a corpus name, only where the start record has none', () => {
  assert.deepEqual(withProfile({ name: 'seneca-forecaster' }), { name: 'seneca-forecaster', agent_type: 'forecaster', profile: 'seneca' });
  assert.deepEqual(withProfile({ name: 'code-validator' }), { name: 'code-validator', agent_type: 'validator' });
  assert.deepEqual(withProfile({ name: 'scout' }), { name: 'scout' }, 'a name profiles.json lacks joins nothing');
  assert.deepEqual(withProfile({ name: '__proto__' }), { name: '__proto__' });
  assert.deepEqual(withProfile({ name: 'toString' }), { name: 'toString' });
  // The event contract's own fields (§4) win: an adapter that knows them says so.
  assert.deepEqual(withProfile({ name: 'seneca-forecaster', profile: 'mine' }), { name: 'seneca-forecaster', profile: 'mine', agent_type: 'forecaster' });
  assert.deepEqual(withProfile({ name: 'seneca-forecaster', agent_type: 'analyst' }), { name: 'seneca-forecaster', agent_type: 'analyst', profile: 'seneca' });
  // Null is not supplied (run #50): the join fills it, as it fills an absent one.
  assert.deepEqual(withProfile({ name: 'seneca-forecaster', agent_type: null, profile: null }), { name: 'seneca-forecaster', agent_type: 'forecaster', profile: 'seneca' });
});

const spawned = (name: string, id: string): PaneEvent =>
  ({ spec: 'agent-pane-event/0.3', event_id: id, t_ms: Number(id.slice(1)), session_id: 's', agent_instance_id: 'a1', type: 'agent_spawned', data: { agent: { name } } }) as unknown as PaneEvent;

test('D328: fold joins at the start record, and a later rename re-joins on the new name', () => {
  const facts = foldAll(NO_FACTS, [spawned('unknown', 'e1'), spawned('seneca-forecaster', 'e2')]);
  const identity = facts.instances.get('a1')?.identity;
  assert.equal(identity?.['name'], 'seneca-forecaster', 'not vacuous: the spawn folded');
  assert.equal(identity?.['agent_type'], 'forecaster');
  assert.equal(identity?.['profile'], 'seneca');
});

test('D328 with D169: a corpus agent binds its shipped profile theme; a stranger and an unthemed type take archetypes', () => {
  const shipped: Candidate[] = SHIPPED_THEMES.map((theme) => ({ source: 'shipped', theme }));
  const socrates = SHIPPED_THEMES.find((t) => t.agent?.profile === 'socrates');
  assert.ok(socrates !== undefined);
  assert.equal(resolve(withProfile({ name: 'socrates-analyst' }), shipped, ARCHETYPES), socrates);
  assert.equal(resolve(withProfile({ name: 'scout' }), shipped, ARCHETYPES).theme_id, 'archetype/default');
  // `executor` has a body and no shipped theme binds it, so it draws its archetype, not default's.
  assert.equal(resolve(withProfile({ name: 'issue-batcher' }), shipped, ARCHETYPES).theme_id, 'archetype/executor');
  // The person's own theme still beats the shipped one (D169).
  const mine: Candidate = { source: 'user', theme: { theme_id: 'mine', agent: { name: 'socrates-analyst' } } };
  assert.equal(resolve(withProfile({ name: 'socrates-analyst' }), [...shipped, mine], ARCHETYPES).theme_id, 'mine');
});

test('D292: validate reports the rung, as information, for names and profiles known and unknown', () => {
  assert.equal(bindLine({ theme_id: 'x', agent: { name: 'code-validator' } }), '  binds by name: code-validator (in the shipped profiles, archetype validator)');
  assert.equal(bindLine({ theme_id: 'x', agent: { name: 'scout' } }), '  binds by name: scout (not in the shipped profiles: your own agent, or a misspelled one)');
  assert.equal(bindLine({ theme_id: 'x', agent: { profile: 'nietzsche' } }), '  binds by profile: nietzsche (1 agent in the shipped profiles)');
  assert.equal(bindLine({ theme_id: 'x', agent: { profile: 'nobody' } }), '  binds by profile: nobody (no agent in the shipped profiles carries it)');
});

test('gen:profiles reads the three keys by indentation and refuses what it cannot read', async () => {
  const gen = await script('gen-profiles.mjs');
  const read = gen['readDefinition'] as (text: string) => unknown;
  const adl = (extra = '', lens = '') =>
    `# a comment\nagent:\n  interface:\n    name: seneca-forecaster\n    version: "1.0.6"\n    agentType: forecaster\n${extra}  behavior:\n    examples:\n      - agentType: analyst\n        name: nested\n${lens}`;
  assert.deepEqual(read(adl()), { name: 'seneca-forecaster', agent_type: 'forecaster' });
  assert.deepEqual(read(adl('', '  cognitive_lens:\n    thinker: "seneca"\n')), { name: 'seneca-forecaster', agent_type: 'forecaster', profile: 'seneca' });
  // Controls: each of these is refused with a reason, never guessed.
  assert.equal(typeof read(adl('    agentType: analyst\n')), 'string', 'a second agentType in interface');
  assert.equal(typeof read(`${adl()}agent:\n  interface:\n    name: x\n`), 'string', 'two agent blocks');
  assert.equal(typeof read(adl('', '  cognitive_lens:\n    thinker: "Not A Slug"\n')), 'string', 'a thinker that is not a profile key');
  assert.equal(typeof read('agent:\n  interface:\n    agentType: analyst\n'), 'string', 'no name');
});

test('gen:profiles prints who joined and left each profile and archetype', async () => {
  const gen = await script('gen-profiles.mjs');
  const changes = gen['changesOf'] as (a: object, b: object) => string[];
  const before = { a: { agent_type: 'analyst', profile: 'p' }, b: { agent_type: 'validator' } };
  const after = { a: { agent_type: 'analyst' }, c: { agent_type: 'validator', profile: 'p' } };
  assert.deepEqual(changes(before, after), ['profile p: joined c', 'profile p: left a', 'archetype validator: joined c', 'archetype validator: left b']);
  assert.deepEqual(changes(after, after), []);
});
