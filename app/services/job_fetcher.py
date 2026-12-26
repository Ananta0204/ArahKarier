import html
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from app import db
from app.schemas import Job, JobContact
from app.services.cv_parser import extract_skills

MAX_AGE_DAYS = 60
HEADERS = {"User-Agent": "ArahKarier/0.2 (+local-dev)"}


def cutoff_iso_date(max_age_days: int = MAX_AGE_DAYS) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=max_age_days)).strftime("%Y-%m-%d")


def _clean_html(raw: str, max_len: int = 420) -> str:
    text = re.sub(r"<[^>]+>", " ", raw or "")
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_len:
        return text[: max_len - 1].rsplit(" ", 1)[0] + "…"
    return text


def _parse_iso_dt(value: str) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _is_within_window(dt: datetime | None, max_age_days: int) -> bool:
    if dt is None:
        return False
    cutoff = datetime.now(timezone.utc) - timedelta(days=max_age_days)
    return dt >= cutoff


def fetch_remotive_jobs(
    limit: int = 40,
    max_age_days: int = MAX_AGE_DAYS,
    timeout: float = 15.0,
) -> tuple[list[Job], int]:
    """Tarik lowongan remote aktif dari Remotive API (gratis, tanpa API key)."""
    url = f"https://remotive.com/api/remote-jobs?limit={limit}"
    resp = httpx.get(url, headers=HEADERS, timeout=timeout, follow_redirects=True)
    resp.raise_for_status()
    raw_jobs = resp.json().get("jobs", [])

    kept: list[Job] = []
    for item in raw_jobs:
        dt = _parse_iso_dt(str(item.get("publication_date") or ""))
        if not _is_within_window(dt, max_age_days):
            continue

        title = str(item.get("title") or "").strip()
        company = str(item.get("company_name") or "").strip()
        job_url = str(item.get("url") or "").strip()
        if not title or not company or not job_url:
            continue

        desc_plain = _clean_html(str(item.get("description") or ""))
        raw_tags = [str(t).strip().lower() for t in (item.get("tags") or []) if t]
        extracted = extract_skills(f"{title} {desc_plain}")
        skills = list(dict.fromkeys(raw_tags[:6] + extracted))[:8]

        salary_raw = str(item.get("salary") or "").strip()
        location = str(item.get("candidate_required_location") or "Worldwide").strip()

        kept.append(
            Job(
                id=f"remotive-{item.get('id')}",
                title=title,
                company=company,
                island="Remote Global",
                city=location[:48] or "Worldwide",
                lat=-6.2088,
                lng=106.8456,
                work_mode="remote",
                salary_min=0,
                salary_max=0,
                salary_text=salary_raw or "Lihat halaman resmi",
                min_experience_years=1,
                required_skills=skills,
                nice_to_have_skills=[],
                description=desc_plain or "Lihat detail lengkap di halaman resmi Remotive.",
                source_url=job_url,
                source_name="Remotive",
                posted_at=dt.strftime("%Y-%m-%d"),
                contacts=[
                    JobContact(
                        label="Halaman Lamaran Resmi (Remotive)",
                        value=job_url,
                        channel="portal",
                        status="verified",
                        source="Remotive Public API",
                        note="Gunakan tautan resmi untuk melamar & atribusi sumber.",
                    )
                ],
            )
        )
    return kept, len(raw_jobs)


def fetch_arbeitnow_jobs(
    limit: int = 40,
    max_age_days: int = MAX_AGE_DAYS,
    timeout: float = 15.0,
) -> tuple[list[Job], int]:
    """Tarik lowongan aktif dari Arbeitnow API (gratis, tanpa API key)."""
    url = "https://www.arbeitnow.com/api/job-board-api"
    resp = httpx.get(url, headers=HEADERS, timeout=timeout, follow_redirects=True)
    resp.raise_for_status()
    raw_jobs = (resp.json().get("data") or [])[:limit]

    kept: list[Job] = []
    for item in raw_jobs:
        ts = item.get("created_at")
        dt = (
            datetime.fromtimestamp(int(ts), tz=timezone.utc)
            if isinstance(ts, (int, float))
            else None
        )
        if not _is_within_window(dt, max_age_days):
            continue

        title = str(item.get("title") or "").strip()
        company = str(item.get("company_name") or "").strip()
        job_url = str(item.get("url") or "").strip()
        slug = str(item.get("slug") or "").strip()
        if not title or not company or not job_url or not slug:
            continue

        desc_plain = _clean_html(str(item.get("description") or ""))
        raw_tags = [str(t).strip().lower() for t in (item.get("tags") or []) if t]
        extracted = extract_skills(f"{title} {desc_plain}")
        skills = list(dict.fromkeys(raw_tags[:6] + extracted))[:8]

        is_remote = bool(item.get("remote"))
        location = str(item.get("location") or ("Remote" if is_remote else "Europe")).strip()

        kept.append(
            Job(
                id=f"arbeitnow-{slug[:48]}",
                title=title,
                company=company,
                island="Remote Global" if is_remote else "Internasional",
                city=location[:48],
                lat=52.5200,  # Berlin fallback (pusat feed Arbeitnow)
                lng=13.4050,
                work_mode="remote" if is_remote else "hybrid",
                salary_min=0,
                salary_max=0,
                salary_text="Lihat halaman resmi",
                min_experience_years=1,
                required_skills=skills,
                nice_to_have_skills=[],
                description=desc_plain or "Lihat detail lengkap di halaman resmi Arbeitnow.",
                source_url=job_url,
                source_name="Arbeitnow",
                posted_at=dt.strftime("%Y-%m-%d"),
                contacts=[
                    JobContact(
                        label="Halaman Lamaran Resmi (Arbeitnow)",
                        value=job_url,
                        channel="portal",
                        status="verified",
                        source="Arbeitnow Public API",
                        note="Data disinkronkan dari portal ATS publik.",
                    )
                ],
            )
        )
    return kept, len(raw_jobs)


def sync_all_live_jobs(
    *,
    limit_per_source: int = 35,
    max_age_days: int = MAX_AGE_DAYS,
    db_path: Path = db.DB_PATH,
) -> dict:
    cutoff = cutoff_iso_date(max_age_days)
    sources = [
        ("Remotive", lambda: fetch_remotive_jobs(limit=limit_per_source, max_age_days=max_age_days)),
        ("Arbeitnow", lambda: fetch_arbeitnow_jobs(limit=limit_per_source, max_age_days=max_age_days)),
    ]

    summary: list[dict] = []
    total_saved = 0

    for name, fn in sources:
        try:
            jobs, fetched_count = fn()
            saved = db.upsert_live_jobs(jobs, db_path=db_path)
            total_saved += saved
            db.record_sync_log(name, fetched_count, saved, "ok", f"Cutoff >= {cutoff}", db_path=db_path)
            summary.append({"source": name, "fetched": fetched_count, "kept": saved, "status": "ok"})
        except Exception as exc:
            note = str(exc)[:180]
            db.record_sync_log(name, 0, 0, "error", note, db_path=db_path)
            summary.append({"source": name, "fetched": 0, "kept": 0, "status": "error", "note": note})

    pruned = db.prune_old_jobs(cutoff, db_path=db_path)
    info = db.get_last_sync_info(cutoff, db_path=db_path)
    return {
        "max_age_days": max_age_days,
        "cutoff_date": cutoff,
        "saved_this_run": total_saved,
        "pruned_old_jobs": pruned,
        "sources": summary,
        "total_live_jobs": info["total_live_jobs"],
        "by_source": info["by_source"],
    }
