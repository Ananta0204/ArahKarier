from fastapi.testclient import TestClient

from app import db
from app.main import app


def test_multi_user_onboarding_and_admin_control(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.db")
    db.init_db(db.DB_PATH)

    with TestClient(app) as user_client:
        # 1. Belum login ditolak
        assert user_client.get("/api/auth/me").status_code == 401

        # 2. Register akun baru -> onboarding_completed harus False
        res = user_client.post(
            "/api/auth/register",
            json={
                "full_name": "Budi Santoso",
                "email": "budi@example.com",
                "password": "password123",
            },
        )
        assert res.status_code == 200
        budi = res.json()
        assert budi["onboarding_completed"] is False
        assert budi["role"] == "user"

        # 3. User biasa tidak bisa akses admin
        assert user_client.get("/api/admin/overview").status_code == 403

        # 4. Selesaikan onboarding
        res = user_client.post(
            "/api/onboarding/complete",
            json={
                "full_name": "Budi Santoso",
                "target_role": "Backend Engineer Python",
                "experience_years": 2,
                "education": "S1 Informatika",
                "skills": ["python", "fastapi", "postgresql", "rest api", "git"],
                "preferred_islands": ["Jawa"],
                "preferred_modes": ["hybrid", "remote"],
                "expected_salary_min": 10000000,
                "expected_salary_max": 18000000,
            },
        )
        assert res.status_code == 200
        assert res.json()["user"]["onboarding_completed"] is True

        # 5. Match & detail loker punya koordinat peta lat/lng
        res = user_client.post("/api/match", json={})
        assert res.status_code == 200
        top_job_id = res.json()[0]["job"]["id"]
        assert top_job_id == "job-001"

        res = user_client.get(f"/api/jobs/{top_job_id}")
        assert res.status_code == 200
        detail_job = res.json()["match"]["job"]
        assert "lat" in detail_job and "lng" in detail_job
        assert res.json()["contacts"]["verified_count"] >= 1

        # 6. Upload CV menandai cv_uploaded = True
        res = user_client.post(
            "/api/cv/upload",
            files={"file": ("cv.txt", b"Budi\n2 tahun Python FastAPI Docker", "text/plain")},
        )
        assert res.status_code == 200
        assert res.json()["user"]["cv_uploaded"] is True

        # 7. Admin login, lihat overview, lalu suspend Budi
        with TestClient(app) as admin_client:
            res = admin_client.post(
                "/api/auth/login",
                json={"email": "admin@copilot.local", "password": "admin123"},
            )
            assert res.status_code == 200
            assert res.json()["role"] == "admin"

            ov = admin_client.get("/api/admin/overview")
            assert ov.status_code == 200
            assert ov.json()["stats"]["total_users"] == 2

            suspend = admin_client.patch(
                f"/api/admin/users/{budi['id']}",
                json={"is_active": False},
            )
            assert suspend.status_code == 200
            assert suspend.json()["is_active"] is False

        # 8. Sesi Budi langsung gugur setelah disuspend admin
        assert user_client.get("/api/auth/me").status_code == 401
