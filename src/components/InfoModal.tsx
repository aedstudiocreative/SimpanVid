import { Loader2, RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getApiBaseUrl, setApiBaseUrl } from '../lib/api';
import {
  isNativeAndroidEngine,
  nativeGetVersion,
  nativeUpdateEngine,
} from '../lib/nativeEngine';

export type InfoDocId = 'tentang' | 'syarat' | 'privasi';

interface InfoModalProps {
  activeDoc: InfoDocId | null;
  onSelectDoc: (doc: InfoDocId) => void;
  onClose: () => void;
}

const TABS: Array<{ id: InfoDocId; label: string }> = [
  { id: 'tentang', label: 'Tentang Aplikasi' },
  { id: 'syarat', label: 'Syarat & Ketentuan' },
  { id: 'privasi', label: 'Kebijakan & Privasi' },
];

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';

export function InfoModal({ activeDoc, onSelectDoc, onClose }: InfoModalProps) {
  const [serverUrl, setServerUrl] = useState('');
  const [serverMsg, setServerMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [engineVersion, setEngineVersion] = useState<string | null>(null);
  const [updatingEngine, setUpdatingEngine] = useState(false);
  const [engineMsg, setEngineMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const isNative = isNativeAndroidEngine();

  useEffect(() => {
    if (!activeDoc) return;
    setServerUrl(getApiBaseUrl());
    setServerMsg(null);
    setEngineMsg(null);
    if (isNative) {
      void nativeGetVersion()
        .then((info) => setEngineVersion(info.ytdlpVersion))
        .catch(() => setEngineVersion('terpasang'));
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeDoc, onClose]);

  function handleSaveServerUrl() {
    const trimmed = serverUrl.trim().replace(/\/+$/, '');
    if (!trimmed) {
      setApiBaseUrl('');
      setServerUrl('');
      setServerMsg({ type: 'ok', text: 'Dikembalikan ke server bawaan aplikasi.' });
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setServerMsg({ type: 'error', text: 'Gunakan alamat yang diawali http:// atau https://.' });
        return;
      }
      setApiBaseUrl(trimmed);
      setServerUrl(trimmed);
      setServerMsg({ type: 'ok', text: 'Alamat server backend disimpan untuk perangkat ini.' });
    } catch {
      setServerMsg({ type: 'error', text: 'Format URL server tidak valid. Contoh: https://api.domainanda.com' });
    }
  }

  function handleResetServerUrl() {
    setApiBaseUrl('');
    setServerUrl('');
    setServerMsg({ type: 'ok', text: 'Pengaturan server direset ke bawaan.' });
  }

  async function handleUpdateNativeEngine() {
    setUpdatingEngine(true);
    setEngineMsg(null);
    try {
      const res = await nativeUpdateEngine();
      setEngineVersion(res.ytdlpVersion);
      setEngineMsg({
        type: 'ok',
        text:
          res.status === 'ALREADY_UP_TO_DATE'
            ? `Mesin yt-dlp sudah versi terbaru (${res.ytdlpVersion}).`
            : `Mesin yt-dlp berhasil diperbarui ke ${res.ytdlpVersion}.`,
      });
    } catch (err) {
      setEngineMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui mesin yt-dlp.',
      });
    } finally {
      setUpdatingEngine(false);
    }
  }

  if (!activeDoc) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#03060C]/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Informasi Aplikasi"
    >
      <div
        className="sv-glass flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {TABS.find((t) => t.id === activeDoc)?.label}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela informasi"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive tab bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 px-5 py-2 dark:border-slate-800/80">
          {TABS.map((tab) => {
            const active = activeDoc === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectDoc(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-500/15 text-[#1D6BFF] ring-1 ring-sky-400/30 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {activeDoc === 'tentang' && (
            <>
              <p>
                <strong className="text-slate-900 dark:text-white">SimpanVid</strong> adalah aplikasi web pengunduh dan konverter media yang dikembangkan oleh{' '}
                <strong className="text-slate-900 dark:text-white">Aed Studio Creative</strong> untuk membantu Anda menyimpan dan mengonversi video maupun audio dengan cepat, rapi, serta bebas dari iklan pop-up.
              </p>
              <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Fitur Utama
                </h3>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    Dukungan pemeriksaan tautan dari 12 platform &amp; sumber media (YouTube, TikTok, Instagram, Facebook, X, Reddit, Vimeo, Dailymotion, Pinterest, Threads, SoundCloud, dan tautan langsung).
                  </li>
                  <li>Pilihan resolusi video fleksibel mulai dari 360p hingga 4K (2160p).</li>
                  <li>Tombol cepat <strong>Unduh sebagai MP3</strong> dengan pilihan bitrate hingga 320 kbps.</li>
                  <li>Mode <strong>Unduh Batch</strong> hingga 20 tautan sekaligus dengan opsi ekspor arsip ZIP.</li>
                  <li><strong>Konverter File Lokal</strong> untuk MP4, WebM, MKV, MOV, AVI, GIF, MP3, M4A, WAV, dan FLAC lengkap dengan potong durasi dan atur frame rate.</li>
                  <li>Antarmuka responsif untuk ponsel dan desktop dengan dukungan mode terang dan gelap.</li>
                </ul>
              </div>
              {isNative && (
                <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Mesin Unduh Lokal (Tanpa Server)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Unduhan berjalan langsung di perangkat ini menggunakan mesin yt-dlp &amp; ffmpeg bawaan APK. Hasil otomatis tersimpan di folder <strong>Downloads/SimpanVid</strong> tanpa perlu server atau cookies.
                    {engineVersion && (
                      <>
                        {' '}Versi aktif: <code className="font-mono">{engineVersion}</code>.
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={updatingEngine}
                    onClick={() => void handleUpdateNativeEngine()}
                    className="sv-btn-primary inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold disabled:opacity-60"
                  >
                    {updatingEngine ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>{updatingEngine ? 'Memperbarui...' : 'Perbarui Mesin yt-dlp'}</span>
                  </button>
                  {engineMsg && (
                    <p
                      className={`text-xs font-medium ${
                        engineMsg.type === 'ok'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {engineMsg.text}
                    </p>
                  )}
                </div>
              )}

              {!isNative && (
              <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Server Backend (APK)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Opsional. Biarkan kosong untuk memakai server bawaan atau <code>VITE_API_BASE_URL</code>. Isi dengan alamat server Anda sendiri (Cobalt/Piped/Invidious/yt-dlp) jika menggunakan mode web terpisah.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={serverUrl}
                    onChange={(e) => {
                      setServerUrl(e.target.value);
                      if (serverMsg) setServerMsg(null);
                    }}
                    placeholder="https://api.domainanda.com"
                    aria-label="URL Server Backend"
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B5FFF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:bg-slate-950"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveServerUrl}
                      className="sv-btn-primary inline-flex h-9 items-center justify-center rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={handleResetServerUrl}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                {serverMsg && (
                  <p
                    className={`text-xs font-medium ${
                      serverMsg.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {serverMsg.text}
                  </p>
                )}
              </div>
              )}

              <p className="border-t border-sky-200/60 pt-4 text-xs text-slate-500 dark:border-sky-300/12 dark:text-slate-400">
                Versi <span className="font-mono font-medium text-slate-700 dark:text-sky-200">v{APP_VERSION}</span> · Dikelola oleh Aed Studio Creative · Riwayat unduhan disimpan lokal pada peramban Anda.
              </p>
            </>
          )}

          {activeDoc === 'syarat' && (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Berlaku sejak {new Date().getFullYear()} · SimpanVid | Aed Studio Creative
              </p>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  1. Penggunaan yang Diizinkan
                </h3>
                <p>
                  Layanan ini ditujukan untuk keperluan pribadi, pengarsipan legal, atau pengunduhan konten yang Anda miliki haknya, berlisensi terbuka, maupun telah mendapat izin dari pemilik hak cipta.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  2. Hak Cipta &amp; Tanggung Jawab Pengguna
                </h3>
                <p>
                  Pengguna bertanggung jawab penuh atas setiap tautan, berkas, dan konten yang diproses melalui SimpanVid. Aplikasi ini tidak menghosting atau mendistribusikan ulang konten berhak cipta milik pihak ketiga.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  3. Ketersediaan Layanan &amp; Pembatasan Pihak Ketiga
                </h3>
                <p>
                  Beberapa platform media sosial dapat membatasi akses otomatis, mengubah format aliran, atau meminta verifikasi akun. SimpanVid disediakan sebagaimana adanya tanpa jaminan ketersediaan tanpa gangguan pada seluruh tautan eksternal.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  4. Penggunaan yang Dilarang
                </h3>
                <p>
                  Dilarang menyalahgunakan layanan untuk menyerang infrastruktur server, mengakses jaringan internal, melanggar hukum yang berlaku, atau mengunggah berkas berbahaya.
                </p>
              </div>
              <p className="border-t border-sky-200/60 pt-4 text-xs text-slate-500 dark:border-sky-300/12 dark:text-slate-400">
                Dikelola oleh Aed Studio Creative · Riwayat unduhan disimpan lokal pada peramban Anda.
              </p>
            </>
          )}

          {activeDoc === 'privasi' && (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Diperbarui {new Date().getFullYear()} · SimpanVid | Aed Studio Creative
              </p>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  1. Tanpa Iklan &amp; Tanpa Pelacakan Pihak Ketiga
                </h3>
                <p>
                  SimpanVid tidak memasang jaringan iklan, pop-up, maupun pelacak perilaku lintas situs.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  2. Pemrosesan Berkas Sementara
                </h3>
                <p>
                  Video, audio, dan berkas unggahan lokal hanya disimpan sementara selama proses konversi atau pengunduhan berlangsung dengan nama acak di server, kemudian dihapus otomatis dalam waktu sekitar 30 menit.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  3. Keamanan Cookies Opsional
                </h3>
                <p>
                  Jika Anda mengunggah atau menempel berkas <code>cookies.txt</code> secara opsional untuk melewati verifikasi anti-bot pada sesi Anda, berkas tersebut disimpan secara terisolasi khusus sesi Anda (izin akses terbatas), tidak dibagikan ke pengguna lain, dapat dihapus kapan saja melalui tombol <strong>Hapus cookies</strong>, dan kedaluwarsa otomatis setelah 30 menit.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  4. Riwayat Lokal di Peramban
                </h3>
                <p>
                  Daftar riwayat unduhan dan preferensi tema (terang/gelap) hanya disimpan di penyimpanan lokal peramban (<code>localStorage</code>) perangkat Anda dan dapat dihapus kapan saja dari menu <strong>Riwayat</strong>.
                </p>
              </div>
              <p className="border-t border-sky-200/60 pt-4 text-xs text-slate-500 dark:border-sky-300/12 dark:text-slate-400">
                Dikelola oleh Aed Studio Creative · Riwayat unduhan disimpan lokal pada peramban Anda.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
