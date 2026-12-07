# @auxilium/flue-hermes-bridge

Flue-side bridge to the Hermes long-horizon agent.

- `hermes-bridge.ts` - JSON-RPC over WebSocket client for the Hermes TUI
  gateway: mints a single-use ticket via `hermes gateway attach --json`,
  correlates requests, and manages sessions (create, submit, steer, interrupt).
- `hermes-delegate.ts` - the Flue tool `hermes_delegate`: creates a Hermes
  session and submits the task text.

## Prerequisites

- Hermes on the host, **with the gateway JSON-RPC patch** - the stock stable
  release does not expose the surface this bridge drives. The patch against
  `hermes_cli/web_server.py` is in `patches/hermes-web-server-gateway.patch`
  (257 added lines, generated from the installed tree on 2026-12-07).
- Peer dependencies: `@flue/runtime` and `valibot` are supplied by the
  consuming Flue project.
