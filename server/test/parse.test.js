import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePcalDiagnostics, parseSanyDiagnostics, parseTlcResult,
} from '../parse.mjs';
import { parseJsonTrace } from '../trace-json.mjs';

test('parsePcalDiagnostics extracts location and message', () => {
  const output = 'Unrecoverable error:\n -- Expected ";" but found ":="\n    line 8, column 11.';
  const diags = parsePcalDiagnostics(output);
  assert.equal(diags.length, 1);
  assert.deepEqual({ line: diags[0].line, col: diags[0].col }, { line: 8, col: 11 });
  assert.match(diags[0].message, /Expected/);
});

test('parseSanyDiagnostics extracts module and semantic error', () => {
  const output = 'Semantic errors:\n\n*** Errors: 1\n\nline 3, col 8 to line 3, col 10 of module Bad2\n\nUnknown operator: `bar\'.\n';
  const diags = parseSanyDiagnostics(output);
  assert.equal(diags.length, 1);
  assert.equal(diags[0].module, 'Bad2');
  assert.equal(diags[0].line, 3);
  assert.match(diags[0].message, /Unknown operator/);
});

test('parseTlcResult handles BFS success', () => {
  const output = [
    'Model checking completed. No error has been found.',
    '6 states generated, 4 distinct states found, 0 states left on queue.',
    'The depth of the complete state graph search is 3.',
    'Finished in 00s at (2026-12-12 00:00:00)',
  ].join('\n');
  const result = parseTlcResult(output);
  assert.equal(result.ok, true);
  assert.deepEqual(result.stats, { generated: 6, distinct: 4, queue: 0, depth: 3, seconds: 0 });
});

test('parseTlcResult accepts simulation output', () => {
  const output = [
    'Progress: 1001 states checked, 50 traces generated (trace length: mean=20)',
    'The number of states generated: 1001',
    'Finished in 00s at (2026-12-12 00:00:00)',
  ].join('\n');
  const result = parseTlcResult(output);
  assert.equal(result.ok, true);
  assert.equal(result.stats.generated, 1001);
  assert.equal(result.stats.traces, 50);
});

test('parseTlcResult parses invariant trace with variables and action', () => {
  const output = [
    'Error: Invariant Inv is violated.',
    'The behavior up to this point is:',
    'State 1: <Initial predicate>',
    '/\\ x = 0',
    'State 2: <Next line 5, col 1 to line 5, col 10 of module M>',
    '/\\ x = 1',
    '2 states generated, 2 distinct states found, 0 states left on queue.',
    'Finished in 00s at (2026-12-12 00:00:00)',
  ].join('\n');
  const result = parseTlcResult(output);
  assert.equal(result.ok, false);
  assert.equal(result.trace.length, 2);
  assert.deepEqual(result.trace[0].variables, [{ name: 'x', value: '0' }]);
  assert.equal(result.trace[1].action.name, 'Next');
});

test('parseJsonTrace converts TLC json traces', () => {
  const text = JSON.stringify({
    vars: ['x'],
    counterexample: {
      state: [[1, { x: 0 }], [2, { x: 1 }]],
      action: [[[1, { x: 0 }], { name: 'Next', location: { module: 'M', beginLine: 5, beginColumn: 1 }, parameters: [], context: {} }, [2, { x: 1 }]]],
    },
  });
  const trace = parseJsonTrace(text);
  assert.equal(trace.states.length, 2);
  assert.equal(trace.transitions[0].from, 1);
  assert.equal(trace.transitions[0].to, 2);
  assert.equal(trace.transitions[0].name, 'Next');
  assert.equal(trace.states[1].variables[0].value, '1');
});
