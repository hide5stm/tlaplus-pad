import { removeRunDir } from './java.mjs';
import { startContainerSession } from './docker.mjs';
import { ReplProtocolState } from './repl-protocol.mjs';

export async function createReplSession({ runDir, memoryMb = 512, maxDiskMb }) {
  const heapMb = Math.max(256, Math.min(memoryMb, 1024));
  const container = await startContainerSession({
    runDir,
    command: [
      '-XX:+UseParallelGC',
      '-XX:-UsePerfData',
      `-Xmx${heapMb}m`,
      '-Duser.home=/tmp',
      '-Djava.io.tmpdir=/tmp',
      '-cp', '/opt/tla2tools.jar',
      'tlc2.REPL',
    ],
    env: { HOME: '/tmp', TMPDIR: '/tmp' },
    memoryMb,
    workers: 1,
    maxDiskMb,
    tmpfsMb: 64,
  });

  const state = new ReplProtocolState();
  let cleanupPromise = null;
  let cleanupError = null;
  const cleanup = () => {
    if (!cleanupPromise) {
      cleanupPromise = (async () => {
        try {
          await removeRunDir(runDir);
        } catch (err) {
          cleanupError = err;
        }
      })();
    }
    return cleanupPromise;
  };

  const writeToContainer = (input) => {
    container.write(input.endsWith('\n') ? input : `${input}\n`);
    return true;
  };

  const session = {
    get alive() { return state.alive; },
    get exitCode() { return state.exitCode; },
    get revision() { return state.revision; },
    closed: false,
    container,
    snapshot() {
      return state.snapshot();
    },
    submitInput(input, requestId) {
      if (!state.alive) return { accepted: false, reason: 'ended' };
      const accepted = state.acceptInput(requestId);
      if (!accepted.accepted) return accepted;
      try {
        if (!writeToContainer(input)) {
          state.cancelInput(requestId);
          return { accepted: false, reason: 'ended' };
        }
      } catch (err) {
        state.cancelInput(requestId);
        return { accepted: false, reason: 'write-failed', error: String(err?.message || err) };
      }
      return accepted;
    },
    write(input) {
      if (!state.alive) return false;
      return writeToContainer(input);
    },
    async close() {
      if (session.closed) {
        if (cleanupError) throw cleanupError;
        return;
      }
      session.closed = true;
      state.markEnded(null);
      container.kill();
      await cleanup();
      if (cleanupError) throw cleanupError;
    },
  };
  // Keep session.output readable for compatibility with older callers/tests.
  Object.defineProperty(session, 'output', { get: () => state.output });

  container.child.stdout.on('data', (chunk) => state.appendBytes(chunk));
  container.child.stderr.on('data', (chunk) => state.appendBytes(chunk));
  container.child.on('close', (code) => {
    state.markEnded(code);
    void cleanup();
  });
  container.child.on('error', (err) => {
    state.appendText(`\n[repl error] ${err.message}\n`);
    state.markEnded(null);
    void cleanup();
  });

  return session;
}
