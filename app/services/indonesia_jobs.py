import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from app import db
from app.env_loader import get_env
from app.schemas import Job, JobContact
from app.services.cv_parser import extract_skills
from app.services.job_fetcher import MAX_AGE_DAYS, cutoff_iso_date

REGIONS_PATH = Path(__file__).resolve().parent.parent / "data" / "indonesia_regions.json"


def _load_region_index() -> list[dict]:
    """Ratatkan indonesia_regions.json jadi daftar kota/provinsi + koordinat."""
    if not REGIONS_PATH.exists():
        return []
    raw = json.loads(REGIONS_PATH.read_text(encoding="utf-8"))
    index: list[dict] = []
    for island, isl_data in raw.items():
        for prov, prov_data in (isl_data.get("provinces") or {}).items():
            for city, coords in (prov_data.get("cities") or {}).items():
                index.append(
                    {
                        "name": city,
                        "island": island,
                        "city": city,
                        "lat": float(coords[0]),
                        "lng": float(coords[1]),
                    }
                )
            p_center = prov_data.get("center") or [-6.2088, 106.8456]
            index.append(
                {
                    "name": prov,
                    "island": island,
                    "city": prov,
                    "lat": float(p_center[0]),
                    "lng": float(p_center[1]),
                }
            )
    # Urutkan dari nama terpanjang agar "Jakarta Selatan" cocok sebelum "Jakarta"
    index.sort(key=lambda x: len(x["name"]), reverse=True)
    return index


def resolve_indonesia_location(location_text: str, fallback_loc: str = "Indonesia") -> tuple[str, str, float, float]:
    hay = f"{location_text} {fallback_loc}".lower()
    for entry in _load_region_index():
        if entry["name"].lower() in hay:
            return entry["island"], entry["city"], entry["lat"], entry["lng"]
    return "Jawa", (location_text or fallback_loc or "Indonesia")[:48], -6.2088, 106.8456


def parse_relative_posted_at(raw_text: str, now: datetime | None = None) -> tuple[str, bool]:
    """
    Konversi teks relatif Google Jobs (mis. '3 hari yang lalu', '2 weeks ago')
    menjadi (YYYY-MM-DD, masih_dalam_60_hari).
    """
    ref = now or datetime.now(timezone.utc)
    text = (raw_text or "").strip().lower()
    if not text:
        # Jika Google Jobs tidak menampilkan tanggal, anggap aktif terbaru hari ini
        return ref.strftime("%Y-%m-%d"), True

    match = re.search(r"(\d+)\s*\+?\s*(menit|minute|jam|hour|hari|day|minggu|week|bulan|month|tahun|year)", text)
    if not match:
        if any(k in text for k in ["hari ini", "today", "just now", "baru saja"]):
            return ref.strftime("%Y-%m-%d"), True
        return ref.strftime("%Y-%m-%d"), True

    num = int(match.group(1))
    unit = match.group(2)
    if unit in ("menit", "minute", "jam", "hour"):
        days_ago = 0
    elif unit in ("hari", "day"):
        days_ago = num
    elif unit in ("minggu", "week"):
        days_ago = num * 7
    elif unit in ("bulan", "month"):
        days_ago = num * 30
    else:
        days_ago = num * 365

    dt = ref - timedelta(days=days_ago)
    return dt.strftime("%Y-%m-%d"), days_ago <= MAX_AGE_DAYS


def _make_job_id(raw_id: str, title: str, company: str) -> str:
    seed = raw_id or f"{title}-{company}"
    digest = hashlib.sha1(seed.encode("utf-8")).hexdigest()[:12]
    return f"gjobs-id-{digest}"


def normalize_serpapi_job(item: dict, fallback_location: str = "Indonesia") -> Job | None:
    title = str(item.get("title") or "").strip()
    company = str(item.get("company_name") or "").strip()
    if not title or not company:
        return None

    ext = item.get("detected_extensions") or {}
    posted_raw = str(ext.get("posted_at") or "")
    posted_at, is_fresh = parse_relative_posted_at(posted_raw)
    if not is_fresh:
        return None

    raw_loc = str(item.get("location") or fallback_location).strip()
    island, city, lat, lng = resolve_indonesia_location(raw_loc, fallback_location)
    desc = str(item.get("description") or "").strip()
    is_remote = bool(ext.get("work_from_home")) or ("remote" in f"{title} {raw_loc}".lower())
    work_mode = "remote" if is_remote else ("hybrid" if "hybrid" in desc.lower() else "onsite")

    salary_text = str(ext.get("salary") or "").strip()
    if not salary_text:
        for e in (item.get("extensions") or []):
            es = str(e)
            if any(tok in es.lower() for tok in ["rp", "idr", "jt", "juta", "month", "bulan", "$"]):
                salary_text = es
                break

    apply_options = item.get("apply_options") or []
    contacts: list[JobContact] = []
    primary_url = str(item.get("share_link") or "").strip()

    for opt in apply_options[:3]:
        opt_link = str(opt.get("link") or "").strip()
        opt_title = str(opt.get("title") or "Portal Lamaran").strip()
        if opt_link:
            if not primary_url:
                primary_url = opt_link
            contacts.append(
                JobContact(
                    label=f"Lamar via {opt_title}",
                    value=opt_link,
                    channel="portal",
                    status="verified",
                    source="Google Jobs (SerpApi)",
                    note="Tautan lamaran resmi dari hasil Google Jobs.",
                )
            )

    if not primary_url:
        return None

    if not contacts:
        contacts.append(
            JobContact(
                label=f"Halaman {item.get('via') or 'Google Jobs'}",
                value=primary_url,
                channel="portal",
                status="verified",
                source="Google Jobs (SerpApi)",
                note="Tautan sumber lowongan.",
            )
        )

    skills = extract_skills(f"{title} {desc}")[:8]
    short_desc = (desc[:420].rsplit(" ", 1)[0] + "…") if len(desc) > 420 else desc

    return Job(
        id=_make_job_id(str(item.get("job_id") or ""), title, company),
        title=title,
        company=company,
        island=island,
        city=city,
        lat=lat,
        lng=lng,
        work_mode=work_mode,
        salary_min=0,
        salary_max=0,
        salary_text=salary_text or "Lihat halaman resmi",
        min_experience_years=1,
        required_skills=skills,
        nice_to_have_skills=[],
        description=short_desc or "Lihat detail lengkap pada tautan lamaran.",
        source_url=primary_url,
        source_name="Google Jobs ID",
        posted_at=posted_at,
        contacts=contacts,
    )


def fetch_indonesia_jobs(
    query: str,
    location: str = "Indonesia",
    *,
    api_key: str | None = None,
    max_age_days: int = MAX_AGE_DAYS,
    db_path: Path = db.DB_PATH,
    timeout: float = 20.0,
) -> dict:
    key = (api_key if api_key is not None else get_env("SERPAPI_API_KEY")).strip()
    if not key:
        raise RuntimeError(
            "SERPAPI_API_KEY belum diisi. Buat file .env dari .env.example lalu isi API key gratis dari serpapi.com."
        )

    clean_q = query.strip()
    clean_loc = location.strip() or "Indonesia"
    if "indonesia" not in clean_loc.lower():
        clean_loc = f"{clean_loc}, Indonesia"

    # Coba dari spesifik -> lebih luas agar hasil tetap ada untuk kota/role Indonesia
    attempts: list[tuple[str, str]] = [(clean_q, clean_loc)]
    words = clean_q.split()
    if len(words) > 2:
        attempts.append((" ".join(words[:2]), clean_loc))
    if clean_loc.lower() != "indonesia":
        attempts.append((clean_q, "Indonesia"))
    if len(words) > 1:
        attempts.append((words[0], "Indonesia"))

    data: dict = {}
    used_q, used_loc = clean_q, clean_loc
    last_err = ""
    for try_q, try_loc in attempts:
        params = {
            "engine": "google_jobs",
            "google_domain": "google.com",
            "q": try_q,
            "location": try_loc,
            "gl": "id",
            "hl": "id",
            "api_key": key,
        }
        resp = httpx.get("https://serpapi.com/search.json", params=params, timeout=timeout)
        resp.raise_for_status()
        cand = resp.json()
        err_msg = str(cand.get("error") or "")
        if not err_msg and (cand.get("jobs_results") or []):
            data = cand
            used_q, used_loc = try_q, try_loc
            last_err = ""
            break
        last_err = err_msg or "Tidak ada lowongan ditemukan."
        # Hentikan retry hanya bila masalah autentikasi / kuota
        if any(k in last_err.lower() for k in ["invalid api key", "run out of searches", "unauthorized"]):
            break

    if last_err and not data:
        raise RuntimeError(
            f"Belum ada hasil di Google Jobs untuk '{clean_q}' ({clean_loc}). Coba kata kunci lebih umum seperti 'Python', 'Backend', 'Admin', atau 'Data Analyst'."
        )
    query, location = used_q, used_loc

    raw_jobs = data.get("jobs_results") or []
    kept: list[Job] = []
    for item in raw_jobs:
        normalized = normalize_serpapi_job(item, fallback_location=location)
        if normalized:
            kept.append(normalized)

    saved = db.upsert_live_jobs(kept, db_path=db_path)
    cutoff = cutoff_iso_date(max_age_days)
    pruned = db.prune_old_jobs(cutoff, db_path=db_path)
    db.record_sync_log(
        "Google Jobs ID",
        len(raw_jobs),
        saved,
        "ok",
        f"q={query} | loc={location}",
        db_path=db_path,
    )
    info = db.get_last_sync_info(cutoff, db_path=db_path)
    return {
        "query": query,
        "location": location,
        "fetched": len(raw_jobs),
        "kept": saved,
        "pruned_old_jobs": pruned,
        "total_live_jobs": info["total_live_jobs"],
        "by_source": info["by_source"],
    }
