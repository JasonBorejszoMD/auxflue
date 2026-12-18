# AuxFlue sandbox

Token-gated process isolation for AI agents, built on the Flue framework.

## Architecture

- `src/launcher/policy.ts` - the SandboxPolicy model: network rules, mount
  rules, language/runtime allowlist, resources, audit settings.
- `src/launcher/subq-savant-mnt.c` - our own isolation helper (built to
  `artifacts/bin/subq-savant-mnt`): user/mount/pid/ipc/uts/net namespaces,
  fresh root from read-only binds, mounts applied in order, pivot_root,
  **mandatory token-authority check before anything runs**, seccomp denylist
  and Landlock write confinement before exec.
- `src/authority/token-authority.mjs` - the credential authority: unix-socket
  service with OAuth-shaped endpoints (`/authorize`, `/token`, `/introspect`),
  agent tokens as identities (sub, project, role, rights, version, status),
  and the v1 rights grammar:
  `v1|sql:RWU|fs:1=ro,2=rw,3=x|net:rest=host:port|exec:node`
  (`fs:` numbers come from a paths.json registry; its hash is bound to the token).
- `src/launcher/launch.ts` - the launcher: challenges the token, derives mounts
  from its `fs:` rights, builds the isolation, runs the boundary probe first.
- `src/launcher/boundary-probe.mjs` - verifies the boundary from inside
  (workspace write allowed, system write denied, home hidden, network sealed).
- `src/runner/` - suite runner (native tool calling) and the chunk manifest
  generator for the AuxGrade suites.
- `src/orchestrator/auth-gate.ts` - the Absurd enforcement hook: challenge at
  every task boundary, record the verdict, park the task on deny.

## Two distributions

Same sandbox core, two ways to run it - an application difference, not a version
difference.

- **Standalone (the public path):** the token authority container plus the
  launcher. Nothing else - no Absurd, no Postgres, no framework services.
  `deploy/Containerfile.authority` and `deploy/host-setup.example.sh` cover it.
- **Absurd-integrated (our agent-control stack):** `src/integrations/absurd/`
  holds the Absurd worker and the auth gate that challenges the token at every
  task boundary, adding task tracking, scheduling and process flow. It is
  optional and depends on Absurd's Postgres. Do not wire it into the public
  path.
  The Absurd 0.5.1 release files (schema, migration, absurdctl, habitat UI,
  Apache-2.0 license) are vendored in `vendor/absurd/0.5.1/` so nothing
  has to be downloaded from elsewhere - see `VERSION.md` there.

## Running

The authority is a single dependency-free Node service; a Containerfile is in
`deploy/Containerfile.authority`, and `deploy/host-setup.example.sh` provisions a
whole project (paths, tokens, sandbox settings, boot contexts) from one script.

## Reticulum

**What it is.** Reticulum (the Reticulum Network Stack, RNS) is an open-source,
cryptography-based networking stack for building resilient local and wide-area
networks out of any medium that can carry packets - LoRa radio, packet radio,
serial links, TCP/IP, I2P or a plain physical link. It does not assume IP: the
internet is just one more interface. It is designed for long-range, low-bandwidth,
high-latency and intermittent links, and needs no central infrastructure.

**How it works.**

- Identity is cryptographic: each node has an identity keypair, and a destination
  address is derived from its public key, so an address authenticates itself -
  you cannot impersonate a destination without its private key.
- Nodes announce their destinations; announces propagate across the mesh and
  each node caches the paths it learns, which may be many hops long.
- Transport nodes relay packets between their interfaces, stitching
  heterogeneous media into one network.
- Links are end-to-end encrypted sessions between two destinations, with
  reliability and MTU discovery handled by the stack.
- Interfaces abstract the medium: the same network runs over a LoRa radio (via
  an RNode modem), a serial line or a TCP socket.

**Why the sandbox supports it.** VillageHub - the product this work belongs to -
is local-first, and Reticulum is its base network topology; TCP/IP is only the
fallback to the cloud. But a public release cannot force adopters onto Reticulum,
so the sandbox supports both: Reticulum as a first-class transport and ordinary
IP transports alongside it. Our policy model types network access as `rest`,
`stream`, `tunnel`, `ssh`, `reticulum` or `websocket`, so Reticulum is declared
honestly rather than disguised as a generic stream.

**How it is bridged.** The host runs an RNS daemon (or transport node). A sandbox
egress rule with `transport: "reticulum"` keeps the sandbox in a sealed network
namespace with nftables default-deny, and forwards only the declared endpoint
through a unix-socket bridge. Inside, the sandbox-side `rnsd` uses a TCP client
interface pointed at the bridged port - no radio hardware required. Verified
2026-12-18: the RNS TCP interface reaches Up inside the sandbox while everything
outside the declared endpoint stays denied.

## Security model

- Default deny: sealed network namespace unless a rule exists; writes confined
  to the workspace and explicit rw binds.
- The token is the identity; uid is plumbing only.
- Authority answers, it never accepts instructions from the sandbox.
- Revocation is immediate at the authority; the next challenge is denied.

## Known limits

- Exec control is a PATH allowlist; the seccomp denylist covers the dangerous
  syscalls but there is no per-binary supervisor yet.
- The C helper has passed functional tests but not a dedicated security review.
- Radio interfaces (LoRa/RNode) have not yet been tested inside the sandbox;
  Reticulum is currently verified over TCP.
- Long-horizon token exchange (an agent refreshing or narrowing its own token from
  inside the sandbox) is NOT verified yet. The helper re-checks the token on every
  exec, which covers short chunks; the agent-facing exchange will be built and
  verified once the home-lab hardware upgrade is complete.
