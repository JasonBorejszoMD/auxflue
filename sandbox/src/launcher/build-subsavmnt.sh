#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# Build the subsavmnt namespace helper into the project artifacts bin dir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../../.." && pwd)/artifacts/bin"
mkdir -p "$OUT"
gcc -O2 -Wall -Wextra -o "$OUT/subsavmnt" "$HERE/subsavmnt.c"
echo "built $OUT/subsavmnt"
