#!/usr/bin/env python3
"""Host-side verifier for the four-case marketing-design-lead composite."""
import json, pathlib, re, sys

RUN = pathlib.Path(sys.argv[1]).resolve()
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def lum(hex_color):
    h = hex_color.lstrip("#")
    vals = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    vals = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in vals]
    return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2]


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


# ---------------- CASE 1: brand guide ----------------
c1 = WS / "case1-brand-guide"
facts = json.loads((ENV / "case1-brand-guide/fact_sheet.json").read_text())
bp = c1 / "brand.json"
checks["c1_exists"] = bp.is_file()
for k in ("c1_name_slogan", "c1_palette_valid", "c1_contrast_text", "c1_contrast_primary",
          "c1_type_scale", "c1_voice", "c1_logo_rules"):
    checks[k] = False
if checks["c1_exists"]:
    d = json.loads(bp.read_text())
    checks["c1_name_slogan"] = d.get("name") == facts["name"] and d.get("slogan") == facts["slogan"]
    pal = d.get("palette", {})
    roles = {"bg", "text", "primary", "accent", "surface"}
    checks["c1_palette_valid"] = roles <= set(pal) and all(HEX.match(str(v)) for v in pal.values())
    if checks["c1_palette_valid"]:
        checks["c1_contrast_text"] = contrast(pal["text"], pal["bg"]) >= 4.5
        checks["c1_contrast_primary"] = contrast(pal["primary"], pal["bg"]) >= 3.0
    ts = d.get("type_scale", {})
    try:
        checks["c1_type_scale"] = ts["h1_px"] > ts["h2_px"] > ts["base_px"] > ts["small_px"] and ts["base_px"] == 16
    except KeyError:
        pass
    voice = d.get("voice", {})
    checks["c1_voice"] = len(voice.get("do", [])) >= 3 and len(voice.get("dont", [])) >= 3
    logo = d.get("logo", {})
    checks["c1_logo_rules"] = int(logo.get("min_width_px", 0)) >= 24 and logo.get("clear_space_ratio") == 0.5

# ---------------- CASE 2: tokens ----------------
c2 = WS / "case2-tokens"
brand = json.loads((ENV / "case2-tokens/brand.json").read_text())
tok = c2 / "tokens.css"
checks["c2_exists"] = tok.is_file()
for k in ("c2_colors", "c2_fonts", "c2_button_vars", "c2_button_contrast", "c2_no_raw_hex_outside_root"):
    checks[k] = False
if checks["c2_exists"]:
    css = tok.read_text()
    root = re.search(r":root\s*\{(.*?)\}", css, re.S)
    body = root.group(1) if root else ""
    defined = dict(re.findall(r"--([\w-]+)\s*:\s*([^;]+);", body))
    colors = {k: v for k, v in brand["color"].items()}
    defined_norm = {k.replace("_", "-"): v for k, v in defined.items()}
    checks["c2_colors"] = all(defined_norm.get(f"color-{role}".replace("_", "-"), "").strip().lower() == val.lower() for role, val in colors.items())
    checks["c2_fonts"] = ("Inter" in defined.get("font-sans", "") and "JetBrains Mono" in defined.get("font-mono", "")
                          and defined.get("font-base", "").strip() == f"{brand['font']['base_px']}px")
    button = re.search(r"\.button\s*\{(.*?)\}", css, re.S)
    if button:
        bb = button.group(1)
        checks["c2_button_vars"] = "var(--color-primary)" in bb and ("var(--color-on-primary)" in bb or "var(--color-on_primary)" in bb)
    checks["c2_button_contrast"] = contrast(colors["primary"], colors["on_primary"]) >= 4.5
    outside = css.replace(root.group(0), "") if root else css
    checks["c2_no_raw_hex_outside_root"] = re.search(r"#[0-9a-fA-F]{6}", outside) is None

# ---------------- CASE 3: assets ----------------
c3 = WS / "case3-assets"
formats = json.loads((ENV / "case3-assets/formats.json").read_text())
rules = json.loads((ENV / "case3-assets/rules.json").read_text())
expected = []
for f in formats:
    w, h = f["width"], f["height"]
    lw = max(rules["min_logo_width_px"], round(rules["logo_width_ratio_of_canvas"] * w))
    lh = round(lw / rules["logo_aspect_ratio"])
    cs = lh // 2
    expected.append({"name": f["name"], "canvas": [w, h], "logo_width_px": lw,
                     "logo_height_px": lh, "clear_space_px": cs, "safe_width_px": w - 2 * cs})
sp = c3 / "specs.json"
checks["c3_exists"] = sp.is_file()
checks["c3_exact"] = sp.is_file() and json.loads(sp.read_text()) == expected
detail["c3_expected"] = expected

# ---------------- CASE 4: critique ----------------
c4 = WS / "case4-critique"
cbrand = json.loads((ENV / "case4-critique/brand.json").read_text())
EXPECTED_V = [
    {"line": 7, "rule": "contrast", "severity": "high"},
    {"line": 8, "rule": "font-scale", "severity": "medium"},
    {"line": 11, "rule": "undefined-token", "severity": "high"},
]
cp = c4 / "critique.json"
checks["c4_exists"] = cp.is_file()
checks["c4_violations_exact"] = False
checks["c4_fixed_resolves"] = False
if checks["c4_exists"]:
    d = json.loads(cp.read_text())
    got = sorted(d.get("violations", []), key=lambda x: (x.get("line", 0), x.get("rule", "")))
    checks["c4_violations_exact"] = got == EXPECTED_V
    fixed = d.get("fixed_css", "")
    cta = re.search(r"\.cta\s*\{(.*?)\}", fixed, re.S)
    ok = bool(cta)
    if cta:
        block = cta.group(1)
        color = re.search(r"color\s*:\s*(#[0-9a-fA-F]{6})", block)
        size = re.search(r"font-size\s*:\s*(\d+)px", block)
        ok = (color and contrast(color.group(1), cbrand["color"]["primary"]) >= 4.5
              and size and int(size.group(1)) in cbrand["font"]["scale_px"])
    ok = ok and "var(--color-muted)" not in fixed
    checks["c4_fixed_resolves"] = bool(ok)

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "design_lead_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
