export function stripAnsi(value) {
  return String(value || '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
}

/** Normalize the fresh output produced after sending one REPL input line. */
export function normalizeReplResult(text) {
  let out = stripAnsi(text).replace(/\r/g, '').trim();
  // TLC REPL prints a trailing prompt after each evaluated expression.
  for (let i = 0; i < 4; i++) {
    const next = out.replace(/\(tla\+\)\s*$/, '').trim();
    if (next === out) break;
    out = next;
  }
  // If startup logs or an earlier prompt are included in the fresh segment,
  // keep only the output following the last prompt marker.
  const marker = '(tla+)';
  const idx = out.lastIndexOf(marker);
  if (idx >= 0) {
    const candidate = out.slice(idx + marker.length).trim();
    if (candidate) out = candidate;
  }
  return out;
}

export function extractReplResult(beforeRaw, afterRaw) {
  const before = String(beforeRaw || '');
  const after = String(afterRaw || '');
  // Server output is append-only until its cap; slice raw output so ANSI
  // sequences in earlier output cannot change the offset.
  const fresh = after.startsWith(before) ? after.slice(before.length) : after;
  return normalizeReplResult(fresh);
}

/** True only when a fresh REPL prompt has arrived after the submitted line. */
export function isReplPromptComplete(freshRaw) {
  const text = stripAnsi(freshRaw).replace(/\r/g, '').trimEnd();
  return /(?:^|\n)\(tla\+\)$/.test(text);
}

function splitTopLevelComma(text) {
  const parts = [];
  let start = 0;
  let depth = 0;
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
    if (ch === '<' && text[i + 1] === '<') {
      depth++;
      i++;
      continue;
    }
    if (ch === '>' && text[i + 1] === '>') {
      depth = Math.max(0, depth - 1);
      i++;
      continue;
    }
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/**
 * Canonicalize simple REPL values for comparison: sets are order-insensitive,
 * tuples keep order. This is intentionally a lightweight value normalizer;
 * complex function/record/string edge cases should be evaluated in TLA+.
 */
export function canonicalizeReplValue(value) {
  const text = normalizeReplResult(value);
  if (text.startsWith('{') && text.endsWith('}')) {
    const inner = text.slice(1, -1).trim();
    if (!inner) return '{}';
    const parts = splitTopLevelComma(inner).map((part) => canonicalizeReplValue(part.trim()));
    parts.sort();
    return `{${parts.join(', ')}}`;
  }
  if (text.startsWith('<<') && text.endsWith('>>')) {
    const inner = text.slice(2, -2).trim();
    if (!inner) return '<<>>';
    const parts = splitTopLevelComma(inner).map((part) => canonicalizeReplValue(part.trim()));
    return `<<${parts.join(', ')}>>`;
  }
  return text;
}

/** Compare a REPL result with the expected course answer. */
export function matchesReplExpected(actual, expected) {
  return canonicalizeReplValue(actual) === canonicalizeReplValue(expected);
}
