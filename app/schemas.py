from typing import Literal
from pydantic import BaseModel, Field

WorkMode = Literal["remote", "hybrid", "onsite"]
ContactStatus = Literal["verified", "inferred"]
OutreachStatus = Literal["drafted", "approved", "sent", "replied", "interview", "rejected"]
UserRole = Literal["user", "admin"]

ISLANDS = [
    "Jawa",
    "Sumatra",
    "Kalimantan",
    "Sulawesi",
    "Bali & Nusa",
    "Papua & Maluku",
]


class UserPublic(BaseModel):
    id: int
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    onboarding_completed: bool
    cv_uploaded: bool = False
    created_at: str = ""


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str
    password: str


class AdminUserUpdateRequest(BaseModel):
    is_active: bool | None = None
    role: UserRole | None = None


class UserProfile(BaseModel):
    full_name: str = Field(default="Kandidat")
    target_role: str = Field(default="Software Engineer")
    experience_years: float = Field(ge=0, default=1.0)
    education: str = Field(default="")
    skills: list[str] = Field(default_factory=list)
    certificates: list[str] = Field(default_factory=list)
    preferred_islands: list[str] = Field(default_factory=list)
    preferred_provinces: list[str] = Field(default_factory=list)
    preferred_cities: list[str] = Field(default_factory=list)
    preferred_modes: list[WorkMode] = Field(default_factory=list)
    expected_salary_min: int = Field(ge=0, default=0)
    expected_salary_max: int = Field(ge=0, default=0)
    avatar_url: str = Field(default="")
    headline: str = Field(default="")
    bio: str = Field(default="")
    phone: str = Field(default="")
    domicile: str = Field(default="")
    linkedin_url: str = Field(default="")
    github_url: str = Field(default="")
    portfolio_url: str = Field(default="")
    cv_summary: str = Field(default="")


class JobContact(BaseModel):
    label: str
    value: str
    channel: Literal["email", "career_page", "linkedin", "portal"] = "email"
    status: ContactStatus
    source: str
    note: str = ""


class Job(BaseModel):
    id: str
    title: str
    company: str
    island: str
    city: str
    lat: float = -6.2088
    lng: float = 106.8456
    work_mode: WorkMode
    salary_min: int = Field(ge=0)
    salary_max: int = Field(ge=0)
    min_experience_years: float = Field(ge=0, default=0)
    required_skills: list[str] = Field(default_factory=list)
    nice_to_have_skills: list[str] = Field(default_factory=list)
    description: str
    source_url: str
    source_name: str = "Lokal"
    posted_at: str = ""
    salary_text: str = ""
    contacts: list[JobContact] = Field(default_factory=list)


class JobMatchResult(BaseModel):
    job: Job
    fit_score: int = Field(ge=0, le=100)
    matched_skills: list[str] = Field(default_factory=list)
    missing_requirements: list[str] = Field(default_factory=list)
    reasons: list[str] = Field(default_factory=list)


class MatchRequest(BaseModel):
    profile: UserProfile | None = None
    island_filter: str | None = None
    source_filter: str | None = None
    work_mode_filter: WorkMode | None = None
    min_salary_filter: int | None = Field(default=None, ge=0)


class OutreachRecord(BaseModel):
    id: int | None = None
    user_id: int | None = None
    job_id: str
    job_title: str
    company: str
    recipient: str
    recipient_status: ContactStatus
    subject: str
    body: str
    follow_up: str
    status: OutreachStatus = "drafted"
    notes: str = ""


class PrepKit(BaseModel):
    job_id: str
    company: str
    role: str
    technical_checklist: list[str] = Field(default_factory=list)
    interview_qa: list[dict[str, str]] = Field(default_factory=list)
    negotiation_points: list[str] = Field(default_factory=list)
