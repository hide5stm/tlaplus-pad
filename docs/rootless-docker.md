# Rootless Docker

TLA+ Pad supports rootless Docker. See [`podman.md`](podman.md) for Podman. In rootless mode the Docker daemon runs as
your user, not as root.

## Prerequisites

The host must provide:

- `rootlesskit`, `slirp4netns`, `fuse-overlayfs`
- `newuidmap` / `newgidmap`
- a `/etc/subuid` and `/etc/subgid` entry for your user
- cgroup v2
- a systemd user session (or an equivalent way to start `dockerd-rootless.sh`)

On Debian/Ubuntu these are typically provided by `docker-ce-rootless-extras`,
`uidmap`, `slirp4netns` and `fuse-overlayfs`.

## Setup

```bash
dockerd-rootless-setuptool.sh install --force
systemctl --user enable --now docker

# Persist the daemon across logout (optional)
sudo loginctl enable-linger "$USER"

export DOCKER_HOST="unix:///run/user/$(id -u)/docker.sock"
docker context use rootless
docker info --format '{{json .SecurityOptions}}'
# should contain "name=rootless"
```

`--force` is only needed when the rootful daemon is also running.

## Run TLA+ Pad

```bash
npm run docker:up
```

`scripts/docker-up.sh` detects rootless Docker and automatically:

- sets `DOCKER_SOCKET_PATH` to `/run/user/<uid>/docker.sock`
- runs the Pad container as `0:0` (container root maps to your host user)
- omits `--user` for per-run TLC containers so they can write the shared
  `runtime/` directory

Check the daemon mode in the UI: **About → Sandbox** shows either
`rootless Docker` or the unprivileged-user mode.

## Switching between rootful and rootless

The script updates only the mode-specific keys in `.env`
(`PAD_UID`, `PAD_GID`, `DOCKER_SOCKET_PATH`) and preserves other settings.

```bash
# stop the current stack first
npm run docker:down
unset DOCKER_HOST
unset DOCKER_CONTEXT

# rootful
docker context use default
docker info --format '{{json .SecurityOptions}}'
npm run docker:up

# rootless
docker context use rootless
docker info --format '{{json .SecurityOptions}}'
npm run docker:up
```

## CI coverage

The `rootless` job in `.github/workflows/ci.yml` starts rootless Docker on a
GitHub-hosted runner with
[`ScribeMD/rootless-docker`](https://github.com/ScribeMD/rootless-docker)
(pinned by commit SHA). On Ubuntu 24.04 the job first disables the AppArmor
restriction on unprivileged user namespaces:

```bash
sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
```

It then runs the complete Compose flow:

1. `docker info` reports rootless mode and a cgroup version.
2. `npm run docker:up` detects rootless Docker and writes `.env` with
   `PAD_UID=0`, `PAD_GID=0`, and the rootless socket path.
3. `scripts/rootless-check.mjs` confirms both Docker and `/api/health`
   report rootless mode.
4. `scripts/compose-smoke.mjs` runs a TLC verification through socket-proxy.
5. The full Playwright E2E suite runs against the rootless Compose stack.

On failure the job prints `.env`, Docker contexts, `docker info`, Compose
status/logs, container state, the rootless runtime directory, and recent
`runtime/` files. The job has a 20-minute timeout and tears down the stack
with `docker compose down` in an `always()` step.

Run the same checks locally with a rootless daemon:

```bash
npm run docker:up
node scripts/rootless-check.mjs
node scripts/compose-smoke.mjs
APP_URL=http://127.0.0.1:8787/ npm run test:e2e
```

## Limitations

- Rootless cgroup resource limits depend on systemd delegation. If `--memory`
  or `--cpus` are rejected, enable delegation for the user session.
- Published ports and networking use RootlessKit/slirp4netns.
- The `socket-proxy` container still receives the Docker socket, but it is the
  rootless socket and exposes only the required API endpoints.

Rootless mode reduces the impact of a compromised daemon/container, but it is
not a substitute for running the app on a dedicated VM or as a trusted local
user.
