// Helpers for reproducible run bundles (issue #17).
// A bundle contains the spec files, model config, options, result and the
// environment metadata needed to understand how the result was produced.

const MASK64 = (1n << 64n) - 1n;
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;

export function fnv1a64(text) {
  let hash = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * FNV_PRIME) & MASK64;
  }
  return hash.toString(16).padStart(16, '0');
}

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

export function computeSnapshotHash({ files = [], mainName = '', cfgName = '', cfg = '', options = {} }) {
  const normalized = (files || [])
    .filter((f) => f && typeof f.name === 'string' && typeof f.content === 'string')
    .map((f) => `file\u0000${f.name}\u0000${f.content}`)
    .sort();
  return fnv1a64([
    `main\u0000${mainName}`,
    `cfg\u0000${cfgName}`,
    `cfgtext\u0000${cfg}`,
    `options\u0000${stableStringify(options || {})}`,
    ...normalized,
  ].join('\n'));
}

export function shortHash(hash, length = 10) {
  return hash ? String(hash).slice(0, length) : '';
}

export const OPTION_LABELS = {
  workers: 'workers',
  timeoutSec: 'タイムアウト',
  memoryMb: 'メモリ上限',
  diskMb: 'ディスク上限',
  mode: '探索モード',
  depth: '深さ',
  simulations: '試行回数',
  dfidDepth: 'DFS 深さ',
  seed: 'seed',
  coverageMin: 'カバレッジ',
  maxSetSize: 'maxSetSize',
  checkDeadlock: 'デッドロック検査',
  continueOnViolation: '違反後も継続',
  diffTrace: '差分トレース',
  dumpGraph: '状態グラフ',
};

function normalizeFile(file) {
  if (!file || typeof file.name !== 'string' || typeof file.content !== 'string') return null;
  const name = file.name.replace(/[^A-Za-z0-9_.-]/g, '_');
  if (!/\.(tla|cfg)$/i.test(name)) return null;
  return { name, content: file.content };
}

/**
 * Validate a run bundle imported from JSON and return a run record suitable
 * for IndexedDB. Throws a user-facing Error when the bundle is not usable.
 */
export function validateRunBundle(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('JSON オブジェクトではありません');
  }
  const files = Array.isArray(raw.files)
    ? raw.files.map(normalizeFile).filter(Boolean)
    : [];
  if (files.length === 0) throw new Error('.tla / .cfg ファイルが含まれていません');
  if (!files.some((f) => f.name.endsWith('.tla'))) throw new Error('.tla ファイルが含まれていません');
  if (!raw.result || typeof raw.result !== 'object' || Array.isArray(raw.result)) {
    throw new Error('検証結果 (result) が含まれていません');
  }

  const mainName = typeof raw.mainName === 'string' && files.some((f) => f.name === raw.mainName)
    ? raw.mainName
    : files.find((f) => f.name.endsWith('.tla')).name;
  const cfgName = typeof raw.cfgName === 'string' && files.some((f) => f.name === raw.cfgName)
    ? raw.cfgName
    : files.find((f) => f.name.endsWith('.cfg'))?.name || null;
  const cfg = typeof raw.cfg === 'string'
    ? raw.cfg
    : files.find((f) => f.name === cfgName)?.content || '';
  const options = raw.options && typeof raw.options === 'object' && !Array.isArray(raw.options)
    ? raw.options
    : {};

  const log = Array.isArray(raw.log)
    ? raw.log.filter((entry) => entry && typeof entry.line === 'string').slice(-500)
    : [];

  const run = {
    id: `run-import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: Number.isFinite(raw.at) ? raw.at : Date.now(),
    label: String(raw.label || mainName || 'インポートした実行'),
    mainName,
    cfgName,
    files,
    cfg,
    options,
    result: raw.result,
    environment: raw.environment && typeof raw.environment === 'object' ? raw.environment : null,
    log,
    imported: true,
  };
  run.snapshotHash = typeof raw.snapshotHash === 'string' && /^[0-9a-f]{16}$/.test(raw.snapshotHash)
    ? raw.snapshotHash
    : computeSnapshotHash({ files, mainName, cfgName, cfg, options });
  return run;
}

export function diffOptions(a = {}, b = {}) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return keys
    .filter((key) => stableStringify(a[key]) !== stableStringify(b[key]))
    .map((key) => ({ key, label: OPTION_LABELS[key] || key, a: a[key], b: b[key] }));
}

export function diffFileNames(a = [], b = []) {
  const nameOf = (f) => f && f.name;
  const left = new Set(a.map(nameOf).filter(Boolean));
  const right = new Set(b.map(nameOf).filter(Boolean));
  return {
    removed: [...left].filter((n) => !right.has(n)).sort(),
    added: [...right].filter((n) => !left.has(n)).sort(),
    changed: [...left].filter((n) => {
      if (!right.has(n)) return false;
      const fa = a.find((f) => f.name === n);
      const fb = b.find((f) => f.name === n);
      return fa?.content !== fb?.content;
    }).sort(),
  };
}
