import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_KEYBINDINGS, formatKeySpec, matchesKey, normalizeKeybindings,
} from '../src/keybindings.js';

test('matchesKey handles modifiers and letter keys', () => {
  assert.equal(matchesKey({ key: 'p', ctrlKey: true, shiftKey: true }, 'Ctrl-Shift-P'), true);
  assert.equal(matchesKey({ key: 'p', metaKey: true, shiftKey: true }, 'Ctrl-Shift-P'), true);
  assert.equal(matchesKey({ key: 'p', ctrlKey: true }, 'Ctrl-Shift-P'), false);
  assert.equal(matchesKey({ key: 'P', altKey: true, shiftKey: true }, 'Shift-Alt-F'), false);
  assert.equal(matchesKey({ key: 'f', altKey: true, shiftKey: true }, 'Shift-Alt-F'), true);
});

test('matchesKey handles function keys', () => {
  assert.equal(matchesKey({ key: 'F12' }, 'F12'), true);
  assert.equal(matchesKey({ key: 'F12', shiftKey: true }, 'F12'), false);
  assert.equal(matchesKey({ key: 'F12', shiftKey: true }, 'Shift-F12'), true);
});

test('normalizeKeybindings accepts only offered values', () => {
  const bindings = normalizeKeybindings({ palette: 'F1', format: 'Not-A-Key', definition: 'Ctrl-Alt-D' });
  assert.equal(bindings.palette, 'F1');
  assert.equal(bindings.format, DEFAULT_KEYBINDINGS.format);
  assert.equal(bindings.definition, 'Ctrl-Alt-D');
});

test('formatKeySpec renders a readable shortcut', () => {
  assert.equal(formatKeySpec('Ctrl-Shift-P'), 'Ctrl + Shift + P');
});
