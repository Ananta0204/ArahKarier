import json
import re
from pathlib import Path

from app.schemas import Job, JobMatchResult, UserProfile, WorkMode

JOBS_PATH = Path(__file__).resolve().parent.parent / "data" / "sample_jobs.json"


def _norm(text: str) -> str:
    return text.strip().lower()


def _tokenize(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9+#]+", text.lower()) if len(t) > 1}


def load_sample_jobs(path: Path = JOBS_PATH) -> list[Job]:
    with path.open("r", encoding="utf-8") as f:
        raw = json.load(f)
    return [Job.model_validate(item) for item in raw]


def score_job(profile: UserProfile, job: Job) -> JobMatchResult:
    user_skills = {_norm(s) for s in profile.skills if s.strip()}
    req_skills = [_norm(s) for s in job.required_skills]
    nice_skills = [_norm(s) for s in job.nice_to_have_skills]

    matched_req = [s for s in req_skills if s in user_skills]
    missing_req = [s for s in req_skills if s not in user_skills]
    matched_nice = [s for s in nice_skills if s in user_skills]

    reasons: list[str] = []
    missing_requirements: list[str] = list(missing_req)
    score = 0.0

    # 1. Skill wajib (45 poin)
    if req_skills:
        skill_ratio = len(matched_req) / len(req_skills)
        score += skill_ratio * 45
        if matched_req:
            reasons.append(
                f"Menguasai {len(matched_req)}/{len(req_skills)} skill wajib ({', '.join(matched_req)})"
            )
    else:
        score += 30

    # 2. Skill nilai tambah (10 poin)
    if nice_skills and matched_nice:
        score += (len(matched_nice) / len(nice_skills)) * 10
        reasons.append(f"Nilai tambah: {', '.join(matched_nice)}")

    # 3. Relevansi role (15 poin)
    role_tokens = _tokenize(profile.target_role)
    job_tokens = _tokenize(job.title)
    if role_tokens and job_tokens:
        overlap = role_tokens & job_tokens
        if overlap:
            score += min(15.0, (len(overlap) / max(1, len(role_tokens))) * 18)
            reasons.append(f"Selaras dengan target role ({', '.join(sorted(overlap))})")

    # 4. Pengalaman kerja (10 poin)
    if profile.experience_years >= job.min_experience_years:
        score += 10
        reasons.append(
            f"Pengalaman memenuhi (≥ {job.min_experience_years:g} thn)"
        )
    else:
        gap = job.min_experience_years - profile.experience_years
        partial = max(0.0, 10.0 - gap * 4.0)
        score += partial
        missing_requirements.append(
            f"Pengalaman kurang ~{gap:.1f} thn (minimal {job.min_experience_years:g} thn)"
        )

    # 5. Lokasi/pulau & mode kerja (10 poin)
    pref_islands = {_norm(i) for i in profile.preferred_islands}
    pref_modes = set(profile.preferred_modes)
    if job.work_mode == "remote":
        score += 6
        reasons.append("Mode kerja remote (fleksibel lintas pulau)")
    elif not pref_islands or _norm(job.island) in pref_islands:
        score += 6
        reasons.append(f"Lokasi sesuai preferensi ({job.city}, {job.island})")
    if not pref_modes or job.work_mode in pref_modes:
        score += 4

    # 6. Rentang gaji (10 poin)
    if job.salary_max == 0 and job.salary_text:
        score += 7
        reasons.append(f"Gaji: {job.salary_text}")
    elif profile.expected_salary_min <= 0 or job.salary_max >= profile.expected_salary_min:
        score += 10
        if profile.expected_salary_min > 0:
            reasons.append("Plafon gaji memenuhi ekspektasi minimum")
    else:
        ratio = job.salary_max / max(1, profile.expected_salary_min)
        score += max(0.0, ratio * 6)
        missing_requirements.append("Estimasi gaji di bawah ekspektasi minimum")

    return JobMatchResult(
        job=job,
        fit_score=max(0, min(100, round(score))),
        matched_skills=matched_req + matched_nice,
        missing_requirements=missing_requirements,
        reasons=reasons,
    )


def rank_jobs(
    profile: UserProfile,
    jobs: list[Job],
    *,
    island_filter: str | None = None,
    work_mode_filter: WorkMode | None = None,
    min_salary_filter: int | None = None,
) -> list[JobMatchResult]:
    filtered = jobs
    if island_filter and island_filter.strip() and _norm(island_filter) != "semua":
        target = _norm(island_filter)
        filtered = [j for j in filtered if _norm(j.island) == target]
    if work_mode_filter:
        filtered = [j for j in filtered if j.work_mode == work_mode_filter]
    if min_salary_filter and min_salary_filter > 0:
        filtered = [j for j in filtered if j.salary_max >= min_salary_filter]

    results = [score_job(profile, job) for job in filtered]
    results.sort(key=lambda r: (r.fit_score, r.job.salary_max), reverse=True)
    return results
