import { spawn, execFile } from 'node:child_process';
import path from 'node:path';
import { JAR, RUNTIME_DIR } from './java.mjs';

export const IMAGE = process.env.TLA_IMAGE || 'tlaplus-pad-jre:17';
const CONTAINER_JAR = '/opt/tla2tools.jar';
const CONTAINER_WORK = '/work';
const HOST_RUNTIME_DIR = path.resolve(process.env.TLA_HOST_RUNTIME_DIR || RUNTIME_DIR);
const HOST_JAR = path.resolve(process.env.TLA_HOST_JAR || JAR);

let rootlessCache = null;
export async function isRootlessDocker() {
  if (rootlessCache !== null) return rootlessCache;
  const result = await execDocker(['info', '--format', '{{json .SecurityOptions}}']);
  rootlessCache = /name=rootless/.test(result.stdout || '');
  return rootlessCache;
}

function execDocker(args, timeout = 5000) {
  return new Promise((resolve) => {
    execFile('docker', args, { timeout }, (error, stdout, stderr) => {
      resolve({ error, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

export async function dockerStatus() {
  const result = await execDocker(['image', 'inspect', IMAGE, '--format', '{{.Id}}']);
  if (result.error) {
    return {
      ok: false,
      engine: 'docker',
      image: IMAGE,
      error: result.stderr.trim() || 'Docker イメージが見つかりません',
    };
  }
  const rootless = await isRootlessDocker();
  return {
    ok: true,
    engine: 'docker',
    image: IMAGE,
    id: result.stdout.trim().slice(0, 19),
    rootless,
    isolation: rootless
      ? 'network=none, read-only rootfs, cap-drop ALL, rootless Docker'
      : 'network=none, read-only rootfs, cap-drop ALL, unprivileged user',
  };
}

export async function cleanupOrphans() {
  let removed = 0;
  // Clean both current and legacy labels so upgraded installs do not leak
  // containers started by an older version.
  for (const label of ['tlaplus-pad=1', 'tlaplus-studio=1']) {
    const result = await execDocker(['ps', '-q', '--filter', `label=${label}`]);
    const ids = result.stdout.split(/\s+/).filter(Boolean);
    for (const id of ids) await execDocker(['rm', '-f', id]);
    removed += ids.length;
  }
  return removed;
}

/**
 * Run a JVM main class inside a locked-down Docker container.
 * The workspace directory is bind-mounted at /work (rw); the jar is read-only.
 *
 * Returns the same shape as the previous in-process runner:
 * { code, signal, stdout, stderr, timedOut, overflow }
 */
export async function runJvm(mainClass, args, opts = {}) {
  const rootless = await isRootlessDocker();
  const {
    runDir,
    timeoutMs = 60_000,
    maxOutput = 8_000_000,
    onLine = null,
    onChild = null,
    memoryMb = 1024,
    workers = 2,
    signal = null,
  } = opts;

  if (!runDir) throw new Error('runDir is required for sandboxed execution');

  const name = `tlaplus-pad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const gid = typeof process.getgid === 'function' ? process.getgid() : null;
  const containerMemory = Math.max(384, Math.min(8192, memoryMb + 384));
  const cpus = Math.max(1, Math.min(workers || 2, 8));
  const maxDiskMb = Number(process.env.TLC_MAX_DISK_MB || 512);

  const dockerArgs = [
    'run', '--rm', '--name', name,
    '--label', 'tlaplus-pad=1',
    '--network', 'none',
    '--read-only',
    '--tmpfs', '/tmp:rw,size=128m',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--memory', `${containerMemory}m`,
    '--memory-swap', `${containerMemory}m`,
    '--cpus', String(cpus),
    '--pids-limit', '256',
    '--ulimit', 'core=0',
    '--ulimit', 'nofile=2048',
    '--ulimit', `fsize=${Math.max(64, maxDiskMb) * 1024 * 1024}`,
    '--stop-timeout', '1',
    ...(uid !== null && !rootless ? ['--user', `${uid}:${gid ?? uid}`] : []),
    '-v', `${path.join(HOST_RUNTIME_DIR, path.basename(runDir))}:${CONTAINER_WORK}:rw`,
    '-v', `${HOST_JAR}:${CONTAINER_JAR}:ro`,
    '-w', CONTAINER_WORK,
    '--pull=never',
    IMAGE,
    '-XX:+UseParallelGC',
    '-XX:-UsePerfData',
    `-Xmx${memoryMb}m`,
    '-Djava.io.tmpdir=/tmp',
    '-cp', CONTAINER_JAR,
    mainClass,
    ...args,
  ];

  return new Promise((resolve) => {
    const child = spawn('docker', dockerArgs, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, LANG: 'C.UTF-8' },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let overflow = false;
    let settled = false;
    let aborted = false;

    let diskExceeded = false;
    let diskTimer = null;
    if (maxDiskMb > 0) {
      diskTimer = setInterval(() => {
        execFile('du', ['-sm', runDir], (err, stdout) => {
          if (err || diskExceeded) return;
          const mb = Number.parseInt(stdout, 10);
          if (Number.isFinite(mb) && mb > maxDiskMb) {
            diskExceeded = true;
            killContainer();
          }
        });
      }, 3000);
    }

    const buffers = { stdout: '', stderr: '' };
    const emitLines = (stream, text) => {
      const lines = (buffers[stream] + text).split(/\r\n|\r|\n/);
      buffers[stream] = lines.pop() ?? '';
      for (const line of lines) if (line !== '') onLine(stream, line);
    };

    const killContainer = () => {
      execDocker(['kill', name]);
      execDocker(['rm', '-f', name]);
      if (!child.killed) child.kill('SIGKILL');
    };

    if (onChild) onChild({ name, kill: killContainer });

    const onAbort = () => {
      aborted = true;
      killContainer();
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      killContainer();
    }, timeoutMs);

    const feed = (stream, chunk) => {
      const text = chunk.toString('utf8');
      if (stream === 'stdout') stdout += text;
      else stderr += text;
      if (onLine) emitLines(stream, text);
      if (stdout.length + stderr.length > maxOutput && !overflow) {
        overflow = true;
        killContainer();
      }
    };

    child.stdout.on('data', (c) => feed('stdout', c));
    child.stderr.on('data', (c) => feed('stderr', c));

    const finish = (code, exitSignal, extraError = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (diskTimer) clearInterval(diskTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (onLine) {
        for (const stream of ['stdout', 'stderr']) {
          const rest = buffers[stream];
          if (rest && rest.trim() !== '') onLine(stream, rest);
          buffers[stream] = '';
        }
      }
      execDocker(['rm', '-f', name]);
      resolve({
        code,
        signal: exitSignal,
        stdout,
        stderr: stderr + extraError,
        timedOut,
        overflow,
        diskExceeded,
        aborted,
      });
    };

    child.on('error', (err) => finish(-1, null, `\n${err.message}`));
    child.on('close', (code, exitSignal) => finish(code, exitSignal));
  });
}
