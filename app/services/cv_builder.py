import io
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor

from app.schemas import UserProfile

SKILL_PROPER_CASE = {
    "python": "Python",
    "fastapi": "FastAPI",
    "django": "Django",
    "flask": "Flask",
    "laravel": "Laravel",
    "php": "PHP",
    "node.js": "Node.js",
    "nodejs": "Node.js",
    "sql": "SQL",
    "postgresql": "PostgreSQL",
    "mysql": "MySQL",
    "sqlite": "SQLite",
    "mongodb": "MongoDB",
    "redis": "Redis",
    "rest api": "REST API",
    "graphql": "GraphQL",
    "git": "Git",
    "github": "GitHub",
    "docker": "Docker",
    "kubernetes": "Kubernetes",
    "linux": "Linux",
    "ci/cd": "CI/CD",
    "pytest": "pytest",
    "aws": "AWS",
    "gcp": "GCP",
    "azure": "Azure",
    "javascript": "JavaScript",
    "typescript": "TypeScript",
    "react": "React",
    "next.js": "Next.js",
    "nextjs": "Next.js",
    "vue": "Vue.js",
    "html": "HTML",
    "css": "CSS",
    "tailwind": "Tailwind CSS",
    "bootstrap": "Bootstrap",
    "ui/ux": "UI/UX",
    "seo": "SEO",
    "nlp": "NLP",
    "llm": "LLM",
    "llm evaluation": "LLM Evaluation",
    "machine learning": "Machine Learning",
    "prompt engineering": "Prompt Engineering",
    "c#": "C#",
    "c++": "C++",
    "power bi": "Power BI",
    "qa": "QA",
}

ACCENT_HEX = "1E3A5F"
ACCENT_RGB = RGBColor(0x1E, 0x3A, 0x5F)
INK_RGB = RGBColor(0x0F, 0x17, 0x2A)
MUTED_RGB = RGBColor(0x47, 0x55, 0x69)


def format_skill(skill: str) -> str:
    low = skill.strip().lower()
    return SKILL_PROPER_CASE.get(low, skill.strip().title())


def _clean_education(raw: str, lang: str) -> str:
    text = (raw or "").strip()
    if not text:
        return (
            "Isi Nama Institusi, Jurusan, dan Tahun Lulus"
            if lang == "id"
            else "Institution Name, Major, and Graduation Year"
        )
    # Rapikan kalimat panjang yang sempat terambil dari bio
    lowered = text.lower()
    for prefix in ("saya lulusan baru dari ", "saya adalah lulusan dari ", "lulusan baru dari "):
        if lowered.startswith(prefix):
            text = text[len(prefix):]
            lowered = text.lower()
    for cut in (", dengan pengalaman", " dengan pengalaman", ", berpengalaman"):
        idx = lowered.find(cut)
        if idx > 8:
            text = text[:idx]
            break
    return text.strip(" ,.")


def _resolve_avatar_path(avatar_url: str) -> Path | None:
    if not avatar_url or not avatar_url.startswith("/static/uploads/avatars/"):
        return None
    rel = avatar_url.lstrip("/").split("?", 1)[0]
    p = Path(rel)
    if p.exists() and p.is_file():
        return p
    return None


def build_cv_data(profile: UserProfile, *, lang: str = "id", include_photo: bool = True) -> dict:
    lang = "en" if str(lang).lower() == "en" else "id"
    skills = [format_skill(s) for s in (profile.skills or []) if s.strip()]
    edu = _clean_education(profile.education, lang)
    exp = profile.experience_years or 0
    islands = ", ".join(profile.preferred_islands) if profile.preferred_islands else ("Flexible" if lang == "en" else "Fleksibel")
    modes = ", ".join(m.title() for m in profile.preferred_modes) if profile.preferred_modes else "Remote / Hybrid"
    loc = profile.domicile.strip() if profile.domicile else islands

    contacts = [
        x.strip()
        for x in [
            profile.phone,
            profile.linkedin_url,
            profile.github_url,
            profile.portfolio_url,
        ]
        if x and x.strip()
    ]

    if lang == "en":
        default_summary = (
            f"Results-oriented {profile.target_role} with {exp:g} year(s) of hands-on experience "
            f"and educational background in {edu}. Skilled in translating requirements into clean, "
            "reliable solutions while collaborating effectively across teams."
        )
        labels = {
            "summary": "PROFESSIONAL SUMMARY",
            "skills": "CORE COMPETENCIES",
            "experience": "EXPERIENCE & SELECTED PROJECTS",
            "education": "EDUCATION",
            "certifications": "CERTIFICATIONS & TRAINING",
            "additional": "ADDITIONAL INFORMATION",
            "target_prefix": "Target Role",
            "work_pref": f"Work Preference: {loc} ({modes})",
            "salary_label": (
                f"Expected Compensation: IDR {profile.expected_salary_min:,} – {profile.expected_salary_max:,}/month".replace(",", ".")
                if profile.expected_salary_min > 0
                else "Expected Compensation: Negotiable"
            ),
            "placeholder_exp": [
                "[Role / Project Title] — [Organization / Personal Project] (YYYY – Present)",
                "Developed and maintained key features that improved workflow efficiency by [X]%.",
                "Collaborated with peers to deliver structured, tested, and documented results.",
            ],
            "placeholder_cert": "Add relevant bootcamp, license, or certification in Onboarding / Profile.",
        }
    else:
        default_summary = (
            f"Kandidat {profile.target_role} dengan pengalaman {exp:g} tahun dan latar belakang "
            f"pendidikan {edu}. Terbiasa bekerja secara terstruktur, cepat beradaptasi, dan "
            "berorientasi pada hasil kerja yang rapi serta terukur."
        )
        labels = {
            "summary": "RINGKASAN PROFESIONAL",
            "skills": "KEAHLIAN UTAMA",
            "experience": "PENGALAMAN & PROYEK PILIHAN",
            "education": "PENDIDIKAN",
            "certifications": "SERTIFIKASI & PELATIHAN",
            "additional": "INFORMASI TAMBAHAN",
            "target_prefix": "Target Posisi",
            "work_pref": f"Preferensi Kerja: {loc} ({modes})",
            "salary_label": (
                f"Ekspektasi Kompensasi: Rp {profile.expected_salary_min:,} – Rp {profile.expected_salary_max:,}/bulan".replace(",", ".")
                if profile.expected_salary_min > 0
                else "Ekspektasi Kompensasi: Dapat didiskusikan"
            ),
            "placeholder_exp": [
                "[Nama Posisi / Proyek] — [Perusahaan / Proyek Mandiri] (YYYY – Sekarang)",
                "Merancang dan mengembangkan fitur utama yang meningkatkan efisiensi proses sebesar [X]%.",
                "Berkolaborasi secara terstruktur untuk menghasilkan solusi yang teruji dan terdokumentasi.",
            ],
            "placeholder_cert": "Tambahkan bootcamp, lisensi, atau sertifikasi relevan di menu Onboarding / Profil.",
        }

    summary = profile.bio.strip() if profile.bio.strip() else default_summary
    avatar_path = _resolve_avatar_path(profile.avatar_url) if include_photo else None

    return {
        "lang": lang,
        "include_photo": bool(include_photo and profile.avatar_url),
        "avatar_url": profile.avatar_url if (include_photo and avatar_path) else "",
        "full_name": profile.full_name or "Kandidat",
        "headline": profile.headline.strip() or f"{labels['target_prefix']}: {profile.target_role}",
        "location": loc,
        "contacts": contacts,
        "summary": summary,
        "skills": skills,
        "education": edu,
        "certificates": [c for c in (profile.certificates or []) if c.strip()],
        "labels": labels,
    }


def build_cv_plain_text(data: dict) -> str:
    lb = data["labels"]
    lines = [data["full_name"].upper(), data["headline"]]
    if data["location"]:
        lines.append(data["location"])
    if data["contacts"]:
        lines.append(" | ".join(data["contacts"]))
    lines.extend([
        "",
        lb["summary"],
        data["summary"],
        "",
        lb["skills"],
        ", ".join(data["skills"]) if data["skills"] else "-",
        "",
        lb["experience"],
        f"• {lb['placeholder_exp'][0]}",
        f"  - {lb['placeholder_exp'][1]}",
        f"  - {lb['placeholder_exp'][2]}",
        "",
        lb["education"],
        f"• {data['education']}",
        "",
        lb["certifications"],
    ])
    if data["certificates"]:
        lines.extend(f"• {c}" for c in data["certificates"])
    else:
        lines.append(f"• {lb['placeholder_cert']}")
    lines.extend([
        "",
        lb["additional"],
        f"• {lb['work_pref']}",
        f"• {lb['salary_label']}",
    ])
    return "\n".join(lines)


def _add_bottom_border(paragraph, color_hex: str = ACCENT_HEX, size: str = "6") -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    p_bdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:bottom w:val="single" w:sz="{size}" w:space="3" w:color="{color_hex}"/>'
        f"</w:pBdr>"
    )
    p_pr.append(p_bdr)


def _remove_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none"/><w:left w:val="none"/>'
        '<w:bottom w:val="none"/><w:right w:val="none"/>'
        '<w:insideH w:val="none"/><w:insideV w:val="none"/>'
        "</w:tblBorders>"
    )
    tbl_pr.append(borders)


def _set_cell_valign(cell, val: str = "center") -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    v_align = OxmlElement("w:vAlign")
    v_align.set(qn("w:val"), val)
    tc_pr.append(v_align)


def build_cv_docx_ats(
    profile: UserProfile, *, lang: str = "id", include_photo: bool = True
) -> bytes:
    data = build_cv_data(profile, lang=lang, include_photo=include_photo)
    lb = data["labels"]
    doc = Document()

    # Margin standar CV ATS Internasional (lega & proporsional A4/Letter)
    for section in doc.sections:
        section.top_margin = Inches(0.55)
        section.bottom_margin = Inches(0.55)
        section.left_margin = Inches(0.65)
        section.right_margin = Inches(0.65)

    # Set default font Calibri
    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Calibri"
    normal_style.font.size = Pt(10)
    normal_style.font.color.rgb = INK_RGB

    avatar_path = _resolve_avatar_path(profile.avatar_url) if include_photo else None

    if avatar_path:
        tbl = doc.add_table(rows=1, cols=2)
        tbl.autofit = False
        _remove_table_borders(tbl)
        c_text, c_photo = tbl.rows[0].cells
        c_text.width = Inches(5.85)
        c_photo.width = Inches(1.25)
        _set_cell_valign(c_text, "center")
        _set_cell_valign(c_photo, "center")

        p_name = c_text.paragraphs[0]
        p_name.paragraph_format.space_after = Pt(2)
        r_name = p_name.add_run(data["full_name"])
        r_name.bold = True
        r_name.font.size = Pt(22)
        r_name.font.color.rgb = ACCENT_RGB

        p_head = c_text.add_paragraph()
        p_head.paragraph_format.space_after = Pt(3)
        r_head = p_head.add_run(data["headline"])
        r_head.font.size = Pt(11)
        r_head.font.color.rgb = MUTED_RGB

        contact_str = "  |  ".join([data["location"]] + data["contacts"]) if data["location"] else "  |  ".join(data["contacts"])
        if contact_str:
            p_ct = c_text.add_paragraph()
            p_ct.paragraph_format.space_after = Pt(0)
            r_ct = p_ct.add_run(contact_str)
            r_ct.font.size = Pt(8.8)
            r_ct.font.color.rgb = MUTED_RGB

        p_img = c_photo.paragraphs[0]
        p_img.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        p_img.add_run().add_picture(str(avatar_path), width=Inches(1.02))
    else:
        p_name = doc.add_paragraph()
        p_name.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_name.paragraph_format.space_after = Pt(2)
        r_name = p_name.add_run(data["full_name"])
        r_name.bold = True
        r_name.font.size = Pt(22)
        r_name.font.color.rgb = ACCENT_RGB

        p_head = doc.add_paragraph()
        p_head.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_head.paragraph_format.space_after = Pt(3)
        r_head = p_head.add_run(data["headline"])
        r_head.font.size = Pt(11)
        r_head.font.color.rgb = MUTED_RGB

        contact_str = "  |  ".join([data["location"]] + data["contacts"]) if data["location"] else "  |  ".join(data["contacts"])
        if contact_str:
            p_ct = doc.add_paragraph()
            p_ct.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_ct.paragraph_format.space_after = Pt(6)
            r_ct = p_ct.add_run(contact_str)
            r_ct.font.size = Pt(8.8)
            r_ct.font.color.rgb = MUTED_RGB

    def add_section_title(title: str) -> None:
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(11)
        p.paragraph_format.space_after = Pt(5)
        r = p.add_run(title)
        r.bold = True
        r.font.size = Pt(10.5)
        r.font.color.rgb = ACCENT_RGB
        _add_bottom_border(p, ACCENT_HEX, "6")

    # 1. Summary
    add_section_title(lb["summary"])
    p_sum = doc.add_paragraph(data["summary"])
    p_sum.paragraph_format.space_after = Pt(4)
    p_sum.paragraph_format.line_spacing = 1.18

    # 2. Core Competencies
    add_section_title(lb["skills"])
    skills_str = "  •  ".join(data["skills"]) if data["skills"] else "-"
    p_sk = doc.add_paragraph(skills_str)
    p_sk.paragraph_format.space_after = Pt(4)
    p_sk.paragraph_format.line_spacing = 1.2

    # 3. Experience & Projects
    add_section_title(lb["experience"])
    p_role = doc.add_paragraph()
    p_role.paragraph_format.space_after = Pt(2)
    r_role = p_role.add_run(lb["placeholder_exp"][0])
    r_role.bold = True
    r_role.font.size = Pt(9.8)
    for bullet in lb["placeholder_exp"][1:]:
        pb = doc.add_paragraph(bullet, style="List Bullet")
        pb.paragraph_format.space_after = Pt(2)
        pb.paragraph_format.line_spacing = 1.15

    # 4. Education
    add_section_title(lb["education"])
    p_edu = doc.add_paragraph(data["education"])
    p_edu.paragraph_format.space_after = Pt(4)
    p_edu.runs[0].bold = True

    # 5. Certifications
    add_section_title(lb["certifications"])
    if data["certificates"]:
        for c in data["certificates"]:
            pc = doc.add_paragraph(c, style="List Bullet")
            pc.paragraph_format.space_after = Pt(1.5)
    else:
        pc = doc.add_paragraph(lb["placeholder_cert"])
        pc.runs[0].italic = True
        pc.runs[0].font.color.rgb = MUTED_RGB

    # 6. Additional Info
    add_section_title(lb["additional"])
    doc.add_paragraph(lb["work_pref"], style="List Bullet").paragraph_format.space_after = Pt(1.5)
    doc.add_paragraph(lb["salary_label"], style="List Bullet").paragraph_format.space_after = Pt(1.5)

    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)
    return buf.getvalue()
