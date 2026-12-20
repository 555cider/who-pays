"""TV home banner (320x180) and launcher icon (96x96) for the Android TV shell, from the app logo (src/logo.svg).
Run: python tv/make-art.py   (needs Pillow, Playwright for Python and Microsoft Edge)"""

import io
from pathlib import Path
from urllib.parse import quote

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent.parent
LOGO = ROOT / "src" / "logo.svg"
OUT = ROOT / "tv" / "res" / "drawable-xhdpi"
FONT = "C:/Windows/Fonts/malgunbd.ttf"
TOP, BOTTOM = (255, 176, 32), (249, 115, 22)  # banner gradient (amber → orange)
SCALE = 4  # drawn 4x and scaled down, so small edges stay smooth


def gradient(w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    return img


def logo(size: int, radius: float = 0) -> Image.Image:
    """The logo as a size x size RGBA image; radius rounds the corners (0 = full square)."""
    px = size * SCALE
    url = "data:image/svg+xml," + quote(LOGO.read_text(encoding="utf-8").strip())
    page_html = (
        f'<body style="margin:0"><img src="{url}" '
        f'style="display:block;width:{px}px;height:{px}px;border-radius:{radius * SCALE}px"></body>'
    )
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": px, "height": px})
        page.set_content(page_html)
        shot = page.screenshot(omit_background=True)
        browser.close()
    return Image.open(io.BytesIO(shot)).convert("RGBA").resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    banner = gradient(320, 180)
    # Same corner as the header logo (36 px square, 12 px corner)
    tile = logo(80, 80 / 3)
    banner.paste(tile, (28, 50), tile)
    d = ImageDraw.Draw(banner)
    d.text((128, 90), "누가 쏠까", font=ImageFont.truetype(FONT, 40), fill="white", anchor="lm")
    banner.save(OUT / "banner.png")

    logo(96).convert("RGB").save(OUT / "icon.png")


if __name__ == "__main__":
    main()
