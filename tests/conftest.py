import io
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.storage.document_store import get_document_store

SAMPLE_SYLLABUS_TXT = """
CS 18000: Problem Solving and Object-Oriented Programming
Instructor: Prof. Gustavo Rodriguez
Term: Fall 2026
Location: Lawson Computer Science Building (LWSN) B151
Office Hours: Tuesdays and Thursdays 2:00 PM - 4:00 PM in LWSN 3151

Course Overview:
This course introduces the fundamentals of computer programming and problem solving using Java.

Grading Policy:
- Programming Assignments: 30%
- Midterm Exams (2): 40%
- Final Exam: 30%
Late submissions will incur a 10% penalty per day up to 3 days.

Course Schedule & Important Deadlines:
Homework 1: Due September 18, 2026 at 11:59 PM
Homework 2: Due September 25, 2026 at 11:59 PM
Midterm 1: 2026-10-05 at 19:00 in Elliott Hall of Music
Homework 3: Due October 16, 2026 at 11:59 PM
Midterm 2: 2026-11-09 at 19:00 in Elliott Hall of Music
Project 1: Due November 20, 2026 at 11:59 PM
Final Exam: 2026-12-14 at 08:00 in Lambert Fieldhouse
"""


@pytest.fixture(autouse=True)
def clean_document_store():
    """Reset the in-memory document store before every test."""
    store = get_document_store()
    store.clear()
    yield store
    store.clear()


@pytest.fixture
def client():
    """Synchronous test client for FastAPI endpoints."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def sample_txt_file():
    """Returns a file tuple ready for multipart upload: (filename, bytes, content_type)."""
    return (
        "cs180_syllabus.txt",
        SAMPLE_SYLLABUS_TXT.encode("utf-8"),
        "text/plain",
    )


@pytest.fixture
def sample_pdf_file():
    """Returns a simulated PDF syllabus file tuple."""
    # A lightweight binary header + text content to simulate a PDF
    pdf_bytes = b"%PDF-1.4\n" + SAMPLE_SYLLABUS_TXT.encode("utf-8") + b"\n%%EOF"
    return (
        "cs180_syllabus.pdf",
        pdf_bytes,
        "application/pdf",
    )
