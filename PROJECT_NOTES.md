# PROJECT_NOTES — AuxFlue

Inbox and structure notes for the Flue project. Not authority. Rule: AuxMemory #1256.

## Structure

- `sandbox/` — the current Flue setup: bwrap sandbox adapter, KoboldCpp provider,
  composite agent. This is the harness that creates sandboxes and spawns Pi/Hermes
  sessions inside them.
- `bridge/` — reserved: the Pi RPC bridge (`pi-bridge.ts` / `pi-delegate.ts`) built in
  the flue-harness repo; move here when the Flue product folders are consolidated.

## Provenance

Extracted 2026-12-07 from the mixed `.flue-stage1` folder
(`/home/growstore/Documents/Backfill/output/.flue-stage1`), which was named for the
sidecar-era test lane and had accumulated unrelated Flue work. The old lane stays as
an archive; this is the current material.

## Open items

- [ ] Decide whether sandbox/ gets its own git repo or joins a shared Flue repo.
- [ ] Move the Pi RPC bridge into bridge/ when the flue-harness repo is consolidated.
