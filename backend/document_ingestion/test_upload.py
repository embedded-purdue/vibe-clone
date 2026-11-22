import os
import pytest
from unittest import mock
from fastapi.testclient import TestClient
from main import app

# FastAPI's TestClient uses the requests library interface under the hood.
# It allows us to test the FastAPI app directly without needing to start a live server.
client = TestClient(app)

# Ensure the uploads directory exists before running tests
@pytest.fixture(autouse=True)
def setup_upload_dir():
    os.makedirs("uploads", exist_ok=True)
    yield

def test_successful_upload():
    """Test a valid file with standard content returns 200 OK."""
    file_content = b"This is a test file for the successful upload case."
    files = {"file": ("test_file.txt", file_content, "text/plain")}
    
    response = client.post("/api/upload", files=files)
    
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data["filename"] == "test_file.txt"
    assert data["file_type"] == ".txt"
    assert data["status"] == "uploaded"
    assert "document_id" in data
    assert "storage_path" in data

def test_missing_file():
    """Test an empty request with no file attached returns 400 Bad Request."""
    # Sending a post request without 'files'
    response = client.post("/api/upload")
    
    assert response.status_code == 400, f"Expected 400, got {response.status_code}"
    data = response.json()
    assert data["detail"] == "No file was uploaded"

def test_unsupported_file_type():
    """Test a file with an extension not in the allowed list returns 415 Unsupported Media Type."""
    file_content = b"print('Hello, world!')"
    # Using an unallowed extension like .exe
    files = {"file": ("malicious.exe", file_content, "application/x-msdownload")}
    
    response = client.post("/api/upload", files=files)
    
    assert response.status_code == 415, f"Expected 415, got {response.status_code}"
    data = response.json()
    assert data["detail"] == "File type not supported. Allowed: pdf, docx, doc, png, jpg, jpeg, txt"

# We use mock.patch to temporarily lower the max file size limit in the route
# to 10 bytes, so we can test the file size limit logic without actually 
# uploading a 1GB file in our tests.
@mock.patch("routes.upload.MAX_FILE_SIZE_BYTES", 10)
def test_file_too_large():
    """Test a file that exceeds the maximum size limit returns 413 Payload Too Large."""
    # This content is 34 bytes, which exceeds our mocked limit of 10 bytes
    file_content = b"This file is too large for the mock limit!"
    files = {"file": ("large_test.txt", file_content, "text/plain")}
    
    response = client.post("/api/upload", files=files)
    
    assert response.status_code == 413, f"Expected 413, got {response.status_code}"
    data = response.json()
    assert data["detail"] == "File exceeds 1GB size limit"
