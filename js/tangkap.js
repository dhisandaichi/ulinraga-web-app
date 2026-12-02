// Tangkap Bakpia versi web (port dari 09_exergame_tangkap_bakpia.py).
// Kamera -> MediaPipe Pose (posisi kedua tangan) -> Canvas 2D (game).
import { InputPose, kanvasResponsif, loop, tulis, rgb, acak, dist, unduhPNG, layarPenuh, gambarKerangka,
         HIDUNG, PERGELANGAN_KIRI, PERGELANGAN_KANAN, TELUNJUK_KIRI, TELUNJUK_KANAN } from "./kamera.js";
import { $, tampilPanel, panelTerbuka, pastikanSetuju, Tutorial, KursorTangan, jagaLayar, SVG_POSISI, svgOrang } from "./ui.js";
import { nada, gabung, keBuffer, mainkan, audio, setSuara } from "./suara.js";

const DURASI = 60;
const RADIUS_TANGAN = 50;
const JENIS = {   // nama: [poin, warna, radius, pengali kecepatan, peluang muncul]
  bakpia: [1, [222, 170, 100], 32, 1.0, 0.70],
  salak: [3, [140, 60, 30], 26, 1.5, 0.18],
  cabai: [-5, [230, 30, 30], 28, 1.2, 0.12],
};

const kanvas = $("#kanvas");
const { ctx, mouse, uk } = kanvasResponsif(kanvas);
const inp = new InputPose();
const kursor = new KursorTangan(inp);

let mode = null;               // "kamera" | "sentuh"
let fase = "menu";             // menu -> siap -> main -> selesai
let jeda = false;
let tahan = 0;
let benda = [], partikel = [], melayang = [];
let skor = 0, combo = 0, comboMaks = 0, tangkap = 0, sisa = DURASI, timerMuncul = 0, jarak = 0;
let tanganSebelum = [];
let bunyi = {};
const rekor = () => +(localStorage.getItem("rekor_tangkap") || 0);

// ---------------------------------------------------------------- tutorial
const tutorial = new Tutorial("tangkap", "Tutorial · Tangkap Bakpia", [
  { ikon: SVG_POSISI, judul: "Posisi",
    teks: "Sandarkan HP/laptop, lalu mundur sampai <b>kepala dan kedua tangan</b> terlihat. Lingkaran kuning akan muncul di kedua tanganmu." },
  { ikon: svgOrang([[50, 28, 50, 70], [50, 70, 38, 104], [50, 70, 62, 104], [50, 36, 30, 6], [50, 36, 70, 6]]),
    judul: "Angkat tangan untuk mulai",
    teks: "Angkat <b>kedua tangan di atas kepala</b> dan tahan 1 detik sampai cincin hijau penuh. Bisa juga ketuk layar." },
  { ikon: "🥮", judul: "Tangkap!",
    teks: "Gerakkan lingkaran kuning (tanganmu) ke kue yang jatuh. <b>Bakpia +1</b>, <b>salak +3</b> (lebih cepat)." },
  { ikon: "🌶️", judul: "Hindari cabai",
    teks: "Cabai <b>−5</b> dan combo kembali nol. Tangkap beruntun untuk combo: setiap 5 combo, poin dikali lebih besar." },
  { ikon: "⏱️", judul: "60 detik",
    teks: "Makin lama makin cepat. Di akhir kamu lihat skor, combo terbaik, dan perkiraan jarak gerak tanganmu." },
], () => {});

// ---------------------------------------------------------------- suara
function siapkanSuara() {
  audio();
  bunyi = {
    dapat: keBuffer(nada(880, 0.12, 0.3, [1, 0.3], 12)),
    salak: keBuffer(nada(1320, 0.12, 0.3, [1, 0.3], 12)),
    cabai: keBuffer(nada(180, 0.3, 0.4, [1, 0.5, 0.3], 6)),
    mulai: keBuffer(gabung(nada(660, 0.08), nada(990, 0.15))),
  };
}

// ---------------------------------------------------------------- objek
function bendaBaru(level) {
  const nama = (() => {
    let r = Math.random();
    for (const [n, j] of Object.entries(JENIS)) { if ((r -= j[4]) <= 0) return n; }
    return "bakpia";
  })();
  const [poin, warna, r, pengali] = JENIS[nama];
  const tepi = Math.min(80, uk.W * 0.1);
  return { nama, poin, warna, r, x: acak(tepi, uk.W - tepi), y: -r, putar: acak(0, 360),
           vy: (160 + 120 * level) * pengali * acak(0.85, 1.15) * (uk.H / 720) };
}

function gambarBenda(b) {
  const { x, y, r } = b;
  if (b.nama === "bakpia") {
    ctx.fillStyle = rgb(b.warna);
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgb(150,95,45)"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "rgb(250,220,170)";
    ctx.beginPath(); ctx.arc(x - 8, y - 4, 5, 0, Math.PI * 2); ctx.fill();
  } else if (b.nama === "salak") {
    ctx.fillStyle = rgb(b.warna);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgb(90,35,15)";
    for (let i = 0; i < 6; i++) {
      const a = (b.putar + i * 60) * Math.PI / 180;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "rgb(60,140,50)";
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x - 8, y - r - 14); ctx.lineTo(x + 8, y - r - 14); ctx.fill();
  } else {
    const a = b.putar * Math.PI / 180;
    const ux = x + Math.cos(a) * r, uy = y + Math.sin(a) * r, px = x - Math.cos(a) * r, py = y - Math.sin(a) * r;
    ctx.strokeStyle = rgb(b.warna); ctx.lineWidth = 16; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(ux, uy); ctx.stroke();
    ctx.fillStyle = "rgb(40,150,40)";
    ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.fill();
  }
}

function partikelBaru(x, y, warna) {
  const a = acak(0, Math.PI * 2), v = acak(120, 380);
  return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, umur: acak(0.4, 0.8), warna };
}

// ---------------------------------------------------------------- alur game
function mulaiRonde() {
  fase = "main"; jeda = false; tahan = 0;
  benda = []; partikel = []; melayang = [];
  skor = combo = comboMaks = tangkap = 0;
  sisa = DURASI; jarak = 0; timerMuncul = 0.5;
  tampilPanel(null);
  $("#btnJeda").hidden = false;
  document.body.dataset.main = "1";
  jagaLayar(true);
  mainkan(bunyi.mulai);
}

function selesai() {
  fase = "selesai"; benda = [];
  $("#btnJeda").hidden = true;
  document.body.dataset.main = "0";
  jagaLayar(false);
  const lama = rekor();
  if (skor > lama) localStorage.setItem("rekor_tangkap", skor);
  $("#hSkor").textContent = skor;
  $("#hTangkap").textContent = tangkap;
  $("#hCombo").textContent = comboMaks;
  $("#hJarak").textContent = mode === "kamera" ? `~${Math.round(jarak / uk.W * 1.5)} m` : "–";
  $("#hRekor").textContent = skor > lama ? `${skor} 🎉` : lama;
  setTimeout(() => { if (fase === "selesai") tampilPanel("pHasil"); }, 700);
}

async function pakaiKamera(sumber) {
  if (!(await pastikanSetuju())) return;
  const st = $("#status");
  st.classList.remove("error");
  siapkanSuara();
  try {
    await inp.mulai(sumber, (t) => { st.textContent = t; });
    mode = "kamera";
    fase = "siap";
    tampilPanel(null);
    tutorial.bukaKalauBaru();
  } catch {
    st.classList.add("error");
    st.textContent = (inp.gagal || "Kamera gagal dibuka.") + " Coba mode tanpa kamera.";
  }
}

$("#btnKamera").onclick = () => pakaiKamera();
$("#fileVideo").onchange = (e) => e.target.files[0] && pakaiKamera(e.target.files[0]);
$("#btnSentuh").onclick = async () => { if (!(await pastikanSetuju())) return; siapkanSuara(); mode = "sentuh"; fase = "siap"; tampilPanel(null); tutorial.bukaKalauBaru(); };
$("#btnTutorial").onclick = () => tutorial.buka();
$("#optSuara").onchange = (e) => setSuara(e.target.checked);
$("#btnLayar").onclick = () => layarPenuh();
const setJeda = (j) => { jeda = j; tampilPanel(j ? "pJeda" : null); };
$("#btnJeda").onclick = () => setJeda(true);
$("#btnLanjut").onclick = () => setJeda(false);
$("#btnUlangiJ").onclick = () => mulaiRonde();
$("#btnTutorialJ").onclick = () => tutorial.buka();
const keMenu = () => { fase = "menu"; jeda = false; $("#btnJeda").hidden = true; inp.berhenti(); mode = null; tampilPanel("pMulai"); };
$("#btnKeluarJ").onclick = keMenu;
$("#btnKeluarH").onclick = keMenu;
$("#btnLagi").onclick = () => mulaiRonde();
$("#btnSimpan").onclick = () => unduhPNG(kanvas, "skor_tangkap_bakpia.png");
addEventListener("keydown", (e) => {
  if (e.key === "Escape" || e.key === "p") { if (fase === "main") setJeda(!jeda); }
  if (e.key === "f") layarPenuh();
});
document.addEventListener("visibilitychange", () => { if (document.hidden && fase === "main") setJeda(true); });

// ---------------------------------------------------------------- loop utama
loop((dt) => {
  const { W, H } = uk;
  // ===== 1) INPUT =====
  let tangan = [], tanganDiAtas = false;
  if (mode === "kamera") {
    inp.update();
    const t = inp.titik;
    if (t) {
      for (const i of [TELUNJUK_KIRI, TELUNJUK_KANAN]) {
        if (t[i].visibility > 0.3) tangan.push(inp.kePiksel(t[i], 0, 0, W, H));
      }
      tanganDiAtas = t[PERGELANGAN_KIRI].y < t[HIDUNG].y && t[PERGELANGAN_KANAN].y < t[HIDUNG].y;
    }
  } else if (mode === "sentuh" && mouse.x >= 0) {
    tangan = [[mouse.x, mouse.y]];
  }
  if (mouse.klik) {                                   // ketuk layar = mulai (di fase siap)
    if (fase === "siap" && !panelTerbuka()) mulaiRonde();
    mouse.klik = null;
  }
  kursor.aktif = mode === "kamera";
  kursor.update(dt);

  // ===== 2) UPDATE =====
  if (((fase === "siap" && !panelTerbuka()) || fase === "selesai") && mode === "kamera") {
    tahan = tanganDiAtas ? tahan + dt : Math.max(0, tahan - dt);
    if (tahan >= 1) mulaiRonde();
  } else if (fase === "main" && !jeda) {
    sisa -= dt;
    const level = 1 - sisa / DURASI;
    timerMuncul -= dt;
    if (timerMuncul <= 0) {
      benda.push(bendaBaru(level));
      timerMuncul = (0.9 - 0.5 * level) * (720 / Math.max(W, 720)) ** 0.3;   // layar lebar: sedikit lebih rapat
    }
    if (tangan.length === tanganSebelum.length) {
      for (let i = 0; i < tangan.length; i++) jarak += dist(tangan[i], tanganSebelum[i]);
    }
    tanganSebelum = tangan;
    for (const b of [...benda]) {
      b.y += b.vy * dt;
      b.putar += 120 * dt;
      const kena = tangan.some((t) => dist([b.x, b.y], t) < b.r + RADIUS_TANGAN);
      if (kena) {
        benda.splice(benda.indexOf(b), 1);
        if (b.poin > 0) {
          combo++; comboMaks = Math.max(comboMaks, combo); tangkap++;
          const bonus = 1 + Math.floor(combo / 5);
          skor += b.poin * bonus;
          melayang.push({ teks: `+${b.poin * bonus}`, x: b.x, y: b.y, warna: "rgb(255,255,120)", umur: 0.8 });
          mainkan(b.nama === "salak" ? bunyi.salak : bunyi.dapat);
          navigator.vibrate?.(15);
        } else {
          combo = 0;
          skor = Math.max(0, skor + b.poin);
          melayang.push({ teks: `${b.poin}`, x: b.x, y: b.y, warna: "rgb(255,80,80)", umur: 0.8 });
          mainkan(bunyi.cabai);
          navigator.vibrate?.([40, 30, 40]);
        }
        for (let i = 0; i < 18; i++) partikel.push(partikelBaru(b.x, b.y, b.warna));
      } else if (b.y > H + b.r) {
        benda.splice(benda.indexOf(b), 1);
        if (b.poin > 0) combo = 0;
      }
    }
    if (sisa <= 0) selesai();
  }
  if (!jeda) {
    partikel = partikel.filter((p) => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.umur -= dt; return p.umur > 0;
    });
    melayang = melayang.filter((m) => { m.y -= 60 * dt; m.umur -= dt; return m.umur > 0; });
  }

  // ===== 3) GAMBAR =====
  ctx.fillStyle = "#160c30";
  ctx.fillRect(0, 0, W, H);
  if (mode === "kamera") inp.gambarFrame(ctx, 0, 0, W, H);
  else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#28407a"); g.addColorStop(1, "#faaa78");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = "rgba(0,0,0,0.43)";
  ctx.fillRect(0, 0, W, H);
  if (mode === "kamera") gambarKerangka(ctx, inp, inp.titik, 0, 0, W, H, "rgb(120,200,255)");
  benda.forEach(gambarBenda);
  for (const p of partikel) {
    ctx.fillStyle = rgb(p.warna);
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, p.umur * 8), 0, Math.PI * 2); ctx.fill();
  }
  for (const t of tangan) {
    ctx.strokeStyle = "rgb(255,200,40)"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(t[0], t[1], RADIUS_TANGAN, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(t[0], t[1], 8, 0, Math.PI * 2); ctx.fill();
  }
  for (const m of melayang) tulis(ctx, m.teks, m.x, m.y, 52, m.warna);

  if (fase === "main") {
    tulis(ctx, `Skor ${skor}`, 24, 44, 52, "#fff", "midleft");
    if (combo >= 2) tulis(ctx, `combo x${combo}`, 26, 92, 34, "rgb(255,220,80)", "midleft");
    tulis(ctx, `${Math.max(0, Math.ceil(sisa))} s`, uk.potret ? W - 24 : W / 2, uk.potret ? 112 : 44, 52,
          sisa < 10 ? "rgb(255,120,120)" : "#fff", uk.potret ? "midright" : "center");
  } else if (fase === "siap") {
    ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(0, 0, W, H);
    const cy = H * 0.42;
    tulis(ctx, "Siap?", W / 2, cy - 170, 84, "rgb(255,210,80)");
    if (mode === "kamera") {
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(W / 2, cy, 80, 0, Math.PI * 2); ctx.stroke();
      if (tahan > 0) {
        ctx.strokeStyle = "rgb(80,255,120)"; ctx.lineWidth = 14;
        ctx.beginPath(); ctx.arc(W / 2, cy, 80, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(tahan, 1)); ctx.stroke();
      }
      tulis(ctx, "🙌", W / 2, cy + 4, 70);
      tulis(ctx, "Angkat KEDUA tangan", W / 2, cy + 130, 40);
      tulis(ctx, "di atas kepala selama 1 detik", W / 2, cy + 175, 32);
      tulis(ctx, "atau ketuk layar", W / 2, cy + 225, 28, "#d8c8f0");
      if (!inp.titik) tulis(ctx, "Badan belum terlihat: mundur sedikit", W / 2, H - 60, 30, "rgb(255,120,150)");
    } else {
      tulis(ctx, "Ketuk layar untuk mulai", W / 2, cy, 44);
      tulis(ctx, "lalu geser jari / mouse untuk menangkap", W / 2, cy + 56, 28, "#d8c8f0");
    }
  }
});

// halaman dibuka langsung: tampilkan menu
tampilPanel("pMulai");
