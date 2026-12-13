import {
  closeCompletion, completionStatus, moveCompletionSelection,
} from '@codemirror/autocomplete';

/**
 * Optional adapter that lets Ctrl-n / Ctrl-p navigate completion suggestions
 * while the autocomplete popup is open.
 */
export const autocompleteAdapter = {
  isActive: (view) => completionStatus(view.state) === 'active',
  next: (view) => moveCompletionSelection(true)(view),
  prev: (view) => moveCompletionSelection(false)(view),
  close: (view) => closeCompletion(view),
};
