"""Makes the font and the fog small enough for a slow connection. Run after build-assets.cjs:

    uvx --with 'fonttools[woff]' --with pillow python tools/shrink-assets.py /path/to/InterVariable.woff2

Font: Latin letters and the weights 400 to 600, 344 KB becomes 44 KB.
Fog: one flat colour with a small transparency mask, because fog has no fine detail.
"""
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image

OUT = pathlib.Path(__file__).parent.parent / "web/assets"
FOG = {"fog-thin": (0x9F, 0xB6, 0xBD), "fog-thick": (0x6E, 0x85, 0x8D), "fog-loading": (0x6E, 0x85, 0x8D)}
SYMBOLS = "\u2010\u2011\u2012\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u2030\u2032\u2033\u20ac\u2122\u2190\u2192\u2212\u2248\u2264\u2265"

font = TTFont(sys.argv[1])
options = subset.Options()
options.layout_features = ["kern", "mark", "mkmk", "ccmp", "locl", "calt", "liga", "tnum", "rlig"]
options.name_IDs = ["*"]
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=[*range(0x20, 0x7F), *range(0xA0, 0x180), *map(ord, SYMBOLS)])
subsetter.subset(font)
font = instantiateVariableFont(font, {"wght": (400, 400, 600)})
font.flavor = "woff2"
font.save(OUT / "font/Inter.woff2")

for name, colour in FOG.items():
    path = OUT / f"background/{name}.webp"
    mask = Image.open(path).convert("RGBA").getchannel("A")
    if mask.width > 240:
        mask = mask.resize((240, round(240 * mask.height / mask.width)), Image.LANCZOS)
        Image.merge("RGBA", [Image.new("L", mask.size, c) for c in colour] + [mask]).save(path, quality=80, alpha_quality=95, method=6, exact=True)
