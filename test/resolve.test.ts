import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve, type Candidate, type Theme } from '../src/resolve.js';

const theme = (theme_id: string, agent: object): Theme => ({ theme_id, agent });
const candidate = (source: 'user' | 'shipped', id: string, agent: object): Candidate => ({ source, theme: theme(id, agent) });
const archetypes = new Map<unknown, Theme>([
  ['default', { theme_id: 'archetype/default' }],
  ['analyst', { theme_id: 'archetype/analyst' }],
]);
const idOf = (...args: Parameters<typeof resolve>) => resolve(...args).theme_id;

test('an exact name beats a profile, and a user theme beats a shipped one of the same rank', () => {
  const byProfile = candidate('shipped', 'profile', { profile: 'socrates' });
  const byName = candidate('shipped', 'name', { name: 'scout' });
  const identity = { name: 'scout', profile: 'socrates' };
  assert.equal(idOf(identity, [byProfile, byName], archetypes), 'name');
  const user = candidate('user', 'mine', { profile: 'socrates' });
  assert.equal(idOf({ profile: 'socrates' }, [byProfile, user], archetypes), 'mine');
  assert.equal(idOf(identity, [user, byName], archetypes), 'name', 'a user profile doesn\'t beat a shipped name');
  const userName = candidate('user', 'user-name', { name: 'scout' });
  assert.equal(idOf(identity, [byName, userName], archetypes), 'user-name');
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
