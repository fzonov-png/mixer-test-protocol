"""Generate PWA icons for the mixer test protocol app (Pillow required)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

FOREST = (18, 61, 51, 255)
DEEP = (12, 42, 35, 255)
ORANGE = (255, 122, 69, 255)
WHITE = (255, 255, 255, 255)


def cubic(p0, p1, p2, p3, steps=32):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def wave_points(x0, y0, scale):
    """Double-lobed wave spanning 0..1 in local coordinates, then scaled."""
    # Two smooth S-curves mirrored around the centre, like the brand mark.
    p = [
        ((0.00, 0.52), (0.10, 0.18), (0.20, 0.18), (0.30, 0.52)),
        ((0.30, 0.52), (0.40, 0.86), (0.50, 0.86), (0.60, 0.52)),
        ((0.60, 0.52), (0.70, 0.18), (0.80, 0.18), (0.90, 0.52)),
    ]
    pts = []
    for seg in p:
        for x, y in cubic(*seg, steps=24):
            pts.append((x0 + (0.1 + x * 0.8) * scale, y0 + (0.42 + (y - 0.52) * 0.5) * scale))
    return pts


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), FOREST if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if not maskable:
        draw.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.235), fill=FOREST)
    else:
        # Full-bleed background with subtle radial highlight kept inside safe zone.
        draw.rectangle([0, 0, s, s], fill=FOREST)
        for i in range(10):
            r = int(s * (0.72 - i * 0.06))
            tone = 46 - i * 2
            draw.ellipse([s // 2 - r, s // 2 - r, s // 2 + r, s // 2 + r], fill=(18, 61 + tone - 28, 51 + tone - 22, 255))

    # In maskable mode the artwork is placed within the inner 80% safe zone.
    art = 1.0 if not maskable else 0.72
    off = (1 - art) / 2
    ox, oy = s * off, s * off
    a = s * art

    pts = wave_points(ox, oy, a)
    width = max(2, int(a * 0.08))
    draw.line(pts, fill=WHITE, width=width, joint="curve")
    # Round the caps.
    r = width // 2
    for x, y in (pts[0], pts[-1]):
        draw.ellipse([x - r, y - r, x + r, y + r], fill=WHITE)

    # Orange dot (top-right).
    dot = (ox + a * 0.765, oy + a * 0.255, a * 0.06)
    draw.ellipse([dot[0] - dot[2], dot[1] - dot[2], dot[0] + dot[2], dot[1] + dot[2]], fill=ORANGE)

    # Lower baseline.
    lw = max(2, int(a * 0.045))
    line_rgb = (86, 125, 113, 255)
    y = oy + a * 0.76
    draw.line([(ox + a * 0.2, y), (ox + a * 0.8, y)], fill=line_rgb, width=lw)
    draw.ellipse([ox + a * 0.2 - lw // 2, y - lw // 2, ox + a * 0.2 + lw // 2, y + lw // 2], fill=line_rgb)
    draw.ellipse([ox + a * 0.8 - lw // 2, y - lw // 2, ox + a * 0.8 + lw // 2, y + lw // 2], fill=line_rgb)

    return img.resize((size, size), Image.LANCZOS)


def main():
    draw_icon(192).save(OUT / "icon-192.png")
    draw_icon(512).save(OUT / "icon-512.png")
    draw_icon(512, maskable=True).save(OUT / "icon-maskable-512.png")
    draw_icon(180).save(OUT / "apple-touch-icon.png")
    # Preview sheet for visual QA.
    sheet = Image.new("RGBA", (192 + 512 + 180 + 80, 552), (242, 244, 240, 255))
    sheet.alpha_composite(draw_icon(192), (20, 20))
    sheet.alpha_composite(draw_icon(512), (232, 20))
    sheet.alpha_composite(draw_icon(180), (764, 20))
    sheet.save(ROOT / "scripts" / "_icons_preview.png")
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
