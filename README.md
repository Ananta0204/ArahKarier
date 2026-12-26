# ArahKarier

Aplikasi web **FastAPI** untuk membantu pencari kerja mengelola profil, mencocokkan lowongan aktif lintas wilayah/pulau (≤ 60 hari terakhir), meninjau kanal kontak publik (`verified` vs `inferred`), menyusun draf *outreach* (*human-in-the-loop*), membangun CV ATS bilingual (ID/EN + foto opsional), serta menyiapkan *interview prep kit*.

## Fitur Utama
- **Auth & Admin Control Panel:** Register, Login sesi aman (`scrypt`), dan kontrol akun user oleh admin.
- **Onboarding 8 Langkah:** Kuis 1 pertanyaan per layar dengan pencarian sertifikat/bootcamp & peta zoom wilayah Indonesia.
- **Live Job Sync (≤ 60 hari):**
  - Gratis tanpa API key: **Remotive API** & **Arbeitnow API**
  - Opsional lokal Indonesia: **SerpApi Google Jobs** (isi `SERPAPI_API_KEY` di `.env`)
- **Explore Jobs & Peta Monokrom:** Filter sumber/wilayah/mode/gaji, peta interaktif OpenStreetMap dengan `flyTo` zoom, dan tombol langsung ke Google Maps.
- **CV Studio (ATS Audit + Builder ID/EN):** Upload PDF/DOCX/TXT untuk Skor ATS & skill gap, atau buat draf CV ATS bilingual dengan foto profil & export **`.DOCX`** / Cetak PDF.
- **Profil Saya:** Editor foto profil kustom (`crop`, `zoom`, `mirror`, `rotate`) + bio, HP, portofolio, GitHub, dan LinkedIn.
- **Outreach Tracker & Interview Prep Kit:** Pipeline status manual, edit/hapus draf, dan checklist interview interaktif.

## Cara Menjalankan Lokal (Ubuntu / Linux)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Opsional: aktifkan pencarian lowongan lokal Indonesia (SerpApi)
cp .env.example .env
# isi SERPAPI_API_KEY di dalam .env

uvicorn app.main:app --reload
```

Buka `http://127.0.0.1:8000` di browser.

- **Akun Admin default lokal:** `admin@copilot.local` / `admin123` (bisa diubah via env `ADMIN_EMAIL` & `ADMIN_PASSWORD`).
- **Testing:** `pytest -v`
