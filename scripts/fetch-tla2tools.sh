#!/usr/bin/env bash
# Fetch a pinned TLA+ Tools jar and verify its SHA-256.
#
# The jar is intentionally NOT committed to this repository or its Git history.
# Upstream replaces the GitHub v1.8.0 release asset from time to time, so the
# default source is a byte-for-byte mirror published by this project:
#
#   https://github.com/hide5stm/tlaplus-pad/releases/tag/tools-tla2tools-v1.8.0-20261213
#
# The mirror is a release asset, not a Git object. CI therefore never depends on
# the mutable upstream release asset. Set TLA2TOOLS_URL and TLA2TOOLS_SHA256
# together to use a different immutable mirror.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$ROOT/tools"
cd "$ROOT/tools"

TOOLS_VERSION="v1.8.0 / 2026-12-13 (TLC 2026.12.13.190036)"
MIRROR_URL="https://github.com/hide5stm/tlaplus-pad/releases/download/tools-tla2tools-v1.8.0-20261213/tla2tools-1.8.0-20261213.jar"
EXPECTED_SHA256="a44d1d017b5f3c3c3e55434793e4ab35e740d08f3da2327b4733a184f90ed8b6"
URL="${TLA2TOOLS_URL:-$MIRROR_URL}"
SHA256="${TLA2TOOLS_SHA256:-$EXPECTED_SHA256}"

if [[ -f tla2tools.jar ]]; then
  actual="$(sha256sum tla2tools.jar | awk '{print $1}')"
  if [[ "$actual" == "$SHA256" ]]; then
    chmod 0644 tla2tools.jar
    echo "tla2tools.jar is already present and verified (${TOOLS_VERSION}, ${actual:0:12}…)"
    exit 0
  fi
fi

echo "Downloading TLA+ Tools ${TOOLS_VERSION}..."
tmp="$(mktemp ./tla2tools.jar.XXXXXX)"
trap 'rm -f "$tmp"' EXIT

curl --fail --location --silent --show-error \
  --retry 3 --retry-delay 2 \
  --output "$tmp" \
  "$URL"

actual="$(sha256sum "$tmp" | awk '{print $1}')"
if [[ "$actual" != "$SHA256" ]]; then
  echo "SHA-256 mismatch: $actual" >&2
  echo "Expected:            $SHA256" >&2
  echo "Source:              $URL" >&2
  echo "If you intentionally changed the mirror, set TLA2TOOLS_URL and TLA2TOOLS_SHA256 together." >&2
  exit 1
fi

chmod 0644 "$tmp"
mv "$tmp" tla2tools.jar
trap - EXIT
echo "Installed tools/tla2tools.jar (${actual:0:12}…)"
