import fs from 'node:fs/promises';
import path from 'node:path';
import { outcome } from './parse.mjs';
import { parseItfTrace } from './trace-json.mjs';

export const APALACHE_VERSION = 'v0.63.0';
// Official Apalache image pinned by registry digest (immutable).
export const APALACHE_IMAGE = process.env.TLA_APALACHE_IMAGE
  || 'ghcr.io/apalache-mc/apalache@sha256:b8515bd9200e0824e7cbe55bd0137ec70a4be3a59e3749a5584afa761ffb548b';
export const APALACHE_ENTRYPOINT = '/opt/apalache/bin/apalache-mc';

export function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return String(text || '').replace(/\x1b\[[0-9;]*m/g, '');
}

export function buildApalacheArgs(options, cfgName, specName) {
  const args = [
    'check',
    `--config=${cfgName}`,
    `--length=${options.apalacheLength}`,
    '--output-traces',
  ];
  if (!options.checkDeadlock) args.push('--no-deadlock');
  args.push(specName);
  return args;
}

function apalacheSeconds(clean) {
  const took = clean.match(/It took me\s+(\d+)\s+days?\s+(\d+)\s+hours?\s+(\d+)\s+min\s+(\d+)\s+sec/);
  if (took) {
    const seconds = Number(took[1]) * 86400 + Number(took[2]) * 3600 + Number(took[3]) * 60 + Number(took[4]);
    return seconds;
  }
  const total = clean.match(/Total time:\s+([\d.]+)\s*sec/);
  if (total) return Number(total[1]);
  return undefined;
}

export function parseApalacheResult(output, { length = 10 } = {}) {
  const clean = stripAnsi(output);
  const lines = clean.split(/\r?\n/);
  const diagnostics = [];
  const errors = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+[EWI]@\d{2}:\d{2}:\d{2}\.\d+\s*$/, '').trim();
    if (!line) continue;
    const loc = /^([A-Za-z_][A-Za-z0-9_.-]*\.tla):(\d+):(\d+)(?:-\d+:\d+)?:\s*(.+)$/.exec(line);
    if (loc) {
      const module = loc[1].replace(/\.tla$/, '');
      const message = loc[4].trim();
      diagnostics.push({
        source: 'apalache',
        severity: 'error',
        line: Number(loc[2]),
        col: Number(loc[3]),
        module,
        message,
      });
      errors.push(message);
      continue;
    }
    if (/^(?:type input error|Input error|Unexpected error|Usage:|EXITCODE: ERROR \(255\))/i.test(line)) {
      if (!errors.includes(line)) errors.push(line);
    }
  }

  const hasNoError = /The outcome is: NoError|Checker reports no error up to computation length/i.test(clean);
  const deadlock = /The outcome is: Deadlock|Found a deadlock\./i.test(clean);
  const violated = /The outcome is: Error|Found \d+ error\(s\)|state invariant \d+ violated/i.test(clean);
  const inputFailed = /type input error|Input error|Expected a type annotation|EXITCODE: ERROR \(255\)|Unexpected error/i.test(clean)
    || diagnostics.length > 0;

  const invMatch = clean.match(/Using inv predicate\(s\)\s+(.+?)\s+from the TLC config/);
  const detail = invMatch ? invMatch[1].trim() : null;

  let kind = 'error';
  let ok = false;
  let error = null;
  if (hasNoError && !/EXITCODE: ERROR/i.test(clean)) {
    kind = 'apalache-bounded';
    ok = true;
  } else if (deadlock) {
    kind = 'deadlock';
    error = 'Apalache: deadlock reached';
  } else if (violated) {
    kind = 'invariant-violation';
    error = `Apalache: invariant violation${detail ? ` (${detail})` : ''}`;
  } else if (inputFailed) {
    kind = 'analysis-failed';
    error = diagnostics[0]?.message || errors[0] || 'Apalache の入力解析に失敗しました';
  } else {
    error = errors[0] || 'Apalache did not complete successfully';
  }

  const outcomeInfo = outcome(kind, { mode: 'apalache', detail });
  const seconds = apalacheSeconds(clean);
  return {
    ok,
    error,
    errors: errors.length > 0 ? errors : (error ? [error] : []),
    diagnostics,
    stats: {
      ...(seconds != null ? { seconds } : {}),
      length,
    },
    trace: [],
    traceSummary: { summarized: false, totalStates: 0, omittedStates: 0 },
    outcome: outcomeInfo,
    exhaustive: false,
    conclusive: outcomeInfo.conclusive,
  };
}

async function findItfFiles(dir, depth = 0, out = []) {
  if (depth > 6) return out;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await findItfFiles(full, depth + 1, out);
    } else if (/^violation.*\.itf\.json$/i.test(entry.name)) {
      try {
        const st = await fs.stat(full);
        out.push({ path: full, mtime: st.mtimeMs, size: st.size });
      } catch {
        // ignore race
      }
    }
  }
  return out;
}

export async function findApalacheTrace(runDir, { maxStates = 0, maxFileMb = 8 } = {}) {
  const files = await findItfFiles(path.join(runDir, '_apalache-out'));
  files.sort((a, b) => b.mtime - a.mtime);
  for (const file of files) {
    if (file.size > maxFileMb * 1024 * 1024) continue;
    try {
      const trace = parseItfTrace(await fs.readFile(file.path, 'utf8'), { maxStates });
      if (trace) return trace;
    } catch {
      // try next candidate
    }
  }
  return null;
}
