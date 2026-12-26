<p align="center">
  <img src="assets/auxilium-logo.png" alt="Auxilium Nanotech" width="140"><br>
  <strong>Auxilium Nanotech</strong>
</p>

# AuxFlue

```text
@@@@@@@@@@@@@@@@@@@o-         .-o@@@@@@@@@@@@@@@@@
@@@@@@@@@@@@@@-                    -@@@@@@@@@@@@@@
@@@@@@@@@@@-     .--==========--.     =@@@@@@@@@@@
@@@@@@@@@.    -===oooooooooooooo===-    .@@@@@@@@@
@@@@@@@-      .-====ooooooooooooo====-.   -@@@@@@@
@@@@@o         .  .-==ooooooooo==-.         #@@@@@
@@@@-       .@@@@@@o..===ooo===.             =@@@@
@@@-        .@@@@@@@@@=--===-                 =@@@
@@=  ..      =oo#@@@@@@@o.-      .-==#@@.      o@@
@@  .==.     -=ooo#@@@@@@-    .==oooo@@@@.  =.  @@
@   ====      ==ooooo@@#   .##oooooo@@@@@- ===  .@
#  -=oo==.     ==o===-    @@@@@#ooo@@@@@o.==o=.  @
.  ==ooo==-     ...     .o@@@@@@@#@@@@@@-==oo=-  =
  .==ooooo===.        .==oo@@@@@@@@@@@@===ooo==
  .==oooooooo===--.-===ooooo#@@@@@@@@@==ooooo==.
  .==ooooooooooo======ooooooo#@@@@@@@#==ooooo==.
  .==ooooooo==-.     .==oooo#@@@@@@@@@o===ooo==
.  ==oooo===.           =o#@@@@@@@@@@@@o-=ooo==  =
#  -=ooo==.    .===-.    =@@@@@@#oo@@@@@=-==o=-  @
@.  =oo==     -=oooo==.   .@@@@ooooo@@@@@--===  -@
@@  .===     .=oooooo#@@=   .-==ooooo@@@@- -=.  @@
@@=  .-      ==oooo@@@@@@#     .===oo#@@@   .  o@@
@@@=         =o#@@@@@@@#=-=-        ....      =@@@
@@@@=       .@@@@@@@@o.-=====-               =@@@@
@@@@@#       -#@#=-.-===ooooo==-.           @@@@@@
@@@@@@@-         .===oooooooooo====-      -@@@@@@@
@@@@@@@@@.    -====oooooooooooooo===.   -@@@@@@@@@
@@@@@@@@@@@=    .-==============-.    =@@@@@@@@@@@
@@@@@@@@@@@@@@-       ......       =@@@@@@@@@@@@@@
@@@@@@@@@@@@@@@@@@o=.        .=#@@@@@@@@@@@@@@@@@@

AUXILIUM NANOTECH
```

Flue orchestration for Auxilium: the base is the
[Flue](https://github.com/withastro/flue) framework. AuxFlue is Auxilium's harness
development on top of it - hardened sandboxes, real authority, and bridges both ways.
It creates isolated sandboxes and runs Pi and Hermes client sessions inside them, with
Flue-side bridges that speak each agent's native protocol.

> Flue is the base framework; AuxFlue is Auxilium's development into it - not a
> replacement for it. Flue provides the agent/sandbox foundation; AuxFlue adds our
> bridging, our sandboxing and isolation layer, the token system and authority model,
> and the qualification suites on top. Pi and Hermes are the client agents that run
> inside the sandboxes; they are not the base.

> This GitHub release - from the Flue side, the Pi side and the Hermes side - is
> posted in the spirit of the SubQ Savant competition.

## Features

**Isolation**
- Our own helper, `subq-savant-mnt`, is the isolation primitive: user, mount,
  pid, ipc, uts and net namespaces, uid/gid mapping, a fresh root from read-only
  binds, `pivot_root`, a seccomp denylist, Landlock write confinement,
  `no_new_privs`, and capabilities reduced to `CAP_NET_ADMIN`/`CAP_NET_RAW`.
- A boundary probe runs inside every chunk before the workload and reports what
  is actually enforced: workspace writes, system writes, home visibility,
  network and the runtime allowlist.
- Network is sealed by default. When bridged: nftables default-deny, one
  declared endpoint at a time, an L7 REST proxy with path/method rules and rate
  limits, and raw bridging for SSH, stream, tunnel, WebSocket, Reticulum and
  TCP/IP - both transports are supported (Reticulum interfaces: TCP server and
  client, UDP, Auto Interface, I2P, Serial, KISS, AX.25 KISS, RNode LoRa, Pipe
  and Backbone).
- The helper verifies a signed verdict from the authority before executing
  anything, and fails closed if the authority is unreachable.

**Authority and credentials**
- `token-authority` is a unix-socket service: agent tokens are identities with
  sub, project, role, rights, version and status. The token is the identity; the
  uid is plumbing only.
- The v1 rights grammar covers `sql`, `fs`, `net` and `exec`, with filesystem
  numbers resolved through a path registry whose hash is bound to the token.
- OAuth 2.0-shaped endpoints (`/authorize`, `/token`, `/introspect`), OIDC
  discovery metadata and an HS256 `id_token`. Exchange is narrowing-only: a
  token can reduce its rights, never widen them.
- Signed verdicts, an append-only JSONL audit trail, and immediate revocation -
  the next challenge is denied.

**Task control**
- Chunk-as-session: work is bounded per chunk, checkpointed, and fenced by
  claim version so a stale task cannot proceed.
- Absurd integration (the optional distribution): the auth gate challenges at
  every task boundary, records the verdict and parks the task on deny.
- A runner and a manifest generator drive the AuxGrade qualification suites
  against the sandbox.

**Agents and skills**
- Boot environment initialization lists the skills and profiles available
  inside the sandbox before a task is assigned.
- Skills are scoped per application, not installed into a shared global
  directory.
- Composite agent and agent profiles, the Pi and Hermes bridges, and the
  KoboldCpp provider.

## Layout

- `sandbox/` - AuxFlue's sandbox layer on top of Flue: our custom sandbox layer
  (workspace confinement, network off, home hidden), built on the Flue framework's
  SandboxFactory. On Linux the isolation is done by our own helper,
  `subq-savant-mnt` (user/mount/pid/ipc/uts/net namespaces, pivot_root, seccomp and
  Landlock), driven by the launcher. Also here: the KoboldCpp provider, the composite
  agent and the agent profiles it runs.
- `bridge/pi/` - `@auxilium/flue-pi-bridge`, the Flue->Pi bridge: drives a `pi --mode rpc` child over strict-LF
  JSONL (correlation, event stream, evidence log, settle waiting, abort, orderly
  shutdown) and exposes the `pi_delegate` Flue tool.
- `bridge/hermes/` - `@auxilium/flue-hermes-bridge`, the Flue->Hermes bridge: drives the Hermes TUI gateway over
  JSON-RPC/WebSocket (single-use ticket, request correlation, session
  create/submit/steer/interrupt, turn waiting) and exposes the `hermes_delegate` tool.
- `qualification/` - the two model-qualification suites from AuxGrade
  (agent-profile-compatibility and agent-fault-calibration), kept here so the
  full qualification programme ships with the framework. See
  `qualification/README.md`.

## Companion repositories

The agent-side bridges live in their own repositories:

- [AuxPi](https://github.com/JasonBorejszoMD/auxpi) - the Pi -> Flue bridge
  (FlueBridge): Pi can drive Flue as well as Flue driving Pi.
- [AuxHermes](https://github.com/JasonBorejszoMD/auxhermes) - the Hermes -> Flue
  gateway bridge: the opposite direction of the Flue -> Hermes bridge.

So both directions are available - Flue -> Pi and Flue -> Hermes from this repo,
Pi -> Flue and Hermes -> Flue from the companion repos - whichever way around
your deployment wants them.

## Status

Working development tree. The bridges and the sandbox adapter run in production
development use; the qualification suites are included but not yet wired into an
automated CI gate. Long-context work (specification, suite analysis, repository
work) is done with SubQ Savant. Currently developed and supported on **Linux only**;
macOS and Windows ports are planned for later - check back.

## Design notes

- No third-party runtime dependencies in either bridge; Node >= 22 supplies WebSocket.
- The bridges never launch a model server or load a model - that remains a manual,
  owner-directed act.
- Framing and correlation are strict: Pi is LF-only JSONL; Hermes is JSON-RPC over
  WebSocket with explicit handling of server-to-client requests.

## Dependencies

Version pins and lockfiles are committed; the following are installed on the host
and are **not** included in this repository:

- **Node.js 24.22.1** - pinned in `.mise.toml` (authoritative over the system
  version). Install with `mise install`.
- **pnpm 11.5.2** - declared as `packageManager`; enable with `corepack enable`.
- **Sandbox npm packages** (`sandbox/package.json`, lockfile committed):
  `@earendil-works/pi-ai`, `@flue/cli`, `@flue/runtime`, `just-bash`, `pg`,
  `valibot`. Install with `pnpm install` in `sandbox/`.
- **Isolation-helper build toolchain** - `gcc` and OpenSSL development headers
  (`libssl-dev`); the helper links `-lcrypto`.
- **Sandbox runtime tools** - `socat` (bridge forwarders), `iproute2` and
  `nftables` (`ip`, `nft`), `bash`, `python3`, `git` and `timeout` (coreutils).
- **Podman** - only for building and running the token-authority container
  (`sandbox/deploy/Containerfile.authority`).
- **PostgreSQL** - only for the Absurd-integrated distribution (the `pg`
  package talks to it).
- **Reticulum (RNS)** - `rnsd`/`rnstatus` from the Python RNS package, for the
  Reticulum transport and its tests.
- **KoboldCpp** - only for the offline model testing described below.

Absurd 0.5.1 is the exception: its release files are vendored in
`vendor/absurd/0.5.1/` and need no download.

## Running the token authority

The sandbox refuses to run a chunk without a live token check, so the first
thing to start is the authority. It is a single dependency-free Node service:

```bash
# with Podman (build once, run anywhere)
podman build -t auxilium-token-authority \
  -f sandbox/deploy/Containerfile.authority sandbox/src/authority
mkdir -p authority-data
podman run -d --userns=keep-id --name aux-authority -v "$PWD/authority-data:/data" auxilium-token-authority

# or directly with Node
node sandbox/src/authority/token-authority.mjs serve \
  --socket ./authority-data/token.sock --store ./authority-data/authority.json
```

Mint an agent token (the authority must be running for the socket, not for mint):

```bash
podman exec aux-authority node token-authority.mjs mint \
  --store /data/authority.json --sub agent-1 --project demo \
  --role coder --scopes "fs:rw:/workspace,exec:node" --ttl 3600
# or with Node: node sandbox/src/authority/token-authority.mjs mint --store ...

```

Then launch a sandboxed chunk with that token and the socket path:

```bash
node sandbox/src/launcher/launch.ts --profile standard --token "<token>" \
  --socket ./authority-data/token.sock --chunk chunk-001 --task task-001 \
  --workspace ./ws --artifacts ./artifacts -- node /workspace/hello.mjs
```

Revocation is immediate at the authority: `revoke --id <token-id>`,
`expire-all`, or `update --status held`. The next chunk check is denied.

## Testing and model qualification

- Bridge tests: `bridge/pi/test/` holds two Pi bridge suites - a smoke test
  (spawn, handshake, state) and a functional test that drives Pi's own tools
  through the bridge and verifies their side effects.
- Model testing: online and offline model testing was created by us to test the
  capabilities of models before they are used in any project deployment, so that
  every model is compatible with the skills a project requires.
- All orchestration testing and model testing was done via KoboldCpp, with the
  added OpenCode GO provider and KoboldCpp's built-in engine used to load the
  offline models.
- Vision testing was not included; vision-based tests will be added soon.
- AuxGrade (https://github.com/JasonBorejszoMD/auxgrade) is the evidence ledger
  those runs land in. Its two suites are included in this repo under
  `qualification/suites/`: agent-profile-compatibility runs Flue-native agent
  profiles across models and the Pi and Hermes bridges to check skill and
  profile compatibility, and agent-fault-calibration checks epistemic
  calibration.

## Provenance

Consolidated from earlier internal development work; the git history is the authoritative record.

## Co-architects

- Jason Borejszo (Jay)
- SubQ Savant

Auxilium Nanotech (Pty) Ltd.

## Built with SubQ Savant

AuxFlue is developed with SubQ Savant. The architecture, the sandbox
specification, the qualification-suite analysis and the long-horizon
orchestration work are done in Savant sessions that hold the whole system in
context - specification, test suites and code together - which is exactly the
kind of long-context work this project is about.

## License

Apache-2.0 - see `LICENSE`.
