import io
import re

from docx import Document
from docx.shared import Pt
from pypdf import PdfReader

from app.schemas import UserProfile

KNOWN_SKILLS = [
    "python", "fastapi", "django", "flask", "laravel", "php", "node.js", "nodejs",
    "express", "java", "kotlin", "golang", "go", "c++", "c#", "rust",
    "sql", "postgresql", "mysql", "sqlite", "mongodb", "redis", "firebase",
    "rest api", "graphql", "git", "github", "docker", "kubernetes", "linux",
    "ci/cd", "pytest", "aws", "gcp", "azure", "terraform",
    "javascript", "typescript", "react", "next.js", "nextjs", "vue", "html", "css",
    "tailwind", "bootstrap", "responsive design",
    "excel", "google sheets", "power bi", "tableau", "looker",
    "data visualization", "data analysis", "statistics", "machine learning",
    "prompt engineering", "llm", "llm evaluation", "nlp",
    "networking", "troubleshooting", "security", "cybersecurity",
    "figma", "ui/ux", "wireframing", "design system", "user research",
    "canva", "photoshop", "illustrator", "video editing",
    "seo", "digital marketing", "copywriting", "content writing", "social media",
    "project management", "scrum", "agile", "postman", "jira", "notion",
]

SECTION_KEYWORDS = {
    "Ringkasan / Profil": ["summary", "ringkasan", "profil", "profile", "about me", "tentang saya"],
    "Pengalaman / Proyek": ["experience", "pengalaman", "project", "proyek", "magang", "internship", "kerja"],
    "Pendidikan": ["education", "pendidikan", "universitas", "university", "institut", "sekolah", "smk", "s1", "d3"],
    "Keahlian / Skill": ["skill", "keahlian", "kemampuan", "tech stack", "tools", "teknologi"],
    "Sertifikasi / Pelatihan": ["certificate", "sertifikat", "sertifikasi", "bootcamp", "pelatihan", "course", "dicoding", "revou", "coursera"],
}

ACTION_VERBS = [
    "membangun", "mengembangkan", "merancang", "mengelola", "meningkatkan", "mengoptimalkan",
    "membuat", "menganalisis", "memimpin", "berhasil", "mengurangi", "mengotomasi",
    "built", "developed", "designed", "managed", "improved", "optimized", "led", "created", "reduced", "automated",
]


def extract_text_from_upload(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        return "\n".join((page.extract_text() or "") for page in reader.pages).strip()
    if lower.endswith(".docx"):
        doc = Document(io.BytesIO(content))
        return "\n".join(p.text for p in doc.paragraphs if p.text.strip()).strip()
    if lower.endswith(".txt"):
        return content.decode("utf-8", errors="ignore").strip()
    raise ValueError("Format file belum didukung. Gunakan PDF, DOCX, atau TXT.")


def extract_skills(text: str) -> list[str]:
    lower = text.lower()
    found: list[str] = []
    for skill in KNOWN_SKILLS:
        pattern = r"(?<![a-z0-9])" + re.escape(skill) + r"(?![a-z0-9])"
        if re.search(pattern, lower):
            found.append(skill)
    return found


def estimate_experience_years(text: str) -> float | None:
    match = re.search(r"(\d+(?:[.,]\d+)?)\s*\+?\s*(?:tahun|thn|years?|yrs?)", text.lower())
    if not match:
        return None
    return float(match.group(1).replace(",", "."))


def extract_contact_links(text: str) -> dict[str, str | None]:
    email_m = re.search(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", text)
    phone_m = re.search(r"(?:\+62|62|0)8[0-9\s\-]{7,13}", text)
    linkedin_m = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[a-zA-Z0-9\-_%]+", text, re.I)
    github_m = re.search(r"(?:https?://)?(?:www\.)?github\.com/[a-zA-Z0-9\-_]+", text, re.I)
    return {
        "email": email_m.group(0) if email_m else None,
        "phone": phone_m.group(0).strip() if phone_m else None,
        "linkedin": linkedin_m.group(0) if linkedin_m else None,
        "github": github_m.group(0) if github_m else None,
    }


def extract_education(text: str) -> str | None:
    """Ambil baris pendidikan singkat (hindari menarik 1 paragraf ringkasan/bio)."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    edu_pattern = re.compile(
        r"\b(s1|s2|d3|d4|smk|sma|sarjana|bachelor|universitas|institut|politeknik)\b",
        re.I,
    )
    skip_words = ("saya ", "dengan pengalaman", "berpengalaman", "lulusan baru dari")
    for line in lines:
        low = line.lower()
        if any(sw in low for sw in skip_words):
            continue
        if edu_pattern.search(line) and 6 <= len(line) <= 72:
            return line
    return None


def parse_cv_to_profile(text: str, base_profile: UserProfile | None = None) -> dict:
    skills = extract_skills(text)
    exp = estimate_experience_years(text)
    contacts = extract_contact_links(text)
    edu = extract_education(text)

    profile = (
        base_profile.model_copy(deep=True)
        if base_profile
        else UserProfile(full_name="Kandidat", target_role="Software Engineer")
    )

    if skills:
        merged = list(dict.fromkeys([s.lower() for s in profile.skills] + skills))
        profile.skills = merged
    if exp is not None and profile.experience_years <= 0:
        profile.experience_years = exp
    if edu and not profile.education:
        profile.education = edu
    if contacts.get("phone") and not profile.phone:
        profile.phone = contacts["phone"]
    if contacts.get("linkedin") and not profile.linkedin_url:
        profile.linkedin_url = contacts["linkedin"]
    if contacts.get("github") and not profile.github_url:
        profile.github_url = contacts["github"]
    if text:
        profile.cv_summary = text[:450].replace("\n", " ").strip()

    return {
        "profile": profile,
        "extracted_skills": skills,
        "estimated_experience_years": exp,
        "extracted_education": edu,
        "contacts_detected": contacts,
        "preview_length": len(text),
        "word_count": len(text.split()),
    }


def audit_cv_text(text: str, profile: UserProfile, top_matches: list[dict] | None = None) -> dict:
    lower = text.lower()
    words = len(text.split())
    contacts = extract_contact_links(text)
    skills = extract_skills(text)

    score = 0
    checks: list[dict] = []
    tips: list[str] = []

    if contacts["email"]:
        score += 10
        checks.append({"label": "Email tercantum", "ok": True, "detail": contacts["email"]})
    else:
        checks.append({"label": "Email tercantum", "ok": False, "detail": "Tidak ditemukan"})
        tips.append("Tambahkan alamat email profesional di bagian header CV.")

    if contacts["phone"]:
        score += 8
        checks.append({"label": "Nomor HP / WhatsApp", "ok": True, "detail": contacts["phone"]})
    else:
        checks.append({"label": "Nomor HP / WhatsApp", "ok": False, "detail": "Tidak ditemukan"})
        tips.append("Sertakan nomor aktif (WhatsApp) agar HR mudah menghubungi.")

    if contacts["linkedin"] or contacts["github"]:
        score += 7
        found_links = ", ".join(
            x for x in ["LinkedIn" if contacts["linkedin"] else "", "GitHub" if contacts["github"] else ""] if x
        )
        checks.append({"label": "Tautan LinkedIn / GitHub", "ok": True, "detail": found_links})
    else:
        checks.append({"label": "Tautan LinkedIn / GitHub", "ok": False, "detail": "Belum ada"})
        tips.append("Cantumkan tautan LinkedIn, GitHub, atau portofolio untuk meningkatkan kredibilitas.")

    found_sections = []
    missing_sections = []
    for sec_name, kws in SECTION_KEYWORDS.items():
        if any(kw in lower for kw in kws):
            found_sections.append(sec_name)
        else:
            missing_sections.append(sec_name)
    score += round((len(found_sections) / len(SECTION_KEYWORDS)) * 30)
    checks.append({
        "label": "Struktur bagian ATS",
        "ok": len(found_sections) >= 4,
        "detail": f"{len(found_sections)}/{len(SECTION_KEYWORDS)} bagian terdeteksi",
    })
    if missing_sections:
        tips.append(f"Pertimbangkan menambahkan bagian: {', '.join(missing_sections)}.")

    score += min(20, len(skills) * 3)
    checks.append({
        "label": "Kata kunci keahlian",
        "ok": len(skills) >= 5,
        "detail": f"{len(skills)} skill terdeteksi",
    })
    if len(skills) < 5:
        tips.append("Perkaya kata kunci teknis/tools yang sesuai target lowongan.")

    metric_hits = re.findall(r"\b\d+(?:[.,]\d+)?\s*(?:%|persen|user|pengguna|proyek|klien|jam|hari|x)\b", lower)
    verb_hits = [v for v in ACTION_VERBS if v in lower]
    score += (8 if metric_hits else 0) + (7 if len(verb_hits) >= 2 else (4 if verb_hits else 0))
    checks.append({
        "label": "Dampak terukur (angka/%)",
        "ok": bool(metric_hits),
        "detail": f"{len(metric_hits)} indikator angka" if metric_hits else "Belum ada metrik",
    })
    if not metric_hits:
        tips.append("Tambahkan angka hasil kerja (contoh: 'mempercepat loading 30%' atau 'menangani 50+ data/hari').")

    length_ok = 180 <= words <= 950
    score += 10 if length_ok else 5
    checks.append({
        "label": "Panjang dokumen ideal",
        "ok": length_ok,
        "detail": f"{words} kata",
    })
    if words < 180:
        tips.append("Isi CV masih terlalu singkat — jelaskan detail tanggung jawab dan hasil proyek Anda.")
    elif words > 950:
        tips.append("CV cukup panjang — ringkas poin agar mudah dipindai HR dalam 10 detik.")

    if score >= 80:
        grade = "Sangat Siap"
    elif score >= 60:
        grade = "Cukup Baik"
    else:
        grade = "Perlu Ditingkatkan"

    return {
        "ats_score": max(0, min(100, score)),
        "grade": grade,
        "word_count": words,
        "contacts": contacts,
        "found_sections": found_sections,
        "missing_sections": missing_sections,
        "checks": checks,
        "tips": tips,
        "extracted_skills": skills,
        "top_matches": top_matches or [],
    }


def build_cv_draft_from_profile(profile: UserProfile) -> str:
    islands = ", ".join(profile.preferred_islands) if profile.preferred_islands else "Fleksibel"
    modes = ", ".join(profile.preferred_modes) if profile.preferred_modes else "Remote / Hybrid"
    skills = ", ".join(s.title() for s in profile.skills) if profile.skills else "-"
    certs = (
        "\n".join(f"- {c}" for c in profile.certificates)
        if profile.certificates
        else "- [Opsional: tambahkan bootcamp / sertifikasi relevan]"
    )
    salary_info = (
        f"Rp {profile.expected_salary_min:,} – Rp {profile.expected_salary_max:,}".replace(",", ".")
        if profile.expected_salary_min > 0
        else "Dapat didiskusikan"
    )
    contact_parts = [
        x for x in [profile.phone, profile.linkedin_url, profile.github_url, profile.portfolio_url] if x
    ]
    summary_text = (
        profile.bio.strip()
        if profile.bio.strip()
        else (
            f"Kandidat {profile.target_role} dengan pengalaman {profile.experience_years:g} tahun "
            f"dan latar belakang pendidikan {profile.education or 'relevan'}. "
            "Siap berkontribusi secara terstruktur dan kolaboratif."
        )
    )

    header_lines = [profile.full_name]
    if profile.headline:
        header_lines.append(profile.headline)
    header_lines.append(f"Target Posisi: {profile.target_role}")
    loc_line = f"Domisili: {profile.domicile} | " if profile.domicile else ""
    header_lines.append(f"{loc_line}Preferensi: {islands} ({modes})")
    if contact_parts:
        header_lines.append("Kontak: " + " · ".join(contact_parts))

    header_block = "\n".join(header_lines)
    return (
        f"{header_block}\n\n"
        f"RINGKASAN PROFIL\n"
        f"{summary_text}\n\n"
        f"KEAHLIAN UTAMA\n"
        f"- {skills}\n\n"
        f"SERTIFIKASI & PELATIHAN\n"
        f"{certs}\n\n"
        f"PENDIDIKAN\n"
        f"- {profile.education or 'Isi institusi, jurusan, dan tahun lulus'}\n\n"
        f"PENGALAMAN / PROYEK\n"
        f"- [Tuliskan 2–3 proyek atau pencapaian utama beserta dampak terukur, mis. angka/%]\n\n"
        f"CATATAN PREFERENSI\n"
        f"- Ekspektasi kompensasi: {salary_info}\n"
    )


def build_cv_docx_bytes(profile: UserProfile, draft_text: str) -> bytes:
    doc = Document()
    lines = [ln.rstrip() for ln in draft_text.splitlines()]
    headers = {
        "RINGKASAN PROFIL",
        "KEAHLIAN UTAMA",
        "SERTIFIKASI & PELATIHAN",
        "PENDIDIKAN",
        "PENGALAMAN / PROYEK",
        "CATATAN PREFERENSI",
    }
    for idx, line in enumerate(lines):
        if not line.strip():
            continue
        if idx == 0:
            p = doc.add_heading(line, level=0)
            p.runs[0].font.size = Pt(20)
        elif line.strip() in headers:
            doc.add_heading(line.strip(), level=2)
        elif line.strip().startswith("- "):
            doc.add_paragraph(line.strip()[2:], style="List Bullet")
        else:
            doc.add_paragraph(line)

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf.getvalue()
