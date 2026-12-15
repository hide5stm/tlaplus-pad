#!/usr/bin/env node
// CI/local assertion that the container engine and TLA+ Pad are both rootless.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const APP = (process.env.APP_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');

const res = await fetch(`${APP}/api/health`);
if (!res.ok) {
  console.error(`Pad health check failed: HTTP ${res.status}`);
  process.exit(1);
}
const health = await res.json();
const engine = health.docker?.engine || process.env.PAD_CONTAINER_ENGINE || 'docker';
console.log(`Pad container engine: ${engine} (${health.docker?.engineVersion || '?'})`);

let security;
let context;
let cgroup;
let rootless;
if (engine === 'podman') {
  const [{ stdout: securityRaw }, { stdout: cgroupRaw }] = await Promise.all([
    execFileP('podman', ['info', '--format', '{{json .Host.Security}}']),
    execFileP('podman', ['info', '--format', '{{.Host.CgroupsVersion}}/{{.Host.CgroupManager}}']),
  ]);
  const parsed = JSON.parse(securityRaw);
  security = `rootless=${parsed.rootless}`;
  rootless = parsed.rootless === true;
  cgroup = cgroupRaw;
  try {
    const info = await execFileP('podman', ['info', '--format', '{{.Host.RemoteSocket.Path}}']);
    context = info.stdout.trim() || 'podman';
  } catch {
    context = 'podman';
  }
} else {
  const [{ stdout: securityRaw }, { stdout: contextRaw }, { stdout: cgroupRaw }] = await Promise.all([
    execFileP('docker', ['info', '--format', '{{json .SecurityOptions}}']),
    execFileP('docker', ['info', '--format', '{{.ClientInfo.Context}}']),
    execFileP('docker', ['info', '--format', '{{.CgroupVersion}}/{{.CgroupDriver}}']),
  ]);
  security = String(securityRaw).trim();
  rootless = /name=rootless/.test(security);
  context = contextRaw.trim();
  cgroup = cgroupRaw.trim();
}

console.log(`${engine} security: ${security}`);
console.log(`${engine} context: ${context}`);
console.log(`${engine} cgroup: ${cgroup}`);
if (!rootless) {
  console.error(`${engine} is not rootless`);
  process.exit(1);
}
if (health.docker?.rootless !== true) {
  console.error('Pad did not detect rootless mode:', health.docker);
  process.exit(1);
}
if (!/rootless/.test(health.docker?.isolation || '')) {
  console.error('Unexpected sandbox isolation:', health.docker?.isolation);
  process.exit(1);
}
console.log(`Pad sandbox: ${health.docker.isolation}`);
console.log(`rootless ${engine} check OK`);
