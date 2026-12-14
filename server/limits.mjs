// Resource limits for large TLC runs (issue #16).
// Values can be tuned for the host in .env / docker-compose.yml.

function envInt(name, fallback, lo, hi) {
  const raw = process.env[name];
  if (raw == null || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

export const LIMITS = {
  maxMemoryMb: envInt('TLC_MAX_MEMORY_MB', 8192, 256, 65536),
  maxTimeoutSec: envInt('TLC_MAX_TIMEOUT_SEC', 3600, 5, 86400),
  maxDiskMb: envInt('TLC_MAX_DISK_MB', 4096, 16, 262144),
  defaultDiskMb: envInt('TLC_DEFAULT_DISK_MB', 1024, 16, 262144),
  // Counterexample traces larger than this are summarized for the browser.
  maxTraceStates: envInt('TLC_MAX_TRACE_STATES', 5000, 100, 200000),
  traceFileMb: envInt('TLC_MAX_TRACE_FILE_MB', 8, 1, 256),
  graphMb: envInt('TLC_MAX_GRAPH_MB', 2, 1, 256),
  outputMb: envInt('TLC_MAX_OUTPUT_MB', 16, 1, 256),
  // Headroom for the JVM, GC and the TLC runtime outside -Xmx.
  containerOverheadMb: envInt('TLC_CONTAINER_OVERHEAD_MB', 512, 128, 4096),
};

if (LIMITS.defaultDiskMb > LIMITS.maxDiskMb) {
  LIMITS.defaultDiskMb = LIMITS.maxDiskMb;
}
