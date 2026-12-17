"""Build every logo asset of the app from the geometry in mark.py.

    python3 scripts/brand/build.py

Writes:
  assets/images/icon.png                      app icon (Android legacy, web, store)
  assets/images/android-icon-{background,foreground,monochrome}.png
  assets/images/favicon.png
  assets/images/splash-icon{,-dark}.png       native splash: the seed only
  assets/images/intro/                        vine, leaf and glow images for the launch intro
  assets/images/logo.svg                      master logo on its green tile
  assets/expo.icon/                           iOS Icon Composer icon (layers + icon.json)
  src/features/intro/geometry.ts              shapes for the animated launch intro

Needs Python 3 with Pillow, and Google Chrome (used headless to turn SVG into PNG).
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mark import Mark, pt  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
IMG = os.path.join(ROOT, "assets", "images")
ICON_DIR = os.path.join(ROOT, "assets", "expo.icon")
TS_OUT = os.path.join(ROOT, "src", "features", "intro", "geometry.ts")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP = tempfile.mkdtemp(prefix="botany-brand-")

# Colours. The tile is the app's green; the mark uses the app's paper cream,
# a fresh leaf green and the warm amber of the theme.
ON_GREEN = dict(stem="#F7F3EC", leaf="#A9CE84", leaf_hi="#D3E9AE", nucleus="#E9B562")
ON_PAPER = dict(stem="#3F6B3A", leaf="#3F6B3A", leaf_hi="#6E9A5C", nucleus="#B97A1F")
ON_NIGHT = dict(stem="#EDE6DA", leaf="#8DB673", leaf_hi="#B5D69B", nucleus="#E6B565")
WHITE = dict(stem="#FFFFFF", leaf="#FFFFFF", leaf_hi=None, nucleus="#FFFFFF")
TILE_BASE = "#3A6539"  # middle of the tile gradient; Icon Composer builds its gradient from it

DEFS = """<defs>
  <linearGradient id="bg" x1="0.1" y1="0" x2="0.9" y2="1">
    <stop offset="0" stop-color="#5F8E50"/>
    <stop offset="0.5" stop-color="#3A6539"/>
    <stop offset="1" stop-color="#1E3B26"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.28" cy="0.18" r="0.8">
    <stop offset="0" stop-color="#FFF6DF" stop-opacity="0.28"/>
    <stop offset="0.6" stop-color="#FFF6DF" stop-opacity="0.04"/>
    <stop offset="1" stop-color="#FFF6DF" stop-opacity="0"/>
  </radialGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#0C1F12" flood-opacity="0.35"/>
  </filter>
</defs>"""
TILE = '<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>'


# ----------------------------------------------------------------- geometry
class Shapes:
    """The mark's shapes in canvas coordinates (scale s, then translate)."""

    def __init__(self, m, s, tx, ty, stem_steps=500, leaf_steps=360):
        f = lambda p: (p[0] * s + tx, p[1] * s + ty)  # noqa: E731
        stem, caps = m.stem(stem_steps)
        half_n = len(stem) // 2
        self.stem_outer = [f(p) for p in stem[:half_n]]
        self.stem_inner = [f(p) for p in stem[half_n:][::-1]]
        self.stem = [f(p) for p in stem]
        self.caps = [(*f(c), r * s) for c, r in caps]
        outline, slit, half = m.leaf(leaf_steps)
        self.leaf, self.slit, self.half = ([f(p) for p in x] for x in (outline, slit, half))
        self.leaf_base = f(pt(m.cx, m.cy, m.R, m.end))
        self.nucleus = (*f((m.cx, m.cy)), m.nucleus_r * s)

    def points(self):
        p = self.stem + self.leaf
        for x, y, r in self.caps:
            p += [(x - r, y - r), (x + r, y + r)]
        return p


def fit_bbox(m, size, extent):
    """centre the mark's bounding box; its longer side becomes extent*size"""
    x0, y0, x1, y1 = m.bbox()
    s = extent * size / max(x1 - x0, y1 - y0)
    return s, size / 2 - s * (x0 + x1) / 2, size / 2 - s * (y0 + y1) / 2


def fit_nucleus(m, size, extent):
    """centre the nucleus; the farthest point of the mark reaches extent*size/2"""
    far = max(math.dist(p, (m.cx, m.cy)) for p in m.all_points())
    s = extent * size / 2 / far
    return s, size / 2 - s * m.cx, size / 2 - s * m.cy


def path_d(points):
    return "M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in points) + " Z"


def parts_svg(sh, c):
    stem = f'<path d="{path_d(sh.stem)}" fill="{c["stem"]}"/>' + "".join(
        f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r:.2f}" fill="{c["stem"]}"/>' for x, y, r in sh.caps)
    leaf = f'<path d="{path_d(sh.leaf)} {path_d(sh.slit)}" fill-rule="evenodd" fill="{c["leaf"]}"/>'
    if c.get("leaf_hi"):
        leaf += f'<path d="{path_d(sh.half)}" fill="{c["leaf_hi"]}"/>'
    x, y, r = sh.nucleus
    nucleus = f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r:.2f}" fill="{c["nucleus"]}"/>'
    return {"stem": stem, "leaf": leaf, "nucleus": nucleus}


def doc(body, w=1024, h=1024, defs=True):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            + (DEFS if defs else "") + body + "</svg>\n")


# ----------------------------------------------------------------- render
def render(svg, out, size=1024, final=None, opaque=False):
    src = os.path.join(TMP, os.path.basename(out) + ".svg")
    with open(src, "w") as f:
        f.write(svg)
    png = os.path.join(TMP, os.path.basename(out))
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                    "--default-background-color=00000000", f"--window-size={size},{size}",
                    f"--screenshot={png}", "file://" + src], check=True, capture_output=True)
    im = Image.open(png).convert("RGBA")
    if final and final != size:
        im = im.resize((final, final), Image.LANCZOS)
    if opaque:
        im = im.convert("RGB")
    im.save(out, optimize=True)
    print("wrote", os.path.relpath(out, ROOT), im.size)


# ----------------------------------------------------------------- targets
def build_icons(m):
    sh = Shapes(m, *fit_bbox(m, 1024, 0.60))
    p = parts_svg(sh, ON_GREEN)
    mark = f'<g filter="url(#soft)">{p["stem"]}{p["leaf"]}{p["nucleus"]}</g>'
    logo = doc(TILE + mark)
    with open(os.path.join(IMG, "logo.svg"), "w") as f:
        f.write(logo)
    print("wrote assets/images/logo.svg")
    render(logo, os.path.join(IMG, "icon.png"), opaque=True)

    # Android adaptive icon: 108dp layers, 72dp visible, so the mark is drawn
    # at 0.60 * 72/108 of the layer to match the iOS proportions.
    render(doc(TILE), os.path.join(IMG, "android-icon-background.png"), opaque=True)
    ash = Shapes(m, *fit_bbox(m, 1024, 0.60 * 72 / 108))
    ap = parts_svg(ash, ON_GREEN)
    render(doc(f'<g filter="url(#soft)">{ap["stem"]}{ap["leaf"]}{ap["nucleus"]}</g>'),
           os.path.join(IMG, "android-icon-foreground.png"))
    wp = parts_svg(ash, WHITE)
    render(doc(wp["stem"] + wp["leaf"] + wp["nucleus"], defs=False),
           os.path.join(IMG, "android-icon-monochrome.png"))

    # favicon: the tile with rounded corners
    fav = doc(f'<clipPath id="r"><rect width="1024" height="1024" rx="230"/></clipPath>'
              f'<g clip-path="url(#r)">{TILE}{mark}</g>')
    render(fav, os.path.join(IMG, "favicon.png"), final=48)


def build_ios_icon(m):
    sh = Shapes(m, *fit_bbox(m, 1024, 0.60))
    p = parts_svg(sh, ON_GREEN)
    assets = os.path.join(ICON_DIR, "Assets")
    shutil.rmtree(assets, ignore_errors=True)
    os.makedirs(assets)
    for name in ("stem", "leaf", "nucleus"):
        with open(os.path.join(assets, f"{name}.svg"), "w") as f:
            f.write(doc(p[name], defs=False))
    def srgb(hex_color):
        r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))
        return f"extended-srgb:{r:.5f},{g:.5f},{b:.5f},1.00000"

    icon = {
        "fill": {"automatic-gradient": srgb(TILE_BASE)},
        "groups": [{
            "layers": [
                {"image-name": "nucleus.svg", "name": "nucleus"},
                {"image-name": "leaf.svg", "name": "leaf"},
                # without this the dark icon tints the vine green and it nearly disappears
                {"image-name": "stem.svg", "name": "stem",
                 "fill-specializations": [{"appearance": "dark", "value": {"solid": srgb(ON_NIGHT["stem"])}}]},
            ],
            "shadow": {"kind": "neutral", "opacity": 0.5},
            "translucency": {"enabled": True, "value": 0.15},
        }],
        "supported-platforms": {"circles": ["watchOS"], "squares": "shared"},
    }
    with open(os.path.join(ICON_DIR, "icon.json"), "w") as f:
        json.dump(icon, f, indent=2)
        f.write("\n")
    print("wrote assets/expo.icon (stem, leaf, nucleus layers)")


INTRO_CANVAS = 1024
INTRO_EXTENT = 0.96
INTRO_DIR = os.path.join(IMG, "intro")
VINE_SEGMENTS = 72
LEAF_PNG = 600  # the intro draws the mark 200dp wide: 3x


def build_splash_and_intro(m):
    s, tx, ty = fit_nucleus(m, INTRO_CANVAS, INTRO_EXTENT)
    sh = Shapes(m, s, tx, ty)
    f = lambda p: (p[0] * s + tx, p[1] * s + ty)  # noqa: E731

    # Native splash = the seed alone, exactly where the intro starts drawing.
    x, y, r = sh.nucleus
    for name, c in (("splash-icon.png", ON_PAPER), ("splash-icon-dark.png", ON_NIGHT)):
        render(doc(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r:.2f}" fill="{c["nucleus"]}"/>', defs=False),
               os.path.join(IMG, name))

    # The intro grows the leaf from images (plain views can't draw its shape) …
    os.makedirs(INTRO_DIR, exist_ok=True)
    for name, c in (("leaf-light.png", ON_PAPER), ("leaf-dark.png", ON_NIGHT)):
        render(doc(parts_svg(sh, c)["leaf"], defs=False), os.path.join(INTRO_DIR, name), final=LEAF_PNG)
    glow = ('<defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/>'
            '<stop offset="0.5" stop-color="#fff" stop-opacity="0.38"/>'
            '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'
            '<rect width="256" height="256" fill="url(#g)"/>')
    render(doc(glow, 256, 256, defs=False), os.path.join(INTRO_DIR, "glow.png"), size=256)

    # … and the vine from images too, revealed by a sweep round the nucleus, with a round
    # cap riding on the growing tip (VINE_SPINE).
    for name, c in (("vine-light.png", ON_PAPER), ("vine-dark.png", ON_NIGHT)):
        render(doc(parts_svg(sh, c)["stem"], defs=False), os.path.join(INTRO_DIR, name), final=LEAF_PNG)
    spine = []
    for k in range(VINE_SEGMENTS + 1):
        t = k / VINE_SEGMENTS
        x, y = f(pt(m.cx, m.cy, m.R, m.start + (m.end - m.start) * t))
        spine.append((x, y, m.stem_width(t) * s))
    spine_rows = "\n".join(f"  [{a:.1f}, {b:.1f}, {c:.1f}]," for a, b, c in spine)

    bx, by = sh.leaf_base
    nx, ny, nr = sh.nucleus
    ts = f"""/**
 * The logo mark for the launch intro, in a {INTRO_CANVAS}×{INTRO_CANVAS} canvas centred on the nucleus.
 * assets/images/splash-icon.png uses the same canvas, so the native splash's seed and the
 * intro's seed line up; the vine and leaf images in assets/images/intro/ cover the whole canvas too.
 *
 * Generated by scripts/brand/build.py — do not edit by hand.
 */

export const CANVAS = {INTRO_CANVAS};

/**
 * The vine grows counter-clockwise on screen. Mirrored left-to-right it grows clockwise, from
 * `from` degrees (clockwise from 12 o'clock, in the mirrored canvas) through `span` degrees.
 */
export const VINE_SWEEP = {{ from: {m.start - 90:.1f}, span: {m.end - m.start:.1f} }} as const;

/** Points along the vine's centre line, evenly spaced by angle, tail first: [x, y, thickness]. */
export const VINE_SPINE: readonly (readonly [number, number, number])[] = [
{spine_rows}
];

/** Where the leaf joins the vine; the leaf unfolds from this point. */
export const LEAF_BASE = {{ x: {bx:.1f}, y: {by:.1f} }} as const;

export const NUCLEUS = {{ x: {nx:.1f}, y: {ny:.1f}, r: {nr:.1f} }} as const;
/** Radius of the circle the vine follows (centred on the nucleus). */
export const RING_RADIUS = {m.R * s:.1f};

/** Mark colours on the app background, per colour scheme. */
export const MARK_COLORS = {{
  light: {{ vine: '{ON_PAPER["stem"]}', leaf: '{ON_PAPER["leaf_hi"]}', nucleus: '{ON_PAPER["nucleus"]}' }},
  dark: {{ vine: '{ON_NIGHT["stem"]}', leaf: '{ON_NIGHT["leaf_hi"]}', nucleus: '{ON_NIGHT["nucleus"]}' }},
}} as const;
"""
    os.makedirs(os.path.dirname(TS_OUT), exist_ok=True)
    with open(TS_OUT, "w") as f:
        f.write(ts)
    print("wrote", os.path.relpath(TS_OUT, ROOT))


if __name__ == "__main__":
    mark = Mark()
    build_icons(mark)
    build_ios_icon(mark)
    build_splash_and_intro(mark)
    shutil.rmtree(TMP, ignore_errors=True)
