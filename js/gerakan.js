// Penghitung repetisi berbasis sudut sendi (port dari gerakan.py).
// Mesin keadaan dengan dua ambang (histeresis) supaya hitungan tidak "bergetar".
import { hitungSudut, BAHU_KIRI, BAHU_KANAN, SIKU_KIRI, SIKU_KANAN, PERGELANGAN_KIRI, PERGELANGAN_KANAN,
         PINGGUL_KIRI, PINGGUL_KANAN, LUTUT_KIRI, LUTUT_KANAN, PERGELANGAN_KAKI_KIRI,
         PERGELANGAN_KAKI_KANAN } from "./kamera.js";

export const GERAKAN = {
  tangan: {   // angkat kedua tangan ke atas kepala (bisa sambil duduk)
    nama: "Angkat tangan",
    sendi: [[PINGGUL_KIRI, BAHU_KIRI, SIKU_KIRI], [PINGGUL_KANAN, BAHU_KANAN, SIKU_KANAN]],
    awal: 45, puncak: 140,
    petunjuk: ["Angkat kedua tangan!", "Turunkan tangan"],
  },
  squat: {    // jongkok-berdiri
    nama: "Squat",
    sendi: [[PINGGUL_KIRI, LUTUT_KIRI, PERGELANGAN_KAKI_KIRI], [PINGGUL_KANAN, LUTUT_KANAN, PERGELANGAN_KAKI_KANAN]],
    awal: 160, puncak: 100,
    petunjuk: ["Turun... tekuk lutut", "Berdiri tegak lagi"],
  },
  curl: {     // tekuk siku (seperti angkat botol minum)
    nama: "Bicep curl",
    sendi: [[BAHU_KIRI, SIKU_KIRI, PERGELANGAN_KIRI], [BAHU_KANAN, SIKU_KANAN, PERGELANGAN_KANAN]],
    awal: 150, puncak: 60,
    petunjuk: ["Tekuk siku", "Luruskan lengan"],
  },
};

export class PenghitungGerakan {
  constructor(jenis = "tangan", visMin = 0.5) {
    this.cfg = GERAKAN[jenis];
    this.jenis = jenis;
    this.visMin = visMin;
    this.jumlah = 0;
    this.fase = "awal";
    this.sudut = null;     // sudut yang sudah dihaluskan
    this.progres = 0;      // 0 = posisi awal, 1 = posisi puncak
  }

  get petunjuk() { return this.cfg.petunjuk[this.fase === "awal" ? 0 : 1]; }

  ukurSudut(t) {
    const semua = [];
    for (const [a, b, c] of this.cfg.sendi) {
      if (Math.min(t[a].visibility, t[b].visibility, t[c].visibility) >= this.visMin) semua.push(hitungSudut(t[a], t[b], t[c]));
    }
    return semua.length ? semua.reduce((x, y) => x + y) / semua.length : null;
  }

  /** Masukkan 33 titik pose satu frame. true tepat saat 1 repetisi selesai. */
  update(titik) {
    const s = this.ukurSudut(titik);
    return s === null ? false : this.updateSudut(s);
  }

  updateSudut(sudut) {
    this.sudut = this.sudut === null ? sudut : 0.6 * this.sudut + 0.4 * sudut;   // EMA: halus
    const { awal, puncak } = this.cfg;
    this.progres = Math.min(Math.max((this.sudut - awal) / (puncak - awal), 0), 1);
    if (this.fase === "awal" && this.progres >= 1) this.fase = "puncak";
    else if (this.fase === "puncak" && this.progres <= 0) {
      this.fase = "awal";
      this.jumlah++;
      return true;
    }
    return false;
  }
}
