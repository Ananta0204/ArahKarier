from app.schemas import UserProfile
from app.services.ranker import load_sample_jobs, rank_jobs


def _backend_profile() -> UserProfile:
    return UserProfile(
        full_name="Ananta",
        target_role="Backend Engineer Python",
        experience_years=2.0,
        skills=["Python", "FastAPI", "PostgreSQL", "REST API", "Git"],
        preferred_islands=["Jawa"],
        preferred_modes=["hybrid", "remote"],
        expected_salary_min=10_000_000,
    )


def test_top_match_is_backend_python():
    jobs = load_sample_jobs()
    results = rank_jobs(_backend_profile(), jobs)
    assert len(results) == len(jobs)
    assert results[0].job.id == "job-001"
    assert results[0].fit_score >= 85
    assert results[0].reasons


def test_filter_by_island():
    jobs = load_sample_jobs()
    results = rank_jobs(_backend_profile(), jobs, island_filter="Bali & Nusa")
    assert len(results) == 1
    assert results[0].job.island == "Bali & Nusa"


def test_filter_by_work_mode_and_salary():
    jobs = load_sample_jobs()
    results = rank_jobs(
        _backend_profile(),
        jobs,
        work_mode_filter="remote",
        min_salary_filter=15_000_000,
    )
    assert results
    assert all(r.job.work_mode == "remote" for r in results)
    assert all(r.job.salary_max >= 15_000_000 for r in results)


def test_missing_requirements_detected():
    jobs = load_sample_jobs()
    junior = _backend_profile().model_copy(
        update={"experience_years": 0.5, "skills": ["Python", "Git"]}
    )
    results = rank_jobs(junior, jobs)
    backend = next(r for r in results if r.job.id == "job-001")
    assert "fastapi" in backend.missing_requirements
    assert any("Pengalaman kurang" in m for m in backend.missing_requirements)
