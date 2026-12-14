import { spawn, execFile } from 'node:child_process';
import path from 'node:path';
import { JAR, RUNTIME_DIR } from './java.mjs';
import { LIMITS } from './limits.mjs';

export const IMAGE = process.env.TLA_IMAGE || 'tlaplus-pad-jre:17';
const CONTAINER_JAR = '/opt/tla2tools.jar';
const CONTAINER_WORK = '/work';
const HOST_RUNTIME_DIR = path.resolve(process.env.TLA_HOST_RUNTIME_DIR || RUNTIME_DIR);
const HOST_JAR = path.resolve(process.env.TLA_HOST_JAR || JAR);

let modeCache = null;

export async function getDockerMode() {
  if (modeCache !== null) return modeCache;
  const security = await execDocker(['info', '--format', '{{json .SecurityOptions}}']);
  if (security.error) {
    throw new Error(`Docker モードを判定できません: ${security.stderr.trim() || 'docker info failed'}`);
  }
  const cgroupInfo = await execDocker(['info', '--format', '{{.CgroupVersion}}|{{.CgroupDriver}}']);
  let cgroup = null;
  if (!cgroupInfo.error) {
    const [version, driver] = cgroupInfo.stdout.trim().split('|');
    if (version && driver) cgroup = { version, driver };
  }
  modeCache = {
    rootless: /name=rootless/.test(security.stdout || ''),
    cgroup,
  };
  return modeCache;
}

export async function isRootlessDocker() {
  return (await getDockerMode()).rootless;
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
  let mode;
  try {
    mode = await getDockerMode();
  } catch (err) {
    return {
      ok: false,
      engine: 'docker',
      image: IMAGE,
      error: String(err?.message || err),
    };
  }
  const rootless = mode.rootless;
  return {
    ok: true,
    engine: 'docker',
    image: IMAGE,
    id: result.stdout.trim().slice(0, 19),
    rootless,
    cgroup: mode.cgroup,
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
    maxDiskMb = LIMITS.defaultDiskMb,
    signal = null,
  } = opts;

  if (!runDir) throw new Error('runDir is required for sandboxed execution');

  const name = `tlaplus-pad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const gid = typeof process.getgid === 'function' ? process.getgid() : null;
  const containerMemory = Math.max(
    384,
    Math.min(LIMITS.maxMemoryMb + LIMITS.containerOverheadMb, memoryMb + LIMITS.containerOverheadMb),
  );
  const cpus = Math.max(1, Math.min(workers || 2, 8));
  const diskLimitMb = Math.max(16, Number(maxDiskMb) || LIMITS.defaultDiskMb);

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
    '--ulimit', `fsize=${diskLimitMb * 1024 * 1024}`,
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
    if (diskLimitMb > 0) {
      diskTimer = setInterval(() => {
        execFile('du', ['-sm', runDir], (err, stdout) => {
          if (err || diskExceeded) return;
          const mb = Number.parseInt(stdout, 10);
          if (Number.isFinite(mb) && mb > diskLimitMb) {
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

    const finish = async (code, exitSignal, extraError = '') => {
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
      await execDocker(['rm', '-f', name]);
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

    child.on('error', (err) => { void finish(-1, null, `\n${err.message}`); });
    child.on('close', (code, exitSignal) => { void finish(code, exitSignal); });
  });
}
