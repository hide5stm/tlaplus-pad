/**
 * Small fair semaphore shared by all endpoints that start a JVM container.
 * `acquire()` resolves with a release function.
 */
export function createLimiter(maxActive = 3, maxQueue = 10) {
  let active = 0;
  const queue = [];

  const next = () => {
    if (active >= maxActive || queue.length === 0) return;
    const job = queue.shift();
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
    acquire() {
      if (active < maxActive) {
        active++;
        return Promise.resolve(() => { active--; next(); });
      }
      if (queue.length >= maxQueue) {
        const err = new Error('サーバーが混み合っています。しばらく待ってください。');
        err.code = 'BUSY';
        return Promise.reject(err);
      }
      return new Promise((resolve) => queue.push({ resolve }));
    },
    async run(fn) {
      const release = await this.acquire();
      try {
        return await fn();
      } finally {
        release();
      }
    },
  };
}
