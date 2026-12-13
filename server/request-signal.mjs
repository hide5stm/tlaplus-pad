/**
 * Abort signal for an HTTP request. Aborts when the client disconnects while
 * the response has not finished.
 */
export function requestAbortSignal(req, res) {
  const controller = new AbortController();
  const abort = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on('aborted', abort);
  res.on('close', abort);
  return {
    signal: controller.signal,
    cleanup() {
      req.off('aborted', abort);
      res.off('close', abort);
    },
  };
}
