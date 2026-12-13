/**
 * A JVM run only counts as successful when the container exited normally and
 * no timeout / output / disk limit was hit.
 */
export function runSucceeded(result, summary) {
  return Boolean(summary?.ok)
    && result?.code === 0
    && !result?.timedOut
    && !result?.overflow
    && !result?.diskExceeded
    && !result?.aborted;
}
