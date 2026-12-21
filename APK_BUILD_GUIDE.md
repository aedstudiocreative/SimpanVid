# Panduan Build APK SimpanVid (100% Tanpa Server & Tanpa Cookies)

Versi APK Android **SimpanVid** kini menanamkan mesin **`yt-dlp` + `ffmpeg`** langsung di dalam aplikasi menggunakan `youtubedl-android` (`0.18.1`). Artinya:

- **Tidak butuh server berbayar** dan tidak butuh hosting backend (Vercel/VPS).
- **Tidak butuh `cookies.txt`** untuk pengguna awam, karena unduhan memakai koneksi internet HP masing-masing.
- File hasil unduhan (video hingga **4K** maupun **MP3**) otomatis tersimpan di folder **`Downloads/SimpanVid`**.
- **Bisa di-build langsung dari HP** lewat GitHub Actions (gratis).

---

## Langkah Build APK dari HP (via GitHub)

1. **Upload kode proyek ini ke GitHub** (buat repositori baru, lalu unggah/push seluruh isi proyek ini termasuk folder `native-android/` dan `.github/workflows/build-apk.yml`).
2. Buka repositori Anda di browser HP → masuk ke tab **Actions**.
3. Pilih workflow **`Build SimpanVid APK (Tanpa Server)`**.
4. Ketuk tombol **Run workflow** → konfirmasi **Run workflow**.
5. Tunggu sekitar **4–8 menit** sampai muncul tanda centang hijau (✓).
6. Ketuk hasil run tersebut → gulir ke bawah ke bagian **Artifacts** → unduh **`SimpanVid-APK-TanpaServer`**.
7. Ekstrak file `.zip` yang diunduh, lalu instal **`app-debug.apk`** di HP Android Anda.

*(Catatan: Anda tidak perlu mengisi secret `VITE_API_BASE_URL` sama sekali.)*

---

## Fitur Pembaruan Mesin di Dalam APK

Jika di kemudian hari YouTube/TikTok/Instagram mengubah sistemnya sehingga unduhan gagal:

1. Buka aplikasi **SimpanVid** di HP.
2. Gulir ke footer → ketuk **Tentang Aplikasi**.
3. Ketuk tombol **Perbarui Mesin yt-dlp**.

Mesin di dalam HP akan langsung diperbarui ke rilis stabil terbaru tanpa perlu build ulang APK.

---

## Catatan Teknis

- **Versi Android minimum:** Android 7.0 (API 24).
- **Arsitektur HP didukung:** `arm64-v8a` dan `armeabi-v7a` (mencakup hampir seluruh HP Android).
- **Ukuran APK:** Sekitar ±70–110 MB karena membawa biner Python, `yt-dlp`, dan `ffmpeg` langsung di dalam APK.
- **Perizinan:** Di Android 10 ke atas menggunakan `MediaStore` (`Downloads/SimpanVid`) tanpa meminta izin penyimpanan luas.
- **File plugin native:** `native-android/SimpanVidNativePlugin.java`, `native-android/MainActivity.java`, dan `native-android/patch-android.mjs`.
- **Mode web:** Ketika dibuka di browser biasa (bukan APK), aplikasi tetap otomatis memakai server Express `server.ts`.
