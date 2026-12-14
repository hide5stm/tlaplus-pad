#!/usr/bin/env bash
# Fetch the official TLA+ Tools jar and verify its SHA-256.
# The jar is intentionally NOT committed to this repository.
#
# GitHub release assets can be replaced by upstream. We therefore accept the
# known hashes below and keep this list updated. Update the list when upstream
# publishes a new v1.8.0 asset.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$ROOT/tools"
cd "$ROOT/tools"

VERSION="${TLA2TOOLS_VERSION:-v1.8.0}"
# 2026-12-12 build
SHA_20261212="60f4f0a3d591b159868005c3a00c76859b4cd709a8a7817a414b6e9380f0875f"
# 2026-12-13 build (current asset)
SHA_20261213="a44d1d017b5f3c3c3e55434793e4ab35e740d08f3da2327b4733a184f90ed8b6"
ACCEPTED=("$SHA_20261212" "$SHA_20261213")

URL="https://github.com/tlaplus/tlaplus/releases/download/${VERSION}/tla2tools.jar"

is_accepted() {
  local actual="$1"
  local expected
  for expected in "${ACCEPTED[@]}"; do
    if [[ "$actual" == "$expected" ]]; then
      return 0
    fi
  done
  return 1
}

if [[ -f tla2tools.jar ]]; then
  actual="$(sha256sum tla2tools.jar | awk '{print $1}')"
  if is_accepted "$actual"; then
    chmod 0644 tla2tools.jar
    echo "tla2tools.jar is already present and verified (${VERSION}, ${actual:0:12}…)"
    exit 0
  fi
fi

echo "Downloading TLA+ Tools ${VERSION}..."
tmp="$(mktemp ./tla2tools.jar.XXXXXX)"
trap 'rm -f "$tmp"' EXIT

curl --fail --location --silent --show-error \
  --output "$tmp" \
  "$URL"

actual="$(sha256sum "$tmp" | awk '{print $1}')"
if ! is_accepted "$actual"; then
  echo "SHA-256 mismatch: $actual" >&2
  echo "Known hashes:" >&2
  printf '  %s\n' "${ACCEPTED[@]}" >&2
  echo "If upstream replaced the asset intentionally, add the new hash to scripts/fetch-tla2tools.sh." >&2
  exit 1
fi

chmod 0644 "$tmp"
mv "$tmp" tla2tools.jar
trap - EXIT
echo "Installed tools/tla2tools.jar (${actual:0:12}…)"
