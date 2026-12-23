# /// script
# dependencies = ["fonttools==4.69.1", "brotli==1.2.1"]
# ///
"""Refresh the committed WOFF2 subsets with uv run helpers/subset-fonts.py."""
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ASSETS = Path(__file__).resolve().parents[1] / "src/assets"
FONTS = ASSETS / "fonts"
LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD"
FAMILIES = {"duo": "Duo", "quattro": "Quattro", "cascadia": "CascadiaCode"}


def make_subset(source):
    font = TTFont(source, recalcTimestamp=False)
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs += [13, 14]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=subset.parse_unicodes(LATIN))
    subsetter.subset(font)

    # Give modified fonts distinct family and PostScript names.
    family = source.parent.name
    style = "italic" if "Italic" in source.stem else "normal"
    weight = 700 if "Bold" in source.stem else 400
    name = {"duo": "Text", "quattro": "Display", "cascadia": "Mono"}[family]
    base = f"CM Latin {name}"
    variant = font["name"].getDebugName(2)
    full = f"{base} {variant}"
    for record in font["name"].names:
        if record.nameID in (1, 3, 4, 6):
            record.string = {1: base, 3: full, 4: full, 6: full.replace(" ", "")}[record.nameID]

    filename = f"{name.lower()}-{weight}-{style}.woff2"
    font.save(FONTS / "latin" / filename)
    return {
        "family": FAMILIES[family],
        "style": style,
        "weight": weight,
        "src": source.relative_to(FONTS).as_posix(),
        "subset": f"latin/{filename}",
    }


(FONTS / "latin").mkdir(exist_ok=True)
faces = [make_subset(p) for family in FAMILIES for p in sorted((FONTS / family).glob("*.woff2"))]
(ASSETS / "css/fonts.json").write_text(json.dumps({"latinRange": LATIN, "faces": faces}, indent=2) + "\n")
