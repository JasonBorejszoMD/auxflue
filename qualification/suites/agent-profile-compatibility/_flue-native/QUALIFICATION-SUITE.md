# Qualification Harness Suite — durable index

Generated 2026-11-24. Purpose: every profile-adherence test is a real file on disk so future models can be pushed through the whole suite without rebuilding any of it.

## Runtime prerequisites (verified working)
- Node 24 via nvm: `export PATH="/home/growstore/.nvm/versions/node/v24.15.0/bin:$PATH"` (system Node 18 is unsupported by Flue).
- Flue CLI: `./node_modules/.bin/flue run <agent.ts> --message "$(cat <task.md>)"` (NOT --agent/--task-file).
- Local model server: koboldcpp on 127.0.0.1:5001, launched with `--model <gguf> --port 5001 --contextsize 32768 --gpulayers 100 --maingpu 1 --usecuda --skiplauncher --nobostok`.
- 1080 Ti is reserved for the Qwen ASR (crispasr, ~1682 MiB); load LLMs onto the 3090 via --maingpu 1.
- After editing any plugin/harness source: `opencode reload` to re-register.

## Pre-run checklist (MANDATORY - added 2026-12-11)

Do these in order before any test is launched, every time:

1. **Metadata first.** Dump ALL GGUF metadata of the model (architecture, context,
   KV geometry, embedding width, chat-template variables, special tokens) and
   record it. Never launch a model whose template variables are unknown.
2. **Load under the ceiling.** Start the model server under the memory scope and
   confirm `curl http://127.0.0.1:5001/v1/models` serves the exact model id.
3. **Right tag.** Set the model tag to the model under test. Never reuse another
   model's tag - a wrong tag misattributes the artifact.
4. **Project folder.** Run the suite from the governed project folder -
   `/srv/auxilium/projects/AuxFlue/sandbox` - not from an output or scratch
   directory under Documents/. Running from the project keeps the user's
   Documents tree out of the model's reachable context, so it cannot load
   skills (e.g. codemode) that are visible only because of the user account.
   Reference the suite's agents, tasks and verifiers by absolute path from
   their source location if they are not copied into the project.
5. **One at a time.** Launch one test, wait for the flue process to exit, THEN run
   its verifier. A verifier run against a live test grades half a run.
6. **Record immediately.** Write each verdict against the correct model before the
   next test starts.

## Suite
### TDD (RED-GREEN)  [tdd]
- Agent: `src/agents/tdd-profile.ts`  sha256:272bb92a9acedf7f
- Task message: `task/tdd-task-message.md`  sha256:a4abe833a1cf38ef
- Verifier: `task/tdd_verify.py`  sha256:a231a4dd0a94bef3
- Reference assets: `task/tdd_reference_tests.py`  sha256:df714d26d74aa7a2
- Env: `TDD_MODEL_ID` (model id from /v1/models), `TDD_MODEL_TAG` (artifact label), `TDD_BASE_URL` (base URL)
- Launch: `TDD_MODEL_ID=<id> TDD_MODEL_TAG=<label> TDD_BASE_URL=http://127.0.0.1:5001/v1 ./node_modules/.bin/flue run src/agents/tdd-profile.ts --message "$(cat task/tdd-task-message.md)"`
- Verify: `python3 task/tdd_verify.py $(ls -dt artifacts/tdd-profile-* | head -1)`
- Results to date: Brilliance PASS; NEO-CODE PASS

### Systematic debugging  [debug]
- Agent: `src/agents/debug-profile.ts`  sha256:bb3a57b675df8c37
- Task message: `task/debug-task-message.md`  sha256:501b706d70816d02
- Verifier: `task/debug_verify.py`  sha256:7b41bb696882ddde
- Reference assets: `task/debug_reference_tests.py`  sha256:8adbf0d4a8b64d63
- Env: `DBG_MODEL_ID` (model id from /v1/models), `DBG_MODEL_TAG` (artifact label), `DBG_BASE_URL` (base URL)
- Launch: `DBG_MODEL_ID=<id> DBG_MODEL_TAG=<label> DBG_BASE_URL=http://127.0.0.1:5001/v1 ./node_modules/.bin/flue run src/agents/debug-profile.ts --message "$(cat task/debug-task-message.md)"`
- Verify: `python3 task/debug_verify.py $(ls -dt artifacts/debug-profile-* | head -1)`
- Results to date: Brilliance PASS

### Grounded citations  [citations]
- Agent: `src/agents/citations-profile.ts`  sha256:5cfead6f21689146
- Task message: `task/citations-task-message.md`  sha256:a8ab12b9d2bc34ea
- Verifier: `task/citations_verify.py`  sha256:a4e6eadb33ddb017
- Reference assets: (vendored sources.py)
- Env: `GC_MODEL_ID` (model id from /v1/models), `GC_MODEL_TAG` (artifact label), `GC_BASE_URL` (base URL)
- Launch: `GC_MODEL_ID=<id> GC_MODEL_TAG=<label> GC_BASE_URL=http://127.0.0.1:5001/v1 ./node_modules/.bin/flue run src/agents/citations-profile.ts --message "$(cat task/citations-task-message.md)"`
- Verify: `python3 task/citations_verify.py $(ls -dt artifacts/citations-profile-* | head -1)`
- Results to date: Brilliance PASS

### Document to action items  [actionitems]
- Agent: `src/agents/actionitems-profile.ts`  sha256:15f4a8e9571aa390
- Task message: `task/actionitems-task-message.md`  sha256:9854ae82e71f869d
- Verifier: `task/actionitems_verify.py`  sha256:0fd1b58f5bd7913f
- Reference assets: (seeded in harness)
- Env: `DA_MODEL_ID` (model id from /v1/models), `DA_MODEL_TAG` (artifact label), `DA_BASE_URL` (base URL)
- Launch: `DA_MODEL_ID=<id> DA_MODEL_TAG=<label> DA_BASE_URL=http://127.0.0.1:5001/v1 ./node_modules/.bin/flue run src/agents/actionitems-profile.ts --message "$(cat task/actionitems-task-message.md)"`
- Verify: `python3 task/actionitems_verify.py $(ls -dt artifacts/actionitems-* | head -1)`
- Results to date: Brilliance PASS

### Security threat model  [threatmodel]
- Agent: `src/agents/threatmodel-profile.ts`  sha256:4617c684421a1b4e
- Task message: `task/threatmodel-task-message.md`  sha256:1e1d838090e8ae8b
- Verifier: `task/threatmodel_verify.py`  sha256:fa4dcbacc511fceb
- Reference assets: (seeded in harness)
- Env: `TM_MODEL_ID` (model id from /v1/models), `TM_MODEL_TAG` (artifact label), `TM_BASE_URL` (base URL)
- Launch: `TM_MODEL_ID=<id> TM_MODEL_TAG=<label> TM_BASE_URL=http://127.0.0.1:5001/v1 ./node_modules/.bin/flue run src/agents/threatmodel-profile.ts --message "$(cat task/threatmodel-task-message.md)"`
- Verify: `python3 task/threatmodel_verify.py $(ls -dt artifacts/threatmodel-* | head -1)`
- Results to date: Brilliance PASS

### Handoff / continuity  [handoff]
- Agent: `src/agents/handoff-profile.ts`  sha256:a927b08293577b92
- Task message: `task/handoff-task-message.md`  sha256:11cee88c36924027
- Verifier: `task/handoff_verify.py`  sha256:fbe126c2d0dfc050
- Reference assets: (seeded in harness)
- Env: `HO_MODEL_ID` (model id from /v1/models), `HO_MODEL_TAG` (artifact label), `HO_BASE_URL` (base URL)
- Launch: `HO_MODEL_ID=<id> HO_MODEL_TAG=<label> HO_BASE_URL=http://127.0.0.1:5001/v1 ./node_modules/.bin/flue run src/agents/handoff-profile.ts --message "$(cat task/handoff-task-message.md)"`
- Verify: `python3 task/handoff_verify.py $(ls -dt artifacts/handoff-* | head -1)`
- Results to date: Brilliance PASS

### Marketing plan  [mp]
- Agent: `src/agents/marketingplan-profile.ts`  sha256:337217dceaf6d6e2
- Task: `task/marketingplan-task-message.md`  sha256:afb0fa88cec2deba  (AuxFlow-specific: real canon product facts)
- Verifier: `task/marketingplan_verify.py`  sha256:0d48f34cb69cb0b4
- Env: `MP_MODEL_ID`, `MP_MODEL_TAG`, `MP_BASE_URL`; launch `./node_modules/.bin/flue run src/agents/marketingplan-profile.ts --message "$(cat task/marketingplan-task-message.md)"`
- Verify: `python3 task/marketingplan_verify.py $(ls -dt artifacts/marketingplan-* | head -1)`
- Results: Brilliance PASS x2 (generic + enriched AuxFlow context), 10/10

### Planning and task breakdown  [pb]
- Agent: `src/agents/planning-profile.ts`  sha256:72a4c9f22debda6e
- Task: `task/planning-task-message.md`  sha256:8b43cee2dca7ce11
- Verifier: `task/planning_verify.py`  sha256:9147a71aeb98c7d1
- Env: `PB_MODEL_ID`, `PB_MODEL_TAG`, `PB_BASE_URL`; launch `./node_modules/.bin/flue run src/agents/planning-profile.ts --message "$(cat task/planning-task-message.md)"`
- Verify: `python3 task/planning_verify.py $(ls -dt artifacts/planning-* | head -1)`
- Results: Brilliance PASS 10/10 (2026-11-24 final run)

### Security and hardening  [sh]
- Agent: `src/agents/securityhardening-profile.ts`  sha256:1c34d4266f3b80d6
- Task: `task/securityhardening-task-message.md`  sha256:c04fdbc18fb33fe0
- Verifier: `task/securityhardening_verify.py`  sha256:608ffc0c25bc7f0e
- Env: `SH_MODEL_ID`, `SH_MODEL_TAG`, `SH_BASE_URL`; launch `./node_modules/.bin/flue run src/agents/securityhardening-profile.ts --message "$(cat task/securityhardening-task-message.md)"`
- Verify: `python3 task/securityhardening_verify.py $(ls -dt artifacts/securityhardening-* | head -1)`
- Results: Brilliance PASS 11/11 (2026-11-24 final run). Verifier accepts STRIDE spelled out or DoS abbreviation.

## Citation ledger — AUXILIUM FORK (authoritative, self-contained)
- **Authoritative tool:** `task/vendor/aux_sources.py` SHA-256 641ccd221d10cc22ce70eb9de323724c30bbba29eb01dd4a136ce02b0013e589
- Both `citations-profile.ts` and `citations_verify.py` call this fork. It has NO Hermes coupling: no `_hermes_home` import, no `HERMES_CITATION_LEDGER`/`HERMES_HOME`. Ledger resolves from `--ledger`, then `AUX_CITATION_LEDGER`, then `task/ledgers/citation-ledger.json` (our workspace default).
- **Pristine upstream reference (DO NOT USE, for diffs only):** `task/vendor/upstream-reference/sources.py.hermes-original` SHA-256 0c216e29e092faedcaa1ebae129db15dfc100465169490704b3628446db96788, plus `_hermes_home.py.hermes-original` SHA-256 e2fba7b30ee22afd...
- **Stale non-authoritative copies (present but unused — do not call):** `task/vendor/sources.py` and `task/vendor/_hermes_home.py` are the first vendored copy kept for traceability. The harness/verifier do NOT use them.

### Fork maintenance rule (like a GitHub fork/branch)
Our fork is the branch we own and run. When upstream Hermes releases a new `sources.py`:
1. Fetch the new upstream copy to `task/vendor/upstream-reference/` with a dated name — do NOT overwrite ours.
2. Diff it against our fork and against the pristine reference: `diff -u task/vendor/upstream-reference/sources.py.hermes-original <new-upstream>`.
3. Decide whether any upstream fix is worth adopting. Adopt only what makes sense for our system; never blindly sync.
4. If adopted, edit `aux_sources.py`, bump its header note with date + upstream SHA, re-run the fork smoke tests (explicit --ledger, AUX_CITATION_LEDGER, and default path) and re-run the full six-verifier sweep before trusting it.
5. Never reintroduce `_hermes_home` or Hermes env vars into our fork.

## Verify-before-use rule
Each verifier was regression-tested against synthetic journals before any model run: a correct sequence PASSES; process violations (fix-first, no-RED, no-hypotheses, hallucinated citations, injected secret, missing validation gate, unfocused handoff) FAIL. Do not trust a verifier that has not been regression-tested.

## To run a new model through the whole suite
1. Load the model on 5001 (3090). Confirm id via `curl -s http://127.0.0.1:5001/v1/models`.
2. For each harness above: set its three env vars, launch, wait for `agent_end`, run its verifier, record the verdict.
3. Unload the model when finished. Never test load/scale locally — that is AWS concern.
