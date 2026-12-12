# @auxilium/flue-hermes-bridge

Flue-side bridge to the Hermes long-horizon agent.

- `hermes-bridge.ts` - JSON-RPC over WebSocket client for the Hermes TUI
  gateway: mints a single-use ticket via `hermes gateway attach --json`,
  correlates requests, and manages sessions (create, submit, steer, interrupt).
- `hermes-delegate.ts` - the Flue tool `hermes_delegate`: creates a Hermes
  session and submits the task text.

## Prerequisites

- **Hermes on the host, with gateway/bridging support.**
  - Tested against: Hermes Agent `v0.23.5+342.g21ae8b6` (stable, 2026-09-24).
  - That stable release does **not** expose the gateway JSON-RPC surface the
    bridge drives, so the bridge requires the patch in
    `patches/hermes-web-server-gateway.patch` (applied to
    `hermes_cli/web_server.py`; 257 added lines, generated from the installed
    tree on 2026-12-07).
  - The owner states that a specific later Hermes version starts supporting
    bridging natively. The exact version is **UNVERIFIED** - before relying on
    native support, check that `hermes gateway attach --json` exists and returns
    a ready gateway; if it does, the patch is not needed.
- Peer dependencies: `@flue/runtime` and `valibot` are supplied by the
  consuming Flue project.
