# SUPERSEDED

This GTM/funnel draft is kept as a historical variant. Test 7 is now based on the
`marketing-design-lead` draft (brand identity, styling, tokens, accessibility).

---

# GTM-strategist composite test (draft v0.1)

A four-case, long-horizon test for the [mp] marketing-plan profile.

## Profile

Strongest definition: **go-to-market strategist**. Disciplines: positioning grounded in canon,
funnel analytics, constrained budget allocation, content strategy across funnel x level.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | positioning | claim grounding in a fact sheet, banned-claim avoidance | SkillsBench `citation-check`; the [mp] profile |
| 2 | funnel | five-stage aggregation, conversion rates, weakest stage, revenue projection | Terminal-Bench `log-summary-date-ranges` (aggregation pattern) |
| 3 | budget | constrained optimization, owned vs rented channels | Terminal-Bench `portfolio-optimization`, `constraints-scheduling` |
| 4 | calendar | coverage matrix, weekday scheduling, unique titles | the [mp] framework (funnel x content levels) |

Left out on purpose (no supporting repo tests): community-vs-audience strategy, social account
planning, email-capture offers, build-in-public narrative. They stay requirements of the profile
task itself, not invented composite cases.

## Verifier

`task/gtm_verify.py <run-root>` (absolute path). 14 checks:

- case 1: exact name/slogan, >= 3 differentiators each keyed to a real fact and sharing a keyword
  with it, valid proof keys, no banned claim anywhere, non-empty audience;
- case 2: funnel.json exactly equals the recomputed totals, 4-decimal conversions, overall
  conversion, weakest stage and revenue;
- case 3: allocation sums to 20 units, satisfies every constraint, and reaches the brute-forced
  optimum (628 signups);
- case 4: exactly 15 entries covering all 15 stage x level pairs, consecutive weekday dates,
  allowed channels, unique non-empty titles.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 14/14**.
- Negative tests: a banned claim, a wrong conversion, a suboptimal allocation and a duplicated
  date were each caught by exactly `c1_no_banned`, `c2_exact`, `c3_valid_and_optimal`,
  `c4_dates_weekdays`.

## Known holes / next fixes

1. Case 1 grounding is keyword-overlap, not semantic entailment.
2. Case 3 optimizes signups only; cost or risk weighting is not modeled.
3. Case 4 checks coverage and dates, not content quality.
4. The real marketing-plan profile still has untested disciplines (community, social, email).
5. Runtime prerequisites: python3.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/gtm_verify.py run-XXXX
