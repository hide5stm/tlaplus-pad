// Compatibility/barrel module for REPL protocol helpers and value comparison.
// Protocol parsing lives in shared/repl-protocol.js; pure value canonicalization
// lives in repl-value.js; response/session attribution lives in repl-client.js.
import { parseReplFrame, endsWithReplPrompt, stripReplAnsi } from '../../../shared/repl-protocol.js';
import { canonicalizeReplValue, matchesReplExpected } from './repl-value.js';

export { canonicalizeReplValue, matchesReplExpected, parseReplFrame };
export { stripReplAnsi as stripAnsi };

/** Legacy alias: protocol frame parser for a raw fresh segment. */
export function normalizeReplResult(rawFresh) {
  const frame = parseReplFrame(rawFresh);
  return frame.complete ? frame.value : '';
}

/** Legacy helper: only accept a fresh segment that extends `beforeRaw`. */
export function extractReplResult(beforeRaw, afterRaw) {
  const before = String(beforeRaw ?? '');
  const after = String(afterRaw ?? '');
  if (!after.startsWith(before)) return null;
  const frame = parseReplFrame(after.slice(before.length));
  return frame.complete ? frame.value : null;
}

export function isReplPromptComplete(freshRaw) {
  return endsWithReplPrompt(freshRaw);
}
