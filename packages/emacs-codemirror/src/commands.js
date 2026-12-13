import { sharedKillRing } from './kill-ring.js';

/**
 * CodeMirror commands for Emacs-style editing. The returned instance tracks
 * whether the previous command was a kill so consecutive kills can be joined.
 */
export function createEmacsCommands({ killRing = sharedKillRing } = {}) {
  let lastWasKill = false;

  function reset() {
    lastWasKill = false;
  }

  function killLine(view) {
    const { state } = view;
    const range = state.selection.main;

    let from = range.from;
    let to = range.to;
    if (range.empty) {
      const line = state.doc.lineAt(range.head);
      if (range.head === line.to) {
        if (line.number >= state.doc.lines) return false;
        to = line.to + 1; // kill the newline, Emacs-style
      } else {
        to = line.to;
      }
    }

    const text = state.sliceDoc(from, to);
    if (!text) return false;
    killRing.push(text, lastWasKill);
    view.dispatch({
      changes: { from, to, insert: '' },
      selection: { anchor: from },
      userEvent: 'delete.kill',
    });
    lastWasKill = true;
    return true;
  }

  function yank(view) {
    const text = killRing.current();
    if (!text) return false;
    view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.yank' });
    lastWasKill = false;
    return true;
  }

  function killRegion(view) {
    const { state } = view;
    const range = state.selection.main;

    if (!range.empty) {
      const text = state.sliceDoc(range.from, range.to);
      killRing.push(text, lastWasKill);
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: '' },
        selection: { anchor: range.from },
        userEvent: 'delete.kill',
      });
      lastWasKill = true;
      return true;
    }

    // No region: kill the word before the cursor.
    const word = state.wordAt(range.head) || state.wordAt(Math.max(0, range.head - 1));
    if (!word) return false;
    const text = state.sliceDoc(word.from, word.to);
    killRing.push(text, lastWasKill);
    view.dispatch({
      changes: { from: word.from, to: word.to, insert: '' },
      selection: { anchor: word.from },
      userEvent: 'delete.kill',
    });
    lastWasKill = true;
    return true;
  }

  function copyRegion(view) {
    const { state } = view;
    const ranges = state.selection.ranges.filter((r) => !r.empty);
    if (ranges.length === 0) return false;
    killRing.push(ranges.map((r) => state.sliceDoc(r.from, r.to)).join('\n'), false);
    lastWasKill = false;
    return true;
  }

  return {
    killLine,
    yank,
    killRegion,
    copyRegion,
    reset,
    get lastWasKill() { return lastWasKill; },
  };
}

export const defaultCommands = createEmacsCommands();
