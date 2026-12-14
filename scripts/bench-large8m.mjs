#!/usr/bin/env node
// Run benchmarks/Large8M through the Pad API and print the result.
// Requires a running Pad server: npm run bench:8m
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = process.env.PAD_URL || 'http://127.0.0.1:8787';
const mainName = 'Large8M.tla';
const files = await Promise.all([`${mainName}`, 'Large8M.cfg'].map(async (name) => ({
  name,
  content: await fs.readFile(path.join(ROOT, 'benchmarks', name), 'utf8'),
})));
const cfg = files.find((f) => f.name.endsWith('.cfg')).content;

const started = Date.now();
const res = await fetch(new URL('/api/verify', APP), {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    files,
    main: mainName,
    cfg,
    options: {
      workers: 8,
      timeoutSec: 1800,
      memoryMb: 4096,
      diskMb: 4096,
      mode: 'bfs',
      checkDeadlock: false,
    },
  }),
});
if (!res.ok || !res.body) {
  console.error(`HTTP ${res.status}: ${await res.text()}`);
  process.exit(1);
}

const text = await res.text();
const events = text.split('\n\n')
  .filter(Boolean)
  .map((block) => {
    try { return JSON.parse(block.replace(/^data: /, '')); } catch { return null; }
  })
  .filter(Boolean);
const result = events.find((e) => e.type === 'result');
const stats = result?.stats || {};

console.log(`elapsed: ${((Date.now() - started) / 1000).toFixed(1)}s`);
console.log(`ok: ${result?.ok} (${result?.outcome?.label || result?.outcome?.kind || '—'})`);
console.log(`generated: ${stats.generated?.toLocaleString()}`);
console.log(`distinct: ${stats.distinct?.toLocaleString()}`);
console.log(`depth: ${stats.depth}`);
console.log(`TLC time: ${stats.seconds}s`);
if (!result?.ok) {
  console.error(result?.error || 'TLC failed');
  process.exit(1);
}
