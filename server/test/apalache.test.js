import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApalacheResult, buildApalacheArgs, stripAnsi } from '../apalache.mjs';
import { parseItfTrace } from '../trace-json.mjs';

test('stripAnsi removes terminal color codes', () => {
  assert.equal(stripAnsi('\x1b[1mPASS\x1b[0m #1'), 'PASS #1');
});

test('buildApalacheArgs builds check options', () => {
  const args = buildApalacheArgs({ apalacheLength: 7, checkDeadlock: false }, 'model.cfg', 'Spec.tla');
  assert.deepEqual(args, [
    'check', '--config=model.cfg', '--length=7', '--output-traces', '--no-deadlock', 'Spec.tla',
  ]);
});

test('parseApalacheResult classifies bounded success', () => {
  const out = [
    'Using inv predicate(s) Inv from the TLC config',
    'The outcome is: NoError',
    'Checker reports no error up to computation length 5',
    'It took me 0 days  0 hours  0 min  1 sec',
    'EXITCODE: OK',
  ].join('\n');
  const result = parseApalacheResult(out, { length: 5 });
  assert.equal(result.ok, true);
  assert.equal(result.outcome.kind, 'apalache-bounded');
  assert.equal(result.exhaustive, false);
  assert.equal(result.stats.seconds, 1);
  assert.equal(result.stats.length, 5);
});

test('parseApalacheResult classifies invariant violation and deadlock', () => {
  const inv = parseApalacheResult([
    'Using inv predicate(s) Invariant from the TLC config',
    'State 3: state invariant 0 violated.',
    'Found 1 error(s)',
    'The outcome is: Error',
    'EXITCODE: ERROR (12)',
  ].join('\n'), { length: 5 });
  assert.equal(inv.ok, false);
  assert.equal(inv.outcome.kind, 'invariant-violation');
  assert.match(inv.error, /Invariant/);
  assert.equal(inv.outcome.conclusive, true);

  const deadlock = parseApalacheResult('Found a deadlock.\nThe outcome is: Deadlock\nEXITCODE: ERROR (12)');
  assert.equal(deadlock.outcome.kind, 'deadlock');
});

test('parseApalacheResult reports type annotation diagnostics', () => {
  const out = [
    'Counter.tla:15:15-15:19: type input error: Expected a type annotation for VARIABLE total E@14:21:46.900',
    'EXITCODE: ERROR (255)',
  ].join('\n');
  const result = parseApalacheResult(out);
  assert.equal(result.ok, false);
  assert.equal(result.outcome.kind, 'analysis-failed');
  assert.equal(result.diagnostics[0].module, 'Counter');
  assert.equal(result.diagnostics[0].line, 15);
  assert.equal(result.diagnostics[0].col, 15);
  assert.match(result.error, /type annotation/);
});

test('parseItfTrace converts Apalache ITF states and values', () => {
  const itf = JSON.stringify({
    vars: ['x', 's'],
    states: [
      { '#meta': { index: 0 }, x: { '#bigint': '0' }, s: { '#set': [] } },
      { '#meta': { index: 1 }, x: { '#bigint': '1' }, s: { '#set': ['a'] } },
    ],
  });
  const trace = parseItfTrace(itf);
  assert.equal(trace.states.length, 2);
  assert.equal(trace.states[0].index, 1);
  assert.equal(trace.states[1].variables[0].value, '1');
  assert.equal(trace.states[1].variables[1].value, '{"a"}');
  assert.equal(trace.transitions.length, 1);
  assert.equal(trace.transitions[0].name, 'Next');
});

test('parseItfTrace summarizes long traces', () => {
  const states = Array.from({ length: 10 }, (_, i) => ({ '#meta': { index: i }, x: { '#bigint': String(i) } }));
  const trace = parseItfTrace(JSON.stringify({ vars: ['x'], states }), { maxStates: 4 });
  assert.equal(trace.summarized, true);
  assert.equal(trace.states.length, 4);
  assert.equal(trace.omittedStates, 6);
  assert.equal(trace.transitions.length, 2);
});
