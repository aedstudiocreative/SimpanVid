import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AUDIO_ONLY_FORMATS,
  FORMAT_OPTIONS,
  RESOLUTION_OPTIONS,
  formatBytes,
  formatDuration,
  formatResolutionLabel,
} from '../lib/constants';
import { apiUrl } from '../lib/api';
import { downloadJobFile } from '../lib/download';
import {
  isNativeAndroidEngine,
  nativeInspect,
  nativeStartDownload,
} from '../lib/nativeEngine';
import type {
  BatchItem,
  HistoryItem,
  JobStatus,
  MediaFormat,
  MediaInfo,
  ResolutionOption,
} from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';

interface BatchDownloaderProps {
  onRecordHistory: (item: Omit<HistoryItem, 'id' | 'timestamp'>) => void;
  onSwitchToConverter: () => void;
}

const MAX_BATCH = 20;

export function BatchDownloader({ onRecordHistory, onSwitchToConverter }: BatchDownloaderProps) {
  const [rawText, setRawText] = useState('');
  const [globalFormat, setGlobalFormat] = useState<MediaFormat>('mp4');
  const [globalResolution, setGlobalResolution] = useState<ResolutionOption>('1080');
  const [items, setItems] = useState<BatchItem[]>([]);
  const [inspectingAll, setInspectingAll] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pollersRef = useRef<Map<string, number>>(new Map());
  const nativeDisposersRef = useRef<Map<string, () => void>>(new Map());
  const isNative = isNativeAndroidEngine();

  useEffect(() => {
    const pollers = pollersRef.current;
    const disposers = nativeDisposersRef.current;
    return () => {
      pollers.forEach((timer) => window.clearInterval(timer));
      pollers.clear();
      disposers.forEach((fn) => fn());
      disposers.clear();
    };
  }, []);

  const parsedUrls = Array.from(
    new Set(
      rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    ),
  ).slice(0, MAX_BATCH);

  const readyCount = items.filter((item) => item.status === 'ready').length;
  const completedCount = items.filter((item) => item.status === 'completed' && item.jobId).length;
  const downloadingCount = items.filter((item) => item.status === 'downloading').length;

  async function handlePasteList() {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setRawText((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
        setNotice(null);
      }
    } catch {
      setNotice('Izin clipboard tidak tersedia. Silakan tempel tautan secara manual dengan Ctrl+V.');
    }
  }

  function applyGlobalDefaults() {
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'downloading' || item.status === 'completed'
          ? item
          : { ...item, format: globalFormat, resolution: globalResolution },
      ),
    );
  }

  async function handleInspectAll() {
    if (!parsedUrls.length) {
      setNotice('Masukkan minimal satu tautan video (satu tautan per baris).');
      return;
    }

    setNotice(null);
    setInspectingAll(true);

    const initial: BatchItem[] = parsedUrls.map((url, index) => ({
      id: `${Date.now()}-${index}`,
      url,
      status: 'inspecting',
      format: globalFormat,
      resolution: globalResolution,
      progress: 0,
    }));
    setItems(initial);

    if (isNative) {
      let cursor = 0;
      const runWorker = async () => {
        while (cursor < initial.length) {
          const idx = cursor++;
          const target = initial[idx];
          try {
            const info = await nativeInspect(target.url);
            setItems((prev) =>
              prev.map((it) =>
                it.id === target.id
                  ? { ...it, info, status: 'ready', error: undefined }
                  : it,
              ),
            );
          } catch (err) {
            setItems((prev) =>
              prev.map((it) =>
                it.id === target.id
                  ? {
                      ...it,
                      status: 'error',
                      error: err instanceof Error ? err.message : 'Gagal memeriksa tautan.',
                    }
                  : it,
              ),
            );
          }
        }
      };
      const concurrency = Math.min(2, initial.length);
      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
      setInspectingAll(false);
      return;
    }

    try {
      const res = await fetch(apiUrl('/api/inspect-batch'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: parsedUrls }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memeriksa daftar tautan.');
      }

      const results = (data.results ?? []) as Array<{ url: string; info?: MediaInfo; error?: string }>;
      setItems((prev) =>
        prev.map((item) => {
          const match = results.find((r) => r.url === item.url);
          if (!match) return item;
          if (match.error || !match.info) {
            return { ...item, status: 'error', error: match.error || 'Tautan tidak valid.' };
          }
          const canTryDownload = Boolean(match.info.directDownloadAvailable || match.info.ytdlpInstalled);
          return {
            ...item,
            info: match.info,
            status: canTryDownload ? 'ready' : 'needs-ytdlp',
            error: match.info.directDownloadAvailable ? undefined : match.info.note,
          };
        }),
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal memeriksa tautan batch.');
      setItems((prev) =>
        prev.map((item) => ({ ...item, status: 'error', error: 'Gagal menghubungi server.' })),
      );
    } finally {
      setInspectingAll(false);
    }
  }

  function updateItem(id: string, patch: Partial<BatchItem>) {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removeItem(id: string) {
    const timer = pollersRef.current.get(id);
    if (timer !== undefined) {
      window.clearInterval(timer);
      pollersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  async function startItemDownload(item: BatchItem) {
    if (!item.info?.directDownloadAvailable && !item.info?.ytdlpInstalled) return;
    updateItem(item.id, { status: 'downloading', progress: 5, error: undefined });

    if (isNative) {
      try {
        const { jobId, dispose } = await nativeStartDownload(
          {
            url: item.url,
            title: item.info?.title || item.url,
            format: item.format,
            resolution: item.resolution,
            audioBitrate: '192k',
            fps: 'original',
            noAudio: false,
          },
          (event) => {
            if (event.state === 'completed') {
              nativeDisposersRef.current.delete(item.id);
              updateItem(item.id, {
                status: 'completed',
                progress: 100,
                outputFilename: event.outputFilename,
                outputSize: event.outputSize,
              });
              onRecordHistory({
                source: 'url',
                url: item.url,
                platformLabel: item.info?.platformLabel || 'Web Video',
                title: item.info?.title || item.url,
                format: item.format,
                resolution: formatResolutionLabel(item.resolution, item.format),
                outputSize: event.outputSize,
                thumbnail: item.info?.thumbnail,
              });
            } else if (event.state === 'error') {
              nativeDisposersRef.current.delete(item.id);
              updateItem(item.id, {
                status: 'error',
                progress: 0,
                error: event.error || 'Unduhan gagal.',
              });
            } else {
              updateItem(item.id, { progress: event.progress });
            }
          },
        );
        nativeDisposersRef.current.set(item.id, dispose);
        updateItem(item.id, { jobId });
      } catch (err) {
        updateItem(item.id, {
          status: 'error',
          progress: 0,
          error: err instanceof Error ? err.message : 'Gagal memulai unduhan di HP.',
        });
      }
      return;
    }

    try {
      const res = await fetch(apiUrl('/api/download'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.url,
          title: item.info?.title,
          format: item.format,
          resolution: item.resolution,
          audioBitrate: '192k',
          fps: 'original',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memulai unduhan.');
      }

      const jobId = data.jobId as string;
      updateItem(item.id, { jobId });

      const timer = window.setInterval(async () => {
        try {
          const pollRes = await fetch(apiUrl(`/api/jobs/${jobId}`));
          if (!pollRes.ok) return;
          const job = (await pollRes.json()) as JobStatus;

          if (job.state === 'completed') {
            window.clearInterval(timer);
            pollersRef.current.delete(item.id);
            updateItem(item.id, {
              status: 'completed',
              progress: 100,
              outputFilename: job.outputFilename,
              outputSize: job.outputSize,
            });
            onRecordHistory({
              source: 'url',
              url: item.url,
              platformLabel: item.info?.platformLabel || 'Web Video',
              title: job.title || item.info?.title || item.url,
              format: item.format,
              resolution: formatResolutionLabel(item.resolution, item.format),
              outputSize: job.outputSize,
              thumbnail: item.info?.thumbnail,
            });
          } else if (job.state === 'error') {
            window.clearInterval(timer);
            pollersRef.current.delete(item.id);
            updateItem(item.id, {
              status: 'error',
              progress: 0,
              error: job.error || 'Unduhan gagal.',
            });
          } else {
            updateItem(item.id, { progress: job.progress });
          }
        } catch {
          // Retry on next poll
        }
      }, 950);

      pollersRef.current.set(item.id, timer);
    } catch (err) {
      updateItem(item.id, {
        status: 'error',
        progress: 0,
        error: err instanceof Error ? err.message : 'Gagal memulai unduhan.',
      });
    }
  }

  function handleDownloadAllReady() {
    const readyItems = items.filter((item) => item.status === 'ready');
    for (const item of readyItems) {
      void startItemDownload(item);
    }
  }

  async function handleDownloadZip() {
    const jobIds = items
      .filter((item) => item.status === 'completed' && item.jobId)
      .map((item) => item.jobId as string);
    if (!jobIds.length) return;

    setZipping(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl('/api/batch-zip'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobIds }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Gagal membuat arsip ZIP.');
      }

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'simpanvid-batch.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengunduh ZIP.');
    } finally {
      setZipping(false);
    }
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:py-12">
      <div className="max-w-2xl">
        <h1 className="headline-balance text-3xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
          Unduh Batch
        </h1>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">
          Masukkan hingga 20 tautan sekaligus (satu tautan per baris). Atur format dan resolusi hingga 4K untuk tiap video, lalu unduh satu per satu atau gabungkan menjadi satu arsip ZIP.
        </p>
      </div>

      {/* Input Panel */}
      <div className="mt-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label
            htmlFor="batch-urls"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Daftar Tautan Video ({parsedUrls.length}/{MAX_BATCH})
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePasteList}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:text-white"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>Tempel Daftar</span>
            </button>
            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setNotice(null);
                }}
                className="inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                Bersihkan
              </button>
            )}
          </div>
        </div>

        <textarea
          id="batch-urls"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={5}
          placeholder={`https://youtube.com/watch?v=...\nhttps://vimeo.com/...\nhttps://contoh.com/klip-4k.mp4`}
          className="mt-3 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 font-mono text-[13px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#0B5FFF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B5FFF]/15 dark:border-slate-700 dark:bg-slate-900/60 dark:text-white dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
        />

        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="batch-default-format"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Format Default
              </label>
              <select
                id="batch-default-format"
                value={globalFormat}
                onChange={(e) => setGlobalFormat(e.target.value as MediaFormat)}
                className="mt-1 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {FORMAT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="batch-default-res"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Resolusi Default
              </label>
              <select
                id="batch-default-res"
                disabled={AUDIO_ONLY_FORMATS.has(globalFormat)}
                value={globalResolution}
                onChange={(e) => setGlobalResolution(e.target.value as ResolutionOption)}
                className="mt-1 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {RESOLUTION_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {items.length > 0 && (
              <button
                type="button"
                onClick={applyGlobalDefaults}
                className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Terapkan ke Semua
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleInspectAll}
            disabled={inspectingAll || parsedUrls.length === 0}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0B5FFF] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#094DD4] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {inspectingAll ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Memeriksa...</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                <span>Periksa Semua Tautan</span>
              </>
            )}
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Batch Queue List */}
      {items.length > 0 ? (
        <div className="mt-7 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
              {items.length} tautan diperiksa
              <span aria-hidden="true" className="mx-2">·</span>
              {readyCount} siap diunduh
              <span aria-hidden="true" className="mx-2">·</span>
              {completedCount} selesai
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {readyCount > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadAllReady}
                  disabled={downloadingCount > 0}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B5FFF] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#094DD4] disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Semua ({readyCount})</span>
                </button>
              )}
              {completedCount > 0 && !isNative && (
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={zipping}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {zipping ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  <span>Unduh ZIP ({completedCount})</span>
                </button>
              )}
            </div>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item) => {
              const itemAudioOnly = AUDIO_ONLY_FORMATS.has(item.format);
              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                      <MediaThumbnail
                        src={item.info?.thumbnail}
                        alt={item.info?.title || item.url}
                        platformLabel={item.info?.platformLabel}
                        className="h-full w-full"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span>{item.info?.platformLabel || 'Memeriksa...'}</span>
                        {item.info?.duration && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatDuration(item.info.duration)}
                            </span>
                          </>
                        )}
                        {item.outputSize && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatBytes(item.outputSize)}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {item.info?.title || item.url}
                      </p>

                      {item.status === 'inspecting' && (
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>Mengambil metadata...</span>
                        </p>
                      )}

                      {item.status === 'downloading' && (
                        <div className="mt-2 max-w-xs">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-[#0B5FFF] transition-all duration-200"
                              style={{ width: `${Math.max(5, item.progress)}%` }}
                            />
                          </div>
                          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                            Memproses {item.progress}%
                          </p>
                        </div>
                      )}

                      {item.status === 'completed' && (
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {isNative
                              ? 'Tersimpan di Downloads/SimpanVid'
                              : 'Selesai dan siap disimpan'}
                          </span>
                        </p>
                      )}

                      {item.status === 'needs-ytdlp' && (
                        <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                          Metadata tersedia. Ekstraksi langsung memerlukan yt-dlp di server — gunakan{' '}
                          <button
                            type="button"
                            onClick={onSwitchToConverter}
                            className="font-semibold underline underline-offset-2"
                          >
                            Konverter
                          </button>{' '}
                          untuk file lokal.
                        </p>
                      )}

                      {item.status === 'error' && (
                        <p className="mt-1 text-xs text-red-700 dark:text-red-400">
                          {item.error || 'Gagal memproses tautan.'}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Per-item controls */}
                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    <select
                      aria-label={`Format untuk ${item.info?.title || item.url}`}
                      value={item.format}
                      disabled={item.status === 'downloading' || item.status === 'completed'}
                      onChange={(e) =>
                        updateItem(item.id, { format: e.target.value as MediaFormat })
                      }
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {FORMAT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={`Resolusi untuk ${item.info?.title || item.url}`}
                      value={item.resolution}
                      disabled={
                        itemAudioOnly || item.status === 'downloading' || item.status === 'completed'
                      }
                      onChange={(e) =>
                        updateItem(item.id, { resolution: e.target.value as ResolutionOption })
                      }
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {RESOLUTION_OPTIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>

                    {item.status === 'ready' && (
                      <button
                        type="button"
                        onClick={() => void startItemDownload(item)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0B5FFF] px-3 text-xs font-semibold text-white hover:bg-[#094DD4] whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh</span>
                      </button>
                    )}

                    {item.status === 'completed' && item.jobId && !isNative && (
                      <button
                        type="button"
                        disabled={savingId === item.jobId}
                        onClick={async () => {
                          setSavingId(item.jobId!);
                          setNotice(null);
                          try {
                            await downloadJobFile(item.jobId!, item.outputFilename);
                          } catch (err) {
                            setNotice(err instanceof Error ? err.message : 'Gagal menyimpan berkas.');
                          } finally {
                            setSavingId(null);
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        {savingId === item.jobId ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>{savingId === item.jobId ? 'Menyiapkan...' : 'Simpan'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label="Hapus item dari antrean"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="mt-7 rounded-xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Antrean batch masih kosong
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tempel beberapa tautan pada kolom di atas lalu tekan Periksa Semua Tautan untuk memulai.
          </p>
        </div>
      )}
    </section>
  );
}
