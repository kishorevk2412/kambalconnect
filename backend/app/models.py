"""Pydantic v2 schemas for KambalConnect API."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

UrgencyLevel = Literal["critical", "high", "normal"]
NeedStatus = Literal["open", "partial", "claimed", "fulfilled"]
PledgeStatus = Literal["pledged", "delivered", "cancelled"]
ItemType = Literal["blankets", "meals", "jackets", "shelter", "medical", "tea"]
VehicleType = Literal["scooter", "car", "tempo"]


class NeedItem(BaseModel):
    id: str
    city: str
    landmark: str
    description: str
    lat: float
    lng: float
    people_count: int = Field(ge=1)
    urgency: UrgencyLevel
    items_needed: list[str]
    blankets_needed: int = Field(ge=0, default=0)
    blankets_pledged: int = Field(ge=0, default=0)
    meals_needed: int = Field(ge=0, default=0)
    meals_pledged: int = Field(ge=0, default=0)
    status: NeedStatus = "open"
    source_message: str = ""
    ai_suggested_action: str = ""
    reporter_name: str = "Community Spotter"
    ai_engine: str = "manual"
    verified: bool = False
    created_at: str
    updated_at: str


class NeedCreate(BaseModel):
    city: str = Field(min_length=2, max_length=60)
    landmark: str = Field(min_length=2, max_length=140)
    description: str = Field(min_length=4, max_length=600)
    lat: float = Field(ge=6.0, le=38.0)
    lng: float = Field(ge=68.0, le=98.0)
    people_count: int = Field(ge=1, le=500, default=1)
    urgency: UrgencyLevel = "high"
    items_needed: list[str] = Field(default_factory=lambda: ["blankets"])
    blankets_needed: int = Field(ge=0, le=1000, default=0)
    meals_needed: int = Field(ge=0, le=1000, default=0)
    source_message: str = Field(default="", max_length=1000)
    ai_suggested_action: str = Field(default="", max_length=500)
    reporter_name: str = Field(default="Community Spotter", max_length=80)
    ai_engine: str = Field(default="manual", max_length=60)


class ShelterItem(BaseModel):
    id: str
    city: str
    name: str
    address: str
    operator: str
    lat: float
    lng: float
    capacity: int = Field(ge=1)
    occupied: int = Field(ge=0)
    blankets_stock: int = Field(ge=0)
    meals_available: int = Field(ge=0, default=0)
    tags: list[str] = Field(default_factory=list)
    contact: str
    hours: str = "Open 24×7"
    updated_at: str


class ShelterUpdate(BaseModel):
    occupied: int | None = Field(default=None, ge=0, le=5000)
    blankets_stock: int | None = Field(default=None, ge=0, le=5000)
    meals_available: int | None = Field(default=None, ge=0, le=5000)


class PledgeItem(BaseModel):
    id: str
    need_id: str
    city: str
    landmark: str
    donor_name: str
    donor_phone: str = ""
    blankets_count: int = Field(ge=0, default=0)
    meals_count: int = Field(ge=0, default=0)
    note: str = ""
    status: PledgeStatus = "pledged"
    created_at: str
    delivered_at: str | None = None


class PledgeCreate(BaseModel):
    need_id: str = Field(min_length=2)
    donor_name: str = Field(min_length=2, max_length=80)
    donor_phone: str = Field(default="", max_length=30)
    blankets_count: int = Field(ge=0, le=500, default=0)
    meals_count: int = Field(ge=0, le=500, default=0)
    note: str = Field(default="", max_length=300)


class PledgeDeliver(BaseModel):
    note: str = Field(default="", max_length=300)


class AITriageRequest(BaseModel):
    message: str = Field(min_length=4, max_length=1200)
    preferred_city: str | None = None


class AITriageResponse(BaseModel):
    city: str
    landmark: str
    description: str
    lat: float
    lng: float
    people_count: int
    urgency: UrgencyLevel
    items_needed: list[str]
    blankets_needed: int
    meals_needed: int
    suggested_action: str
    detected_language: str
    confidence: float
    engine: str
    reasoning: str


class AIDrivePlanRequest(BaseModel):
    city: str
    vehicle: VehicleType = "car"
    available_blankets: int = Field(ge=0, le=500, default=25)
    available_meals: int = Field(ge=0, le=500, default=30)


class DriveStop(BaseModel):
    order: int
    need_id: str
    landmark: str
    urgency: UrgencyLevel
    people_count: int
    deliver_blankets: int
    deliver_meals: int
    action_tip: str
    lat: float
    lng: float


class AIDrivePlanResponse(BaseModel):
    city: str
    vehicle: VehicleType
    summary: str
    estimated_duration_minutes: int
    estimated_distance_km: float
    total_people_helped: int
    stops: list[DriveStop]
    packing_checklist: list[str]
    safety_tips: list[str]
    whatsapp_brief: str
    engine: str


class CityStat(BaseModel):
    city: str
    open_needs: int
    critical_needs: int
    blankets_needed: int
    blankets_pledged: int
    available_beds: int
    total_beds: int


class ImpactStats(BaseModel):
    total_needs: int
    open_needs: int
    partial_needs: int
    claimed_or_fulfilled: int
    critical_open: int
    blankets_needed_total: int
    blankets_pledged_total: int
    blankets_delivered_total: int
    meals_served_total: int
    total_shelter_beds: int
    available_shelter_beds: int
    shelters_count: int
    active_pledges: int
    cities: list[CityStat]
