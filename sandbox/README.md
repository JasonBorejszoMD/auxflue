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

## Two paths

- **Public path (what an outside user needs):** the token authority container
  plus the launcher. Nothing else - no Absurd, no Postgres, no framework
  services. `deploy/Containerfile.authority` and `deploy/host-setup.example.sh`
  cover it.
- **Internal integration (our agent-control stack):** `src/integrations/absurd/`
  holds the Absurd worker and the auth gate that challenges the token at every
  task boundary. It is optional and depends on Absurd's Postgres. Do not wire it
  into the public path.
  The Absurd 0.5.1 release files (schema, migration, absurdctl, habitat UI,
  Apache-2.0 license) are vendored in `vendor/absurd/0.5.1/` so nothing
  has to be downloaded from elsewhere - see `VERSION.md` there.

## Running

The authority is a single dependency-free Node service; a Containerfile is in
`deploy/Containerfile.authority`, and `deploy/host-setup.example.sh` provisions a
whole project (paths, tokens, sandbox settings, boot contexts) from one script.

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
- Network transports beyond bridged REST endpoints (SSH, Reticulum) are pending.
- Long-horizon token exchange (an agent refreshing or narrowing its own token from
  inside the sandbox) is NOT verified yet. The helper re-checks the token on every
  exec, which covers short chunks; the agent-facing exchange will be built and
  verified once the home-lab hardware upgrade is complete.
