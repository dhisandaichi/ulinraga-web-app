// Suara buatan sendiri dengan Web Audio (pengganti NumPy + pygame.mixer).
// Tidak ada file lagu: semua bunyi dihitung dari rumus gelombang sinus.
export const RATE = 22050;
let ac = null;
let nyala = true;

export function audio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
  }
  if (ac.state === "suspended") ac.resume();   // HP: audio baru boleh bunyi setelah layar disentuh
  return ac;
}

export function setSuara(on) { nyala = on; }

/** Nada dengan beberapa harmonik dan peluruhan eksponensial (sama seperti _nada di Python). */
export function nada(frek, durasi, volume = 0.3, harmonik = [1.0, 0.4, 0.2], luruh = 6.0) {
  const n = Math.floor(RATE * durasi);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let g = 0;
    for (let h = 0; h < harmonik.length; h++) g += harmonik[h] * Math.sin(2 * Math.PI * frek * (h + 1) * t);
    out[i] = g * Math.exp(-luruh * t) * volume;
  }
  return out;
}

export function gabung(...bagian) {
  const n = bagian.reduce((s, b) => s + b.length, 0);
  const out = new Float32Array(n);
  let i = 0;
  for (const b of bagian) { out.set(b, i); i += b.length; }
  return out;
}

export function keBuffer(data) {
  const a = audio();
  if (!a) return null;
  const buf = a.createBuffer(1, data.length, RATE);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) ch[i] = Math.max(-1, Math.min(1, data[i]));
  return buf;
}

/** Mainkan buffer. Kembalikan source-nya (bisa di-stop). */
export function mainkan(buf, offset = 0) {
  if (!nyala || !buf) return null;
  const a = audio();
  if (!a) return null;
  const src = a.createBufferSource();
  src.buffer = buf;
  src.connect(a.destination);
  src.start(0, offset);
  return src;
}

/** Pembangkit angka acak dengan seed (supaya lagu selalu sama). */
export function rng(seed) {
  let s = seed >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.normal = () => Math.sqrt(-2 * Math.log(f() + 1e-12)) * Math.cos(2 * Math.PI * f());
  f.int = (a, b) => a + Math.floor(f() * (b - a));
  return f;
}
