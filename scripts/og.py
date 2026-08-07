#!/usr/bin/env python3
"""Render public/og.png, the 1200x630 social card.

Fonts are pulled from Google Fonts as TTFs (Pillow can't read the woff2 files we
ship to browsers) into a temp dir, so nothing extra lands in the repo.

    pip install Pillow && python3 scripts/og.py
"""

import pathlib
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
PAPER = (13, 12, 11)
INK = (246, 243, 238)
INK_MUTED = (168, 161, 153)
INK_FAINT = (109, 103, 94)
ACCENT = (255, 92, 51)
RULE = (38, 36, 33)

UA_NO_WOFF2 = "Mozilla/4.0"
FONT_SPECS = {
    "serif": "Instrument+Serif",
    "sans": "Inter:wght@400",
    "mono": "JetBrains+Mono:wght@500",
}


def download_fonts(target: pathlib.Path) -> dict[str, pathlib.Path]:
    paths = {}
    for key, spec in FONT_SPECS.items():
        css = subprocess.run(
            ["curl", "-sS", "-A", UA_NO_WOFF2,
             f"https://fonts.googleapis.com/css2?family={spec}&display=swap"],
            capture_output=True, text=True, check=True,
        ).stdout
        url = re.search(r"https://[^)]*\.ttf", css).group(0)
        path = target / f"{key}.ttf"
        subprocess.run(["curl", "-sS", "-o", str(path), url], check=True)
        paths[key] = path
    return paths


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        fonts = download_fonts(pathlib.Path(tmp))
        serif = lambda size: ImageFont.truetype(str(fonts["serif"]), size)  # noqa: E731
        sans = lambda size: ImageFont.truetype(str(fonts["sans"]), size)  # noqa: E731
        mono = lambda size: ImageFont.truetype(str(fonts["mono"]), size)  # noqa: E731

        image = Image.new("RGB", (W, H), PAPER)
        draw = ImageDraw.Draw(image)

        margin = 80

        # Masthead rule, echoing the site's hero.
        draw.line([(margin, 132), (W - margin, 132)], fill=RULE, width=1)
        draw.ellipse([(margin, 104), (margin + 10, 114)], fill=ACCENT)
        draw.text((margin + 24, 100), "OPEN TO BACKEND ROLES", font=mono(15), fill=INK_FAINT)
        right = "LAGOS, NIGERIA"
        draw.text((W - margin - draw.textlength(right, font=mono(15)), 100),
                  right, font=mono(15), fill=INK_FAINT)

        # Name.
        draw.text((margin, 190), "Oluwasemilore", font=serif(112), fill=INK)
        draw.text((margin, 300), "Odusola", font=serif(112), fill=INK_MUTED)

        # Role + rule.
        draw.line([(margin, 452), (W - margin, 452)], fill=RULE, width=1)
        draw.text((margin, 476), "FULLSTACK SOFTWARE ENGINEER", font=mono(16), fill=ACCENT)

        draw.text(
            (margin, 516),
            "Payment middleware that can't lose a transaction, auth that can't\n"
            "leak a session, queues that can't drop a job.",
            font=sans(24), fill=INK_MUTED, spacing=12,
        )

        out = pathlib.Path("public/og.png")
        out.parent.mkdir(parents=True, exist_ok=True)
        image.save(out, optimize=True)
        print(f"wrote {out} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
