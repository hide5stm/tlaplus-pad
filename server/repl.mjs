import { removeRunDir } from './java.mjs';
import { startContainerSession } from './docker.mjs';

const MAX_OUTPUT = 200_000;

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

  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    try { await removeRunDir(runDir); } catch { /* ignore */ }
  };

  const session = {
    output: '',
    alive: true,
    exitCode: null,
    closed: false,
    container,
    write(input) {
      if (!session.alive) return false;
      container.write(input.endsWith('\n') ? input : `${input}\n`);
      return true;
    },
    async close() {
      if (session.closed) return;
      session.closed = true;
      session.alive = false;
      container.kill();
      await cleanup();
    },
  };

  const append = (chunk) => {
    session.output += chunk.toString('utf8').replace(/\r/g, '');
    if (session.output.length > MAX_OUTPUT) {
      session.output = session.output.slice(-Math.floor(MAX_OUTPUT * 0.75));
    }
  };
  container.child.stdout.on('data', append);
  container.child.stderr.on('data', append);
  container.child.on('close', (code) => {
    session.alive = false;
    session.exitCode = code;
    void cleanup();
  });
  container.child.on('error', (err) => {
    session.output += `\n[repl error] ${err.message}\n`;
    session.alive = false;
    void cleanup();
  });

  return session;
}
