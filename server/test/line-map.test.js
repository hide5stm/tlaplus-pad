import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLineMap, mapCoverageText, mapPosition } from '../line-map.js';

const original = `---- MODULE Demo ----
EXTENDS Integers

(*--algorithm Demo {
variables x = 0;
process (p \\in {1, 2}) {
  inc: x := x + 1;
}
} *)
====
`;

const translated = `---- MODULE Demo ----
EXTENDS Integers

(*--algorithm Demo {
variables x = 0;
process (p \\in {1, 2}) {
  inc: x := x + 1;
}
} *)
\\* BEGIN TRANSLATION
VARIABLES pc, x

vars == << pc, x >>

inc(self) == /\\ pc[self] = "inc"
             /\\ x' = x + 1

Init == /\\ x = 0
        /\\ pc = [self \\in {1, 2} |-> "inc"]

====
`;

test('maps generated actions back to PlusCal labels', () => {
  const info = buildLineMap(original, translated);
  assert.equal(info.translated, true);
  const incLine = translated.split('\n').findIndex((l) => l.startsWith('inc(self)')) + 1;
  const mapped = mapPosition(info, incLine, 3);
  assert.deepEqual(mapped, { line: 7, col: 3 });
});

test('maps generated Init to the algorithm start', () => {
  const info = buildLineMap(original, translated);
  const initLine = translated.split('\n').findIndex((l) => l.startsWith('Init ==')) + 1;
  const mapped = mapPosition(info, initLine, 1);
  assert.equal(mapped.line, 4);
});

test('pure TLA+ is an identity mapping', () => {
  const info = buildLineMap('---- MODULE A ----\n====\n', '---- MODULE A ----\n====\n');
  assert.deepEqual(mapPosition(info, 12, 4), { line: 12, col: 4 });
});

test('coverage text locations are rewritten', () => {
  const info = buildLineMap(original, translated);
  const incLine = translated.split('\n').findIndex((l) => l.startsWith('inc(self)')) + 1;
  const coverage = `<inc line ${incLine}, col 1 to line ${incLine}, col 10 of module Demo>: 1:2`;
  const mapped = mapCoverageText(coverage, new Map([['Demo', 'Demo.tla']]), { 'Demo.tla': info });
  assert.match(mapped, /line 7, col 3/);
});
