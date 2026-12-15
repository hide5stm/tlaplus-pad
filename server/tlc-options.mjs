import { LIMITS } from './limits.mjs';

function clampInt(value, fallback, lo, hi) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

export function normalizeOptions(input = {}) {
  const mode = ['bfs', 'simulate', 'dfs'].includes(input.mode) ? input.mode : 'bfs';
  const backend = input.backend === 'apalache' ? 'apalache' : 'tlc';
  return {
    backend,
    apalacheLength: clampInt(input.apalacheLength, 10, 1, 1000),
    workers: clampInt(input.workers, 2, 1, 8),
    timeoutSec: clampInt(input.timeoutSec, 60, 5, LIMITS.maxTimeoutSec),
    memoryMb: clampInt(input.memoryMb, 1024, 256, LIMITS.maxMemoryMb),
    diskMb: clampInt(input.diskMb, LIMITS.defaultDiskMb, 16, LIMITS.maxDiskMb),
    mode,
    depth: clampInt(input.depth, 100, 1, 100_000),
    simulations: clampInt(input.simulations, 100, 1, 100_000),
    dfidDepth: clampInt(input.dfidDepth, 4, 1, 1000),
    seed: input.seed === '' || input.seed == null ? null : clampInt(input.seed, 0, -2_147_483_648, 2_147_483_647),
    coverageMin: clampInt(input.coverageMin, 0, 0, 60),
    maxSetSize: clampInt(input.maxSetSize, 0, 0, 100_000_000),
    checkDeadlock: input.checkDeadlock !== false,
    continueOnViolation: Boolean(input.continueOnViolation),
    diffTrace: Boolean(input.diffTrace),
    dumpGraph: Boolean(input.dumpGraph),
  };
}

export function buildTlcArgs(options, cfgName, specName, traceName = 'trace.json') {
  const args = ['-config', cfgName, '-workers', String(options.workers)];

  if (options.mode === 'simulate') {
    args.push('-simulate', `num=${options.simulations}`);
    args.push('-depth', String(options.depth));
    if (options.seed != null) args.push('-seed', String(options.seed));
  } else if (options.mode === 'dfs') {
    args.push('-dfid', String(options.dfidDepth));
  }

  if (options.coverageMin > 0) args.push('-coverage', String(options.coverageMin));
  if (!options.checkDeadlock) args.push('-deadlock');
  if (options.continueOnViolation) args.push('-continue');
  if (options.diffTrace) args.push('-difftrace');
  if (options.maxSetSize > 0) args.push('-maxSetSize', String(options.maxSetSize));
  if (options.mode !== 'simulate') args.push('-dumpTrace', 'json', traceName);
  if (options.dumpGraph && options.mode === 'bfs') {
    args.push('-dump', 'dot,colorize,actionlabels', 'graph.dot');
  }

  args.push(specName);
  return args;
}

export function extractCoverage(output) {
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((l) => /coverage statistics/i.test(l));
  if (start < 0) return '';
  const collected = [];
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    collected.push(line);
    if (/^End of statistics\./.test(line.trim())) break;
    if (/^Finished in/.test(line.trim()) && collected.length > 2) break;
    if (collected.length > 500) break;
  }
  return collected.join('\n').trim();
}
