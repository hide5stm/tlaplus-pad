import test from 'node:test';
import assert from 'node:assert/strict';
import { KillRing, createKillRing } from '../src/kill-ring.js';

test('push and current', () => {
  const ring = createKillRing();
  ring.push('alpha');
  ring.push('beta');
  assert.equal(ring.current(), 'beta');
  assert.equal(ring.size, 2);
});

test('consecutive kill appends', () => {
  const ring = createKillRing();
  ring.push('line one');
  ring.push('\n', true);
  assert.equal(ring.current(), 'line one\n');
  assert.equal(ring.size, 1);
});

test('limit evicts the oldest entry', () => {
  const ring = new KillRing(3);
  ring.push('a');
  ring.push('b');
  ring.push('c');
  ring.push('d');
  assert.equal(ring.size, 3);
  assert.equal(ring.current(), 'd');
});

test('empty ring returns null', () => {
  const ring = createKillRing();
  assert.equal(ring.current(), null);
  assert.equal(ring.size, 0);
});

test('clear empties the ring', () => {
  const ring = createKillRing();
  ring.push('x');
  ring.clear();
  assert.equal(ring.current(), null);
});
