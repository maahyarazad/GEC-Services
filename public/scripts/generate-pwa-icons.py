#!/usr/bin/env python3
"""Regenerate the PWA / home-screen icons from src/assets/media/adaptive-icon.png.

    python3 scripts/generate-pwa-icons.py          (run from public/; needs Pillow + numpy)

Writes into public/ (served at the site root):
  web-app-manifest-{192,256,384,512}x{...}.png            purpose "any"
  web-app-manifest-maskable-{192,384,512}x{...}.png                  purpose "maskable"
  apple-touch-icon.png                                               180x180, iOS
Keep public/site.webmanifest in step with this list.

The logo is cropped from the source once and scaled DOWN to every size (never up), on an opaque white
background that matches the manifest's background_color. A size whose logo would be wider than the
source logo (about 540px) is refused: enlarging it would only make it blurrier.
 - "any" icons use almost the whole canvas (96% wide) so the logo is as large as possible; Android's PWA splash screen is built from them.
 - "maskable" icons keep the whole logo inside the safe zone (a circle of 40% of the icon's width, per the
   W3C/Chrome guidance), so no launcher mask (circle, squircle, ...) can cut into it.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src/assets/media/adaptive-icon.png"
OUT = ROOT / "public"
WHITE = (255, 255, 255)

src = Image.open(SRC).convert("RGBA")

# Tight bounding box of the visible logo (ignore transparent / near-white pixels).
px = np.array(src).astype(int)
visible = ((255 - px[:, :, :3]).sum(axis=2) > 12) & (px[:, :, 3] > 10)
ys, xs = np.where(visible)
logo = src.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
LW, LH = logo.size
# Flatten on white at full resolution, so resizing never blends with a transparent fringe.
flat = Image.new("RGB", logo.size, WHITE)
flat.paste(logo, mask=logo.getchannel("A"))


def render(size, content_width_ratio, sharpen):
    """Square icon: the logo centred, `content_width_ratio` of the width wide."""
    w = round(size * content_width_ratio)
    h = round(w * LH / LW)
    scaled = flat.resize((w, h), Image.LANCZOS)
    if sharpen:  # small sizes lose the thin lettering; a light unsharp mask brings it back
        scaled = scaled.filter(ImageFilter.UnsharpMask(radius=0.7, percent=70, threshold=2))
    canvas = Image.new("RGB", (size, size), WHITE)
    canvas.paste(scaled, ((size - w) // 2, (size - h) // 2))
    return canvas


# Maskable: the logo's half-diagonal must stay inside the safe-zone radius (40% of the width);
# 37% leaves a little margin.
half_diag_ratio = math.hypot(LW / 2, LH / 2) / LW  # half-diagonal as a fraction of the logo width
MASKABLE_RATIO = 0.37 / half_diag_ratio
ANY_RATIO = 0.96  # large: the splash screen shows this icon at a browser-chosen size, so a bigger logo is the only way to enlarge it
APPLE_RATIO = 0.80

# 192, 256, 384 and 512 only: the sizes browsers pick for the install dialog, the launcher and the
# splash screen. Smaller ones (96/128/144) would only give the browser a chance to pick a too-small file.
ANY_SIZES = [192, 256, 384, 512]
MASKABLE_SIZES = [192, 384, 512]

jobs = (
    [(f"web-app-manifest-{n}x{n}.png", n, ANY_RATIO) for n in ANY_SIZES]
    + [(f"web-app-manifest-maskable-{n}x{n}.png", n, MASKABLE_RATIO) for n in MASKABLE_SIZES]
    + [("apple-touch-icon.png", 180, APPLE_RATIO)]
)
for name, size, ratio in jobs:
    logo_px = round(size * ratio)
    if logo_px > LW:
        raise SystemExit(
            f"{name}: the logo would be {logo_px}px wide but the source logo is only {LW}px; "
            "this size would be an enlargement (blurry). Use a smaller size or a sharper source."
        )
    img = render(size, ratio, sharpen=size <= 256)
    img.save(OUT / name, optimize=True)
    print(f"{name:42s} {size}x{size}  logo {logo_px}px ({ratio * 100:.0f}% wide, source {LW}px)")
