// Otak game "Joged Ceria" (port dari joged_pose.py): pustaka pose, kerangka tubuh, penilaian.
//
// 1) Setiap pose target = ARAH 8 tulang dalam derajat: 0 = ke bawah, 90 = ke samping,
//    180 = ke atas, negatif = menyilang ke dalam.
// 2) Dari arah itu dihitung titik kerangka (forward kinematics sederhana).
// 3) Tubuh pemain diubah ke "ruang badan": tengah pinggul = (0,0), panjang badan = 0.35.
// 4) Nilai = seberapa mirip arah setiap tulang pemain dengan tulang target.
// "ki" = sisi kiri LAYAR (gambar sudah dicerminkan).
import { rng } from "./suara.js";

const PANJANG_BADAN = 0.35, LEBAR_BAHU = 0.12, LEBAR_PINGGUL = 0.08;
const LENGAN_ATAS = 0.17, LENGAN_BAWAH = 0.15, PAHA = 0.22, BETIS = 0.22;
const KEPALA = [0.0, -0.47];

export const TULANG_LENGAN = [["bahu_ki", "siku_ki"], ["siku_ki", "tangan_ki"], ["bahu_ka", "siku_ka"], ["siku_ka", "tangan_ka"]];
export const TULANG_KAKI = [["pinggul_ki", "lutut_ki"], ["lutut_ki", "kaki_ki"], ["pinggul_ka", "lutut_ka"], ["lutut_ka", "kaki_ka"]];
export const GARIS_BADAN = [["bahu_ki", "bahu_ka"], ["bahu_ki", "pinggul_ki"], ["bahu_ka", "pinggul_ka"], ["pinggul_ki", "pinggul_ka"]];
export const GARIS_GAMBAR = [...GARIS_BADAN, ...TULANG_LENGAN, ...TULANG_KAKI];

const INDEKS_MP = { bahu_ki: 11, bahu_ka: 12, siku_ki: 13, siku_ka: 14, tangan_ki: 15, tangan_ka: 16,
  pinggul_ki: 23, pinggul_ka: 24, lutut_ki: 25, lutut_ka: 26, kaki_ki: 27, kaki_ka: 28, hidung: 0 };

function arahKeVektor(derajat, sisi) {
  const r = derajat * Math.PI / 180;
  return [sisi * Math.sin(r), Math.cos(r)];
}

export function kerangkaDariArah(lengan, kaki, turun = 0) {
  const t = { pinggul_ki: [-LEBAR_PINGGUL, turun], pinggul_ka: [LEBAR_PINGGUL, turun],
    bahu_ki: [-LEBAR_BAHU, turun - PANJANG_BADAN], bahu_ka: [LEBAR_BAHU, turun - PANJANG_BADAN],
    kepala: [KEPALA[0], KEPALA[1] + turun] };
  for (const [sisi, s] of [["ki", -1], ["ka", 1]]) {
    const i = s < 0 ? 0 : 2;
    for (const [pangkal, tengah, ujung, [p1, p2], sudut] of [
      [`bahu_${sisi}`, `siku_${sisi}`, `tangan_${sisi}`, [LENGAN_ATAS, LENGAN_BAWAH], lengan.slice(i, i + 2)],
      [`pinggul_${sisi}`, `lutut_${sisi}`, `kaki_${sisi}`, [PAHA, BETIS], kaki.slice(i, i + 2)]]) {
      const [x0, y0] = t[pangkal];
      let [dx, dy] = arahKeVektor(sudut[0], s);
      t[tengah] = [x0 + dx * p1, y0 + dy * p1];
      [dx, dy] = arahKeVektor(sudut[1], s);
      t[ujung] = [t[tengah][0] + dx * p2, t[tengah][1] + dy * p2];
    }
  }
  return t;
}

class Pose {
  constructor(nama, lengan, kaki = [5, 0, 5, 0], turun = 0, pakaiKaki = false) {
    Object.assign(this, { nama, lengan, kaki, turun, pakaiKaki });
    this.titik = kerangkaDariArah(lengan, kaki, turun);
  }
}

const SQUAT = [45, -15, 45, -15];
export const POSE = Object.fromEntries([
  new Pose("Siap", [12, 5, 12, 5]),
  new Pose("Huruf T", [90, 90, 90, 90]),
  new Pose("Huruf Y", [150, 150, 150, 150]),
  new Pose("Kaktus", [90, 180, 90, 180]),
  new Pose("Diagonal", [140, 140, 40, 40]),
  new Pose("Diagonal Balik", [40, 40, 140, 140]),
  new Pose("Tunjuk Kiri", [170, 170, 15, 5]),
  new Pose("Tunjuk Kanan", [15, 5, 170, 170]),
  new Pose("Berkacak Pinggang", [45, -70, 45, -70]),
  new Pose("Sapa Kiri", [90, 170, 12, 5]),
  new Pose("Sapa Kanan", [12, 5, 90, 170]),
  new Pose("Pahlawan", [155, 155, 45, -70]),
  new Pose("Mahkota", [130, 220, 130, 220]),
  new Pose("Bintang", [130, 130, 130, 130], [30, 30, 30, 30], 0, true),
  new Pose("Kuda-kuda", [90, 180, 90, 180], SQUAT, 0.08, true),
  new Pose("Squat Terbang", [90, 90, 90, 90], SQUAT, 0.08, true),
].map((p) => [p.nama, p]));

class Level {
  constructor(nama, sub, bpm, ketukanPerPose, urutan, ulang, warna) {
    Object.assign(this, { nama, sub, bpm, warna, ketukanPerPose });
    this.detikKetukan = 60 / bpm;
    this.urutan = Array.from({ length: ulang }, () => urutan).flat();
    // waktu tepat (detik) setiap pose; mulai setelah 4 ketukan hitungan
    this.jadwal = this.urutan.map((_, i) => (4 + i * ketukanPerPose) * this.detikKetukan);
    this.durasi = this.jadwal.at(-1) + 3 * this.detikKetukan;
  }
  get jumlahPose() { return this.urutan.length; }
}

export const LEVEL = [
  new Level("Pemanasan Pagi", "lambat · tangan saja · bisa sambil duduk", 92, 4,
    ["Huruf T", "Huruf Y", "Siap", "Kaktus", "Sapa Kiri", "Sapa Kanan", "Huruf T", "Berkacak Pinggang"], 2, [80, 220, 200]),
  new Level("Goyang Senja", "sedang · gerak tangan lebih variatif", 104, 4,
    ["Diagonal", "Diagonal Balik", "Tunjuk Kiri", "Tunjuk Kanan", "Mahkota", "Kaktus",
     "Pahlawan", "Huruf Y", "Sapa Kanan", "Berkacak Pinggang"], 2, [255, 182, 39]),
  new Level("Pesta Tengah Malam", "cepat · seluruh badan, butuh ruang berdiri", 118, 4,
    ["Bintang", "Kuda-kuda", "Huruf Y", "Squat Terbang", "Diagonal", "Bintang",
     "Pahlawan", "Kuda-kuda", "Mahkota", "Squat Terbang", "Tunjuk Kiri", "Tunjuk Kanan"], 2, [255, 90, 95]),
];

/** Landmark (sudah dicerminkan) -> {kerangka, kakiTerlihat}. rasio = lebar/tinggi frame kamera. */
export function tubuhDariLandmark(titik, rasio = 4 / 3, visMin = 0.5) {
  const p = {}, vis = {};
  for (const [n, i] of Object.entries(INDEKS_MP)) { p[n] = [titik[i].x * rasio, titik[i].y]; vis[n] = titik[i].visibility; }
  if (Math.min(vis.bahu_ki, vis.bahu_ka) < visMin) return { kerangka: null, kaki: false };
  const bahu = [(p.bahu_ki[0] + p.bahu_ka[0]) / 2, (p.bahu_ki[1] + p.bahu_ka[1]) / 2];
  const pinggul = [(p.pinggul_ki[0] + p.pinggul_ka[0]) / 2, (p.pinggul_ki[1] + p.pinggul_ka[1]) / 2];
  const badan = Math.hypot(bahu[0] - pinggul[0], bahu[1] - pinggul[1]);
  if (badan < 1e-3) return { kerangka: null, kaki: false };
  const skala = PANJANG_BADAN / badan;
  let k = {};
  for (const [n, [x, y]] of Object.entries(p)) k[n === "hidung" ? "kepala" : n] = [(x - pinggul[0]) * skala, (y - pinggul[1]) * skala];
  // "ki" SELALU titik yang tampak di sisi kiri layar
  if (k.bahu_ki[0] > k.bahu_ka[0]) {
    const t = {};
    for (const [n, v] of Object.entries(k)) {
      t[n.endsWith("_ki") ? n.slice(0, -2) + "ka" : n.endsWith("_ka") ? n.slice(0, -2) + "ki" : n] = v;
    }
    k = t;
  }
  const kaki = Math.min(vis.lutut_ki, vis.lutut_ka, vis.kaki_ki, vis.kaki_ka) >= visMin;
  return { kerangka: k, kaki };
}

function selisihArah(v1, v2) {
  let a = Math.atan2(v1[1], v1[0]) - Math.atan2(v2[1], v2[0]);
  a = ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return Math.abs(a * 180 / Math.PI);
}

/** 0..1: rata-rata kemiripan arah tulang. toleransi = selisih (derajat) yang membuat nilai 0. */
export function nilaiKemiripan(kerangka, pose, kakiTerlihat = true, toleransi = 50) {
  const tulang = [...TULANG_LENGAN, ...(pose.pakaiKaki && kakiTerlihat ? TULANG_KAKI : [])];
  let total = 0;
  for (const [a, b] of tulang) {
    const vp = [kerangka[b][0] - kerangka[a][0], kerangka[b][1] - kerangka[a][1]];
    const vt = [pose.titik[b][0] - pose.titik[a][0], pose.titik[b][1] - pose.titik[a][1]];
    total += Math.max(0, 1 - selisihArah(vp, vt) / toleransi);
  }
  return total / tulang.length;
}

export const PENILAIAN = [[0.85, "SEMPURNA", 300], [0.70, "BAGUS", 200], [0.55, "LUMAYAN", 100], [0, "MELESET", 0]];
export function nilaiKeLabel(m) {
  for (const [batas, label, poin] of PENILAIAN) if (m >= batas) return [label, poin];
  return ["MELESET", 0];
}

export function bintangDariSkor(skor, level) {
  const r = skor / (level.jumlahPose * 300);
  return r >= 0.8 ? 3 : r >= 0.55 ? 2 : r >= 0.3 ? 1 : 0;
}

export function campur(k1, k2, t) {
  const o = {};
  for (const n in k1) o[n] = [k1[n][0] + (k2[n][0] - k1[n][0]) * t, k1[n][1] + (k2[n][1] - k1[n][1]) * t];
  return o;
}

/** Penari virtual yang mengikuti jadwal level (mode demo, tanpa kamera). */
export function kerangkaDemo(level, waktu, akurasi = 0.9, seed = 3) {
  const rnd = rng(seed + Math.floor(waktu * 2));
  let sebelum = POSE.Siap.titik;
  for (let i = 0; i < level.jadwal.length; i++) {
    const mulai = level.jadwal[i] - level.detikKetukan * 1.2;
    if (waktu < mulai) break;
    const sasaran = POSE[level.urutan[i]].titik;
    const acak = rng(seed * 1000 + i);
    const sampai = acak() > (1 - akurasi) * 2.5 ? 1 : 0.45 + acak() * 0.4;    // kadang "kurang niat"
    let u = Math.min(sampai, (waktu - mulai) / (level.detikKetukan * 0.9));
    if (sampai === 1) u = u * u * (3 - 2 * u);                                 // smoothstep
    sebelum = campur(sebelum, sasaran, u);
  }
  const goyang = (1 - akurasi) * 0.08;
  const ayun = 0.015 * Math.sin(waktu * 2 * Math.PI / level.detikKetukan);
  const o = {};
  for (const [n, [x, y]] of Object.entries(sebelum)) {
    o[n] = [x + (rnd() * 2 - 1) * goyang + ayun, y + (rnd() * 2 - 1) * goyang];
  }
  return o;
}
