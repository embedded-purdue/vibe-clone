from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()

class DocumentTextMock(BaseModel):
    document_id: str
    text: str

@router.get("/documents/{document_id}/text", response_model=DocumentTextMock)
async def get_mock_document_text(document_id: str):
    """
    Mock endpoint for Person 3 to develop against.
    Returns simulated extracted text for a given document_id.
    """
    return DocumentTextMock(
        document_id=document_id,
        text="CS 18000 Homework 2 is due September 20..."
    )
