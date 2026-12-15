import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTlcArgs, extractCoverage, normalizeOptions } from '../tlc-options.mjs';
import { LIMITS } from '../limits.mjs';

test('normalizeOptions applies defaults and clamps', () => {
  const options = normalizeOptions({ workers: 99, timeoutSec: 1, memoryMb: 10_000 });
  assert.equal(options.workers, 8);
  assert.equal(options.timeoutSec, 5);
  assert.equal(options.memoryMb, LIMITS.maxMemoryMb);
  assert.equal(options.diskMb, LIMITS.defaultDiskMb);
  assert.equal(options.mode, 'bfs');
  assert.equal(options.backend, 'tlc');
  assert.equal(options.apalacheLength, 10);
  assert.equal(options.checkDeadlock, true);
});

test('normalizeOptions clamps large-run resources', () => {
  const options = normalizeOptions({ timeoutSec: 999_999, memoryMb: 999_999, diskMb: 999_999 });
  assert.equal(options.timeoutSec, LIMITS.maxTimeoutSec);
  assert.equal(options.memoryMb, LIMITS.maxMemoryMb);
  assert.equal(options.diskMb, LIMITS.maxDiskMb);
});

test('normalizeOptions accepts the Apalache backend and length', () => {
  const options = normalizeOptions({ backend: 'apalache', apalacheLength: 9999 });
  assert.equal(options.backend, 'apalache');
  assert.equal(options.apalacheLength, 1000);
  assert.equal(normalizeOptions({ backend: 'unknown' }).backend, 'tlc');
});

test('buildTlcArgs BFS includes trace dump and graph', () => {
  const options = normalizeOptions({ dumpGraph: true, coverageMin: 1, diffTrace: true, checkDeadlock: false });
  const args = buildTlcArgs(options, 'model.cfg', 'Spec.tla');
  assert.deepEqual(args.slice(0, 5), ['-config', 'model.cfg', '-workers', '2', '-coverage']);
  assert.ok(args.includes('-dumpTrace'));
  assert.ok(args.includes('json'));
  assert.ok(args.includes('-dump'));
  assert.ok(args.includes('graph.dot'));
  assert.ok(args.includes('-deadlock'));
  assert.ok(args.includes('-difftrace'));
  assert.equal(args[args.length - 1], 'Spec.tla');
});

test('buildTlcArgs simulation and DFS', () => {
  const sim = normalizeOptions({ mode: 'simulate', depth: 20, simulations: 50, seed: 7 });
  const simArgs = buildTlcArgs(sim, 'model.cfg', 'Spec.tla');
  assert.ok(simArgs.includes('-simulate'));
  assert.ok(simArgs.includes('num=50'));
  assert.ok(simArgs.includes('-seed'));
  assert.ok(!simArgs.includes('-dumpTrace'));

  const dfs = normalizeOptions({ mode: 'dfs', dfidDepth: 4 });
  const dfsArgs = buildTlcArgs(dfs, 'model.cfg', 'Spec.tla');
  assert.ok(dfsArgs.includes('-dfid'));
  assert.ok(dfsArgs.includes('4'));
});

test('extractCoverage keeps the statistics block', () => {
  const output = [
    'some log',
    'The coverage statistics at 2026-12-12 (see https://explain.tlapl.us/):',
    '<inc line 25, col 1 to line 25, col 9 of module M>: 1:2',
    'End of statistics.',
    'Finished in 00s at (2026-12-12 00:00:00)',
  ].join('\n');
  const coverage = extractCoverage(output);
  assert.match(coverage, /coverage statistics/);
  assert.match(coverage, /End of statistics/);
  assert.doesNotMatch(coverage, /Finished in/);
});
