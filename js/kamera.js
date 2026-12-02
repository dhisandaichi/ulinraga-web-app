// Kamera + MediaPipe Pose Landmarker di browser (CPU, tanpa GPU).
// Versi web dari utils.py: buka kamera, buat detektor, deteksi tiap frame.
//
// Semua landmark yang dikembalikan sudah DICERMINKAN (x = 1 - x), sama seperti
// cv2.flip(frame, 1) di versi Python: layar berperilaku seperti cermin.
import { FilesetResolver, PoseLandmarker } from "../vendor/mediapipe/vision_bundle.mjs";

const WASM = new URL("../vendor/mediapipe/wasm", import.meta.url).href;
const MODEL = new URL("../models/pose_landmarker_lite.task", import.meta.url).href;

// Indeks titik pose yang sering dipakai (lihat slide "33 titik tubuh")
export const HIDUNG = 0;
export const BAHU_KIRI = 11, BAHU_KANAN = 12, SIKU_KIRI = 13, SIKU_KANAN = 14;
export const PERGELANGAN_KIRI = 15, PERGELANGAN_KANAN = 16;
export const TELUNJUK_KIRI = 19, TELUNJUK_KANAN = 20;
export const PINGGUL_KIRI = 23, PINGGUL_KANAN = 24, LUTUT_KIRI = 25, LUTUT_KANAN = 26;
export const PERGELANGAN_KAKI_KIRI = 27, PERGELANGAN_KAKI_KANAN = 28;

export const KONEKSI_POSE = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32],
];

/** Sudut di titik b (derajat, 0..180) yang dibentuk a-b-c. */
export function hitungSudut(a, b, c) {
  let s = Math.abs((Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x)) * 180 / Math.PI);
  return s > 180 ? 360 - s : s;
}

/**
 * Sumber gerak pemain: webcam (default) atau file video (kalau tidak punya webcam).
 * Pakai:  const inp = new InputPose(); await inp.mulai(); ... inp.update(); inp.titik
 */
export class InputPose {
  constructor() {
    this.video = document.createElement("video");
    this.video.playsInline = true;
    this.video.muted = true;
    this.detektor = null;
    this.titik = null;          // 33 landmark (sudah dicerminkan) atau null
    this.siap = false;
    this.gagal = null;          // pesan error kalau kamera/model gagal
    this.waktuVideo = -1;
    this.tsTerakhir = -1;
    this.fpsDeteksi = 0;
    this.msDeteksi = 0;
  }

  get rasio() {
    return (this.video.videoWidth || 640) / (this.video.videoHeight || 480);
  }

  async muatModel(status = () => {}) {
    if (this.detektor) return;
    status("Memuat MediaPipe (sekali saja, sekitar 20 MB)...");
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    this.detektor = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },   // sengaja CPU: tanpa GPU
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  /** sumber: undefined = webcam, atau File video dari <input type=file>. */
  async mulai(sumber, status = () => {}) {
    try {
      await this.muatModel(status);
      this.berhenti();
      if (sumber instanceof File) {
        this.video.srcObject = null;
        this.video.src = URL.createObjectURL(sumber);
        this.video.loop = true;
      } else {
        status("Meminta izin kamera...");
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Browser ini tidak mendukung kamera (butuh HTTPS atau localhost).");
        }
        this.video.removeAttribute("src");
        this.video.srcObject = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
      }
      await this.video.play();
      this.siap = true;
      this.gagal = null;
      status("");
    } catch (e) {
      this.siap = false;
      this.gagal = e.name === "NotAllowedError" ? "Izin kamera ditolak." :
                   e.name === "NotFoundError" ? "Webcam tidak ditemukan." : (e.message || String(e));
      status(this.gagal);
      throw e;
    }
  }

  berhenti() {
    const s = this.video.srcObject;
    if (s) s.getTracks().forEach((t) => t.stop());
    this.siap = false;
  }

  /** Panggil tiap frame game. Deteksi hanya kalau ada frame kamera baru. */
  update() {
    if (!this.siap || !this.detektor || this.video.readyState < 2) return false;
    if (this.video.currentTime === this.waktuVideo) return false;
    this.waktuVideo = this.video.currentTime;
    // mode VIDEO butuh timestamp (ms) yang selalu naik
    const ts = Math.max(performance.now(), this.tsTerakhir + 1);
    this.tsTerakhir = ts;
    const t0 = performance.now();
    const hasil = this.detektor.detectForVideo(this.video, ts);
    const ms = performance.now() - t0;
    this.msDeteksi = this.msDeteksi ? 0.9 * this.msDeteksi + 0.1 * ms : ms;
    const lm = hasil.landmarks && hasil.landmarks[0];
    this.titik = lm ? lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 })) : null;
    return true;
  }

  /** Gambar frame kamera (dicerminkan) ke kanvas. */
  gambarFrame(ctx, x, y, w, h) {
    if (!this.siap || this.video.readyState < 2) return false;
    ctx.save();
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    // potong tengah supaya tidak gepeng
    const vw = this.video.videoWidth, vh = this.video.videoHeight;
    const r = w / h;
    let sw = vw, sh = vw / r;
    if (sh > vh) { sh = vh; sw = vh * r; }
    ctx.drawImage(this.video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
    ctx.restore();
    return true;
  }

  /** Ubah titik ternormalisasi ke piksel kanvas sesuai crop di gambarFrame. */
  kePiksel(p, x, y, w, h) {
    const vw = this.video.videoWidth || 640, vh = this.video.videoHeight || 480;
    const r = w / h;
    let sw = vw, sh = vw / r;
    if (sh > vh) { sh = vh; sw = vh * r; }
    const px = (p.x * vw - (vw - sw) / 2) / sw;
    const py = (p.y * vh - (vh - sh) / 2) / sh;
    return [x + px * w, y + py * h];
  }
}

/** Gambar kerangka pose (garis + titik) di atas kanvas. */
export function gambarKerangka(ctx, inp, titik, x, y, w, h, warnaGaris = "#78c8ff", warnaTitik = null, tebal = 3) {
  if (!titik) return;
  ctx.strokeStyle = warnaGaris;
  ctx.lineWidth = tebal;
  ctx.lineCap = "round";
  for (const [a, b] of KONEKSI_POSE) {
    const pa = inp.kePiksel(titik[a], x, y, w, h), pb = inp.kePiksel(titik[b], x, y, w, h);
    ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
  }
  if (warnaTitik) {
    ctx.fillStyle = warnaTitik;
    for (const i of new Set(KONEKSI_POSE.flat())) {
      const [px, py] = inp.kePiksel(titik[i], x, y, w, h);
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// ------------------------------------------------------------------ kanvas & input umum
/**
 * Kanvas memenuhi layar (mobile-first). Koordinat game memakai satuan "logis":
 * sisi PENDEK layar selalu 720 satuan, sisi panjang mengikuti rasio layar.
 * HP potret -> 720 x ~1400, laptop -> ~1280 x 720. Game cukup membaca uk.W, uk.H, uk.potret.
 */
export function kanvasResponsif(kanvas, saatUbah = () => {}, sisiPendek = 720) {
  const ctx = kanvas.getContext("2d");
  const uk = { W: 1280, H: 720, potret: false, skala: 1 };
  function ukur() {
    const cw = kanvas.clientWidth || innerWidth, ch = kanvas.clientHeight || innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    uk.potret = ch > cw;
    if (uk.potret) { uk.W = sisiPendek; uk.H = Math.round(sisiPendek * ch / cw); }
    else { uk.H = sisiPendek; uk.W = Math.round(sisiPendek * cw / ch); }
    kanvas.width = Math.round(cw * dpr);
    kanvas.height = Math.round(ch * dpr);
    uk.skala = kanvas.width / uk.W;
    ctx.setTransform(uk.skala, 0, 0, uk.skala, 0, 0);
    saatUbah(uk);
  }
  addEventListener("resize", ukur);
  addEventListener("orientationchange", () => setTimeout(ukur, 200));
  ukur();
  const mouse = { x: -1, y: -1, tekan: false, klik: null };
  const ubah = (e) => {
    const r = kanvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * uk.W, (e.clientY - r.top) / r.height * uk.H];
  };
  kanvas.addEventListener("pointermove", (e) => { [mouse.x, mouse.y] = ubah(e); });
  kanvas.addEventListener("pointerdown", (e) => {
    [mouse.x, mouse.y] = ubah(e);
    mouse.tekan = true;
    mouse.klik = [mouse.x, mouse.y];
  });
  window.addEventListener("pointerup", () => { mouse.tekan = false; });
  return { ctx, mouse, uk };
}

export function layarPenuh(el = document.documentElement) {
  if (document.fullscreenElement) document.exitFullscreen();
  else el.requestFullscreen?.();
}

/** Loop game dengan dt (detik), dibatasi 0,1 s supaya tidak "melompat" setelah tab disembunyikan. */
export function loop(fungsi) {
  let sebelum = performance.now();
  function langkah(t) {
    const dt = Math.max(0, Math.min((t - sebelum) / 1000, 0.1));
    sebelum = t;
    fungsi(dt, t / 1000);
    requestAnimationFrame(langkah);
  }
  requestAnimationFrame(langkah);
}

/** Tulis teks dengan bayangan (seperti fungsi tulis() di versi Python). */
export function tulis(ctx, teks, x, y, ukuran = 36, warna = "#fff", jangkar = "center", bayangan = "#000") {
  ctx.font = `bold ${ukuran}px system-ui, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = jangkar === "midleft" ? "left" : jangkar === "midright" ? "right" : "center";
  ctx.textBaseline = "middle";
  if (bayangan) {
    ctx.fillStyle = bayangan;
    const g = Math.max(2, ukuran / 22);
    ctx.fillText(teks, x + g, y + g);
  }
  ctx.fillStyle = warna;
  ctx.fillText(teks, x, y);
}

export const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export const acak = (a, b) => a + Math.random() * (b - a);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Simpan isi kanvas sebagai PNG (pengganti screenshot ke folder output/). */
export function unduhPNG(kanvas, nama) {
  const a = document.createElement("a");
  a.download = nama;
  a.href = kanvas.toDataURL("image/png");
  a.click();
}
