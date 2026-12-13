import fs from 'node:fs/promises';
import path from 'node:path';
import { runJvm } from './docker.mjs';

/**
 * Evaluate a TLA+ expression using TLC inside the sandbox.
 *
 * Runs the user's spec in depth-first mode capped at depth 1 and supplies the
 * expression as an invariant. `Print("EVAL", v) = v` both prints the value and
 * evaluates to TRUE, so the check itself never fails.
 */
export async function evaluateExpression({
  runDir, mainName, cfg = '', expression, timeoutMs = 30_000, memoryMb = 512, signal = null,
}) {
  const expressionText = `LET v == (${expression}) IN Print("EVAL", v) = v`;
  await fs.writeFile(path.join(runDir, 'model.cfg'), cfg || 'SPECIFICATION Spec\n', 'utf8');

  const result = await runJvm(
    'tlc2.TLC',
    ['-config', 'model.cfg', '-workers', '1', '-dfid', '1', '-inv', expressionText, mainName],
    { runDir, timeoutMs, memoryMb, workers: 1, maxOutput: 2_000_000, signal },
  );
  const output = `${result.stdout}\n${result.stderr}`;
  const match = /^"EVAL"\s+(.*)$/m.exec(output);
  if (result.timedOut) {
    return { ok: false, error: '式の評価がタイムアウトしました', output: tail(output) };
  }
  if (result.overflow || result.diskExceeded || result.aborted) {
    return { ok: false, error: '式の評価が異常終了しました', output: tail(output) };
  }
  // TLC returns 255 for the -dfid/-inv evaluation mode even on success.
  // Require a printed value, a finished run, and no TLC error lines.
  const hasError = /^Error:/m.test(output) || /Unknown operator|Parse Error/i.test(output);
  if (!match || hasError || !/Finished in\s+\d+s/.test(output)) {
    const err = output.split(/\r?\n/).filter((l) => /^Error:|Unknown operator|Parse Error/i.test(l));
    return {
      ok: false,
      error: err[0] || '式を評価できませんでした',
      output: tail(output),
    };
  }
  return { ok: true, value: match[1].trim(), output: tail(output) };
}

function tail(text) {
  return text.split(/\r?\n/).slice(-40).join('\n').trim();
}
