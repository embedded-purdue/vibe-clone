"""Tests for extract_text_from_pdf and extract_text_from_image.

By default these generate their own sample files with reportlab / Pillow. To
point them at your own files instead, set the SAMPLE_PDF / SAMPLE_IMAGE env
vars:

    SAMPLE_PDF=/path/to/your.pdf pytest pipeline/tests/test_extract_text.py
    SAMPLE_IMAGE=/path/to/your.png pytest pipeline/tests/test_extract_text.py
"""

import os
import sys
from pathlib import Path

import pytest
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from extract_text import extract_text_from_image, extract_text_from_pdf

SAMPLE_TEXT = "Hello, world! This is a test PDF."
SAMPLE_IMAGE_TEXT = "Hello OCR"
SAMPLE_SCANNED_TEXT = "Scanned page text"


def _render_text_image(text, size=(300, 80)):
    image = Image.new("RGB", size, color="white")
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.truetype("arial.ttf", 32)
    except OSError:
        font = ImageFont.load_default(size=32)
    draw.text((10, 20), text, fill="black", font=font)
    return image


@pytest.fixture
def sample_pdf_path(tmp_path):
    override = os.environ.get("SAMPLE_PDF")
    if override:
        return Path(override)

    pdf_path = tmp_path / "sample.pdf"
    c = canvas.Canvas(str(pdf_path))
    c.drawString(72, 720, SAMPLE_TEXT)
    c.save()
    return pdf_path


@pytest.fixture
def sample_image_path(tmp_path):
    override = os.environ.get("SAMPLE_IMAGE")
    if override:
        return Path(override)

    image_path = tmp_path / "sample.png"
    _render_text_image(SAMPLE_IMAGE_TEXT).save(image_path)
    return image_path


@pytest.fixture
def scanned_pdf_path(tmp_path):
    """A one-page PDF whose only content is an image of text (no text layer)."""
    pdf_path = tmp_path / "scanned.pdf"
    _render_text_image(SAMPLE_SCANNED_TEXT, size=(600, 80)).save(
        pdf_path, "PDF", resolution=150
    )
    return pdf_path


def test_extract_text_from_pdf(sample_pdf_path):
    text = extract_text_from_pdf(sample_pdf_path)

    assert isinstance(text, str)
    assert text.strip() != ""
    if not os.environ.get("SAMPLE_PDF"):
        assert SAMPLE_TEXT in text


def test_extract_text_from_image(sample_image_path):
    text = extract_text_from_image(sample_image_path)

    assert isinstance(text, str)
    assert text.strip() != ""
    if not os.environ.get("SAMPLE_IMAGE"):
        assert SAMPLE_IMAGE_TEXT in text


def test_extract_text_from_scanned_pdf(scanned_pdf_path):
    import pdfplumber

    # Sanity check: the fixture really has no extractable text layer.
    with pdfplumber.open(scanned_pdf_path) as pdf:
        assert (pdf.pages[0].extract_text() or "").strip() == ""

    text = extract_text_from_pdf(scanned_pdf_path)

    assert SAMPLE_SCANNED_TEXT in text
