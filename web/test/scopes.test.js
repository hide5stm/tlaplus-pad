import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBinding, scopesContaining, visibleBindings } from '../src/scopes.js';

const outer = { name: 'x', kind: 'variable', from: 60, to: 61 };
const inner = { name: 'x', kind: 'param', from: 20, to: 21 };
const y = { name: 'y', kind: 'param', from: 25, to: 26 };
const scopes = [
  { from: 10, to: 100, bindings: [outer, y] },
  { from: 30, to: 90, bindings: [inner] },
];

test('scopesContaining orders innermost first', () => {
  assert.deepEqual(scopesContaining(scopes, 50), [scopes[1], scopes[0]]);
  assert.equal(scopesContaining(scopes, 20).length, 1);
});

test('resolveBinding prefers the innermost shadowing binding', () => {
  assert.equal(resolveBinding(scopes, 50, 'x'), inner);
  assert.equal(resolveBinding(scopes, 20, 'x'), outer);
  assert.equal(resolveBinding(scopes, 20, 'y'), y);
  assert.equal(resolveBinding(scopes, 20, 'missing'), null);
});

test('visibleBindings returns shadowed names once', () => {
  const visible = visibleBindings(scopes, 50);
  assert.deepEqual(visible.map((b) => `${b.name}:${b.kind}`), ['x:param', 'y:param']);
});
