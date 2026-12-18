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
  OIDC discovery metadata and an HS256 `id_token` on `/token`,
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

## Dependencies

Pinned and locked in the repository, but installed on the host:

- Node.js 24.22.1 (`.mise.toml`) and pnpm 11.5.2 (`packageManager`).
- npm packages from `package.json`: `@earendil-works/pi-ai`, `@flue/cli`,
  `@flue/runtime`, `just-bash`, `pg`, `valibot` (`pnpm-lock.yaml` is committed).
- `gcc` and OpenSSL development headers (`libssl-dev`) to build
  `subq-savant-mnt` with `build-subq-savant-mnt.sh`.
- `socat`, `iproute2`, `nftables`, `bash`, `python3`, `git` and `timeout`.
- `bubblewrap` is optional: a fallback only when `subq-savant-mnt` is absent.
- Podman for the authority container; PostgreSQL for the Absurd-integrated
  distribution.
- Reticulum (`rnsd`, `rnstatus`) for the Reticulum transport and its tests;
  KoboldCpp for offline model testing.

`vendor/absurd/0.5.1/` is the one dependency shipped inside the repository.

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

## Standards and best practices

**Protocol fidelity.** We build against the published Reticulum design and the
reference implementation, not against our own interpretation. Interoperability
is checked against the current RNS release in both directions, over real media
where available (TCP today; radio and serial interfaces are not yet tested in
the sandbox), including long transfers and edge cases. We do not add
non-standard modes or "improvements" that change behaviour on a shared network:
a private extension is still a fork of the airwaves once it transmits.

**Network citizenship.** Nodes identify honestly, respect the shared medium and
participate as members rather than broadcasting at the community. Reticulum is
designed for scarce, intermittent links; bandwidth, airtime and other
operators' infrastructure are borrowed resources, not ours.

**Interface hygiene.** An interface is an invitation to connect. Discovery is
opt-in, and publishing one exposes both its credentials (unless encrypted
discovery is used) and the fact that the node exists. We default to no
discovery, authenticate interfaces, and never advertise infrastructure we do
not intend to expose.

**Credentials.** Secrets never enter the sandbox. The launcher injects
short-lived material per run, or lets the proxy hold it; nothing is written to
the workspace, the environment or the audit log. We use OAuth 2.0 shapes
(authorization, token, introspection) with narrowing-only exchange - a token can
reduce its own rights, never widen them. OIDC discovery metadata and an HS256
`id_token` are provided; the authority is not a general-purpose IdP.

**Isolation model.** The kernel is the boundary and the policy is the map:

- namespaces (user, mount, pid, ipc, uts, net) with uid/gid mapping and
  `pivot_root`;
- mounts as the hard filesystem boundary - workspace and explicit rw binds
  only, everything else read-only or hidden;
- LSM confinement: seccomp denylist, Landlock write confinement,
  `no_new_privs`, and a mandatory token check before exec;
- cgroups for cpu, memory and pids at launch (planned);
- network sealed by default; when bridged, nftables default-deny and one
  declared endpoint at a time.

We never weaken a control to make a test pass. If a task needs more access, it
is granted explicitly in policy, not by disabling the boundary.

**Licensing and attribution.** Our code is Apache-2.0, with a NOTICE recording
authorship. Reticulum is an independent project: we integrate with it and
credit it, we do not claim it. Vendored third-party material keeps its own
license and version pointer (for example Absurd 0.5.1 under
`vendor/absurd/0.5.1/`).

**Versioning.** Released artifacts follow semantic versioning. A protocol or
policy-grammar change is a breaking change even when the package version is
unchanged. Dependencies are pinned - the project runtime through `.mise.toml`,
packages through the lockfile - never floating.

**Skills and packaging.** Skills are installed per application, not into a
shared global directory. Each app owns the skills it ships, and nothing else
depends on them being present.

**Evidence over claims.** No result is "done" without a run that can be shown:
boundary probe output, chunk artifacts, authority log. Benchmarks are honest or
absent, and measurements name their baseline. Every write is read back.

## Known limits

- Exec control is a PATH allowlist; the seccomp denylist covers the dangerous
  syscalls but there is no per-binary supervisor yet.
- The C helper is reviewed in `src/launcher/SECURITY-REVIEW.md`: no known
  escape primitive; residuals are the seccomp denylist, stdin handling and
  full-verdict signing.
- The authority signs `id_token`s with HS256, a shared secret: a verifier must
  hold the authority secret. Asymmetric signing is not implemented.
- Radio interfaces (LoRa/RNode) have not yet been tested inside the sandbox;
  Reticulum is currently verified over TCP.
- Queued, gated on hardware delivery: radio interface testing (LoRa/RNode)
  inside the sandbox and long-horizon token exchange. The lab hardware is on
  order; both close once it arrives.
- Long-horizon token exchange (an agent refreshing or narrowing its own token from
  inside the sandbox) is NOT verified yet. The helper re-checks the token on every
  exec, which covers short chunks; the agent-facing exchange will be built and
  verified once the home-lab hardware upgrade is complete.
