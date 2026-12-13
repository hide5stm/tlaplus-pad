#!/usr/bin/env bash
# Build the sandbox image, prepare host paths, and start TLA+ Pad in Docker.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

mkdir -p runtime tools
chmod 0755 tools
bash scripts/fetch-tla2tools.sh
docker build -t tlaplus-pad-jre:17 docker

PAD_UID_VALUE="${PAD_UID:-$(id -u)}"
PAD_GID_VALUE="${PAD_GID:-$(id -g)}"

if [[ -f .env ]]; then
  echo "Using existing .env (not overwritten)."
  if ! grep -q '^PAD_UID=' .env; then echo "PAD_UID=$PAD_UID_VALUE" >> .env; fi
  if ! grep -q '^PAD_GID=' .env; then echo "PAD_GID=$PAD_GID_VALUE" >> .env; fi
else
  cat > .env <<EOF
PAD_HOST_RUNTIME_DIR=$ROOT/runtime
PAD_HOST_JAR=$ROOT/tools/tla2tools.jar
PAD_UID=$PAD_UID_VALUE
PAD_GID=$PAD_GID_VALUE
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

for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "TLA+ Pad: http://127.0.0.1:8787/"
