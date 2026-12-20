"""Read uploaded PDFs and images locally. Never writes records or calls a network service."""
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from threading import BoundedSemaphore
from time import monotonic

_SLOTS = BoundedSemaphore(2)
_MAX_PAGES = 6
_MAX_CHARS = 12000


def _run(argv, remaining):
    if remaining <= 0:
        raise TimeoutError
    result = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=remaining, check=True,
                            env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    return result.stdout.decode("utf-8", "replace")


def _scan_image(tesseract, source, work, deadline, deskew=True):
    # Normalize camera EXIF, then use Tesseract orientation when it has
    # enough text. A failed orientation pass is not a failed import.
    from PIL import Image, ImageOps
    target = Path(work) / "ocr-page.png"
    try:
        with Image.open(source, formats=["PNG", "JPEG", "WEBP"]) as original:
            if original.width * original.height > 40_000_000:
                raise ValueError("Image is too large for local OCR")
            image = ImageOps.exif_transpose(original).convert("RGB")
            image.thumbnail((2800, 2800), Image.Resampling.LANCZOS)
            image.save(target)
    except Image.DecompressionBombError as exc:
        raise ValueError("Image is too large for local OCR") from exc
    if deskew and deadline - monotonic() > 5:
        try:
            orientation = _run([tesseract, str(target), "stdout", "--psm", "0"], min(4, deadline - monotonic()))
            angle = re.search(r"(?m)^Rotate:\s*(90|180|270)\s*$", orientation)
            certainty = re.search(r"(?m)^Orientation confidence:\s*(\d+(?:\.\d+)?)", orientation)
            if angle and certainty and float(certainty[1]) >= 7:
                image.rotate(-int(angle[1]), expand=True).save(target)
        except (OSError, TimeoutError, subprocess.SubprocessError):
            pass
    return _run([tesseract, str(target), "stdout", "-l", "eng"], min(10, deadline - monotonic()))


def recognize(path):
    if not _SLOTS.acquire(blocking=False):
        return {"status": "busy", "pages": []}
    pages = []
    partial = False
    deadline = monotonic() + 24
    try:
        with path.open("rb") as stream:
            header = stream.read(16)
        pdf = header.startswith(b"%PDF-")
        image = (header.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff"))
                 or (header.startswith(b"RIFF") and header[8:12] == b"WEBP"))
        if not (pdf or image):
            return {"status": "unsupported", "pages": []}
        if sys.platform == "win32":
            try:
                try:
                    from desktop.windows_ocr import recognize as windows_recognize
                except ImportError:
                    from windows_ocr import recognize as windows_recognize
                mime = "application/pdf" if pdf else ("image/png" if header.startswith(b"\x89PNG") else
                       "image/jpeg" if header.startswith(b"\xff\xd8") else "image/webp")
                windows_pages = windows_recognize(path.read_bytes(), mime)
            except (ImportError, RuntimeError, OSError, subprocess.SubprocessError):
                return {"status": "unavailable", "pages": []}
            return {"status": "ready" if windows_pages else "no_text", "pages": windows_pages}
        tesseract = shutil.which("tesseract")
        if not pdf:
            if not tesseract:
                return {"status": "unavailable", "pages": []}
            with tempfile.TemporaryDirectory(prefix="pawprint-ocr-") as work:
                text = _scan_image(tesseract, path, work, deadline)
            if text.strip():
                pages.append({"page": 1, "text": text[:_MAX_CHARS]})
        else:
            info, text_command, render = map(shutil.which, ("pdfinfo", "pdftotext", "pdftoppm"))
            if not (info and text_command):
                return {"status": "unavailable", "pages": []}
            info_text = _run([info, str(path)], min(5, deadline-monotonic()))
            count_line = next((s for s in info_text.splitlines() if s.startswith("Pages:")), "")
            count = int(count_line.partition(":")[2].strip())
            partial = count > _MAX_PAGES
            with tempfile.TemporaryDirectory(prefix="pawprint-ocr-") as work:
                prefix = str(Path(work) / "page")
                for page in range(1, min(count, _MAX_PAGES)+1):
                    range_args = ["-f", str(page), "-l", str(page)]
                    line = _run([text_command, *range_args, "-layout", "-enc", "UTF-8", str(path), "-"],
                                min(4, deadline-monotonic()))
                    if not line.strip():
                        if not (render and tesseract):
                            partial = True
                            continue
                        _run([render, *range_args, "-scale-to", "2000", "-singlefile", "-png", str(path), prefix],
                             min(5, deadline-monotonic()))
                        line = _scan_image(tesseract, prefix+".png", work, deadline, deskew=page == 1)
                    if line.strip():
                        pages.append({"page": page, "text": line[:_MAX_CHARS]})
                        partial |= len(line) > _MAX_CHARS
        return {"status": "ready" if pages else ("unavailable" if partial else "no_text"),
                "pages": pages, "partial": partial}
    except (ImportError, OSError, ValueError, TimeoutError, subprocess.SubprocessError):
        return {"status": "ready" if pages else "unavailable", "pages": pages, "partial": True}
    finally:
        _SLOTS.release()
