#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# Build the subq-savant-mnt namespace helper into the project artifacts bin dir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../.." && pwd)/artifacts/bin"
mkdir -p "$OUT"
# Release hardening: stack protector and full RELRO always; symbols stripped
# unless AUX_DEBUG=1. The readable source remains the reviewable artifact.
HARDEN=(-O2 -Wall -Wextra -fstack-protector-strong -Wl,-z,relro,-z,now)
[ "${AUX_DEBUG:-0}" = "1" ] || HARDEN+=(-s)
gcc "${HARDEN[@]}" -o "$OUT/subq-savant-mnt" "$HERE/subq-savant-mnt.c" -lcrypto
echo "built $OUT/subq-savant-mnt"
