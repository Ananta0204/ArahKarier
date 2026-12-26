from app.schemas import Job, PrepKit, UserProfile


def _rupiah(amount: int) -> str:
    return f"Rp {amount:,}".replace(",", ".")


def generate_prep_kit(
    profile: UserProfile,
    job: Job,
    missing_requirements: list[str] | None = None,
    invitation_text: str = "",
) -> PrepKit:
    missing = missing_requirements or []
    checklist = [
        f"Pahami ulang kebutuhan inti posisi {job.title}: {', '.join(job.required_skills[:5])}.",
        f"Siapkan 1 studi kasus/proyek terbaik yang relevan dengan {job.company}.",
        f"Uji koneksi, mikrofon, dan salinan CV terbaru (terutama jika {job.work_mode}).",
    ]
    for skill in job.nice_to_have_skills[:2]:
        checklist.append(f"Baca konsep dasar nilai tambah: {skill}.")
    if missing:
        checklist.append(
            f"Siapkan rencana belajar cepat untuk gap requirement: {', '.join(missing[:3])}."
        )
    if invitation_text.strip():
        checklist.append("Catat nama pewawancara, platform, dan durasi dari undangan yang ditempel.")

    qa = [
        {
            "q": f"Mengapa Anda tertarik bergabung sebagai {job.title} di {job.company}?",
            "a": (
                f"Soroti kecocokan pengalaman {profile.experience_years:g} tahun Anda dengan fokus "
                f"bisnis {job.company} dan mode kerja {job.work_mode} di {job.city}."
            ),
        },
        {
            "q": "Ceritakan proyek teknis atau pencapaian yang paling menantang.",
            "a": "Gunakan format STAR (Situasi, Tugas, Aksi, Hasil terukur) dalam 60–90 detik.",
        },
        {
            "q": (
                f"Bagaimana Anda menutup kekurangan pada {', '.join(missing[:2])}?"
                if missing
                else f"Bagaimana cara Anda menjaga kualitas saat menangani {', '.join(job.required_skills[:2])}?"
            ),
            "a": (
                "Jujur soal pengalaman saat ini, tunjukkan konsep serupa yang sudah dikuasai, "
                "dan jelaskan langkah praktik konkret dalam 2–4 minggu pertama."
            ),
        },
    ]

    negotiation = [
        f"Rentang estimasi pasar lowongan ini: {_rupiah(job.salary_min)} – {_rupiah(job.salary_max)}.",
        (
            f"Ekspektasi minimum Anda saat ini: {_rupiah(profile.expected_salary_min)} "
            f"(buka negosiasi di sekitar titik tengah–atas rentang bila skill cocok)."
            if profile.expected_salary_min > 0
            else "Tentukan angka batas bawah dan target ideal sebelum masuk tahap akhir."
        ),
        "Tanyakan komponen di luar gaji pokok: THR, asuransi, tunjangan kerja/relokasi, dan jadwal evaluasi.",
    ]

    return PrepKit(
        job_id=job.id,
        company=job.company,
        role=job.title,
        technical_checklist=checklist,
        interview_qa=qa,
        negotiation_points=negotiation,
    )
