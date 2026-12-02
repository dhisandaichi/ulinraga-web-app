// Bagian antarmuka bersama: panel, tutorial langkah demi langkah, kursor tangan, layar tetap menyala.
export const $ = (s) => document.querySelector(s);

/** Tampilkan satu panel (overlay HTML) dan sembunyikan panel lainnya. null = semua disembunyikan. */
export function tampilPanel(id) {
  document.querySelectorAll(".panel").forEach((p) => { p.hidden = p.id !== id; });
}
export const panelTerbuka = () => [...document.querySelectorAll(".panel, .tutorial")].some((p) => !p.hidden);

let timerPesan = null;
export function pesan(teks, detik = 3) {
  let el = $("#pesan");
  if (!el) {
    el = document.createElement("div");
    el.id = "pesan";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = teks;
  el.classList.toggle("tampil", !!teks);
  clearTimeout(timerPesan);
  if (teks && detik) timerPesan = setTimeout(() => el.classList.remove("tampil"), detik * 1000);
}

// ------------------------------------------------------------------ tutorial
/**
 * Tutorial bergeser (slide) dengan ilustrasi besar. langkah = [{ikon, judul, teks}]
 * ikon boleh emoji atau string SVG. Otomatis tampil saat pertama kali main.
 */
export class Tutorial {
  constructor(kunci, judul, langkah, saatSelesai = () => {}) {
    this.kunci = "tutorial_" + kunci;
    this.langkah = langkah;
    this.saatSelesai = saatSelesai;
    this.i = 0;
    const el = document.createElement("div");
    el.className = "tutorial";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", judul);
    el.innerHTML = `
      <div class="kartu-tutorial">
        <div class="tutorial-atas"><span class="tutorial-judul">${judul}</span>
          <button class="btn-teks" data-aksi="lewati">Lewati</button></div>
        <div class="tutorial-ikon"></div>
        <h2 class="tutorial-h"></h2>
        <p class="tutorial-p"></p>
        <div class="titik-titik"></div>
        <div class="tutorial-bawah">
          <button class="btn sekunder" data-aksi="kembali">Kembali</button>
          <button class="btn utama" data-aksi="lanjut">Lanjut</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this.el = el;
    el.addEventListener("click", (e) => {
      const a = e.target.closest("[data-aksi]")?.dataset.aksi;
      if (a === "lewati") this.tutup();
      if (a === "kembali") this.ke(this.i - 1);
      if (a === "lanjut") this.i < this.langkah.length - 1 ? this.ke(this.i + 1) : this.tutup();
    });
    addEventListener("keydown", (e) => {
      if (el.hidden) return;
      if (e.key === "ArrowRight" || e.key === "Enter") el.querySelector('[data-aksi="lanjut"]').click();
      if (e.key === "ArrowLeft") this.ke(this.i - 1);
      if (e.key === "Escape") this.tutup();
    });
    // geser jari kiri/kanan
    let x0 = null;
    el.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 60) this.ke(this.i + (dx < 0 ? 1 : -1));
      x0 = null;
    });
  }

  get sudahDilihat() { return localStorage.getItem(this.kunci) === "1"; }

  ke(i) {
    this.i = Math.max(0, Math.min(this.langkah.length - 1, i));
    const l = this.langkah[this.i];
    this.el.querySelector(".tutorial-ikon").innerHTML = l.ikon;
    this.el.querySelector(".tutorial-h").textContent = `${this.i + 1}. ${l.judul}`;
    this.el.querySelector(".tutorial-p").innerHTML = l.teks;
    this.el.querySelector(".titik-titik").innerHTML =
      this.langkah.map((_, j) => `<span class="${j === this.i ? "aktif" : ""}"></span>`).join("");
    this.el.querySelector('[data-aksi="kembali"]').disabled = this.i === 0;
    this.el.querySelector('[data-aksi="lanjut"]').textContent =
      this.i === this.langkah.length - 1 ? "Siap, ayo main!" : "Lanjut";
  }

  buka() { this.ke(0); this.el.hidden = false; this.el.querySelector('[data-aksi="lanjut"]').focus(); }

  tutup() {
    this.el.hidden = true;
    localStorage.setItem(this.kunci, "1");
    this.saatSelesai();
  }

  bukaKalauBaru() { if (!this.sudahDilihat) this.buka(); }
}

// ------------------------------------------------------------------ kursor tangan
/**
 * Memilih tombol dengan TANGAN: arahkan tangan ke tombol, tahan sekitar 1 detik.
 * Berguna saat HP/laptop diletakkan 2 meter dari pemain. Bekerja untuk semua
 * <button> yang sedang terlihat.
 */
export class KursorTangan {
  constructor(inputPose, lamaTahan = 1.1) {
    this.inp = inputPose;
    this.lama = lamaTahan;
    this.aktif = true;
    this.tahan = 0;
    this.target = null;
    this.el = document.createElement("div");
    this.el.className = "kursor-tangan";
    this.el.hidden = true;
    document.body.appendChild(this.el);
  }

  posisi() {
    const t = this.inp.titik;
    if (!t) return null;
    const kandidat = [t[19], t[20]].filter((p) => p.visibility > 0.5);
    if (!kandidat.length) return null;
    const p = kandidat.reduce((a, b) => (a.y < b.y ? a : b));     // tangan yang lebih tinggi
    // area tengah kamera dipetakan ke seluruh layar: tidak perlu menjangkau tepi
    const x = Math.min(Math.max((p.x - 0.15) / 0.7, 0), 1) * innerWidth;
    const y = Math.min(Math.max((p.y - 0.10) / 0.7, 0), 1) * innerHeight;
    return [x, y];
  }

  update(dt) {
    const pos = this.aktif && panelTerbuka() ? this.posisi() : null;
    if (!pos) {
      this.el.hidden = true;
      this.lepas();
      return;
    }
    this.el.hidden = false;
    this.el.style.transform = `translate(${pos[0]}px, ${pos[1]}px)`;
    const el = document.elementFromPoint(pos[0], pos[1]);
    const tombol = el?.closest("button:not([disabled]), label.btn, .pilihan label");
    if (tombol !== this.target) {
      this.lepas();
      this.target = tombol;
      this.tahan = 0;
      tombol?.classList.add("disorot");
    }
    if (tombol) {
      this.tahan += dt;
      if (this.tahan >= this.lama) {
        this.tahan = -0.8;           // jeda sebentar supaya tidak terpencet dua kali
        tombol.click();
      }
    }
    this.el.style.setProperty("--p", Math.max(0, this.tahan / this.lama));
  }

  lepas() {
    this.target?.classList.remove("disorot");
    this.target = null;
    this.tahan = 0;
    this.el.style.setProperty("--p", 0);
  }
}

// ------------------------------------------------------------------ layar tetap menyala saat main
let kunciLayar = null;
export async function jagaLayar(on = true) {
  try {
    if (on && "wakeLock" in navigator && !kunciLayar) {
      kunciLayar = await navigator.wakeLock.request("screen");
      kunciLayar.addEventListener("release", () => { kunciLayar = null; });
    } else if (!on && kunciLayar) {
      await kunciLayar.release();
    }
  } catch { /* tidak didukung: tidak apa-apa */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && document.body.dataset.main === "1") jagaLayar(true);
});

/** Ilustrasi sederhana (SVG) untuk tutorial: HP berdiri dan orang 2 meter di depannya. */
export const SVG_POSISI = `
<svg viewBox="0 0 260 150" aria-hidden="true">
  <rect x="14" y="58" width="34" height="62" rx="6" fill="#2b1650" stroke="#ffc428" stroke-width="4"/>
  <circle cx="31" cy="66" r="3" fill="#ffc428"/>
  <path d="M20 120 L42 120 L50 140 L12 140 Z" fill="#5b3a8f"/>
  <path d="M60 128 H190" stroke="#3ce6d2" stroke-width="3" stroke-dasharray="7 6"/>
  <text x="125" y="120" fill="#3ce6d2" font-size="16" text-anchor="middle" font-weight="bold">± 2 meter</text>
  <circle cx="220" cy="32" r="12" fill="#ff5a8c"/>
  <path d="M220 44 V92 M220 92 L206 136 M220 92 L234 136 M220 56 L196 30 M220 56 L244 30"
        stroke="#ff5a8c" stroke-width="8" stroke-linecap="round" fill="none"/>
</svg>`;

/** Siluet orang dengan pose tertentu, dari daftar garis [[x1,y1,x2,y2], ...] skala 0..100. */
export function svgOrang(garis, kepala = [50, 16], warna = "#ffc428") {
  const g = garis.map(([a, b, c, d]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`).join("");
  return `<svg viewBox="0 0 100 110" aria-hidden="true"><g stroke="${warna}" stroke-width="7"
    stroke-linecap="round">${g}</g><circle cx="${kepala[0]}" cy="${kepala[1]}" r="9" fill="${warna}"/></svg>`;
}

// ------------------------------------------------------------------ persetujuan EULA & privasi
// Tampil sekali sebelum pemain pertama kali main / menyalakan kamera. Disimpan di localStorage
// bersama nomor versinya; kalau versi EULA berubah, pemain ditanya lagi.
export const VERSI_EULA = "1.0";
const KUNCI_EULA = "persetujuan_eula";

export function statusSetuju() {
  try {
    const s = JSON.parse(localStorage.getItem(KUNCI_EULA));
    return s && s.versi === VERSI_EULA ? s : null;
  } catch { return null; }
}
export function tarikSetuju() { localStorage.removeItem(KUNCI_EULA); }

let janjiSetuju = null;
/** Resolve true kalau pemain (sudah) setuju, false kalau menolak. */
export function pastikanSetuju() {
  if (statusSetuju()) return Promise.resolve(true);
  if (janjiSetuju) return janjiSetuju;
  janjiSetuju = new Promise((selesai) => {
    const el = document.createElement("div");
    el.className = "tutorial eula";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "judulEula");
    el.innerHTML = `
      <div class="kartu-tutorial" style="text-align:left;max-height:92vh;overflow-y:auto">
        <h2 id="judulEula" class="tutorial-h" style="text-align:center">🔒 Sebelum bermain</h2>
        <p style="margin:0 0 10px">Mohon baca dan setujui <b>Perjanjian Lisensi Pengguna Akhir &amp; Pemberitahuan Privasi</b>:</p>
        <ul class="aturan" style="margin-bottom:12px">
          <li><span class="ikon-besar">📷</span><span>Kamera diproses <b>di perangkatmu</b>. Gambar <b>tidak diunggah</b>, direkam, atau disimpan.</span></li>
          <li><span class="ikon-besar">💾</span><span>Hanya skor, rekor, dan opsi yang disimpan, di browser ini saja. Bisa dihapus kapan saja.</span></li>
          <li><span class="ikon-besar">📊</span><span>Pustaka MediaPipe (Google) dapat mengirim statistik pemakaian anonim, bukan gambar.</span></li>
          <li><span class="ikon-besar">🏃</span><span>Ini aktivitas fisik ringan, bukan alat medis. Pastikan ruangan aman, berhenti bila tidak nyaman.</span></li>
        </ul>
        <p style="margin:0 0 12px"><a href="eula.html" target="_blank" rel="noopener">Baca perjanjian lengkap</a>
          · <a href="eula.html?lang=en" target="_blank" rel="noopener">English</a></p>
        <div class="pilihan" style="margin-bottom:12px">
          <label><input type="checkbox" id="cekBaca"><span>Saya sudah membaca dan <b>menyetujui</b> perjanjian ini, termasuk pemrosesan gambar kamera di perangkat (UU PDP No. 27/2022).</span></label>
          <label><input type="checkbox" id="cekUsia"><span>Saya berusia <b>18 tahun ke atas</b>, atau bermain dengan izin dan pendampingan orang tua/wali.</span></label>
        </div>
        <div class="tutorial-bawah">
          <button class="btn sekunder" data-aksi="tolak">Tolak</button>
          <button class="btn utama" data-aksi="setuju" disabled>Setuju &amp; main</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const btn = el.querySelector('[data-aksi="setuju"]');
    const cek = () => { btn.disabled = !(el.querySelector("#cekBaca").checked && el.querySelector("#cekUsia").checked); };
    el.querySelectorAll("input").forEach((i) => i.addEventListener("change", cek));
    el.addEventListener("click", (e) => {
      const a = e.target.closest("[data-aksi]")?.dataset.aksi;
      if (!a || (a === "setuju" && btn.disabled)) return;
      if (a === "setuju") localStorage.setItem(KUNCI_EULA, JSON.stringify({ versi: VERSI_EULA, waktu: new Date().toISOString() }));
      else pesan("Kamu perlu menyetujui perjanjian untuk bermain. Bisa dibaca dulu di tautan 'Baca perjanjian lengkap'.", 5);
      el.remove();
      janjiSetuju = null;
      selesai(a === "setuju");
    });
    el.querySelector("#cekBaca").focus();
  });
  return janjiSetuju;
}
