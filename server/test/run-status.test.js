import test from 'node:test';
import assert from 'node:assert/strict';
import { hostnameOf } from '../host.mjs';
import { runSucceeded } from '../run-status.mjs';

test('hostnameOf handles IPv4/hostname/port', () => {
  assert.equal(hostnameOf('127.0.0.1:8787'), '127.0.0.1');
  assert.equal(hostnameOf('localhost:5173'), 'localhost');
  assert.equal(hostnameOf('PAD.local'), 'pad.local');
});

test('hostnameOf handles IPv6 literals', () => {
  assert.equal(hostnameOf('[::1]:8787'), '[::1]');
  assert.equal(hostnameOf('[::1]'), '[::1]');
});

test('hostnameOf rejects malformed headers', () => {
  assert.equal(hostnameOf(''), '');
  assert.equal(hostnameOf('bad host'), '');
});

test('runSucceeded requires a normal container exit', () => {
  const summary = { ok: true };
  assert.equal(runSucceeded({ code: 0 }, summary), true);
  assert.equal(runSucceeded({ code: 12 }, summary), false);
  assert.equal(runSucceeded({ code: 0, timedOut: true }, summary), false);
  assert.equal(runSucceeded({ code: 0, overflow: true }, summary), false);
  assert.equal(runSucceeded({ code: 0, diskExceeded: true }, summary), false);
  assert.equal(runSucceeded({ code: 0, aborted: true }, summary), false);
  assert.equal(runSucceeded({ code: 0 }, { ok: false }), false);
});
