"""TV home banner (320x180) and launcher icon (96x96) for the Android TV shell. Run: python tv/make-art.py"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "res" / "drawable-xhdpi"
FONT = "C:/Windows/Fonts/malgunbd.ttf"
TOP, BOTTOM = (255, 176, 32), (249, 115, 22)  # header icon gradient (amber → orange)


def gradient(w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    return img


def dice(d: ImageDraw.ImageDraw, x: int, y: int, s: int) -> None:
    d.rounded_rectangle([x, y, x + s, y + s], radius=s // 5, fill="white")
    r = s // 10
    pips = [(0.25, 0.25), (0.75, 0.25), (0.5, 0.5), (0.25, 0.75), (0.75, 0.75)]
    for i, (px, py) in enumerate(pips):
        cx, cy = x + px * s, y + py * s
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(220, 38, 38) if i == 2 else (31, 41, 55))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    banner = gradient(320, 180)
    d = ImageDraw.Draw(banner)
    dice(d, 28, 50, 80)
    d.text((128, 90), "누가 쏠까", font=ImageFont.truetype(FONT, 40), fill="white", anchor="lm")
    banner.save(OUT / "banner.png")

    icon = gradient(96, 96)
    dice(ImageDraw.Draw(icon), 18, 18, 60)
    icon.save(OUT / "icon.png")


if __name__ == "__main__":
    main()
