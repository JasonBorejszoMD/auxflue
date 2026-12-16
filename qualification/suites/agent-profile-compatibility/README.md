# Agent Profile Compatibility Test Suite

Multi-discipline profile drafts that test whether a model adheres to a named
professional discipline: TDD, systematic debugging, editorial work, document
analysis, security review, continuity engineering, GTM strategy, marketing design.

## Layout

Each profile is a self-contained test:

    <profile>/
      task/         task message and host-side verifier
      environment/  client-visible fixtures (copied into the run workspace)
      host/         host-only files, when present

The verifier is host-side and is never copied into the client workspace.

## Running

1. Prepare a fresh run workspace from the profile's `environment/`.
2. Start a fresh session and paste the profile's task message as the first prompt.
3. Score the run with the profile's verifier from `task/`.

## Provenance

Moved from `SATOR/qualification-drafts/` on 2026-12-07. All eight profiles PASS
with Qwen3.8-27B-Turbo-Brilliance-NEO (architect memory
`session-state-20261207-pibridge-qualification`). Verifier bugs found and fixed
during qualification: stale `__pycache__` in bisect replay; redaction marker
requiring literal brackets; color-role underscore/hyphen inconsistency;
Base64 padding ambiguity; unspecified severity policy.

## Fixture repositories

Two fixtures ship with their git directory renamed to `dot-git` so the fixture
history is versioned as plain files:

- `composite-debugging/environment/case5-bisect/repo` (the bisect case needs real history)
- `security-reviewer/environment/case3-secret-sanitize/repo`

Restore before running: `mv repo/dot-git repo/.git`. Commit hashes are preserved
exactly, which matters because bisect answers are checked by hash.
