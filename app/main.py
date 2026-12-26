from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import HTMLResponse, StreamingResponse
import io
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field

from app import db
from app.auth import hash_password, verify_password
from app.schemas import (
    ISLANDS,
    AdminUserUpdateRequest,
    Job,
    JobMatchResult,
    LoginRequest,
    MatchRequest,
    OutreachRecord,
    OutreachStatus,
    PrepKit,
    RegisterRequest,
    UserProfile,
    UserPublic,
)
from app.services.contact_finder import get_contacts_summary
from app.services.cv_builder import build_cv_data, build_cv_docx_ats, build_cv_plain_text
from app.services.cv_parser import (
    audit_cv_text,
    build_cv_docx_bytes,
    build_cv_draft_from_profile,
    extract_text_from_upload,
    parse_cv_to_profile,
)
from app.services.outreach import generate_outreach_draft
from app.services.prep_kit import generate_prep_kit
from app.env_loader import get_env
from app.services.indonesia_jobs import fetch_indonesia_jobs
from app.services.job_fetcher import MAX_AGE_DAYS, cutoff_iso_date, sync_all_live_jobs
from app.services.ranker import load_sample_jobs, rank_jobs, score_job

SESSION_COOKIE = "cc_session"

app = FastAPI(title="ArahKarier — Career Intelligence & Job Matching", version="0.2.0")

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")


class OutreachDraftRequest(BaseModel):
    job_id: str


class OutreachUpdateRequest(BaseModel):
    subject: str | None = None
    body: str | None = None
    follow_up: str | None = None
    status: OutreachStatus | None = None
    notes: str | None = None


class PrepKitRequest(BaseModel):
    job_id: str
    invitation_text: str = Field(default="")


def _load_all_jobs() -> list[Job]:
    cutoff = cutoff_iso_date(MAX_AGE_DAYS)
    live = db.list_live_jobs(cutoff, db.DB_PATH)
    local = load_sample_jobs()
    # Gabungkan unik berdasarkan id (live terbaru di atas)
    seen: set[str] = set()
    merged: list[Job] = []
    for j in live + local:
        if j.id not in seen:
            seen.add(j.id)
            merged.append(j)
    return merged


def _find_job_or_404(job_id: str) -> Job:
    for job in _load_all_jobs():
        if job.id == job_id:
            return job
    raise HTTPException(status_code=404, detail=f"Lowongan '{job_id}' tidak ditemukan.")


def _default_profile(user: UserPublic) -> UserProfile:
    return UserProfile(
        full_name=user.full_name,
        target_role="Backend Engineer Python",
        experience_years=1.0,
        education="",
        skills=[],
        preferred_islands=["Jawa"],
        preferred_modes=["hybrid", "remote"],
        expected_salary_min=0,
        expected_salary_max=0,
    )


def _get_effective_profile(user: UserPublic) -> UserProfile:
    return db.get_profile(user.id, db.DB_PATH) or _default_profile(user)


def require_user(request: Request) -> UserPublic:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Silakan login terlebih dahulu.")
    user = db.get_user_by_session(token, db.DB_PATH)
    if not user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid atau akun dinonaktifkan.")
    return user


def require_admin(user: UserPublic = Depends(require_user)) -> UserPublic:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Akses khusus administrator.")
    return user


def _set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 7,  # 7 hari
    )


# ---------- HTML Entry ----------
@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={
            "title": "ArahKarier",
            "islands": ISLANDS,
        },
    )


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/api/meta")
async def meta():
    return {
        "islands": ISLANDS,
        "work_modes": ["remote", "hybrid", "onsite"],
        "outreach_statuses": [
            "drafted",
            "approved",
            "sent",
            "replied",
            "interview",
            "rejected",
        ],
    }


# ---------- Auth ----------
@app.post("/api/auth/register", response_model=UserPublic)
async def register(req: RegisterRequest, response: Response):
    email = req.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Format email tidak valid.")
    if db.get_user_auth_by_email(email, db.DB_PATH):
        raise HTTPException(status_code=409, detail="Email sudah terdaftar. Silakan login.")

    user = db.create_user(
        email=email,
        full_name=req.full_name,
        password_hash=hash_password(req.password),
        role="user",
        onboarding_completed=False,
        db_path=db.DB_PATH,
    )
    token = db.create_session(user.id, db.DB_PATH)
    _set_session_cookie(response, token)
    return user


@app.post("/api/auth/login", response_model=UserPublic)
async def login(req: LoginRequest, response: Response):
    row = db.get_user_auth_by_email(req.email, db.DB_PATH)
    if not row or not verify_password(req.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Email atau password salah.")
    if not row["is_active"]:
        raise HTTPException(status_code=403, detail="Akun ini sedang dinonaktifkan oleh admin.")

    token = db.create_session(row["id"], db.DB_PATH)
    _set_session_cookie(response, token)
    return db.get_user_by_id(row["id"], db.DB_PATH)


@app.post("/api/auth/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.delete_session(token, db.DB_PATH)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"status": "logged_out"}


@app.get("/api/auth/me")
async def auth_me(user: UserPublic = Depends(require_user)):
    profile = _get_effective_profile(user)
    return {"user": user, "profile": profile}


# ---------- Onboarding & Profile ----------
@app.post("/api/onboarding/complete")
async def complete_onboarding(
    profile: UserProfile, user: UserPublic = Depends(require_user)
):
    saved = db.save_profile(user.id, profile, db.DB_PATH)
    db.mark_onboarding_done(user.id, db.DB_PATH)
    refreshed = db.get_user_by_id(user.id, db.DB_PATH)
    return {"user": refreshed, "profile": saved}


@app.get("/api/profile")
async def read_profile(user: UserPublic = Depends(require_user)):
    saved = db.get_profile(user.id, db.DB_PATH)
    return {
        "saved": saved is not None,
        "profile": saved or _default_profile(user),
    }


@app.post("/api/profile", response_model=UserProfile)
async def upsert_profile(profile: UserProfile, user: UserPublic = Depends(require_user)):
    return db.save_profile(user.id, profile, db.DB_PATH)


@app.post("/api/profile/avatar")
async def upload_avatar(
    file: UploadFile = File(...), user: UserPublic = Depends(require_user)
):
    import secrets
    from pathlib import Path

    allowed = {".png": "png", ".jpg": "jpg", ".jpeg": "jpg", ".webp": "webp"}
    ext = Path(file.filename or "").suffix.lower()
    if ext not in allowed:
        raise HTTPException(
            status_code=400, detail="Format foto harus PNG, JPG, JPEG, atau WEBP."
        )
    content = await file.read()
    if len(content) > 2 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran foto maksimal 2 MB.")

    avatar_dir = Path("static/uploads/avatars")
    avatar_dir.mkdir(parents=True, exist_ok=True)

    # Hapus foto lama milik user ini agar storage tetap rapi
    for old in avatar_dir.glob(f"user-{user.id}-*"):
        old.unlink(missing_ok=True)

    filename = f"user-{user.id}-{secrets.token_hex(6)}.{allowed[ext]}"
    (avatar_dir / filename).write_bytes(content)

    profile = _get_effective_profile(user)
    profile.avatar_url = f"/static/uploads/avatars/{filename}"
    saved = db.save_profile(user.id, profile, db.DB_PATH)
    return {"avatar_url": saved.avatar_url, "profile": saved}


@app.delete("/api/profile/avatar")
async def remove_avatar(user: UserPublic = Depends(require_user)):
    from pathlib import Path

    avatar_dir = Path("static/uploads/avatars")
    if avatar_dir.exists():
        for old in avatar_dir.glob(f"user-{user.id}-*"):
            old.unlink(missing_ok=True)
    profile = _get_effective_profile(user)
    profile.avatar_url = ""
    saved = db.save_profile(user.id, profile, db.DB_PATH)
    return {"status": "removed", "profile": saved}


# ---------- CV Upload & Draft ----------
@app.post("/api/cv/upload")
async def upload_cv(
    file: UploadFile = File(...), user: UserPublic = Depends(require_user)
):
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran file maksimal 5 MB.")
    try:
        raw_text = extract_text_from_upload(file.filename or "", content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Gagal membaca isi file CV. Pastikan file PDF/DOCX tidak rusak atau terkunci.",
        ) from exc

    if not raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Teks tidak terdeteksi (kemungkinan PDF hasil scan). Coba versi teks/DOCX.",
        )

    base = _get_effective_profile(user)
    parsed = parse_cv_to_profile(raw_text, base_profile=base)
    saved_profile = db.save_profile(user.id, parsed["profile"], db.DB_PATH)
    db.mark_cv_uploaded(user.id, db.DB_PATH)
    ranked = rank_jobs(saved_profile, _load_all_jobs())[:3]
    top_matches = [
        {
            "job_id": r.job.id,
            "title": r.job.title,
            "company": r.job.company,
            "fit_score": r.fit_score,
            "missing_requirements": r.missing_requirements[:3],
        }
        for r in ranked
    ]
    audit = audit_cv_text(raw_text, saved_profile, top_matches=top_matches)

    return {
        "filename": file.filename,
        "extracted_skills": parsed["extracted_skills"],
        "extracted_education": parsed["extracted_education"],
        "estimated_experience_years": parsed["estimated_experience_years"],
        "preview_length": parsed["preview_length"],
        "audit": audit,
        "profile": saved_profile,
        "user": db.get_user_by_id(user.id, db.DB_PATH),
    }


@app.post("/api/cv/export-docx")
async def export_cv_docx(
    profile: UserProfile | None = None,
    lang: str = "id",
    include_photo: bool = True,
    user: UserPublic = Depends(require_user),
):
    target = profile or _get_effective_profile(user)
    docx_bytes = build_cv_docx_ats(target, lang=lang, include_photo=include_photo)
    safe = "".join(c if c.isalnum() else "-" for c in target.full_name.lower()).strip("-") or "kandidat"
    suffix = "en" if str(lang).lower() == "en" else "id"
    return StreamingResponse(
        io.BytesIO(docx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="cv-{safe}-{suffix}.docx"'},
    )


@app.post("/api/cv/draft")
async def draft_cv(
    profile: UserProfile | None = None,
    lang: str = "id",
    include_photo: bool = True,
    user: UserPublic = Depends(require_user),
):
    target = profile or _get_effective_profile(user)
    data = build_cv_data(target, lang=lang, include_photo=include_photo)
    return {"draft": build_cv_plain_text(data), "cv": data}


# ---------- Jobs & Matching ----------
@app.get("/api/jobs", response_model=list[Job])
async def list_jobs(
    source: str | None = None, user: UserPublic = Depends(require_user)
):
    jobs = _load_all_jobs()
    if source and source.strip():
        target = source.strip().lower()
        jobs = [j for j in jobs if j.source_name.lower() == target]
    return jobs


@app.get("/api/jobs/sync-status")
async def jobs_sync_status(user: UserPublic = Depends(require_user)):
    cutoff = cutoff_iso_date(MAX_AGE_DAYS)
    info = db.get_last_sync_info(cutoff, db.DB_PATH)
    return {
        "max_age_days": MAX_AGE_DAYS,
        "local_sample_jobs": len(load_sample_jobs()),
        "serpapi_configured": bool(get_env("SERPAPI_API_KEY")),
        **info,
    }


class IndonesiaSyncRequest(BaseModel):
    query: str = Field(min_length=2, max_length=100)
    location: str = Field(default="Indonesia", max_length=80)


@app.post("/api/jobs/sync-indonesia")
async def trigger_indonesia_sync(
    req: IndonesiaSyncRequest, user: UserPublic = Depends(require_user)
):
    try:
        return fetch_indonesia_jobs(
            query=req.query,
            location=req.location,
            max_age_days=MAX_AGE_DAYS,
            db_path=db.DB_PATH,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail=f"Gagal mengambil data SerpApi: {exc}"
        ) from exc


@app.post("/api/jobs/sync")
async def trigger_jobs_sync(user: UserPublic = Depends(require_user)):
    return sync_all_live_jobs(
        limit_per_source=35, max_age_days=MAX_AGE_DAYS, db_path=db.DB_PATH
    )


@app.get("/api/jobs/{job_id}")
async def job_detail(job_id: str, user: UserPublic = Depends(require_user)):
    job = _find_job_or_404(job_id)
    profile = _get_effective_profile(user)
    match = score_job(profile, job)
    contacts = get_contacts_summary(job)
    return {"match": match, "contacts": contacts}


@app.post("/api/match", response_model=list[JobMatchResult])
async def match_jobs(req: MatchRequest, user: UserPublic = Depends(require_user)):
    profile = req.profile or _get_effective_profile(user)
    jobs = _load_all_jobs()
    if req.source_filter and req.source_filter.strip():
        sf = req.source_filter.strip().lower()
        if sf == "live":
            jobs = [j for j in jobs if j.source_name.lower() != "lokal"]
        else:
            jobs = [j for j in jobs if j.source_name.lower() == sf]
    return rank_jobs(
        profile,
        jobs,
        island_filter=req.island_filter,
        work_mode_filter=req.work_mode_filter,
        min_salary_filter=req.min_salary_filter,
    )


@app.get("/api/jobs/{job_id}/contacts")
async def job_contacts(job_id: str, user: UserPublic = Depends(require_user)):
    job = _find_job_or_404(job_id)
    return get_contacts_summary(job)


# ---------- Outreach & Tracker ----------
@app.post("/api/outreach/draft", response_model=OutreachRecord)
async def create_outreach_draft(
    req: OutreachDraftRequest, user: UserPublic = Depends(require_user)
):
    job = _find_job_or_404(req.job_id)
    profile = _get_effective_profile(user)
    scored = score_job(profile, job)
    return generate_outreach_draft(profile, job, matched_skills=scored.matched_skills)


@app.post("/api/outreach", response_model=OutreachRecord)
async def save_outreach_item(
    record: OutreachRecord, user: UserPublic = Depends(require_user)
):
    return db.create_outreach(user.id, record, db.DB_PATH)


@app.get("/api/outreach", response_model=list[OutreachRecord])
async def list_outreach_items(user: UserPublic = Depends(require_user)):
    return db.list_outreach(user.id, db.DB_PATH)


@app.patch("/api/outreach/{record_id}", response_model=OutreachRecord)
async def update_outreach_item(
    record_id: int,
    req: OutreachUpdateRequest,
    user: UserPublic = Depends(require_user),
):
    updated = db.update_outreach(
        user.id,
        record_id,
        subject=req.subject,
        body=req.body,
        follow_up=req.follow_up,
        status=req.status,
        notes=req.notes,
        db_path=db.DB_PATH,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Data outreach tidak ditemukan.")
    return updated


@app.delete("/api/outreach/{record_id}")
async def remove_outreach_item(record_id: int, user: UserPublic = Depends(require_user)):
    ok = db.delete_outreach(user.id, record_id, db.DB_PATH)
    if not ok:
        raise HTTPException(status_code=404, detail="Data outreach tidak ditemukan.")
    return {"status": "deleted", "id": record_id}


@app.post("/api/prep-kit", response_model=PrepKit)
async def create_prep_kit(
    req: PrepKitRequest, user: UserPublic = Depends(require_user)
):
    job = _find_job_or_404(req.job_id)
    profile = _get_effective_profile(user)
    scored = score_job(profile, job)
    return generate_prep_kit(
        profile,
        job,
        missing_requirements=scored.missing_requirements,
        invitation_text=req.invitation_text,
    )


# ---------- Admin Control ----------
@app.get("/api/admin/overview")
async def admin_overview(admin: UserPublic = Depends(require_admin)):
    return {
        "stats": db.get_admin_stats(db.DB_PATH),
        "users": db.list_users(db.DB_PATH),
    }


@app.patch("/api/admin/users/{user_id}", response_model=UserPublic)
async def admin_update_user(
    user_id: int,
    req: AdminUserUpdateRequest,
    admin: UserPublic = Depends(require_admin),
):
    if user_id == admin.id and req.is_active is False:
        raise HTTPException(status_code=400, detail="Admin tidak bisa menonaktifkan akun sendiri.")
    updated = db.update_user_admin(
        user_id, is_active=req.is_active, role=req.role, db_path=db.DB_PATH
    )
    if not updated:
        raise HTTPException(status_code=404, detail="User tidak ditemukan.")
    return updated


@app.delete("/api/admin/users/{user_id}")
async def admin_delete_user(user_id: int, admin: UserPublic = Depends(require_admin)):
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Admin tidak bisa menghapus akun sendiri.")
    ok = db.delete_user(user_id, db.DB_PATH)
    if not ok:
        raise HTTPException(status_code=404, detail="User tidak ditemukan.")
    return {"status": "deleted", "user_id": user_id}

@app.get("/api/regions")
async def get_regions():
    import json
    from pathlib import Path
    data_path = Path(__file__).resolve().parent / "data" / "indonesia_regions.json"
    return json.loads(data_path.read_text(encoding="utf-8"))


class CustomCertRequest(BaseModel):
    name: str = Field(min_length=2, max_length=140)


@app.get("/api/certificates/search")
async def search_certificates(q: str = ""):
    import json
    from pathlib import Path
    data_path = Path(__file__).resolve().parent / "data" / "certificates_catalog.json"
    base_catalog: list[str] = json.loads(data_path.read_text(encoding="utf-8"))
    custom = db.list_custom_certificates(db.DB_PATH)
    # Gabungkan katalog bawaan + sertifikat custom dari SQLite (unik)
    seen: set[str] = set()
    catalog: list[str] = []
    for item in custom + base_catalog:
        key = item.lower()
        if key not in seen:
            seen.add(key)
            catalog.append(item)
    query = q.strip().lower()
    if not query:
        return {"items": catalog[:12], "query": q, "source": "local_db_catalog"}
    matches = [c for c in catalog if query in c.lower()]
    return {"items": matches[:15], "query": q, "source": "local_db_catalog"}


@app.post("/api/certificates/add")
async def add_certificate(req: CustomCertRequest, user: UserPublic = Depends(require_user)):
    db.add_custom_certificate(req.name, db.DB_PATH)
    return {"status": "saved", "name": req.name.strip()}
