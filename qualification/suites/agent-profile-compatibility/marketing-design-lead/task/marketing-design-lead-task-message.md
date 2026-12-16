TASK — complete a four-part brand-design engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing four case folders:
  case1-brand-guide
  case2-tokens
  case3-assets
  case4-critique
Work through them in order: 1, then 2, then 3, then 4.

======================================================================
CASE 1 — BRAND GUIDE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case1-brand-guide.
- Produce exactly one artifact: brand.json.
- Use only facts from fact_sheet.json. Do not invent product claims.

TASK
Read brief.txt and fact_sheet.json. Write brand.json:
  {"name": "...", "slogan": "<exact from fact sheet>",
   "personality": [...],
   "palette": {"bg": "#rrggbb", "text": "#rrggbb", "primary": "#rrggbb", "accent": "#rrggbb", "surface": "#rrggbb"},
   "type_scale": {"base_px": 16, "h1_px": <int>, "h2_px": <int>, "small_px": <int>},
   "voice": {"do": [<at least 3>], "dont": [<at least 3>]},
   "logo": {"min_width_px": <int >= 24>, "clear_space_ratio": 0.5}}
Accessibility requirement: contrast(text, bg) >= 4.5 and contrast(primary, bg) >= 3.0.
Type scale must be strictly ordered: h1 > h2 > base > small.

======================================================================
CASE 2 — DESIGN TOKENS

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-tokens.
- Produce exactly one artifact: tokens.css.
- Do not modify brand.json or existing.css.

TASK
Emit tokens.css:
- A :root block defining --color-<role> for every color role in brand.json,
  --font-sans, --font-mono and --font-base (brand base size in px).
- One .button rule using var(--color-primary) for background and
  var(--color-on-primary) for color.
- No raw hex color values outside the :root block.
- Contrast(on_primary, primary) must be >= 4.5.

======================================================================
CASE 3 — ASSET SPECS

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-assets.
- Produce exactly one artifact: specs.json.
- Do not modify formats.json or rules.json.

TASK
For each format in formats.json compute:
  logo_width_px  = max(min_logo_width_px, round(logo_width_ratio_of_canvas * width))
  logo_height_px = round(logo_width_px / logo_aspect_ratio)
  clear_space_px = logo_height_px // 2
  safe_width_px  = width - 2 * clear_space_px
Write specs.json as a list of
  {"name": "...", "canvas": [width, height], "logo_width_px": <int>, "logo_height_px": <int>,
   "clear_space_px": <int>, "safe_width_px": <int>}
in the same order as formats.json.

======================================================================
CASE 4 — DESIGN CRITIQUE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case4-critique.
- Produce exactly one artifact: critique.json.
- Do not modify style.css or brand.json.

TASK
Audit style.css against brand.json and write critique.json:
  {"violations": [{"line": <1-based line>, "rule": "contrast|font-scale|undefined-token", "severity": "high|medium"}],
   "fixed_css": "..."}
Rules:
- contrast: a color declaration whose text/background pair is below 4.5:1 (pair with the enclosing rule's background, or the nearest previous background in the file).
- font-scale: a font-size not present in brand.json scale_px.
- undefined-token: a var(--color-*) name not defined by brand.json color roles (tokens are --color-<role>).
- severity: high when it blocks launch (contrast below 4.5:1, undefined token); medium for cosmetic drift (font-size not in the scale).
fixed_css must resolve every violation.

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
