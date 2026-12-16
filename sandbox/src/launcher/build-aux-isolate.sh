#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# Build the aux-isolate namespace helper into the project artifacts bin dir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../../.." && pwd)/artifacts/bin"
mkdir -p "$OUT"
gcc -O2 -Wall -Wextra -o "$OUT/aux-isolate" "$HERE/aux-isolate.c"
echo "built $OUT/aux-isolate"
