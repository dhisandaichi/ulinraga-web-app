// Joged Ceria versi web (port dari 11_joged_ceria.py).
// Kartu pose melaju di panggung; tiru posenya tepat saat kartu masuk kotak putih.
import { InputPose, kanvasResponsif, loop, tulis, rgb, acak, unduhPNG, layarPenuh, gambarKerangka as gambarKerangkaKamera } from "./kamera.js";
import { $, tampilPanel, panelTerbuka, pesan, pastikanSetuju, Tutorial, KursorTangan, jagaLayar, SVG_POSISI } from "./ui.js";
import { nada, gabung, keBuffer, mainkan, audio, setSuara, rng, RATE } from "./suara.js";
import { POSE, LEVEL, GARIS_GAMBAR, GARIS_BADAN, tubuhDariLandmark, nilaiKemiripan, nilaiKeLabel,
         bintangDariSkor, campur, kerangkaDemo } from "./joged_pose.js";

const TOLERANSI = { Santai: 70, Normal: 50, Pro: 35 };
const KUNING = [255, 196, 40], PINK = [255, 90, 140], TOSKA = [60, 230, 210], MAGENTA = [200, 60, 160], PUTIH = [255, 255, 255];
const WARNA_NILAI = { SEMPURNA: [255, 220, 60], BAGUS: [80, 240, 160], LUMAYAN: [110, 180, 255], MELESET: [255, 90, 95] };
const KUNCI_SIMPAN = "simpan_joged";

const kanvas = $("#kanvas");
let latar = null;
const { ctx, mouse, uk } = kanvasResponsif(kanvas, () => { latar = null; });
const inp = new InputPose();
const kursor = new KursorTangan(inp);

// ================================================================== simpan / muat (localStorage)
const simpananAwal = () => ({ versi: 1, levelTerbuka: 1, rekor: {}, totalPose: 0, totalDetik: 0,
  opsi: { musik: true, kesulitan: "Normal", kameraKecil: true, input: "Kamera" } });
function muat() {
  const d = simpananAwal();
  try {
    const isi = JSON.parse(localStorage.getItem(KUNCI_SIMPAN));
    if (isi) { Object.assign(d, isi, { opsi: { ...d.opsi, ...isi.opsi } }); d.adaFile = true; }
  } catch { /* rusak: mulai dari awal */ }
  return d;
}
function simpan() {
  const { adaFile, ...salinan } = data;
  localStorage.setItem(KUNCI_SIMPAN, JSON.stringify(salinan));
  data.adaFile = true;
}
let data = muat();

// ================================================================== audio buatan sendiri
const cacheMusik = {};
function buatMusik(level, seed = 10) {
  if (cacheMusik[level.nama]) return cacheMusik[level.nama];
  const r = rng(seed + level.bpm);
  const n = Math.floor(RATE * (level.durasi + 1));
  const lagu = new Float32Array(n);
  const k = level.detikKetukan;
  const skala = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3];   // pentatonik
  const akor = [0, 3, 4, 2];
  const taruh = (b, detik, kali = 1) => {
    const i = Math.floor(detik * RATE);
    for (let j = 0; j < b.length && i + j < n; j++) lagu[i + j] += b[j] * kali;
  };
  const kick = new Float32Array(Math.floor(RATE * 0.25));
  for (let i = 0; i < kick.length; i++) {
    const t = i / RATE;
    kick[i] = Math.sin(2 * Math.PI * (45 + 90 * Math.exp(-25 * t)) * t) * Math.exp(-9 * t) * 0.8;
  }
  const hat = new Float32Array(Math.floor(RATE * 0.05));
  let sebelum = 0;
  for (let i = 0; i < hat.length; i++) {           // derau -> diff: buang frekuensi rendah, bunyi "tss"
    const v = r.normal() * Math.exp(-60 * i / RATE) * 0.12;
    hat[i] = v - sebelum; sebelum = v;
  }
  const jumlahKetukan = Math.floor(level.durasi / k);
  for (let b = 0; b < jumlahKetukan; b++) {
    const d = b * k;
    if (b < 4) { taruh(nada(b === 0 ? 1200 : 900, 0.08, 0.35, [1], 30), d); continue; }   // hitungan masuk
    taruh(kick, d);
    taruh(hat, d + k / 2);
    if (b % 2 === 1) taruh(hat, d, 1.6);
    const dasar = skala[akor[Math.floor(b / 4) % 4]] / 2;
    taruh(nada(dasar / 2, k * 0.9, 0.35, [1, 0.5], 3), d);
    if (b % 2 === 0 || r() < 0.4) {
      const frek = skala[(akor[Math.floor(b / 4) % 4] + r.int(0, 4)) % skala.length] * 2;
      taruh(nada(frek, k * 1.2, 0.16, [1, 0.6, 0.3, 0.1], 4), d + (r() < 0.3 ? k / 2 : 0));
    }
  }
  for (let i = 0; i < n; i++) lagu[i] *= 0.6;
  return (cacheMusik[level.nama] = keBuffer(lagu));
}

let efek = {};
function siapkanSuara() {
  if (efek.klik) return;
  audio();
  efek = {
    pilih: keBuffer(gabung(nada(660, 0.07), nada(990, 0.12))),
    SEMPURNA: keBuffer(gabung(nada(784, 0.06), nada(1046, 0.06), nada(1568, 0.2))),
    BAGUS: keBuffer(gabung(nada(659, 0.06, 0.28), nada(988, 0.15, 0.28))),
    LUMAYAN: keBuffer(nada(523, 0.15, 0.25)),
    MELESET: keBuffer(nada(140, 0.25, 0.35, [1, 0.5, 0.3], 8)),
    bintang: keBuffer(gabung(nada(1046, 0.08), nada(1318, 0.08), nada(2093, 0.3, 0.25))),
  };
}
const bunyi = (n) => mainkan(efek[n]);

// ================================================================== geometri panggung (potret / lanskap)
function geo() {
  const { W, H, potret } = uk;
  if (potret) {
    return { VP: [W / 2, H * 0.40], CAK: H * 0.46, LANTAI: H * 0.84, POS: [W / 2, H * 0.66],
             SK: Math.min(400, H * 0.28), lajur: "2d", kotak: [W * 0.25, 360], ukKotak: 190 };
  }
  const s = W / 1280;
  return { VP: [W / 2, 250], CAK: 330, LANTAI: 655, POS: [W * 0.367, 470], SK: 420, lajur: "3d", lajurX: 2.2 * s,
           kotak: null, ukKotak: 250 };
}
function proyeksi(G, x, z) { return [G.VP[0] + x * 200 / z, G.CAK + (G.LANTAI - G.CAK) / z]; }

function buatLatar(G) {
  const c = document.createElement("canvas");
  c.width = uk.W; c.height = uk.H;
  const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, uk.H);
  gr.addColorStop(0, "rgb(22,12,48)"); gr.addColorStop(1, "rgb(120,40,120)");
  g.fillStyle = gr; g.fillRect(0, 0, uk.W, uk.H);
  const r = rng(7);
  g.fillStyle = "#fff";
  for (let i = 0; i < 160; i++) g.fillRect(r() * uk.W, r() * G.CAK, r() < 0.2 ? 2 : 1, r() < 0.2 ? 2 : 1);
  const r2 = rng(4);
  let x = 0;
  while (x < uk.W) {                                // siluet atap dan menara sederhana (generik)
    const w = r2.int(40, 110), h = r2.int(30, 90);
    g.fillStyle = "rgb(35,18,60)";
    g.fillRect(x, G.CAK - h, w, h);
    if (r2() < 0.3) { g.beginPath(); g.moveTo(x, G.CAK - h); g.lineTo(x + w / 2, G.CAK - h - 30); g.lineTo(x + w, G.CAK - h); g.fill(); }
    g.fillStyle = "rgb(255,200,90)";
    for (let wx = x + 8; wx < x + w - 8; wx += 18) for (let wy = G.CAK - h + 10; wy < G.CAK - 10; wy += 20) if (r2() < 0.3) g.fillRect(wx, wy, 6, 8);
    x += w + r2.int(0, 20);
  }
  g.fillStyle = "rgb(45,22,75)";
  g.fillRect(G.VP[0] - 10, G.CAK - 150, 20, 150);
  g.beginPath(); g.moveTo(G.VP[0] - 16, G.CAK - 150); g.lineTo(G.VP[0], G.CAK - 200); g.lineTo(G.VP[0] + 16, G.CAK - 150); g.fill();
  return c;
}

function gambarPanggung(G, waktu, fase, warna) {
  const { W, H } = uk;
  if (!latar) latar = buatLatar(G);
  ctx.drawImage(latar, 0, 0, W, H);
  ctx.fillStyle = "rgb(30,14,55)";
  ctx.fillRect(0, G.CAK, W, H - G.CAK);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgb(90,50,150)";
  for (let i = -12; i <= 12; i++) {                 // garis menuju titik hilang
    ctx.beginPath(); ctx.moveTo(G.VP[0] + i * 140 / 12, G.CAK); ctx.lineTo(G.VP[0] + i * 140 * (W / 1280 + 0.2), H); ctx.stroke();
  }
  const geser = (waktu * 1.2) % 1;                  // garis melintang mendekat: ilusi maju
  for (let j = 0; j < 14; j++) {
    const z = 8 - (j + geser) * 0.5;
    if (z <= 0.55) continue;
    const y = G.CAK + (G.LANTAI - G.CAK) / z;
    if (y < H) {
      const t = Math.floor(60 + 120 * (1 - Math.min(z, 8) / 8));
      ctx.strokeStyle = `rgb(${t},40,${t + 40})`;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  }
  // lampu sorot bergoyang
  [[W * 0.16, warna], [W * 0.5, MAGENTA], [W * 0.84, TOSKA]].forEach(([x0, w], i) => {
    const ayun = Math.sin(waktu * 0.8 + i * 2) * 220 * (W / 1280);
    ctx.fillStyle = rgb(w, (35 + 30 * (1 - fase)) / 255);
    ctx.beginPath(); ctx.moveTo(x0 - 18, -10); ctx.lineTo(x0 + 18, -10);
    ctx.lineTo(x0 + ayun + 160, G.LANTAI); ctx.lineTo(x0 + ayun - 160, G.LANTAI); ctx.fill();
  });
  const r = 170 + 30 * (1 - fase);                  // lingkaran lantai berdenyut tiap ketukan
  ctx.strokeStyle = rgb(warna, (60 + 80 * (1 - fase)) / 255);
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.ellipse(G.POS[0], G.LANTAI, r, r * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
}

const gelapkan = (c, f) => c.map((v) => Math.floor(v * f));
const terangkan = (c) => c.map((v) => Math.min(255, Math.floor(v * 0.5 + 140)));

/** Tubuh kartun "neon": cahaya, garis tepi gelap, warna utama, kilau, kepala berikat kepala. */
function gambarTubuh(k, warna, tebal, pusat, skala, { cahaya = true, alpha = 1 } = {}) {
  const P = (n) => [pusat[0] + k[n][0] * skala, pusat[1] + k[n][1] * skala];
  const garis = (a, b, w, c) => {
    const pa = P(a), pb = P(b);
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
  };
  const [kx, ky] = P("kepala");
  if (cahaya) {
    for (const [a, b] of GARIS_GAMBAR) garis(a, b, tebal * 3, rgb(warna, 0.2));
    ctx.fillStyle = rgb(warna, 0.2);
    ctx.beginPath(); ctx.arc(kx, ky, 0.085 * skala + tebal, 0, Math.PI * 2); ctx.fill();
  }
  if (alpha < 1) {                                  // bayangan target: datar transparan
    for (const [a, b] of GARIS_GAMBAR) garis(a, b, tebal, rgb(warna, alpha));
    ctx.fillStyle = rgb(warna, alpha);
    ctx.beginPath(); ctx.arc(kx, ky, 0.075 * skala, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const gelap = rgb(gelapkan(warna, 0.35)), utama = rgb(warna), terang = rgb(terangkan(warna));
  const badan = ["bahu_ki", "bahu_ka", "pinggul_ka", "pinggul_ki"].map(P);
  ctx.fillStyle = rgb(gelapkan(warna, 0.75));
  ctx.strokeStyle = gelap; ctx.lineWidth = 4; ctx.lineJoin = "round";
  ctx.beginPath(); badan.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.stroke();
  const tulang = GARIS_GAMBAR.filter((g) => !GARIS_BADAN.includes(g));
  for (const [a, b] of tulang) garis(a, b, tebal + 8, gelap);
  for (const [a, b] of tulang) garis(a, b, tebal, utama);
  ctx.save(); ctx.translate(-tebal / 4, -tebal / 4);
  for (const [a, b] of tulang) garis(a, b, Math.max(2, tebal / 4), terang);
  ctx.restore();
  const r = 0.075 * skala;
  ctx.fillStyle = gelap; ctx.beginPath(); ctx.arc(kx, ky, r + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = utama; ctx.beginPath(); ctx.arc(kx, ky, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = terang; ctx.beginPath(); ctx.arc(kx - r / 3, ky - r / 3, Math.max(3, r / 3), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = rgb(KUNING); ctx.beginPath(); ctx.roundRect(kx - r, ky - r * 0.75, 2 * r, r * 0.3, 4); ctx.fill();   // ikat kepala
  ctx.fillStyle = gelap;
  for (const dx of [-r / 3, r / 3]) { ctx.beginPath(); ctx.arc(kx + dx, ky + r / 6, Math.max(2, r / 7), 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = gelap; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(kx, ky + r / 3, r / 3, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
}

function gambarKartuPose(pose, cx, cy, ukuran, warna, alpha = 1, label = true) {
  const w = ukuran * 0.8, h = ukuran;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx - w / 2, cy - h / 2);
  ctx.fillStyle = "rgba(25,12,50,0.9)";
  ctx.strokeStyle = rgb(warna); ctx.lineWidth = Math.max(2, w / 40);
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, Math.max(4, w / 8)); ctx.fill(); ctx.stroke();
  const s = h * 0.62, pc = [w / 2, h * 0.5];
  ctx.strokeStyle = rgb(warna); ctx.lineWidth = Math.max(2, w / 22); ctx.lineCap = "round";
  for (const [a, b] of GARIS_GAMBAR) {
    ctx.beginPath();
    ctx.moveTo(pc[0] + pose.titik[a][0] * s, pc[1] + pose.titik[a][1] * s);
    ctx.lineTo(pc[0] + pose.titik[b][0] * s, pc[1] + pose.titik[b][1] * s);
    ctx.stroke();
  }
  ctx.fillStyle = rgb(warna);
  ctx.beginPath(); ctx.arc(pc[0] + pose.titik.kepala[0] * s, pc[1] + pose.titik.kepala[1] * s, Math.max(3, s * 0.075), 0, Math.PI * 2); ctx.fill();
  if (label && ukuran > 90) {
    const f = Math.min(24, (w - 8) / pose.nama.length * 1.8);
    tulis(ctx, pose.nama, w / 2, h - f * 0.8, f, "#fff", "center", null);
  }
  ctx.restore();
}

function gambarBintang(x, y, r, warna) {
  const jalur = (dx, dy) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 === 0 ? r : r * 0.45;
      ctx.lineTo(x + dx + Math.cos(a) * rr, y + dy + Math.sin(a) * rr);
    }
    ctx.closePath();
  };
  ctx.fillStyle = "rgb(40,15,60)"; jalur(3, 4); ctx.fill();
  ctx.fillStyle = rgb(warna); jalur(0, 0); ctx.fill();
}

// ================================================================== tutorial (Cara Main)
function svgKartu(nama, warna = "#ffc428") {
  const k = POSE[nama].titik, s = 120, cx = 60, cy = 75;
  const g = GARIS_GAMBAR.map(([a, b]) =>
    `<line x1="${cx + k[a][0] * s}" y1="${cy + k[a][1] * s}" x2="${cx + k[b][0] * s}" y2="${cy + k[b][1] * s}"/>`).join("");
  return `<svg viewBox="0 0 120 140" aria-hidden="true"><rect x="3" y="3" width="114" height="134" rx="14" fill="#1d0f38" stroke="${warna}" stroke-width="4"/>
    <g stroke="${warna}" stroke-width="6" stroke-linecap="round">${g}</g>
    <circle cx="${cx + k.kepala[0] * s}" cy="${cy + k.kepala[1] * s}" r="9" fill="${warna}"/></svg>`;
}
const tutorial = new Tutorial("joged", "Cara Main · Joged Ceria", [
  { ikon: SVG_POSISI, judul: "Atur posisi",
    teks: "Sandarkan HP/laptop dan mundur 2–3 meter. Level 1–2: cukup <b>kepala sampai pinggul</b> terlihat (bisa sambil duduk). Level 3: seluruh badan." },
  { ikon: svgKartu("Huruf T"), judul: "Kartu pose datang",
    teks: "Kartu pose melaju di panggung menuju <b>kotak putih</b>. Bayangan kuning di belakang penarimu menunjukkan pose berikutnya." },
  { ikon: svgKartu("Kaktus", "#3ce6d2"), judul: "Tiru tepat di ketukan",
    teks: "Saat kartu masuk kotak, <b>tiru posenya</b> seperti bercermin. Penari di layar mengikuti badanmu dan berubah hijau kalau sudah cocok." },
  { ikon: "🏆", judul: "Nilai & combo",
    teks: "<b style='color:#ffdc3c'>SEMPURNA 300</b> · <b style='color:#50f0a0'>BAGUS 200</b> · <b style='color:#6eb4ff'>LUMAYAN 100</b> · <b style='color:#ff5a5f'>MELESET 0</b>, ditambah bonus combo." },
  { ikon: "⭐", judul: "Bintang membuka level",
    teks: "Dapat minimal <b>1 bintang</b> untuk membuka level berikutnya. Rekor tersimpan otomatis di perangkat ini." },
  { ikon: "🖐️", judul: "Menu tanpa menyentuh",
    teks: "Saat kamera aktif, <b>arahkan tangan ke tombol dan tahan 1 detik</b>. Terlalu sulit? Buka <b>Opsi → Kesulitan: Santai</b>." },
]);

// ================================================================== alur game
let adegan = "menu";          // menu | persiapan | main | hasil
let waktu = 0;
let lv = null, lvI = 0, tLagu = 0, sumberMusik = null, awalAudio = 0;
let skor = 0, combo = 0, comboMaks = 0, hitung = {}, terbaik = [], sudah = [], kemiripanKini = 0, jendela = 0.3;
let kerangka = null, kakiTerlihat = false, jeda = false, siapLama = 0, sumberVideo;
let partikel = [], melayang = [];

const pakaiDemo = () => data.opsi.input !== "Kamera" || !!inp.gagal;

function isiMenuJudul() {
  const lvT = Math.min(data.levelTerbuka, LEVEL.length);
  const b = $("#btnLanjutkan");
  b.disabled = !data.adaFile;
  b.textContent = data.adaFile ? `⏩ Lanjutkan · level ${lvT}` : "⏩ Lanjutkan (belum ada simpanan)";
  $("#totalJoged").textContent = data.totalPose ? `Total joged: ${data.totalPose} pose · ${Math.floor(data.totalDetik / 60)} menit` : "";
}
function isiMenuLevel() {
  $("#daftarLevel").innerHTML = LEVEL.map((l, i) => {
    const terbuka = i < data.levelTerbuka, rek = data.rekor[i];
    const b = rek?.bintang || 0;
    const sub = terbuka ? (rek ? `rekor skor ${rek.skor}` : `belum dimainkan · ${l.sub}`) : "🔒 dapatkan 1 bintang di level sebelumnya";
    return `<button class="btn lvl" data-level="${i}" ${terbuka ? "" : "disabled"}
      style="background:${rgb(l.warna)};box-shadow:0 6px 0 ${rgb(gelapkan(l.warna, 0.6))},0 10px 20px #0006">
      <span>${i + 1}. ${l.nama}</span><small>${sub}</small><span class="bintang">${"★".repeat(b)}${"☆".repeat(3 - b)}</span></button>`;
  }).join("");
}
function isiOpsi() {
  const o = data.opsi;
  $("#optMusik").checked = o.musik;
  $("#optKesulitan").value = o.kesulitan;
  $("#optInput").value = o.input;
  $("#optKameraKecil").checked = o.kameraKecil;
}
function ke(panel) {
  siapkanSuara(); bunyi("pilih");
  if (panel === "pJudul") isiMenuJudul();
  if (panel === "pLevel") isiMenuLevel();
  if (panel === "pOpsi") isiOpsi();
  adegan = "menu";
  tampilPanel(panel);
}

async function mulaiLevel(i) {
  if (!(await pastikanSetuju())) return;
  siapkanSuara(); bunyi("pilih");
  hentikanMusik();
  lvI = i; lv = LEVEL[i];
  if (!pakaiDemo() && !inp.siap) {
    try {
      await inp.mulai(sumberVideo, (t) => { $("#status").textContent = t; pesan(t, 0); });
      pesan("");
    } catch {
      pesan(`${inp.gagal || "Kamera gagal dibuka"}: memakai penari demo. Ubah di Opsi.`, 5);
    }
  }
  tampilPanel(null);
  $("#btnJeda").hidden = false;
  document.body.dataset.main = "1";
  jagaLayar(true);
  if (pakaiDemo()) mulaiLagu();
  else { adegan = "persiapan"; siapLama = 0; tutorial.bukaKalauBaru(); }
}

function mulaiLagu() {
  adegan = "main"; jeda = false;
  tLagu = 0; skor = combo = comboMaks = 0;
  hitung = Object.fromEntries(Object.keys(WARNA_NILAI).map((k) => [k, 0]));
  terbaik = lv.urutan.map(() => 0); sudah = lv.urutan.map(() => false);
  kemiripanKini = 0; melayang = [];
  jendela = Math.max(0.3, lv.detikKetukan * 0.55);
  const a = audio();
  if (data.opsi.musik && a) {
    sumberMusik = mainkan(buatMusik(lv));
    awalAudio = a.currentTime;
  }
}

function hentikanMusik() {
  try { sumberMusik?.stop(); } catch { /* sudah berhenti */ }
  sumberMusik = null;
  const a = audio();
  if (a && a.state === "suspended") a.resume();
}

function setJeda(j) {
  if (adegan !== "main" && adegan !== "persiapan") return;
  jeda = j;
  const a = audio();
  if (a && sumberMusik) (j ? a.suspend() : a.resume());
  tampilPanel(j ? "pJeda" : null);
}

function keMenu() {
  hentikanMusik();
  jeda = false;
  $("#btnJeda").hidden = true;
  document.body.dataset.main = "0";
  jagaLayar(false);
  isiMenuJudul();
tampilPanel("pJudul");
}

function updateMain(dt) {
  const a = audio();
  tLagu = sumberMusik && a ? a.currentTime - awalAudio : tLagu + dt;   // ikut jam audio: pas dengan ketukan
  const t = tLagu;
  if (pakaiDemo()) { kerangka = kerangkaDemo(lv, t, 0.88); kakiTerlihat = true; }
  const tol = TOLERANSI[data.opsi.kesulitan];
  kemiripanKini = 0;
  for (let j = 0; j < lv.jadwal.length; j++) {
    if (sudah[j]) continue;
    const tPose = lv.jadwal[j], pose = POSE[lv.urutan[j]];
    if (kerangka && Math.abs(t - tPose) <= jendela) {
      const m = nilaiKemiripan(kerangka, pose, kakiTerlihat, tol);
      terbaik[j] = Math.max(terbaik[j], m);
      kemiripanKini = m;
    }
    if (t > tPose + jendela) {                    // jendela habis: beri nilai
      sudah[j] = true;
      let [label, poin] = nilaiKeLabel(terbaik[j]);
      hitung[label]++;
      if (poin) { combo++; comboMaks = Math.max(comboMaks, combo); poin += Math.min(combo, 10) * 10; }
      else combo = 0;
      skor += poin;
      bunyi(label);
      if (poin) navigator.vibrate?.(label === "SEMPURNA" ? [20, 30, 20] : 15);
      melayang.push({ label, umur: 1 });
      if (label === "SEMPURNA" || label === "BAGUS") {
        const [x, y] = posisiKotak(geo());
        for (let i = 0; i < (label === "SEMPURNA" ? 40 : 20); i++) partikel.push(partikelBaru(x, y, WARNA_NILAI[label]));
      }
    }
    if (tPose > t + jendela) {
      if (kemiripanKini === 0 && kerangka && tPose - t < 1.5) kemiripanKini = nilaiKemiripan(kerangka, pose, kakiTerlihat, tol);
      break;
    }
  }
  if (t >= lv.durasi) selesaiLevel();
}

function selesaiLevel() {
  const bintang = bintangDariSkor(skor, lv);
  const rek = data.rekor[lvI] || { skor: 0, bintang: 0 };
  const rekorBaru = skor > rek.skor;
  data.rekor[lvI] = { skor: Math.max(skor, rek.skor), bintang: Math.max(bintang, rek.bintang) };
  if (bintang >= 1 && lvI + 2 > data.levelTerbuka) data.levelTerbuka = Math.min(LEVEL.length, lvI + 2);
  data.totalPose += lv.jumlahPose;
  data.totalDetik += lv.durasi;
  simpan();
  adegan = "hasil";
  sumberMusik = null;
  $("#btnJeda").hidden = true;
  document.body.dataset.main = "0";
  jagaLayar(false);
  $("#hLevel").textContent = lv.nama;
  $("#hSkor").textContent = skor;
  $("#hRekor").hidden = !rekorBaru;
  $("#hPenilaian").innerHTML = Object.entries(hitung).map(([k, v]) =>
    `<div style="color:${rgb(WARNA_NILAI[k])}"><span>${k}</span><span>${v}</span></div>`).join("") +
    `<div style="grid-column:1/-1"><span>combo terbaik</span><span>${comboMaks}</span></div>`;
  const ada = lvI + 1 < LEVEL.length && lvI + 1 < data.levelTerbuka;
  $("#btnBerikut").disabled = !ada;
  $("#btnBerikut").textContent = ada ? "⏭ Level berikutnya" : lvI + 1 < LEVEL.length ? "🔒 Butuh 1 bintang" : "🏆 Semua level selesai";
  const bs = [...$("#hBintang").children];
  bs.forEach((b) => b.classList.remove("nyala"));
  tampilPanel("pHasil");
  for (let s = 0; s < bintang; s++) {
    setTimeout(() => {
      bs[s].classList.add("nyala"); bunyi("bintang");
      for (let i = 0; i < 30; i++) partikel.push(partikelBaru(uk.W / 2 + (s - 1) * 120, uk.H * 0.25, KUNING));
    }, 500 + s * 450);
  }
}

function partikelBaru(x, y, warna) {
  const a = acak(0, Math.PI * 2), v = acak(150, 520);
  return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 150, warna, umur: acak(0.6, 1.2), uk: 5 + Math.random() * 5 };
}

function posisiKotak(G) {
  if (G.lajur === "2d") return G.kotak;
  const [x, y] = proyeksi(G, G.lajurX, 1);
  return [x, y - 131];
}

// ================================================================== gambar tiap adegan
function gambarMenu(G) {
  const fase = (waktu * 1.6) % 1;
  gambarPanggung(G, waktu, fase, KUNING);
  const nama = Object.keys(POSE);
  const n1 = nama[Math.floor(waktu / 1.5) % nama.length], n2 = nama[Math.floor(waktu / 1.5 + 1) % nama.length];
  let u = Math.min(1, ((waktu / 1.5) % 1) * 2.5);
  u = u * u * (3 - 2 * u);
  const pos = uk.potret ? [uk.W / 2, uk.H * 0.32] : [uk.W * 0.28, uk.H * 0.62];
  gambarTubuh(campur(POSE[n1].titik, POSE[n2].titik, u), PINK, 16, pos, uk.potret ? 340 : 380);
}

function gambarPersiapan(G) {
  const { W, H } = uk;
  gambarPanggung(G, waktu, (waktu * 1.6) % 1, lv.warna);
  const pw = Math.min(W - 60, 560), ph = pw * 0.75, px = (W - pw) / 2, py = uk.potret ? 170 : 120;
  ctx.fillStyle = "#000"; ctx.fillRect(px, py, pw, ph);
  inp.gambarFrame(ctx, px, py, pw, ph);
  gambarKerangkaKamera(ctx, inp, inp.titik, px, py, pw, ph, rgb(TOSKA), rgb(KUNING), 4);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.strokeRect(px, py, pw, ph);
  const butuhKaki = LEVEL[lvI].urutan.some((n) => POSE[n].pakaiKaki);
  const t = inp.titik, v = (i) => t && t[i].visibility > 0.5;
  const cek = [["Kepala", v(0)], ["Bahu", v(11) && v(12)], ["Pinggul", v(23) && v(24)]];
  if (butuhKaki) cek.push(["Lutut", v(25) && v(26)]);
  const ok = cek.every((c) => c[1]);
  const y0 = py + ph + 50;
  tulis(ctx, lv.nama, W / 2, uk.potret ? 110 : 60, 46, rgb(KUNING));
  tulis(ctx, cek.map(([n, b]) => `${b ? "✅" : "⬜"} ${n}`).join("   "), W / 2, y0, 30);
  tulis(ctx, ok ? "Bagus! Tahan posisi..." : butuhKaki ? "Mundur sampai lutut terlihat" : "Mundur sampai pinggul terlihat",
        W / 2, y0 + 50, 36, ok ? rgb([120, 255, 150]) : rgb(PINK));
  ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 14;
  ctx.beginPath(); ctx.arc(W / 2, y0 + 140, 46, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = rgb([120, 255, 150]);
  ctx.beginPath(); ctx.arc(W / 2, y0 + 140, 46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, siapLama / 1.5)); ctx.stroke();
  tulis(ctx, "atau ketuk layar untuk langsung mulai", W / 2, y0 + 225, 26, "#d8c8f0");
  return ok;
}

function gambarMain(G) {
  const { W, H } = uk;
  const t = tLagu, fase = ((t / lv.detikKetukan) % 1 + 1) % 1;
  gambarPanggung(G, t, fase, lv.warna);
  let sasaran = null;
  for (let j = 0; j < lv.jadwal.length; j++) {
    if (!sudah[j] && lv.jadwal[j] - t < lv.detikKetukan * 1.5) { sasaran = POSE[lv.urutan[j]]; break; }
  }
  if (sasaran) gambarTubuh(sasaran.titik, KUNING, 30, G.POS, G.SK, { cahaya: false, alpha: 0.27 });
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(G.POS[0], G.LANTAI, 120, 18, 0, 0, Math.PI * 2); ctx.fill();
  if (kerangka) gambarTubuh(kerangka, kemiripanKini < 0.7 ? TOSKA : [120, 255, 150], 16, G.POS, G.SK);
  else tulis(ctx, "Badan belum terlihat: mundur sedikit", G.POS[0], G.POS[1] - 90, 34, rgb(PINK));

  // ---- jalur kartu
  const TERDEPAN = lv.detikKetukan * 5;
  const kartu = [];
  lv.jadwal.forEach((tPose, j) => {
    const sisa = tPose - t;
    if (sisa > -0.35 && sisa < TERDEPAN) kartu.push({ j, sisa, nama: lv.urutan[j] });
  });
  const warnaKartu = (j) => (sudah[j] ? WARNA_NILAI[nilaiKeLabel(terbaik[j])[0]] : lv.warna);
  const alphaKartu = (s) => (s >= 0 ? 1 : Math.max(0, 1 + s / 0.35));
  let kotakTengah;
  if (G.lajur === "3d") {
    const [kx, ky] = proyeksi(G, G.lajurX, 1);
    for (const dx of [-0.6, 0.6]) {
      const jauh = proyeksi(G, G.lajurX + dx, 8), dekat = proyeksi(G, G.lajurX + dx, 1.3);
      ctx.strokeStyle = rgb(lv.warna); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(...jauh); ctx.lineTo(dekat[0], dekat[1] + 10); ctx.stroke();
    }
    const tb = 16 * (1 - fase);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.roundRect(kx - 105 - tb / 2, ky + 10 - 262 - tb / 2, 210 + tb, 262 + tb, 26); ctx.stroke();
    kotakTengah = [kx, ky - 121];
    kartu.sort((a, b) => b.sisa - a.sisa);
    for (const { j, sisa, nama } of kartu) {
      const z = 1 + Math.max(sisa, 0) / TERDEPAN * 4;
      const [x, y] = proyeksi(G, G.lajurX, z);
      let ukuran = 250 / z;
      if (sisa < 0) ukuran *= 1 + -sisa * 1.5;
      gambarKartuPose(POSE[nama], x, y - ukuran / 2, ukuran, warnaKartu(j), alphaKartu(sisa));
    }
  } else {                                           // potret: lajur mendatar, kartu datang dari kanan
    const [kx, ky] = G.kotak, U = G.ukKotak;
    ctx.fillStyle = "rgba(22,12,48,0.55)"; ctx.fillRect(0, ky - U * 0.62, W, U * 1.24);
    ctx.strokeStyle = rgb(lv.warna); ctx.lineWidth = 4;
    for (const dy of [-U * 0.62, U * 0.62]) { ctx.beginPath(); ctx.moveTo(0, ky + dy); ctx.lineTo(W, ky + dy); ctx.stroke(); }
    const tb = 16 * (1 - fase);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.roundRect(kx - U * 0.42 - tb / 2, ky - U * 0.52 - tb / 2, U * 0.84 + tb, U * 1.04 + tb, 22); ctx.stroke();
    kotakTengah = [kx, ky];
    kartu.sort((a, b) => b.sisa - a.sisa);
    for (const { j, sisa, nama } of kartu) {
      const x = kx + Math.max(sisa, 0) / TERDEPAN * (W + 80 - kx);
      let ukuran = U * (sisa > 0 ? 1 - 0.25 * sisa / TERDEPAN : 1 + -sisa * 1.5);
      gambarKartuPose(POSE[nama], x, ky, ukuran, warnaKartu(j), alphaKartu(sisa));
    }
  }

  // ---- HUD
  tulis(ctx, String(skor).padStart(6, "0"), 30, 44, 58, "#fff", "midleft");
  if (combo >= 2) tulis(ctx, `combo x${combo}`, 34, 92, 34, rgb(KUNING), "midleft");
  const lb = uk.potret ? W - 60 : 420, bx = (W - lb) / 2, by = uk.potret ? 140 : 26;
  ctx.fillStyle = "rgb(60,30,100)"; ctx.beginPath(); ctx.roundRect(bx, by, lb, 16, 8); ctx.fill();
  ctx.fillStyle = rgb(lv.warna); ctx.beginPath(); ctx.roundRect(bx, by, lb * Math.min(1, t / lv.durasi), 16, 8); ctx.fill();
  tulis(ctx, lv.nama, W / 2, by + 36, 28, "rgb(230,210,250)");
  const maks = lv.jumlahPose * 300;
  [0.3, 0.55, 0.8].forEach((bt, s) => gambarBintang(W - 150 + s * 46, uk.potret ? 100 : 110, 19, skor >= bt * maks ? KUNING : [90, 70, 120]));
  // meter kecocokan
  const mw = uk.potret ? W - 320 : 320, mx = uk.potret ? 280 : G.POS[0] - 160, my = uk.potret ? H - 70 : 690;
  ctx.fillStyle = "rgb(60,30,100)"; ctx.beginPath(); ctx.roundRect(mx, my, mw, 18, 9); ctx.fill();
  ctx.fillStyle = kemiripanKini >= 0.7 ? "rgb(120,255,150)" : rgb(TOSKA);
  ctx.beginPath(); ctx.roundRect(mx, my, mw * kemiripanKini, 18, 9); ctx.fill();
  tulis(ctx, `cocok ${Math.round(kemiripanKini * 100)}%`, uk.potret ? mx : mx + mw + 14, uk.potret ? my - 22 : my + 9, 26, "#fff", "midleft");
  // hitungan masuk
  if (t < lv.jadwal[0] - 0.05) {
    const n = 4 - Math.floor(t / lv.detikKetukan);
    if (n >= 1 && n <= 4) tulis(ctx, n < 4 ? String(n) : "Siap?", uk.potret ? W / 2 : W * 0.67, uk.potret ? H * 0.42 : 230, 140, rgb(KUNING));
  }
  // kamera kecil
  if (!pakaiDemo() && data.opsi.kameraKecil) {
    const pw = uk.potret ? 224 : 256, ph = pw * 0.75, px = 20, py = H - ph - 20;
    if (inp.gambarFrame(ctx, px, py, pw, ph)) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.strokeRect(px, py, pw, ph); }
  } else if (pakaiDemo()) tulis(ctx, "MODE DEMO: penari virtual", 30, H - 30, 26, rgb(TOSKA), "midleft");
  // teks penilaian melayang
  for (const m of melayang) {
    const uku = (m.label === "SEMPURNA" ? 84 : 60) * (1 + (1 - m.umur) * 0.3);
    ctx.save(); ctx.globalAlpha = Math.min(1, m.umur * 2);
    const x = uk.potret ? W / 2 : Math.min(kotakTengah[0], W - uku * 3);
    const y = uk.potret ? kotakTengah[1] + G.ukKotak * 0.62 + 60 - (1 - m.umur) * 40 : kotakTengah[1] - 190 - (1 - m.umur) * 40;
    tulis(ctx, m.label + "!", x, y, uku, rgb(WARNA_NILAI[m.label]), "center", "rgb(20,8,35)");
    ctx.restore();
  }
}

function gambarHasil(G) {     // ringkasan di kanvas (ikut tersimpan saat "Simpan gambar")
  const { W, H } = uk;
  gambarPanggung(G, waktu, (waktu * 1.6) % 1, lv.warna);
  const b = bintangDariSkor(skor, lv);
  tulis(ctx, "JOGED CERIA", W / 2, H * 0.14, 64, rgb(KUNING));
  tulis(ctx, lv.nama, W / 2, H * 0.14 + 60, 36);
  for (let s = 0; s < 3; s++) gambarBintang(W / 2 + (s - 1) * 110, H * 0.33, s === 1 ? 46 : 38, s < b ? KUNING : [90, 70, 120]);
  tulis(ctx, String(skor), W / 2, H * 0.5, 130);
  tulis(ctx, Object.entries(hitung).map(([k, v]) => `${k} ${v}`).join(" · "), W / 2, H * 0.62, uk.potret ? 26 : 32, "#e6d2fa");
  tulis(ctx, `combo terbaik ${comboMaks}`, W / 2, H * 0.62 + 50, 30, rgb(TOSKA));
}

// ================================================================== tombol HTML
$("#btnBaru").onclick = () => mulaiLevel(0);
$("#btnLanjutkan").onclick = () => mulaiLevel(Math.min(data.levelTerbuka, LEVEL.length) - 1);
$("#btnPilihLevel").onclick = () => ke("pLevel");
$("#btnOpsi").onclick = () => ke("pOpsi");
$("#btnTutorial").onclick = () => tutorial.buka();
$("#btnTutorialJ").onclick = () => tutorial.buka();
document.querySelectorAll("[data-ke]").forEach((b) => { b.onclick = () => ke(b.dataset.ke); });
$("#daftarLevel").onclick = (e) => { const b = e.target.closest("[data-level]"); if (b && !b.disabled) mulaiLevel(+b.dataset.level); };
$("#optMusik").onchange = (e) => { data.opsi.musik = e.target.checked; simpan(); };
$("#optKesulitan").onchange = (e) => { data.opsi.kesulitan = e.target.value; simpan(); };
$("#optInput").onchange = (e) => { data.opsi.input = e.target.value; inp.gagal = null; simpan(); };
$("#optKameraKecil").onchange = (e) => { data.opsi.kameraKecil = e.target.checked; simpan(); };
$("#fileVideo").onchange = (e) => {
  if (!e.target.files[0]) return;
  sumberVideo = e.target.files[0];
  inp.berhenti(); inp.gagal = null;
  data.opsi.input = "Kamera"; isiOpsi();
  pesan("File video dipakai sebagai pemain di lagu berikutnya.");
};
$("#btnReset").onclick = () => {
  const opsi = { ...data.opsi };
  data = simpananAwal(); data.opsi = opsi;
  simpan();
  pesan("Simpanan direset: kembali ke level 1");
};
$("#btnJeda").onclick = () => setJeda(true);
$("#btnLanjutMain").onclick = () => setJeda(false);
$("#btnUlangiJ").onclick = () => { jeda = false; mulaiLevel(lvI); };
$("#btnMenuJ").onclick = keMenu;
$("#btnBerikut").onclick = () => mulaiLevel(lvI + 1);
$("#btnUlangi").onclick = () => mulaiLevel(lvI);
$("#btnMenuH").onclick = keMenu;
$("#btnSimpan").onclick = () => {
  tampilPanel(null);                                  // simpan panggung + skor tanpa panel
  requestAnimationFrame(() => requestAnimationFrame(() => { unduhPNG(kanvas, "joged_ceria_hasil.png"); tampilPanel("pHasil"); }));
};
$("#btnLayar").onclick = () => layarPenuh();
addEventListener("keydown", (e) => {
  if ((e.key === "Escape" || e.key === "p") && (adegan === "main" || adegan === "persiapan")) setJeda(!jeda);
  if (e.key === "f" || e.key === "F11") { e.preventDefault(); layarPenuh(); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden && adegan === "main" && !jeda) setJeda(true); });

// ================================================================== loop utama
loop((dt) => {
  waktu += dt;
  const G = geo();
  // input tubuh (kamera) tetap dibaca di menu supaya kursor tangan bekerja
  if (!pakaiDemo() && inp.update() && adegan !== "menu") {
    const h = inp.titik ? tubuhDariLandmark(inp.titik, inp.rasio) : { kerangka: null, kaki: false };
    kerangka = h.kerangka; kakiTerlihat = h.kaki;
  }
  kursor.aktif = !pakaiDemo() && inp.siap;
  kursor.update(dt);

  if (adegan === "persiapan") {
    const ok = gambarPersiapan(G);
    if (!jeda && !panelTerbuka()) {
      siapLama = ok ? siapLama + dt : Math.max(0, siapLama - dt);
      if (siapLama >= 1.5 || mouse.klik) mulaiLagu();
    }
  } else if (adegan === "main") {
    if (!jeda && !panelTerbuka()) updateMain(dt);
    if (adegan === "main") gambarMain(G);
    else gambarMenu(G);
  } else if (adegan === "hasil") {
    gambarHasil(G);
  } else gambarMenu(G);
  mouse.klik = null;

  partikel = partikel.filter((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 700 * dt; p.umur -= dt; return p.umur > 0; });
  for (const p of partikel) { ctx.fillStyle = rgb(p.warna); ctx.fillRect(p.x, p.y, p.uk, p.uk); }
  if (!jeda) melayang = melayang.filter((m) => (m.umur -= dt * 1.2) > 0);
});

isiMenuJudul();
tampilPanel("pJudul");
