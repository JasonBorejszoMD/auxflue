# @auxilium/flue-pi-bridge

Flue-side bridge to the Pi coding agent.

- `pi-bridge.ts` - dependency-free JSONL client for `pi --mode rpc`: spawn,
  LF-safe framing, command/response correlation, event stream, evidence log,
  `promptAndWaitSettled()`, stats, abort and orderly shutdown. Never launches a
  model server.
- `pi-delegate.ts` - the Flue tool `pi_delegate`: submits a task, waits for the
  run to settle, returns the final text and session stats.

Requires Pi on PATH (Node >= 22 for the launcher). Peer dependencies:
`@flue/runtime` and `valibot` are supplied by the consuming Flue project.
