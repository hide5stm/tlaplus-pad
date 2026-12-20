// TLC REPL wire/frame parsing. Protocol handling is kept separate from value
// extraction and semantic-ish value canonicalization (see repl-value.js).
//
// The pinned tlc2.REPL in the sandbox prints one trailing prompt of the form
//   (tla+)<space>
// at the beginning of a line after startup/evaluation, e.g.:
//   TRUE\n(tla+)<space>
// Offsets in the poll API are JS UTF-16 code-unit offsets into this decoded
// string. ANSI control sequences are stripped only while recognizing and
// removing the protocol prompt.

export const REPL_PROMPT = '(tla+)';

export function stripReplAnsi(value) {
  return String(value ?? '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
}

export function normalizeReplText(value) {
  return stripReplAnsi(value).replace(/\r/g, '');
}

/** True when the normalized text ends with a complete TLC REPL prompt line. */
export function endsWithReplPrompt(text) {
  const normalized = normalizeReplText(text).trimEnd();
  return /(?:^|\n)\(tla\+\)$/.test(normalized);
}

/**
 * Parse a fresh output frame produced after an accepted input boundary.
 * Returns { complete: false } until a complete trailing prompt is present.
 * On completion, `value` is the frame output with exactly the trailing prompt
 * removed; no other prompt-looking text (including inside strings) is touched.
 */
export function parseReplFrame(rawFresh) {
  const normalized = normalizeReplText(rawFresh);
  if (!endsWithReplPrompt(normalized)) {
    return { complete: false, value: null, raw: normalized };
  }
  const withoutPrompt = normalized
    .replace(/[ \t]+$/, '')
    .replace(/(?:^|\n)\(tla\+\)$/, '');
  return {
    complete: true,
    value: withoutPrompt.trim(),
    raw: normalized,
  };
}
