import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve, type Candidate, type Theme } from '../src/resolve.js';

const theme = (theme_id: string, agent: object): Theme => ({ theme_id, agent });
const candidate = (source: Candidate['source'], id: string, agent: object): Candidate => ({ source, theme: theme(id, agent) });
const archetypes = new Map<unknown, Theme>([
  ['default', { theme_id: 'archetype/default' }],
  ['analyst', { theme_id: 'archetype/analyst' }],
]);
const idOf = (...args: Parameters<typeof resolve>) => resolve(...args).theme_id;

test('within a source an exact name beats a profile, and the person\'s own beat any other source', () => {
  const byProfile = candidate('shipped', 'profile', { profile: 'socrates' });
  const byName = candidate('shipped', 'name', { name: 'scout' });
  const identity = { name: 'scout', profile: 'socrates' };
  assert.equal(idOf(identity, [byProfile, byName], archetypes), 'name');
  const user = candidate('user', 'mine', { profile: 'socrates' });
  assert.equal(idOf({ profile: 'socrates' }, [byProfile, user], archetypes), 'mine');
  // D169 inverts D19 across sources: the person's family look beats a shipped theme for one of the family.
  assert.equal(idOf(identity, [byName, user], archetypes), 'mine', 'a user profile beats a shipped name');
  const userName = candidate('user', 'user-name', { name: 'scout' });
  assert.equal(idOf(identity, [byName, user, userName], archetypes), 'user-name');
});

test('injected themes rank between the person\'s and the package\'s, by source before key (D169)', () => {
  const identity = { name: 'scout', profile: 'socrates' };
  const injectedProfile = candidate('injected', 'org', { profile: 'socrates' });
  const shippedName = candidate('shipped', 'pkg', { name: 'scout' });
  const userProfile = candidate('user', 'mine', { profile: 'socrates' });
  assert.equal(idOf(identity, [shippedName, injectedProfile], archetypes), 'org');
  assert.equal(idOf(identity, [injectedProfile, shippedName, userProfile], archetypes), 'mine');
  assert.equal(idOf({ name: 'other' }, [shippedName, injectedProfile], archetypes), 'archetype/default');
});

test('within a source the first of two themes binding one key wins, name or profile (D169)', () => {
  const first = candidate('user', 'first', { name: 'scout' });
  const second = candidate('user', 'second', { name: 'scout' });
  assert.equal(idOf({ name: 'scout' }, [first, second], archetypes), 'first');
  assert.equal(idOf({ name: 'scout' }, [second, first], archetypes), 'second');
  const a = candidate('shipped', 'a', { profile: 'socrates' });
  const b = candidate('shipped', 'b', { profile: 'socrates' });
  assert.equal(idOf({ profile: 'socrates' }, [a, b], archetypes), 'a');
  assert.equal(idOf({ profile: 'socrates' }, [b, a], archetypes), 'b');
});

test('with no theme, the archetype of the agent\'s type, then the default', () => {
  assert.equal(idOf({ name: 'x', agent_type: 'analyst' }, [], archetypes), 'archetype/analyst');
  assert.equal(idOf({ name: 'stranger' }, [], archetypes), 'archetype/default');
  assert.equal(idOf({ name: 'x', agent_type: 'nope' }, [], archetypes), 'archetype/default');
});

test('an empty identity binds to no theme that also has none', () => {
  const blank = candidate('shipped', 'blank', {});
  assert.equal(idOf({}, [blank], archetypes), 'archetype/default');
  assert.equal(idOf({ name: '' }, [candidate('shipped', 'empty', { name: '' })], archetypes), 'archetype/default');
  assert.equal(idOf({ profile: '' }, [candidate('shipped', 'empty', { profile: '' })], archetypes), 'archetype/default');
});

test('an agent named like an object key binds nothing (§8.4.4)', () => {
  assert.equal(idOf({ name: '__proto__', agent_type: '__proto__' }, [], archetypes), 'archetype/default');
  assert.equal(idOf({ agent_type: 'constructor' }, [], archetypes), 'archetype/default');
});

test('resolve reads three identity fields and nothing else', () => {
  const slice = new Proxy({ name: 'x', profile: 'y', agent_type: 'analyst' }, {
    get(target, key, receiver) {
      if (key !== 'name' && key !== 'profile' && key !== 'agent_type') throw new Error(`resolve read ${String(key)}`);
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  assert.equal(idOf(slice, [], archetypes), 'archetype/analyst');
});
