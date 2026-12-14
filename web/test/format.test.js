import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTlaText } from '../src/format.js';

test('formatTlaText trims trailing whitespace and collapses blank runs', () => {
  const text = '---- MODULE M ----   \n\n\n\nVARIABLE x   \n\n\n====   \n';
  assert.equal(formatTlaText(text), '---- MODULE M ----\n\nVARIABLE x\n\n====\n');
});

test('formatTlaText expands leading tabs and preserves internal spacing', () => {
  const text = '\tVARIABLE x\n\t\tx = "  a  b  "';
  assert.equal(formatTlaText(text), '  VARIABLE x\n    x = "  a  b  "');
});

test('formatTlaText preserves a missing final newline unless requested', () => {
  assert.equal(formatTlaText('VARIABLE x'), 'VARIABLE x');
  assert.equal(formatTlaText('VARIABLE x', { ensureFinalNewline: true }), 'VARIABLE x\n');
});

test('formatTlaText is idempotent', () => {
  const once = formatTlaText('\tFoo == 1   \n\n\nBar == 2\n');
  assert.equal(formatTlaText(once), once);
});
