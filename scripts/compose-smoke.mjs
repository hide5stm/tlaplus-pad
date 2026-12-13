import fs from 'node:fs/promises';

const base = (process.env.APP_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');

const files = [
  { name: 'Counter.tla', content: await fs.readFile('specs/Counter.tla', 'utf8') },
];
const cfg = await fs.readFile('specs/Counter.cfg', 'utf8');

const health = await fetch(`${base}/api/health`);
if (!health.ok) {
  console.error('health check failed', health.status);
  process.exit(1);
}

const response = await fetch(`${base}/api/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    files,
    main: 'Counter.tla',
    cfg,
    options: { workers: 1, timeoutSec: 30, memoryMb: 512 },
  }),
});
if (!response.ok) {
  console.error('verify request failed', response.status, await response.text());
  process.exit(1);
}

const text = await response.text();
const events = text.split('\n\n').filter(Boolean)
  .map((block) => {
    try { return JSON.parse(block.replace(/^data: /, '')); } catch { return null; }
  })
  .filter(Boolean);
const result = events.find((e) => e.type === 'result');
if (!result?.ok) {
  console.error('TLC verification failed:', result?.error);
  process.exit(1);
}
console.log(`compose smoke OK: ${result.stats?.generated ?? '?'} states generated`);
