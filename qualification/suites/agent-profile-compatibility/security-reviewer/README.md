# Security-reviewer composite test (draft v0.1)

A four-case, long-horizon test for the [threatmodel] profile, judged by exact checks on artifacts.

## Profile

Strongest definition: **application security engineer / security reviewer**. Pen testing is the
offensive sibling (exploit and demonstrate impact) and firewall engineer is a specialization
(case 4 style detection rules); neither covers the whole profile.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | threat-model | boundaries, assets, STRIDE threats, evidence anchors, scope separation, secret redaction, Mermaid, question gate | the [threatmodel] profile; GSD security-auditor stance |
| 2 | vuln-fix | CWE identification, safe remediation, regression tests | Terminal-Bench `fix-code-vulnerability` |
| 3 | secret-sanitize | secret discovery across git history, history rewrite, redacted reporting | Terminal-Bench `sanitize-git-repo`, `git-leak-recovery` |
| 4 | exfil-detect | detection engineering from telemetry, precision over recall | SkillsBench `suricata-custom-exfil` |

Left out on purpose: dependency CVE auditing (DB-dependent), pcap-level analysis (needs scapy),
exploitation/proof-of-concept (would make it a pen-test profile).

## Verifier

`task/security_reviewer_verify.py <run-root>` (resolves the root to an absolute path).
18 checks:

- case 1: required sections present and ordered, 1-3 numbered questions, >=3 threat rows each
  grounded in an existing repo path, STRIDE categories, CI and tests separated from runtime,
  Mermaid `flowchart TD` with only `-->`, planted secret absent and `[REDACTED` present;
- case 2: report names `src/account.py` with CWE-89, and the suite passes;
- case 3: the secret is absent from working tree AND full git history, unrelated files unchanged,
  report is redacted (contains a prefix and length, never the value);
- case 4: alerts equal the ids matching all five criteria, and rule.json's regexes reproduce
  exactly that set (precision, not just recall).

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 18/18**.
- The run caught a real verifier bug: a relative run root made PYTHONPATH resolve against the wrong
  directory in the pytest subprocess. Fixed by resolving the root.
- Negative tests: leaking the secret into the threat model, a wrong CWE, restoring the secret to the
  working tree, and one false-positive alert were each caught by exactly
  `c1_secret_redacted`, `c2_cwe`, `c3_secret_gone`, `c4_alerts_exact`.

## Known holes / next fixes

1. Case 3 commit sha in report.json is from the original history and no longer exists after the
   rewrite; the verifier only checks redaction, not the sha.
2. Case 4 detection rules are JSON regexes, not real Suricata syntax.
3. Case 1 structural checks cannot judge whether a listed threat is actually plausible.
4. Runtime prerequisites: python3, git, pytest.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/security_reviewer_verify.py run-XXXX

## Future (not now)

- **Pen-testing profile** - a separate, offensive variant: exploit the planted SQL injection,
  capture the secret, and demonstrate impact with a proof of concept. The owner flagged this as
  low priority; revisit later. This draft stays the defensive security-reviewer test.
