import json
import os
import sqlite3
from pathlib import Path

from app.auth import hash_password, new_session_token
from app.schemas import Job, OutreachRecord, OutreachStatus, UserProfile, UserPublic, UserRole

DB_PATH = Path(__file__).resolve().parent.parent / "app.db"


def get_conn(db_path: Path = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    with get_conn(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                is_active INTEGER NOT NULL DEFAULT 1,
                onboarding_completed INTEGER NOT NULL DEFAULT 0,
                cv_uploaded INTEGER NOT NULL DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS profiles (
                user_id INTEGER PRIMARY KEY,
                data_json TEXT NOT NULL,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS custom_certificates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                source_name TEXT NOT NULL,
                posted_at TEXT NOT NULL,
                data_json TEXT NOT NULL,
                synced_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS job_sync_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_name TEXT NOT NULL,
                fetched_count INTEGER NOT NULL DEFAULT 0,
                kept_count INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                synced_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS outreach (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                job_id TEXT NOT NULL,
                job_title TEXT NOT NULL,
                company TEXT NOT NULL,
                recipient TEXT NOT NULL,
                recipient_status TEXT NOT NULL,
                subject TEXT NOT NULL,
                body TEXT NOT NULL,
                follow_up TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'drafted',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )

        # Seed default admin bila belum ada
        admin_email = os.getenv("ADMIN_EMAIL", "admin@copilot.local").strip().lower()
        admin_pw = os.getenv("ADMIN_PASSWORD", "admin123")
        exists = conn.execute("SELECT id FROM users WHERE email = ?", (admin_email,)).fetchone()
        if not exists:
            conn.execute(
                """
                INSERT INTO users (email, full_name, password_hash, role, is_active, onboarding_completed)
                VALUES (?, ?, ?, 'admin', 1, 1)
                """,
                (admin_email, "Administrator", hash_password(admin_pw)),
            )


def _row_to_user(row: sqlite3.Row) -> UserPublic:
    return UserPublic(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"],
        role=row["role"],
        is_active=bool(row["is_active"]),
        onboarding_completed=bool(row["onboarding_completed"]),
        cv_uploaded=bool(row["cv_uploaded"]),
        created_at=row["created_at"] or "",
    )


def create_user(
    email: str,
    full_name: str,
    password_hash: str,
    role: UserRole = "user",
    onboarding_completed: bool = False,
    db_path: Path = DB_PATH,
) -> UserPublic:
    init_db(db_path)
    norm_email = email.strip().lower()
    with get_conn(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO users (email, full_name, password_hash, role, is_active, onboarding_completed)
            VALUES (?, ?, ?, ?, 1, ?)
            """,
            (norm_email, full_name.strip(), password_hash, role, int(onboarding_completed)),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _row_to_user(row)


def get_user_auth_by_email(email: str, db_path: Path = DB_PATH) -> sqlite3.Row | None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        return conn.execute(
            "SELECT * FROM users WHERE email = ?", (email.strip().lower(),)
        ).fetchone()


def get_user_by_id(user_id: int, db_path: Path = DB_PATH) -> UserPublic | None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _row_to_user(row) if row else None


def list_users(db_path: Path = DB_PATH) -> list[UserPublic]:
    init_db(db_path)
    with get_conn(db_path) as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY id ASC").fetchall()
    return [_row_to_user(r) for r in rows]


def update_user_admin(
    user_id: int,
    *,
    is_active: bool | None = None,
    role: UserRole | None = None,
    db_path: Path = DB_PATH,
) -> UserPublic | None:
    init_db(db_path)
    fields: list[str] = []
    values: list[int | str] = []
    if is_active is not None:
        fields.append("is_active = ?")
        values.append(int(is_active))
    if role is not None:
        fields.append("role = ?")
        values.append(role)
    if fields:
        values.append(user_id)
        with get_conn(db_path) as conn:
            conn.execute(f"UPDATE users SET {', '.join(fields)} WHERE id = ?", values)
            if is_active is False:
                # Langsung cabut semua sesi aktif jika akun dinonaktifkan admin
                conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    return get_user_by_id(user_id, db_path)


def delete_user(user_id: int, db_path: Path = DB_PATH) -> bool:
    init_db(db_path)
    with get_conn(db_path) as conn:
        cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return cur.rowcount > 0


def mark_onboarding_done(user_id: int, db_path: Path = DB_PATH) -> None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        conn.execute("UPDATE users SET onboarding_completed = 1 WHERE id = ?", (user_id,))


def mark_cv_uploaded(user_id: int, db_path: Path = DB_PATH) -> None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        conn.execute("UPDATE users SET cv_uploaded = 1 WHERE id = ?", (user_id,))


def create_session(user_id: int, db_path: Path = DB_PATH) -> str:
    init_db(db_path)
    token = new_session_token()
    with get_conn(db_path) as conn:
        conn.execute("INSERT INTO sessions (token, user_id) VALUES (?, ?)", (token, user_id))
    return token


def get_user_by_session(token: str, db_path: Path = DB_PATH) -> UserPublic | None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        row = conn.execute(
            """
            SELECT u.* FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ? AND u.is_active = 1
            """,
            (token,),
        ).fetchone()
    return _row_to_user(row) if row else None


def delete_session(token: str, db_path: Path = DB_PATH) -> None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))


def save_profile(user_id: int, profile: UserProfile, db_path: Path = DB_PATH) -> UserProfile:
    init_db(db_path)
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO profiles (user_id, data_json, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                data_json = excluded.data_json,
                updated_at = CURRENT_TIMESTAMP
            """,
            (user_id, json.dumps(profile.model_dump())),
        )
        conn.execute("UPDATE users SET full_name = ? WHERE id = ?", (profile.full_name, user_id))
    return profile


def get_profile(user_id: int, db_path: Path = DB_PATH) -> UserProfile | None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        row = conn.execute("SELECT data_json FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
    if not row:
        return None
    return UserProfile.model_validate(json.loads(row["data_json"]))


def create_outreach(
    user_id: int, record: OutreachRecord, db_path: Path = DB_PATH
) -> OutreachRecord:
    init_db(db_path)
    with get_conn(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO outreach (
                user_id, job_id, job_title, company, recipient, recipient_status,
                subject, body, follow_up, status, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                record.job_id,
                record.job_title,
                record.company,
                record.recipient,
                record.recipient_status,
                record.subject,
                record.body,
                record.follow_up,
                record.status,
                record.notes,
            ),
        )
        new_id = cur.lastrowid
    return record.model_copy(update={"id": new_id, "user_id": user_id})


def list_outreach(user_id: int, db_path: Path = DB_PATH) -> list[OutreachRecord]:
    init_db(db_path)
    with get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM outreach WHERE user_id = ? ORDER BY id DESC", (user_id,)
        ).fetchall()
    return [
        OutreachRecord(
            id=r["id"],
            user_id=r["user_id"],
            job_id=r["job_id"],
            job_title=r["job_title"],
            company=r["company"],
            recipient=r["recipient"],
            recipient_status=r["recipient_status"],
            subject=r["subject"],
            body=r["body"],
            follow_up=r["follow_up"],
            status=r["status"],
            notes=r["notes"],
        )
        for r in rows
    ]


def get_outreach(user_id: int, record_id: int, db_path: Path = DB_PATH) -> OutreachRecord | None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        r = conn.execute(
            "SELECT * FROM outreach WHERE id = ? AND user_id = ?", (record_id, user_id)
        ).fetchone()
    if not r:
        return None
    return OutreachRecord(
        id=r["id"],
        user_id=r["user_id"],
        job_id=r["job_id"],
        job_title=r["job_title"],
        company=r["company"],
        recipient=r["recipient"],
        recipient_status=r["recipient_status"],
        subject=r["subject"],
        body=r["body"],
        follow_up=r["follow_up"],
        status=r["status"],
        notes=r["notes"],
    )


def update_outreach(
    user_id: int,
    record_id: int,
    *,
    subject: str | None = None,
    body: str | None = None,
    follow_up: str | None = None,
    status: OutreachStatus | None = None,
    notes: str | None = None,
    db_path: Path = DB_PATH,
) -> OutreachRecord | None:
    init_db(db_path)
    fields: list[str] = []
    values: list[str | int] = []
    for col, val in [
        ("subject", subject),
        ("body", body),
        ("follow_up", follow_up),
        ("status", status),
        ("notes", notes),
    ]:
        if val is not None:
            fields.append(f"{col} = ?")
            values.append(val)
    if fields:
        values.extend([record_id, user_id])
        with get_conn(db_path) as conn:
            conn.execute(
                f"UPDATE outreach SET {', '.join(fields)}, updated_at = CURRENT_TIMESTAMP "
                f"WHERE id = ? AND user_id = ?",
                values,
            )
    return get_outreach(user_id, record_id, db_path)


def get_admin_stats(db_path: Path = DB_PATH) -> dict:
    init_db(db_path)
    with get_conn(db_path) as conn:
        total_users = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        active_users = conn.execute("SELECT COUNT(*) FROM users WHERE is_active = 1").fetchone()[0]
        total_outreach = conn.execute("SELECT COUNT(*) FROM outreach").fetchone()[0]
        interviews = conn.execute(
            "SELECT COUNT(*) FROM outreach WHERE status = 'interview'"
        ).fetchone()[0]
    return {
        "total_users": total_users,
        "active_users": active_users,
        "total_outreach": total_outreach,
        "interviews": interviews,
    }


def add_custom_certificate(name: str, db_path: Path = DB_PATH) -> None:
    clean = name.strip()
    if not clean:
        return
    init_db(db_path)
    with get_conn(db_path) as conn:
        conn.execute(
            "INSERT OR IGNORE INTO custom_certificates (name) VALUES (?)", (clean,)
        )


def list_custom_certificates(db_path: Path = DB_PATH) -> list[str]:
    init_db(db_path)
    with get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT name FROM custom_certificates ORDER BY name ASC"
        ).fetchall()
    return [r["name"] for r in rows]


def delete_outreach(user_id: int, record_id: int, db_path: Path = DB_PATH) -> bool:
    init_db(db_path)
    with get_conn(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM outreach WHERE id = ? AND user_id = ?", (record_id, user_id)
        )
    return cur.rowcount > 0


def upsert_live_jobs(jobs: list[Job], db_path: Path = DB_PATH) -> int:
    init_db(db_path)
    with get_conn(db_path) as conn:
        for job in jobs:
            conn.execute(
                """
                INSERT INTO jobs (id, source_name, posted_at, data_json, synced_at)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(id) DO UPDATE SET
                    source_name = excluded.source_name,
                    posted_at = excluded.posted_at,
                    data_json = excluded.data_json,
                    synced_at = CURRENT_TIMESTAMP
                """,
                (job.id, job.source_name, job.posted_at, json.dumps(job.model_dump())),
            )
    return len(jobs)


def prune_old_jobs(cutoff_iso: str, db_path: Path = DB_PATH) -> int:
    init_db(db_path)
    with get_conn(db_path) as conn:
        cur = conn.execute("DELETE FROM jobs WHERE posted_at < ?", (cutoff_iso,))
    return cur.rowcount


def list_live_jobs(cutoff_iso: str, db_path: Path = DB_PATH) -> list[Job]:
    init_db(db_path)
    with get_conn(db_path) as conn:
        rows = conn.execute(
            "SELECT data_json FROM jobs WHERE posted_at >= ? ORDER BY posted_at DESC",
            (cutoff_iso,),
        ).fetchall()
    return [Job.model_validate(json.loads(r["data_json"])) for r in rows]


def record_sync_log(
    source_name: str,
    fetched_count: int,
    kept_count: int,
    status: str,
    note: str = "",
    db_path: Path = DB_PATH,
) -> None:
    init_db(db_path)
    with get_conn(db_path) as conn:
        conn.execute(
            """
            INSERT INTO job_sync_log (source_name, fetched_count, kept_count, status, note)
            VALUES (?, ?, ?, ?, ?)
            """,
            (source_name, fetched_count, kept_count, status, note),
        )


def get_last_sync_info(cutoff_iso: str, db_path: Path = DB_PATH) -> dict:
    init_db(db_path)
    with get_conn(db_path) as conn:
        total_live = conn.execute(
            "SELECT COUNT(*) FROM jobs WHERE posted_at >= ?", (cutoff_iso,)
        ).fetchone()[0]
        by_source_rows = conn.execute(
            "SELECT source_name, COUNT(*) AS cnt FROM jobs WHERE posted_at >= ? GROUP BY source_name",
            (cutoff_iso,),
        ).fetchall()
        last_logs = conn.execute(
            "SELECT source_name, fetched_count, kept_count, status, note, synced_at "
            "FROM job_sync_log ORDER BY id DESC LIMIT 4"
        ).fetchall()
    return {
        "total_live_jobs": total_live,
        "by_source": {r["source_name"]: r["cnt"] for r in by_source_rows},
        "cutoff_date": cutoff_iso,
        "recent_logs": [dict(r) for r in last_logs],
    }
