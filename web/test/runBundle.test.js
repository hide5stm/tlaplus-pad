import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSnapshotHash,
  diffFileNames,
  diffOptions,
  fnv1a64,
  stableStringify,
  validateRunBundle,
} from '../src/runBundle.js';

const files = [
  { name: 'Counter.tla', content: '---- MODULE Counter ----\n====\n' },
  { name: 'Counter.cfg', content: 'SPECIFICATION Spec\n' },
];

test('fnv1a64 is stable', () => {
  assert.equal(fnv1a64('abc'), fnv1a64('abc'));
  assert.notEqual(fnv1a64('abc'), fnv1a64('abd'));
  assert.match(fnv1a64('abc'), /^[0-9a-f]{16}$/);
});

test('stableStringify sorts object keys', () => {
  assert.equal(stableStringify({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.equal(stableStringify({ a: [{ d: 1, c: 2 }] }), '{"a":[{"c":2,"d":1}]}');
});

test('computeSnapshotHash ignores input order and tracks content/options', () => {
  const base = computeSnapshotHash({ files, mainName: 'Counter.tla', cfgName: 'Counter.cfg', cfg: files[1].content, options: { workers: 2, mode: 'bfs' } });
  const reordered = computeSnapshotHash({ files: [...files].reverse(), mainName: 'Counter.tla', cfgName: 'Counter.cfg', cfg: files[1].content, options: { mode: 'bfs', workers: 2 } });
  assert.equal(base, reordered);
  const changed = computeSnapshotHash({ files: [{ ...files[0], content: 'x' }, files[1]], mainName: 'Counter.tla', cfgName: 'Counter.cfg', cfg: files[1].content, options: { workers: 2, mode: 'bfs' } });
  assert.notEqual(base, changed);
  const optsChanged = computeSnapshotHash({ files, mainName: 'Counter.tla', cfgName: 'Counter.cfg', cfg: files[1].content, options: { workers: 4, mode: 'bfs' } });
  assert.notEqual(base, optsChanged);
});

test('validateRunBundle normalizes imported runs and computes a hash', () => {
  const run = validateRunBundle({
    at: 1700000000000,
    label: 'imported',
    mainName: 'Counter.tla',
    files,
    options: { workers: 1 },
    result: { ok: true, stats: { distinct: 3 } },
  });
  assert.match(run.id, /^run-import-/);
  assert.equal(run.mainName, 'Counter.tla');
  assert.equal(run.cfgName, 'Counter.cfg');
  assert.equal(run.cfg, files[1].content);
  assert.match(run.snapshotHash, /^[0-9a-f]{16}$/);
  assert.equal(run.imported, true);
});

test('validateRunBundle rejects bundles without files or result', () => {
  assert.throws(() => validateRunBundle(null), /JSON オブジェクト/);
  assert.throws(() => validateRunBundle({ result: {} }), /ファイル/);
  assert.throws(() => validateRunBundle({ files }), /result/);
});

test('diffOptions reports only changed values', () => {
  const diff = diffOptions({ mode: 'bfs', workers: 2, seed: '' }, { mode: 'simulate', workers: 2, seed: '' });
  assert.deepEqual(diff.map((d) => d.key), ['mode']);
  assert.equal(diff[0].label, '探索モード');
});

test('diffFileNames reports added, removed and changed files', () => {
  const diff = diffFileNames(files, [
    { name: 'Counter.tla', content: 'changed' },
    { name: 'Extra.tla', content: 'x' },
  ]);
  assert.deepEqual(diff.removed, ['Counter.cfg']);
  assert.deepEqual(diff.added, ['Extra.tla']);
  assert.deepEqual(diff.changed, ['Counter.tla']);
});
