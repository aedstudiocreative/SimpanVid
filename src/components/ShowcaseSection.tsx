import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { PlatformId } from '../types/media';
import { PlatformIcon } from './PlatformIcon';

interface PlatformCardData {
  id: Exclude<PlatformId, 'unknown'>;
  name: string;
  capability: string;
}

const ALL_PLATFORMS: PlatformCardData[] = [
  { id: 'youtube', name: 'YouTube', capability: 'Video 4K · Shorts · MP3' },
  { id: 'tiktok', name: 'TikTok', capability: 'Video HD · Audio MP3' },
  { id: 'instagram', name: 'Instagram', capability: 'Reels · Post · Audio' },
  { id: 'facebook', name: 'Facebook', capability: 'Watch · Reels · MP3' },
  { id: 'x', name: 'X (Twitter)', capability: 'Video HD · GIF · MP3' },
  { id: 'reddit', name: 'Reddit', capability: 'Video & Audio · MP3' },
  { id: 'vimeo', name: 'Vimeo', capability: 'Video hingga 4K · MP3' },
  { id: 'dailymotion', name: 'Dailymotion', capability: 'Video Full HD · MP3' },
  { id: 'pinterest', name: 'Pinterest', capability: 'Video Pin · Klip MP4' },
  { id: 'threads', name: 'Threads', capability: 'Video Post · Audio' },
  { id: 'soundcloud', name: 'SoundCloud', capability: 'Trek Audio · MP3 320k' },
  { id: 'direct', name: 'Tautan Langsung', capability: '.mp4 · .webm · .mov · .mp3' },
];

const FAQ_ITEMS = [
  {
    q: 'Apakah SimpanVid benar-benar bebas iklan dan pop-up?',
    a: 'Ya. Tidak ada banner iklan, pengalihan tab baru, ataupun pop-up tersembunyi. Fokus antarmuka hanya pada proses pemeriksaan, konversi, dan pengunduhan video.',
  },
  {
    q: 'Bagaimana cara mengunduh audio sebagai MP3 dari tautan video?',
    a: 'Tempel tautan video di halaman Pengunduh lalu tekan Ambil Video. Setelah pratinjau muncul, tekan langsung tombol Unduh MP3 untuk mengekstrak audio jernih (hingga 320 kbps).',
  },
  {
    q: 'Resolusi apa saja yang didukung?',
    a: 'Tersedia pilihan mulai dari 360p, 480p, 720p (HD), 1080p (Full HD), 1440p (2K), hingga 2160p (4K), serta opsi Resolusi Asli yang mempertahankan dimensi sumber.',
  },
  {
    q: 'Format video dan audio apa yang bisa dikonversi?',
    a: 'Konversi video mendukung MP4, WebM, MKV, MOV, AVI, dan GIF. Ekstraksi maupun konversi audio mendukung MP3, M4A, WAV, dan FLAC dengan pilihan bitrate hingga 320 kbps.',
  },
  {
    q: 'Bagaimana cara mengunduh banyak video sekaligus?',
    a: 'Buka tab Unduh Batch pada navigasi bawah, tempel hingga 20 tautan (satu tautan per baris), atur format dan resolusi default, lalu periksa semua tautan. Berkas yang selesai dapat disimpan satu per satu atau dikemas menjadi satu file ZIP.',
  },
];

export function ShowcaseSection() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
      {/* Compact stacked supported platforms grid replacing wide strip & all illustrations */}
      <div className="border-t border-slate-200 pt-10 dark:border-slate-800">
        <div className="text-center">
          <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 sm:text-2xl dark:text-white">
            Platform &amp; sumber yang didukung
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
            Tempel tautan dari layanan media sosial favorit Anda atau tautan video langsung untuk diunduh sebagai video hingga 4K maupun audio MP3.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {ALL_PLATFORMS.map((platform) => (
            <div
              key={platform.id}
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700"
            >
              <PlatformIcon platform={platform.id} className="h-8 w-8 shrink-0" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                {platform.name}
              </h3>
              <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">
                {platform.capability}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Quiet FAQ accordion */}
      <div className="mx-auto mt-16 max-w-3xl">
        <h2 className="text-2xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
          Pertanyaan yang sering diajukan
        </h2>
        <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-slate-900 transition-colors hover:text-[#0B5FFF] dark:text-white dark:hover:text-blue-400"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
