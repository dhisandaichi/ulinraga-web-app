// Pompa Balon versi web (port dari 10_exergame_pompa_balon.py).
// Setiap repetisi (angkat tangan / squat / curl) memompa balon. 10 repetisi = DOR!
import { InputPose, kanvasResponsif, loop, tulis, rgb, acak, unduhPNG, layarPenuh, gambarKerangka } from "./kamera.js";
import { $, tampilPanel, panelTerbuka, pastikanSetuju, Tutorial, KursorTangan, jagaLayar, SVG_POSISI, svgOrang } from "./ui.js";
import { nada, gabung, keBuffer, mainkan, audio, setSuara, RATE } from "./suara.js";
import { GERAKAN, PenghitungGerakan } from "./gerakan.js";

const REP_PER_BALON = 10;
const WARNA_BALON = [[240, 70, 90], [255, 190, 40], [60, 170, 255], [90, 210, 120], [190, 110, 255]];
const PUJIAN = ["Mantap!", "Terus!", "Gas!", "Apik!", "Joss!", "Keren!"];

const kanvas = $("#kanvas");
const { ctx, mouse, uk } = kanvasResponsif(kanvas);
const inp = new InputPose();
const kursor = new KursorTangan(inp);

let mode = null;            // "kamera" | "simulasi"
let main = false, jeda = false;
let jenis = "tangan";
let penghitung = new PenghitungGerakan(jenis);
let balonSelesai = 0, repBalon = 0, konfeti = [], ukuran = 40, pesanTeks = "", umurPesan = 0, waktu = 0;
let bunyi = {};

const tutorial = new Tutorial("balon", "Tutorial · Pompa Balon", [
  { ikon: SVG_POSISI, judul: "Posisi",
    teks: "Sandarkan HP/laptop dan mundur. Untuk <b>angkat tangan</b> dan <b>curl</b> cukup sampai pinggul terlihat (boleh duduk). Untuk <b>squat</b> harus terlihat sampai kaki." },
  { ikon: svgOrang([[50, 28, 50, 70], [50, 70, 40, 104], [50, 70, 60, 104], [50, 36, 34, 4], [50, 36, 66, 4]]),
    judul: "Satu repetisi",
    teks: "Lakukan gerakan <b>penuh</b>: dari posisi awal ke puncak, lalu kembali. Baru setelah kembali, hitungan bertambah 1." },
  { ikon: "📊", judul: "Lihat bar hijau",
    teks: "Bar hijau menunjukkan seberapa jauh gerakanmu. Penuh = sudah sampai puncak. Balon juga ikut mengembang-kempis mengikuti badanmu." },
  { ikon: "🎈", judul: "10 repetisi = DOR!",
    teks: "Setiap 10 repetisi balon meletus dan balon baru muncul dengan warna lain. Berapa balon yang bisa kamu letuskan?" },
  { ikon: "⏸️", judul: "Istirahat kapan saja",
    teks: "Ketuk tombol <b>⏸</b> di pojok kanan atas untuk jeda, ganti gerakan, atau lihat hasil. Minum air dan bernapas teratur ya!" },
]);

function siapkanSuara() {
  audio();
  // bunyi "pompa" naik nadanya, dan "DOR" dari derau yang meluruh
  const dor = new Float32Array(Math.floor(RATE * 0.5));
  for (let i = 0; i < dor.length; i++) dor[i] = (Math.random() * 2 - 1) * Math.exp(-10 * i / RATE) * 0.7;
  bunyi = {
    pompa: [...Array(REP_PER_BALON)].map((_, i) => keBuffer(nada(330 * 2 ** (i / 12 * 1.2), 0.15, 0.3, [1, 0.4], 10))),
    dor: keBuffer(gabung(dor, nada(1046, 0.1, 0.25), nada(1318, 0.1, 0.25), nada(1568, 0.3, 0.25))),
  };
}

function tata() {   // tata letak potret / lanskap
  const { W, H } = uk;
  if (uk.potret) {
    const pw = 240, ph = 180;
    return { pusat: [W / 2, H * 0.38], tanah: H * 0.62, pip: [20, 20, pw, ph], x0: 30, y0: H * 0.66, lebar: W - 60 };
  }
  return { pusat: [(W - 360) / 2, H / 2 + 10], tanah: H - 90, pip: [W - 340, 80, 320, 240], x0: W - 340, y0: 360, lebar: 320 };
}

function tambahRep() {
  repBalon++;
  const L = tata();
  if (repBalon >= REP_PER_BALON) {
    for (let i = 0; i < 160; i++) {
      const a = acak(0, Math.PI * 2), v = acak(150, 650);
      konfeti.push({ x: L.pusat[0], y: L.pusat[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200,
                     warna: [...WARNA_BALON, [255, 255, 255]][Math.floor(Math.random() * 6)],
                     umur: acak(1.2, 2.2), uk: 5 + Math.floor(Math.random() * 6) });
    }
    balonSelesai++;
    repBalon = 0;
    ukuran = 40;
    pesanTeks = "DOR!"; umurPesan = 2.5;
    mainkan(bunyi.dor);
    navigator.vibrate?.([60, 40, 120]);
  } else {
    pesanTeks = PUJIAN[Math.floor(Math.random() * PUJIAN.length)]; umurPesan = 0.8;
    mainkan(bunyi.pompa?.[repBalon]);
    navigator.vibrate?.(20);
  }
}

function mulai() {
  jenis = document.querySelector('input[name="gerak"]:checked').value;
  penghitung = new PenghitungGerakan(jenis);
  balonSelesai = repBalon = 0; waktu = 0; konfeti = []; ukuran = 40; umurPesan = 0;
  main = true; jeda = false;
  tampilPanel(null);
  $("#btnJeda").hidden = false;
  document.body.dataset.main = "1";
  jagaLayar(true);
  tutorial.bukaKalauBaru();
}

async function pakaiKamera(sumber) {
  if (!(await pastikanSetuju())) return;
  const st = $("#status");
  st.classList.remove("error");
  siapkanSuara();
  try {
    await inp.mulai(sumber, (t) => { st.textContent = t; });
    mode = "kamera";
    mulai();
  } catch {
    st.classList.add("error");
    st.textContent = (inp.gagal || "Kamera gagal dibuka.") + " Coba mode tanpa kamera.";
  }
}

function hasil() {
  main = false;
  $("#btnJeda").hidden = true;
  document.body.dataset.main = "0";
  jagaLayar(false);
  $("#hRep").textContent = penghitung.jumlah;
  $("#hNama").textContent = `repetisi ${GERAKAN[jenis].nama.toLowerCase()}`;
  $("#hBalon").textContent = balonSelesai;
  $("#hWaktu").textContent = `${Math.floor(waktu / 60)}:${String(Math.floor(waktu % 60)).padStart(2, "0")}`;
  tampilPanel("pHasil");
}

$("#btnKamera").onclick = () => pakaiKamera();
$("#fileVideo").onchange = (e) => e.target.files[0] && pakaiKamera(e.target.files[0]);
$("#btnSimulasi").onclick = async () => { if (!(await pastikanSetuju())) return; siapkanSuara(); mode = "simulasi"; mulai(); };
$("#btnTutorial").onclick = () => tutorial.buka();
$("#btnTutorialJ").onclick = () => tutorial.buka();
$("#optSuara").onchange = (e) => setSuara(e.target.checked);
$("#btnLayar").onclick = () => layarPenuh();
const setJeda = (j) => { jeda = j; tampilPanel(j ? "pJeda" : null); };
$("#btnJeda").onclick = () => setJeda(true);
$("#btnLanjut").onclick = () => setJeda(false);
$("#btnSelesai").onclick = hasil;
const keMenu = () => { main = false; jeda = false; $("#btnJeda").hidden = true; inp.berhenti(); mode = null; tampilPanel("pMulai"); };
$("#btnKeluarJ").onclick = keMenu;
$("#btnKeluarH").onclick = keMenu;
$("#btnLagi").onclick = () => (mode === "kamera" && !inp.siap ? pakaiKamera() : mulai());
$("#btnSimpan").onclick = () => unduhPNG(kanvas, "pompa_balon.png");
addEventListener("keydown", (e) => {
  if (!main) return;
  if (e.key === "Escape" || e.key === "p") setJeda(!jeda);
  if (e.key === " " && !jeda) { penghitung.jumlah++; tambahRep(); e.preventDefault(); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden && main) setJeda(true); });

function gambarBalon(x, y, r, warna, tanah) {
  ctx.strokeStyle = "#f0f0f0"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y + r * 1.15);
  ctx.quadraticCurveTo(x - 14, (y + r * 1.15 + tanah) / 2, x + 10, tanah - 5); ctx.stroke();
  ctx.fillStyle = rgb(warna);
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y + r * 1.1); ctx.lineTo(x - 9, y + r * 1.25); ctx.lineTo(x + 9, y + r * 1.25); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath(); ctx.ellipse(x - r * 0.4, y - r * 0.55, r * 0.15, r * 0.25, -0.4, 0, Math.PI * 2); ctx.fill();
}

loop((dt) => {
  const { W, H } = uk;
  const L = tata();
  kursor.aktif = mode === "kamera";
  kursor.update(dt);

  if (main && !jeda && !panelTerbuka()) {
    waktu += dt;
    if (mode === "kamera" && inp.update() && inp.titik && penghitung.update(inp.titik)) tambahRep();
    if (mode === "simulasi" && mouse.klik) { penghitung.jumlah++; tambahRep(); }
  }
  mouse.klik = null;
  const target = 40 + repBalon * 14 + penghitung.progres * 10;          // tumbuh + "napas"
  ukuran += (target - ukuran) * Math.min(1, 8 * dt);
  konfeti = konfeti.filter((k) => {
    k.vx *= 0.98; k.x += k.vx * dt; k.y += k.vy * dt; k.vy += 500 * dt; k.umur -= dt;
    return k.umur > 0 && k.y < H;
  });
  umurPesan -= dt;

  // ===== GAMBAR =====
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgb(40,60,120)"); g.addColorStop(1, "rgb(250,170,120)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgb(60,110,60)";
  ctx.fillRect(0, L.tanah, W, uk.potret ? H * 0.04 : H - L.tanah);
  if (uk.potret) { ctx.fillStyle = "rgba(22,12,48,0.82)"; ctx.fillRect(0, L.y0 - 30, W, H - L.y0 + 30); }
  const warna = WARNA_BALON[balonSelesai % WARNA_BALON.length];
  // skala balon mengikuti ruang yang tersedia
  const sk = uk.potret ? Math.min(1.2, (L.tanah - 60) / 420) : Math.min(1.2, (H - 200) / 420);
  gambarBalon(L.pusat[0], L.pusat[1], ukuran * sk, warna, L.tanah);
  for (const k of konfeti) { ctx.fillStyle = rgb(k.warna); ctx.fillRect(k.x, k.y, k.uk, k.uk / 2 + 2); }

  // kamera kecil + kerangka
  const [px, py, pw, ph] = L.pip;
  if (mode === "kamera" && inp.gambarFrame(ctx, px, py, pw, ph)) {
    gambarKerangka(ctx, inp, inp.titik, px, py, pw, ph, "#fff", "rgb(255,160,0)", 2);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.strokeRect(px, py, pw, ph);
    if (!inp.titik) tulis(ctx, "badan belum terlihat", px + pw / 2, py + ph - 18, 20, "rgb(255,140,160)");
  }

  if (mode) {
    const { x0, y0, lebar } = L;
    tulis(ctx, penghitung.cfg.nama, x0, y0, 46, "#fff", "midleft");
    tulis(ctx, mode === "simulasi" ? "Ketuk layar = 1 repetisi" : penghitung.petunjuk, x0, y0 + 48, 32, "rgb(255,240,200)", "midleft");
    const jarak = lebar / REP_PER_BALON;
    for (let i = 0; i < REP_PER_BALON; i++) {                       // 10 titik
      ctx.beginPath(); ctx.arc(x0 + jarak / 2 + i * jarak, y0 + 105, Math.min(14, jarak * 0.4), 0, Math.PI * 2);
      if (i < repBalon) { ctx.fillStyle = rgb(warna); ctx.fill(); }
      else { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke(); }
    }
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x0, y0 + 135, lebar, 26, 8); ctx.stroke();
    ctx.fillStyle = "rgb(80,230,120)";
    ctx.beginPath(); ctx.roundRect(x0 + 3, y0 + 138, (lebar - 6) * penghitung.progres, 20, 6); ctx.fill();
    const stat = [["Repetisi total", penghitung.jumlah], ["Balon meletus", balonSelesai],
                  ["Waktu", `${Math.floor(waktu / 60)}:${String(Math.floor(waktu % 60)).padStart(2, "0")}`]];
    stat.forEach(([lab, n], i) => {
      tulis(ctx, lab, x0, y0 + 195 + i * 40, 30, "#fff", "midleft");
      tulis(ctx, String(n), x0 + lebar, y0 + 195 + i * 40, 30, "#fff", "midright");
    });
  }
  if (umurPesan > 0) {
    const [cx] = L.pusat;
    const atas = uk.potret ? L.pip[1] + L.pip[3] + 60 : 90;
    if (pesanTeks === "DOR!") {
      tulis(ctx, "DOR!", cx, atas + 10, 130);
      tulis(ctx, `${REP_PER_BALON} repetisi, balon ke-${balonSelesai}!`, cx, atas + 95, 40, "rgb(255,230,120)");
    } else tulis(ctx, pesanTeks, uk.potret ? W * 0.72 : cx, atas, 56);
  }
});

tampilPanel("pMulai");
