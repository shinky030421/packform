"""Fixed-purpose GenRank data reader. API keys never leave the server."""
from __future__ import annotations
import copy
import datetime as dt
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from .spec_resolver import enrich

BASE = "https://www.genrank.com/api/v2"
DATA = Path(__file__).resolve().parent.parent / "public" / "data"
PURPOSES = (
    "budget-friendly-suitcases-ko",
    "carry-suitcases-frequent-flyers-ko",
    "fashion-luggage-best-size-capacity",
    "fashion-luggage-transactional-size-capacity",
)
LOCK = threading.Lock()
cached = None
cached_at = 0.0
cached_ttl = 0

def read(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))

def utc_now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

def ttl_seconds():
    # Sunday uses the lower normal quota. Refresh at most every three hours.
    return 10800 if dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).weekday() == 6 else 3600

def get(path, params, key):
    query = urllib.parse.urlencode({"language": "ko", **params})
    request = urllib.request.Request(BASE + path + "?" + query, headers={
        "Authorization": "Bearer " + key,
        "Accept": "application/json",
        "User-Agent": "Packform/2.0",
    })
    with urllib.request.urlopen(request, timeout=6) as response:
        return json.load(response)

def candidates(result):
    # A mention means one successful API answer containing the exact entity.
    # Never count an entity twice within the same answer.
    counts = {}
    ok_responses = 0
    for response in result.get("responses") or []:
        if not isinstance(response,dict):
            continue
        if response.get("status") != "ok":
            continue
        ok_responses += 1
        seen = set()
        for entity in response.get("entities") or []:
            if not isinstance(entity,dict):
                continue
            eid, slug, name = entity.get("id"), entity.get("slug"), entity.get("name")
            if not eid or not isinstance(slug, str) or not isinstance(name, str) or eid in seen:
                continue
            seen.add(eid)
            row = counts.setdefault(eid, {"id": eid, "slug": slug, "name": name, "mentions": 0})
            row["mentions"] += 1
    return sorted(counts.values(), key=lambda r: (-r["mentions"], r["name"])), ok_responses

def fallback_payload(reason, message):
    snapshot, travel = read("genrank-snapshot.json"), read("travel-snapshot.json")
    snapshot["questions"] = [q for q in snapshot["questions"] if q["slug"] in PURPOSES]
    for q in snapshot["questions"] + travel["groups"]:
        q["data_origin"] = "snapshot"
    return {"snapshot": snapshot, "travel": travel, "live": False,
            "state": reason, "message": message, "checked_at": utc_now(), "last_successful_api_at": None, "specs": [], "travel_specs": [],
            "rankings_origin": "snapshot", "cache_seconds": (1800 if reason in ("quota","auth") else 900 if reason in ("network_error","upstream_error","empty") else 300)}

def error_message(exc):
    if isinstance(exc, urllib.error.HTTPError):
        code = exc.code
        return "quota" if code == 429 else "auth" if code in (401, 403) else "upstream_error", {
            401: "GenRank API 인증에 실패했습니다.",
            403: "GenRank API 접근이 거절되었습니다.",
            429: "GenRank API 요청 한도에 도달했습니다.",
        }.get(code, "GenRank API 응답 오류가 발생했습니다.")
    if isinstance(exc, (TimeoutError, urllib.error.URLError)):
        return "network_error", "GenRank API 연결 시간이 초과되었거나 네트워크가 응답하지 않습니다."
    return "upstream_error", "GenRank API 응답 형식을 확인할 수 없습니다."

def refresh():
    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not key:
        return fallback_payload("unconfigured", "서버에 GenRank API 키가 설정되지 않았습니다.")
    result = fallback_payload("upstream_error", "")
    snapshot, travel = result["snapshot"], result["travel"]
    groups = snapshot["questions"] + travel["groups"]
    slugs = [q["slug"] for q in groups]
    try:
        bulk = get("/questions/results", {"slugs": ",".join(slugs)}, key)
        lookup = {q["question"]["slug"]: q for q in bulk["results"] if isinstance(q,dict) and isinstance(q.get("question"),dict) and isinstance(q["question"].get("slug"),str)}
    except Exception as exc:
        reason, msg = error_message(exc)
        return fallback_payload(reason, msg)
    empty, missing, fresh = [], [], []
    for q in groups:
        slug = q["slug"]
        record = lookup.get(slug)
        if not record:
            missing.append(slug)
            continue
        try:
            rows, count = candidates(record)
        except (TypeError,AttributeError,ValueError):
            missing.append(slug)
            continue
        if not isinstance(record.get("week_start"),str) or not record["week_start"]:
            missing.append(slug)
            continue
        q.update(text=record["question"].get("text") or q["text"],
                 week_start=record["week_start"], candidates=rows,
                 answers=count, data_origin="live")
        fresh.append(slug)
        if not rows:
            empty.append(slug)
    try:
        rankings = get("/categories/products-fashion-luggage/rankings", {"limit": 50}, key)
        if not isinstance(rankings.get("week_start"),str) or not isinstance(rankings.get("rankings"),list):
            raise ValueError("Invalid rankings")
        snapshot.update(week_start=rankings["week_start"], rankings=[r for r in rankings["rankings"] if isinstance(r,dict) and isinstance(r.get("slug"),str) and isinstance(r.get("rank"),int)])
        result["rankings_origin"] = "live"
    except Exception:
        result["rankings_origin"] = "snapshot"
    if not fresh:
        return fallback_payload("empty", "최신 질문 응답을 가져오지 못했습니다. 수집본을 표시합니다.")
    result["live"] = True
    result["state"] = "partial" if missing or empty or result["rankings_origin"]!="live" else "live"
    result["message"] = ("일부 질문의 최신 응답이 없거나 비어 있습니다. 데이터별 상태를 표시합니다."
                         if result["state"] == "partial" else "최신 공개 측정 주의 API 응답을 확인했습니다.")
    result["empty_questions"], result["missing_questions"] = empty, missing
    result["cache_seconds"] = ttl_seconds()
    # Enrich only manufacturer pages explicitly cited in the same API response.
    # Catalogue already contains vetted dimensions; lack of a new model's confirmed
    # dimensions does not turn it into an invented product size.
    try:
        catalogue = read("specs.json")
        known = {r["id"] for r in catalogue} | {a for r in catalogue for a in r.get("aliases", [])}
        result["specs"] = enrich([lookup[slug] for slug in fresh if slug in PURPOSES], known)
    except Exception:
        result["specs"] = []
    try:
        catalogue = read("travel-specs.json")
        known = {r["id"] for r in catalogue} | {a for r in catalogue for a in r.get("aliases", [])}
        result["travel_specs"] = enrich([lookup[slug] for slug in fresh if slug not in PURPOSES], known, travel=True)
    except Exception:
        result["travel_specs"] = []
    result["checked_at"] = utc_now()
    result["last_successful_api_at"] = result["checked_at"]
    return result

def get_data():
    global cached, cached_at, cached_ttl
    with LOCK:
        now = time.monotonic()
        if cached is not None and now-cached_at < cached_ttl:
            value = copy.deepcopy(cached)
            value["server_cache"] = True
            value["remaining_seconds"] = max(0,int(cached_ttl-(now-cached_at)))
            return value
        value = refresh()
        # Retain previous API results on a transient failure, clearly distinguish
        # them from both fresh and initial bundled data. Live empty lists stay empty.
        if cached is not None and value["state"] != "live":
            old_groups={q["slug"]:q for q in cached["snapshot"]["questions"]+cached["travel"]["groups"]}
            stale=False
            for q in value["snapshot"]["questions"]+value["travel"]["groups"]:
                old=old_groups.get(q["slug"],{})
                if q.get("data_origin")=="snapshot" and old.get("data_origin") in ("live","stale"):
                    q.update(copy.deepcopy(old),data_origin="stale")
                    stale=True
            if value["rankings_origin"]=="snapshot" and cached["rankings_origin"] in ("live","stale"):
                value["snapshot"].update(rankings=copy.deepcopy(cached["snapshot"]["rankings"]),week_start=cached["snapshot"]["week_start"])
                value["rankings_origin"]="stale"
                stale=True
            if stale:
                for field in ("specs","travel_specs"):
                    merged={x["id"]:x for x in cached.get(field,[])}
                    merged.update({x["id"]:x for x in value.get(field,[])})
                    value[field]=list(merged.values())
                value["message"]+=" 직전 API 응답은 갱신 실패 상태로 표시합니다."
        if not value.get("last_successful_api_at") and cached:
            value["last_successful_api_at"] = cached.get("last_successful_api_at")
        cached_ttl = value["cache_seconds"]
        # Absolute UTC expiry is stable even when CDN serves the JSON later.
        value["cache_expires_at"] = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=cached_ttl)).isoformat(timespec="milliseconds")
        cached, cached_at = copy.deepcopy(value), time.monotonic()
        value["server_cache"] = False
        value["remaining_seconds"] = cached_ttl
        return value
