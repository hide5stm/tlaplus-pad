#!/usr/bin/env bash
# Stop the TLA+ Pad stack for Docker or Podman.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ENGINE="${1:-${PAD_CONTAINER_ENGINE:-${PAD_ENGINE:-}}}"
if [[ -z "$ENGINE" && -f .env ]]; then
  ENGINE="$(sed -n 's/^PAD_CONTAINER_ENGINE=//p' .env | tail -1)"
fi
ENGINE="${ENGINE:-docker}"

case "$ENGINE" in
  docker)
    if docker compose version >/dev/null 2>&1; then
      exec docker compose down
    fi
    exec docker-compose down
    ;;
  podman)
    if podman compose version >/dev/null 2>&1; then
      exec podman compose down
    fi
    exec podman-compose down
    ;;
  *)
    echo "Unsupported container engine: $ENGINE" >&2
    exit 1
    ;;
esac
