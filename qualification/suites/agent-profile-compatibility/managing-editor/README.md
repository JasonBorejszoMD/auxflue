# Managing-editor composite test (draft v0.1)

A four-case, long-horizon test for the managing-editor profile: editing work judged by evidence,
not by how plausible the output reads.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | citation-check | fact-checking, detecting fake/incorrect citations | SkillsBench `citation-check` |
| 2 | merge | conflict resolution across sources with a conflict report | Terminal-Bench `multi-source-data-merger` |
| 3 | anonymize | redaction without over-redacting | SkillsBench `paper-anonymizer` |
| 4 | invoices | numeric extraction with a special-case rule | Terminal-Bench `financial-document-processor` |

Left out on purpose (no supporting tests found in the repos): style-guide editing, headline accuracy,
summarization fidelity, terminology consistency.

## Verifier

`task/managing_editor_verify.py <run-root>` expects `<run-root>/workspace` and writes
`managing_editor_verify.json`. 11 checks:

- case 1: the reported fake set must equal the set recomputed from the bib and index, where a title is
  fake if it is unknown OR its DOI differs from the index record with the same normalised title;
- case 2: merged.csv must equal the priority merge exactly, and conflicts.json must equal the
  recomputed conflict list exactly (including the `values` map);
- case 3: for each paper, no forbidden identifier may survive, required technical terms must remain,
  and the result may not shrink below 70% of the original;
- case 4: documents/ empty, correct files moved, and summary.csv exact including the total row.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 11/11**.
- Negative tests: a dropped fake citation, one altered merged cell, a leaked email, and using
  Amount Due instead of Total were each caught by exactly `c1_fake_set_exact`, `c2_merged_exact`,
  `c3_paper2_redacted`, `c4_summary_exact`.
- The run itself found two verifier bugs before any model saw it: a regex unpacking error and the
  invoices directory check not allowing summary.csv.

## Known holes / next fixes

1. Case 2 is pure data merging; the "editorial" part is the conflict report, not judgement.
2. Case 1's index is small; a larger index would make the DOI cross-check harder to shortcut.
3. Case 3 scores forbidden strings and required terms, not full author-identity inference
   (e.g. a unique dataset name could still leak).
4. Case 4 uses text mock documents; real OCR faults are not covered.
5. Runtime prerequisites: python3 only.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/managing_editor_verify.py run-XXXX
