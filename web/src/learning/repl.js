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

/** Compare a REPL result with the expected course answer. */
export function matchesReplExpected(actual, expected) {
  return normalizeReplResult(actual) === normalizeReplResult(expected);
}
