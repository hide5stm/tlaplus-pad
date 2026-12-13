/**
 * Small fair semaphore shared by all endpoints that start a JVM container.
 * `acquire(signal)` resolves with a release function. Queued requests can be
 * cancelled via an AbortSignal or the optional queue timeout.
 */
export function createLimiter(maxActive = 3, maxQueue = 10, {
  queueTimeoutMs = Number(process.env.PAD_QUEUE_TIMEOUT_MS || 300_000),
} = {}) {
  let active = 0;
  const queue = [];

  const abortError = () => {
    const err = new Error('リクエストはキャンセルされました');
    err.name = 'AbortError';
    return err;
  };

  const remove = (entry) => {
    const index = queue.indexOf(entry);
    if (index >= 0) queue.splice(index, 1);
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.signal && entry.onAbort) entry.signal.removeEventListener('abort', entry.onAbort);
  };

  const next = () => {
    if (active >= maxActive || queue.length === 0) return;
    const job = queue.shift();
    if (job.timer) clearTimeout(job.timer);
    if (job.signal && job.onAbort) job.signal.removeEventListener('abort', job.onAbort);
    active++;
    job.resolve(() => {
      active--;
      next();
    });
  };

  return {
    get active() { return active; },
    get queued() { return queue.length; },
    get maxActive() { return maxActive; },
    acquire(signal) {
      if (signal?.aborted) return Promise.reject(abortError());
      if (active < maxActive) {
        active++;
        return Promise.resolve(() => { active--; next(); });
      }
      if (queue.length >= maxQueue) {
        const err = new Error('サーバーが混み合っています。しばらく待ってください。');
        err.code = 'BUSY';
        return Promise.reject(err);
      }
      return new Promise((resolve, reject) => {
        const entry = { resolve, reject, signal, onAbort: null, timer: null };
        if (signal) {
          entry.onAbort = () => {
            remove(entry);
            reject(abortError());
          };
          signal.addEventListener('abort', entry.onAbort, { once: true });
        }
        if (queueTimeoutMs > 0) {
          entry.timer = setTimeout(() => {
            remove(entry);
            const err = new Error('待機時間が上限を超えました');
            err.code = 'QUEUE_TIMEOUT';
            reject(err);
          }, queueTimeoutMs);
          entry.timer.unref?.();
        }
        queue.push(entry);
      });
    },
    async run(fn, signal) {
      const release = await this.acquire(signal);
      try {
        return await fn();
      } finally {
        release();
      }
    },
  };
}
