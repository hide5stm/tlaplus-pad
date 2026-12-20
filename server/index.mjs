import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JAR, ROOT, isPlusCal, makeRunDir, removeRunDir } from './java.mjs';
import { cleanupOrphans, dockerStatus, imageStatus, runJvm } from './docker.mjs';
import {
  APALACHE_ENTRYPOINT, APALACHE_IMAGE, APALACHE_VERSION,
  buildApalacheArgs, findApalacheTrace, parseApalacheResult, stripAnsi,
} from './apalache.mjs';
import { outcome, parsePcalDiagnostics, parseSanyDiagnostics, parseTlcResult } from './parse.mjs';
import { buildTlcArgs, extractCoverage, normalizeOptions } from './tlc-options.mjs';
import { parseJsonTrace } from './trace-json.mjs';
import { readVersions } from './version.mjs';
import { LIMITS } from './limits.mjs';
import { createLimiter } from './limiter.js';
import { mapCoverageText } from './line-map.js';
import { runSucceeded } from './run-status.mjs';
import { hostnameOf } from './host.mjs';
import { requestAbortSignal } from './request-signal.mjs';
import { createReplSession } from './repl.mjs';
import { createDebugSession } from './debug.mjs';
import { evaluateExpression } from './eval.mjs';
import { convertUnicodeToAscii } from '../shared/tla-unicode.js';
import {
  DEFAULT_CFG, attachFiles, collectWorkspace, moduleToFile, translateAll, writeTlaFiles,
} from './workspace.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

const app = express();
app.disable('x-powered-by');

// Basic DNS-rebinding mitigation. Set PAD_ALLOWED_HOSTS to a comma-separated
// list (e.g. "127.0.0.1,localhost,pad.local") when exposing Pad on a LAN.
const allowedHosts = new Set(
  (process.env.PAD_ALLOWED_HOSTS || '127.0.0.1,localhost,[::1]')
    .split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
);
app.use((req, res, next) => {
  const host = hostnameOf(req.headers.host);
  if (!allowedHosts.has(host)) {
    return res.status(403).json({ ok: false, error: 'Host not allowed' });
  }
  next();
});
app.use(express.json({ limit: '4mb' }));

const limiter = createLimiter(3, 10);

async function acquireSlot(req, res) {
  const { signal, cleanup } = requestAbortSignal(req, res);
  try {
    const release = await limiter.acquire(signal);
    return { release, signal, cleanup };
  } catch (err) {
    cleanup();
    return { error: err };
  }
}

function sendSlotError(res, err) {
  if (res.headersSent || res.writableEnded) return;
  const status = err.code === 'BUSY' ? 429 : 408;
  res.status(status).json({ ok: false, error: err.message });
}
const VERSIONS = await readVersions();
const replSessions = new Map();
const debugSessions = new Map();

function randomSessionId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}


app.get('/api/health', async (_req, res) => {
  const docker = await dockerStatus();
  let jar = false;
  try {
    await fs.access(JAR);
    jar = true;
  } catch {
    jar = false;
  }
  const apalache = await imageStatus(APALACHE_IMAGE);
  res.status(docker.ok && jar ? 200 : 503).json({
    ok: docker.ok && jar,
    jar: jar ? path.relative(ROOT, JAR) : null,
    engine: docker.engine,
    version: `tla2tools ${VERSIONS.tlaTools.release}`,
    versions: VERSIONS,
    node: process.version,
    docker,
    apalache: { ...apalache, version: APALACHE_VERSION },
    limits: LIMITS,
    limiter: { active: limiter.active, queued: limiter.queued, maxActive: limiter.maxActive },
  });
});

/**
 * POST /api/translate  { files, main }  (legacy: { spec })
 * Runs pcal.trans for every PlusCal module in the workspace.
 */
app.post('/api/translate', async (req, res) => {
  let ws;
  try {
    ws = collectWorkspace(req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: String(err?.message || err) });
  }
  const slot = await acquireSlot(req, res);
  if (slot.error) return sendSlotError(res, slot.error);
  const { release, signal, cleanup } = slot;
  let dir;
  try {
    dir = await makeRunDir();
    await writeTlaFiles(dir, ws.files);
    const { translations, diagnostics } = await translateAll(dir, ws.files, ws.tlaNames, { signal });
    res.json({
      ok: diagnostics.length === 0,
      pluscal: ws.tlaNames.some((n) => isPlusCal(ws.files.get(n))),
      main: ws.main,
      translated: translations[ws.main] || ws.files.get(ws.main) || '',
      translations,
      diagnostics,
    });
  } catch (err) {
    if (!res.headersSent && !res.writableEnded) res.status(500).json({ ok: false, error: describeError(err) });
  } finally {
    try { if (dir) await removeRunDir(dir); } finally { release(); cleanup(); }
  }
});

/**
 * POST /api/lint  { files, main }
 * PlusCal translation + SANY semantic analysis of the main module.
 */
app.post('/api/lint', async (req, res) => {
  let ws;
  try {
    ws = collectWorkspace(req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: String(err?.message || err) });
  }
  const slot = await acquireSlot(req, res);
  if (slot.error) return sendSlotError(res, slot.error);
  const { release, signal, cleanup } = slot;
  let dir;
  try {
    dir = await makeRunDir();
    await writeTlaFiles(dir, ws.files);

    const { translations, lineMaps, diagnostics: pcalDiags } = await translateAll(dir, ws.files, ws.tlaNames, { signal });
    const translated = translations[ws.main] || ws.files.get(ws.main) || '';
    if (pcalDiags.length > 0) {
      return res.json({
        ok: false, stage: 'pcal', diagnostics: pcalDiags,
        main: ws.main, translated, translations,
      });
    }

    const sany = await runJvm('tla2sany.SANY', [ws.main], { runDir: dir, timeoutMs: 45_000, signal });
    const output = `${sany.stdout}\n${sany.stderr}`;
    const diagnostics = attachFiles(
      parseSanyDiagnostics(output), moduleToFile(translations), ws.main, lineMaps,
    );
    const ok = sany.code === 0
      && !sany.timedOut
      && !sany.overflow
      && !sany.aborted
      && diagnostics.every((d) => d.severity !== 'error');
    res.json({
      ok,
      stage: 'sany',
      main: ws.main,
      diagnostics,
      translated,
      translations,
      output: ok ? tail(output, 12) : tail(output, 60),
    });
  } catch (err) {
    if (!res.headersSent && !res.writableEnded) res.status(500).json({ ok: false, error: describeError(err) });
  } finally {
    try { if (dir) await removeRunDir(dir); } finally { release(); cleanup(); }
  }
});

/**
 * POST /api/eval  { files, main, cfg, expression }
 * Evaluate a constant-level TLA+ expression in the sandbox.
 */
app.post('/api/eval', async (req, res) => {
  let ws;
  try {
    ws = collectWorkspace(req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: String(err?.message || err) });
  }
  const expression = typeof req.body?.expression === 'string' ? req.body.expression.trim() : '';
  if (!expression || expression.length > 10_000) {
    return res.status(400).json({ ok: false, error: '評価する式を指定してください' });
  }
  const slot = await acquireSlot(req, res);
  if (slot.error) return sendSlotError(res, slot.error);
  const { release, signal, cleanup } = slot;
  let dir;
  try {
    dir = await makeRunDir();
    await writeTlaFiles(dir, ws.files);
    const { diagnostics } = await translateAll(dir, ws.files, ws.tlaNames, { signal });
    if (diagnostics.length > 0) {
      return res.status(400).json({
        ok: false, error: 'PlusCal の変換に失敗しました', diagnostics,
      });
    }
    const result = await evaluateExpression({
      runDir: dir,
      mainName: ws.main,
      cfg: ws.cfg,
      expression,
      timeoutMs: 30_000,
      memoryMb: 512,
      signal,
    });
    res.json({ ...result, main: ws.main, expression });
  } catch (err) {
    if (!res.headersSent && !res.writableEnded) res.status(500).json({ ok: false, error: describeError(err) });
  } finally {
    try { if (dir) await removeRunDir(dir); } finally { release(); cleanup(); }
  }
});

/**
 * POST /api/verify  { files, main, cfg, options }
 * Runs TLC in a Docker/Podman sandbox and streams progress as Server-Sent Events.
 */
app.post('/api/verify', async (req, res) => {
  let ws;
  try {
    ws = collectWorkspace(req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: String(err?.message || err) });
  }
  const slot = await acquireSlot(req, res);
  if (slot.error) return sendSlotError(res, slot.error);
  const { release, signal, cleanup } = slot;

  const options = normalizeOptions(req.body?.options);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  const send = (obj) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  let dir;
  let child = null;
  let aborted = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      aborted = true;
      child?.kill?.();
    }
  });

  try {
    const docker = await dockerStatus();
    if (!docker.ok) {
      send({
        type: 'result', ok: false, stage: 'sandbox',
        error: `コンテナサンドボックスを利用できません: ${docker.error}`,
        diagnostics: [], trace: [],
      });
      return;
    }

    dir = await makeRunDir();
    await writeTlaFiles(dir, ws.files);

    if (ws.tlaNames.some((n) => isPlusCal(ws.files.get(n)))) {
      send({ type: 'status', phase: 'translate', message: 'PlusCal を TLA+ に変換中…' });
    }
    const { translations, lineMaps, diagnostics: pcalDiags } = await translateAll(dir, ws.files, ws.tlaNames, { signal });
    if (pcalDiags.length > 0) {
      send({
        type: 'result', ok: false, stage: 'pcal',
        error: 'PlusCal の変換に失敗しました', diagnostics: pcalDiags, trace: [],
      });
      return;
    }

    const cfgPath = path.join(dir, 'model.cfg');
    await fs.writeFile(cfgPath, ws.cfg || DEFAULT_CFG, 'utf8');

    if (options.backend === 'apalache') {
      send({
        type: 'status',
        phase: 'run',
        message: `Apalache 起動 (length=${options.apalacheLength}, timeout=${options.timeoutSec}s, -Xmx${Math.max(256, options.memoryMb - 512)}m, disk=${options.diskMb}MB)`,
      });
      send({ type: 'translations', translations, main: ws.main });
      const apalacheArgs = buildApalacheArgs(options, 'model.cfg', ws.main);
      const jvmHeapMb = Math.max(256, options.memoryMb - 512);
      const result = await runJvm(null, [], {
        runDir: dir,
        timeoutMs: options.timeoutSec * 1000,
        maxOutput: LIMITS.outputMb * 1024 * 1024,
        memoryMb: options.memoryMb,
        workers: options.workers,
        maxDiskMb: options.diskMb,
        signal,
        image: APALACHE_IMAGE,
        entrypoint: APALACHE_ENTRYPOINT,
        command: apalacheArgs,
        mountJar: false,
        tmpfsMb: 256,
        tmpfsExec: true,
        env: { HOME: '/tmp', TMPDIR: '/tmp', JVM_ARGS: `-Xmx${jvmHeapMb}m` },
        onChild: (c) => { child = c; if (aborted) c.kill(); },
        onLine: (stream, line) => {
          line = stripAnsi(line);
          if (line.length > 4000) line = line.slice(0, 4000) + '…';
          send({ type: 'log', stream, line });
        },
      });

      const output = `${result.stdout}\n${result.stderr}`;
      const summary = parseApalacheResult(output, { length: options.apalacheLength });
      let outcomeInfo = summary.outcome;
      if (result.timedOut) {
        summary.error = `タイムアウト (${options.timeoutSec}秒) のため Apalache を停止しました`;
        outcomeInfo = outcome('timeout', { mode: 'apalache' });
      } else if (result.aborted) {
        summary.error = 'クライアントの切断または停止により Apalache を中断しました';
        outcomeInfo = outcome('aborted', { mode: 'apalache' });
      } else if (result.overflow || result.diskExceeded) {
        summary.error = result.overflow
          ? '出力が上限を超えたため Apalache を停止しました'
          : 'ディスク使用量が上限を超えたため Apalache を停止しました';
        outcomeInfo = outcome('resource-limit', { mode: 'apalache' });
      }
      if (result.timedOut || result.aborted || result.overflow || result.diskExceeded) summary.ok = false;

      let traceData = null;
      if (outcomeInfo?.conclusive) {
        try {
          traceData = await findApalacheTrace(dir, {
            maxStates: LIMITS.maxTraceStates,
            maxFileMb: LIMITS.traceFileMb,
          });
        } catch {
          traceData = null;
        }
      }
      const diagnostics = summary.ok
        ? []
        : attachFiles(summary.diagnostics || [], moduleToFile(translations), ws.main, lineMaps);

      send({
        type: 'result',
        ok: runSucceeded(result, summary),
        stage: 'apalache',
        backend: 'apalache',
        error: summary.error,
        errors: summary.errors,
        stats: summary.stats,
        translated: translations[ws.main] || '',
        outcome: outcomeInfo,
        exhaustive: outcomeInfo?.exhaustive,
        conclusive: outcomeInfo?.conclusive,
        trace: [],
        traceSummary: { summarized: false, totalStates: 0, omittedStates: 0 },
        traceData,
        graph: '',
        graphError: '',
        coverage: '',
        options,
        main: ws.main,
        exitCode: result.code,
        diagnostics,
      });
      return;
    }

    const modeLabel = options.mode === 'simulate'
      ? `simulation (${options.simulations} traces, depth ${options.depth})`
      : options.mode === 'dfs'
        ? `DFS (dfid ${options.dfidDepth})`
        : 'BFS';
    send({
      type: 'status',
      phase: 'run',
      message: `TLC 起動 [${modeLabel}] (workers=${options.workers}, timeout=${options.timeoutSec}s, -Xmx${options.memoryMb}m, disk=${options.diskMb}MB)`,
    });
    send({ type: 'translations', translations, main: ws.main });

    const traceName = 'trace.json';
    const tlcArgs = buildTlcArgs(options, 'model.cfg', ws.main, traceName);

    const result = await runJvm('tlc2.TLC', tlcArgs, {
      runDir: dir,
      timeoutMs: options.timeoutSec * 1000,
      maxOutput: LIMITS.outputMb * 1024 * 1024,
      memoryMb: options.memoryMb,
      workers: options.workers,
      maxDiskMb: options.diskMb,
      signal,
      onChild: (c) => { child = c; if (aborted) c.kill(); },
      onLine: (stream, line) => {
        if (line.length > 4000) line = line.slice(0, 4000) + '…';
        send({ type: 'log', stream, line });
      },
    });

    const output = `${result.stdout}\n${result.stderr}`;
    const summary = parseTlcResult(output, { mode: options.mode, maxTraceStates: LIMITS.maxTraceStates });
    let outcomeInfo = summary.outcome;
    if (result.timedOut) {
      summary.error = `タイムアウト (${options.timeoutSec}秒) のため TLC を停止しました`;
      outcomeInfo = outcome('timeout', { mode: options.mode });
    } else if (result.aborted) {
      summary.error = 'クライアントの切断または停止により TLC を中断しました';
      outcomeInfo = outcome('aborted', { mode: options.mode });
    } else if (result.overflow || result.diskExceeded) {
      summary.error = result.overflow
        ? '出力が上限を超えたため TLC を停止しました'
        : 'ディスク使用量が上限を超えたため TLC を停止しました';
      outcomeInfo = outcome('resource-limit', { mode: options.mode });
    }
    if (result.timedOut || result.aborted || result.overflow || result.diskExceeded) summary.ok = false;

    let traceData = null;
    if (options.mode !== 'simulate') {
      try {
        const tracePath = path.join(dir, traceName);
        const traceStat = await fs.stat(tracePath);
        if (traceStat.size <= LIMITS.traceFileMb * 1024 * 1024) {
          traceData = parseJsonTrace(await fs.readFile(tracePath, 'utf8'), {
            maxStates: LIMITS.maxTraceStates,
          });
        }
      } catch {
        traceData = null;
      }
    }

    let graph = '';
    let graphError = '';
    if (options.dumpGraph && options.mode === 'bfs') {
      try {
        const graphPath = path.join(dir, 'graph.dot');
        const graphStat = await fs.stat(graphPath);
        if (graphStat.size > LIMITS.graphMb * 1024 * 1024) {
          graph = '';
          graphError = `状態グラフが大きすぎるため省略しました（上限 ${LIMITS.graphMb}MB）`;
        } else {
          graph = await fs.readFile(graphPath, 'utf8');
        }
      } catch {
        graphError = '状態グラフが生成されませんでした';
      }
    }

    const diagnostics = summary.ok
      ? []
      : attachFiles(parseSanyDiagnostics(output), moduleToFile(translations), ws.main, lineMaps);

    send({
      type: 'result',
      ok: runSucceeded(result, summary),
      stage: 'tlc',
      backend: 'tlc',
      error: summary.error,
      errors: summary.errors,
      stats: summary.stats,
      translated: translations[ws.main] || '',
      outcome: outcomeInfo,
      exhaustive: outcomeInfo?.exhaustive,
      conclusive: outcomeInfo?.conclusive,
      trace: summary.trace,
      traceSummary: summary.traceSummary,
      traceData,
      graph,
      graphError,
      coverage: mapCoverageText(extractCoverage(output), moduleToFile(translations), lineMaps),
      options,
      main: ws.main,
      exitCode: result.code,
      diagnostics,
    });
  } catch (err) {
    send({
      type: 'result', ok: false, stage: 'sandbox',
      error: describeError(err), diagnostics: [], trace: [],
    });
  } finally {
    try { if (dir) await removeRunDir(dir); } finally { release(); cleanup(); }
    if (!res.writableEnded) res.end();
  }
});

/**
 * POST /api/repl/start
 */
app.post('/api/repl/start', async (req, res) => {
  if (replSessions.size >= 2) {
    return res.status(429).json({ ok: false, error: '同時に開ける REPL は 2 セッションまでです' });
  }
  const options = normalizeOptions(req.body?.options || {});
  let dir;
  try {
    const docker = await dockerStatus();
    if (!docker.ok) {
      return res.status(503).json({ ok: false, error: `コンテナサンドボックスを利用できません: ${docker.error}` });
    }
    dir = await makeRunDir();
    const session = await createReplSession({
      runDir: dir,
      memoryMb: Math.min(options.memoryMb, 1024),
      maxDiskMb: Math.min(options.diskMb, 512),
    });
    const id = randomSessionId('repl');
    session.id = id;
    session.maxTimer = setTimeout(() => {
      if (replSessions.get(id)?.session === session) {
        replSessions.delete(id);
        void session.close().catch(() => {});
      }
    }, 30 * 60 * 1000);
    session.maxTimer.unref?.();
    replSessions.set(id, { session });
    res.json({ ok: true, sessionId: id });
  } catch (err) {
    if (dir) await removeRunDir(dir).catch(() => {});
    res.status(500).json({ ok: false, error: describeError(err) });
  }
});

app.get('/api/repl/poll', (req, res) => {
  const id = String(req.query.sessionId || '');
  const entry = replSessions.get(id);
  if (!entry) {
    // Polling races with close are normal; return 200 with the same protocol
    // shape so browsers do not log a failed network request while shutting down.
    return res.json({
      ok: true, missing: true, sessionId: id,
      revision: 0, outputStart: 0, outputEnd: 0, output: '',
      alive: false, exitCode: null,
    });
  }
  const session = entry.session;
  res.json({ ok: true, sessionId: id, ...session.snapshot() });
});

app.post('/api/repl/input', (req, res) => {
  const entry = replSessions.get(String(req.body?.sessionId || ''));
  if (!entry) return res.status(404).json({ ok: false, error: 'REPL セッションが見つかりません' });
  const input = typeof req.body?.input === 'string' ? req.body.input : '';
  if (!input.trim()) return res.status(400).json({ ok: false, error: '式を入力してください' });
  if (input.length > 20_000) return res.status(400).json({ ok: false, error: '入力が長すぎます（上限 20,000 文字）' });
  const rawRequestId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
  if (rawRequestId.length > 200) {
    return res.status(400).json({ ok: false, error: 'requestId が長すぎます（上限 200 文字）' });
  }
  const requestId = rawRequestId || randomSessionId('req');
  const session = entry.session;
  const result = session.submitInput(input, requestId);
  if (!result.accepted) {
    if (result.reason === 'ended') {
      return res.status(410).json({ ok: false, error: 'REPL は終了しています', reason: 'ended' });
    }
    if (result.reason === 'busy' || result.reason === 'lost') {
      return res.status(409).json({
        ok: false,
        error: result.reason === 'lost'
          ? '前の評価の出力境界が失われたため、このセッションでは入力できません'
          : '前の評価がまだ完了していません',
        reason: result.reason,
      });
    }
    return res.status(500).json({ ok: false, error: result.error || 'REPL への入力に失敗しました', reason: result.reason });
  }
  res.json({
    ok: true,
    sessionId: String(req.body?.sessionId || ''),
    requestId: result.requestId,
    acceptedAtOutputEnd: result.acceptedAtOutputEnd,
    acceptedRevision: result.acceptedRevision,
  });
});

app.post('/api/repl/close', async (req, res) => {
  const id = String(req.body?.sessionId || '');
  const entry = replSessions.get(id);
  if (!entry) return res.json({ ok: true, alreadyClosed: true });
  replSessions.delete(id);
  clearTimeout(entry.session.maxTimer);
  try {
    await entry.session.close();
    res.json({ ok: true });
  } catch (err) {
    // Do not report a cleanup failure as success. The session slot is freed
    // and repeated close remains idempotent.
    res.status(500).json({ ok: false, error: describeError(err) });
  }
});

/**
 * POST /api/debug/start  { files, main, cfg, options }
 */
app.post('/api/debug/start', async (req, res) => {
  if (debugSessions.size >= 2) {
    return res.status(429).json({ ok: false, error: '同時に開けるデバッグセッションは 2 件までです' });
  }
  let ws;
  try {
    ws = collectWorkspace(req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: String(err?.message || err) });
  }
  const options = normalizeOptions(req.body?.options || {});
  let dir;
  try {
    const docker = await dockerStatus();
    if (!docker.ok) {
      return res.status(503).json({ ok: false, error: `コンテナサンドボックスを利用できません: ${docker.error}` });
    }
    dir = await makeRunDir();
    await writeTlaFiles(dir, ws.files);
    const { diagnostics } = await translateAll(dir, ws.files, ws.tlaNames);
    if (diagnostics.length > 0) {
      await removeRunDir(dir);
      dir = null;
      return res.status(400).json({
        ok: false, error: 'PlusCal の変換に失敗しました', diagnostics,
      });
    }
    await fs.writeFile(path.join(dir, 'model.cfg'), ws.cfg || DEFAULT_CFG, 'utf8');
    const session = await createDebugSession({
      runDir: dir,
      specName: ws.main,
      cfgName: 'model.cfg',
      memoryMb: options.memoryMb,
      maxDiskMb: options.diskMb,
    });
    dir = null; // owned by the session
    const id = randomSessionId('debug');
    session.id = id;
    session.maxTimer = setTimeout(() => {
      if (debugSessions.get(id)?.session === session) {
        session.close();
        debugSessions.delete(id);
      }
    }, 30 * 60 * 1000);
    session.maxTimer.unref?.();
    debugSessions.set(id, { session });
    res.json({ ok: true, sessionId: id, main: ws.main });
  } catch (err) {
    if (dir) await removeRunDir(dir).catch(() => {});
    if (!res.headersSent) res.status(500).json({ ok: false, error: describeError(err) });
  }
});

app.get('/api/debug/state', (req, res) => {
  const entry = debugSessions.get(String(req.query.sessionId || ''));
  if (!entry) return res.status(404).json({ ok: false, error: 'デバッグセッションが見つかりません' });
  const session = entry.session;
  const since = Number(req.query.since);
  if (Number.isFinite(since) && since === session.revision) {
    return res.json({ ok: true, unchanged: true, revision: session.revision });
  }
  res.json(session.publicState());
});

app.post('/api/debug/command', async (req, res) => {
  const id = String(req.body?.sessionId || '');
  const entry = debugSessions.get(id);
  if (!entry) return res.status(404).json({ ok: false, error: 'デバッグセッションが見つかりません' });
  const action = String(req.body?.action || '');
  if (action === 'close') {
    debugSessions.delete(id);
    clearTimeout(entry.session.maxTimer);
    await entry.session.close().catch(() => {});
    return res.json({ ok: true });
  }
  try {
    const state = await entry.session.runCommand(action);
    res.json(state);
  } catch (err) {
    res.status(409).json({ ok: false, error: String(err?.message || err) });
  }
});

/**
 * POST /api/export-latex  { files, main }
 * Runs tla2tex in the sandbox and returns the generated .tex source.
 * The default JRE image has no TeX engine, so PDF compilation is optional.
 */
app.post('/api/export-latex', async (req, res) => {
  let ws;
  try {
    ws = collectWorkspace(req.body);
  } catch (err) {
    return res.status(400).json({ ok: false, error: String(err?.message || err) });
  }
  const slot = await acquireSlot(req, res);
  if (slot.error) return sendSlotError(res, slot.error);
  const { release, cleanup } = slot;
  let dir;
  try {
    dir = await makeRunDir();
    // tla2tex only understands ASCII operators. Normalize Unicode aliases
    // back to ASCII for the generated LaTeX run, leaving the workspace and
    // source files untouched.
    const texFiles = new Map();
    for (const [name, content] of ws.files) {
      texFiles.set(name, name.endsWith('.tla') ? convertUnicodeToAscii(content, { skipCommentsAndStrings: true }) : content);
    }
    await writeTlaFiles(dir, texFiles);
    const outBase = path.basename(ws.main, '.tla');
    const result = await runJvm('tla2tex.TLA', ['-out', outBase, ws.main], {
      runDir: dir,
      timeoutMs: 60_000,
      maxOutput: LIMITS.outputMb * 1024 * 1024,
      memoryMb: 1024,
      workers: 1,
      maxDiskMb: Math.min(LIMITS.defaultDiskMb, 512),
    });
    const texPath = path.join(dir, `${outBase}.tex`);
    let tex = null;
    try { tex = await fs.readFile(texPath, 'utf8'); } catch { tex = null; }
    if (!tex) {
      const output = `${result.stdout}\n${result.stderr}`;
      return res.status(422).json({
        ok: false,
        error: result.timedOut ? 'LaTeX 変換がタイムアウトしました' : 'LaTeX ファイルを生成できませんでした',
        output: tail(output, 40),
      });
    }
    const output = `${result.stdout}\n${result.stderr}`;
    const latexMissing = /Cannot run program "latex"|latex .*produced the following error/i.test(output);
    const failed = latexMissing || result.code !== 0 || result.timedOut || result.overflow || result.diskExceeded;
    res.json({
      ok: true,
      filename: `${outBase}.tex`,
      tex,
      pdf: false,
      warning: failed
        ? 'TeX エンジンがイメージに含まれないため .tex のみ生成しました。PDF 化するには TeX Live などでコンパイルしてください。'
        : null,
      output: tail(`${result.stdout}\n${result.stderr}`, 12),
    });
  } catch (err) {
    if (!res.headersSent && !res.writableEnded) res.status(500).json({ ok: false, error: describeError(err) });
  } finally {
    try { if (dir) await removeRunDir(dir); } finally { release(); cleanup(); }
  }
});

function describeError(err) {
  const message = String(err?.message || err);
  if (/docker|podman|container/i.test(message) || /ENOENT/.test(message)) {
    return `コンテナ実行に失敗しました: ${message}`;
  }
  return message;
}

function tail(text, lines) {
  return text.split(/\r?\n/).slice(-lines).join('\n').trim();
}

// Production static hosting (vite build output). During development Vite proxies /api.
const dist = path.join(ROOT, 'web', 'dist');
try {
  await fs.access(dist);
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} catch {
  // no build yet
}

const sandbox = await dockerStatus();
await cleanupOrphans();
if (!sandbox.ok) {
  console.warn(`[sandbox] コンテナイメージ ${sandbox.image} を利用できません: ${sandbox.error}`);
  console.warn('[sandbox] 先に `npm run docker:build` または `npm run podman:build` を実行してください。');
} else {
  console.log(`[sandbox] ${sandbox.engine} image ${sandbox.image} (${sandbox.id})`);
}

const shutdown = async (signal) => {
  console.log(`[shutdown] ${signal}: stopping sandbox containers...`);
  for (const entry of replSessions.values()) {
    clearTimeout(entry.session.maxTimer);
    await entry.session.close().catch(() => {});
  }
  for (const entry of debugSessions.values()) {
    clearTimeout(entry.session.maxTimer);
    await entry.session.close().catch(() => {});
  }
  try {
    await cleanupOrphans();
  } catch {
    // ignore
  }
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

app.listen(PORT, HOST, () => {
  console.log(`TLA+ Pad API listening on http://${HOST}:${PORT}`);
});
