"""Pure helper logic for HeritageVerse (no AWS calls, so it can be unit tested locally)."""
import json
import math
import re
from decimal import Decimal

MAX_DAYS = 10
MAX_STOPS_PER_DAY = 6

AUDIO_FORMATS = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "mp4",
    "audio/x-m4a": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
}
IMAGE_FORMATS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
BEDROCK_IMAGE_FORMATS = {"jpg": "jpeg", "jpeg": "jpeg", "png": "png", "webp": "webp"}


class AppError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def extract_json(text):
    """Pull the first JSON object out of a model reply (handles ```json fences and chatter)."""
    if not text:
        raise ValueError("empty reply")
    cleaned = re.sub(r"```(?:json)?", "", text).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object found")
    return json.loads(cleaned[start:end + 1])


def to_ddb(obj):
    """Convert floats to Decimal for DynamoDB."""
    return json.loads(json.dumps(obj), parse_float=Decimal)


def json_default(o):
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    if isinstance(o, set):
        return list(o)
    raise TypeError(f"not serialisable: {type(o)}")


def from_ddb(obj):
    return json.loads(json.dumps(obj, default=json_default))


def haversine_km(a, b):
    """Distance between two (lat, lng) points in km."""
    lat1, lng1 = math.radians(a[0]), math.radians(a[1])
    lat2, lng2 = math.radians(b[0]), math.radians(b[1])
    d = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(d))


def clean_text(value, limit):
    if value is None:
        return ""
    value = str(value).strip()
    return value[:limit]


def clean_list(value, limit_items, limit_chars):
    if not isinstance(value, list):
        return []
    out = []
    for v in value[:limit_items]:
        s = clean_text(v, limit_chars)
        if s:
            out.append(s)
    return out


PACE_STOPS = {"relaxed": 3, "balanced": 4, "packed": 5}
INTEREST_KINDS = {
    "heritage": {"heritage"}, "food": {"food"}, "crafts": {"maker", "craft"},
    "hidden gems": {"hidden"}, "culture": {"culture"},
}
KIND_LABEL = {"heritage": "Forts & palaces", "maker": "Meet the makers", "craft": "Craft bazaars",
              "food": "Food trail", "hidden": "Hidden gems", "culture": "Folk culture"}
# preferred time of day for each kind (lower = earlier)
KIND_ORDER = {"heritage": 1, "hidden": 2, "food": 3, "maker": 4, "craft": 5, "culture": 6}
LATE = ("sunset", "evening", "night", "dinner")
LOW_TRAFFIC_CITIES = {"bundi", "shekhawati"}


def is_low_traffic(item):
    """Places that get few visitors: hidden gems, and the quieter destinations."""
    return item.get("category") == "hidden" or item.get("city") in LOW_TRAFFIC_CITIES


def item_kind(item):
    """'maker' for curated craft traditions and community artisan listings, else the place category."""
    if item.get("type") in ("craft", "artisan"):
        return "maker"
    return item.get("category") or "heritage"


def item_name(item):
    return item.get("name") or item.get("craft") or item.get("title") or item.get("id")


def allocate_days(cities, days):
    """Split the trip days across the chosen cities in order, e.g. 5 days, [a, b] -> [a, a, a, b, b]."""
    cities = [c for c in cities if c][:days] or ["jaipur"]
    base, extra = divmod(days, len(cities))
    out = []
    for i, c in enumerate(cities):
        out.extend([c] * (base + (1 if i < extra else 0)))
    return out


def slot_for(time_str):
    try:
        hour = int(str(time_str).split(":")[0])
    except (ValueError, IndexError):
        return "Morning"
    return "Morning" if hour < 12 else "Afternoon" if hour < 17 else "Evening"


def catalog_for_prompt(items):
    """Compact catalog lines the planner model can reference by id."""
    lines = []
    for it in items:
        lines.append({
            "id": it["id"], "city": it.get("city", ""), "kind": item_kind(it), "name": item_name(it),
            "area": it.get("area", ""), "lat": round(float(it["lat"]), 4), "lng": round(float(it["lng"]), 4),
            "visit_min": int(it.get("visit_min") or 60), "best_time": it.get("best_time", "Daytime"),
            "tags": (it.get("tags") or [])[:4], "low_traffic": is_low_traffic(it),
        })
    return lines


def _score(it, kinds, words, centre, quiet=False):
    k = item_kind(it)
    score = 1.0
    if k in kinds or (k == "craft" and "maker" in kinds):
        score += 3
    hay = " ".join([item_name(it), " ".join(it.get("tags") or []), it.get("craft", "")]).lower()
    for w in words:
        if len(w) > 3 and w in hay:
            score += 2
    tags = " ".join(it.get("tags") or []).lower()
    if "unesco" in tags or "fort" in tags:
        score += 1  # signature sights
    if k == "maker":
        score += 0.5  # our mission: send visitors to makers
    if int(it.get("visit_min") or 60) >= 200:
        score -= 1.5  # long day trips only when they really match
    km = haversine_km(centre, (float(it["lat"]), float(it["lng"])))
    score -= max(0.0, km - 15) * 0.04
    if quiet and is_low_traffic(it):
        score += 2.5  # spotlight low-traffic heritage  # far-away stops make a day of driving
    return score


def interest_kinds(interests):
    kinds = set()
    for i in interests or []:
        kinds |= INTEREST_KINDS.get(str(i).lower(), set())
    return kinds or {"heritage", "food", "maker", "hidden", "culture"}


def _late(it):
    return any(w in str(it.get("best_time", "")).lower() for w in LATE)


def rule_day(city_items, n, seen, kinds, words, include=(), quiet=False):
    """Pick n stops for one day: forced includes, one maker, one food stop, then the best mix of the rest."""
    if not city_items or n <= 0:
        return []
    centre = (sum(float(i["lat"]) for i in city_items) / len(city_items),
              sum(float(i["lng"]) for i in city_items) / len(city_items))
    pool = [i for i in city_items if i["id"] not in seen]
    base = {i["id"]: _score(i, kinds, words, centre, quiet) for i in pool}
    pool.sort(key=lambda i: -base[i["id"]])
    pick = [i for i in pool if i["id"] in include]
    for want in ("maker", "food"):
        if want == "food" and "food" not in kinds:
            continue
        if not any(item_kind(i) == want for i in pick):
            first = next((i for i in pool if item_kind(i) == want and i not in pick), None)
            if first:
                pick.append(first)
    minutes = sum(int(i.get("visit_min") or 60) for i in pick)
    while len(pick) < n:
        counts = {}
        for i in pick:
            counts[item_kind(i)] = counts.get(item_kind(i), 0) + 1
        best, best_s = None, None
        for i in pool:
            if i in pick or minutes + int(i.get("visit_min") or 60) > 9 * 60:
                continue
            s = base[i["id"]] - 2.5 * counts.get(item_kind(i), 0)  # keep the day varied
            if best_s is None or s > best_s:
                best, best_s = i, s
        if best is None:
            break
        pick.append(best)
        minutes += int(best.get("visit_min") or 60)
    pick.sort(key=lambda i: (_late(i), KIND_ORDER.get(item_kind(i), 3)))
    stops, t = [], 9 * 60
    for i in pick:
        dur = int(i.get("visit_min") or 60)
        k = item_kind(i)
        if _late(i) and t < 17 * 60:
            t = 17 * 60  # sunsets and evening shows
        why = (f"Meet the makers of {item_name(i)} and buy directly, so your money reaches the artisans."
               if k == "maker" else (i.get("tip") or f"A {KIND_LABEL.get(k, k).lower()} stop close to your other stops today."))
        time_str = f"{t // 60:02d}:{t % 60:02d}"
        stops.append({"id": i["id"], "time": time_str, "slot": slot_for(time_str), "duration_min": dur, "why": why})
        t += dur + 30
    return stops


def day_theme(city_name, stops, by_id):
    kinds = []
    for s in stops:
        k = item_kind(by_id[s["id"]])
        if k not in kinds:
            kinds.append(k)
    return f"{city_name} · " + " & ".join(KIND_LABEL.get(k, k) for k in kinds[:2])


def rule_based_itinerary(items, day_cities, city_names, interests, notes, pace, include=(), quiet=False):
    """Backup planner used when the AI model is unavailable (same shape as the model's answer)."""
    kinds, words = interest_kinds(interests), re.findall(r"[a-z]+", (notes or "").lower())
    n = PACE_STOPS.get(pace, 4)
    by_id = {i["id"]: i for i in items}
    seen, days = set(), []
    for d, city in enumerate(day_cities):
        city_items = [i for i in items if i.get("city") == city]
        stops = rule_day(city_items, n, seen, kinds, words, include, quiet)
        seen.update(s["id"] for s in stops)
        days.append({"day": d + 1, "theme": day_theme(city_names.get(city, city.title()), stops, by_id) if stops else "",
                     "stops": stops})
    names = [city_names.get(c, c.title()) for c in dict.fromkeys(day_cities)]
    return {
        "title": f"{len(day_cities)} day{'s' if len(day_cities) != 1 else ''} in {', '.join(names)}",
        "summary": "Built by our backup planner from verified Sanjeevika places. Stops follow your interests and pace, "
                   "and every day includes a visit to local makers.",
        "days": days,
        "tips": ["Carry cash for small artisan workshops.", "Start forts early to avoid the midday heat.",
                 "Ask before photographing people and workshops."],
    }


def validate_itinerary(raw, items, day_cities, pace, interests=(), notes="", include=(), quiet=False):
    """Keep only real catalog stops in the right city for each day; top up thin days with the rule planner."""
    if not isinstance(raw, dict):
        raise ValueError("itinerary is not an object")
    by_id = {i["id"]: i for i in items}
    n = PACE_STOPS.get(pace, 4)
    kinds, words = interest_kinds(interests), re.findall(r"[a-z]+", (notes or "").lower())
    raw_days = [d for d in (raw.get("days") or []) if isinstance(d, dict)]
    seen, days_out, valid_total = set(), [], 0
    for d, city in enumerate(day_cities):
        day = raw_days[d] if d < len(raw_days) else {}
        stops = []
        for stop in (day.get("stops") or []):
            if not isinstance(stop, dict):
                continue
            sid = stop.get("id")
            if sid not in by_id or sid in seen or by_id[sid].get("city") != city:
                continue
            seen.add(sid)
            try:
                duration = int(stop.get("duration_min") or by_id[sid].get("visit_min") or 60)
            except (TypeError, ValueError):
                duration = 60
            time_str = clean_text(stop.get("time"), 5)
            slot = clean_text(stop.get("slot"), 12).title()
            stops.append({
                "id": sid, "time": time_str,
                "slot": slot if slot in ("Morning", "Afternoon", "Evening") else slot_for(time_str),
                "duration_min": max(15, min(duration, 480)),
                "why": clean_text(stop.get("why"), 300),
            })
            if len(stops) >= MAX_STOPS_PER_DAY:
                break
        valid_total += len(stops)
        theme = clean_text(day.get("theme"), 80)
        if len(stops) < 2:  # model left this day thin: top it up from the catalog
            city_items = [i for i in items if i.get("city") == city]
            extra = rule_day(city_items, n - len(stops), seen | {s["id"] for s in stops}, kinds, words, include, quiet)
            stops.extend(extra)
            seen.update(s["id"] for s in extra)
            theme = theme or (day_theme(city.title(), stops, by_id) if stops else "")
        days_out.append({"day": d + 1, "city": city, "theme": theme, "stops": stops})
    if valid_total == 0:
        raise ValueError("no valid stops")
    return {
        "title": clean_text(raw.get("title"), 120) or "Your heritage journey",
        "summary": clean_text(raw.get("summary"), 600),
        "tips": clean_list(raw.get("tips"), 5, 200),
        "days": days_out,
    }


def city_travel(a, b):
    """Rough road distance and drive time between two city centres (lat, lng)."""
    km = haversine_km(a, b) * 1.25
    return {"distance_km": round(km), "drive_hours": round(km / 55, 1)}


def straight_line_route(points):
    """Fallback route: straight segments, distance x1.3 for roads, 20 km/h city speed."""
    km = 0.0
    for i in range(1, len(points)):
        km += haversine_km(points[i - 1], points[i])
    km *= 1.3
    return {
        "source": "estimate",
        "distance_km": round(km, 1),
        "duration_min": int(round(km / 20 * 60)),
        "line": [[p[1], p[0]] for p in points],
    }


def clamp_days(value):
    try:
        days = int(value)
    except (TypeError, ValueError):
        days = 3
    return max(1, min(days, MAX_DAYS))


def has_devanagari(text):
    return bool(re.search(r"[ऀ-ॿ]", text or ""))


def listing_from_model(raw):
    """Sanitise the artisan listing the model wrote."""
    if not isinstance(raw, dict):
        raise ValueError("listing is not an object")
    check = raw.get("photo_check") if isinstance(raw.get("photo_check"), dict) else {}
    confidence = str(check.get("confidence", "low")).lower()
    if confidence not in ("high", "medium", "low"):
        confidence = "low"
    return {
        "craft": clean_text(raw.get("craft"), 60) or "Traditional craft",
        "title": clean_text(raw.get("title"), 100),
        "tagline": clean_text(raw.get("tagline"), 160),
        "story_en": clean_text(raw.get("story_en"), 1500),
        "process": clean_list(raw.get("process"), 6, 160),
        "materials": clean_list(raw.get("materials"), 8, 60),
        "what_you_can_do": clean_list(raw.get("what_you_can_do"), 4, 120),
        "languages": clean_list(raw.get("languages"), 4, 30),
        "price_note": clean_text(raw.get("price_note"), 160),
        "photo_check": {
            "matches_craft": bool(check.get("matches_craft", False)),
            "confidence": confidence,
            "notes": clean_text(check.get("notes"), 300),
        },
    }
