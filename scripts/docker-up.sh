#!/usr/bin/env bash
# Build the sandbox image, prepare host paths, and start TLA+ Pad in Docker.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

mkdir -p runtime tools
chmod 0755 tools
bash scripts/fetch-tla2tools.sh
docker build -t tlaplus-pad-jre:17 docker

if [[ -f .env ]]; then
  echo "Using existing .env (not overwritten)."
  if ! grep -q '^PAD_UID=' .env; then echo "PAD_UID=$(id -u)" >> .env; fi
  if ! grep -q '^PAD_GID=' .env; then echo "PAD_GID=$(id -g)" >> .env; fi
else
  DOCKER_GID="$(stat -c '%g' /var/run/docker.sock 2>/dev/null || id -g)"
  cat > .env <<EOF
PAD_HOST_RUNTIME_DIR=$ROOT/runtime
PAD_HOST_JAR=$ROOT/tools/tla2tools.jar
DOCKER_GID=$DOCKER_GID
PAD_UID=$(id -u)
PAD_GID=$(id -g)
TLA_IMAGE=tlaplus-pad-jre:17
TLC_MAX_DISK_MB=512
EOF
fi

if docker compose version >/dev/null 2>&1; then
  docker compose up --build -d
  docker compose ps
else
  docker-compose up --build -d
  docker-compose ps
fi

echo "TLA+ Pad: http://127.0.0.1:8787/"
