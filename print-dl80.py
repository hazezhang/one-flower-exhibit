"""Print one 80 mm BLOOMPRINT PDF through a local DL-80 CUPS queue."""

import argparse
import io
import re
import struct
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path

from PIL import Image


def receipt_commands(pdf):
    info = subprocess.check_output(["pdfinfo", str(pdf)], text=True)
    if not re.search(r"^Pages:\s+1\s*$", info, re.MULTILINE):
        raise ValueError("请选择一张单页小票 PDF。")
    rendered = subprocess.check_output(["pdftoppm", "-r", "203", "-gray", "-png", "-singlefile", str(pdf)])
    with Image.open(io.BytesIO(rendered)) as page:
        if abs(page.width - 639) > 3:
            raise ValueError("请选择 80 mm 纸宽的小票 PDF。")
        black = page.convert("L").point(lambda value: 255 if value < 160 else 0, "1")
    bounds = black.getbbox()
    if not bounds:
        raise ValueError("小票 PDF 没有可打印内容。")
    left, top, right, bottom = bounds
    content = black.crop((left, max(0, top - 12), right, min(black.height, bottom + 12)))
    printable_width = 576
    if content.width > printable_width:
        raise ValueError("小票内容超出 DL-80 的 72 mm 打印范围。")
    raster = Image.new("1", (printable_width, content.height))
    raster.paste(content, ((printable_width - content.width) // 2, 0))
    return raster_commands(raster)


def raster_commands(raster):
    commands = bytearray(b"\x1b@\n")
    # GS v 0 expects a fresh print line. Keep the smaller blocks verified on the DL-80.
    rows_per_stripe = 32
    row_bytes = raster.width // 8
    for top in range(0, raster.height, rows_per_stripe):
        stripe = raster.crop((0, top, raster.width, min(top + rows_per_stripe, raster.height)))
        commands.extend(b"\x1dv0\x00" + struct.pack("<HH", row_bytes, stripe.height))
        commands.extend(stripe.tobytes())
    # Feed past the cutter and leave the small tab used by a partial cut.
    commands.extend(b"\x1dVB\x08")
    return commands


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--queue", required=True, help="Local CUPS printer queue name")
    args = parser.parse_args()
    try:
        data = receipt_commands(args.pdf)
        with TemporaryDirectory(prefix="bloomprint-escpos-") as directory:
            raw = Path(directory) / "receipt.escpos"
            raw.write_bytes(data)
            subprocess.run(["lp", "-d", args.queue, "-o", "raw", "-t", "BLOOMPRINT 80 mm", str(raw)], check=True)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
