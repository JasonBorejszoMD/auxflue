# Flue-native profile runs

The same profile disciplines driven by Flue agents (`*-profile.ts`) against a
local OpenAI-compatible model server (koboldcpp on 127.0.0.1:5001), with task
messages, host-side verifiers and reference assets.

Moved here from `Documents/Backfill/output/.flue-stage1/` on 2026-12-11 so all
test material lives inside the AuxGrade project and is versioned. The
canonical process document (including the mandatory pre-run checklist) is
`QUALIFICATION-SUITE.md` in this folder.

Run from the governed project folder (`/srv/auxilium/projects/AuxFlue/sandbox`),
never from Documents/, so skills visible through the user account cannot leak
into the model's context. One test at a time; verify only after the run exits.
