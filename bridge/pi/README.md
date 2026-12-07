# @auxilium/flue-pi-bridge

Flue-side bridge to the Pi coding agent.

- `pi-bridge.ts` - dependency-free JSONL client for `pi --mode rpc`: spawn,
  LF-safe framing, command/response correlation, event stream, evidence log,
  `promptAndWaitSettled()`, stats, abort and orderly shutdown. Never launches a
  model server.
- `pi-delegate.ts` - the Flue tool `pi_delegate`: submits a task, waits for the
  run to settle, returns the final text and session stats.

## Prerequisites

- Pi on PATH. The RPC surface this package drives has existed since long before
  1.x (the v0.15 era). Tested on Pi **1.4.0** and **1.8.0**; the installed
  reference version is 1.8.0.
- Node >= 22 for the Pi launcher.
- Peer dependencies: `@flue/runtime` and `valibot` are supplied by the
  consuming Flue project.
