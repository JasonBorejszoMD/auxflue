#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# Build the subq-savant-mnt namespace helper into the project artifacts bin dir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../.." && pwd)/artifacts/bin"
mkdir -p "$OUT"
# Release hardening: stack protector, stack-clash protection, FORTIFY_SOURCE,
# PIE, full RELRO, non-exec stack, hidden visibility, dead code/data elimination,
# LTO, and no compiler ident / async unwind tables / build-id / .comment section.
# Symbols are stripped unless AUX_DEBUG=1.
# The readable source remains the reviewable artifact.
HARDEN=(
  -O2 -Wall -Wextra -flto
  -fstack-protector-strong -fstack-clash-protection
  -D_FORTIFY_SOURCE=3
  -fPIE -pie
  -fvisibility=hidden
  -ffunction-sections -fdata-sections
  -fno-asynchronous-unwind-tables -fno-unwind-tables -fno-ident
  -ffile-prefix-map="$HERE=." -fdebug-prefix-map="$HERE=."
  -Wl,--gc-sections -Wl,-z,relro,-z,now -Wl,-z,noexecstack -Wl,--build-id=none
)
if [ "${AUX_DEBUG:-0}" = "1" ]; then
  HARDEN+=(-g)
else
  HARDEN+=(-s)
fi
gcc "${HARDEN[@]}" -o "$OUT/subq-savant-mnt" "$HERE/subq-savant-mnt.c" -lcrypto
if [ "${AUX_DEBUG:-0}" != "1" ]; then
  # Remove residual compiler metadata from the shipped artifact.
objcopy --remove-section=.comment --remove-section=.note.gnu.build-id "$OUT/subq-savant-mnt"
fi
# Pinned hash for the launcher's integrity check before exec.
sha256sum "$OUT/subq-savant-mnt" > "$OUT/subq-savant-mnt.sha256"
echo "built $OUT/subq-savant-mnt ($(cut -d' ' -f1 "$OUT/subq-savant-mnt.sha256"))"
