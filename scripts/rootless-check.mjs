#!/usr/bin/env node
// CI assertion that Docker and TLA+ Pad are both running in rootless mode.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const APP = (process.env.APP_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');

const { stdout: securityRaw } = await execFileP('docker', ['info', '--format', '{{json .SecurityOptions}}']);
const security = String(securityRaw).trim();
console.log(`Docker security options: ${security}`);
if (!/name=rootless/.test(security)) {
  console.error('Docker is not rootless');
  process.exit(1);
}

const [{ stdout: context }, { stdout: cgroup }] = await Promise.all([
  execFileP('docker', ['info', '--format', '{{.ClientInfo.Context}}']),
  execFileP('docker', ['info', '--format', '{{.CgroupVersion}}/{{.CgroupDriver}}']),
]);
console.log(`Docker context: ${context.trim()}`);
console.log(`Docker cgroup: ${cgroup.trim()}`);

const res = await fetch(`${APP}/api/health`);
if (!res.ok) {
  console.error(`Pad health check failed: HTTP ${res.status}`);
  process.exit(1);
}
const health = await res.json();
if (health.docker?.rootless !== true) {
  console.error('Pad did not detect rootless Docker:', health.docker);
  process.exit(1);
}
if (!/rootless/.test(health.docker?.isolation || '')) {
  console.error('Unexpected sandbox isolation:', health.docker?.isolation);
  process.exit(1);
}
console.log(`Pad sandbox: ${health.docker.isolation}`);
console.log('rootless Docker check OK');
