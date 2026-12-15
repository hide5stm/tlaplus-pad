#!/usr/bin/env bash
# Pull the digest-pinned official Apalache image for the active container engine.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

IMAGE="${TLA_APALACHE_IMAGE:-ghcr.io/apalache-mc/apalache@sha256:b8515bd9200e0824e7cbe55bd0137ec70a4be3a59e3749a5584afa761ffb548b}"
ENGINE="${PAD_CONTAINER_ENGINE:-${PAD_ENGINE:-}}"
if [[ -z "$ENGINE" && -f .env ]]; then
  ENGINE="$(sed -n 's/^PAD_CONTAINER_ENGINE=//p' .env | tail -1)"
fi
if [[ -z "$ENGINE" ]]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    ENGINE=docker
  else
    ENGINE=podman
  fi
fi

case "$ENGINE" in
  docker)
    docker pull "$IMAGE"
    ;;
  podman)
    podman pull "$IMAGE"
    ;;
  *)
    echo "Unsupported container engine: $ENGINE" >&2
    exit 1
    ;;
esac
