import { spawn, execFile } from 'node:child_process';
import { JAR } from './java.mjs';

export const IMAGE = process.env.TLA_IMAGE || 'tlaplus-pad-jre:17';
const CONTAINER_JAR = '/opt/tla2tools.jar';
const CONTAINER_WORK = '/work';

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
  return {
    ok: true,
    engine: 'docker',
    image: IMAGE,
    id: result.stdout.trim().slice(0, 19),
    isolation: 'network=none, read-only rootfs, cap-drop ALL, unprivileged user',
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
export function runJvm(mainClass, args, opts = {}) {
  const {
    runDir,
    timeoutMs = 60_000,
    maxOutput = 8_000_000,
    onLine = null,
    onChild = null,
    memoryMb = 1024,
    workers = 2,
  } = opts;

  if (!runDir) throw new Error('runDir is required for sandboxed execution');

  const name = `tlaplus-pad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const gid = typeof process.getgid === 'function' ? process.getgid() : null;
  const containerMemory = Math.max(384, Math.min(8192, memoryMb + 384));
  const cpus = Math.max(1, Math.min(workers || 2, 8));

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
    '--stop-timeout', '1',
    ...(uid !== null ? ['--user', `${uid}:${gid ?? uid}`] : []),
    '-v', `${runDir}:${CONTAINER_WORK}:rw`,
    '-v', `${JAR}:${CONTAINER_JAR}:ro`,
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

    const finish = (code, signal, extraError = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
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
        signal,
        stdout,
        stderr: stderr + extraError,
        timedOut,
        overflow,
      });
    };

    child.on('error', (err) => finish(-1, null, `\n${err.message}`));
    child.on('close', (code, signal) => finish(code, signal));
  });
}
