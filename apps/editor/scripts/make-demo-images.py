#!/usr/bin/env python3
"""Generates the dummy page images the Stage 5 demo uses (e2e/support/demo-images/*.jpg): an off-white page,
grey text-line bars and a large label. Needs Pillow (>= 10.1). Run again only to change the images:
  python3 apps/editor/scripts/make-demo-images.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "e2e" / "support" / "demo-images"
W, H = 1000, 1400


def page(name: str, label: str) -> None:
    img = Image.new("RGB", (W, H), "#f4efe3")
    d = ImageDraw.Draw(img)
    d.rectangle((90, 140, 910, 1290), outline="#8a8478", width=3)
    y = 190
    for i in range(22):
        w = 520 + (i * 97) % 200
        d.rounded_rectangle((150, y, 150 + w, y + 16), radius=6, fill="#c9c4b8")
        y += 46
    d.text((W / 2, 70), label, fill="#3b3b3b", font=ImageFont.load_default(size=88), anchor="mm")
    img.save(OUT / f"{name}.jpg", quality=55, optimize=True)


OUT.mkdir(parents=True, exist_ok=True)
# OCR demo: docs/<book>.xml, 6 + 4 + 5 pages
for book, n in (("001-01", 6), ("002-01", 4), ("003-01", 5)):
    for i in range(1, n + 1):
        page(f"ocr-{book}-{i}", f"{book} p.{i}")
# genetic demo: <book>/<page>.xml
for book, pages in (("ms225", ["f001r", "f001v", "f002r", "f002v", "f003r"]), ("ms226", ["f001r", "f001v", "f002r"])):
    for p in pages:
        page(f"ge-{book}-{p}", f"{book} {p}")
