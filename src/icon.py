"""Recrée l'icône du site à partir du logo (cairosvg et Pillow). Usage : python3 icon.py [dossier]"""
import io
import sys
from pathlib import Path

INK, PAPER, RED = "#111c23", "#f4f5f3", "#e0392b"
TOP, BASE, HALF = 24, 372, 190


def edge(side, y):
    return 200 + side * HALF * (y - TOP) / (BASE - TOP), y


def poly(points, color):
    d = "L".join(f"{x:.1f} {y:.1f}" for x, y in points)
    return f'<path d="M{d}Z" fill="{color}"/>'


def mark(main, accent, small=False):
    """Montagne entaillée par la route ; small : moins d'entailles, plus larges."""
    left, right = lambda y: edge(-1, y), lambda y: edge(1, y)
    top = (200, TOP)
    if small:
        return (
            poly([top, right(188), left(212)], main)
            + poly([left(250), right(226), right(BASE), (196, BASE), (252, 268)], accent)
            + poly([left(290), (182, 305), (146, BASE), left(BASE)], main)
        )
    return (
        poly([top, right(106), left(146)], main)
        + poly([right(127), right(213), left(228), left(167)], main)
        + poly([left(252), right(237), right(BASE), (194, BASE), (262, 271), left(259)], accent)
        + poly([left(286), (207, 297), (157, BASE), left(BASE)], main)
    )


def icon(radius, small=False, size=300):
    k = size / 380
    x, y = 256 - 200 * k, 250 - 198 * k
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
        f'<rect width="512" height="512" rx="{radius}" fill="{INK}"/>'
        f'<g transform="translate({x:.1f} {y:.1f}) scale({k:.4f})">{mark(PAPER, RED, small)}</g></svg>\n'
    )


def main():
    import cairosvg
    from PIL import Image

    out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent)

    def png(svg, n):
        data = cairosvg.svg2png(svg.encode(), output_width=n * 4, output_height=n * 4)
        return Image.open(io.BytesIO(data)).convert("RGBA").resize((n, n), Image.LANCZOS)

    (out / "icon.svg").write_text(icon(112, size=352))
    png(icon(0, size=330), 180).convert("RGB").save(out / "apple-touch-icon.png")
    png(icon(112, size=352), 192).save(out / "icon-192.png")
    png(icon(112, size=352), 512).save(out / "icon-512.png")
    png(icon(0, size=270), 512).convert("RGB").save(out / "icon-maskable-512.png")
    sizes = [png(icon(96, size=390), 48), png(icon(96, True, 410), 32), png(icon(80, True, 440), 16)]
    sizes[0].save(out / "favicon.ico", sizes=[(48, 48), (32, 32), (16, 16)], append_images=sizes[1:])


if __name__ == "__main__":
    main()
