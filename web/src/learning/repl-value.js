// Pure value canonicalization/comparison for REPL exercise answers.
// This module must not perform protocol parsing (ANSI/prompt stripping); the
// caller passes values extracted by parseReplFrame or lesson expected values.

function splitTopLevelComma(text) {
  const parts = [];
  let start = 0;
  const stack = [];
  let quote = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quote = false;
      continue;
    }
    if (ch === '"') { quote = true; continue; }
    if (ch === '<' && text[i + 1] === '<') { stack.push('>>'); i++; continue; }
    if (ch === '>' && text[i + 1] === '>') {
      if (stack.pop() !== '>>') return null;
      i++;
      continue;
    }
    if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '(') stack.push(')');
    else if (ch === '}' || ch === ']' || ch === ')') {
      if (stack.pop() !== ch) return null;
      continue;
    } else if (ch === ',' && stack.length === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (quote || stack.length !== 0) return null;
  parts.push(text.slice(start));
  return parts;
}

/**
 * Canonicalize simple TLC REPL values:
 * - sets are order-insensitive (recursively)
 * - tuples preserve element order (recursively)
 * - strings/quotes/escapes are preserved; malformed container syntax is left
 *   untouched instead of being guessed at.
 * General TLA+ semantic equivalence (functions/records etc.) is out of scope.
 */
export function canonicalizeReplValue(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (text.startsWith('{') && text.endsWith('}')) {
    const inner = text.slice(1, -1).trim();
    if (!inner) return '{}';
    const parts = splitTopLevelComma(inner);
    if (!parts) return text;
    const canonical = parts.map((part) => canonicalizeReplValue(part.trim()));
    canonical.sort();
    return `{${canonical.join(', ')}}`;
  }
  if (text.startsWith('<<') && text.endsWith('>>')) {
    const inner = text.slice(2, -2).trim();
    if (!inner) return '<<>>';
    const parts = splitTopLevelComma(inner);
    if (!parts) return text;
    const canonical = parts.map((part) => canonicalizeReplValue(part.trim()));
    return `<<${canonical.join(', ')}>>`;
  }
  return text;
}

export function matchesReplExpected(actualValue, expectedValue) {
  return canonicalizeReplValue(actualValue) === canonicalizeReplValue(expectedValue);
}
