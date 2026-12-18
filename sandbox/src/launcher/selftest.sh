#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# End-to-end smoke test for the Phase-1 sandbox launcher.
# Runs under the AuxFlue Node pin: mise exec -- ./sandbox/src/launcher/selftest.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="${AUX_SELFTEST_ROOT:-$(cd "$HERE/../../.." && pwd)/artifacts/selftest}"
rm -rf "$ROOT"; mkdir -p "$ROOT/ws" "$ROOT/artifacts"
SOCK="$ROOT/token.sock"; STORE="$ROOT/authority.json"
NODE="$(command -v node)"

node "$HERE/../authority/token-authority.mjs" serve --socket "$SOCK" --store "$STORE" &
AUTH_PID=$!
trap 'kill $AUTH_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 20); do [ -S "$SOCK" ] && break; sleep 0.1; done

TOKEN=$(node "$HERE/../authority/token-authority.mjs" mint --store "$STORE" --sub agent-1 --project demo --role coder --scopes "fs:rw:/workspace,exec:node" --ttl 3600)
echo "minted token: ${TOKEN:0:20}..."

cat > "$ROOT/ws/hello.mjs" <<'EOF'
import fs from 'node:fs';
fs.writeFileSync('/workspace/chunk-output.txt', 'chunk ran');
console.log('hello from inside the sandbox, pid', process.pid);
EOF

node "$HERE/launch.ts" --profile standard --token "$TOKEN" --socket "$SOCK" --auth-secret "$ROOT/authority.secret" \
  --chunk chunk-001 --task task-demo --workspace "$ROOT/ws" --artifacts "$ROOT/artifacts" \
  -- /opt/node/bin/node /workspace/hello.mjs

echo "----- artifacts"
cat "$ROOT/artifacts/chunk.json"
python3 - "$ROOT/artifacts/boundary.json" <<'EOF'
import json, sys
b = json.load(open(sys.argv[1]))
print('boundary overall:', b['overall'])
for c in b['checks']:
    print(f"  {c['verdict']:<8} {c['name']:<18} expected={c['expected']:<7} actual={c['actual']} {c.get('detail','')}")
sys.exit(0 if b['overall'] == 'pass' else 1)
EOF
echo "workspace output: $(cat "$ROOT/ws/chunk-output.txt")"
echo "SELFTEST PASS"
