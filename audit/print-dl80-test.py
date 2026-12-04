import runpy
import struct
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image, ImageDraw


printer = runpy.run_path(str(Path(__file__).resolve().parents[1] / "print-dl80.py"))


class Dl80Test(unittest.TestCase):
    def test_bitmap_starts_at_a_fresh_line_and_cuts_once_after_all_rows(self):
        image = Image.new("1", (576, 77))
        draw = ImageDraw.Draw(image)
        draw.rectangle((11, 13, 565, 65), fill=1)
        draw.line((0, 0, 575, 76), fill=1)
        commands = printer["raster_commands"](image)
        self.assertEqual(commands[:3], b"\x1b@\n")

        position = 3
        rows = []
        for height in (32, 32, 13):
            self.assertEqual(commands[position:position + 4], b"\x1dv0\x00")
            self.assertEqual(struct.unpack_from("<HH", commands, position + 4), (72, height))
            start = position + 8
            position = start + 72 * height
            rows.append(commands[start:position])
        self.assertEqual(b"".join(rows), image.tobytes())
        self.assertEqual(commands[position:], b"\x1dVB\x08")

    def test_submits_raw_bytes_as_a_file(self):
        raw_bytes = b"\x1b@\n\x1dVB\x08"
        main = printer["main"]
        sent_files = []

        def verify_lp(arguments, *, check):
            self.assertTrue(check)
            self.assertEqual(arguments[:-1], ["lp", "-d", "DL80", "-o", "raw", "-t", "BLOOMPRINT 80 mm"])
            raw = Path(arguments[-1])
            self.assertEqual(raw.read_bytes(), raw_bytes)
            sent_files.append(raw)

        with patch.object(sys, "argv", ["print-dl80.py", "receipt.pdf", "--queue=DL80"]):
            with patch.dict(main.__globals__, {"receipt_commands": lambda _: raw_bytes}):
                with patch("subprocess.run", side_effect=verify_lp):
                    main()
        self.assertEqual(len(sent_files), 1)
        self.assertFalse(sent_files[0].exists())


if __name__ == "__main__":
    unittest.main()
