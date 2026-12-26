from app.schemas import Job, JobContact


def get_contacts_summary(job: Job) -> dict:
    verified: list[JobContact] = [c for c in job.contacts if c.status == "verified"]
    inferred: list[JobContact] = [c for c in job.contacts if c.status == "inferred"]

    ordered = verified + inferred
    recommended = ordered[0] if ordered else None

    return {
        "job_id": job.id,
        "company": job.company,
        "verified": verified,
        "inferred": inferred,
        "ordered": ordered,
        "verified_count": len(verified),
        "inferred_count": len(inferred),
        "recommended": recommended,
        "warning": (
            "Hanya kontak berstatus inferred yang ditemukan — verifikasi ulang sebelum menghubungi."
            if not verified and inferred
            else ""
        ),
    }
