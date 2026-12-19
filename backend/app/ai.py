"""AI triage and volunteer drive planner powered by Amazon Bedrock (with smart local fallback)."""

from __future__ import annotations

import json
import math
import re
from typing import Any

from .config import Settings
from .models import (
    AIDrivePlanRequest,
    AIDrivePlanResponse,
    AITriageResponse,
    DriveStop,
)
from .seed_data import CITY_CENTERS, CITY_SYNONYMS, LANDMARK_COORDS


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlng / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _extract_json_block(text: str) -> dict[str, Any]:
    """Safely parse JSON even if the LLM wraps it in markdown fences."""
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        brace = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if brace:
            cleaned = brace.group(0)
    return json.loads(cleaned)


def _match_landmark(text: str, preferred_city: str | None = None) -> tuple[str, str, float, float]:
    lower = text.lower()
    for keywords, city, landmark, lat, lng in LANDMARK_COORDS:
        if any(kw in lower for kw in keywords):
            return city, landmark, lat, lng

    # Match Hindi landmark hints
    hindi_landmarks = [
        ("पटना जंक्शन", "Patna", "Patna Junction Station (Mahavir Mandir Side)", 25.6022, 85.1376),
        ("चारबाग", "Lucknow", "Charbagh Railway Station Exit Gate", 26.8318, 80.9191),
        ("पुरानी दिल्ली", "Delhi NCR", "Old Delhi Railway Station Gate 2", 28.6619, 77.2274),
        ("नई दिल्ली", "Delhi NCR", "New Delhi Railway Station (Ajmeri Gate)", 28.6429, 77.2219),
        ("एम्स", "Delhi NCR", "AIIMS Metro Gate 1 / Safdarjung Footpath", 28.5672, 77.2100),
        ("कानपुर सेंट्रल", "Kanpur", "Kanpur Central Station (Cantt Side)", 26.4541, 80.3512),
    ]
    for phrase, city, landmark, lat, lng in hindi_landmarks:
        if phrase in text:
            return city, landmark, lat, lng

    # Fallback to city synonym match
    city = preferred_city if preferred_city in CITY_CENTERS else "Delhi NCR"
    for syn, canonical in CITY_SYNONYMS.items():
        if syn in lower or syn in text:
            city = canonical
            break

    lat, lng = CITY_CENTERS[city]
    # Try extracting a short location phrase from English/Hinglish text
    m = re.search(r"(?:near|outside|at|beside)\s+([A-Za-z0-9 ,\-]{4,45})", text, flags=re.IGNORECASE)
    if not m:
        m = re.search(r"([A-Za-z0-9 \-]{4,40})\s+(?:ke paas|ke bahar|par|pe)\b", text, flags=re.IGNORECASE)
    landmark = m.group(1).strip(" ,.-").title() if m else f"{city} Central Relief Spot"
    # Small deterministic jitter when generic so pins don't stack invisibly
    jitter = (abs(hash(text)) % 100 - 50) * 0.00035
    return city, landmark, round(lat + jitter, 5), round(lng - jitter, 5)


def _detect_language(text: str) -> str:
    if re.search(r"[\u0900-\u097F]", text):
        return "Hindi (Devanagari)"
    hinglish_markers = {"ke", "paas", "bahar", "log", "logon", "kambal", "rajai", "thand", "chahiye", "garam", "chai", "khana", "buzurg", "bahut", "zaroorat", "madad", "hain"}
    tokens = set(re.findall(r"[a-z]+", text.lower()))
    if len(tokens & hinglish_markers) >= 2:
        return "Hinglish"
    return "English"


def _local_triage(message: str, preferred_city: str | None = None) -> AITriageResponse:
    text = message.strip()
    lower = text.lower()
    city, landmark, lat, lng = _match_landmark(text, preferred_city=preferred_city)
    detected_lang = _detect_language(text)

    # People count extraction
    count_match = re.search(
        r"\b(\d{1,3})\s*(?:people|persons|log|logon|families|elderly|buzurg|kids|bachche|workers|attendants|travelers|लोग|लोगों|परिवार)?",
        lower,
    )
    people_count = 8
    for m in re.finditer(r"(\d{1,3})\s*(people|persons|logon|log|families|elderly|buzurg|kids|bachche|workers|attendants|travelers|लोगों|लोग|परिवार|kambal|blankets|meals)", text, flags=re.IGNORECASE):
        val = int(m.group(1))
        if 1 <= val <= 300:
            people_count = val
            break
    else:
        if count_match:
            val = int(count_match.group(1))
            if 2 <= val <= 200 and not re.search(rf"gate\s*{val}|sector\s*{val}|platform\s*{val}|°", lower):
                people_count = val

    # Items extraction
    items: list[str] = []
    if any(k in lower or k in text for k in ["blanket", "kambal", "rajai", "quilt", "shawl", "कंबल", "रजाई"]):
        items.append("blankets")
    if any(k in lower or k in text for k in ["food", "meal", "khana", "dinner", "khichdi", "soup", "langar", "खाना", "खाने"]):
        items.append("meals")
    if any(k in lower or k in text for k in ["tea", "chai", "coffee", "garam chai", "चाय"]):
        items.append("tea")
    if any(k in lower or k in text for k in ["jacket", "sweater", "coat", "kapde", "cap", "woollen", "socks", "कपड़े", "जैकेट"]):
        items.append("jackets")
    if any(k in lower or k in text for k in ["shelter", "rain basera", "bed", "sleep", "रैन बसेरा", "आश्रय"]):
        items.append("shelter")
    if any(k in lower or k in text for k in ["medicine", "doctor", "sick", "fever", "medical", "hospital", "dawai", "बीमार"]):
        items.append("medical")
    if not items:
        items = ["blankets", "meals"]

    # Urgency classification
    critical_terms = ["urgent", "critical", "immediately", "turant", "तुरंत", "freezing", "elderly", "buzurg", "senior", "kid", "child", "bachche", "baby", "sick", "kaamp", "shiver", "4°", "5°", "6°", "bahut thand", "cold wave"]
    normal_terms = ["tomorrow", "kal", "extra", "stock", "backup", "minor"]
    if people_count >= 12 or any(k in lower or k in text for k in critical_terms):
        urgency = "critical"
    elif any(k in lower for k in normal_terms) and people_count < 6:
        urgency = "normal"
    else:
        urgency = "high"

    blankets_needed = people_count if "blankets" in items or "jackets" in items else max(0, people_count // 2)
    meals_needed = people_count if "meals" in items or "tea" in items else 0
    if "blankets" not in items and blankets_needed > 0 and "shelter" not in items:
        items.insert(0, "blankets")

    item_phrase = ", ".join(items)
    summary_desc = (
        f"Reported ~{people_count} people near {landmark} ({city}) needing {item_phrase}. "
        f"Parsed from {detected_lang} field report."
    )
    action_parts = [f"Dispatch {blankets_needed} blankets" if blankets_needed else "Verify on-site warmth needs"]
    if meals_needed:
        action_parts.append(f"{meals_needed} hot meals/tea")
    if "shelter" in items or urgency == "critical":
        action_parts.append(f"coordinate overflow beds with nearest {city} Rain Basera")
    suggested_action = " + ".join(action_parts[:2]) + (f"; {action_parts[2]}." if len(action_parts) > 2 else ".")

    reasoning = (
        f"Detected {detected_lang} text; matched location '{landmark}' in {city}; "
        f"flagged '{urgency}' urgency based on group size ({people_count}) and cold-wave vulnerability cues."
    )

    return AITriageResponse(
        city=city,
        landmark=landmark,
        description=summary_desc,
        lat=lat,
        lng=lng,
        people_count=people_count,
        urgency=urgency,
        items_needed=items,
        blankets_needed=blankets_needed,
        meals_needed=meals_needed,
        suggested_action=suggested_action,
        detected_language=detected_lang,
        confidence=0.84,
        engine="local-fallback (set USE_MOCK_AWS=false for Amazon Bedrock)",
        reasoning=reasoning,
    )


def _bedrock_triage(settings: Settings, message: str, preferred_city: str | None = None) -> AITriageResponse:
    import boto3

    client = boto3.client("bedrock-runtime", region_name=settings.bedrock_region)
    known_cities = ", ".join(CITY_CENTERS.keys())
    system_prompt = (
        "You are KambalConnect's cold-wave relief triage assistant in India. "
        "Convert a noisy English, Hindi, or Hinglish field message into STRICT JSON with keys: "
        "city (one of: " + known_cities + "), landmark (string), description (concise 1-2 sentence English summary), "
        "people_count (int >= 1), urgency ('critical'|'high'|'normal'), "
        "items_needed (array from ['blankets','meals','jackets','shelter','medical','tea']), "
        "blankets_needed (int >= 0), meals_needed (int >= 0), "
        "suggested_action (1 actionable sentence for volunteers), "
        "detected_language ('English'|'Hinglish'|'Hindi (Devanagari)'), "
        "confidence (float 0.0-1.0), reasoning (short 1-sentence justification). "
        "Return ONLY valid JSON."
    )
    user_text = f"Field message: {message}"
    if preferred_city:
        user_text += f"\nHint city if unspecified: {preferred_city}"

    resp = client.converse(
        modelId=settings.bedrock_model_id,
        system=[{"text": system_prompt}],
        messages=[{"role": "user", "content": [{"text": user_text}]}],
        inferenceConfig={"maxTokens": 450, "temperature": 0.1},
    )
    output_text = resp["output"]["message"]["content"][0]["text"]
    parsed = _extract_json_block(output_text)

    # Ground coordinates using our curated India landmark index
    matched_city, matched_landmark, lat, lng = _match_landmark(
        f"{parsed.get('landmark', '')} {message}", preferred_city=parsed.get("city") or preferred_city
    )
    city = parsed.get("city") if parsed.get("city") in CITY_CENTERS else matched_city
    landmark = str(parsed.get("landmark") or matched_landmark)[:140]
    urgency = parsed.get("urgency", "high")
    if urgency not in {"critical", "high", "normal"}:
        urgency = "high"

    valid_items = {"blankets", "meals", "jackets", "shelter", "medical", "tea"}
    items = [i for i in parsed.get("items_needed", []) if i in valid_items] or ["blankets"]
    people_count = max(1, min(500, int(parsed.get("people_count", 5))))

    return AITriageResponse(
        city=city,
        landmark=landmark,
        description=str(parsed.get("description") or f"{people_count} people need winter relief near {landmark}.")[:600],
        lat=lat,
        lng=lng,
        people_count=people_count,
        urgency=urgency,
        items_needed=items,
        blankets_needed=max(0, int(parsed.get("blankets_needed", people_count if "blankets" in items else 0))),
        meals_needed=max(0, int(parsed.get("meals_needed", people_count if "meals" in items else 0))),
        suggested_action=str(parsed.get("suggested_action") or "Dispatch blankets and check nearest Rain Basera."),
        detected_language=str(parsed.get("detected_language") or _detect_language(message)),
        confidence=float(max(0.0, min(1.0, parsed.get("confidence", 0.9)))),
        engine=f"amazon-bedrock ({settings.bedrock_model_id})",
        reasoning=str(parsed.get("reasoning") or "Parsed by Amazon Bedrock from unstructured field report."),
    )


def run_ai_triage(settings: Settings, message: str, preferred_city: str | None = None) -> AITriageResponse:
    if settings.use_mock_aws:
        return _local_triage(message, preferred_city=preferred_city)
    try:
        return _bedrock_triage(settings, message, preferred_city=preferred_city)
    except Exception as exc:
        fallback = _local_triage(message, preferred_city=preferred_city)
        fallback.engine = f"local-fallback (bedrock unavailable: {type(exc).__name__})"
        return fallback


def build_drive_plan(
    settings: Settings,
    req: AIDrivePlanRequest,
    city_needs: list[dict],
    city_shelters: list[dict],
) -> AIDrivePlanResponse:
    # Filter to open/partial pins needing help
    candidates = [n for n in city_needs if n.get("status") in {"open", "partial"}]
    if not candidates:
        return AIDrivePlanResponse(
            city=req.city,
            vehicle=req.vehicle,
            summary=f"All reported needs in {req.city} are currently claimed or fulfilled! Consider restocking a Rain Basera shelter.",
            estimated_duration_minutes=20,
            estimated_distance_km=2.0,
            total_people_helped=0,
            stops=[],
            packing_checklist=[
                "Keep 10 spare woollen blankets for unexpected roadside requests",
                "Bring warm water thermos & disposable cups",
                "Carry reflective vests and phone power bank",
            ],
            safety_tips=[
                "Check fog visibility alerts before night dispatch.",
                "Drive in pairs when operating after 10 PM.",
            ],
            whatsapp_brief=f"KambalConnect Update ({req.city}): All active pins covered! Let's do a quick restock check at the nearest Rain Basera.",
            engine="local-planner" if settings.use_mock_aws else f"hybrid-bedrock ({settings.bedrock_model_id})",
        )

    # Greedy urgency-weighted nearest-neighbor route from city center
    urgency_weight = {"critical": 0.45, "high": 0.85, "normal": 1.3}
    rem_blankets = req.available_blankets
    rem_meals = req.available_meals
    cur_lat, cur_lng = CITY_CENTERS.get(req.city, (candidates[0]["lat"], candidates[0]["lng"]))
    remaining = list(candidates)
    stops: list[DriveStop] = []
    total_km = 0.0
    total_people = 0
    max_stops = 3 if req.vehicle == "scooter" else (5 if req.vehicle == "car" else 8)

    while remaining and len(stops) < max_stops and (rem_blankets > 0 or rem_meals > 0):
        best = min(
            remaining,
            key=lambda n: _haversine_km(cur_lat, cur_lng, n["lat"], n["lng"]) * urgency_weight.get(n["urgency"], 1.0),
        )
        remaining.remove(best)
        dist = _haversine_km(cur_lat, cur_lng, best["lat"], best["lng"])
        total_km += dist
        cur_lat, cur_lng = best["lat"], best["lng"]

        gap_blankets = max(0, int(best.get("blankets_needed", 0)) - int(best.get("blankets_pledged", 0)))
        gap_meals = max(0, int(best.get("meals_needed", 0)) - int(best.get("meals_pledged", 0)))

        give_blankets = min(rem_blankets, gap_blankets if gap_blankets > 0 else int(best.get("people_count", 0)))
        give_meals = min(rem_meals, gap_meals)
        if give_blankets == 0 and give_meals == 0:
            continue

        rem_blankets -= give_blankets
        rem_meals -= give_meals
        total_people += int(best.get("people_count", 0))

        stops.append(
            DriveStop(
                order=len(stops) + 1,
                need_id=best["id"],
                landmark=best["landmark"],
                urgency=best["urgency"],
                people_count=int(best.get("people_count", 0)),
                deliver_blankets=give_blankets,
                deliver_meals=give_meals,
                action_tip=best.get("ai_suggested_action") or f"Hand over supplies gently and share nearest Rain Basera info.",
                lat=best["lat"],
                lng=best["lng"],
            )
        )

    speed_kmh = 18.0 if req.vehicle == "tempo" else 22.0
    duration_min = max(20, int((total_km / speed_kmh) * 60 + len(stops) * 14))
    shelter_hint = city_shelters[0]["name"] if city_shelters else f"{req.city} Municipal Rain Basera"
    used_blankets = req.available_blankets - rem_blankets
    used_meals = req.available_meals - rem_meals

    checklist = [
        f"{used_blankets} woollen blankets (bundled in sets of 5 for quick handoff)" if used_blankets else "Verify if extra shawls/caps are available",
        f"{used_meals} sealed hot meal boxes + disposable spoons & napkins" if used_meals else "Carry 1–2 flasks of hot tea/ginger water",
        "Waterproof tarpaulin/sheet to keep blankets dry in heavy fog",
        f"Printed slip with nearest shelter: {shelter_hint}",
        "High-visibility jackets, flashlight, and charged power bank",
    ]
    safety_tips = [
        "Use hazard lights and reflective triangles during dense winter fog.",
        "Always distribute in teams of 2+ and keep emergency helpline 112 handy.",
        "Confirm delivery in KambalConnect immediately so other donors don't double-visit.",
    ]

    stop_lines = "\n".join(
        f"{s.order}. [{s.urgency.upper()}] {s.landmark} — {s.deliver_blankets} blankets, {s.deliver_meals} meals"
        for s in stops
    )
    whatsapp_brief = (
        f"*KambalConnect {req.city} Relief Drive* ({req.vehicle.title()})\n"
        f"Route (~{round(total_km, 1)} km · ~{duration_min} mins):\n"
        f"{stop_lines}\n"
        f"Backup Shelter: {shelter_hint}\n"
        f"Stay warm, move in pairs & mark deliveries live!"
    )

    summary = (
        f"Optimized {len(stops)}-stop {req.vehicle} drive across {req.city} covering ~{total_people} people "
        f"with {used_blankets} blankets and {used_meals} warm meals (~{round(total_km, 1)} km, {duration_min} min)."
    )
    engine = "local-planner (route optimizer)"

    # Optional Bedrock polish for natural, motivating volunteer summary
    if not settings.use_mock_aws and stops:
        try:
            import boto3

            client = boto3.client("bedrock-runtime", region_name=settings.bedrock_region)
            prompt = (
                f"Write a warm, crisp 2-sentence volunteer briefing summary (max 45 words) for this {req.city} "
                f"winter relief drive:\n{stop_lines}\nTotal blankets: {used_blankets}, meals: {used_meals}, "
                f"backup shelter: {shelter_hint}."
            )
            resp = client.converse(
                modelId=settings.bedrock_model_id,
                messages=[{"role": "user", "content": [{"text": prompt}]}],
                inferenceConfig={"maxTokens": 120, "temperature": 0.4},
            )
            summary = resp["output"]["message"]["content"][0]["text"].strip()
            engine = f"amazon-bedrock ({settings.bedrock_model_id})"
        except Exception:
            pass

    return AIDrivePlanResponse(
        city=req.city,
        vehicle=req.vehicle,
        summary=summary,
        estimated_duration_minutes=duration_min,
        estimated_distance_km=round(max(total_km, 0.8), 1),
        total_people_helped=total_people,
        stops=stops,
        packing_checklist=checklist,
        safety_tips=safety_tips,
        whatsapp_brief=whatsapp_brief,
        engine=engine,
    )
