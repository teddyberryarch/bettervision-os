#!/usr/bin/env python3
"""Local, manual printout OCR candidate extraction. No network, no patient storage.

Use a cropped image containing only the values. Tesseract is an optional local
dependency (https://tesseract-ocr.github.io/tessdoc/Installation.html).
The result is unverified text, NOT a device adapter, and NOT a prescription.
"""
import argparse
import pathlib
import subprocess
import sys

MAX_IMAGE = 12 * 1024 * 1024
MAX_TEXT = 16 * 1024

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=pathlib.Path, help="local cropped photo or scan (PNG/JPEG/TIFF/WebP)")
    parser.add_argument("--psm", type=int, choices=(3, 6, 7, 11), default=6)
    args = parser.parse_args()
    path = args.image.expanduser().resolve()
    if not path.is_file() or path.suffix.lower() not in (".png", ".jpg", ".jpeg", ".tif", ".tiff", ".webp") or path.stat().st_size > MAX_IMAGE:
        parser.error("Use a local cropped image up to 12 MiB.")
    try:
        result = subprocess.run(["tesseract", str(path), "stdout", "-l", "eng", "--psm", str(args.psm)],
                                capture_output=True, check=True, timeout=40)
    except FileNotFoundError:
        parser.error("Local Tesseract is not installed or is not in PATH.")
    except (subprocess.SubprocessError, OSError):
        parser.error("OCR could not read the local image. Check Tesseract and the image.")
    if not result.stdout or len(result.stdout) > MAX_TEXT:
        parser.error("OCR text is empty or exceeds the input limit; crop the numeric region.")
    # Keep exactly recognized text; do not repair signs, eye, decimal point or digits.
    print("UNVERIFIED OCR CANDIDATE: compare every value, sign, eye and axis with original.", file=sys.stderr)
    sys.stdout.write(result.stdout.decode("utf-8", errors="strict"))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
