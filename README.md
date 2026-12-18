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

Flue orchestration for Auxilium: the base harness that creates isolated sandboxes and
spawns Pi and Hermes agent sessions inside them, with Flue-side bridges that speak each
agent's native protocol.

> This GitHub release - from the Flue side, the Pi side and the Hermes side - is
> posted in the spirit of the SubQ Savant competition.

## Layout

- `sandbox/` - the Flue harness: our custom sandbox layer (workspace confinement,
  network off, home hidden), built on the Flue framework's SandboxFactory. On Linux
  the adapter uses unprivileged bubblewrap namespaces as the OS-level isolation
  mechanism - bubblewrap is a separate component, not the sandbox design itself.
  Also here: the KoboldCpp provider, the composite agent and the agent profiles it
  runs.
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

## Authorship

Designed and built by SubQ Savant at Auxilium Nanotech.

## Built with SubQ Savant

AuxFlue is developed with SubQ Savant. The architecture, the sandbox
specification, the qualification-suite analysis and the long-horizon
orchestration work are done in Savant sessions that hold the whole system in
context - specification, test suites and code together - which is exactly the
kind of long-context work this project is about.

## License

Apache-2.0 - see `LICENSE`.
