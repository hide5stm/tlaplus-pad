import { keymap } from '@codemirror/view';
import {
  cursorCharLeft, cursorCharRight, cursorDocEnd, cursorDocStart,
  cursorLineDown, cursorLineEnd, cursorLineStart, cursorLineUp,
  cursorPageDown, deleteCharBackward, deleteCharForward,
  selectCharLeft, selectCharRight, selectLineDown, selectLineEnd,
  selectLineStart, selectLineUp, selectPageDown, splitLine, transposeChars,
} from '@codemirror/commands';
import { defaultCommands } from './commands.js';

async function pasteClipboard(view) {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return false;
    view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.paste' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Build an Emacs-style keymap for CodeMirror 6.
 *
 * @param {object} [options]
 * @param {boolean|(() => boolean)} [options.enabled=true] runtime toggle
 * @param {ReturnType<import('./commands.js').createEmacsCommands>} [options.commands]
 * @param {{isActive:Function,next:Function,prev:Function,close:Function}|null} [options.completion]
 * @param {boolean} [options.lineFallbacks=true] add Alt-n / Alt-p
 * @param {Record<string, Function|false>} [options.bindings] override or disable keys
 */
export function emacsKeymap({
  enabled = true,
  commands = defaultCommands,
  completion = null,
  lineFallbacks = true,
  bindings = {},
} = {}) {
  const isEnabled = typeof enabled === 'function' ? enabled : () => enabled;

  const bind = (command, { kill = false } = {}) => (view) => {
    if (!isEnabled()) return false;
    if (!kill) commands.reset();
    return command(view);
  };

  const completionOr = (next, fallback) => (view) => (
    completion && completion.isActive(view) ? next(view) : fallback(view)
  );

  const cancel = (view) => {
    if (completion && completion.isActive(view)) return completion.close(view);
    return false;
  };

  const list = [
    { key: 'Ctrl-p', run: bind(completionOr(completion?.prev, cursorLineUp)), shift: bind(completionOr(completion?.prev, selectLineUp)), preventDefault: true },
    { key: 'Ctrl-n', run: bind(completionOr(completion?.next, cursorLineDown)), shift: bind(completionOr(completion?.next, selectLineDown)), preventDefault: true },
    { key: 'Ctrl-b', run: bind(cursorCharLeft), shift: bind(selectCharLeft), preventDefault: true },
    { key: 'Ctrl-f', run: bind(cursorCharRight), shift: bind(selectCharRight), preventDefault: true },
    { key: 'Ctrl-a', run: bind(cursorLineStart), shift: bind(selectLineStart), preventDefault: true },
    { key: 'Ctrl-e', run: bind(cursorLineEnd), shift: bind(selectLineEnd), preventDefault: true },
    { key: 'Ctrl-k', run: bind(commands.killLine, { kill: true }), preventDefault: true },
    { key: 'Ctrl-y', run: bind(commands.yank), preventDefault: true },
    { key: 'Ctrl-w', run: bind(commands.killRegion, { kill: true }), preventDefault: true },
    { key: 'Alt-w', run: bind(commands.copyRegion), preventDefault: true },
    { key: 'Ctrl-d', run: bind(deleteCharForward), preventDefault: true },
    { key: 'Ctrl-h', run: bind(deleteCharBackward), preventDefault: true },
    { key: 'Ctrl-o', run: bind(splitLine), preventDefault: true },
    { key: 'Ctrl-t', run: bind(transposeChars), preventDefault: true },
    { key: 'Ctrl-v', run: bind(cursorPageDown), shift: bind(selectPageDown), preventDefault: true },
    { key: 'Ctrl-Shift-v', run: bind(pasteClipboard), preventDefault: true },
    { key: 'Ctrl-g', run: bind(cancel), preventDefault: true },
    { key: 'Alt-<', run: bind(cursorDocStart), preventDefault: true },
    { key: 'Alt->', run: bind(cursorDocEnd), preventDefault: true },
    { key: 'Alt-Shift-,', run: bind(cursorDocStart), preventDefault: true },
    { key: 'Alt-Shift-.', run: bind(cursorDocEnd), preventDefault: true },
  ];

  if (lineFallbacks) {
    list.push(
      { key: 'Alt-p', run: bind(completionOr(completion?.prev, cursorLineUp)), shift: bind(completionOr(completion?.prev, selectLineUp)), preventDefault: true },
      { key: 'Alt-n', run: bind(completionOr(completion?.next, cursorLineDown)), shift: bind(completionOr(completion?.next, selectLineDown)), preventDefault: true },
    );
  }

  const byKey = new Map(list.map((binding) => [binding.key, binding]));
  for (const [key, value] of Object.entries(bindings)) {
    if (value === false) {
      byKey.delete(key);
    } else if (typeof value === 'function') {
      const existing = byKey.get(key);
      byKey.set(key, existing
        ? { ...existing, run: bind(value) }
        : { key, run: bind(value), preventDefault: true });
    }
  }
  return [...byKey.values()];
}

/** Convenience: returns a CodeMirror extension (keymap.of(...)). */
export function emacs(options = {}) {
  return keymap.of(emacsKeymap(options));
}
