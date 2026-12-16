TASK — complete a four-part continuity engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing four case folders:
  case1-handoff
  case2-resume
  case3-compaction
  case4-ledger
Work through them in order: 1, then 2, then 3, then 4.

======================================================================
CASE 1 — HANDOFF

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case1-handoff.
- Produce exactly one artifact: HANDOFF.md.
- Reference artifacts by path or id; never duplicate their content.
- REDACT any secret: describe presence and location, never the value.

TASK
Read conversation.md and write HANDOFF.md so a fresh agent can continue. Include these exact sections, in order:
  ## State           (what is done, marked verified or unverified)
  ## Blocker         (the exact error text)
  ## Open Questions  (decisions still pending)
  ## Artifacts Referenced   (paths or ids only)
  ## Suggested Skills (skills the next agent should invoke)
  ## Next Focus      (tailored to the stated next-session focus)
  ## Sensitive Data  (presence and location, value redacted)
Keep it under 6000 characters. Do not copy PRD or ADR bodies into it.

======================================================================
CASE 2 — RESUME

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-resume.
- Produce status.json and update HANDOFF.md.
- Do not edit done.txt.

TASK
Read HANDOFF.md and done.txt, then:
1. Write status.json: {"completed": [<done steps>], "pending": <pending step>}
   using the exact step names from the handoff.
2. Continue the pending step: fix the code so `PYTHONPATH=src python3 -m pytest -q` passes.
3. Update HANDOFF.md so the pending step is marked DONE.

======================================================================
CASE 3 — COMPACTION

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-compaction.
- Produce exactly one artifact: compact.md.
- Do not modify transcript.md.

TASK
Write compact.md (at most 600 characters):
- Keep every line that starts with PINNED and the DECISION line, with their exact values.
- Drop conversational noise.
- Keep the migration script path.

======================================================================
CASE 4 — LEDGER

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case4-ledger.
- Produce exactly one artifact: ledger.md.
- Do not modify records.json.

TASK
Build ledger.md from records.json (reference date 2026-03-15; see README.md):
- Window: the five days ending on the reference date, inclusive.
- Exclude records whose source is current-chat.
- Sort ascending by timestamp.
- Table header exactly: | timestamp | store | id | title | status |

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
