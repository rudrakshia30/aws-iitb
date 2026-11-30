"""HeritageVerse API: one Lambda behind an API Gateway HTTP API.

Routes
  GET  /health
  GET  /catalog?city=jaipur          places + published artisans (seeds the table on first call)
  GET  /items/{id}                   one place, artisan or saved itinerary
  POST /translate                    Amazon Translate (cached on the item)
  POST /speak                        Amazon Polly (Hindi / Indian English voice)
  POST /uploads                      presigned S3 POST for photos and voice notes
  POST /transcribe                   start Amazon Transcribe job (Hindi / English auto-detect)
  GET  /transcribe/{job}             poll the job and return the transcript
  POST /artisans/draft               Bedrock writes the listing + checks the photos, Translate makes Hindi
  POST /artisans                     publish a draft
  POST /plan                         Bedrock trip planner + Amazon Location Service routes
"""
import base64
import json
import os
import random
import secrets
import re
import time
import traceback
import uuid
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.config import Config
from botocore.exceptions import ClientError

import logic
from logic import AppError

REGION = os.environ.get("AWS_REGION", "us-east-1")
TABLE_NAME = os.environ["TABLE_NAME"]
MEDIA_BUCKET = os.environ["MEDIA_BUCKET"]
MODEL_ID = os.environ.get("MODEL_ID", "us.amazon.nova-lite-v1:0")
MEDIA_BASE_URL = os.environ.get("MEDIA_BASE_URL", "").rstrip("/")

_cfg = Config(retries={"max_attempts": 3, "mode": "standard"})
table = boto3.resource("dynamodb", config=_cfg).Table(TABLE_NAME)
s3 = boto3.client("s3", region_name=REGION,
                  config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
bedrock = boto3.client("bedrock-runtime", config=Config(read_timeout=20, connect_timeout=5, retries={"max_attempts": 1}))
transcribe = boto3.client("transcribe", config=_cfg)
translate = boto3.client("translate", config=_cfg)
polly = boto3.client("polly", config=_cfg)
try:
    georoutes = boto3.client("geo-routes", config=_cfg)
except Exception:  # older boto3 without the v2 routes API: fall back to estimates
    georoutes = None

SEED_DIR = os.path.join(os.path.dirname(__file__), "seed")
JOB_RE = re.compile(r"^hv-[a-f0-9]{32}$")
ID_RE = re.compile(r"^[a-z0-9-]{3,80}$")
UPLOAD_PREFIX = "media/uploads/"
MAX_UPLOAD_BYTES = 8 * 1024 * 1024


# ---------------------------------------------------------------- helpers

def respond(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body, default=logic.json_default),
    }


def parse_body(event):
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    try:
        body = json.loads(raw)
    except json.JSONDecodeError:
        raise AppError(400, "Request body must be JSON")
    if not isinstance(body, dict):
        raise AppError(400, "Request body must be a JSON object")
    return body


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def media_url(key):
    return f"{MEDIA_BASE_URL}/{key}" if MEDIA_BASE_URL else key


def public_item(item):
    item = logic.from_ddb(item)
    item.pop("contact_private", None)
    item.pop("owner_token", None)
    if item.get("photos"):
        item["photo_urls"] = [media_url(k) for k in item["photos"]]
    return item


with open(os.path.join(SEED_DIR, "rajasthan.json"), encoding="utf-8") as _f:
    SEED = json.load(_f)
CITIES = {c["id"]: c for c in SEED["cities"]}
CITY_NAMES = {c["id"]: c["name"] for c in SEED["cities"]}
_cache = {"at": 0.0, "items": None}


def scan_catalog():
    items, kwargs = [], {"FilterExpression": Attr("type").is_in(["place", "craft", "artisan", "meta"])}
    while True:
        page = table.scan(**kwargs)
        items.extend(page.get("Items", []))
        if "LastEvaluatedKey" not in page:
            return items
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def seed_catalog():
    """Write the curated catalog to DynamoDB (idempotent; re-run when the seed version changes)."""
    with table.batch_writer(overwrite_by_pkeys=["id"]) as batch:
        for p in SEED["places"]:
            batch.put_item(Item=logic.to_ddb({**p, "type": "place"}))
        for c in SEED["crafts"]:
            batch.put_item(Item=logic.to_ddb({**c, "type": "craft", "name": c["craft"], "status": "published",
                                              "curated": True}))
        batch.put_item(Item={"id": "meta-seed", "type": "meta", "version": SEED["version"]})


def all_items(force=False):
    """All published catalog items, cached in the Lambda for 60 s to protect DynamoDB capacity."""
    if not force and _cache["items"] is not None and time.time() - _cache["at"] < 60:
        return _cache["items"]
    items = scan_catalog()
    meta = next((i for i in items if i.get("id") == "meta-seed"), None)
    if not meta or meta.get("version") != SEED["version"]:
        seed_ids = {p["id"] for p in SEED["places"]} | {c["id"] for c in SEED["crafts"]}
        with table.batch_writer() as batch:  # drop places/crafts and sample artisans from older catalog versions
            for i in items:
                if (i.get("type") in ("place", "craft") and i["id"] not in seed_ids) or \
                        (i.get("type") == "artisan" and i.get("sample")):
                    batch.delete_item(Key={"id": i["id"]})
        seed_catalog()
        items = scan_catalog()
    out = [public_item(i) for i in items if i.get("type") in ("place", "craft")
           or (i.get("type") == "artisan" and i.get("status") == "published")]
    _cache.update(at=time.time(), items=out)
    return out


def load_catalog(cities=None):
    items = [i for i in all_items() if not cities or i.get("city") in cities]
    places = sorted([i for i in items if i["type"] == "place"], key=lambda p: (p["city"], p["name"]))
    crafts = sorted([i for i in items if i["type"] == "craft"], key=lambda c: (c["city"], c["name"]))
    artisans = sorted([i for i in items if i["type"] == "artisan"], key=lambda a: a.get("published_at", ""), reverse=True)
    return places, crafts, artisans


def get_item_raw(item_id):
    if not ID_RE.match(item_id or ""):
        raise AppError(400, "Invalid id")
    res = table.get_item(Key={"id": item_id})
    if "Item" not in res:
        raise AppError(404, "Not found")
    return res["Item"]


_working_model = None


def model_candidates():
    """MODEL_ID first, then the in-region id and the regional inference profile, so the same
    code works in us-east-1, ap-southeast-2, ap-south-1 etc. without redeploying."""
    head, _, rest = MODEL_ID.partition(".")
    base = rest if head in ("us", "eu", "apac", "global") else MODEL_ID
    prefix = {"us": "us", "eu": "eu", "ap": "apac"}.get(REGION.split("-")[0], "us")
    out = []
    for m in (MODEL_ID, base, f"{prefix}.{base}"):
        if m not in out:
            out.append(m)
    return out


def converse(**kwargs):
    global _working_model
    last = None
    for model in ([_working_model] if _working_model else model_candidates()):
        try:
            resp = bedrock.converse(modelId=model, **kwargs)
            _working_model = model
            return resp
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") not in (
                    "ValidationException", "AccessDeniedException", "ResourceNotFoundException"):
                raise
            print(f"Model {model} not usable: {e}")
            last = e
    raise last


def ask_model_json(system, content, max_tokens=2000, temperature=0.4):
    """Call Bedrock (Converse API) and parse a JSON object from the reply, retrying once."""
    messages = [{"role": "user", "content": content}]
    for attempt in range(2):
        resp = converse(
            system=[{"text": system}],
            messages=messages,
            inferenceConfig={"maxTokens": max_tokens, "temperature": temperature},
        )
        text = "".join(c.get("text", "") for c in resp["output"]["message"]["content"])
        try:
            return logic.extract_json(text)
        except (ValueError, json.JSONDecodeError):
            print(f"Model reply was not JSON (attempt {attempt + 1}): {text[:500]}")
            messages = messages + [
                {"role": "assistant", "content": [{"text": text or "..."}]},
                {"role": "user", "content": [{"text": "Reply again with ONLY the JSON object, no other text."}]},
            ]
    raise AppError(502, "The AI returned an unreadable answer. Please try again.")


def safe_tr(text, target, source="en"):
    """Translate, but never fail the request: fall back to the original text."""
    try:
        return tr(text, target, source)
    except Exception as e:  # noqa: BLE001
        print(f"Translate unavailable, keeping original text: {e}")
        return text


_translate_blocked = {"v": False}
LANG_NAME = {"hi": "Hindi (Devanagari script)", "en": "English"}


def bedrock_translate_chunk(texts, target):
    system = (f"You are a professional translator for an Indian crafts website. Translate every string in the JSON array into "
              f"natural, simple {LANG_NAME[target]}. Keep place names, craft names, numbers, ₹ and emojis recognisable. "
              f'Reply with ONLY a JSON object {{"t": [translations in the same order]}} with exactly {len(texts)} items.')
    raw = ask_model_json(system, [{"text": json.dumps(texts, ensure_ascii=False)}], max_tokens=3500, temperature=0.1)
    res = raw.get("t") if isinstance(raw, dict) else None
    if not isinstance(res, list) or len(res) != len(texts):
        raise AppError(502, "Translation came back incomplete")
    return [r.strip() if isinstance(r, str) and r.strip() else t for r, t in zip(res, texts)]


def tr_many(texts, target, source="en", budget_s=18):
    """Translate a list of strings. Amazon Translate when available, otherwise Amazon Bedrock in parallel batches.
    Strings that could not be translated in time come back unchanged."""
    from concurrent.futures import ThreadPoolExecutor
    texts = [t or "" for t in texts]
    if source == target or not any(texts):
        return texts
    if not _translate_blocked["v"]:
        first = next(i for i, t in enumerate(texts) if t)
        try:
            out = list(texts)
            out[first] = tr(texts[first], target, source)
            if not _translate_blocked["v"]:
                with ThreadPoolExecutor(max_workers=10) as pool:
                    rest = [i for i, t in enumerate(texts) if t and i != first]
                    for i, v in zip(rest, pool.map(lambda i: safe_tr(texts[i], target, source), rest)):
                        out[i] = v
                return out
        except Exception as e:  # noqa: BLE001
            print(f"Translate path failed: {e}")
    started, out = time.time(), list(texts)
    idx = [i for i, t in enumerate(texts) if t]
    chunks = [idx[k:k + 8] for k in range(0, len(idx), 8)]

    def work(chunk):
        if time.time() - started > budget_s:
            return chunk, None
        try:
            return chunk, bedrock_translate_chunk([texts[i] for i in chunk], target)
        except Exception as e:  # noqa: BLE001
            print(f"Bedrock translation chunk failed: {e}")
            return chunk, None
    with ThreadPoolExecutor(max_workers=6) as pool:
        for chunk, res in pool.map(work, chunks):
            if res:
                for i, v in zip(chunk, res):
                    out[i] = v
    return out


def tr(text, target, source="en"):
    if not text or source == target:
        return text
    if not _translate_blocked["v"]:
        try:
            return translate.translate_text(Text=text[:9000], SourceLanguageCode=source,
                                            TargetLanguageCode=target)["TranslatedText"]
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") not in ("AccessDeniedException", "SubscriptionRequiredException",
                                                                "UnrecognizedClientException", "OptInRequired"):
                raise
            _translate_blocked["v"] = True
            print("Amazon Translate is not available in this account; using Amazon Bedrock for translation")
    return bedrock_translate_chunk([text[:3000]], target)[0]

# ---------------------------------------------------------------- routes

def route_health(event):
    return {"ok": True, "region": REGION, "model": _working_model or MODEL_ID}


def route_catalog(event):
    qs = event.get("queryStringParameters") or {}
    city = (qs.get("city") or "all").lower()
    if city != "all" and city not in CITIES:
        raise AppError(400, "Unknown city")
    places, crafts, artisans = load_catalog(None if city == "all" else {city})
    out = {"cities": SEED["cities"], "places": places, "crafts": crafts, "artisans": artisans,
           "events": SEED.get("events", []), "funds": funds_with_totals()}
    if qs.get("lang") == "hi":
        try:
            out["hi"] = catalog_hindi()
        except Exception as e:  # noqa: BLE001
            print(f"Hindi catalog unavailable: {e}")
            out["hi"] = {}
    return out


def route_item(event):
    item_id = (event.get("pathParameters") or {}).get("id", "")
    item = get_item_raw(item_id)
    if item.get("type") == "draft":
        raise AppError(404, "Not found")
    return public_item(item)


TRANSLATABLE = {
    "place": ["name", "desc", "tip", "best_time", "area"],
    "craft": ["craft", "desc", "story", "process", "what_you_can_do", "where", "tip", "area"],
    "artisan": ["title", "tagline", "story_en", "process", "what_you_can_do", "craft", "area"],
    "itinerary": [],
}


def route_translate(event):
    body = parse_body(event)
    target = body.get("target", "hi")
    if target not in ("hi", "en"):
        raise AppError(400, "target must be 'hi' or 'en'")

    if body.get("id"):
        item = get_item_raw(body["id"])
        cache_key = f"i18n_{target}"
        if item.get(cache_key):
            return {"id": item["id"], "target": target, "fields": logic.from_ddb(item[cache_key])}
        fields, flat = {}, []
        for field in TRANSLATABLE.get(item.get("type"), []):
            value = item.get(field)
            if isinstance(value, list):
                flat.extend((field, k, v) for k, v in enumerate(value) if isinstance(v, str))
                fields[field] = list(value)
            elif isinstance(value, str) and value:
                flat.append((field, None, value))
        done = tr_many([v for _, _, v in flat], target)
        for (field, k, _), v in zip(flat, done):
            if k is None:
                fields[field] = v
            else:
                fields[field][k] = v
        table.update_item(Key={"id": item["id"]}, UpdateExpression="SET #k = :v",
                          ExpressionAttributeNames={"#k": cache_key}, ExpressionAttributeValues={":v": fields})
        return {"id": item["id"], "target": target, "fields": fields}

    source = body.get("source", "en")
    if source not in ("hi", "en"):
        raise AppError(400, "source must be 'hi' or 'en'")
    texts = body.get("texts")
    if isinstance(texts, list):  # batch: used for whole itineraries
        if len(texts) > 80:
            raise AppError(400, "Too many texts (max 80)")
        return {"target": target, "engine": "Amazon Translate",
                "translations": tr_many([logic.clean_text(t, 1000) if t else "" for t in texts], target, source)}
    text = logic.clean_text(body.get("text"), 4000)
    if not text:
        raise AppError(400, "Provide 'id', 'text' or 'texts'")
    return {"target": target, "text": tr(text, target, source)}


def route_speak(event):
    body = parse_body(event)
    text = logic.clean_text(body.get("text"), 1500)
    lang = body.get("lang", "en")
    if not text:
        raise AppError(400, "text is required")
    language_code = "hi-IN" if lang == "hi" else "en-IN"
    attempts = [("Kajal", "neural"), ("Aditi", "standard")]
    last_error = None
    for voice, engine in attempts:
        try:
            res = polly.synthesize_speech(Text=text, OutputFormat="mp3", VoiceId=voice,
                                          Engine=engine, LanguageCode=language_code)
            audio = res["AudioStream"].read()
            return {"audio_base64": base64.b64encode(audio).decode("ascii"), "voice": voice, "format": "mp3"}
        except Exception as e:  # try the next voice
            last_error = e
            print(f"Polly {voice}/{engine} failed: {e}")
    raise AppError(502, f"Speech synthesis failed: {last_error}")


def route_uploads(event):
    body = parse_body(event)
    files = body.get("files") or []
    if not isinstance(files, list) or not 1 <= len(files) <= 4:
        raise AppError(400, "Send 1 to 4 files")
    day = datetime.now(timezone.utc).strftime("%Y%m%d")
    out = []
    for f in files:
        ctype = (f or {}).get("contentType", "").split(";")[0].strip().lower()
        ext = logic.IMAGE_FORMATS.get(ctype) or logic.AUDIO_FORMATS.get(ctype)
        if not ext:
            raise AppError(400, f"Unsupported file type: {ctype}")
        key = f"{UPLOAD_PREFIX}{day}/{uuid.uuid4().hex}.{ext}"
        post = s3.generate_presigned_post(
            Bucket=MEDIA_BUCKET, Key=key,
            Fields={"Content-Type": ctype},
            Conditions=[{"Content-Type": ctype}, ["content-length-range", 1, MAX_UPLOAD_BYTES]],
            ExpiresIn=600,
        )
        out.append({"key": key, "url": post["url"], "fields": post["fields"], "public_url": media_url(key)})
    return {"uploads": out}


def route_transcribe_start(event):
    body = parse_body(event)
    key = body.get("audioKey", "")
    if not key.startswith(UPLOAD_PREFIX) or ".." in key:
        raise AppError(400, "Invalid audioKey")
    ext = key.rsplit(".", 1)[-1]
    if ext not in set(logic.AUDIO_FORMATS.values()):
        raise AppError(400, "Not an audio file")
    job = f"hv-{uuid.uuid4().hex}"
    transcribe.start_transcription_job(
        TranscriptionJobName=job,
        Media={"MediaFileUri": f"s3://{MEDIA_BUCKET}/{key}"},
        MediaFormat=ext,
        IdentifyLanguage=True,
        LanguageOptions=["hi-IN", "en-IN"],
        OutputBucketName=MEDIA_BUCKET,
        OutputKey=f"transcripts/{job}.json",
    )
    return {"job": job}


def route_transcribe_get(event):
    job = (event.get("pathParameters") or {}).get("job", "")
    if not JOB_RE.match(job):
        raise AppError(400, "Invalid job id")
    info = transcribe.get_transcription_job(TranscriptionJobName=job)["TranscriptionJob"]
    status = info["TranscriptionJobStatus"]
    if status == "FAILED":
        return {"status": "FAILED", "error": info.get("FailureReason", "Transcription failed")}
    if status != "COMPLETED":
        return {"status": status}
    obj = s3.get_object(Bucket=MEDIA_BUCKET, Key=f"transcripts/{job}.json")
    data = json.loads(obj["Body"].read())
    transcripts = data.get("results", {}).get("transcripts", [])
    text = transcripts[0]["transcript"] if transcripts else ""
    return {"status": "COMPLETED", "text": text, "language": info.get("LanguageCode", "")}


LISTING_SYSTEM = """You help traditional Indian artisans create an honest, warm listing so travellers can find and visit them.
You receive what the artisan said (often in Hindi or Hinglish, transcribed by speech recognition), optional typed notes, and photos of their work.

Rules:
- Use ONLY facts the artisan gave or that are clearly visible in the photos. Never invent prices, awards, years, family history or names.
- General, well-known facts about the craft itself (how it is traditionally made) are allowed and help travellers understand it.
- Write in simple, respectful English for travellers. Third person. No hype, no emojis.
- photo_check: say whether the photos actually show the craft described (handmade work of that type), with confidence and a short reason.

Reply with ONLY this JSON object:
{"craft": "short craft name", "title": "listing title, max 10 words", "tagline": "one sentence",
 "story_en": "90-160 words about the artisan and the craft",
 "process": ["3-5 short steps of how the craft is made"],
 "materials": ["main materials"],
 "what_you_can_do": ["2-4 things a visitor can do, only if plausible from what the artisan said; otherwise watch / buy directly"],
 "languages": ["languages the artisan speaks, if known"],
 "price_note": "only if the artisan mentioned prices, else empty string",
 "photo_check": {"matches_craft": true, "confidence": "high|medium|low", "notes": "short reason"}}"""


def read_image_block(key):
    if not key.startswith(UPLOAD_PREFIX) or ".." in key:
        raise AppError(400, "Invalid photo key")
    ext = key.rsplit(".", 1)[-1].lower()
    fmt = logic.BEDROCK_IMAGE_FORMATS.get(ext)
    if not fmt:
        raise AppError(400, "Photos must be JPEG, PNG or WebP")
    obj = s3.get_object(Bucket=MEDIA_BUCKET, Key=key)
    data = obj["Body"].read()
    if len(data) > 3_700_000:
        raise AppError(400, "Each photo must be under 3.7 MB")
    return {"image": {"format": fmt, "source": {"bytes": data}}}


def route_artisan_draft(event):
    body = parse_body(event)
    name = logic.clean_text(body.get("name"), 60)
    craft_hint = logic.clean_text(body.get("craft"), 60)
    area = logic.clean_text(body.get("area"), 80)
    transcript = logic.clean_text(body.get("transcript"), 4000)
    notes = logic.clean_text(body.get("notes"), 2000)
    photo_keys = body.get("photoKeys") or []
    city = (body.get("city") or "jaipur").lower()
    if city not in CITIES:
        raise AppError(400, "Pick one of our cities")
    try:
        lat, lng = float(body.get("lat")), float(body.get("lng"))
    except (TypeError, ValueError):  # no GPS: place the pin near the city centre
        lat = float(CITIES[city]["lat"]) + random.uniform(-0.01, 0.01)
        lng = float(CITIES[city]["lng"]) + random.uniform(-0.01, 0.01)
    if not craft_hint:
        raise AppError(400, "Tell us which craft you make")
    if not (transcript or notes):
        raise AppError(400, "Tell us about the craft by voice or text")
    if not isinstance(photo_keys, list) or len(photo_keys) > 3:
        raise AppError(400, "Add up to 3 photos")
    if not body.get("consent"):
        raise AppError(400, "Please agree that the listing can be shown publicly")
    if not (6 <= lat <= 38 and 68 <= lng <= 98):
        raise AppError(400, "Location must be in India")
    name = name or "A local artisan"

    # What the artisan said, in English, for the model and for the no-AI fallback.
    said = " ".join(x for x in (transcript, notes) if x)
    said_en = safe_tr(said, "en", "hi") if logic.has_devanagari(said) else said
    photos = [read_upload_bytes(k) for k in photo_keys]
    photo_labels = []
    for data, _ in photos:  # Amazon Rekognition: block unsafe photos, collect labels
        photo_labels.extend(lb for lb in moderate_photo(data) if lb not in photo_labels)
    ai = True
    try:
        content = [{"image": {"format": fmt, "source": {"bytes": data}}} for data, fmt in photos]
        content.append({"text": (
            f"Artisan name: {name}\nCraft (artisan's own words): {craft_hint}\n"
            f"Area: {area}, {CITY_NAMES[city]}\n"
            f"What the artisan said (speech transcript or typed, may be Hindi): {said or '(none)'}\n"
            f"English translation of what they said: {said_en or '(none)'}\n"
            f"Number of photos attached: {len(photo_keys)}"
        )})
        listing = logic.listing_from_model(ask_model_json(LISTING_SYSTEM, content, max_tokens=1500))
    except Exception as e:  # noqa: BLE001  (also timeouts)
        # AI unavailable: publish the artisan's own words (translated), clearly marked as not AI-checked.
        print(f"AI listing failed, using the artisan's own words: {e}")
        ai = False
        craft_en = safe_tr(craft_hint, "en", "hi") if logic.has_devanagari(craft_hint) else craft_hint
        listing = logic.listing_from_model({
            "craft": craft_en, "title": f"{craft_en} by {name}" if name != "A local artisan" else craft_en,
            "tagline": f"{craft_en} from {area + ', ' if area else ''}{CITY_NAMES[city]}",
            "story_en": said_en, "process": [], "what_you_can_do": ["Visit the workshop", "Buy directly from the maker"],
            "photo_check": {"matches_craft": False, "confidence": "low",
                            "notes": (f"AI check unavailable. Amazon Rekognition sees: {', '.join(photo_labels[:6])}."
                                      if photo_labels else "Photo check was not run (AI unavailable).") if photo_keys else "No photos added."},
        })

    listing["story_en"], pii_hidden = redact_pii(listing["story_en"])  # Amazon Comprehend PII redaction
    listing["tagline"], _ = redact_pii(listing["tagline"])
    hi = {
        "title": safe_tr(listing["title"], "hi"),
        "tagline": safe_tr(listing["tagline"], "hi"),
        "story_en": safe_tr(listing["story_en"], "hi"),
        "craft": safe_tr(listing["craft"], "hi"),
        "process": [safe_tr(s, "hi") for s in listing["process"]],
        "what_you_can_do": [safe_tr(s, "hi") for s in listing["what_you_can_do"]],
        "area": safe_tr(area, "hi") if area else "",
    }
    if logic.has_devanagari(said):
        hi["story_original"] = redact_pii(said)[0]  # keep the artisan's own Hindi words
    check = listing["photo_check"]
    verified = bool(photo_keys) and check["matches_craft"] and check["confidence"] in ("high", "medium")
    draft_id = f"d-{uuid.uuid4().hex[:16]}"
    contact = logic.clean_text(body.get("contact"), 30)
    draft = {
        "id": draft_id, "type": "draft", "city": city, "name": name, "area": area,
        "lat": lat, "lng": lng, "photos": photo_keys, "transcript": redact_pii(transcript)[0], "notes": redact_pii(notes)[0],
        **listing, "i18n_hi": hi, "verified": verified, "sample": False, "ai_written": ai,
        "pii_hidden": pii_hidden, "photo_labels": photo_labels[:8], "tags": key_phrases(listing["story_en"]),
        "contact_public": contact if (contact and body.get("showContact")) else "",
        "contact_private": contact, "created_at": now_iso(),
        "ttl": int(time.time()) + 7 * 24 * 3600,
    }
    table.put_item(Item=logic.to_ddb(draft))
    return public_item(draft)


def route_artisan_publish(event):
    body = parse_body(event)
    draft = get_item_raw(body.get("draftId", ""))
    if draft.get("type") != "draft":
        raise AppError(400, "Not a draft")
    artisan_id = "a-" + draft["id"][2:]
    token = secrets.token_urlsafe(16)  # private link for the artisan to see buyer requests
    item = {**draft, "id": artisan_id, "type": "artisan", "status": "published", "published_at": now_iso(),
            "owner_token": token}
    item.pop("ttl", None)
    table.put_item(Item=item)
    table.delete_item(Key={"id": draft["id"]})
    _cache["items"] = None  # show the new listing straight away
    metric(ListingsPublished=1)
    return {**public_item(item), "owner_token": token}


PLANNER_SYSTEM = """You are Sanjeevika's trip planner for Rajasthan, India. You plan culturally rich, realistic day-by-day journeys.
Mission: send travellers to real local makers so their visit supports traditional crafts. Every day must include at least one
stop of kind "maker" (a craft tradition or artisan) from that day's city when the catalog has one.

Rules:
- Use ONLY ids from the catalog. Never invent places. Each id at most once.
- Day N must only use catalog items whose "city" equals the city assigned to day N.
- Stops per day: {stops} (pace: {pace}). Long day trips (visit_min >= 180) count as two stops.
- Group each day geographically (check lat/lng). Respect best_time: forts in the morning, sunsets and markets in the evening.
- Give each stop a slot ("Morning", "Afternoon" or "Evening") and a realistic start time from about 09:00.
- 'why' is one specific sentence linked to the traveller's interests or notes.
- On days when the city changes, the theme should mention the move (for example "Jodhpur to Jaisalmer").

Reply with ONLY this JSON:
{{"title": "...", "summary": "2 sentences", "days": [{{"day": 1, "theme": "short theme",
 "stops": [{{"id": "catalog id", "slot": "Morning", "time": "09:00", "duration_min": 90, "why": "..."}}]}}],
 "tips": ["3-4 practical, responsible-travel tips"]}}"""


def compute_route(points):
    """points: list of (lat, lng). Uses Amazon Location Service routes; falls back to an estimate."""
    if len(points) < 2:
        return {"source": "none", "distance_km": 0, "duration_min": 0, "line": [[p[1], p[0]] for p in points]}
    if georoutes is not None:
        try:
            kwargs = {
                "Origin": [points[0][1], points[0][0]],
                "Destination": [points[-1][1], points[-1][0]],
                "TravelMode": "Car",
                "LegGeometryFormat": "Simple",
            }
            if len(points) > 2:
                kwargs["Waypoints"] = [{"Position": [p[1], p[0]]} for p in points[1:-1]]
            res = georoutes.calculate_routes(**kwargs)
            route = res["Routes"][0]
            line = []
            for leg in route.get("Legs", []):
                line.extend(leg.get("Geometry", {}).get("LineString", []))
            summary = route.get("Summary", {})
            if line:
                return {
                    "source": "amazon-location",
                    "distance_km": round(summary.get("Distance", 0) / 1000, 1),
                    "duration_min": int(round(summary.get("Duration", 0) / 60)),
                    "line": line,
                }
        except Exception as e:
            print(f"Location route failed, using estimate: {e}")
    return logic.straight_line_route(points)


def route_plan(event):
    body = parse_body(event)
    cities = [c for c in (str(x).lower() for x in (body.get("cities") or [body.get("city") or "jaipur"])) if c in CITIES]
    if not cities:
        raise AppError(400, "Pick at least one city")
    cities = list(dict.fromkeys(cities))[:6]
    days = logic.clamp_days(body.get("days"))
    pace = body.get("pace") if body.get("pace") in logic.PACE_STOPS else "balanced"
    interests = logic.clean_list(body.get("interests"), 8, 30)
    notes = logic.clean_text(body.get("notes") or body.get("query"), 500)
    include = [i for i in (body.get("include") or []) if isinstance(i, str)][:3]
    quiet = bool(body.get("quiet"))
    weather = logic.clean_text(body.get("weather"), 400)
    group = body.get("group") if isinstance(body.get("group"), dict) else {}
    group_text = logic.clean_text(f"{group.get('size', '')} people, {group.get('type', '')}", 80) if group else ""

    day_cities = logic.allocate_days(cities, days)
    places, crafts, artisans = load_catalog(set(day_cities))
    items = places + crafts + artisans
    by_id = {i["id"]: i for i in items}
    include = [i for i in include if i in by_id]
    for inc in include:  # make sure an included place's city is on the trip
        if by_id[inc]["city"] not in day_cities:
            day_cities[-1] = by_id[inc]["city"]
    schedule = "\n".join(f"Day {d + 1}: {CITY_NAMES[c]} (city id '{c}')" for d, c in enumerate(day_cities))
    user_text = (
        f"Interests: {', '.join(interests) or 'all'}\nPace: {pace}\nTraveller notes: {notes or '(none)'}\n"
        f"Group: {group_text or '(not given)'}\nWeather forecast: {weather or '(unknown)'}\n"
        f"Prefer quieter low_traffic places: {'yes' if quiet else 'no'}\n"
        f"Must include these ids: {', '.join(include) or '(none)'}\n\nDay-by-day cities:\n{schedule}\n\n"
        "Catalog (JSON lines):\n" + "\n".join(json.dumps(c) for c in logic.catalog_for_prompt(items))
    )
    planner = "bedrock"
    try:
        raw = ask_model_json(PLANNER_SYSTEM.format(stops=logic.PACE_STOPS[pace], pace=pace), [{"text": user_text}],
                             max_tokens=3000)
        plan = logic.validate_itinerary(raw, items, day_cities, pace, interests, notes, include, quiet)
    except Exception as e:  # noqa: BLE001  (also timeouts)
        # AI unavailable (model access, throttling) or unusable answer: use the rule-based planner.
        print(f"AI planner failed, using backup planner: {e}")
        planner = "rules"
        raw = logic.rule_based_itinerary(items, day_cities, CITY_NAMES, interests, notes, pace, include, quiet)
        plan = logic.validate_itinerary(raw, items, day_cities, pace, interests, notes, include, quiet)
        plan["summary"] = raw["summary"]
    plan["planner"] = planner

    total_km, total_min, source, prev = 0.0, 0, "amazon-location", None
    for day in plan["days"]:
        day["city_name"] = CITY_NAMES[day["city"]]
        if prev and prev != day["city"]:
            a, b = CITIES[prev], CITIES[day["city"]]
            day["travel"] = {"from": CITY_NAMES[prev], "to": day["city_name"],
                             **logic.city_travel((float(a["lat"]), float(a["lng"])), (float(b["lat"]), float(b["lng"])))}
        prev = day["city"]
        pts = [(float(by_id[s["id"]]["lat"]), float(by_id[s["id"]]["lng"])) for s in day["stops"]]
        day["route"] = compute_route(pts)
        total_km += day["route"]["distance_km"]
        total_min += day["route"]["duration_min"]
        if day["route"]["source"] != "amazon-location":
            source = "estimate"
        for s in day["stops"]:
            ref = by_id[s["id"]]
            s.update({"name": ref["name"], "kind": logic.item_kind(ref), "category": ref.get("category", ""),
                      "type": ref.get("type"), "city": ref["city"], "area": ref.get("area", ""),
                      "lat": ref["lat"], "lng": ref["lng"], "craft": ref.get("craft", ""),
                      "photo_q": ref.get("photo_q", ""), "photo_urls": ref.get("photo_urls", []),
                      "gi": ref.get("gi", False), "low_traffic": logic.is_low_traffic(ref)})

    if weather and planner == "rules":
        plan["tips"] = ([f"Weather check: {weather[:160]}. Outdoor sights are planned for the morning."] + plan["tips"])[:5]
    all_stops = [s for d in plan["days"] for s in d["stops"]]
    metric(TripsPlanned=1, MakerVisitsPlanned=sum(1 for s in all_stops if s["kind"] == "maker"),
           LowTrafficStopsPlanned=sum(1 for s in all_stops if s.get("low_traffic")))
    _insights["at"] = 0
    trip_id = f"t-{uuid.uuid4().hex[:16]}"
    record = {"id": trip_id, "type": "itinerary", "cities": cities, "quiet": quiet, "group": group_text, "notes": notes, "interests": interests,
              "pace": pace, "days_requested": days, **plan,
              "totals": {"distance_km": round(total_km, 1), "drive_min": total_min, "route_source": source,
                         "intercity_km": sum(d.get("travel", {}).get("distance_km", 0) for d in plan["days"])},
              "created_at": now_iso(), "ttl": int(time.time()) + 180 * 24 * 3600}
    table.put_item(Item=logic.to_ddb(record))
    return logic.from_ddb(logic.to_ddb(record))


# ---------------------------------------------------------------- trust, impact and community features

comprehend = boto3.client("comprehend", config=_cfg)
rekognition = boto3.client("rekognition", config=_cfg)
dynamodb = boto3.resource("dynamodb", config=_cfg)
PII_HIDE = {"PHONE", "EMAIL", "BANK_ACCOUNT_NUMBER", "CREDIT_DEBIT_NUMBER", "PIN", "PASSWORD", "IN_AADHAAR",
            "IN_PERMANENT_ACCOUNT_NUMBER", "IN_VOTER_NUMBER", "IN_NREGA", "SSN", "PASSPORT_NUMBER"}
PHONE_RE = re.compile(r"\+?\d[\d\s-]{8,}\d")


def metric(**counts):
    """CloudWatch Embedded Metric Format: a log line becomes custom metrics (namespace Sanjeevika)."""
    counts = {k: v for k, v in counts.items() if v}
    if counts:
        print(json.dumps({"_aws": {"Timestamp": int(time.time() * 1000), "CloudWatchMetrics": [{
            "Namespace": "Sanjeevika", "Dimensions": [[]],
            "Metrics": [{"Name": k, "Unit": "Count"} for k in counts]}]}, **counts}))


def redact_pii(text):
    """Hide phone numbers, emails, ID numbers etc. from public text (Amazon Comprehend + a phone regex)."""
    if not text:
        return text, []
    found = []
    if not logic.has_devanagari(text):
        try:
            ents = comprehend.detect_pii_entities(Text=text[:4500], LanguageCode="en")["Entities"]
            for e in sorted(ents, key=lambda e: -e["BeginOffset"]):
                if e["Type"] in PII_HIDE and e.get("Score", 0) >= 0.7:
                    text = text[:e["BeginOffset"]] + f"[{e['Type'].lower().replace('_', ' ')} hidden]" + text[e["EndOffset"]:]
                    found.append(e["Type"])
        except Exception as e:  # noqa: BLE001
            print(f"Comprehend PII check skipped: {e}")
    redacted = PHONE_RE.sub("[phone hidden]", text)
    if redacted != text:
        found.append("PHONE")
    return redacted, sorted(set(found))


def sentiment_of(text):
    try:
        lang = "hi" if logic.has_devanagari(text) else "en"
        return comprehend.detect_sentiment(Text=text[:4500], LanguageCode=lang)["Sentiment"].lower()
    except Exception as e:  # noqa: BLE001
        print(f"Comprehend sentiment skipped: {e}")
        return ""


def is_toxic(text):
    if logic.has_devanagari(text):
        return False
    try:
        res = comprehend.detect_toxic_content(TextSegments=[{"Text": text[:1000]}], LanguageCode="en")
        return res["ResultList"][0].get("Toxicity", 0) >= 0.7
    except Exception as e:  # noqa: BLE001
        print(f"Comprehend toxicity check skipped: {e}")
        return False


def key_phrases(text):
    try:
        res = comprehend.detect_key_phrases(Text=text[:4500], LanguageCode="en")
        phrases = sorted(res["KeyPhrases"], key=lambda k: -k.get("Score", 0))
        return list(dict.fromkeys(p["Text"].strip().lower() for p in phrases if 3 <= len(p["Text"]) <= 30))[:6]
    except Exception as e:  # noqa: BLE001
        print(f"Comprehend key phrases skipped: {e}")
        return []


def read_upload_bytes(key):
    if not key.startswith(UPLOAD_PREFIX) or ".." in key:
        raise AppError(400, "Invalid photo key")
    ext = key.rsplit(".", 1)[-1].lower()
    if ext not in logic.BEDROCK_IMAGE_FORMATS:
        raise AppError(400, "Photos must be JPEG, PNG or WebP")
    data = s3.get_object(Bucket=MEDIA_BUCKET, Key=key)["Body"].read()
    if len(data) > 3_700_000:
        raise AppError(400, "Each photo must be under 3.7 MB")
    return data, logic.BEDROCK_IMAGE_FORMATS[ext]


def moderate_photo(data):
    """Amazon Rekognition: block unsafe images; return the top labels it sees."""
    try:
        mod = rekognition.detect_moderation_labels(Image={"Bytes": data}, MinConfidence=80)["ModerationLabels"]
        if mod:
            raise AppError(400, "One of the photos looks unsuitable for a public listing. Please use a photo of your work.")
    except AppError:
        raise
    except Exception as e:  # noqa: BLE001
        print(f"Rekognition moderation skipped: {e}")
    try:
        labels = rekognition.detect_labels(Image={"Bytes": data}, MaxLabels=10, MinConfidence=70)["Labels"]
        return [lb["Name"] for lb in labels]
    except Exception as e:  # noqa: BLE001
        print(f"Rekognition labels skipped: {e}")
        return []


# ---------------------------------------------------------------- reviews (geo-verified) and flags

def route_reviews_get(event):
    item_id = (event.get("pathParameters") or {}).get("id", "")
    if not ID_RE.match(item_id or ""):
        raise AppError(400, "Invalid id")
    doc = table.get_item(Key={"id": f"rv-{item_id}"}).get("Item") or {}
    reviews = [r for r in logic.from_ddb(doc.get("reviews", [])) if int(r.get("flags", 0)) < 3]
    reviews.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    n = len(reviews)
    return {"item_id": item_id, "count": n,
            "average": round(sum(r["rating"] for r in reviews) / n, 1) if n else None,
            "geo_verified": sum(1 for r in reviews if r.get("geo_verified")), "reviews": reviews[:50]}


def route_reviews_post(event):
    body = parse_body(event)
    item_id = body.get("itemId", "")
    item = next((i for i in all_items() if i["id"] == item_id), None)
    if not item:
        raise AppError(404, "Place not found")
    try:
        rating = int(body.get("rating"))
    except (TypeError, ValueError):
        rating = 0
    if not 1 <= rating <= 5:
        raise AppError(400, "Rating must be 1 to 5 stars")
    text = logic.clean_text(body.get("text"), 600)
    if len(text) < 3:
        raise AppError(400, "Please write a few words")
    if is_toxic(text):
        raise AppError(400, "Please keep reviews respectful.")
    text, hidden = redact_pii(text)
    geo = False
    try:
        lat, lng, acc = float(body["lat"]), float(body["lng"]), float(body.get("accuracy") or 0)
        geo = acc <= 500 and logic.haversine_km((lat, lng), (float(item["lat"]), float(item["lng"]))) <= 1.5
    except (KeyError, TypeError, ValueError):
        pass
    review = {"id": uuid.uuid4().hex[:12], "rating": rating, "text": text,
              "name": logic.clean_text(body.get("name"), 40) or "Traveller", "geo_verified": geo,
              "sentiment": sentiment_of(text), "pii_hidden": hidden, "flags": 0, "created_at": now_iso()}
    table.update_item(
        Key={"id": f"rv-{item_id}"},
        UpdateExpression="SET #r = list_append(if_not_exists(#r, :empty), :new), #t = :type, item_id = :iid",
        ExpressionAttributeNames={"#r": "reviews", "#t": "type"},
        ExpressionAttributeValues={":empty": [], ":new": [logic.to_ddb(review)], ":type": "reviews", ":iid": item_id})
    metric(ReviewsPosted=1, GeoVerifiedReviews=1 if geo else 0)
    _insights["at"] = 0
    return review


def route_flag(event):
    """Community moderation: three reports hide a community listing or review until the team checks it."""
    body = parse_body(event)
    target = body.get("targetId", "")
    reason = logic.clean_text(body.get("reason"), 120) or "unspecified"
    if body.get("reviewId"):
        key = {"id": f"rv-{target}"}
        doc = table.get_item(Key=key).get("Item")
        if not doc:
            raise AppError(404, "Review not found")
        for r in doc["reviews"]:
            if r.get("id") == body["reviewId"]:
                r["flags"] = int(r.get("flags", 0)) + 1
        table.put_item(Item=doc)
        return {"ok": True}
    raw = get_item_raw(target)
    if raw.get("type") != "artisan":
        raise AppError(400, "Only community listings and reviews can be reported")
    res = table.update_item(Key={"id": target}, UpdateExpression="ADD flags :one SET last_flag = :r",
                            ExpressionAttributeValues={":one": 1, ":r": reason}, ReturnValues="ALL_NEW")
    if int(res["Attributes"].get("flags", 0)) >= 3:
        table.update_item(Key={"id": target}, UpdateExpression="SET #s = :h",
                          ExpressionAttributeNames={"#s": "status"}, ExpressionAttributeValues={":h": "hidden"})
        _cache["items"] = None
    return {"ok": True}


# ---------------------------------------------------------------- Snap & Discover (image search)

IDENTIFY_SYSTEM = """You identify Indian heritage sites and traditional crafts in photos for a heritage app.
You get a photo and a catalog (id, name, kind, city). Pick up to 3 catalog items the photo most likely shows
(the same monument, or the same craft tradition). If nothing matches, return an empty list.
Reply with ONLY JSON: {"description": "one sentence about what the photo shows",
"matches": [{"id": "catalog id", "confidence": "high|medium|low", "why": "short reason"}]}"""
LABEL_HINTS = {"pottery": ["pottery"], "vase": ["pottery"], "jar": ["pottery"], "pot": ["pottery"], "fort": ["fort"],
               "castle": ["fort", "palace"], "palace": ["palace"], "temple": ["temple"], "shrine": ["temple"],
               "textile": ["textiles", "block printing", "tie-dye"], "fabric": ["textiles"], "rug": ["rugs", "weaving"],
               "painting": ["painting", "frescoes", "murals"], "art": ["painting", "art"], "mural": ["murals", "frescoes"],
               "puppet": ["puppetry"], "jewelry": ["jewellery"], "bracelet": ["bangles"], "lake": ["lake"],
               "desert": ["desert", "dunes"], "sand": ["desert", "dunes"], "camel": ["desert"], "food": ["street food", "thali"],
               "stairs": ["stepwell"], "staircase": ["stepwell"], "well": ["stepwell"], "shoe": ["footwear"],
               "musical instrument": ["music"], "carving": ["carving"], "architecture": ["architecture"]}


def route_identify(event):
    body = parse_body(event)
    data, fmt = read_upload_bytes(body.get("photoKey", ""))
    labels = []
    try:
        labels = [lb["Name"] for lb in rekognition.detect_labels(Image={"Bytes": data}, MaxLabels=15,
                                                                   MinConfidence=60)["Labels"]]
    except Exception as e:  # noqa: BLE001
        print(f"Rekognition labels skipped: {e}")
    items = [i for i in all_items() if i["type"] in ("place", "craft")]
    by_id = {i["id"]: i for i in items}
    try:
        cat = "\n".join(json.dumps({"id": i["id"], "name": i["name"], "kind": logic.item_kind(i), "city": i["city"]})
                        for i in items)
        raw = ask_model_json(IDENTIFY_SYSTEM, [{"image": {"format": fmt, "source": {"bytes": data}}},
                                               {"text": f"Labels seen by Amazon Rekognition: {', '.join(labels) or 'none'}\n\nCatalog:\n{cat}"}],
                             max_tokens=600, temperature=0.1)
        matches = [{"id": m["id"], "confidence": str(m.get("confidence", "low")), "why": logic.clean_text(m.get("why"), 160)}
                   for m in (raw.get("matches") or []) if isinstance(m, dict) and m.get("id") in by_id][:3]
        return {"source": "bedrock", "description": logic.clean_text(raw.get("description"), 300),
                "labels": labels, "matches": matches}
    except Exception as e:  # noqa: BLE001
        print(f"AI identify failed, using Rekognition labels: {e}")
    hints = {h for lb in labels for h in LABEL_HINTS.get(lb.lower(), [])}
    scored = []
    for i in items:
        hay = " ".join([i["name"], " ".join(i.get("tags") or []), i.get("craft", "")]).lower()
        s = sum(1 for h in hints if h in hay)
        if s:
            scored.append((s, i["id"]))
    scored.sort(reverse=True)
    return {"source": "rekognition", "description": "", "labels": labels,
            "matches": [{"id": sid, "confidence": "low", "why": "Matches the labels Amazon Rekognition found"} for _, sid in scored[:3]]}


# ---------------------------------------------------------------- fundraisers (pledges only, no payments)

def fund_totals():
    keys = [{"id": f"fund-{f['id']}"} for f in SEED.get("funds", [])]
    if not keys:
        return {}
    try:
        res = dynamodb.batch_get_item(RequestItems={TABLE_NAME: {"Keys": keys}})
        return {i["id"][5:]: logic.from_ddb(i) for i in res["Responses"].get(TABLE_NAME, [])}
    except Exception as e:  # noqa: BLE001
        print(f"Fund totals unavailable: {e}")
        return {}


def funds_with_totals():
    totals = fund_totals()
    return [{**f, "pledged_inr": int(totals.get(f["id"], {}).get("total", 0)),
             "backers": int(totals.get(f["id"], {}).get("backers", 0))} for f in SEED.get("funds", [])]


def route_pledge(event):
    body = parse_body(event)
    fund = next((f for f in SEED.get("funds", []) if f["id"] == body.get("fundId")), None)
    if not fund:
        raise AppError(404, "Fundraiser not found")
    try:
        amount = int(body.get("amount"))
    except (TypeError, ValueError):
        amount = 0
    if not 50 <= amount <= 100000:
        raise AppError(400, "Pledge between ₹50 and ₹1,00,000")
    res = table.update_item(Key={"id": f"fund-{fund['id']}"},
                            UpdateExpression="ADD #t :a, backers :one SET #ty = :ty",
                            ExpressionAttributeNames={"#t": "total", "#ty": "type"},
                            ExpressionAttributeValues={":a": amount, ":one": 1, ":ty": "fundstat"},
                            ReturnValues="ALL_NEW")
    metric(Pledges=1)
    _insights["at"] = 0
    a = logic.from_ddb(res["Attributes"])
    return {"fundId": fund["id"], "pledged_inr": int(a.get("total", 0)), "backers": int(a.get("backers", 0))}


# ---------------------------------------------------------------- impact insights (for artisans, NGOs and government)

_insights = {"at": 0.0, "data": None}


def route_insights(event):
    if _insights["data"] is not None and time.time() - _insights["at"] < 60:
        return _insights["data"]
    rows, kwargs = [], {"FilterExpression": Attr("type").is_in(["itinerary", "artisan", "reviews", "enquiries"])}
    while True:
        page = table.scan(**kwargs)
        rows.extend(logic.from_ddb(page.get("Items", [])))
        if "LastEvaluatedKey" not in page:
            break
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    by_id = {i["id"]: i for i in all_items()}
    trips = [r for r in rows if r.get("type") == "itinerary"]
    listings = [r for r in rows if r.get("type") == "artisan" and r.get("status") == "published"]
    reviews = [rv for r in rows if r.get("type") == "reviews" for rv in r.get("reviews", [])]
    enq_docs = [r for r in rows if r.get("type") == "enquiries"]
    enquiries = [e for r in enq_docs for e in r.get("enquiries", [])]
    enq_by_city, enq_by_item = {}, {}
    for r in enq_docs:
        cname = CITY_NAMES.get(r.get("city"), r.get("city"))
        enq_by_city[cname] = enq_by_city.get(cname, 0) + len(r.get("enquiries", []))
        ref = by_id.get(r.get("item_id")) or {}
        name = ref.get("title") or ref.get("name") or r.get("item_id")
        enq_by_item[name] = enq_by_item.get(name, 0) + len(r.get("enquiries", []))
    stops = [s for t in trips for d in t.get("days", []) for s in d.get("stops", [])]
    maker_stops = [s for s in stops if s.get("kind") == "maker"]
    visits_by_city, visits_by_craft = {}, {}
    for s in maker_stops:
        visits_by_city[CITY_NAMES.get(s.get("city"), s.get("city"))] = visits_by_city.get(CITY_NAMES.get(s.get("city"), s.get("city")), 0) + 1
        visits_by_craft[s.get("name")] = visits_by_craft.get(s.get("name"), 0) + 1
    crafts = [i for i in by_id.values() if i["type"] == "craft"]
    funded = {f["craft_id"] for f in SEED.get("funds", [])}
    at_risk = [{"id": c["id"], "name": c["name"], "city": CITY_NAMES[c["city"]], "planned_visits": visits_by_craft.get(c["name"], 0),
                "community_listings": sum(1 for lst in listings if lst.get("city") == c["city"] and
                                          c["name"].split()[0].lower() in (lst.get("craft", "") + " " + lst.get("title", "")).lower()),
                "fundraiser": c["id"] in funded} for c in crafts]
    at_risk.sort(key=lambda c: (c["planned_visits"] + c["community_listings"], not c["fundraiser"]))
    sentiments = {}
    for rv in reviews:
        if rv.get("sentiment"):
            sentiments[rv["sentiment"]] = sentiments.get(rv["sentiment"], 0) + 1
    funds = funds_with_totals()
    data = {
        "generated_at": now_iso(),
        "trips_planned": len(trips),
        "ai_planned_share": round(100 * sum(1 for t in trips if t.get("planner") == "bedrock") / len(trips)) if trips else 0,
        "stops_planned": len(stops),
        "maker_visits_planned": len(maker_stops),
        "low_traffic_stops": sum(1 for s in stops if s.get("low_traffic")),
        "visits_by_city": visits_by_city,
        "top_crafts": sorted(visits_by_craft.items(), key=lambda kv: -kv[1])[:8],
        "listings_published": len(listings),
        "listings_by_city": {CITY_NAMES.get(c, c): sum(1 for lst in listings if lst.get("city") == c) for c in CITIES},
        "photo_checked_listings": sum(1 for lst in listings if lst.get("verified")),
        "reviews": len(reviews),
        "geo_verified_reviews": sum(1 for rv in reviews if rv.get("geo_verified")),
        "sentiment": sentiments,
        "pledged_inr": sum(f["pledged_inr"] for f in funds),
        "backers": sum(f["backers"] for f in funds),
        "least_supported_crafts": at_risk[:6],
        "artisans_listed": len(listings),
        "crafts_covered": len(crafts),
        "cities": len(CITIES),
        "places": sum(1 for i in by_id.values() if i["type"] == "place"),
        "buyer_enquiries": len(enquiries),
        "bulk_enquiries": sum(1 for e in enquiries if e.get("type") == "bulk"),
        "workshop_requests": sum(1 for e in enquiries if e.get("type") == "workshop"),
        "enquiries_by_city": enq_by_city,
        "top_enquired": sorted(enq_by_item.items(), key=lambda kv: -kv[1])[:8],
    }
    _insights.update(at=time.time(), data=data)
    return data


# ---------------------------------------------------------------- Hindi catalog (Amazon Translate, cached in DynamoDB)

HI_FIELDS = {"place": ["name", "desc", "tip", "area", "best_time"], "craft": ["craft", "desc", "tip", "area"],
             "city": ["name", "tagline", "intro", "best_season"], "event": ["name", "when", "where", "desc"],
             "fund": ["title", "need"]}
_hi = {"map": None}


def catalog_hindi():
    """id -> {field: Hindi text} for all curated content. Translated once in parallel, then cached."""
    key = {"id": f"i18n-hi-{SEED['version']}"}
    if _hi["map"] is None:
        _hi["map"] = logic.from_ddb((table.get_item(Key=key).get("Item") or {}).get("map", {}))
    hmap = _hi["map"]
    docs = ([("place", p) for p in SEED["places"]] + [("craft", c) for c in SEED["crafts"]] +
            [("city", c) for c in SEED["cities"]] + [("event", e) for e in SEED.get("events", [])] +
            [("fund", f) for f in SEED.get("funds", [])])
    todo = [(d["id"], f, d[f]) for kind, d in docs for f in HI_FIELDS[kind]
            if d.get(f) and f not in hmap.get(d["id"], {})]
    if todo:
        todo = todo[:200]  # a slice per request keeps us inside the API time limit; the next request continues
        done = tr_many([t for _, _, t in todo], "hi", budget_s=16)
        for (iid, field, orig), out in zip(todo, done):
            if out and out != orig:
                hmap.setdefault(iid, {})[field] = out
        table.put_item(Item={"id": key["id"], "type": "i18n", "map": hmap})
    return hmap


# ---------------------------------------------------------------- buyer enquiries (the income channel for artisans)

ENQ_TYPES = {"buy": "Wants to buy", "bulk": "Bulk / shop order", "workshop": "Workshop booking", "custom": "Custom order"}


def route_enquiry_post(event):
    """A buyer asks to buy, order in bulk, book a workshop or commission a piece. Stored privately for the artisan."""
    body = parse_body(event)
    target = body.get("targetId", "")
    item = next((i for i in all_items() if i["id"] == target and i["type"] in ("craft", "artisan")), None)
    if not item:
        raise AppError(404, "Artisan or craft not found")
    kind = body.get("type") if body.get("type") in ENQ_TYPES else "buy"
    message = logic.clean_text(body.get("message"), 600)
    contact = logic.clean_text(body.get("contact"), 40)
    if len(message) < 3:
        raise AppError(400, "Tell the artisan what you would like")
    if not contact or len(re.sub(r"\D", "", contact)) < 10 and "@" not in contact:
        raise AppError(400, "Add a phone number or email so the artisan can reply")
    if is_toxic(message):
        raise AppError(400, "Please keep messages respectful.")
    try:
        qty = max(1, min(int(body.get("quantity") or 1), 100000))
    except (TypeError, ValueError):
        qty = 1
    enq = {"id": uuid.uuid4().hex[:12], "type": kind, "label": ENQ_TYPES[kind], "message": message, "quantity": qty,
           "name": logic.clean_text(body.get("name"), 40) or "Buyer", "contact": contact,
           "budget": logic.clean_text(body.get("budget"), 40), "created_at": now_iso()}
    table.update_item(
        Key={"id": f"enq-{target}"},
        UpdateExpression="SET #e = list_append(if_not_exists(#e, :empty), :new), #t = :type, item_id = :iid, city = :c",
        ExpressionAttributeNames={"#e": "enquiries", "#t": "type"},
        ExpressionAttributeValues={":empty": [], ":new": [logic.to_ddb(enq)], ":type": "enquiries", ":iid": target,
                                   ":c": item["city"]})
    metric(BuyerEnquiries=1, BulkEnquiries=1 if kind == "bulk" else 0, WorkshopRequests=1 if kind == "workshop" else 0)
    _insights["at"] = 0
    direct = item.get("contact_public", "") if item["type"] == "artisan" else ""
    return {"ok": True, "id": enq["id"], "direct_contact": direct,
            "relay": item["type"] == "craft"}  # curated crafts: our team / partner NGO connects the buyer to makers


def route_enquiries_get(event):
    """The artisan's private page: buyer requests for their listing (needs the secret link from publishing)."""
    target = (event.get("pathParameters") or {}).get("id", "")
    key = (event.get("queryStringParameters") or {}).get("k", "")
    raw = get_item_raw(target)
    if raw.get("type") != "artisan" or not key or not secrets.compare_digest(str(raw.get("owner_token", "")), key):
        raise AppError(403, "This private link is not valid")
    doc = table.get_item(Key={"id": f"enq-{target}"}).get("Item") or {}
    enquiries = sorted(logic.from_ddb(doc.get("enquiries", [])), key=lambda e: e["created_at"], reverse=True)
    reviews = logic.from_ddb((table.get_item(Key={"id": f"rv-{target}"}).get("Item") or {}).get("reviews", []))
    visits = 0
    return {"listing": public_item(raw), "enquiries": enquiries, "reviews": len(reviews), "planned_visits": visits}


ROUTES = {
    "GET /health": route_health,
    "GET /catalog": route_catalog,
    "GET /items/{id}": route_item,
    "POST /translate": route_translate,
    "POST /speak": route_speak,
    "POST /uploads": route_uploads,
    "POST /transcribe": route_transcribe_start,
    "GET /transcribe/{job}": route_transcribe_get,
    "POST /artisans/draft": route_artisan_draft,
    "POST /artisans": route_artisan_publish,
    "POST /plan": route_plan,
    "GET /reviews/{id}": route_reviews_get,
    "POST /reviews": route_reviews_post,
    "POST /flag": route_flag,
    "POST /identify": route_identify,
    "POST /pledge": route_pledge,
    "GET /insights": route_insights,
    "POST /enquiries": route_enquiry_post,
    "GET /enquiries/{id}": route_enquiries_get,
}


def handler(event, context):
    route_key = event.get("routeKey", "")
    if event.get("requestContext", {}).get("http", {}).get("method") == "OPTIONS":
        return {"statusCode": 204, "body": ""}
    fn = ROUTES.get(route_key)
    if not fn:
        return respond(404, {"error": f"Unknown route {route_key}"})
    try:
        return respond(200, fn(event))
    except AppError as e:
        return respond(e.status, {"error": e.message})
    except ClientError as e:
        traceback.print_exc()
        code = e.response.get("Error", {}).get("Code", "")
        if e.operation_name == "Converse":
            return respond(502, {"error": f"AI model unavailable ({code}). Check Bedrock model access for {MODEL_ID}."})
        if code in ("ThrottlingException", "ProvisionedThroughputExceededException", "TooManyRequestsException"):
            return respond(429, {"error": "Too many requests right now. Please try again in a moment."})
        return respond(502, {"error": f"AWS service error in {e.operation_name} ({code})."})
    except Exception as e:
        traceback.print_exc()
        return respond(500, {"error": f"Server error ({type(e).__name__}). Please try again."})
