from fastapi import APIRouter
from app.api.v1.documents import router as documents_router
from app.api.v1.pipeline import router as pipeline_router
from app.api.v1.events import router as events_router
from app.api.v1.reminders import router as reminders_router

api_v1_router = APIRouter(prefix="/v1")
api_v1_router.include_router(documents_router)
api_v1_router.include_router(pipeline_router)
api_v1_router.include_router(events_router)
api_v1_router.include_router(reminders_router)
