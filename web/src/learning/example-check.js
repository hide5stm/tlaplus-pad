// Classify TLC verification results strictly against a course example's
// expected outcome. Inconclusive/partial/error results never satisfy success
// or an expected violation/deadlock classification.

export function checkExampleResult(expected, result) {
  if (!result || typeof result !== 'object') {
    return { ok: false, actual: 'missing', reason: 'no TLC result event' };
  }
  if (result.stage && result.stage !== 'tlc') {
    return {
      ok: false,
      actual: result.outcome?.kind || result.stage,
      reason: `unexpected stage: ${result.stage}${result.error ? ` (${result.error})` : ''}`,
    };
  }
  const actual = result.outcome?.kind || 'unknown';
  if (expected === 'success') {
    const ok = result.ok === true
      && actual === 'success'
      && result.exhaustive === true
      && result.outcome?.exhaustive === true;
    return {
      ok,
      actual,
      reason: ok ? '' : (result.error || `expected complete exhaustive success, got ${actual} (exhaustive=${String(result.exhaustive)})`),
    };
  }
  if (expected === 'invariant-violation' || expected === 'deadlock') {
    const ok = result.ok === false && actual === expected && result.outcome?.conclusive !== false;
    return {
      ok,
      actual,
      reason: ok ? '' : (result.error || `expected ${expected}, got ${actual} (ok=${String(result.ok)})`),
    };
  }
  return { ok: false, actual, reason: `unsupported expected outcome: ${String(expected)}` };
}
