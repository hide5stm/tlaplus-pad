#!/usr/bin/env bash
# Fetch the official TLA+ Tools jar and verify its SHA-256.
# The jar is intentionally NOT committed to this repository.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$ROOT/tools"
cd "$ROOT/tools"

VERSION="${TLA2TOOLS_VERSION:-v1.8.0}"
SHA256="${TLA2TOOLS_SHA256:-60f4f0a3d591b159868005c3a00c76859b4cd709a8a7817a414b6e9380f0875f}"
URL="https://github.com/tlaplus/tlaplus/releases/download/${VERSION}/tla2tools.jar"

if [[ -f tla2tools.jar ]] && printf '%s  %s\n' "$SHA256" tla2tools.jar | sha256sum -c --status; then
  chmod 0644 tla2tools.jar
  echo "tla2tools.jar is already present and verified (${VERSION})"
  exit 0
fi

echo "Downloading TLA+ Tools ${VERSION}..."
tmp="$(mktemp ./tla2tools.jar.XXXXXX)"
trap 'rm -f "$tmp"' EXIT

curl --fail --location --silent --show-error \
  --output "$tmp" \
  "$URL"

printf '%s  %s\n' "$SHA256" "$tmp" | sha256sum -c -

chmod 0644 "$tmp"
mv "$tmp" tla2tools.jar
trap - EXIT
echo "Installed tools/tla2tools.jar"
