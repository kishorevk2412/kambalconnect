"""FastAPI application and AWS Lambda (Mangum) entry point for KambalConnect."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .ai import build_drive_plan, run_ai_triage
from .config import get_settings
from .models import (
    AIDrivePlanRequest,
    AIDrivePlanResponse,
    AITriageRequest,
    AITriageResponse,
    ImpactStats,
    NeedCreate,
    NeedItem,
    PledgeCreate,
    PledgeDeliver,
    PledgeItem,
    ShelterItem,
    ShelterUpdate,
)
from .seed_data import CITY_CENTERS
from .storage import build_store

settings = get_settings()
store = build_store(settings)

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Hyperlocal Cold-Wave Relief & Night Shelter Coordinator powered by AWS Lambda, DynamoDB, and Amazon Bedrock.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "mode": "demo" if settings.use_mock_aws else "aws-production",
        "storage_backend": settings.storage_backend,
        "ai_backend": settings.ai_backend,
        "aws_region": settings.aws_region,
        "bedrock_model_id": settings.bedrock_model_id,
    }


@app.get("/api/cities")
def list_cities() -> list[dict[str, Any]]:
    return [
        {"name": name, "lat": coords[0], "lng": coords[1]}
        for name, coords in CITY_CENTERS.items()
    ]


@app.get("/api/stats", response_model=ImpactStats)
def get_stats() -> ImpactStats:
    return store.get_stats()


@app.get("/api/needs", response_model=list[NeedItem])
def list_needs(
    city: str | None = Query(default=None),
    urgency: str | None = Query(default=None),
    status: str | None = Query(default=None),
) -> list[dict]:
    return store.list_needs(city=city, urgency=urgency, status=status)


@app.get("/api/needs/{need_id}", response_model=NeedItem)
def get_need(need_id: str) -> dict:
    item = store.get_need(need_id)
    if not item:
        raise HTTPException(status_code=404, detail="Need report not found.")
    return item


@app.post("/api/needs", response_model=NeedItem, status_code=201)
def create_need(payload: NeedCreate) -> dict:
    return store.create_need(payload)


@app.get("/api/shelters", response_model=list[ShelterItem])
def list_shelters(city: str | None = Query(default=None)) -> list[dict]:
    return store.list_shelters(city=city)


@app.patch("/api/shelters/{shelter_id}", response_model=ShelterItem)
def update_shelter(shelter_id: str, payload: ShelterUpdate) -> dict:
    updated = store.update_shelter(shelter_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail="Shelter not found.")
    return updated


@app.get("/api/pledges", response_model=list[PledgeItem])
def list_pledges(city: str | None = Query(default=None)) -> list[dict]:
    return store.list_pledges(city=city)


@app.post("/api/pledges", status_code=201)
def create_pledge(payload: PledgeCreate) -> dict[str, Any]:
    try:
        pledge, need = store.create_pledge(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"pledge": pledge, "need": need}


@app.patch("/api/pledges/{pledge_id}/deliver")
def deliver_pledge(pledge_id: str, payload: PledgeDeliver | None = None) -> dict[str, Any]:
    note = payload.note if payload else ""
    try:
        pledge, need = store.deliver_pledge(pledge_id, note=note)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"pledge": pledge, "need": need}


@app.post("/api/ai/triage", response_model=AITriageResponse)
def ai_triage(payload: AITriageRequest) -> AITriageResponse:
    return run_ai_triage(settings, payload.message, preferred_city=payload.preferred_city)


@app.post("/api/ai/drive-plan", response_model=AIDrivePlanResponse)
def ai_drive_plan(payload: AIDrivePlanRequest) -> AIDrivePlanResponse:
    city_needs = store.list_needs(city=payload.city)
    city_shelters = store.list_shelters(city=payload.city)
    return build_drive_plan(settings, payload, city_needs, city_shelters)


# Serve static frontend both locally and on AWS Lambda (HTTPS via API Gateway)
_CANDIDATE_FRONTENDS = [
    Path(__file__).resolve().parent.parent / "frontend",        # AWS Lambda bundle (/var/task/frontend)
    Path(__file__).resolve().parent.parent.parent / "frontend", # Local repo layout
]
FRONTEND_DIR = next((p for p in _CANDIDATE_FRONTENDS if p.is_dir()), _CANDIDATE_FRONTENDS[-1])
if settings.serve_frontend and FRONTEND_DIR.is_dir():
    @app.get("/", include_in_schema=False)
    def serve_index() -> FileResponse:
        return FileResponse(FRONTEND_DIR / "index.html")

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


# AWS Lambda handler via Mangum (lazy import so local dev works even without mangum)
try:
    from mangum import Mangum

    handler = Mangum(app, lifespan="off")
except ImportError:  # pragma: no cover
    handler = None
