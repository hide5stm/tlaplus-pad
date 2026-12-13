import test from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from '../limiter.js';

test('limits active jobs and queues waiters', async () => {
  const limiter = createLimiter(2, 2);
  const r1 = await limiter.acquire();
  const r2 = await limiter.acquire();
  assert.equal(limiter.active, 2);
  const waiting = limiter.acquire();
  assert.equal(limiter.queued, 1);
  r1();
  const r3 = await waiting;
  assert.equal(limiter.active, 2);
  r2();
  r3();
  assert.equal(limiter.active, 0);
});

test('rejects when the queue is full', async () => {
  const limiter = createLimiter(1, 0);
  const release = await limiter.acquire();
  await assert.rejects(() => limiter.acquire(), /混み合っています/);
  release();
});
