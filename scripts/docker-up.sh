#!/usr/bin/env bash
# Build the sandbox image, prepare host paths, and start TLA+ Pad.
# Supports Docker and Podman. Select with PAD_CONTAINER_ENGINE=docker|podman
# (defaults to Docker for backwards compatibility).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ENGINE="${PAD_CONTAINER_ENGINE:-${PAD_ENGINE:-docker}}"
case "$ENGINE" in
  docker|podman) ;;
  *) echo "Unsupported PAD_CONTAINER_ENGINE: $ENGINE (expected docker or podman)" >&2; exit 1 ;;
esac

mkdir -p runtime tools
chmod 0755 tools
bash scripts/fetch-tla2tools.sh

if [[ "$ENGINE" == "podman" ]]; then
  if ! command -v podman >/dev/null 2>&1; then
    echo "podman が見つかりません。" >&2
    exit 1
  fi
  XDG_RUNTIME="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
  SOCKET_PATH="${XDG_RUNTIME}/podman/podman.sock"
  if [[ ! -S "$SOCKET_PATH" ]]; then
    if systemctl --user start podman.socket >/dev/null 2>&1; then
      for _ in $(seq 1 30); do
        [[ -S "$SOCKET_PATH" ]] && break
        sleep 0.5
      done
    fi
  fi
  if [[ ! -S "$SOCKET_PATH" ]]; then
    echo "Podman API socket が見つかりません: $SOCKET_PATH" >&2
    echo "先に systemctl --user start podman.socket を実行してください。" >&2
    exit 1
  fi

  ROOTLESS_VALUE="$(podman info --format '{{.Host.Security.Rootless}}' 2>/dev/null || echo false)"
  if [[ "$ROOTLESS_VALUE" == "true" ]]; then
    ROOTLESS=1
    PAD_UID_VALUE=0
    PAD_GID_VALUE=0
  else
    ROOTLESS=0
    PAD_UID_VALUE="${PAD_UID:-$(id -u)}"
    PAD_GID_VALUE="${PAD_GID:-$(id -g)}"
  fi
  CONTAINER_SOCKET_PATH="$SOCKET_PATH"
  echo "Podman detected (rootless=$ROOTLESS_VALUE): using $CONTAINER_SOCKET_PATH"

  podman build -t tlaplus-pad-jre:17 docker

  if podman compose version >/dev/null 2>&1; then
    COMPOSE=(podman compose)
  elif command -v podman-compose >/dev/null 2>&1; then
    COMPOSE=(podman-compose)
  else
    echo "podman-compose が見つかりません (podman compose も利用できません)。" >&2
    exit 1
  fi
else
  if ! command -v docker >/dev/null 2>&1; then
    echo "docker が見つかりません。" >&2
    exit 1
  fi
  docker build -t tlaplus-pad-jre:17 docker

  SECURITY_OPTIONS="$(docker info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
  ROOTLESS=0
  if [[ "$SECURITY_OPTIONS" == *"name=rootless"* ]]; then
    ROOTLESS=1
  fi

  CONTAINER_SOCKET_PATH="/var/run/docker.sock"
  if [[ "$ROOTLESS" -eq 1 ]]; then
    if [[ "${DOCKER_HOST:-}" == unix://* ]]; then
      CONTAINER_SOCKET_PATH="${DOCKER_HOST#unix://}"
    else
      CONTAINER_SOCKET_PATH="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/docker.sock"
    fi
    PAD_UID_VALUE=0
    PAD_GID_VALUE=0
    echo "Rootless Docker detected: using $CONTAINER_SOCKET_PATH (container root maps to the host user)."
  else
    PAD_UID_VALUE="${PAD_UID:-$(id -u)}"
    PAD_GID_VALUE="${PAD_GID:-$(id -g)}"
  fi

  if docker compose version >/dev/null 2>&1; then
    COMPOSE=(docker compose)
  else
    COMPOSE=(docker-compose)
  fi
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
  update_env DOCKER_SOCKET_PATH "$CONTAINER_SOCKET_PATH"
  update_env PAD_CONTAINER_ENGINE "$ENGINE"
  update_env PAD_ROOTLESS "$ROOTLESS"
else
  cat > .env <<EOF
PAD_HOST_RUNTIME_DIR=$ROOT/runtime
PAD_HOST_JAR=$ROOT/tools/tla2tools.jar
PAD_UID=$PAD_UID_VALUE
PAD_GID=$PAD_GID_VALUE
DOCKER_SOCKET_PATH=$CONTAINER_SOCKET_PATH
PAD_CONTAINER_ENGINE=$ENGINE
PAD_ROOTLESS=$ROOTLESS
TLA_IMAGE=tlaplus-pad-jre:17
TLC_MAX_MEMORY_MB=8192
TLC_MAX_TIMEOUT_SEC=3600
TLC_MAX_DISK_MB=4096
TLC_DEFAULT_DISK_MB=1024
TLC_MAX_TRACE_STATES=5000
EOF
fi

"${COMPOSE[@]}" up --build -d
"${COMPOSE[@]}" ps || true

for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
  echo "TLA+ Pad did not become healthy. Recent logs:" >&2
  "${COMPOSE[@]}" logs pad >&2 || true
  exit 1
fi

echo "TLA+ Pad ($ENGINE): http://127.0.0.1:8787/"
