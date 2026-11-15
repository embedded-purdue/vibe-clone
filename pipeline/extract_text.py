"""Extract raw text from a PDF, DOCX, TXT, or image file."""

import shutil
from pathlib import Path

import pdfplumber
import pypdfium2
import pytesseract
from docx import Document
from PIL import Image

# pytesseract shells out to the Tesseract binary; on Windows it isn't always
# on PATH even after installing, so fall back to the default install location.
_DEFAULT_WINDOWS_TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
if shutil.which("tesseract") is None and _DEFAULT_WINDOWS_TESSERACT.exists():
    pytesseract.pytesseract.tesseract_cmd = str(_DEFAULT_WINDOWS_TESSERACT)


# A page with fewer extractable characters than this (ignoring whitespace) is
# treated as scanned and sent through OCR instead.
MIN_PAGE_TEXT_CHARS = 20

# Resolution used when rendering a scanned page for OCR. Tesseract works best
# around 300 DPI; PDF user space is 72 units per inch.
OCR_RENDER_DPI = 300


def _ocr_pdf_page(pdf: pypdfium2.PdfDocument, page_index: int) -> str:
    """Render one page of pdf to an image and return its OCR'd text."""
    page = pdf[page_index]
    try:
        bitmap = page.render(scale=OCR_RENDER_DPI / 72)
        try:
            return _ocr_image(bitmap.to_pil())
        finally:
            bitmap.close()
    finally:
        page.close()


def extract_text_from_pdf(pdf_path: str | Path) -> str:
    """Return the raw text of every page in pdf_path, joined by newlines.

    Pages with little or no embedded text (e.g. scans) are rendered to an
    image and OCR'd instead.
    """
    pdf_path = Path(pdf_path)
    page_texts = []
    rendered_pdf = None  # opened lazily, only if some page needs OCR
    try:
        with pdfplumber.open(pdf_path) as pdf:
            for index, page in enumerate(pdf.pages):
                text = page.extract_text() or ""
                if len("".join(text.split())) < MIN_PAGE_TEXT_CHARS:
                    if rendered_pdf is None:
                        rendered_pdf = pypdfium2.PdfDocument(pdf_path)
                    ocr_text = _ocr_pdf_page(rendered_pdf, index)
                    if ocr_text.strip():
                        text = ocr_text
                page_texts.append(text)
    finally:
        if rendered_pdf is not None:
            rendered_pdf.close()
    return "\n".join(page_texts)


def extract_text_from_docx(docx_path: str | Path) -> str:
    """Return the raw text of every paragraph in docx_path, joined by newlines."""
    document = Document(Path(docx_path))
    return "\n".join(paragraph.text for paragraph in document.paragraphs)


def extract_text_from_txt(txt_path: str | Path) -> str:
    """Return the raw contents of txt_path."""
    return Path(txt_path).read_text()


def _ocr_image(image: Image.Image) -> str:
    """Return the OCR'd text found in an in-memory image."""
    return pytesseract.image_to_string(image)


def extract_text_from_image(image_path: str | Path) -> str:
    """Return the OCR'd text found in image_path."""
    with Image.open(Path(image_path)) as image:
        return _ocr_image(image)


EXTRACTORS = {
    ".pdf": extract_text_from_pdf,
    ".docx": extract_text_from_docx,
    ".txt": extract_text_from_txt,
    ".png": extract_text_from_image,
    ".jpg": extract_text_from_image,
    ".jpeg": extract_text_from_image,
}


def extract_text(file_path: str | Path) -> str:
    """Return the raw text of file_path, dispatching on its extension."""
    file_path = Path(file_path)
    extractor = EXTRACTORS.get(file_path.suffix.lower())
    if extractor is None:
        raise ValueError(
            f"Unsupported file extension {file_path.suffix!r}; "
            f"expected one of {sorted(EXTRACTORS)}"
        )
    return extractor(file_path)


if __name__ == "__main__":
    import sys

    if len(sys.argv) != 2:
        print("Usage: python extract_text.py <path-to-file>")
        sys.exit(1)

    print(extract_text(sys.argv[1]))
