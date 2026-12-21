import { ArrowUpRight, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes, formatRelativeDate } from '../lib/constants';
import type { HistoryItem } from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';

interface HistoryViewProps {
  items: HistoryItem[];
  onReuseUrl: (url: string) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onStartDownloading: () => void;
}

export function HistoryView({
  items,
  onReuseUrl,
  onRemoveItem,
  onClearAll,
  onStartDownloading,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filterSource, setFilterSource] = useState<'all' | 'url' | 'konverter'>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filterSource !== 'all' && item.source !== filterSource) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.platformLabel.toLowerCase().includes(q) ||
        item.format.toLowerCase().includes(q) ||
        (item.url && item.url.toLowerCase().includes(q))
      );
    });
  }, [items, query, filterSource]);

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline-balance text-3xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
            Riwayat Aktivitas
          </h1>
          <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">
            Catatan unduhan dan konversi disimpan secara lokal di peramban Anda.
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-slate-600 dark:text-slate-400">Hapus semua?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="inline-flex h-8 items-center rounded-md bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Ya, Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex h-8 items-center rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:text-red-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-900 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Semua</span>
              </button>
            )}
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Interactive segmented filter tabs */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'url', label: 'Dari Tautan' },
              { id: 'konverter', label: 'Konverter Lokal' },
            ].map((tab) => {
              const active = filterSource === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterSource(tab.id as 'all' | 'url' | 'konverter')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul, platform, format..."
              aria-label="Cari riwayat"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B5FFF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-slate-300 bg-white/60 px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Belum ada riwayat unduhan
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Setiap video yang Anda unduh atau konversi akan tercatat di sini agar mudah ditemukan kembali.
          </p>
          <button
            type="button"
            onClick={onStartDownloading}
            className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#0B5FFF] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#094DD4] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Mulai Unduh Video
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#111827]">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Tidak ada catatan yang cocok dengan pencarian Anda.
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                    <MediaThumbnail
                      src={item.thumbnail}
                      alt={item.title}
                      platformLabel={item.platformLabel}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{item.platformLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{item.format}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.resolution}</span>
                      {item.outputSize && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBytes(item.outputSize)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeDate(item.timestamp)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:shrink-0">
                  {item.url && (
                    <>
                      <button
                        type="button"
                        onClick={() => onReuseUrl(item.url!)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Buka Lagi</span>
                      </button>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Buka tautan sumber"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label="Hapus dari riwayat"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
