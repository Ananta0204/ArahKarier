from app.schemas import Job, OutreachRecord, UserProfile
from app.services.contact_finder import get_contacts_summary


def generate_outreach_draft(
    profile: UserProfile,
    job: Job,
    matched_skills: list[str] | None = None,
) -> OutreachRecord:
    summary = get_contacts_summary(job)
    contact = summary["recommended"]

    recipient = contact.value if contact else job.source_url
    recipient_status = contact.status if contact else "inferred"

    highlight_skills = (matched_skills or profile.skills)[:4]
    skills_phrase = (
        ", ".join(highlight_skills)
        if highlight_skills
        else f"pengalaman di bidang {profile.target_role}"
    )

    sig_lines = [f"Salam hangat,\n{profile.full_name}"]
    if profile.phone:
        sig_lines.append(profile.phone)
    if profile.portfolio_url:
        sig_lines.append(f"Portofolio: {profile.portfolio_url}")
    if profile.github_url:
        sig_lines.append(f"GitHub: {profile.github_url}")
    if profile.linkedin_url:
        sig_lines.append(f"LinkedIn: {profile.linkedin_url}")
    signature = "\n".join(sig_lines)

    subject = f"Lamaran {job.title} — {profile.full_name}"
    body = (
        f"Halo Tim Rekrutmen {job.company},\n\n"
        f"Saya {profile.full_name}, tertarik melamar posisi {job.title} "
        f"({job.work_mode}, {job.city}).\n\n"
        f"Dengan pengalaman {profile.experience_years:g} tahun serta penguasaan di {skills_phrase}, "
        f"saya siap berkontribusi secara terstruktur pada kebutuhan tim {job.company}.\n\n"
        f"CV terbaru dan ringkasan proyek relevan siap saya lampirkan. "
        f"Apakah tersedia waktu singkat minggu ini untuk berdiskusi lebih lanjut?\n\n"
        f"{signature}"
    )
    follow_up = (
        f"Halo Tim {job.company}, izin melakukan follow-up singkat terkait lamaran saya "
        f"untuk posisi {job.title} beberapa hari lalu. Jika terdapat informasi tambahan atau "
        f"portofolio yang dibutuhkan, dengan senang hati saya kirimkan. Terima kasih."
    )

    note = (
        "Kontak berstatus inferred — pastikan kembali tujuan sebelum mengirim."
        if recipient_status == "inferred"
        else "Tinjau draf terlebih dahulu sebelum disimpan atau dikirim."
    )

    return OutreachRecord(
        job_id=job.id,
        job_title=job.title,
        company=job.company,
        recipient=recipient,
        recipient_status=recipient_status,
        subject=subject,
        body=body,
        follow_up=follow_up,
        status="drafted",
        notes=note,
    )
