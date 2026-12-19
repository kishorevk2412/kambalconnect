"""Data storage layer: Amazon DynamoDB (production AWS) with automatic local JSON fallback."""

from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

from .config import Settings
from .models import CityStat, ImpactStats, NeedCreate, PledgeCreate, ShelterUpdate
from .seed_data import get_seed_needs, get_seed_pledges, get_seed_shelters


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _to_dynamo(value: Any) -> Any:
    """Convert floats recursively to Decimal for DynamoDB serialization."""
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_dynamo(v) for v in value]
    return value


def _from_dynamo(value: Any) -> Any:
    """Convert Decimal values from DynamoDB back to native int/float."""
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _from_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_dynamo(v) for v in value]
    return value


def _recompute_need_status(need: dict) -> str:
    blankets_needed = max(0, int(need.get("blankets_needed", 0)))
    blankets_pledged = max(0, int(need.get("blankets_pledged", 0)))
    meals_needed = max(0, int(need.get("meals_needed", 0)))
    meals_pledged = max(0, int(need.get("meals_pledged", 0)))

    total_needed = blankets_needed + meals_needed
    total_pledged = min(blankets_pledged, blankets_needed) + min(meals_pledged, meals_needed)

    if total_needed == 0:
        return need.get("status", "open")
    if total_pledged >= total_needed:
        return "claimed"
    if total_pledged > 0:
        return "partial"
    return "open"


class BaseStore:
    def list_needs(self, city: str | None = None, urgency: str | None = None, status: str | None = None) -> list[dict]:
        raise NotImplementedError

    def get_need(self, need_id: str) -> dict | None:
        raise NotImplementedError

    def create_need(self, payload: NeedCreate) -> dict:
        raise NotImplementedError

    def list_shelters(self, city: str | None = None) -> list[dict]:
        raise NotImplementedError

    def update_shelter(self, shelter_id: str, payload: ShelterUpdate) -> dict | None:
        raise NotImplementedError

    def list_pledges(self, city: str | None = None) -> list[dict]:
        raise NotImplementedError

    def create_pledge(self, payload: PledgeCreate) -> tuple[dict, dict]:
        raise NotImplementedError

    def deliver_pledge(self, pledge_id: str, note: str = "") -> tuple[dict, dict | None]:
        raise NotImplementedError

    def get_stats(self) -> ImpactStats:
        needs = self.list_needs()
        shelters = self.list_shelters()
        pledges = self.list_pledges()

        city_names = sorted({n["city"] for n in needs} | {s["city"] for s in shelters})
        city_stats: list[CityStat] = []
        for city in city_names:
            c_needs = [n for n in needs if n["city"] == city]
            c_shelters = [s for s in shelters if s["city"] == city]
            total_beds = sum(int(s.get("capacity", 0)) for s in c_shelters)
            occupied_beds = sum(int(s.get("occupied", 0)) for s in c_shelters)
            city_stats.append(
                CityStat(
                    city=city,
                    open_needs=sum(1 for n in c_needs if n.get("status") in {"open", "partial"}),
                    critical_needs=sum(
                        1 for n in c_needs if n.get("urgency") == "critical" and n.get("status") in {"open", "partial"}
                    ),
                    blankets_needed=sum(int(n.get("blankets_needed", 0)) for n in c_needs),
                    blankets_pledged=sum(int(n.get("blankets_pledged", 0)) for n in c_needs),
                    available_beds=max(0, total_beds - occupied_beds),
                    total_beds=total_beds,
                )
            )

        city_stats.sort(key=lambda c: (-c.critical_needs, -c.open_needs, c.city))
        total_beds = sum(int(s.get("capacity", 0)) for s in shelters)
        occupied_beds = sum(int(s.get("occupied", 0)) for s in shelters)

        return ImpactStats(
            total_needs=len(needs),
            open_needs=sum(1 for n in needs if n.get("status") == "open"),
            partial_needs=sum(1 for n in needs if n.get("status") == "partial"),
            claimed_or_fulfilled=sum(1 for n in needs if n.get("status") in {"claimed", "fulfilled"}),
            critical_open=sum(
                1 for n in needs if n.get("urgency") == "critical" and n.get("status") in {"open", "partial"}
            ),
            blankets_needed_total=sum(int(n.get("blankets_needed", 0)) for n in needs),
            blankets_pledged_total=sum(int(n.get("blankets_pledged", 0)) for n in needs),
            blankets_delivered_total=sum(
                int(p.get("blankets_count", 0)) for p in pledges if p.get("status") == "delivered"
            ),
            meals_served_total=sum(
                int(p.get("meals_count", 0)) for p in pledges if p.get("status") == "delivered"
            ),
            total_shelter_beds=total_beds,
            available_shelter_beds=max(0, total_beds - occupied_beds),
            shelters_count=len(shelters),
            active_pledges=sum(1 for p in pledges if p.get("status") == "pledged"),
            cities=city_stats,
        )


def _filter_needs(
    needs: list[dict], city: str | None = None, urgency: str | None = None, status: str | None = None
) -> list[dict]:
    items = needs
    if city and city.lower() != "all":
        items = [n for n in items if n.get("city", "").lower() == city.lower()]
    if urgency and urgency.lower() != "all":
        items = [n for n in items if n.get("urgency", "").lower() == urgency.lower()]
    if status and status.lower() != "all":
        items = [n for n in items if n.get("status", "").lower() == status.lower()]

    urgency_order = {"critical": 0, "high": 1, "normal": 2}
    status_order = {"open": 0, "partial": 1, "claimed": 2, "fulfilled": 3}
    return sorted(
        items,
        key=lambda n: (
            status_order.get(n.get("status", "open"), 9),
            urgency_order.get(n.get("urgency", "normal"), 9),
            n.get("created_at", ""),
        ),
    )


class LocalJSONStore(BaseStore):
    """Thread-safe local JSON persistence for zero-cost Demo Mode and tests."""

    def __init__(self, path: str) -> None:
        self._path = Path(path)
        self._lock = threading.RLock()
        self._ensure_seeded()

    def _ensure_seeded(self) -> None:
        with self._lock:
            if self._path.exists():
                return
            self._path.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "needs": get_seed_needs(),
                "shelters": get_seed_shelters(),
                "pledges": get_seed_pledges(),
            }
            self._write(data)

    def _read(self) -> dict:
        if not self._path.exists():
            self._ensure_seeded()
        with self._path.open("r", encoding="utf-8") as f:
            return json.load(f)

    def _write(self, data: dict) -> None:
        tmp = self._path.with_suffix(".tmp")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        tmp.replace(self._path)

    def list_needs(self, city: str | None = None, urgency: str | None = None, status: str | None = None) -> list[dict]:
        with self._lock:
            return _filter_needs(self._read()["needs"], city=city, urgency=urgency, status=status)

    def get_need(self, need_id: str) -> dict | None:
        with self._lock:
            return next((n for n in self._read()["needs"] if n["id"] == need_id), None)

    def create_need(self, payload: NeedCreate) -> dict:
        now = _utc_now()
        blankets_needed = payload.blankets_needed
        if blankets_needed == 0 and "blankets" in payload.items_needed:
            blankets_needed = payload.people_count
        meals_needed = payload.meals_needed
        if meals_needed == 0 and ("meals" in payload.items_needed or "tea" in payload.items_needed):
            meals_needed = payload.people_count

        item = {
            "id": f"need-{uuid.uuid4().hex[:8]}",
            "city": payload.city,
            "landmark": payload.landmark,
            "description": payload.description,
            "lat": round(payload.lat, 5),
            "lng": round(payload.lng, 5),
            "people_count": payload.people_count,
            "urgency": payload.urgency,
            "items_needed": payload.items_needed or ["blankets"],
            "blankets_needed": blankets_needed,
            "blankets_pledged": 0,
            "meals_needed": meals_needed,
            "meals_pledged": 0,
            "status": "open",
            "source_message": payload.source_message,
            "ai_suggested_action": payload.ai_suggested_action,
            "reporter_name": payload.reporter_name or "Community Spotter",
            "ai_engine": payload.ai_engine,
            "verified": False,
            "created_at": now,
            "updated_at": now,
        }
        with self._lock:
            data = self._read()
            data["needs"].insert(0, item)
            self._write(data)
        return item

    def list_shelters(self, city: str | None = None) -> list[dict]:
        with self._lock:
            shelters = self._read()["shelters"]
        if city and city.lower() != "all":
            shelters = [s for s in shelters if s.get("city", "").lower() == city.lower()]
        return sorted(shelters, key=lambda s: (s.get("city", ""), s.get("name", "")))

    def update_shelter(self, shelter_id: str, payload: ShelterUpdate) -> dict | None:
        with self._lock:
            data = self._read()
            for shelter in data["shelters"]:
                if shelter["id"] == shelter_id:
                    if payload.occupied is not None:
                        shelter["occupied"] = min(payload.occupied, shelter["capacity"])
                    if payload.blankets_stock is not None:
                        shelter["blankets_stock"] = payload.blankets_stock
                    if payload.meals_available is not None:
                        shelter["meals_available"] = payload.meals_available
                    shelter["updated_at"] = _utc_now()
                    self._write(data)
                    return shelter
        return None

    def list_pledges(self, city: str | None = None) -> list[dict]:
        with self._lock:
            pledges = self._read()["pledges"]
        if city and city.lower() != "all":
            pledges = [p for p in pledges if p.get("city", "").lower() == city.lower()]
        return sorted(pledges, key=lambda p: p.get("created_at", ""), reverse=True)

    def create_pledge(self, payload: PledgeCreate) -> tuple[dict, dict]:
        if payload.blankets_count == 0 and payload.meals_count == 0:
            raise ValueError("Please pledge at least 1 blanket or 1 meal.")

        with self._lock:
            data = self._read()
            need = next((n for n in data["needs"] if n["id"] == payload.need_id), None)
            if not need:
                raise KeyError(f"Need '{payload.need_id}' not found.")

            now = _utc_now()
            pledge = {
                "id": f"plg-{uuid.uuid4().hex[:8]}",
                "need_id": need["id"],
                "city": need["city"],
                "landmark": need["landmark"],
                "donor_name": payload.donor_name,
                "donor_phone": payload.donor_phone,
                "blankets_count": payload.blankets_count,
                "meals_count": payload.meals_count,
                "note": payload.note,
                "status": "pledged",
                "created_at": now,
                "delivered_at": None,
            }
            need["blankets_pledged"] = int(need.get("blankets_pledged", 0)) + payload.blankets_count
            need["meals_pledged"] = int(need.get("meals_pledged", 0)) + payload.meals_count
            need["status"] = _recompute_need_status(need)
            need["updated_at"] = now

            data["pledges"].insert(0, pledge)
            self._write(data)
            return pledge, need

    def deliver_pledge(self, pledge_id: str, note: str = "") -> tuple[dict, dict | None]:
        with self._lock:
            data = self._read()
            pledge = next((p for p in data["pledges"] if p["id"] == pledge_id), None)
            if not pledge:
                raise KeyError(f"Pledge '{pledge_id}' not found.")

            now = _utc_now()
            pledge["status"] = "delivered"
            pledge["delivered_at"] = now
            if note:
                pledge["note"] = f"{pledge.get('note', '').strip()} | Verified: {note}".strip(" |")

            need = next((n for n in data["needs"] if n["id"] == pledge["need_id"]), None)
            if need:
                # If all pledges for this need are delivered and quantity is covered, mark fulfilled
                need_pledges = [p for p in data["pledges"] if p["need_id"] == need["id"] and p["status"] != "cancelled"]
                all_delivered = all(p["status"] == "delivered" for p in need_pledges)
                covered = (
                    int(need.get("blankets_pledged", 0)) >= int(need.get("blankets_needed", 0))
                    and int(need.get("meals_pledged", 0)) >= int(need.get("meals_needed", 0))
                )
                if covered and all_delivered:
                    need["status"] = "fulfilled"
                    need["verified"] = True
                need["updated_at"] = now

            self._write(data)
            return pledge, need


class DynamoDBStore(BaseStore):
    """Amazon DynamoDB storage adapter for production AWS Lambda deployment."""

    def __init__(self, settings: Settings) -> None:
        import boto3  # Imported lazily so local dev works without extra overhead

        self._ddb = boto3.resource("dynamodb", region_name=settings.aws_region)
        self._needs = self._ddb.Table(settings.needs_table)
        self._shelters = self._ddb.Table(settings.shelters_table)
        self._pledges = self._ddb.Table(settings.pledges_table)
        self._seed_if_empty()

    def _seed_if_empty(self) -> None:
        """Auto-seed tables on first cold start so a fresh AWS deploy looks rich immediately."""
        existing = self._needs.scan(Limit=1).get("Items", [])
        if not existing:
            for item in get_seed_needs():
                self._needs.put_item(Item=_to_dynamo(item))
        existing_shelters = self._shelters.scan(Limit=1).get("Items", [])
        if not existing_shelters:
            for item in get_seed_shelters():
                self._shelters.put_item(Item=_to_dynamo(item))
        existing_pledges = self._pledges.scan(Limit=1).get("Items", [])
        if not existing_pledges:
            for item in get_seed_pledges():
                self._pledges.put_item(Item=_to_dynamo(item))

    @staticmethod
    def _scan_all(table: Any) -> list[dict]:
        items: list[dict] = []
        resp = table.scan()
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = table.scan(ExclusiveStartKey=resp["LastEvaluatedKey"])
            items.extend(resp.get("Items", []))
        return [_from_dynamo(i) for i in items]

    def list_needs(self, city: str | None = None, urgency: str | None = None, status: str | None = None) -> list[dict]:
        return _filter_needs(self._scan_all(self._needs), city=city, urgency=urgency, status=status)

    def get_need(self, need_id: str) -> dict | None:
        resp = self._needs.get_item(Key={"id": need_id})
        item = resp.get("Item")
        return _from_dynamo(item) if item else None

    def create_need(self, payload: NeedCreate) -> dict:
        now = _utc_now()
        blankets_needed = payload.blankets_needed
        if blankets_needed == 0 and "blankets" in payload.items_needed:
            blankets_needed = payload.people_count
        meals_needed = payload.meals_needed
        if meals_needed == 0 and ("meals" in payload.items_needed or "tea" in payload.items_needed):
            meals_needed = payload.people_count

        item = {
            "id": f"need-{uuid.uuid4().hex[:8]}",
            "city": payload.city,
            "landmark": payload.landmark,
            "description": payload.description,
            "lat": round(payload.lat, 5),
            "lng": round(payload.lng, 5),
            "people_count": payload.people_count,
            "urgency": payload.urgency,
            "items_needed": payload.items_needed or ["blankets"],
            "blankets_needed": blankets_needed,
            "blankets_pledged": 0,
            "meals_needed": meals_needed,
            "meals_pledged": 0,
            "status": "open",
            "source_message": payload.source_message,
            "ai_suggested_action": payload.ai_suggested_action,
            "reporter_name": payload.reporter_name or "Community Spotter",
            "ai_engine": payload.ai_engine,
            "verified": False,
            "created_at": now,
            "updated_at": now,
        }
        self._needs.put_item(Item=_to_dynamo(item))
        return item

    def list_shelters(self, city: str | None = None) -> list[dict]:
        shelters = self._scan_all(self._shelters)
        if city and city.lower() != "all":
            shelters = [s for s in shelters if s.get("city", "").lower() == city.lower()]
        return sorted(shelters, key=lambda s: (s.get("city", ""), s.get("name", "")))

    def update_shelter(self, shelter_id: str, payload: ShelterUpdate) -> dict | None:
        resp = self._shelters.get_item(Key={"id": shelter_id})
        item = resp.get("Item")
        if not item:
            return None
        shelter = _from_dynamo(item)
        if payload.occupied is not None:
            shelter["occupied"] = min(payload.occupied, int(shelter["capacity"]))
        if payload.blankets_stock is not None:
            shelter["blankets_stock"] = payload.blankets_stock
        if payload.meals_available is not None:
            shelter["meals_available"] = payload.meals_available
        shelter["updated_at"] = _utc_now()
        self._shelters.put_item(Item=_to_dynamo(shelter))
        return shelter

    def list_pledges(self, city: str | None = None) -> list[dict]:
        pledges = self._scan_all(self._pledges)
        if city and city.lower() != "all":
            pledges = [p for p in pledges if p.get("city", "").lower() == city.lower()]
        return sorted(pledges, key=lambda p: p.get("created_at", ""), reverse=True)

    def create_pledge(self, payload: PledgeCreate) -> tuple[dict, dict]:
        if payload.blankets_count == 0 and payload.meals_count == 0:
            raise ValueError("Please pledge at least 1 blanket or 1 meal.")
        need = self.get_need(payload.need_id)
        if not need:
            raise KeyError(f"Need '{payload.need_id}' not found.")

        now = _utc_now()
        pledge = {
            "id": f"plg-{uuid.uuid4().hex[:8]}",
            "need_id": need["id"],
            "city": need["city"],
            "landmark": need["landmark"],
            "donor_name": payload.donor_name,
            "donor_phone": payload.donor_phone,
            "blankets_count": payload.blankets_count,
            "meals_count": payload.meals_count,
            "note": payload.note,
            "status": "pledged",
            "created_at": now,
            "delivered_at": None,
        }
        need["blankets_pledged"] = int(need.get("blankets_pledged", 0)) + payload.blankets_count
        need["meals_pledged"] = int(need.get("meals_pledged", 0)) + payload.meals_count
        need["status"] = _recompute_need_status(need)
        need["updated_at"] = now

        self._pledges.put_item(Item=_to_dynamo(pledge))
        self._needs.put_item(Item=_to_dynamo(need))
        return pledge, need

    def deliver_pledge(self, pledge_id: str, note: str = "") -> tuple[dict, dict | None]:
        resp = self._pledges.get_item(Key={"id": pledge_id})
        raw = resp.get("Item")
        if not raw:
            raise KeyError(f"Pledge '{pledge_id}' not found.")
        pledge = _from_dynamo(raw)
        now = _utc_now()
        pledge["status"] = "delivered"
        pledge["delivered_at"] = now
        if note:
            pledge["note"] = f"{pledge.get('note', '').strip()} | Verified: {note}".strip(" |")
        self._pledges.put_item(Item=_to_dynamo(pledge))

        need = self.get_need(pledge["need_id"])
        if need:
            all_pledges = [
                p for p in self._scan_all(self._pledges) if p.get("need_id") == need["id"] and p.get("status") != "cancelled"
            ]
            all_delivered = all(p.get("status") == "delivered" for p in all_pledges)
            covered = (
                int(need.get("blankets_pledged", 0)) >= int(need.get("blankets_needed", 0))
                and int(need.get("meals_pledged", 0)) >= int(need.get("meals_needed", 0))
            )
            if covered and all_delivered:
                need["status"] = "fulfilled"
                need["verified"] = True
            need["updated_at"] = now
            self._needs.put_item(Item=_to_dynamo(need))
        return pledge, need


def build_store(settings: Settings) -> BaseStore:
    if settings.use_mock_aws:
        return LocalJSONStore(settings.local_store_path)
    return DynamoDBStore(settings)
