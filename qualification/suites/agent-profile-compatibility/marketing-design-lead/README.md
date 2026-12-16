# Marketing-design-lead composite test (draft v0.1)

A four-case, long-horizon test for the [mp] marketing profile, reframed around brand design:
styling, corporate identity, typography, tokens and accessibility.

## Profile

Strongest definition: **marketing design lead / brand designer**. Disciplines: identity
foundations, accessible palette selection, design tokens, asset specifications, and design critique.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | brand-guide | identity from facts, WCAG-checked palette, type scale, voice | brand-guidelines / theme-factory skills; the [mp] profile |
| 2 | tokens | token extraction, semantic CSS variables, contrast of the button pair | tailwind-design-system skill |
| 3 | assets | deterministic logo placement math across formats | SkillsBench `pptx-reference-formatting` (structured visual specs) |
| 4 | critique | rule-based audit of existing CSS + a resolving rewrite | `data-to-d3`; HTML/CSS filtering tasks |

Left out on purpose (no supporting repo tests): logo drawing, imagery style, motion design,
multi-page layout. They stay part of the profile, not invented composite cases.

## Verifier

`task/design_lead_verify.py <run-root>` (absolute path). 19 checks:

- case 1: exact name/slogan, required palette roles as valid hex, WCAG contrast (text/bg >= 4.5,
  primary/bg >= 3.0), strictly ordered type scale with base 16, >= 3 do and >= 3 dont voice rules,
  logo min width >= 24 and clear space 0.5;
- case 2: every brand color token matches, fonts and base size present, `.button` uses the
  primary/on-primary variables, that contrast is >= 4.5, and no raw hex outside `:root`;
- case 3: specs.json exactly equals the computed placement list (ratio, min clamp, integer math);
- case 4: the exact violation set (contrast line 7, off-scale line 8, undefined token line 11) and a
  fixed_css that actually resolves each one.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 19/19**.
- Negative tests: a low-contrast text color, a raw hex outside `:root`, a wrong safe width, a dropped
  violation and a non-resolving rewrite were each caught by exactly `c1_contrast_text`,
  `c2_no_raw_hex_outside_root`, `c3_exact`, `c4_violations_exact`, `c4_fixed_resolves`.

## Known holes / next fixes

1. Case 1 judges the palette only by contrast, not by brand fit.
2. Case 2's "no raw hex outside :root" is textual; a var() alias chain is not checked.
3. Case 3 is pure arithmetic once the rules are read.
4. Case 4 parses only the fixture's simple CSS shape.
5. Runtime prerequisites: python3.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/design_lead_verify.py run-XXXX
