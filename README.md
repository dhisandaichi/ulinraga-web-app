# Exergame Web: Bergerak Sambil Main

Versi browser dari exergame Python di folder `kode/`. Mobile-first, jalan di HP maupun laptop,
tanpa install dan tanpa GPU: MediaPipe Pose berjalan di CPU lewat WebAssembly, langsung di perangkat pemain.

| Halaman | Port dari | Isi |
|---|---|---|
| `index.html` | – | Beranda, panduan singkat, **cek kamera & posisi** (bagian tubuh yang terlihat) |
| `joged.html` | `11_joged_ceria.py` + `joged_pose.py` | Game tari 3 level, simpan otomatis, opsi, mode demo |
| `tangkap.html` | `09_exergame_tangkap_bakpia.py` | Tangkap kue 60 detik, combo, mode sentuh |
| `balon.html` | `10_exergame_pompa_balon.py` + `gerakan.py` | Hitung repetisi angkat tangan / squat / curl |

## Fitur ramah pengguna
- **Tutorial bergeser** di tiap game (muncul otomatis saat pertama main, bisa dibuka lagi kapan saja).
- **Tata letak potret dan lanskap**: HP tegak, HP miring, atau laptop.
- **Pilih menu dengan tangan**: arahkan tangan ke tombol, tahan ±1 detik (berguna saat berdiri 2 m dari HP).
- Layar persiapan di Joged Ceria: mulai otomatis begitu kepala, bahu, pinggul (dan lutut untuk level 3) terlihat.
- Mode tanpa kamera: sentuh/mouse (Tangkap), ketuk = 1 repetisi (Balon), penari otomatis (Joged).
- File video bisa dipakai sebagai "pemain" (Opsi lanjutan).
- Layar tidak mati selama main (Wake Lock), getar ringan di HP, rekor tersimpan di `localStorage`.

## Jalankan di laptop sendiri
Kamera browser hanya jalan di **HTTPS atau localhost**:
```bash
cd web
python -m http.server 8000
# buka http://localhost:8000
```
Untuk mencoba di HP lewat Wi-Fi yang sama, butuh HTTPS (deploy dulu, atau pakai tunnel seperti `npx localtunnel --port 8000`).

## Deploy (situs statis, tanpa build)
- **Netlify**: drag-and-drop folder `web/` ke https://app.netlify.com/drop, atau `npx netlify-cli deploy --dir . --prod`. Konfigurasi di `netlify.toml`.
- **Vercel**: `npx vercel --prod` dari dalam folder `web/`. Konfigurasi di `vercel.json`.
- GitHub Pages / Cloudflare Pages juga bisa: cukup sajikan folder ini apa adanya.

## Isi folder
```
web/
├─ index.html, joged.html, tangkap.html, balon.html
├─ css/style.css
├─ js/kamera.js      ← pengganti utils.py: kamera, MediaPipe, kanvas responsif
├─ js/ui.js          ← panel, tutorial, kursor tangan, wake lock
├─ js/suara.js       ← bunyi & musik dari rumus (Web Audio), tanpa file lagu
├─ js/gerakan.js, js/joged_pose.js   ← port 1:1 dari versi Python
├─ js/joged.js, js/tangkap.js, js/balon.js
├─ vendor/mediapipe/ ← @mediapipe/tasks-vision 1.2.3 (Apache-2.0), di-host sendiri: tidak tergantung CDN
├─ models/pose_landmarker_lite.task (5,8 MB)
└─ netlify.toml, vercel.json, manifest.webmanifest, icons/
```
Total sekitar 21 MB (sebagian besar WASM MediaPipe), diunduh sekali lalu tersimpan di cache browser.

## Python → JavaScript (bahan slide)
| Python | Web |
|---|---|
| `cv2.VideoCapture(0)` | `navigator.mediaDevices.getUserMedia()` |
| `cv2.flip(frame, 1)` | landmark `x = 1 - x`, video digambar dengan `scale(-1, 1)` |
| `vision.PoseLandmarker` (Tasks API) | `PoseLandmarker` dari `@mediapipe/tasks-vision`, `delegate: "CPU"` |
| `detect_for_video(img, ms)` | `detectForVideo(video, performance.now())` |
| `pygame` game loop | `requestAnimationFrame` + Canvas 2D |
| NumPy → `pygame.sndarray` | `Float32Array` → `AudioBuffer` (Web Audio) |
| `simpan_joged.json` | `localStorage` |

## Perjanjian Lisensi & privasi
`eula.html` berisi Perjanjian Lisensi Pengguna Akhir dan Pemberitahuan Privasi (Indonesia + English), merujuk UU PDP No. 27/2022.
Sebelum pertama kali main atau menyalakan kamera, pemain harus mencentang dua hal (sudah membaca & setuju; 18+ atau didampingi orang tua/wali).
Persetujuan disimpan di `localStorage` bersama versinya (`VERSI_EULA` di `js/ui.js`): naikkan versi kalau isi perjanjian berubah agar pemain ditanya lagi.
Persetujuan bisa ditarik di bagian bawah `eula.html`. Dokumen ini templat komunitas, bukan nasihat hukum.

### Ringkasan privasi
Gambar kamera diproses di browser dan tidak diunggah. Pustaka MediaPipe dapat mengirim statistik pemakaian
anonim (bukan gambar) ke Google; lihat README paket `@mediapipe/tasks-vision`.
