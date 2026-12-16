import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTlaText } from '../src/format.js';

test('formatTlaText trims whitespace, tabs and blank runs', () => {
  const text = '---- MODULE M ----   \n\n\n\nVARIABLE x   \n\n\n====   \n';
  assert.equal(formatTlaText(text), '---- MODULE M ----\n\nVARIABLE x\n\n====\n');
});

test('formatTlaText formats operator bodies, LET/IN, IF/THEN/ELSE and bullets', () => {
  const input = [
    '---- MODULE M ----',
    'EXTENDS Naturals',
    'VARIABLE x',
    'Foo(a,b)==',
    'LET c==a+1',
    'd == c * 2',
    'IN',
    'IF c>2',
    'THEN',
    'c',
    'ELSE',
    'd',
    'Next==',
    '\\/ x=1 /\\ x\' = 2',
    '\\/ x=2 /\\ UNCHANGED x',
    '====',
  ].join('\n');
  assert.equal(formatTlaText(input), [
    '---- MODULE M ----',
    'EXTENDS Naturals',
    'VARIABLE x',
    'Foo(a,b) ==',
    '  LET c == a+1',
    '    d == c * 2',
    '  IN',
    '    IF c>2',
    '    THEN',
    '      c',
    '    ELSE',
    '      d',
    'Next ==',
    '  \\/ x=1 /\\ x\' = 2',
    '  \\/ x=2 /\\ UNCHANGED x',
    '====',
  ].join('\n'));
});

test('formatTlaText indents PlusCal algorithm blocks', () => {
  const input = [
    '---- MODULE M ----',
    '(*--algorithm Counter {',
    'variables total = 0;',
    '',
    'process (p \\in Procs) {',
    'inc: total := total + 1;',
    '}',
    '} *)',
    '====',
  ].join('\n');
  assert.equal(formatTlaText(input), [
    '---- MODULE M ----',
    '(*--algorithm Counter {',
    '  variables total = 0;',
    '',
    '  process (p \\in Procs) {',
    '    inc: total := total + 1;',
    '  }',
    '} *)',
    '====',
  ].join('\n'));
});

test('formatTlaText preserves comments and string contents', () => {
  const text = 'VARIABLE x\nFoo == x = "  a  b  " \\* == keep\n====';
  assert.equal(formatTlaText(text), text);
});

test('formatTlaText is idempotent', () => {
  const once = formatTlaText('\tFoo == 1   \n\n\nBar ==\n  /\\ x = 1\n  /\\ x\' = 2\n');
  assert.equal(formatTlaText(once), once);
});

test('formatTlaText preserves a missing final newline unless requested', () => {
  assert.equal(formatTlaText('VARIABLE x'), 'VARIABLE x');
  assert.equal(formatTlaText('VARIABLE x', { ensureFinalNewline: true }), 'VARIABLE x\n');
});

test('formatTlaText handles Unicode definition operator and bullets', () => {
  const input = [
    '---- MODULE U ----',
    'EXTENDS Integers',
    'VARIABLE x',
    'Foo(a,b)≜a+b',
    'Next ≜',
    '∨ x = 0',
    '∨ x = 1',
    'Both ==',
    '  ∧ x = 0',
    '  ∧ UNCHANGED x',
    '====',
  ].join('\n');
  assert.equal(formatTlaText(input), [
    '---- MODULE U ----',
    'EXTENDS Integers',
    'VARIABLE x',
    'Foo(a,b) ≜ a+b',
    'Next ≜',
    '  ∨ x = 0',
    '  ∨ x = 1',
    'Both ==',
    '  ∧ x = 0',
    '  ∧ UNCHANGED x',
    '====',
  ].join('\n'));
});
