#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# Build the subq-savant-mnt namespace helper into the project artifacts bin dir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../.." && pwd)/artifacts/bin"
mkdir -p "$OUT"
gcc -O2 -Wall -Wextra -o "$OUT/subq-savant-mnt" "$HERE/subq-savant-mnt.c" -lcrypto
echo "built $OUT/subq-savant-mnt"
