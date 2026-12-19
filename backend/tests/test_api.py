"""Integration smoke tests for KambalConnect FastAPI endpoints."""

from __future__ import annotations

import importlib
import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient


def _make_client(tmp_path: Path) -> TestClient:
    os.environ["USE_MOCK_AWS"] = "true"
    os.environ["LOCAL_STORE_PATH"] = str(tmp_path / "test_store.json")
    os.environ["SERVE_FRONTEND"] = "false"

    backend_dir = str(Path(__file__).resolve().parent.parent)
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)

    from app import config, main

    config.get_settings.cache_clear()
    importlib.reload(main)
    return TestClient(main.app)


def test_full_relief_lifecycle(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # 1. Health & stats
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["mode"] == "demo"

    stats_before = client.get("/api/stats").json()
    assert stats_before["total_needs"] >= 8
    assert stats_before["shelters_count"] >= 6

    # 2. AI Triage from Hinglish message
    triage_resp = client.post(
        "/api/ai/triage",
        json={"message": "Old Delhi station gate 2 ke paas 15 logon ko kambal aur garam chai chahiye, bahut thand hai"},
    )
    assert triage_resp.status_code == 200
    triage = triage_resp.json()
    assert triage["city"] == "Delhi NCR"
    assert triage["people_count"] == 15
    assert triage["urgency"] == "critical"
    assert "blankets" in triage["items_needed"]

    # 3. AI Triage from Hindi Devanagari message
    hindi_resp = client.post(
        "/api/ai/triage",
        json={"message": "पटना जंक्शन के पास 10 लोगों को कंबल और गरम खाने की जरूरत है"},
    )
    assert hindi_resp.status_code == 200
    hindi = hindi_resp.json()
    assert hindi["city"] == "Patna"
    assert hindi["detected_language"].startswith("Hindi")

    # 4. Create new need pin from triage result
    create_resp = client.post(
        "/api/needs",
        json={
            "city": triage["city"],
            "landmark": "Test Old Delhi Footpath",
            "description": triage["description"],
            "lat": triage["lat"],
            "lng": triage["lng"],
            "people_count": triage["people_count"],
            "urgency": triage["urgency"],
            "items_needed": triage["items_needed"],
            "blankets_needed": 10,
            "meals_needed": 10,
            "source_message": "Test Hinglish report",
            "ai_suggested_action": triage["suggested_action"],
            "reporter_name": "Pytest Spotter",
            "ai_engine": triage["engine"],
        },
    )
    assert create_resp.status_code == 201
    new_need = create_resp.json()
    assert new_need["status"] == "open"

    # 5. Partial pledge -> status becomes 'partial'
    p1 = client.post(
        "/api/pledges",
        json={
            "need_id": new_need["id"],
            "donor_name": "Donor One",
            "blankets_count": 4,
            "meals_count": 5,
        },
    )
    assert p1.status_code == 201
    assert p1.json()["need"]["status"] == "partial"

    # 6. Remaining pledge -> status becomes 'claimed'
    p2 = client.post(
        "/api/pledges",
        json={
            "need_id": new_need["id"],
            "donor_name": "Donor Two",
            "blankets_count": 6,
            "meals_count": 5,
        },
    )
    assert p2.status_code == 201
    assert p2.json()["need"]["status"] == "claimed"

    # 7. Deliver both pledges -> status becomes 'fulfilled'
    d1 = client.patch(f"/api/pledges/{p1.json()['pledge']['id']}/deliver", json={"note": "Handed over"})
    assert d1.status_code == 200
    d2 = client.patch(f"/api/pledges/{p2.json()['pledge']['id']}/deliver", json={"note": "Completed"})
    assert d2.status_code == 200
    assert d2.json()["need"]["status"] == "fulfilled"

    # 8. Update shelter occupancy & stock
    shelters = client.get("/api/shelters", params={"city": "Delhi NCR"}).json()
    sh_id = shelters[0]["id"]
    upd = client.patch(f"/api/shelters/{sh_id}", json={"occupied": 80, "blankets_stock": 55})
    assert upd.status_code == 200
    assert upd.json()["blankets_stock"] == 55

    # 9. Drive planner
    plan = client.post(
        "/api/ai/drive-plan",
        json={"city": "Delhi NCR", "vehicle": "car", "available_blankets": 25, "available_meals": 30},
    )
    assert plan.status_code == 200
    plan_data = plan.json()
    assert len(plan_data["stops"]) >= 1
    assert "KambalConnect" in plan_data["whatsapp_brief"]
