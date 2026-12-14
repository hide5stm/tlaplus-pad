#!/usr/bin/env bash
# Build the sandbox image, prepare host paths, and start TLA+ Pad in Docker.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

mkdir -p runtime tools
chmod 0755 tools
bash scripts/fetch-tla2tools.sh
docker build -t tlaplus-pad-jre:17 docker

SECURITY_OPTIONS="$(docker info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
ROOTLESS=0
if [[ "$SECURITY_OPTIONS" == *"name=rootless"* ]]; then
  ROOTLESS=1
fi

DOCKER_SOCKET_PATH_VALUE="/var/run/docker.sock"
if [[ "$ROOTLESS" -eq 1 ]]; then
  if [[ "${DOCKER_HOST:-}" == unix://* ]]; then
    DOCKER_SOCKET_PATH_VALUE="${DOCKER_HOST#unix://}"
  else
    DOCKER_SOCKET_PATH_VALUE="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/docker.sock"
  fi
  PAD_UID_VALUE=0
  PAD_GID_VALUE=0
  echo "Rootless Docker detected: using $DOCKER_SOCKET_PATH_VALUE (container root maps to the host user)."
else
  PAD_UID_VALUE="${PAD_UID:-$(id -u)}"
  PAD_GID_VALUE="${PAD_GID:-$(id -g)}"
fi

if [[ -f .env ]]; then
  echo "Using existing .env (mode-specific keys are updated)."
  update_env() {
    local key="$1" value="$2"
    if grep -q "^${key}=" .env; then
      sed -i "s|^${key}=.*|${key}=${value}|" .env
    else
      echo "${key}=${value}" >> .env
    fi
  }
  update_env PAD_UID "$PAD_UID_VALUE"
  update_env PAD_GID "$PAD_GID_VALUE"
  update_env DOCKER_SOCKET_PATH "$DOCKER_SOCKET_PATH_VALUE"
else
  cat > .env <<EOF
PAD_HOST_RUNTIME_DIR=$ROOT/runtime
PAD_HOST_JAR=$ROOT/tools/tla2tools.jar
PAD_UID=$PAD_UID_VALUE
PAD_GID=$PAD_GID_VALUE
DOCKER_SOCKET_PATH=$DOCKER_SOCKET_PATH_VALUE
TLA_IMAGE=tlaplus-pad-jre:17
TLC_MAX_MEMORY_MB=8192
TLC_MAX_TIMEOUT_SEC=3600
TLC_MAX_DISK_MB=4096
TLC_DEFAULT_DISK_MB=1024
TLC_MAX_TRACE_STATES=5000
EOF
fi

if docker compose version >/dev/null 2>&1; then
  docker compose up --build -d
  docker compose ps
else
  docker-compose up --build -d
  docker-compose ps
fi

for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "TLA+ Pad: http://127.0.0.1:8787/"
