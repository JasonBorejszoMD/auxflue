# Qualification suites

Vendored copies of the two model-qualification suites from AuxGrade
(https://github.com/JasonBorejszoMD/auxgrade), kept inside this repository so the
full qualification programme ships with the Flue framework:

- `suites/agent-profile-compatibility/` - eight multi-discipline profile tests.
- `suites/agent-fault-calibration/` - ten isolated epistemic calibration cases.

Copied 2026-12-16 from AuxGrade master (commit fb7c8f8), excluding caches and
generated artifacts. AuxGrade remains the evidence ledger for runs and verdicts;
this copy is for development and review inside the Flue repo.

## Running

Nothing needed to run the suites is bundled here: they use the model providers
and harnesses described in the root README (KoboldCpp and the OpenCode GO
provider), with the Flue runtime installed from `sandbox/` (`pnpm install`).
