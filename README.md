# SimpanVid

**SimpanVid** adalah aplikasi pengunduh video media sosial dan konverter format multimedia yang bersih, cepat, responsif, dan **bebas iklan pop-up** — dikembangkan oleh **Aed Studio Creative**.

Mendukung dua mode penggunaan:
1. **APK Android (100% Tanpa Server & Tanpa Cookies)** — menanamkan mesin `yt-dlp` + `ffmpeg` langsung di dalam perangkat menggunakan [`youtubedl-android`](https://github.com/junkfood02/youtubedl-android) (`0.18.1`).
2. **Aplikasi Web (Full-Stack)** — antarmuka React + Vite dengan backend Express (`server.ts`), `ffmpeg`/`ffprobe`, dan dukungan multi-provider (`Cobalt`, `Piped`, `Invidious`, `yt-dlp`).

---

## Fitur Utama

- **12 Platform & Sumber Media:** YouTube, TikTok, Instagram, Facebook, X (Twitter), Reddit, Vimeo, Dailymotion, Pinterest, Threads, SoundCloud, dan tautan media langsung (`.mp4`, `.webm`, `.mov`, `.mp3`, dll.).
- **Resolusi hingga 4K (2160p):** Pilihan fleksibel `Asli`, `4K (2160p)`, `2K (1440p)`, `1080p`, `720p`, `480p`, hingga `360p`.
- **Unduh sebagai MP3 (1 Klik):** Ekstraksi audio cepat dengan pilihan bitrate hingga `320 kbps`.
- **Unduh Batch:** Proses hingga **20 tautan sekaligus** (ekspor **ZIP** tersedia pada mode web; pada APK setiap berkas langsung tersimpan otomatis ke perangkat).
- **Konverter Format:** Mendukung **MP4, WebM, MKV, MOV, AVI, MP3, M4A, WAV, FLAC, dan GIF** lengkap dengan pemotongan durasi (`MM:SS`), pilihan FPS, bitrate audio, dan opsi bisukan video.
- **Riwayat Lokal & Tema:** Daftar riwayat tersimpan di `localStorage` perangkat Anda, lengkap dengan tombol mode terang/gelap.
- **Navigasi Bawah Responsif:** Nyaman digunakan di ponsel maupun desktop (`Pengunduh`, `Unduh Batch`, `Konverter`, `Riwayat`).
- **Tanpa Iklan & Transparan:** Dilengkapi halaman **Tentang Aplikasi**, **Syarat & Ketentuan**, serta **Kebijakan & Privasi**.

---

## Build APK Android via GitHub Actions (Tanpa Server)

Anda bisa membuat APK **langsung dari HP** lewat browser tanpa komputer dan tanpa server berbayar:

1. Unggah/push repositori ini ke GitHub.
2. Buka tab **Actions** pada repositori Anda.
3. Pilih workflow **`Build SimpanVid APK (Tanpa Server)`**.
4. Ketuk **Run workflow** → konfirmasi **Run workflow**.
5. Tunggu hingga selesai (±4–8 menit), lalu unduh artifact **`SimpanVid-APK-TanpaServer`**.
6. Ekstrak file `.zip` dan instal **`app-debug.apk`** di HP Android Anda.

**Keunggulan mode APK ini:**
- Tidak memerlukan server backend maupun `VITE_API_BASE_URL`.
- Tidak meminta `cookies.txt` kepada pengguna karena unduhan menggunakan koneksi internet HP masing-masing.
- Hasil otomatis tersimpan di folder **`Downloads/SimpanVid`** (Android 10+ memakai `MediaStore` tanpa izin penyimpanan luas).
- Mendukung **pembaruan mesin `yt-dlp` langsung dari dalam aplikasi** melalui **Tentang Aplikasi → Perbarui Mesin yt-dlp**.

Panduan lengkap tersedia di [`APK_BUILD_GUIDE.md`](./APK_BUILD_GUIDE.md).

---

## Menjalankan Secara Lokal (Mode Web)

### Prasyarat
- **Node.js 22+**
- **`ffmpeg`** dan **`ffprobe`** terpasang di `PATH` sistem
- *(Opsional)* **`yt-dlp`** terpasang di `PATH` atau melalui variabel lingkungan `YTDLP_PATH`

### Instalasi & Jalankan

```bash
npm install
npm run dev
```

Aplikasi berjalan di `http://localhost:3000`.

### Build Produksi

```bash
npm run build
npm run start
```

### Variabel Lingkungan Opsional (`.env`)

Salin `.env.example` menjadi `.env` jika ingin mengonfigurasi provider ekstraksi tanpa cookies di sisi server:

| Variabel | Keterangan |
| :--- | :--- |
| `COBALT_API_URL` | URL instance Cobalt mandiri (opsional) |
| `COBALT_API_KEY` | API key untuk instance Cobalt (opsional) |
| `PIPED_API_URL` | URL instance Piped untuk YouTube tanpa cookies (opsional) |
| `INVIDIOUS_API_URL` | URL instance Invidious untuk YouTube tanpa cookies (opsional) |
| `YTDLP_PATH` | Path kustom biner `yt-dlp` (opsional) |
| `YTDLP_COOKIES_PATH` | Path berkas `cookies.txt` khusus sisi server/admin (opsional) |
| `ALLOWED_ORIGINS` | Daftar origin CORS tambahan dipisahkan koma (opsional) |
| `VITE_API_BASE_URL` | URL server backend jika frontend dipisah (opsional) |

> **Catatan Hosting:** Frontend saja dapat di-deploy ke layanan statis seperti Vercel, namun backend `server.ts` membutuhkan server/container yang mendukung `ffmpeg` dan `yt-dlp` (seperti Docker/VPS/Railway/Render/Fly.io). Untuk penggunaan tanpa server sama sekali, gunakan mode **APK Android**.

---

## Struktur Proyek

```text
├── .github/workflows/
│   └── build-apk.yml                # Workflow GitHub Actions (Java 21 + Capacitor 7)
├── native-android/
│   ├── MainActivity.java            # Registrasi plugin Capacitor native
│   ├── SimpanVidNativePlugin.java   # Bridge youtubedl-android (0.18.1) + ffmpeg
│   └── patch-android.mjs            # Patch otomatis Gradle & AndroidManifest saat build
├── public/
│   └── manifest.json                # Web App Manifest
├── server/
│   ├── jobs.ts                      # Antrean job, unggahan sementara, pembersihan 30 menit
│   ├── media.ts                     # Ekstraksi multi-provider, yt-dlp, ffmpeg/ffprobe
│   └── security.ts                  # Validasi SSRF, safeFetch, sanitasi nama berkas
├── src/
│   ├── components/                  # Header, BottomNav, Single, Batch, Converter, History, InfoModal
│   ├── lib/                         # api.ts, nativeEngine.ts, download.ts, constants.ts, history.ts
│   └── types/                       # Definisi tipe TypeScript
├── server.ts                        # Server Express + Vite middleware + CORS allowlist
├── capacitor.config.ts              # Konfigurasi Capacitor Android
├── APK_BUILD_GUIDE.md               # Panduan build APK dari HP via GitHub
└── .env.example                     # Contoh variabel lingkungan
```

---

## Tanggung Jawab & Hak Cipta

SimpanVid ditujukan untuk penggunaan pribadi, pengarsipan legal, serta konten yang Anda miliki haknya atau berlisensi terbuka. Pengguna bertanggung jawab penuh atas setiap tautan dan berkas yang diproses.

---

© **SimpanVid | Aed Studio Creative**
