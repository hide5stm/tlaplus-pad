import fs from 'node:fs/promises';
import path from 'node:path';
import { removeRunDir } from './java.mjs';
import { startContainerSession } from './docker.mjs';
import { DapClient } from './dap.mjs';

const MAX_OUTPUT = 200_000;

function shQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function bridgeScript(specName, cfgName, heapMb) {
  return `#!/bin/sh
set -eu
mkfifo /tmp/dap_a
exec 3<>/tmp/dap_a
java -XX:+UseParallelGC -XX:-UsePerfData -Xmx${heapMb}m -Djava.io.tmpdir=/tmp -Duser.home=/tmp -cp /opt/tla2tools.jar tlc2.TLC -workers 1 -debugger -config ${shQuote(cfgName)} ${shQuote(specName)} > /work/tlc-debug.log 2>&1 &
TLC_PID=$!
i=0
while [ "$i" -lt 600 ]; do
  if nc -z 127.0.0.1 4712 2>/dev/null; then break; fi
  sleep 0.1
  i=$((i + 1))
done
nc -lU /work/dap.sock < /tmp/dap_a | nc 127.0.0.1 4712 > /tmp/dap_a &
wait "$TLC_PID"
`;
}

function publicLocation(frame) {
  if (!frame) return null;
  const sourceName = frame.source?.name || '';
  const sourcePath = frame.source?.path || '';
  const base = sourcePath ? path.basename(sourcePath) : (sourceName ? `${sourceName}.tla` : null);
  return {
    file: base,
    path: sourcePath,
    name: frame.name || '',
    line: frame.line ?? null,
    column: frame.column ?? null,
    endLine: frame.endLine ?? null,
    endColumn: frame.endColumn ?? null,
  };
}

function createSessionState() {
  return {
    output: '',
    alive: true,
    terminated: false,
    stopped: false,
    running: false,
    reason: '',
    threadId: 0,
    location: null,
    scopes: [],
    error: null,
    revision: 0,
  };
}

export async function createDebugSession({ runDir, specName, cfgName, memoryMb = 1024, maxDiskMb }) {
  const heapMb = Math.max(256, Math.min(memoryMb, 2048));
  const scriptPath = path.join(runDir, 'debug-bridge.sh');
  await fs.writeFile(scriptPath, bridgeScript(specName, cfgName, heapMb), { mode: 0o755 });
  await fs.chmod(scriptPath, 0o755);

  const container = await startContainerSession({
    runDir,
    command: ['/work/debug-bridge.sh'],
    entrypoint: '/bin/sh',
    mountJar: true,
    env: { HOME: '/tmp', TMPDIR: '/tmp' },
    memoryMb,
    workers: 1,
    maxDiskMb,
    tmpfsMb: 256,
  });

  const session = {
    ...createSessionState(),
    container,
    dap: null,
    containerLog: '',
    closed: false,
    refreshQueue: Promise.resolve(),
  };
  container.child.stdout.on('data', (c) => {
    session.containerLog = (session.containerLog + c.toString('utf8')).slice(-4000);
  });
  container.child.stderr.on('data', (c) => {
    session.containerLog = (session.containerLog + c.toString('utf8')).slice(-4000);
  });

  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    try { await removeRunDir(runDir); } catch { /* ignore */ }
  };

  const markEnded = () => {
    session.alive = false;
    session.running = false;
    session.stopped = false;
    session.terminated = true;
    session.revision++;
  };

  const refreshState = async (body) => {
    if (!session.alive || session.closed) return;
    const threadId = body.threadId ?? 0;
    const stack = await session.dap.request('stackTrace', { threadId });
    const frames = stack.body?.stackFrames || [];
    const frame = frames[0] || null;
    const scopes = [];
    if (frame) {
      const scopeResponse = await session.dap.request('scopes', { frameId: frame.id });
      for (const scope of scopeResponse.body?.scopes || []) {
        const varsResponse = await session.dap.request('variables', { variablesReference: scope.variablesReference });
        scopes.push({
          name: scope.name,
          variables: (varsResponse.body?.variables || []).map((v) => ({
            name: v.name,
            value: v.value,
            type: v.type || null,
            variablesReference: v.variablesReference || 0,
          })),
        });
      }
    }
    if (!session.alive || session.closed) return;
    session.threadId = threadId;
    session.stopped = true;
    session.running = false;
    session.reason = body.reason || '';
    session.location = publicLocation(frame);
    session.scopes = scopes;
    session.revision++;
  };

  const dap = new DapClient(path.join(runDir, 'dap.sock'), {
    onEvent(event, body) {
      if (event === 'output') {
        const text = String(body.output || '');
        if (text) {
          session.output = (session.output + text).slice(-MAX_OUTPUT);
          session.revision++;
        }
      } else if (event === 'stopped') {
        session.refreshQueue = session.refreshQueue
          .then(() => refreshState(body))
          .catch((err) => {
            session.error = String(err?.message || err);
            session.revision++;
          });
      } else if (event === 'terminated' || event === 'exited') {
        markEnded();
      } else if (event === 'initialized') {
        session.initialized = true;
      }
    },
    onClose() {
      if (!session.closed) markEnded();
    },
  });
  session.dap = dap;

  container.child.on('close', (code) => {
    session.exitCode = code;
    if (!session.closed) markEnded();
    void cleanup();
  });

  try {
    await dap.connect(30000);
    await dap.request('initialize', {
      adapterID: 'tlaplus',
      linesStartAt1: true,
      columnsStartAt1: true,
      pathFormat: 'path',
    });
    await dap.request('launch', { port: 4712 });
    const deadline = Date.now() + 3000;
    while (!session.initialized && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await dap.request('configurationDone', {});

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitForStopped = async (minRevision, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (session.terminated) return false;
        if (session.stopped && session.revision >= minRevision) return true;
        await sleep(50);
      }
      return false;
    };

    // TLC emits an initial stop before the first state is fully computed. If
    // the State scope still contains '?' placeholders, advance one stop so the
    // debugger opens on the actual initial state.
    if (await waitForStopped(0, 4000)) {
      const stateScope = session.scopes.find((scope) => scope.name === 'State');
      const placeholder = (stateScope?.variables || []).some((v) => v.value.includes('?') || v.name.includes('???'));
      if (placeholder && !session.terminated) {
        session.stopped = false;
        session.running = true;
        session.revision++;
        await dap.request('next', { threadId: session.threadId ?? 0 });
        await waitForStopped(session.revision, 4000);
      }
    }
  } catch (err) {
    let log = session.containerLog;
    try { log += `\n${await fs.readFile(path.join(runDir, 'tlc-debug.log'), 'utf8')}`; } catch { /* ignore */ }
    dap.close();
    container.kill();
    await cleanup();
    const detail = String(err?.message || err);
    throw new Error(`${detail}${log.trim() ? `\n${log.trim().slice(-2000)}` : ''}`);
  }

  session.publicState = () => ({
    ok: true,
    alive: session.alive,
    terminated: session.terminated,
    stopped: session.stopped,
    running: session.running,
    reason: session.reason,
    threadId: session.threadId,
    location: session.location,
    scopes: session.scopes,
    output: session.output,
    error: session.error,
    revision: session.revision,
  });

  session.runCommand = async (action) => {
    if (!session.alive || session.closed) throw new Error('デバッグセッションは終了しています');
    const commands = {
      continue: 'continue',
      next: 'next',
      stepIn: 'stepIn',
      stepOut: 'stepOut',
      pause: 'pause',
    };
    const dapCommand = commands[action];
    if (!dapCommand) throw new Error(`未対応のデバッグ操作: ${action}`);
    session.error = null;
    session.stopped = false;
    session.running = true;
    session.revision++;
    try {
      await dap.request(dapCommand, { threadId: session.threadId ?? 0 });
    } catch (err) {
      session.error = String(err?.message || err);
      session.running = false;
      session.stopped = true;
      session.revision++;
      throw err;
    }
    return session.publicState();
  };

  session.close = async () => {
    if (session.closed) return;
    session.closed = true;
    session.alive = false;
    dap.close();
    container.kill();
    await cleanup();
  };

  return session;
}
