#!/usr/bin/env bash
# Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
# ---------------------------------------------------------------------------
#                 *@@@@@@@@@@@@@@@@=
#             @@@@@@@@@@@@@@@@@@@@@@@@@@
#          @@@@@@@#===============+%@@@@@@*
#        @@@@@@@#=====================+@@@@@%
#      @@@@@@@@@@@@@@@+============#@@@@@@@@@@#
#     @@@@@@@@@     =@@@%+======%@@@@@@@@@@@@@@@
#   =@@@@@@@@@@=-:      %@@*=*@@@@@@@@@@@@@@@@@@@
#  -@@@**@@@@@@+====-      @@@@@@@#====-  %@@@%@@@
#  @@@+==#@@@@@@=======: =@@@@@#=======    @@#=%@@@
# *@@%====+@@@@@@=====+@@@@@@   -=====    @@#===@@@-
# @@@+======#@@@@@@@@@@@@@@=:     :=-    #@+====*@@%
# @@@==========@@@@@@@@@#=====          %%======+@@@
# @@@===========================       **========@@@
# @@@===========+%@@@@@%=======:       +@+======+@@@
# @@@+=======*@@@@@@@@@@@@+==-           %%=====*@@#
# *@@#=====+@@@@@@*=+#@@@@@@     -===:    %@====@@@:
#  @@@+===@@@@@@*=======@@@@@@ :======-   -@@==#@@@
#  :@@@+=@@@@@@#======-   =@@@@@@+=====-   @@@#@@@
#   -@@@@@@@@@@====-     :%%@@@@@@@@@%#%#@@@@@@@@
#     @@@@@@@@@-:     :@@@*===*@@@@@@@@@@@@@@@@@
#      @@@@@@@@@@%@@@@@#=========%@@@@@@@@@@@@*
#        @@@@@@@@@@#=================*@@@@@@%
#          @@@@@@%=================+@@@@@@*
#             @@@@@@@@@@##***#@@@@@@@@@#
#                 +@@@@@@@@@@@@@@@@-
#
#                AUXILIUM NANOTECH  -  PIONEERING CIRCULAR DESIGN
#
# =============================================================================
# HOST SETUP - everything a project needs, from one script
# =============================================================================
#
# WHAT THIS SCRIPT DOES (in order, all in this one file)
#   1. writes paths.json      - short numbers for your real project paths
#   2. mints agent tokens     - one per agent, each with its own rights
#   3. writes sandbox policy  - the settings the sandbox itself runs with
#   4. writes boot contexts   - where each agent finds its token and policy
#
# HOW TO THINK ABOUT IT
#   Before you run this you already know what your project needs: which
#   skills and profiles your tasks require. The three agents below are the
#   common starting set - coder, team-lead, researcher. Their defaults differ,
#   and you may change them, but stay within this template's shape.
#
# THE RIGHTS STRING (one line per token)
#
#     v1|sql:RWU|fs:1=ro,2=rw,3=x|net:rest=127.0.0.1:5001|exec:node,python3
#      |   |       |                  |                        |
#      |   |       |                  |                        +-- runtimes that may execute
#      |   |       |                  +-- transport=target (rest, ssh, stream, tunnel,
#      |   |       |                      reticulum, websocket). Omitted = no network.
#      |   |      +-- path NUMBER = mode. Numbers are defined in step 1.
#      |   |          rw = read+write, ro = read only, x = no access
#      |   +-- R read, W write, U update, D delete, A schema/DDL
#      +-- grammar version (always v1 for now)
#
#   The authority parses this string and answers every later question from
#   it. An agent can never widen its own rights - only the person holding
#   this script can.
#
# SANDBOX SETTINGS (step 3) are NOT permissions - they shape the sandbox:
#   profile     dev | standard | hardened | air-gapped
#   resources   cpu / memory / pids limits
#   ingress     on/off - may anything connect INTO the sandbox (default off)
#   audit       which events are logged
#   The sandbox's own file/network access is derived from the token rights
#   above, so a permission is declared exactly once.
#
# REVOKING
#   node "$AUTHORITY" revoke --store "$STORE" --id <token-id>
#   node "$AUTHORITY" expire-all --store "$STORE"
# =============================================================================

set -euo pipefail

# --- where things live -------------------------------------------------------
AUTHORITY="${AUTHORITY:-/srv/auxilium/projects/AuxFlue/sandbox/src/authority/token-authority.mjs}"
PROJECT="${PROJECT:-demo}"
ROOT="${ROOT:-/srv/auxilium/projects/AuxFlue/sandbox/artifacts/host-setup/$PROJECT}"
STORE="$ROOT/authority.json"
TTL="${TTL:-3600}"
mkdir -p "$ROOT"

# =============================================================================
# 1. PROJECT PATHS - the numbers used in the rights strings
# =============================================================================
# Edit these to your real project paths.
declare -A PATHS=(
  [1]="$ROOT/corpus"        # inputs the agents may read
  [2]="$ROOT/artifacts"     # outputs the agents may write
  [3]="$ROOT/workspace"     # the working tree
)
mkdir -p "${PATHS[1]}" "${PATHS[2]}" "${PATHS[3]}"
python3 - "$ROOT/paths.json" "${PATHS[1]}" "${PATHS[2]}" "${PATHS[3]}" <<'PY'
import json, sys
out, vals = sys.argv[1], sys.argv[2:]
json.dump({str(i + 1): v for i, v in enumerate(vals)}, open(out, 'w'), indent=2)
PY

# =============================================================================
# 2. AGENTS AND THEIR RIGHTS - edit the list, not the logic
# =============================================================================
mint() { node "$AUTHORITY" mint --store "$STORE" --project "$PROJECT" --ttl "$TTL" "$@"; }

declare -A TOKENS ROLES RIGHTS
ROLES[coder-1]=coder
RIGHTS[coder-1]="v1|sql:R|fs:3=rw,1=ro|exec:node,python3"
TOKENS[coder-1]=$(mint --sub coder-1 --role coder --rights "${RIGHTS[coder-1]}")

ROLES[lead-1]=team-lead
RIGHTS[lead-1]="v1|sql:RWU|fs:1=ro,2=rw,3=rw|net:rest=127.0.0.1:5001|exec:node"
TOKENS[lead-1]=$(mint --sub lead-1 --role team-lead --rights "${RIGHTS[lead-1]}")

ROLES[research-1]=researcher
RIGHTS[research-1]="v1|sql:R|fs:1=ro,2=ro|net:rest=api.example.com:443"
TOKENS[research-1]=$(mint --sub research-1 --role researcher --rights "${RIGHTS[research-1]}")

# =============================================================================
# 3. SANDBOX SETTINGS per agent (not permissions - see header)
# =============================================================================
SANDBOX_PROFILE="${SANDBOX_PROFILE:-standard}"
SANDBOX_CPU="${SANDBOX_CPU:-2}"
SANDBOX_MEM_MB="${SANDBOX_MEM_MB:-4096}"
SANDBOX_PIDS="${SANDBOX_PIDS:-256}"
SANDBOX_INGRESS="${SANDBOX_INGRESS:-off}"
SANDBOX_AUDIT="${SANDBOX_AUDIT:-full}"

# =============================================================================
# 4. BOOT CONTEXTS - where each agent finds its token and policy
# =============================================================================
for agent in "${!TOKENS[@]}"; do
  dir="$ROOT/boot/$agent"
  mkdir -p "$dir"
  printf 'AGENT_TOKEN=%s\nAGENT_ROLE=%s\nPROJECT=%s\n' "${TOKENS[$agent]}" "${ROLES[$agent]}" "$PROJECT" > "$dir/token.env"
  printf '{\n  "profile": "%s",\n  "resources": { "cpu": %s, "memoryMB": %s, "pids": %s },\n  "ingress": "%s",\n  "audit": "%s",\n  "pathsFile": "%s"\n}\n' \
    "$SANDBOX_PROFILE" "$SANDBOX_CPU" "$SANDBOX_MEM_MB" "$SANDBOX_PIDS" "$SANDBOX_INGRESS" "$SANDBOX_AUDIT" "$ROOT/paths.json" > "$dir/policy.json"
  chmod 600 "$dir/token.env"
done

echo "project '$PROJECT' ready under $ROOT"
echo "  agents: ${!TOKENS[*]}"
echo "  review rights: node $AUTHORITY export --store $STORE --format md"
