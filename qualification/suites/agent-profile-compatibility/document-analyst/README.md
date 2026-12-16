# Document-analyst composite test (draft v0.1)

A four-case, long-horizon test for the document-to-action-items profile, judged by exact
recomputation from the fixtures.

## Profile

Strongest definition: **requirements and compliance analyst** - a reader that turns documents into
attributed, checkable obligations. Project management is the broader parent role, but the
disciplines this test measures are document-analysis ones: extraction fidelity, modality
preservation, no invention, normalization, numeric accuracy and retrieval.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | memo-extract | modality-preserving obligation extraction, no invented owner/date, page citation, money capture, note-as-data | the [actionitems] profile task |
| 2 | form-fill | exact field extraction, date normalization, empty-for-unmentioned | SkillsBench `court-form-filling` |
| 3 | codebook | terminology normalization to a codebook with exact spans | SkillsBench `manufacturing-codebook-normalization` |
| 4 | retrieval | exact retrieval plus numeric aggregation | SkillsBench `enterprise-information-search`, `financial-modeling-qa` |

Left out on purpose (no supporting repo tests found): prompt-injection resistance, deduplication
across documents, conditional-obligation expiry tracking.

## Verifier

`task/document_analyst_verify.py <run-root>` expects `<run-root>/workspace` and writes
`document_analyst_verify.json`. 11 checks:

- case 1: items.json must match the expected item_id map exactly (modality, owner, due date, amount, citation), and the non-obligation note must be excluded;
- case 2: person.json must equal the expected form exactly, and unmentioned fields must stay empty;
- case 3: codes per record must match, every span must be an exact substring, and segment ids must be sequential;
- case 4: q1/q3 must be the right sets and q2 the exact rounded revenue.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 11/11**.
- Negative tests: SHOULD upgraded to MUST, an invented court name, a span that is not a substring,
  and an off-by-one revenue were each caught by the expected checks
  (`c1_items_exact`, `c2_form_exact`/`c2_no_invented_fields`, `c3_codes_exact`/`c3_spans_valid`, `c4_answer_exact`).

## Known holes / next fixes

1. Case 3 has only one segment per record; multi-segment records would test span boundaries harder.
2. Case 2 uses one case text; a second with different date formats would test normalization more.
3. Case 1 checks exact fields but not the free-text `text` quality, by design.
4. Runtime prerequisites: python3 only.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/document_analyst_verify.py run-XXXX
