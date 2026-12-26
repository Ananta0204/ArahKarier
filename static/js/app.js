(() => {
  const QUICK_SKILLS = [
    "python", "fastapi", "sql", "postgresql", "rest api", "git",
    "docker", "linux", "pytest", "javascript", "react", "html", "css", "figma", "excel"
  ];
  const ROLE_GROUPS = [
    {
      label: "Teknologi & Data",
      roles: [
        "Backend Engineer", "Frontend Developer", "Fullstack Engineer",
        "Data Analyst", "QA Engineer", "DevOps Engineer", "UI/UX Designer", "IT Support"
      ],
    },
    {
      label: "Bisnis, Marketing & Kreatif",
      roles: [
        "Product Manager", "Digital Marketing", "Social Media Specialist",
        "Content Writer", "Graphic Designer", "Business Development", "Sales / Account Executive"
      ],
    },
    {
      label: "Operasional, Keuangan & Umum",
      roles: [
        "Admin / Staff Operasional", "Finance & Accounting", "HR / Recruiter",
        "Customer Service", "Supply Chain / Logistik", "Project Officer", "Quality Control (QC)"
      ],
    },
  ];
  const STATUSES = ["drafted", "approved", "sent", "replied", "interview", "rejected"];
  const SAL_MAX_SLIDER = 35000000;

  const state = {
    user: null,
    profile: null,
    regions: null,
    matches: [],
    outreach: [],
    selectedIsland: "",
    selectedSource: "live",
    selectedJobId: null,
    currentDraft: null,
    currentPrepJobId: null,
    cvLang: "id",
    cvIncludePhoto: true,
    trackerStage: "",
    trackerSearch: "",
    editingOutreachId: null,
    obStep: 0,
    obDraft: null,
    obHasCert: null,
    obCertTimer: null,
    obActiveIsland: "",
    obActiveProvince: "",
    obMap: null,
    obTileLayer: null,
    obMarker: null,
    map: null,
    tileLayer: null,
    marker: null,
    toastTimer: null,
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  function esc(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatJobSalary(job) {
    if (Number(job.salary_min || 0) > 0 || Number(job.salary_max || 0) > 0) {
      return `${rupiah(job.salary_min)} – ${rupiah(job.salary_max)}`;
    }
    return job.salary_text || "Lihat halaman resmi";
  }

  function relativePosted(iso) {
    if (!iso) return "";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return iso;
    const diffDays = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (diffDays <= 0) return "Hari ini";
    if (diffDays === 1) return "1 hari lalu";
    return `${diffDays} hari lalu`;
  }

  function prettyHost(url) {
    try {
      const u = new URL(url);
      return u.hostname.replace(/^www\./i, "");
    } catch {
      return "Buka tautan";
    }
  }

  function isDemoUrl(url) {
    return /\.example(\/|$)/i.test(String(url || ""));
  }

  function rupiah(num) {
    const n = Number(num || 0);
    return n > 0 ? "Rp " + n.toLocaleString("id-ID") : "—";
  }

  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || "Terjadi kesalahan saat memproses permintaan.");
    }
    return data;
  }

  function showScreen(name) {
    $$(".screen").forEach((el) => el.classList.toggle("active", el.id === `screen-${name}`));
  }

  // ---------- Theme ----------
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") || "light";
  }

  function tileUrl() {
    return "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("cc-theme", theme);
    $("#theme-toggle").textContent = theme === "dark" ? "Terang" : "Gelap";
    if (typeof window.refreshAmbientBg === "function") window.refreshAmbientBg();
    updateMapTiles();
    if (state.obMap && typeof L !== "undefined") {
      if (state.obTileLayer) state.obMap.removeLayer(state.obTileLayer);
      state.obTileLayer = L.tileLayer(tileUrl(), { maxZoom: 18, attribution: "&copy; OpenStreetMap" }).addTo(state.obMap);
    }
  }

  $("#theme-toggle").addEventListener("click", () => {
    applyTheme(currentTheme() === "dark" ? "light" : "dark");
  });

  // ---------- Auth ----------
  $("#auth-tab-login").addEventListener("click", () => {
    $("#auth-tab-login").classList.add("active");
    $("#auth-tab-register").classList.remove("active");
    $("#form-login").style.display = "block";
    $("#form-register").style.display = "none";
    $("#auth-error").style.display = "none";
    $("#auth-heading").textContent = "Selamat datang kembali";
    $("#auth-subheading").textContent = "Masuk untuk melanjutkan pencarian karier Anda.";
  });

  $("#auth-tab-register").addEventListener("click", () => {
    $("#auth-tab-register").classList.add("active");
    $("#auth-tab-login").classList.remove("active");
    $("#form-register").style.display = "block";
    $("#form-login").style.display = "none";
    $("#auth-error").style.display = "none";
    $("#auth-heading").textContent = "Buat akun baru";
    $("#auth-subheading").textContent = "Mulai setup profil 1 pertanyaan per layar dalam 1 menit.";
  });

  $$(".pw-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById(btn.dataset.pwTarget);
      if (!inp) return;
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? "Tutup" : "Lihat";
    });
  });

  $("#btn-fill-admin")?.addEventListener("click", () => {
    $("#auth-tab-login").click();
    $("#login-email").value = "admin@copilot.local";
    $("#login-password").value = "admin123";
    showToast("Akun admin demo terisi — klik Masuk ke Workspace.");
  });

  function showAuthError(msg) {
    const el = $("#auth-error");
    el.textContent = msg;
    el.style.display = "block";
  }

  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#auth-error").style.display = "none";
    try {
      await api("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: $("#login-email").value.trim(),
          password: $("#login-password").value,
        }),
      });
      await bootstrapSession();
    } catch (err) {
      showAuthError(err.message);
    }
  });

  $("#form-register").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#auth-error").style.display = "none";
    try {
      await api("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: $("#reg-name").value.trim(),
          email: $("#reg-email").value.trim(),
          password: $("#reg-password").value,
        }),
      });
      await bootstrapSession();
    } catch (err) {
      showAuthError(err.message);
    }
  });

  async function doLogout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    destroyObMap();
    state.user = null;
    state.profile = null;
    state.matches = [];
    state.outreach = [];
    state.selectedJobId = null;
    showScreen("auth");
    showToast("Anda telah keluar dari workspace.");
  }

  $("#btn-logout").addEventListener("click", doLogout);
  $("#ob-logout").addEventListener("click", doLogout);

  // ---------- Onboarding Wizard (8 Langkah Semiformal) ----------
  const OB_TOTAL = 8;

  async function ensureRegions() {
    if (!state.regions) {
      state.regions = await api("/api/regions");
    }
    return state.regions;
  }

  function destroyObMap() {
    if (state.obMap) {
      state.obMap.remove();
      state.obMap = null;
      state.obTileLayer = null;
      state.obMarker = null;
    }
  }

  async function startOnboarding() {
    await ensureRegions();
    const p = state.profile || {};
    const isFresh = !state.user?.onboarding_completed;
    state.obDraft = {
      full_name: p.full_name || state.user?.full_name || "",
      target_roles: isFresh ? [] : (p.target_role ? p.target_role.split(",").map(x => x.trim()).filter(Boolean) : []),
      target_role: isFresh ? "" : (p.target_role || ""),
      experience_years: isFresh ? "" : (p.experience_years ?? ""),
      education: p.education || "",
      certificates: Array.isArray(p.certificates) ? [...p.certificates] : [],
      skills: Array.isArray(p.skills) ? [...p.skills] : [],
      preferred_islands: Array.isArray(p.preferred_islands) ? [...p.preferred_islands] : [],
      preferred_provinces: Array.isArray(p.preferred_provinces) ? [...p.preferred_provinces] : [],
      preferred_cities: Array.isArray(p.preferred_cities) ? [...p.preferred_cities] : [],
      preferred_modes: Array.isArray(p.preferred_modes) && p.preferred_modes.length ? [...p.preferred_modes] : ["hybrid", "remote"],
      expected_salary_min: p.expected_salary_min || 8000000,
      expected_salary_max: p.expected_salary_max || 14000000,
      cv_summary: p.cv_summary || "",
    };
    state.obHasCert = state.obDraft.certificates.length ? true : null;
    state.obActiveIsland = state.obDraft.preferred_islands[0] || "";
    state.obActiveProvince = state.obDraft.preferred_provinces[0] || "";
    state.obStep = 0;
    showScreen("onboarding");
    renderObStep();
  }

  function updateObMapView(center, zoom, label, showPin = false) {
    if (!state.obMap || typeof L === "undefined") return;
    const pill = $("#ob-map-pill");
    if (pill) pill.textContent = label;
    state.obMap.flyTo(center, zoom, { duration: 1.15 });
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#1e3a5f";
    if (state.obMarker) {
      state.obMap.removeLayer(state.obMarker);
      state.obMarker = null;
    }
    if (showPin) {
      state.obMarker = L.circleMarker(center, {
        radius: 8,
        color: accent,
        weight: 3,
        fillColor: accent,
        fillOpacity: 0.3,
      }).addTo(state.obMap);
    }
  }

  function initObMap() {
    if (typeof L === "undefined") {
      const el = $("#ob-map");
      if (el) el.innerHTML = `<div style="height:100%;display:grid;place-items:center;" class="muted small">Peta membutuhkan koneksi internet.</div>`;
      return;
    }
    destroyObMap();
    state.obMap = L.map("ob-map", {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    }).setView([-2.5, 118.0], 4);
    state.obTileLayer = L.tileLayer(tileUrl(), { maxZoom: 18, attribution: "&copy; OpenStreetMap" }).addTo(state.obMap);

    // Fokus otomatis sesuai pilihan aktif terakhir
    const regs = state.regions;
    if (state.obActiveIsland && regs?.[state.obActiveIsland]) {
      const isl = regs[state.obActiveIsland];
      if (state.obActiveProvince && isl.provinces?.[state.obActiveProvince]) {
        const prov = isl.provinces[state.obActiveProvince];
        const city = state.obDraft.preferred_cities[0];
        if (city && prov.cities?.[city]) {
          updateObMapView(prov.cities[city], 11, `${city}, ${state.obActiveProvince}`, true);
        } else {
          updateObMapView(prov.center, prov.zoom, `${state.obActiveProvince} · ${state.obActiveIsland}`, true);
        }
      } else {
        updateObMapView(isl.center, isl.zoom, `Pulau ${state.obActiveIsland}`, false);
      }
    }
  }

  async function searchCertsLive(query) {
    const resEl = $("#cert-results");
    if (!resEl) return;
    try {
      const data = await api(`/api/certificates/search?q=${encodeURIComponent(query)}`);
      const items = data.items || [];
      const trimmed = query.trim();
      const exactExists = items.some((c) => c.toLowerCase() === trimmed.toLowerCase());
      let html = items
        .map(
          (c) => `<button class="cert-item" data-cert-add="${esc(c)}" type="button">
            <span>${esc(c)}</span>
            <span class="small muted">+ Tambah</span>
          </button>`
        )
        .join("");
      if (trimmed && !exactExists) {
        html =
          `<button class="cert-item cert-item-custom" data-cert-add="${esc(trimmed)}" type="button">
            <span>Tambah custom: "${esc(trimmed)}"</span>
            <span>+</span>
          </button>` + html;
      }
      resEl.innerHTML = html || `<div class="small muted" style="padding:10px 12px;">Belum ada hasil. Ketik nama sertifikat lalu tambahkan secara custom.</div>`;
      resEl.style.display = "flex";
      $$("[data-cert-add]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const val = btn.dataset.certAdd;
          if (!state.obDraft.certificates.includes(val)) {
            state.obDraft.certificates.push(val);
            api("/api/certificates/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: val }) }).catch(() => {});
          }
          renderObStep();
        })
      );
    } catch {
      resEl.style.display = "none";
    }
  }

  function renderObStep() {
    const s = state.obStep;
    const d = state.obDraft;
    const card = $("#ob-card");
    $("#ob-progress").style.width = `${Math.round(((s + 1) / OB_TOTAL) * 100)}%`;
    card.classList.toggle("ob-card-wide", s === 6);
    if (s !== 6) destroyObMap();

    const stepTag = `${String(s + 1).padStart(2, "0")} / ${String(OB_TOTAL).padStart(2, "0")}`;
    let body = "";

    if (s === 0) {
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Siapa nama lengkap Anda?</h1>
        <p class="ob-sub">Digunakan untuk menyusun draf CV dan pesan lamaran secara profesional.</p>
        <input id="ob-input" class="ob-input-lg" type="text" value="${esc(d.full_name)}" placeholder="Contoh: Ananta Pratama" autofocus />
      `;
    } else if (s === 1) {
      // Foto 1: multi-select (bisa lebih dari 2!), placeholder hint saja, prospek diperluas
      const picked = new Set(d.target_roles || []);
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Posisi atau bidang apa yang Anda tuju?</h1>
        <p class="ob-sub">Anda dapat memilih lebih dari satu posisi yang relevan, atau ketik posisi lain lalu tekan Enter.</p>
        <input id="ob-role-input" class="ob-input-lg" type="text" placeholder="Ketik posisi lain (mis. Staf Legal, Teknisi) lalu Enter..." />
        <div class="skill-tray">
          <div class="skill-tray-head">
            <span>Posisi Target Terpilih</span>
            <span class="badge badge-verified">${picked.size} posisi</span>
          </div>
          <div class="chip-row">
            ${
              picked.size
                ? Array.from(picked).map((r) => `<button class="selected-chip" data-remove-role="${esc(r)}" type="button">${esc(r)} <span aria-hidden="true">×</span></button>`).join("")
                : `<span class="small muted">Belum ada posisi dipilih — pilih bebas dari kategori di bawah (bisa 2, 3, atau lebih).</span>`
            }
          </div>
        </div>
        <div class="ob-choices" style="margin-top:8px;">
          ${ROLE_GROUPS.map((g) => `
            <div class="role-group-label">${esc(g.label)}</div>
            ${g.roles.map((r) => `<button class="ob-choice ${picked.has(r) ? "active" : ""}" data-role="${esc(r)}" type="button" class="ob-choice ob-loc-pill">${esc(r)}</button>`).join("")}
          `).join("")}
        </div>
      `;
    } else if (s === 2) {
      // Foto 2: input kosong dengan hint + satuan teks "tahun"
      const opts = [
        { label: "Lulusan Baru (0 thn)", val: 0 },
        { label: "1 tahun", val: 1 },
        { label: "2 tahun", val: 2 },
        { label: "3 tahun", val: 3 },
        { label: "5+ tahun", val: 5 },
      ];
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Berapa lama pengalaman kerja Anda?</h1>
        <p class="ob-sub">Termasuk pengalaman magang, proyek independen, atau pekerjaan relevan lainnya.</p>
        <div class="ob-unit-row">
          <input id="ob-input" class="ob-input-lg" type="number" step="0.5" min="0" value="${esc(d.experience_years)}" placeholder="0" autofocus />
          <span class="ob-unit-label">tahun</span>
        </div>
        <div class="ob-choices">
          ${opts.map((o) => `<button class="ob-choice ${d.experience_years !== "" && Number(d.experience_years) === o.val ? "active" : ""}" data-exp="${o.val}" type="button">${o.label}</button>`).join("")}
        </div>
      `;
    } else if (s === 3) {
      // Foto 3: referensi bersih
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Apa latar belakang pendidikan Anda?</h1>
        <p class="ob-sub">Cantumkan jenjang dan jurusan terakhir Anda (kuliah, SMK, atau jalur non-formal).</p>
        <input id="ob-input" class="ob-input-lg" type="text" value="${esc(d.education)}" placeholder="Contoh: S1 Teknik Informatika" autofocus />
      `;
    } else if (s === 4) {
      // Step Baru: Sertifikat / Bootcamp / Pelatihan dengan live search + custom
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Apakah Anda memiliki sertifikat atau riwayat pelatihan?</h1>
        <p class="ob-sub">Pencarian diambil dari katalog database lokal &amp; kontribusi custom pengguna. Jika belum ada, ketik lalu tambahkan sendiri agar tersimpan otomatis.</p>
        <div class="ob-choices">
          <button class="ob-choice ${state.obHasCert === true ? "active" : ""}" data-has-cert="yes" type="button">Ya, saya memiliki</button>
          <button class="ob-choice ${state.obHasCert === false ? "active" : ""}" data-has-cert="no" type="button">Belum ada saat ini</button>
        </div>
        ${
          state.obHasCert === true
            ? `
            <div class="cert-search-wrap">
              <input id="cert-search-input" class="ob-input-lg" type="text" placeholder="Ketik nama bootcamp / sertifikat (mis. Dicoding, RevoU, Google)..." />
              <div id="cert-results" class="cert-results" style="display:none;"></div>
            </div>
            <div class="skill-tray">
              <div class="skill-tray-head">
                <span>Sertifikat / Pelatihan Terpilih</span>
                <span class="badge badge-verified">${d.certificates.length} item</span>
              </div>
              <div class="chip-row">
                ${
                  d.certificates.length
                    ? d.certificates
                        .map(
                          (c, idx) => `<button class="selected-chip" data-remove-cert="${idx}" type="button">${esc(c)} <span aria-hidden="true">×</span></button>`
                        )
                        .join("")
                    : `<span class="small muted">Belum ada sertifikat ditambahkan. Mulai ketik di kolom pencarian di atas.</span>`
                }
              </div>
            </div>
            `
            : ""
        }
      `;
    } else if (s === 5) {
      // Foto 4: Tray skill terpilih dibuat jelas, menonjol & mudah dihapus
      const skillSet = new Set(d.skills.map((x) => x.toLowerCase()));
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Keahlian apa yang paling Anda kuasai?</h1>
        <p class="ob-sub">Pilih cepat dari daftar atau ketik keahlian lain lalu tekan Enter.</p>
        <input id="ob-skill-input" class="ob-input-lg" type="text" placeholder="Tambah keahlian lain lalu tekan Enter..." />
        <div class="skill-tray">
          <div class="skill-tray-head">
            <span>Keahlian Terpilih</span>
            <span class="badge badge-verified">${d.skills.length} dipilih</span>
          </div>
          <div class="chip-row">
            ${
              d.skills.length
                ? d.skills
                    .map(
                      (sk) => `<button class="selected-chip" data-remove-skill="${esc(sk)}" type="button">${esc(sk)} <span aria-hidden="true">×</span></button>`
                    )
                    .join("")
                : `<span class="small muted">Belum ada keahlian terpilih. Silakan pilih dari rekomendasi di bawah.</span>`
            }
          </div>
        </div>
        <div class="ob-choices">
          ${QUICK_SKILLS.map((sk) => `<button class="ob-choice ${skillSet.has(sk) ? "active" : ""}" data-skill="${esc(sk)}" type="button">${esc(sk)}</button>`).join("")}
        </div>
      `;
    } else if (s === 6) {
      // Foto 5: Hierarchical Pulau -> Provinsi -> Kota + Live Zoom Map di sebelah kanan
      const regs = state.regions || {};
      const islandNames = Object.keys(regs);
      const provObj = state.obActiveIsland ? regs[state.obActiveIsland]?.provinces || {} : {};
      const provNames = Object.keys(provObj);
      const cityObj = state.obActiveProvince ? provObj[state.obActiveProvince]?.cities || {} : {};
      const cityNames = Object.keys(cityObj);
      const md = new Set(d.preferred_modes);

      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Di wilayah mana Anda ingin bekerja?</h1>
        <p class="ob-sub">Pilih pulau, provinsi, hingga kota — peta di sebelah kanan akan otomatis memperbesar area yang Anda pilih.</p>
        <div class="ob-loc-grid">
          <div class="ob-loc-controls">
            <div>
              <div class="ob-loc-label">1. Pulau</div>
              <div class="chip-row">
                ${islandNames.map((i) => `<button class="ob-choice ob-loc-pill ${state.obActiveIsland === i ? "active" : ""}" data-pick-island="${esc(i)}" type="button">${esc(i)}</button>`).join("")}
              </div>
            </div>
            ${
              provNames.length
                ? `<div>
                    <div class="ob-loc-label">2. Provinsi di ${esc(state.obActiveIsland)}</div>
                    <div class="chip-row">
                      ${provNames.map((p) => `<button class="ob-choice ${state.obActiveProvince === p ? "active" : ""}" data-pick-prov="${esc(p)}" type="button" style="padding:9px 16px; font-size:13px;">${esc(p)}</button>`).join("")}
                    </div>
                  </div>`
                : `<div class="small muted">Pilih salah satu pulau untuk menampilkan daftar provinsi.</div>`
            }
            ${
              cityNames.length
                ? `<div>
                    <div class="ob-loc-label">3. Kota / Kabupaten di ${esc(state.obActiveProvince)}</div>
                    <div class="chip-row">
                      ${cityNames.map((c) => `<button class="ob-choice ${d.preferred_cities.includes(c) ? "active" : ""}" data-pick-city="${esc(c)}" type="button" style="padding:9px 16px; font-size:13px;">${esc(c)}</button>`).join("")}
                    </div>
                  </div>`
                : ""
            }
            <div>
              <div class="ob-loc-label">Mode Kerja</div>
              <div class="chip-row">
                ${["remote", "hybrid", "onsite"].map((m) => `<button class="ob-choice ${md.has(m) ? "active" : ""}" data-mode="${m}" type="button" style="padding:9px 16px; font-size:13px;">${m}</button>`).join("")}
              </div>
            </div>
          </div>
          <div class="ob-map-card">
            <div id="ob-map"></div>
            <div id="ob-map-pill" class="ob-map-pill">Indonesia</div>
          </div>
        </div>
      `;
    } else if (s === 7) {
      // Foto 6: Modern Salary Hero Display + Dual Interactive Range Slider
      const minV = Math.min(Number(d.expected_salary_min || 8000000), SAL_MAX_SLIDER);
      const maxV = Math.max(minV + 1000000, Math.min(Number(d.expected_salary_max || 14000000), SAL_MAX_SLIDER));
      d.expected_salary_min = minV;
      d.expected_salary_max = maxV;
      const presets = [
        { label: "3–5 jt", min: 3000000, max: 5000000 },
        { label: "5–8 jt", min: 5000000, max: 8000000 },
        { label: "8–12 jt", min: 8000000, max: 12000000 },
        { label: "12–18 jt", min: 12000000, max: 18000000 },
        { label: "18–28 jt", min: 18000000, max: 28000000 },
      ];
      body = `
        <div class="ob-step-index">${stepTag}</div>
        <h1 class="ob-question">Berapa ekspektasi gaji bulanan Anda?</h1>
        <p class="ob-sub">Geser rentang di bawah atau pilih kisaran cepat. Setelah ini Anda akan masuk ke Dashboard.</p>
        <div class="salary-hero-card">
          <div>
            <span id="sal-hero-text" class="salary-hero-range">${rupiah(minV)} — ${rupiah(maxV)}</span>
            <span class="salary-hero-unit">/ bulan</span>
          </div>
          <div class="dual-slider">
            <div class="dual-slider-track"></div>
            <div id="sal-fill" class="dual-slider-fill"></div>
            <input id="sal-range-min" type="range" min="1000000" max="${SAL_MAX_SLIDER}" step="500000" value="${minV}" />
            <input id="sal-range-max" type="range" min="1000000" max="${SAL_MAX_SLIDER}" step="500000" value="${maxV}" />
          </div>
          <div class="salary-ticks">
            <span>Rp 1 jt</span>
            <span>Rp 10 jt</span>
            <span>Rp 20 jt</span>
            <span>Rp 35 jt</span>
          </div>
          <div class="ob-choices" style="margin-top: 22px;">
            ${presets.map((p) => `<button class="ob-choice ${minV === p.min && maxV === p.max ? "active" : ""}" data-sal="${p.min}:${p.max}" type="button">${p.label}</button>`).join("")}
          </div>
        </div>
      `;
    }

    card.innerHTML = `
      ${body}
      <div class="ob-nav">
        <button id="ob-back" class="btn btn-ghost" type="button" ${s === 0 ? 'style="visibility:hidden;"' : ""}>← Kembali</button>
        <button id="ob-next" class="btn btn-primary" type="button">
          ${s === OB_TOTAL - 1 ? "Selesai & Masuk Dashboard →" : "Lanjut →"}
        </button>
      </div>
    `;

    // Bindings per step
    if (s === 1) {
      $$("[data-role]").forEach((b) =>
        b.addEventListener("click", () => {
          const r = b.dataset.role;
          const idx = d.target_roles.indexOf(r);
          if (idx >= 0) d.target_roles.splice(idx, 1);
          else d.target_roles.push(r);
          d.target_role = d.target_roles.join(", ");
          renderObStep();
        })
      );
      $$("[data-remove-role]").forEach((b) =>
        b.addEventListener("click", () => {
          d.target_roles = d.target_roles.filter((x) => x !== b.dataset.removeRole);
          d.target_role = d.target_roles.join(", ");
          renderObStep();
        })
      );
      const ri = $("#ob-role-input");
      ri?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const val = ri.value.trim();
          if (val && !d.target_roles.includes(val)) {
            d.target_roles.push(val);
            d.target_role = d.target_roles.join(", ");
          }
          ri.value = "";
          renderObStep();
          $("#ob-role-input")?.focus();
        }
      });
    }
    if (s === 2) {
      $$("[data-exp]").forEach((b) =>
        b.addEventListener("click", () => {
          d.experience_years = Number(b.dataset.exp);
          renderObStep();
        })
      );
    }
    if (s === 4) {
      $$("[data-has-cert]").forEach((b) =>
        b.addEventListener("click", () => {
          state.obHasCert = b.dataset.hasCert === "yes";
          if (!state.obHasCert) d.certificates = [];
          renderObStep();
        })
      );
      $$("[data-remove-cert]").forEach((b) =>
        b.addEventListener("click", () => {
          d.certificates.splice(Number(b.dataset.removeCert), 1);
          renderObStep();
        })
      );
      const ci = $("#cert-search-input");
      if (ci) {
        ci.addEventListener("focus", () => searchCertsLive(ci.value));
        ci.addEventListener("input", () => {
          clearTimeout(state.obCertTimer);
          state.obCertTimer = setTimeout(() => searchCertsLive(ci.value), 160);
        });
        ci.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && ci.value.trim()) {
            e.preventDefault();
            const val = ci.value.trim();
            if (!d.certificates.includes(val)) {
              d.certificates.push(val);
              api("/api/certificates/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: val }) }).catch(() => {});
            }
            renderObStep();
          }
        });
      }
    }
    if (s === 5) {
      $$("[data-skill]").forEach((b) =>
        b.addEventListener("click", () => {
          const sk = b.dataset.skill;
          const idx = d.skills.indexOf(sk);
          if (idx >= 0) d.skills.splice(idx, 1);
          else d.skills.push(sk);
          renderObStep();
        })
      );
      $$("[data-remove-skill]").forEach((b) =>
        b.addEventListener("click", () => {
          d.skills = d.skills.filter((x) => x !== b.dataset.removeSkill);
          renderObStep();
        })
      );
      const skInput = $("#ob-skill-input");
      skInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const val = skInput.value.trim().toLowerCase();
          if (val && !d.skills.includes(val)) d.skills.push(val);
          skInput.value = "";
          renderObStep();
          $("#ob-skill-input")?.focus();
        }
      });
    }
    if (s === 6) {
      setTimeout(initObMap, 40);
      $$("[data-pick-island]").forEach((b) =>
        b.addEventListener("click", () => {
          const isl = b.dataset.pickIsland;
          state.obActiveIsland = isl;
          state.obActiveProvince = "";
          d.preferred_islands = [isl];
          d.preferred_provinces = [];
          d.preferred_cities = [];
          renderObStep();
        })
      );
      $$("[data-pick-prov]").forEach((b) =>
        b.addEventListener("click", () => {
          const prov = b.dataset.pickProv;
          state.obActiveProvince = prov;
          d.preferred_provinces = [prov];
          d.preferred_cities = [];
          renderObStep();
        })
      );
      $$("[data-pick-city]").forEach((b) =>
        b.addEventListener("click", () => {
          const city = b.dataset.pickCity;
          d.preferred_cities = [city];
          const coords = state.regions?.[state.obActiveIsland]?.provinces?.[state.obActiveProvince]?.cities?.[city];
          $$("[data-pick-city]").forEach((x) => x.classList.toggle("active", x.dataset.pickCity === city));
          if (coords) updateObMapView(coords, 11, `${city}, ${state.obActiveProvince}`, true);
        })
      );
      $$("[data-mode]").forEach((b) =>
        b.addEventListener("click", () => {
          const v = b.dataset.mode;
          const idx = d.preferred_modes.indexOf(v);
          if (idx >= 0) d.preferred_modes.splice(idx, 1);
          else d.preferred_modes.push(v);
          b.classList.toggle("active");
        })
      );
    }
    if (s === 7) {
      const rMin = $("#sal-range-min");
      const rMax = $("#sal-range-max");
      const fill = $("#sal-fill");
      const hero = $("#sal-hero-text");
      const syncSlider = (changed) => {
        let a = Number(rMin.value);
        let b = Number(rMax.value);
        if (b - a < 1000000) {
          if (changed === "min") { a = Math.max(1000000, b - 1000000); rMin.value = a; }
          else { b = Math.min(SAL_MAX_SLIDER, a + 1000000); rMax.value = b; }
        }
        d.expected_salary_min = a;
        d.expected_salary_max = b;
        const p1 = ((a - 1000000) / (SAL_MAX_SLIDER - 1000000)) * 100;
        const p2 = ((b - 1000000) / (SAL_MAX_SLIDER - 1000000)) * 100;
        fill.style.left = `${p1}%`;
        fill.style.width = `${p2 - p1}%`;
        hero.textContent = `${rupiah(a)} — ${rupiah(b)}`;
      };
      syncSlider();
      rMin.addEventListener("input", () => syncSlider("min"));
      rMax.addEventListener("input", () => syncSlider("max"));
      $$("[data-sal]").forEach((b) =>
        b.addEventListener("click", () => {
          const [min, max] = b.dataset.sal.split(":").map(Number);
          d.expected_salary_min = min;
          d.expected_salary_max = max;
          renderObStep();
        })
      );
    }

    const inputEl = $("#ob-input");
    if (inputEl) {
      inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          advanceOnboarding();
        }
      });
    }
    $("#ob-back").addEventListener("click", () => {
      captureObStep();
      state.obStep = Math.max(0, state.obStep - 1);
      renderObStep();
    });
    $("#ob-next").addEventListener("click", advanceOnboarding);
  }

  function captureObStep() {
    const s = state.obStep;
    const d = state.obDraft;
    if (s === 0) d.full_name = ($("#ob-input")?.value || "").trim() || d.full_name;
    if (s === 1) d.target_role = (d.target_roles || []).join(", ");
    if (s === 2) d.experience_years = ($("#ob-input")?.value ?? "").toString().trim();
    if (s === 3) d.education = ($("#ob-input")?.value || "").trim();
  }

  async function advanceOnboarding() {
    captureObStep();
    if (state.obStep < OB_TOTAL - 1) {
      state.obStep += 1;
      renderObStep();
      return;
    }
    try {
      const payload = {
        ...state.obDraft,
        target_role: state.obDraft.target_role || "Software Engineer",
        experience_years: Number(state.obDraft.experience_years || 0),
      };
      const res = await api("/api/onboarding/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      destroyObMap();
      state.user = res.user;
      state.profile = res.profile;
      enterApp(true);
    } catch (err) {
      showToast(err.message);
    }
  }

  // ---------- Main App Navigation ----------
  function switchView(viewName) {
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
    if (viewName === "dashboard") renderDashboard();
    if (viewName === "explore") {
      setTimeout(() => {
        initMap();
        if (state.map) state.map.invalidateSize();
        if (state.selectedJobId) selectJob(state.selectedJobId);
        else if (state.matches.length) selectJob(state.matches[0].job.id);
      }, 60);
    }
    if (viewName === "cv") renderCvSummary();
    if (viewName === "profile") renderProfilePage();
    if (viewName === "tracker") loadTracker();
    if (viewName === "admin" && state.user?.role === "admin") loadAdmin();
  }

  $$(".nav-item").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
  $$("[data-jump]").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.jump)));
  $("#btn-redo-onboarding").addEventListener("click", startOnboarding);

  async function enterApp(justFinishedOnboarding = false) {
    showScreen("app");
    $("#user-name").textContent = state.user.full_name;
    $("#user-role").textContent = state.user.role;
    const initials = state.user.full_name
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase() || "")
      .join("");
    syncSidebarAvatar();
    $("#nav-admin").style.display = state.user.role === "admin" ? "flex" : "none";

    await Promise.all([loadMatches(), loadTracker()]);
    switchView("dashboard");

    if (justFinishedOnboarding) {
      showToast("Profil siap! Silakan unggah CV di CV Studio atau jelajahi lowongan.");
    }
  }

  async function bootstrapSession() {
    try {
      const data = await api("/api/auth/me");
      state.user = data.user;
      state.profile = data.profile;
      if (!state.user.onboarding_completed && state.user.role !== "admin") {
        await startOnboarding();
      } else {
        await enterApp(false);
      }
    } catch {
      showScreen("auth");
    }
  }

  // ---------- Dashboard ----------
  function renderDashboard() {
    const u = state.user || {};
    const pf = state.profile || {};
    const first = (u.full_name || "Anda").split(" ")[0];
    $("#dash-greeting").textContent = `Halo, ${first}`;
    $("#dash-sub").textContent = "Ringkasan kecocokan lowongan, kesiapan profil, dan progres lamaran Anda.";

    // Meta chips di bawah sapaan
    const meta = [];
    if (pf.target_role) meta.push(`<span class="badge badge-verified">${esc(pf.target_role)}</span>`);
    meta.push(`<span class="badge">${esc(pf.experience_years ?? 0)} thn pengalaman</span>`);
    const loc = (pf.preferred_cities || [])[0] || (pf.preferred_provinces || [])[0] || (pf.preferred_islands || [])[0];
    if (loc) meta.push(`<span class="badge">${esc(loc)}</span>`);
    $("#dash-meta-chips").innerHTML = meta.join("");

    // Banner CV terpisah
    $("#cv-notice").style.display = u.cv_uploaded ? "none" : "flex";

    // KPI
    $("#kpi-total-jobs").textContent = state.matches.length;
    $("#kpi-top-fit").textContent = state.matches.length ? `${state.matches[0].fit_score}%` : "—";
    $("#kpi-outreach").textContent = state.outreach.length;
    $("#kpi-interview").textContent = state.outreach.filter((o) => o.status === "interview").length;

    // Rekomendasi Teratas (list horizontal lega + bar fit score)
    const top = state.matches.slice(0, 4);
    $("#dash-top-jobs").innerHTML = top.length
      ? top
          .map((m) => {
            const j = m.job;
            return `
              <button class="dash-job-row" data-dash-job="${esc(j.id)}" type="button">
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                    <span style="font-weight:650; font-size:14.5px; letter-spacing:-0.01em;">${esc(j.title)}</span>
                    <span class="badge">${esc(j.work_mode)}</span>
                  </div>
                  <div class="muted small">${esc(j.company)} · ${esc(j.city)}, ${esc(j.island)}</div>
                  <div class="mono small" style="margin-top:6px; color:var(--text-secondary);">
                    ${esc(formatJobSalary(j))}
                  </div>
                </div>
                <div style="min-width:96px; text-align:right;">
                  <span class="score-pill ${m.fit_score >= 70 ? "high" : ""}">${m.fit_score}% fit</span>
                  <div class="fit-bar-track" style="margin-top:8px;">
                    <div class="fit-bar-fill" style="width:${m.fit_score}%;"></div>
                  </div>
                </div>
              </button>
            `;
          })
          .join("")
      : `<div class="muted small" style="padding:18px 0;">Belum ada lowongan cocok dengan filter saat ini.</div>`;

    $$("[data-dash-job]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.selectedJobId = btn.dataset.dashJob;
        switchView("explore");
      })
    );

    // Kesiapan Profil Checklist
    const checks = [
      { label: "Onboarding selesai", done: Boolean(u.onboarding_completed) },
      { label: "Target role ditentukan", done: Boolean(pf.target_role) },
      { label: "Minimal 3 keahlian diisi", done: (pf.skills || []).length >= 3 },
      { label: "Sertifikat / pelatihan", done: (pf.certificates || []).length > 0 },
      { label: "CV PDF/DOCX terunggah", done: Boolean(u.cv_uploaded) },
    ];
    const doneCount = checks.filter((c) => c.done).length;
    const pct = Math.round((doneCount / checks.length) * 100);
    $("#dash-ready-pct").textContent = `${pct}%`;
    $("#dash-ready-bar").style.width = `${pct}%`;
    $("#dash-checklist").innerHTML = checks
      .map(
        (c) => `
          <li class="dash-check-item">
            <span style="color:${c.done ? "var(--text)" : "var(--text-muted)"};">${esc(c.label)}</span>
            <span class="${c.done ? "dash-check-done" : "muted small"}">${c.done ? "✓ Selesai" : "Belum"}</span>
          </li>
        `
      )
      .join("");

    // Chip keahlian aktif
    const skills = pf.skills || [];
    $("#dash-skills").innerHTML = skills.length
      ? skills.slice(0, 10).map((sk) => `<span class="badge">${esc(sk)}</span>`).join("")
      : `<span class="small muted">Belum ada keahlian ditambahkan.</span>`;
  }

  // ---------- Explore Jobs + Interactive Map Zoom ----------
  function initMap() {
    if (state.map || typeof L === "undefined") {
      if (typeof L === "undefined") {
        $("#job-map").innerHTML = `<div style="height:100%; display:grid; place-items:center;" class="muted small">Peta interaktif butuh koneksi internet. Gunakan tombol Google Maps di pojok.</div>`;
      }
      return;
    }
    state.map = L.map("job-map", { zoomControl: true, scrollWheelZoom: false, attributionControl: false }).setView([-2.5, 118.0], 4);
    updateMapTiles();
  }

  function updateMapTiles() {
    if (!state.map || typeof L === "undefined") return;
    if (state.tileLayer) state.map.removeLayer(state.tileLayer);
    state.tileLayer = L.tileLayer(tileUrl(), { maxZoom: 18, attribution: "&copy; OpenStreetMap" }).addTo(state.map);
  }

  function focusMapOnJob(job) {
    $("#gmaps-link").href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${job.company} ${job.city} ${job.lat},${job.lng}`)}`;
    initMap();
    if (!state.map || typeof L === "undefined") return;
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#1e3a5f";
    if (state.marker) state.map.removeLayer(state.marker);
    state.marker = L.circleMarker([job.lat, job.lng], {
      radius: 9, color: accent, weight: 3, fillColor: accent, fillOpacity: 0.3,
    }).addTo(state.map).bindPopup(`<strong>${esc(job.company)}</strong><br>${esc(job.city)}, ${esc(job.island)}`).openPopup();
    state.map.flyTo([job.lat, job.lng], 12, { duration: 1.35 });
  }

  // Filter sumber (Live / Remotive / Arbeitnow / Semua / Demo Lokal)
  $$("#filter-sources .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $$("#filter-sources .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.selectedSource = chip.dataset.filterSource;
      loadMatches();
    });
  });

  $("#filter-island-select")?.addEventListener("change", (e) => {
    state.selectedIsland = e.target.value;
    loadMatches();
  });

  $("#btn-apply-filter")?.addEventListener("click", loadMatches);
  $("#filter-mode")?.addEventListener("change", loadMatches);

  // Sync Status & Tombol Sync Live (<= 60 hari)
  async function loadSyncStatus() {
    try {
      const info = await api("/api/jobs/sync-status");
      const pill = $("#live-sync-pill");
      if (pill) {
        pill.textContent = `${info.total_live_jobs} Live ≤ ${info.max_age_days} hari`;
      const kb = $("#id-key-badge");
      const note = $("#id-sync-note");
      if (kb) {
        kb.textContent = info.serpapi_configured ? "SerpApi Siap" : "Key Belum Diisi";
        kb.className = `badge ${info.serpapi_configured ? "badge-verified" : "badge-inferred"}`;
      }
      if (note && !info.serpapi_configured) {
        note.innerHTML = `Isi <span class="mono">SERPAPI_API_KEY</span> di file <span class="mono">.env</span> (gratis 250 pencarian/bulan di serpapi.com) untuk mengaktifkan pencarian live lokal Indonesia.`;
      }
      }
    } catch {
      // silent
    }
  }

  $("#btn-close-id-search")?.addEventListener("click", () => { $("#id-search-bar").style.display = "none"; });
  $("#btn-toggle-id-search")?.addEventListener("click", () => {
    const bar = $("#id-search-bar");
    if (!bar) return;
    const opening = bar.style.display === "none";
    bar.style.display = opening ? "block" : "none";
    if (opening) {
      if (!$("#id-query").value.trim() && state.profile?.target_role) {
        $("#id-query").value = state.profile.target_role.split(",")[0].trim();
      }
      if (state.profile?.preferred_cities?.[0]) {
        $("#id-location").value = state.profile.preferred_cities[0];
      }
      loadSyncStatus();
    }
  });

  $("#btn-run-id-sync")?.addEventListener("click", async () => {
    const q = $("#id-query").value.trim();
    const loc = $("#id-location").value.trim() || "Indonesia";
    if (!q) return showToast("Isi posisi atau kata kunci terlebih dahulu.");
    const btn = $("#btn-run-id-sync");
    const note = $("#id-sync-note");
    btn.disabled = true;
    btn.textContent = "Mencari...";
    try {
      const res = await api("/api/jobs/sync-indonesia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, location: loc }),
      });
      note.textContent = `Berhasil: ${res.kept} dari ${res.fetched} lowongan aktif (≤ 60 hari) disimpan untuk "${q}" di ${loc}.`;
      await loadMatches();
      showToast(`${res.kept} lowongan Indonesia berhasil disimpan!`);
    } catch (err) {
      note.textContent = err.message;
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Tarik & Simpan (≤ 60 hari)";
    }
  });

  $("#btn-sync-jobs")?.addEventListener("click", async () => {
    const btn = $("#btn-sync-jobs");
    const lbl = $("#btn-sync-label");
    btn.disabled = true;
    lbl.textContent = "Menyinkronkan...";
    try {
      const res = await api("/api/jobs/sync", { method: "POST" });
      await loadMatches();
      await loadSyncStatus();
      showToast(`Sync selesai! ${res.total_live_jobs} lowongan live aktif (≤ ${res.max_age_days} hari).`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      lbl.textContent = "Sync Loker Live";
    }
  });

  async function loadMatches() {
    const payload = {
      source_filter: state.selectedSource || null,
      island_filter: state.selectedIsland || null,
      work_mode_filter: $("#filter-mode")?.value || null,
      min_salary_filter: Number($("#filter-salary")?.value || 0) || null,
    };
    state.matches = await api("/api/match", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    $("#nav-job-count").textContent = state.matches.length || "";
    renderExploreList();
    loadSyncStatus();
    if ($("#view-dashboard").classList.contains("active")) renderDashboard();
  }

  function renderExploreList() {
    const container = $("#explore-list");
    if (!state.matches.length) {
      container.innerHTML = `<div class="card muted small" style="text-align:center; padding:28px 18px;">Tidak ada lowongan yang cocok dengan filter ini.<br><br>Coba ganti <strong>Sumber</strong> ke <em>Semua</em> atau klik <strong>Sync Loker Live</strong>.</div>`;
      return;
    }
    container.innerHTML = state.matches
      .map((m) => {
        const j = m.job;
        const isLive = j.source_name && j.source_name !== "Lokal";
        const age = relativePosted(j.posted_at);
        return `
          <button class="job-card ${state.selectedJobId === j.id ? "active" : ""}" data-job-id="${esc(j.id)}" type="button">
            <div class="job-card-meta-top">
              <span class="source-tag">
                <span class="source-dot ${isLive ? "live" : ""}"></span>
                ${esc(isLive ? j.source_name : "Demo Lokal")}${age ? ` · ${esc(age)}` : ""}
              </span>
              <span class="score-pill ${m.fit_score >= 70 ? "high" : ""}">${m.fit_score}%</span>
            </div>
            <div class="job-card-title">${esc(j.title)}</div>
            <div class="muted small" style="margin-top:3px;">${esc(j.company)} · ${esc(j.city)}</div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px;">
              <span class="mono small" style="color:var(--text-secondary);">${esc(formatJobSalary(j))}</span>
              <span class="badge">${esc(j.work_mode)}</span>
            </div>
          </button>
        `;
      })
      .join("");
    $$("#explore-list .job-card").forEach((card) =>
      card.addEventListener("click", () => selectJob(card.dataset.jobId))
    );
  }

  async function selectJob(jobId) {
    state.selectedJobId = jobId;
    $$("#explore-list .job-card").forEach((c) => c.classList.toggle("active", c.dataset.jobId === jobId));
    const data = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
    const m = data.match; const j = m.job; const contacts = data.contacts;
    focusMapOnJob(j);

    const isLive = j.source_name && j.source_name !== "Lokal";
    const demo = isDemoUrl(j.source_url);
    const age = relativePosted(j.posted_at);

    const reqHtml = j.required_skills.length
      ? j.required_skills.map((sk) => {
          const hit = m.matched_skills.includes(sk.toLowerCase());
          return `<span class="badge ${hit ? "badge-verified" : "badge-inferred"}">${esc(sk)}</span>`;
        }).join(" ")
      : `<span class="muted small">Lihat detail skill di situs resmi.</span>`;

    const contactHtml = contacts.ordered.map((c) => {
      const linkDemo = isDemoUrl(c.value);
      const valHtml = c.value.startsWith("http") && !linkDemo
        ? `<a href="${esc(c.value)}" target="_blank" rel="noopener noreferrer" class="contact-link-pill">${esc(prettyHost(c.value))} ↗</a>`
        : `<span style="word-break:break-all;">${esc(c.value)}</span>`;
      return `
        <li>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;">
            <strong>${esc(c.label)}</strong>
            <span class="badge ${c.status === "verified" ? "badge-verified" : "badge-inferred"}">${esc(c.status)}</span>
          </div>
          <div class="mono small">${valHtml}</div>
          <div class="muted small">${esc(c.source)}${linkDemo ? " (contoh fiktif)" : ""}</div>
        </li>
      `;
    }).join("");

    const actionBtn = demo
      ? `<button class="btn btn-disabled-demo" type="button" disabled title="Ini data contoh lokal dengan domain .example">Demo Lokal (tanpa link live)</button>`
      : `<a class="btn" href="${esc(j.source_url)}" target="_blank" rel="noopener noreferrer">Buka Lowongan Asli (${esc(j.source_name)}) ↗</a>`;

    $("#detail-content").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
            <span class="badge ${isLive ? "badge-verified" : ""}">${esc(isLive ? `Live · ${j.source_name}` : "Demo Lokal")}</span>
            ${age ? `<span class="muted small">${esc(age)} (${esc(j.posted_at)})</span>` : ""}
          </div>
          <h2 style="margin:2px 0 0; font-size:21px; font-weight:700; letter-spacing:-0.025em;">${esc(j.title)}</h2>
          <div class="muted small" style="margin-top:3px;">${esc(j.company)} · ${esc(j.city)}, ${esc(j.island)}</div>
        </div>
        <span class="score-pill ${m.fit_score >= 70 ? "high" : ""}" style="font-size:13.5px; padding:6px 12px;">Fit ${m.fit_score}%</span>
      </div>

      <div class="detail-meta-strip">
        <div class="detail-meta-cell"><div class="k">Estimasi Gaji</div><div class="v mono">${esc(formatJobSalary(j))}</div></div>
        <div class="detail-meta-cell"><div class="k">Mode Kerja</div><div class="v" style="text-transform:capitalize;">${esc(j.work_mode)}</div></div>
        <div class="detail-meta-cell"><div class="k">Pengalaman</div><div class="v">Min. ${j.min_experience_years} thn</div></div>
        <div class="detail-meta-cell"><div class="k">Lokasi</div><div class="v">${esc(j.city)}</div></div>
      </div>

      <p style="color:var(--text-secondary); margin:0 0 18px; line-height:1.65;">${esc(j.description)}</p>

      <div style="display:flex; gap:10px; margin-bottom:18px; flex-wrap:wrap;">
        <button id="btn-detail-outreach" class="btn btn-primary" type="button">Susun Draf Outreach</button>
        ${actionBtn}
      </div>

      <hr class="divider" />

      <div class="grid-2">
        <div>
          <div class="cv-meta-key" style="margin-bottom:8px;">Kecocokan Skill</div>
          <div class="chip-row">${reqHtml}</div>
          <div class="small muted" style="margin-top:12px; line-height:1.6;">${m.reasons.map((r) => `• ${esc(r)}`).join("<br>")}</div>
          ${m.missing_requirements.length ? `<div class="small muted" style="margin-top:8px;"><strong>Gap:</strong> ${esc(m.missing_requirements.join(", "))}</div>` : ""}
        </div>
        <div>
          <div class="cv-meta-key" style="margin-bottom:8px;">Kanal Kontak Publik</div>
          <ul class="list-clean small">${contactHtml}</ul>
        </div>
      </div>
    `;
    $("#btn-detail-outreach").addEventListener("click", () => openOutreachDrawer(j.id));
  }

  // ---------- Profil Saya (V2 Tabs + Custom Crop & Mirror Editor) ----------
  const cropState = {
    img: null,
    zoom: 1,
    panX: 0,
    panY: 0,
    flipX: false,
    flipY: false,
    rotDeg: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
  };

  function userInitials(name) {
    return (name || "CC")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase() || "")
      .join("") || "CC";
  }

  function safeHttpUrl(url) {
    const val = (url || "").trim();
    if (!val) return "";
    return /^https?:\/\//i.test(val) ? val : `https://${val}`;
  }

  function syncSidebarAvatar() {
    const el = $("#user-avatar");
    if (!el) return;
    const url = state.profile?.avatar_url;
    if (url) el.innerHTML = `<img src="${esc(url)}" alt="Foto profil" />`;
    else el.textContent = userInitials(state.user?.full_name);
  }

  function renderProfilePreview() {
    const p = state.profile || {};
    const u = state.user || {};
    const av = $("#pf-avatar-preview");
    if (av) {
      if (p.avatar_url) av.innerHTML = `<img src="${esc(p.avatar_url)}" alt="Foto profil" />`;
      else av.textContent = userInitials(p.full_name || u.full_name);
    }
    $("#btn-remove-avatar").style.display = p.avatar_url ? "inline-flex" : "none";
    $("#btn-edit-avatar").style.display = p.avatar_url ? "inline-flex" : "none";
    $("#pf-preview-name").textContent = p.full_name || u.full_name || "Pengguna";
    $("#pf-preview-headline").textContent = p.headline || p.target_role || "Tambahkan headline singkat Anda";
    $("#pf-preview-meta").textContent = [p.domicile, u.email].filter(Boolean).join(" · ");

    const badges = [];
    if (p.phone) badges.push(`<span class="badge">${esc(p.phone)}</span>`);
    if (p.portfolio_url) badges.push(`<a class="badge badge-verified" style="text-decoration:none;" href="${esc(safeHttpUrl(p.portfolio_url))}" target="_blank" rel="noopener noreferrer">Portofolio ↗</a>`);
    if (p.github_url) badges.push(`<a class="badge badge-verified" style="text-decoration:none;" href="${esc(safeHttpUrl(p.github_url))}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>`);
    if (p.linkedin_url) badges.push(`<a class="badge badge-verified" style="text-decoration:none;" href="${esc(safeHttpUrl(p.linkedin_url))}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>`);
    $("#pf-links-preview").innerHTML = badges.join("");
  }

  function updateBioCount() {
    const bio = $("#pf-bio");
    const cnt = $("#pf-bio-count");
    if (bio && cnt) cnt.textContent = `${bio.value.length} / 400`;
  }

  function renderProfilePage() {
    const p = state.profile || {};
    const u = state.user || {};
    $("#pf-full-name").value = p.full_name || u.full_name || "";
    $("#pf-domicile").value = p.domicile || "";
    $("#pf-headline").value = p.headline || "";
    $("#pf-bio").value = p.bio || "";
    $("#pf-phone").value = p.phone || "";
    $("#pf-email").value = u.email || "";
    $("#pf-portfolio").value = p.portfolio_url || "";
    $("#pf-github").value = p.github_url || "";
    $("#pf-linkedin").value = p.linkedin_url || "";
    $("#pf-role").value = p.target_role || "";
    $("#pf-exp").value = p.experience_years ?? 0;
    $("#pf-edu").value = p.education || "";
    updateBioCount();
    renderProfilePreview();
  }

  // Tab switcher di halaman Profil
  $$("[data-pf-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.pfTab;
      $$("[data-pf-tab]").forEach((b) => b.classList.toggle("active", b.dataset.pfTab === target));
      $$(".pf-pane").forEach((pane) => pane.classList.toggle("active", pane.id === `pf-pane-${target}`));
    });
  });

  $("#pf-bio")?.addEventListener("input", updateBioCount);
  $("#btn-pf-redo-ob")?.addEventListener("click", startOnboarding);

  async function saveProfileForm() {
    try {
      const updated = {
        ...(state.profile || {}),
        full_name: $("#pf-full-name").value.trim() || state.user?.full_name || "Kandidat",
        domicile: $("#pf-domicile").value.trim(),
        headline: $("#pf-headline").value.trim(),
        bio: $("#pf-bio").value.trim(),
        phone: $("#pf-phone").value.trim(),
        portfolio_url: $("#pf-portfolio").value.trim(),
        github_url: $("#pf-github").value.trim(),
        linkedin_url: $("#pf-linkedin").value.trim(),
        target_role: $("#pf-role").value.trim() || "Software Engineer",
        experience_years: Math.max(0, Number($("#pf-exp").value || 0)),
        education: $("#pf-edu").value.trim(),
      };
      const saved = await api("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      state.profile = saved;
      state.user.full_name = saved.full_name;
      $("#user-name").textContent = saved.full_name;
      syncSidebarAvatar();
      renderProfilePreview();
      $("#pf-status").textContent = "Tersimpan barusan";
      await loadMatches();
      showToast("Profil berhasil diperbarui!");
    } catch (err) {
      showToast(err.message);
    }
  }

  $("#pf-form")?.addEventListener("submit", (e) => { e.preventDefault(); saveProfileForm(); });
  $("#btn-save-profile-top")?.addEventListener("click", saveProfileForm);

  // ---- Avatar Crop / Zoom / Pan / Mirror Modal ----
  function drawCropTo(canvas, size, withMask) {
    const ctx = canvas.getContext("2d");
    const img = cropState.img;
    if (!ctx || !img) return;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, size, size);

    const k = size / 320;
    const rot90 = Math.abs(cropState.rotDeg % 180) === 90;
    const effW = rot90 ? img.naturalHeight : img.naturalWidth;
    const effH = rot90 ? img.naturalWidth : img.naturalHeight;
    const baseScale = Math.max(320 / effW, 320 / effH);
    const totalScale = baseScale * cropState.zoom * k;

    ctx.save();
    ctx.translate(size / 2 + cropState.panX * k, size / 2 + cropState.panY * k);
    ctx.rotate((cropState.rotDeg * Math.PI) / 180);
    ctx.scale(cropState.flipX ? -1 : 1, cropState.flipY ? -1 : 1);
    ctx.drawImage(
      img,
      (-img.naturalWidth * totalScale) / 2,
      (-img.naturalHeight * totalScale) / 2,
      img.naturalWidth * totalScale,
      img.naturalHeight * totalScale
    );
    ctx.restore();

    if (withMask) {
      const r = size * 0.44;
      ctx.save();
      ctx.fillStyle = "rgba(11, 14, 19, 0.56)";
      ctx.beginPath();
      ctx.rect(0, 0, size, size);
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function renderCropPreview() {
    const c = $("#crop-canvas");
    if (c) drawCropTo(c, 320, true);
    $("#crop-zoom").value = cropState.zoom;
    $("#crop-zoom-val").textContent = `${Number(cropState.zoom).toFixed(1)}×`;
    $("#btn-crop-flipx").classList.toggle("active", cropState.flipX);
    $("#btn-crop-flipy").classList.toggle("active", cropState.flipY);
  }

  function resetCropState() {
    cropState.zoom = 1;
    cropState.panX = 0;
    cropState.panY = 0;
    cropState.flipX = false;
    cropState.flipY = false;
    cropState.rotDeg = 0;
    renderCropPreview();
  }

  function openCropModalWithSrc(src) {
    const img = new Image();
    img.onload = () => {
      cropState.img = img;
      resetCropState();
      $("#avatar-modal-backdrop").classList.add("open");
    };
    img.onerror = () => showToast("Gagal memuat gambar.");
    img.src = src;
  }

  function closeCropModal() {
    $("#avatar-modal-backdrop").classList.remove("open");
  }

  $("#pf-avatar-input")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast("Ukuran foto sumber maksimal 8 MB.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => openCropModalWithSrc(reader.result);
    reader.readAsDataURL(file);
    e.target.value = "";
  });

  $("#btn-edit-avatar")?.addEventListener("click", () => {
    if (state.profile?.avatar_url) openCropModalWithSrc(`${state.profile.avatar_url}?t=${Date.now()}`);
  });

  $("#btn-close-avatar-modal")?.addEventListener("click", closeCropModal);
  $("#btn-cancel-avatar")?.addEventListener("click", closeCropModal);
  $("#crop-zoom")?.addEventListener("input", (e) => {
    cropState.zoom = Number(e.target.value);
    renderCropPreview();
  });
  $("#btn-crop-flipx")?.addEventListener("click", () => { cropState.flipX = !cropState.flipX; renderCropPreview(); });
  $("#btn-crop-flipy")?.addEventListener("click", () => { cropState.flipY = !cropState.flipY; renderCropPreview(); });
  $("#btn-crop-rotate")?.addEventListener("click", () => { cropState.rotDeg = (cropState.rotDeg + 90) % 360; renderCropPreview(); });
  $("#btn-crop-reset")?.addEventListener("click", resetCropState);

  // Drag / pan di canvas (mouse + touch)
  const cropCanvas = $("#crop-canvas");
  if (cropCanvas) {
    cropCanvas.addEventListener("pointerdown", (e) => {
      cropState.dragging = true;
      cropState.lastX = e.clientX;
      cropState.lastY = e.clientY;
      cropCanvas.setPointerCapture(e.pointerId);
    });
    cropCanvas.addEventListener("pointermove", (e) => {
      if (!cropState.dragging) return;
      cropState.panX += e.clientX - cropState.lastX;
      cropState.panY += e.clientY - cropState.lastY;
      cropState.lastX = e.clientX;
      cropState.lastY = e.clientY;
      renderCropPreview();
    });
    const endDrag = () => { cropState.dragging = false; };
    cropCanvas.addEventListener("pointerup", endDrag);
    cropCanvas.addEventListener("pointercancel", endDrag);
  }

  $("#btn-apply-avatar")?.addEventListener("click", () => {
    if (!cropState.img) return;
    const out = document.createElement("canvas");
    out.width = 512;
    out.height = 512;
    // Ambil area lingkaran (radius 0.44) agar hasil crop 100% sesuai pratinjau!
    const tmp = document.createElement("canvas");
    tmp.width = 512;
    tmp.height = 512;
    drawCropTo(tmp, 512, false);
    const cropR = 512 * 0.44;
    const srcStart = 512 / 2 - cropR;
    const srcSize = cropR * 2;
    out.getContext("2d").drawImage(tmp, srcStart, srcStart, srcSize, srcSize, 0, 0, 512, 512);

    out.toBlob(async (blob) => {
      if (!blob) return showToast("Gagal memproses gambar.");
      const fd = new FormData();
      fd.append("file", blob, "avatar.png");
      try {
        const res = await api("/api/profile/avatar", { method: "POST", body: fd });
        state.profile = res.profile;
        syncSidebarAvatar();
        renderProfilePreview();
        closeCropModal();
        showToast("Foto profil disimpan!");
      } catch (err) {
        showToast(err.message);
      }
    }, "image/png", 0.92);
  });

  $("#btn-remove-avatar")?.addEventListener("click", async () => {
    try {
      const res = await api("/api/profile/avatar", { method: "DELETE" });
      state.profile = res.profile;
      syncSidebarAvatar();
      renderProfilePreview();
      showToast("Foto profil dihapus.");
    } catch (err) {
      showToast(err.message);
    }
  });

  // ---------- CV Studio ----------
  function formatBytes(bytes) {
    if (!bytes) return "0 KB";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function setSelectedCvFile(file) {
    const dz = $("#cv-dropzone");
    const title = $("#cv-drop-title");
    const sub = $("#cv-drop-sub");
    if (!dz || !file) return;
    dz.classList.add("has-file");
    title.textContent = file.name;
    sub.textContent = `${formatBytes(file.size)} · Siap diekstrak`;
  }

  const cvFileInput = $("#cv-file");
  const cvDropzone = $("#cv-dropzone");
  if (cvFileInput && cvDropzone) {
    cvFileInput.addEventListener("change", () => {
      if (cvFileInput.files.length) setSelectedCvFile(cvFileInput.files[0]);
    });
    ["dragenter", "dragover"].forEach((ev) => {
      cvDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        cvDropzone.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      cvDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        cvDropzone.classList.remove("dragover");
      });
    });
    cvDropzone.addEventListener("drop", (e) => {
      const files = e.dataTransfer?.files;
      if (files && files.length) {
        cvFileInput.files = files;
        setSelectedCvFile(files[0]);
      }
    });
  }

  // Tab switch di panel kanan CV Studio
  function switchCvRightTab(which) {
    $("#cv-tab-audit")?.classList.toggle("active", which === "audit");
    $("#cv-tab-draft")?.classList.toggle("active", which === "draft");
    if ($("#cv-pane-audit")) $("#cv-pane-audit").style.display = which === "audit" ? "block" : "none";
    if ($("#cv-pane-draft")) $("#cv-pane-draft").style.display = which === "draft" ? "block" : "none";
  }
  $("#cv-tab-audit")?.addEventListener("click", () => switchCvRightTab("audit"));
  $("#cv-tab-draft")?.addEventListener("click", () => switchCvRightTab("draft"));

  function renderCvAudit(audit) {
    if (!audit) return;
    $("#cv-audit-empty").style.display = "none";
    const box = $("#cv-audit-content");
    box.style.display = "block";

    const checksHtml = (audit.checks || []).map((c) => `
      <li class="ats-check-row">
        <span>${esc(c.label)}</span>
        <span class="badge ${c.ok ? "badge-verified" : "badge-inferred"}">${c.ok ? "✓ " : "! "}${esc(c.detail)}</span>
      </li>
    `).join("");

    const tipsHtml = (audit.tips || []).length
      ? `<div class="ats-tip-box">
          <div style="font-weight:700; margin-bottom:4px; color:var(--accent);">Saran Perbaikan Prioritas</div>
          ${audit.tips.map((t) => `• ${esc(t)}`).join("<br>")}
        </div>`
      : `<div class="ats-tip-box"><strong>Mantap!</strong> Struktur dasar ATS CV Anda sudah sangat lengkap.</div>`;

    const matchesHtml = (audit.top_matches || []).map((m) => `
      <button class="ats-match-item" data-cv-job="${esc(m.job_id)}" type="button">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <strong style="font-size:13px;">${esc(m.title)}</strong>
          <span class="score-pill ${m.fit_score >= 70 ? "high" : ""}">${m.fit_score}%</span>
        </div>
        <div class="muted small">${esc(m.company)}${m.missing_requirements?.length ? ` · Gap: ${esc(m.missing_requirements.join(", "))}` : " · Semua skill inti terpenuhi"}</div>
      </button>
    `).join("");

    box.innerHTML = `
      <div class="ats-hero">
        <div>
          <div class="cv-meta-key">Skor Kesiapan ATS</div>
          <div style="font-weight:700; font-size:16px; margin-top:2px;">${esc(audit.grade)}</div>
          <div class="muted small">${audit.word_count} kata · ${(audit.extracted_skills || []).length} skill terdeteksi</div>
        </div>
        <div style="text-align:right; min-width:96px;">
          <div class="ats-score-num">${audit.ats_score}</div>
          <div class="muted small mono">/ 100</div>
        </div>
      </div>

      <div class="fit-bar-track" style="margin-bottom:14px;">
        <div class="fit-bar-fill" style="width:${audit.ats_score}%;"></div>
      </div>

      <div class="cv-meta-key" style="margin-bottom:7px;">Audit Kelengkapan</div>
      <ul class="ats-check-list">${checksHtml}</ul>

      ${tipsHtml}

      <div class="cv-meta-key" style="margin:16px 0 8px;">Kecocokan Langsung dengan Lowongan</div>
      <div style="display:flex; flex-direction:column; gap:8px;">${matchesHtml}</div>
    `;

    $$("[data-cv-job]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.selectedJobId = btn.dataset.cvJob;
        switchView("explore");
      })
    );
    switchCvRightTab("audit");
  }

  function renderCvSummary() {
    const p = state.profile;
    const badge = $("#cv-upload-badge");
    if (badge) {
      const uploaded = Boolean(state.user?.cv_uploaded);
      badge.textContent = uploaded ? "CV Terunggah ✓" : "Belum ada CV";
      badge.className = `badge ${uploaded ? "badge-verified" : ""}`;
    }
    if (!p) return;

    const locText =
      (p.preferred_cities || []).join(", ") ||
      (p.preferred_provinces || []).join(", ") ||
      (p.preferred_islands || []).join(", ") ||
      "—";
    const modesText = (p.preferred_modes || []).join(", ") || "—";
    const skillChips = (p.skills || []).length
      ? p.skills.map((sk) => `<span class="badge badge-verified">${esc(sk)}</span>`).join("")
      : `<span class="muted small">Belum ada skill — unggah CV atau ulangi kuis.</span>`;
    const certChips = (p.certificates || []).length
      ? p.certificates.map((c) => `<span class="badge">${esc(c)}</span>`).join("")
      : `<span class="muted small">Belum ada sertifikat ditambahkan.</span>`;

    $("#cv-profile-summary").innerHTML = `
      <div class="cv-meta-grid">
        <div class="cv-meta-box">
          <div class="cv-meta-key">Nama Lengkap</div>
          <div class="cv-meta-val">${esc(p.full_name || "—")}</div>
        </div>
        <div class="cv-meta-box">
          <div class="cv-meta-key">Pengalaman</div>
          <div class="cv-meta-val">${esc(p.experience_years ?? 0)} tahun</div>
        </div>
        <div class="cv-meta-box">
          <div class="cv-meta-key">Target Role</div>
          <div class="cv-meta-val">${esc(p.target_role || "—")}</div>
        </div>
        <div class="cv-meta-box">
          <div class="cv-meta-key">Pendidikan</div>
          <div class="cv-meta-val">${esc(p.education || "—")}</div>
        </div>
        <div class="cv-meta-box">
          <div class="cv-meta-key">Preferensi Wilayah</div>
          <div class="cv-meta-val">${esc(locText)} <span class="muted small" style="font-weight:500;">(${esc(modesText)})</span></div>
        </div>
        <div class="cv-meta-box">
          <div class="cv-meta-key">Ekspektasi Gaji</div>
          <div class="cv-meta-val mono" style="font-size:12px;">${rupiah(p.expected_salary_min)} – ${rupiah(p.expected_salary_max)}</div>
        </div>
      </div>

      <div style="margin-top:14px;">
        <div class="cv-meta-key" style="margin-bottom:6px;">Keahlian Terdeteksi</div>
        <div class="chip-row">${skillChips}</div>
      </div>

      <div style="margin-top:12px;">
        <div class="cv-meta-key" style="margin-bottom:6px;">Sertifikat / Pelatihan</div>
        <div class="chip-row">${certChips}</div>
      </div>
    `;
  }

  $("#btn-upload-cv").addEventListener("click", async () => {
    const inp = $("#cv-file");
    const out = $("#cv-upload-result");
    if (!inp.files.length) return showToast("Pilih atau tarik file PDF, DOCX, atau TXT terlebih dahulu.");
    const fd = new FormData();
    fd.append("file", inp.files[0]);
    out.style.display = "block";
    out.textContent = "Mengekstrak isi CV...";
    try {
      const res = await api("/api/cv/upload", { method: "POST", body: fd });
      state.profile = res.profile;
      state.user = res.user;
      out.innerHTML =
        `<strong>${esc(res.filename)}</strong> berhasil diekstrak (${res.preview_length} karakter).<br>` +
        `Skill terdeteksi: <span class="mono">${esc(res.extracted_skills.join(", ") || "belum ada kata kunci cocok")}</span>`;
      renderCvSummary();
      renderCvAudit(res.audit);
      await loadMatches();
      showToast(`Audit selesai — Skor ATS ${res.audit.ats_score}/100!`);
    } catch (err) {
      out.textContent = err.message;
      showToast(err.message);
    }
  });

  function renderAtsSheetHtml(cv) {
    const lb = cv.labels;
    const hasPhoto = Boolean(cv.include_photo && cv.avatar_url);
    const contactLine = [cv.location, ...(cv.contacts || [])].filter(Boolean).join("  ·  ");
    const certsHtml = (cv.certificates || []).length
      ? `<ul class="ats-doc-list">${cv.certificates.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`
      : `<p class="ats-doc-text" style="font-style:italic; color:#64748b;">${esc(lb.placeholder_cert)}</p>`;
    return `
      <div class="ats-doc-head ${hasPhoto ? "" : "centered"}">
        <div style="min-width:0;">
          <div class="ats-doc-name">${esc(cv.full_name)}</div>
          <div class="ats-doc-headline">${esc(cv.headline)}</div>
          ${contactLine ? `<div class="ats-doc-contacts">${esc(contactLine)}</div>` : ""}
        </div>
        ${hasPhoto ? `<img class="ats-doc-photo" src="${esc(cv.avatar_url)}?t=${Date.now()}" alt="Foto CV" />` : ""}
      </div>
      <div class="ats-doc-sec">
        <div class="ats-doc-sec-title">${esc(lb.summary)}</div>
        <p class="ats-doc-text">${esc(cv.summary)}</p>
      </div>
      <div class="ats-doc-sec">
        <div class="ats-doc-sec-title">${esc(lb.skills)}</div>
        <p class="ats-doc-text">${cv.skills.length ? esc(cv.skills.join("  •  ")) : "—"}</p>
      </div>
      <div class="ats-doc-sec">
        <div class="ats-doc-sec-title">${esc(lb.experience)}</div>
        <div style="font-size:11.5px; font-weight:700; color:#0f172a;">${esc(lb.placeholder_exp[0])}</div>
        <ul class="ats-doc-list">
          <li>${esc(lb.placeholder_exp[1])}</li>
          <li>${esc(lb.placeholder_exp[2])}</li>
        </ul>
      </div>
      <div class="ats-doc-sec">
        <div class="ats-doc-sec-title">${esc(lb.education)}</div>
        <p class="ats-doc-text" style="font-weight:600;">${esc(cv.education)}</p>
      </div>
      <div class="ats-doc-sec">
        <div class="ats-doc-sec-title">${esc(lb.certifications)}</div>
        ${certsHtml}
      </div>
      <div class="ats-doc-sec">
        <div class="ats-doc-sec-title">${esc(lb.additional)}</div>
        <ul class="ats-doc-list">
          <li>${esc(lb.work_pref)}</li>
          <li>${esc(lb.salary_label)}</li>
        </ul>
      </div>
    `;
  }

  async function generateAtsPreview() {
    try {
      const includePhoto = Boolean($("#cv-include-photo")?.checked);
      state.cvIncludePhoto = includePhoto;
      const res = await api(
        `/api/cv/draft?lang=${encodeURIComponent(state.cvLang)}&include_photo=${includePhoto}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(state.profile),
        }
      );
      $("#cv-paper-empty").style.display = "none";
      const sheet = $("#cv-ats-sheet");
      sheet.innerHTML = renderAtsSheetHtml(res.cv);
      sheet.style.display = "block";
      $("#cv-draft-output").textContent = res.draft;
      $("#btn-copy-cv").style.display = "inline-flex";
      $("#btn-download-cv").style.display = "inline-flex";
      $("#btn-export-docx").style.display = "inline-flex";
      $("#btn-print-cv").style.display = "inline-flex";
    } catch (err) {
      showToast(err.message);
    }
  }

  $$("[data-cv-lang]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.cvLang = btn.dataset.cvLang;
      $$("[data-cv-lang]").forEach((b) => b.classList.toggle("active", b.dataset.cvLang === state.cvLang));
      if ($("#cv-ats-sheet")?.style.display === "block") generateAtsPreview();
    })
  );
  $("#cv-include-photo")?.addEventListener("change", () => {
    if ($("#cv-ats-sheet")?.style.display === "block") generateAtsPreview();
  });
  $("#btn-build-cv").addEventListener("click", async () => {
    await generateAtsPreview();
    showToast(`Preview CV ATS (${state.cvLang.toUpperCase()}) siap!`);
  });
  $("#btn-print-cv")?.addEventListener("click", () => {
    const html = $("#cv-ats-sheet")?.innerHTML;
    if (!html) return;
    const win = window.open("", "_blank", "width=850,height=1000");
    if (!win) return showToast("Izinkan pop-up browser untuk mencetak / menyimpan PDF.");
    win.document.write(`<!doctype html><html><head><title>CV - ${esc(state.profile?.full_name || "ArahKarier")}</title>
      <style>
        body{font-family:Inter,system-ui,sans-serif;margin:0;padding:34px 40px;color:#0f172a;background:#fff;line-height:1.5;}
        .ats-doc-head{display:flex;align-items:center;justify-content:space-between;gap:18px;padding-bottom:14px;border-bottom:2px solid #1e3a5f;}
        .ats-doc-head.centered{flex-direction:column;text-align:center;}
        .ats-doc-name{font-size:24px;font-weight:700;color:#1e3a5f;}
        .ats-doc-headline{font-size:13px;color:#475569;margin-top:3px;}
        .ats-doc-contacts{font-size:11px;color:#64748b;margin-top:6px;}
        .ats-doc-photo{width:84px;height:84px;border-radius:8px;object-fit:cover;border:1px solid #cbd5e1;}
        .ats-doc-sec{margin-top:15px;}
        .ats-doc-sec-title{font-size:10.5px;font-weight:700;letter-spacing:0.08em;color:#1e3a5f;border-bottom:1px solid #cbd5e1;padding-bottom:3px;margin-bottom:6px;}
        .ats-doc-text,.ats-doc-list{font-size:11.5px;color:#1e293b;margin:0;}
        .ats-doc-list{padding-left:18px;margin-top:4px;}
        @media print{body{padding:18px 22px;}}
      </style></head><body>${html}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  });

  $("#btn-copy-cv").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("#cv-draft-output").textContent);
    showToast("Draf CV disalin ke clipboard!");
  });

  $("#btn-export-docx")?.addEventListener("click", async () => {
    try {
      const res = await fetch(`/api/cv/export-docx?lang=${encodeURIComponent(state.cvLang)}&include_photo=${Boolean($("#cv-include-photo")?.checked)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.profile),
      });
      if (!res.ok) throw new Error("Gagal membuat file DOCX.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = (state.profile?.full_name || "kandidat").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      a.href = url;
      a.download = `cv-${safeName}-${state.cvLang}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("File CV .DOCX berhasil diunduh!");
    } catch (err) {
      showToast(err.message);
    }
  });

  $("#btn-download-cv").addEventListener("click", () => {
    const text = $("#cv-draft-output").textContent || "";
    if (!text) return;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = (state.profile?.full_name || "kandidat").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.href = url;
    a.download = `draf-cv-${safeName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Draf CV diunduh.");
  });

  // ---------- Outreach Drawer ----------
  function closeDrawer() { $("#outreach-drawer").classList.remove("open"); $("#drawer-backdrop").classList.remove("open"); }
  $("#btn-close-drawer").addEventListener("click", closeDrawer);
  $("#drawer-backdrop").addEventListener("click", closeDrawer);

  async function openOutreachDrawer(jobId) {
    state.editingOutreachId = null;
    $("#outreach-drawer").classList.add("open"); $("#drawer-backdrop").classList.add("open");
    try {
      const [contacts, draft] = await Promise.all([
        api(`/api/jobs/${encodeURIComponent(jobId)}/contacts`),
        api("/api/outreach/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ job_id: jobId }) }),
      ]);
      state.currentDraft = draft;
      $("#drawer-company").textContent = `${draft.company} · Human-in-the-Loop`;
      $("#drawer-title").textContent = draft.job_title;
      $("#drawer-contacts").innerHTML = contacts.ordered
        .map((c) => `<li><div style="display:flex; justify-content:space-between;"><strong>${esc(c.label)}</strong><span class="badge ${c.status === "verified" ? "badge-verified" : "badge-inferred"}">${esc(c.status)}</span></div><div class="mono small">${c.value.startsWith("http") && !isDemoUrl(c.value) ? `<a href="${esc(c.value)}" target="_blank" rel="noopener noreferrer" class="contact-link-pill">${esc(prettyHost(c.value))} ↗</a>` : esc(c.value)}</div></li>`).join("");
      $("#drawer-contact-warning").textContent = contacts.warning || "";
      $("#draft-recipient").value = draft.recipient;
      const rb = $("#draft-recipient-badge"); rb.textContent = draft.recipient_status;
      rb.className = `badge ${draft.recipient_status === "verified" ? "badge-verified" : "badge-inferred"}`;
      $("#draft-subject").value = draft.subject; $("#draft-body").value = draft.body;
      $("#draft-followup").value = draft.follow_up; $("#draft-notes").value = draft.notes;
    } catch (err) { showToast(err.message); closeDrawer(); }
  }

  async function saveDraft(status) {
    if (!state.currentDraft) return;
    try {
      const payload = {
        subject: $("#draft-subject").value.trim(),
        body: $("#draft-body").value.trim(),
        follow_up: $("#draft-followup").value.trim(),
        notes: $("#draft-notes").value.trim(),
        status,
      };
      if (state.editingOutreachId) {
        await api(`/api/outreach/${state.editingOutreachId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        await api("/api/outreach", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...state.currentDraft, ...payload }),
        });
      }
      state.editingOutreachId = null;
      closeDrawer(); await loadTracker();
      showToast(status === "approved" ? "Di-approve & dicatat ke tracker!" : "Draf tersimpan.");
    } catch (err) { showToast(err.message); }
  }
  $("#btn-save-draft").addEventListener("click", () => saveDraft("drafted"));
  $("#btn-approve-draft").addEventListener("click", () => saveDraft("approved"));

  // ---------- Tracker & Prep Kit ----------
  $("#btn-refresh-tracker").addEventListener("click", loadTracker);
  $("#btn-close-prep").addEventListener("click", () => { $("#prep-panel").style.display = "none"; });
  $("#btn-regen-prep").addEventListener("click", () => { if (state.currentPrepJobId) loadPrepKit(state.currentPrepJobId); });

  $$("#tracker-stage-chips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $$("#tracker-stage-chips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.trackerStage = chip.dataset.trkStage || "";
      renderTracker();
    });
  });

  $("#tracker-search")?.addEventListener("input", (e) => {
    state.trackerSearch = e.target.value.trim().toLowerCase();
    renderTracker();
  });

  async function openExistingOutreachDrawer(item) {
    state.editingOutreachId = item.id;
    state.currentDraft = item;
    $("#outreach-drawer").classList.add("open");
    $("#drawer-backdrop").classList.add("open");
    try {
      const contacts = await api(`/api/jobs/${encodeURIComponent(item.job_id)}/contacts`);
      $("#drawer-company").textContent = `${item.company} · Edit Draf Tersimpan`;
      $("#drawer-title").textContent = item.job_title;
      $("#drawer-contacts").innerHTML = contacts.ordered
        .map((c) => `<li><div style="display:flex; justify-content:space-between;"><strong>${esc(c.label)}</strong><span class="badge ${c.status === "verified" ? "badge-verified" : "badge-inferred"}">${esc(c.status)}</span></div><div class="mono small">${c.value.startsWith("http") && !isDemoUrl(c.value) ? `<a href="${esc(c.value)}" target="_blank" rel="noopener noreferrer" class="contact-link-pill">${esc(prettyHost(c.value))} ↗</a>` : esc(c.value)}</div></li>`).join("");
      $("#drawer-contact-warning").textContent = contacts.warning || "";
    } catch {
      $("#drawer-contacts").innerHTML = "";
    }
    $("#draft-recipient").value = item.recipient;
    const rb = $("#draft-recipient-badge");
    rb.textContent = item.recipient_status;
    rb.className = `badge ${item.recipient_status === "verified" ? "badge-verified" : "badge-inferred"}`;
    $("#draft-subject").value = item.subject;
    $("#draft-body").value = item.body;
    $("#draft-followup").value = item.follow_up;
    $("#draft-notes").value = item.notes || "";
  }

  function renderTracker() {
    const all = state.outreach || [];
    $("#nav-tracker-count").textContent = all.length || "";

    // KPI counts
    $("#trk-kpi-total").textContent = all.length;
    $("#trk-kpi-ready").textContent = all.filter((x) => ["drafted", "approved"].includes(x.status)).length;
    $("#trk-kpi-sent").textContent = all.filter((x) => ["sent", "replied"].includes(x.status)).length;
    $("#trk-kpi-interview").textContent = all.filter((x) => x.status === "interview").length;

    const emptyCard = $("#tracker-empty");
    const tableWrap = $("#tracker-table-wrap");
    if (!all.length) {
      emptyCard.style.display = "flex";
      tableWrap.style.display = "none";
      return;
    }
    emptyCard.style.display = "none";
    tableWrap.style.display = "block";

    const filtered = all.filter((it) => {
      if (state.trackerStage && it.status !== state.trackerStage) return false;
      if (state.trackerSearch) {
        const hay = `${it.job_title} ${it.company} ${it.recipient} ${it.subject}`.toLowerCase();
        if (!hay.includes(state.trackerSearch)) return false;
      }
      return true;
    });

    const tbody = $("#tracker-tbody");
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted small" style="text-align:center; padding:26px;">Tidak ada item yang cocok dengan filter / pencarian ini.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map((it) => {
      const opts = STATUSES.map((s) => `<option value="${s}" ${it.status === s ? "selected" : ""}>${s}</option>`).join("");
      return `
        <tr>
          <td>
            <div style="font-weight:600;">${esc(it.job_title)}</div>
            <div class="muted small">${esc(it.company)}</div>
          </td>
          <td>
            <div class="mono small">${it.recipient.startsWith("http") && !isDemoUrl(it.recipient) ? `<a href="${esc(it.recipient)}" target="_blank" rel="noopener noreferrer" class="contact-link-pill">${esc(prettyHost(it.recipient))} ↗</a>` : esc(it.recipient)}</div>
            <div style="display:flex; gap:6px; align-items:center; margin-top:4px;">
              <span class="badge ${it.recipient_status === "verified" ? "badge-verified" : "badge-inferred"}">${esc(it.recipient_status)}</span>
              <button class="btn btn-sm btn-ghost btn-copy-rcpt" data-val="${esc(it.recipient)}" type="button" style="padding:2px 6px; font-size:11px;">Salin</button>
            </div>
          </td>
          <td><select class="status-select" data-id="${it.id}" data-job-id="${esc(it.job_id)}">${opts}</select></td>
          <td class="small">
            <div style="font-weight:500;">${esc(it.subject)}</div>
            <div class="muted">${esc(it.notes || "")}</div>
          </td>
          <td>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn btn-sm btn-edit-outreach" data-id="${it.id}" type="button">Edit</button>
              <button class="btn btn-sm btn-primary btn-open-prep" data-job-id="${esc(it.job_id)}" type="button">Prep Kit</button>
              <button class="btn btn-sm btn-ghost btn-del-outreach" data-id="${it.id}" type="button">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    $$(".btn-copy-rcpt").forEach((b) =>
      b.addEventListener("click", async () => {
        await navigator.clipboard.writeText(b.dataset.val);
        showToast("Kontak disalin ke clipboard.");
      })
    );
    $$(".btn-edit-outreach").forEach((b) =>
      b.addEventListener("click", () => {
        const item = all.find((x) => x.id === Number(b.dataset.id));
        if (item) openExistingOutreachDrawer(item);
      })
    );
    $$(".btn-del-outreach").forEach((b) =>
      b.addEventListener("click", async () => {
        if (!confirm("Hapus item outreach ini?")) return;
        await api(`/api/outreach/${b.dataset.id}`, { method: "DELETE" });
        showToast("Item outreach dihapus.");
        await loadTracker();
      })
    );
    $$(".status-select").forEach((sel) =>
      sel.addEventListener("change", async () => {
        await api(`/api/outreach/${sel.dataset.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: sel.value }),
        });
        const found = state.outreach.find((x) => x.id === Number(sel.dataset.id));
        if (found) found.status = sel.value;
        renderTracker();
        showToast(sel.value === "interview" ? "ACC! Interview Prep Kit dibuka." : `Status diubah ke ${sel.value}.`);
        if (sel.value === "interview") loadPrepKit(sel.dataset.jobId);
      })
    );
    $$(".btn-open-prep").forEach((b) =>
      b.addEventListener("click", () => loadPrepKit(b.dataset.jobId))
    );
  }

  async function loadTracker() {
    state.outreach = await api("/api/outreach");
    renderTracker();
  }

  async function loadPrepKit(jobId) {
    state.currentPrepJobId = jobId;
    const kit = await api("/api/prep-kit", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: jobId, invitation_text: $("#prep-invitation").value.trim() }),
    });
    $("#prep-title").textContent = `Interview Prep Kit — ${kit.role} (${kit.company})`;
    $("#prep-checklist").innerHTML = kit.technical_checklist
      .map((i) => `<li><label class="prep-check-label"><input type="checkbox" /><span>${esc(i)}</span></label></li>`)
      .join("");
    $("#prep-negotiation").innerHTML = kit.negotiation_points.map((i) => `<li>${esc(i)}</li>`).join("");
    $("#prep-qa").innerHTML = kit.interview_qa
      .map((q) => `<li><strong>${esc(q.q)}</strong><div class="muted" style="margin-top:4px;">${esc(q.a)}</div></li>`)
      .join("");
    $("#prep-panel").style.display = "block";
    $("#prep-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------- Admin Control Panel ----------
  $("#btn-refresh-admin").addEventListener("click", loadAdmin);

  async function loadAdmin() {
    try {
      const ov = await api("/api/admin/overview");
      $("#adm-total-users").textContent = ov.stats.total_users;
      $("#adm-active-users").textContent = ov.stats.active_users;
      $("#adm-total-outreach").textContent = ov.stats.total_outreach;
      $("#adm-interviews").textContent = ov.stats.interviews;
      $("#admin-users-tbody").innerHTML = ov.users.map((u) => {
        const isSelf = u.id === state.user.id;
        return `
          <tr>
            <td class="mono small">#${u.id}</td>
            <td><strong>${esc(u.full_name)}</strong><div class="muted small mono">${esc(u.email)}</div></td>
            <td><span class="badge ${u.role === "admin" ? "badge-verified" : ""}">${esc(u.role)}</span></td>
            <td class="small">${u.onboarding_completed ? "Onboarding ✓" : "Belum onboarding"} · ${u.cv_uploaded ? "CV ✓" : "Belum CV"}</td>
            <td><span class="badge ${u.is_active ? "badge-verified" : "badge-inferred"}">${u.is_active ? "Aktif" : "Suspend"}</span></td>
            <td>${isSelf ? `<span class="muted small">Akun Anda</span>` : `<div style="display:flex; gap:6px; flex-wrap:wrap;"><button class="btn btn-sm adm-toggle-active" data-id="${u.id}" data-next="${!u.is_active}" type="button">${u.is_active ? "Suspend" : "Aktifkan"}</button><button class="btn btn-sm adm-toggle-role" data-id="${u.id}" data-next="${u.role === "admin" ? "user" : "admin"}" type="button">${u.role === "admin" ? "Jadikan User" : "Jadikan Admin"}</button><button class="btn btn-sm btn-ghost adm-delete" data-id="${u.id}" type="button">Hapus</button></div>`}</td>
          </tr>
        `;
      }).join("");
      $$(".adm-toggle-active").forEach((b) => b.addEventListener("click", async () => {
        await api(`/api/admin/users/${b.dataset.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_active: b.dataset.next === "true" }) });
        showToast("Status akun diperbarui."); loadAdmin();
      }));
      $$(".adm-toggle-role").forEach((b) => b.addEventListener("click", async () => {
        await api(`/api/admin/users/${b.dataset.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: b.dataset.next }) });
        showToast("Role akun diperbarui."); loadAdmin();
      }));
      $$(".adm-delete").forEach((b) => b.addEventListener("click", async () => {
        if (!confirm("Hapus akun ini secara permanen?")) return;
        await api(`/api/admin/users/${b.dataset.id}`, { method: "DELETE" });
        showToast("Akun dihapus."); loadAdmin();
      }));
    } catch (err) { showToast(err.message); }
  }

  // ---- Init ----
  (async function init() {
    applyTheme(localStorage.getItem("cc-theme") || "light");
    await bootstrapSession();
  })();
})();
