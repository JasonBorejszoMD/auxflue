#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# =============================================================================
# HOST SETUP TEMPLATE - token authority provisioning for one project
# =============================================================================
#
# WHAT THIS SCRIPT DOES
#   It starts one token per agent that will run in your project and assigns
#   each token its security rights.
#
# HOW TO THINK ABOUT IT
#   Before you run this, you already know what your project needs: which
#   skills and profiles the tasks require. A coder needs to execute code and
#   write a workspace. A team leader needs wider rights to coordinate. A
#   researcher mostly needs to read. Those are the DEFAULTS below - you may
#   change them, but stay within this template's shape.
#
# THE RIGHTS STRING (one line per token, sections separated by |)
#
#     v1|sql:RWU|fs:1=ro,2=rw,3=x|net:rest=127.0.0.1:5001|exec:node,python3
#      |   |       |                  |                        |
#      |   |       |                  |                        +-- runtimes that may execute
#      |   |       |                  +-- transport=target (rest, ssh, stream, tunnel,
#      |   |       |                      reticulum, websocket). Omitted = no network.
#      |   |      +-- path NUMBER = mode. Numbers come from paths.json.
#      |   |          rw = read+write, ro = read only, x = no access
#      |   +-- R read, W write, U update, D delete, A schema/DDL
#      +-- grammar version (always v1 for now)
#
#   The authority parses this string and answers every later question from it.
#   An agent can never widen its own rights - only the person holding this
#   script can.
#
# PATHS
#   paths.json maps small numbers to real paths so the rights string stays
#   short and the paths stay out of the token:
#     { "1": "/srv/project/corpus", "2": "/srv/project/artifacts", "3": "/srv/project/workspace" }
#
# REVOKING
#   revoke --id <token-id>   kill one token
#   expire-all              kill every active token (e.g. abandoned development)
# =============================================================================

set -euo pipefail

# --- where things live -------------------------------------------------------
AUTHORITY="${AUTHORITY:-/srv/auxilium/projects/AuxFlue/sandbox/src/authority/token-authority.mjs}"
STORE="${STORE:-/srv/auxilium/projects/AuxFlue/sandbox/artifacts/host-setup/authority.json}"
PROJECT="${PROJECT:-demo}"
TTL="${TTL:-3600}"

mint() { node "$AUTHORITY" mint --store "$STORE" --project "$PROJECT" --ttl "$TTL" "$@"; }

# --- the agents your project needs (edit the list, not the logic) ------------
coder_token=$(mint --sub coder-1 --role coder \
  --rights "v1|sql:R|fs:3=rw,1=ro|exec:node,python3")

lead_token=$(mint --sub lead-1 --role team-lead \
  --rights "v1|sql:RWU|fs:1=ro,2=rw,3=rw|net:rest=127.0.0.1:5001|exec:node")

research_token=$(mint --sub research-1 --role researcher \
  --rights "v1|sql:R|fs:1=ro,2=ro|net:rest=api.example.com:443")

# --- the boot context: the token goes where the agent boots ------------------
BOOT="${BOOT:-$(dirname "$STORE")/boot}"
for pair in "coder-1:$coder_token:coder" "lead-1:$lead_token:team-lead" "research-1:$research_token:researcher"; do
  agent=${pair%%:*}; rest=${pair#*:}; token=${rest%%:*}; role=${rest#*:}
  mkdir -p "$BOOT/$agent"
  printf 'AGENT_TOKEN=%s\nAGENT_ROLE=%s\nPROJECT=%s\n' "$token" "$role" "$PROJECT" > "$BOOT/$agent/token.env"
  chmod 600 "$BOOT/$agent/token.env"
done

echo "minted 3 tokens for project '$PROJECT' - boot contexts under $BOOT"
echo "review the rights with: node $AUTHORITY export --store $STORE --format md"
