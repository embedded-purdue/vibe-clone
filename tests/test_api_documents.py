from fastapi.testclient import TestClient


def test_upload_document_success(client: TestClient, sample_txt_file):
    filename, content, mime = sample_txt_file
    files = {"file": (filename, content, mime)}

    response = client.post("/api/v1/documents/upload", files=files)
    assert response.status_code == 201
    data = response.json()
    assert data["document_id"] is not None
    assert data["filename"] == filename
    assert data["file_type"] == "txt"
    assert data["status"] == "uploaded"


def test_upload_document_prompt_alias(client: TestClient, sample_txt_file):
    filename, content, mime = sample_txt_file
    files = {"file": (filename, content, mime)}

    # Tests POST /documents prompt alias
    response = client.post("/documents", files=files)
    assert response.status_code == 201
    data = response.json()
    assert data["document_id"] is not None


def test_upload_invalid_file_extension(client: TestClient):
    files = {"file": ("malicious.exe", b"fake binary", "application/octet-stream")}
    response = client.post("/api/v1/documents/upload", files=files)
    assert response.status_code == 400
    assert "Unsupported file type" in response.json()["error"]["message"]


def test_get_document_not_found(client: TestClient):
    response = client.get("/api/v1/documents/non-existent-uuid")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "DOCUMENT_NOT_FOUND"


def test_document_step_by_step_lifecycle(client: TestClient, sample_txt_file):
    # Step 1: Upload (Person 1)
    filename, content, mime = sample_txt_file
    upload_res = client.post("/api/v1/documents/upload", files={"file": (filename, content, mime)})
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["document_id"]

    # Step 2: Extract text (Person 2)
    extract_res = client.post(f"/api/v1/documents/{doc_id}/extract")
    assert extract_res.status_code == 200
    extract_data = extract_res.json()
    assert extract_data["document_id"] == doc_id
    assert extract_data["char_count"] > 0

    # Verify extraction content query
    get_extract = client.get(f"/api/v1/documents/{doc_id}/extract")
    assert get_extract.status_code == 200
    assert "CS 18000" in get_extract.json()["full_text"]

    # Step 3: Analyze with AI agent (Person 3)
    analyze_res = client.post(f"/api/v1/documents/{doc_id}/analyze")
    assert analyze_res.status_code == 200
    ai_data = analyze_res.json()
    assert ai_data["course"]["code"] == "CS 18000"
    assert len(ai_data["events"]) > 0

    # Step 4: Query events from document
    events_res = client.get(f"/api/v1/documents/{doc_id}/events")
    assert events_res.status_code == 200
    events = events_res.json()
    assert len(events) == len(ai_data["events"])
