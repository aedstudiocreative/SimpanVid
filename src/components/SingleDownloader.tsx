import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  ExternalLink,
  Loader2,
  Music,
  Shuffle,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AUDIO_ONLY_FORMATS,
  BITRATE_OPTIONS,
  FORMAT_OPTIONS,
  FPS_OPTIONS,
  RESOLUTION_OPTIONS,
  formatBytes,
  formatDuration,
  formatResolutionLabel,
} from '../lib/constants';
import { apiUrl } from '../lib/api';
import { downloadJobFile } from '../lib/download';
import {
  isNativeAndroidEngine,
  nativeCancelDownload,
  nativeInspect,
  nativeStartDownload,
} from '../lib/nativeEngine';
import type {
  AudioBitrateOption,
  FpsOption,
  HistoryItem,
  JobStatus,
  MediaFormat,
  MediaInfo,
  ResolutionOption,
} from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';
import { PlatformIcon } from './PlatformIcon';

const HERO_VARIANTS: Array<{ title: string; subtitle: string }> = [
  {
    title: 'Sedot Video 4K Tanpa Drama, Nol Iklan.',
    subtitle:
      'Tempel link dari YouTube, TikTok, IG, sampai X — langsung mendarat jadi MP4 bening 4K atau MP3 jernih tanpa pop-up nyebelin.',
  },
  {
    title: 'Klip & MP3 Favorit? Gas, Sekali Tap!',
    subtitle:
      'Simpan video sosmed favoritmu dengan cepat tanpa watermark tambahan, bebas iklan, dan siap diputar kapan pun offline.',
  },
  {
    title: 'Link Masuk, Video Kinclong Langsung Beres.',
    subtitle:
      'Unduh santai dari berbagai platform hingga resolusi 4K (2160p) atau ubah instan ke MP3, M4A, WAV, sampai GIF.',
  },
  {
    title: 'Unduh Santai Tanpa Ribet, Kualitas Sultan 4K.',
    subtitle:
      'Cocok buat simpan reels, podcast, sampai musik favorit. Cepat, bersih, dan langsung tersimpan rapi di perangkatmu.',
  },
  {
    title: 'Anti Lemot, Anti Pop-Up — Simpan Aja di Sini.',
    subtitle:
      'Cukup tempel tautan publik, pilih format yang kamu mau, dan biarkan SimpanVid merapikan sisanya dalam sekejap.',
  },
  {
    title: 'Simpan Cepat, Nonton Hemat, Nol Gangguan.',
    subtitle:
      'Arsip video 4K dan ekstrak audio MP3 tanpa aplikasi ribet atau iklan selingan. Tinggal tempel, pilih, beres.',
  },
];

interface SingleDownloaderProps {
  initialUrl?: string;
  titleVariant?: number;
  onShuffleTitle?: () => void;
  onConsumeInitialUrl?: () => void;
  onSwitchToConverter: () => void;
  onRecordHistory: (item: Omit<HistoryItem, 'id' | 'timestamp'>) => void;
}

export function SingleDownloader({
  initialUrl,
  titleVariant = 0,
  onShuffleTitle,
  onConsumeInitialUrl,
  onSwitchToConverter,
  onRecordHistory,
}: SingleDownloaderProps) {
  const activeHero = HERO_VARIANTS[Math.abs(titleVariant) % HERO_VARIANTS.length];
  const [url, setUrl] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);

  const [format, setFormat] = useState<MediaFormat>('mp4');
  const [resolution, setResolution] = useState<ResolutionOption>('2160');
  const [audioBitrate, setAudioBitrate] = useState<AudioBitrateOption>('192k');
  const [fps, setFps] = useState<FpsOption>('original');
  const [noAudio, setNoAudio] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [job, setJob] = useState<JobStatus | null>(null);
  const [startingJob, setStartingJob] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);
  const [cookieToken, setCookieToken] = useState<string | null>(null);
  const [cookieUploading, setCookieUploading] = useState(false);
  const [cookieStatus, setCookieStatus] = useState<string | null>(null);
  const [showCookiePaste, setShowCookiePaste] = useState(false);
  const [cookieText, setCookieText] = useState('');
  const [showCookieGuide, setShowCookieGuide] = useState(false);
  const [showAdminCookies, setShowAdminCookies] = useState(false);
  const [savedNative, setSavedNative] = useState(false);
  const cookieInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<number | null>(null);
  const nativeDisposeRef = useRef<(() => void) | null>(null);
  const recordedJobIdRef = useRef<string | null>(null);
  const isNative = isNativeAndroidEngine();

  const isAudioOnly = AUDIO_ONLY_FORMATS.has(format);

  useEffect(() => {
    return () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
      }
      if (nativeDisposeRef.current) {
        nativeDisposeRef.current();
        nativeDisposeRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (initialUrl) {
      setUrl(initialUrl);
      onConsumeInitialUrl?.();
      void inspectUrl(initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  async function inspectUrl(targetUrl: string, overrideCookieToken?: string | null) {
    const cleaned = targetUrl.trim();
    if (!cleaned) {
      setInspectError('Tempel tautan video terlebih dahulu.');
      return;
    }

    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }

    setInspecting(true);
    setInspectError(null);
    setJobError(null);
    setJob(null);
    setSavedNative(false);

    if (isNative) {
      try {
        const info = await nativeInspect(cleaned);
        setMediaInfo(info);
        if (info.availableResolutions?.length) {
          const best = String(info.availableResolutions[0]) as ResolutionOption;
          if (['2160', '1440', '1080', '720', '480', '360'].includes(best)) {
            setResolution(best);
          }
        }
      } catch (err) {
        setMediaInfo(null);
        setInspectError(err instanceof Error ? err.message : 'Gagal memeriksa tautan di perangkat.');
      } finally {
        setInspecting(false);
      }
      return;
    }

    const activeToken = overrideCookieToken !== undefined ? overrideCookieToken : cookieToken;

    try {
      const res = await fetch(apiUrl('/api/inspect'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: cleaned,
          cookieToken: activeToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memeriksa tautan video.');
      }
      setMediaInfo(data as MediaInfo);
      if (data.availableResolutions?.length) {
        const best = String(data.availableResolutions[0]) as ResolutionOption;
        if (['2160', '1440', '1080', '720', '480', '360'].includes(best)) {
          setResolution(best);
        }
      }
    } catch (err) {
      setMediaInfo(null);
      setInspectError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memeriksa tautan.');
    } finally {
      setInspecting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void inspectUrl(url);
  }

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrl(text.trim());
        setInspectError(null);
      }
    } catch {
      setInspectError('Izin clipboard tidak tersedia. Silakan tempel dengan Ctrl+V atau Cmd+V.');
    }
  }

  function startPolling(jobId: string, sourceInfo: MediaInfo, targetFormat: MediaFormat, targetRes: ResolutionOption) {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
    }

    pollRef.current = window.setInterval(async () => {
      try {
        const res = await fetch(apiUrl(`/api/jobs/${jobId}`));
        if (!res.ok) return;
        const status = (await res.json()) as JobStatus;
        setJob(status);

        if (status.state === 'completed') {
          if (pollRef.current !== null) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          if (recordedJobIdRef.current !== status.id) {
            recordedJobIdRef.current = status.id;
            onRecordHistory({
              source: 'url',
              url: sourceInfo.url,
              platformLabel: sourceInfo.platformLabel,
              title: status.title || sourceInfo.title,
              format: targetFormat,
              resolution: formatResolutionLabel(targetRes, targetFormat),
              outputSize: status.outputSize,
              thumbnail: sourceInfo.thumbnail,
            });
          }
        } else if (status.state === 'error') {
          if (pollRef.current !== null) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          setJobError(status.error || 'Gagal memproses video.');
        }
      } catch {
        // Keep polling on transient hiccup
      }
    }, 900);
  }

  async function handleCookieUpload(file: File) {
    setCookieUploading(true);
    setCookieStatus(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(apiUrl('/api/cookies'), { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengunggah cookies.txt.');
      }
      const nextToken = data.cookieToken as string;
      setCookieToken(nextToken);
      setCookieStatus('Cookies sesi aktif. Memeriksa ulang tautan...');
      if (mediaInfo?.url || url.trim()) {
        await inspectUrl(mediaInfo?.url || url.trim(), nextToken);
        setCookieStatus('Cookies sesi aktif.');
      }
    } catch (err) {
      setCookieStatus(err instanceof Error ? err.message : 'Gagal mengunggah cookies.txt.');
    } finally {
      setCookieUploading(false);
      if (cookieInputRef.current) cookieInputRef.current.value = '';
    }
  }

  async function handleCookieTextSubmit() {
    if (!cookieText.trim()) {
      setCookieStatus('Tempel isi cookies.txt terlebih dahulu.');
      return;
    }
    setCookieUploading(true);
    setCookieStatus(null);
    try {
      const res = await fetch(apiUrl('/api/cookies'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: cookieText }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Format cookies tidak valid.');
      }
      const nextToken = data.cookieToken as string;
      setCookieToken(nextToken);
      setCookieText('');
      setShowCookiePaste(false);
      setCookieStatus('Cookies sesi aktif. Memeriksa ulang tautan...');
      if (mediaInfo?.url || url.trim()) {
        await inspectUrl(mediaInfo?.url || url.trim(), nextToken);
        setCookieStatus('Cookies sesi aktif.');
      }
    } catch (err) {
      setCookieStatus(err instanceof Error ? err.message : 'Gagal menyimpan cookies.');
    } finally {
      setCookieUploading(false);
    }
  }

  async function handleRemoveCookies() {
    if (cookieToken) {
      await fetch(apiUrl(`/api/cookies/${cookieToken}`), { method: 'DELETE' }).catch(() => {});
    }
    setCookieToken(null);
    setCookieStatus('Cookies sementara telah dihapus.');
  }

  async function handleDownload(overrideFormat?: MediaFormat, overrideResolution?: ResolutionOption) {
    if (!mediaInfo) return;
    const targetFormat = overrideFormat ?? format;
    const targetResolution = overrideResolution ?? (AUDIO_ONLY_FORMATS.has(targetFormat) ? 'original' : resolution);
    setStartingJob(true);
    setJobError(null);
    setJob(null);
    setSavedNative(false);

    if (isNative) {
      if (nativeDisposeRef.current) {
        nativeDisposeRef.current();
        nativeDisposeRef.current = null;
      }
      try {
        const { jobId, dispose } = await nativeStartDownload(
          {
            url: mediaInfo.url,
            title: mediaInfo.title,
            format: targetFormat,
            resolution: targetResolution,
            audioBitrate,
            fps,
            noAudio: AUDIO_ONLY_FORMATS.has(targetFormat) ? false : noAudio,
            startTime: startTime.trim() || undefined,
            endTime: endTime.trim() || undefined,
          },
          (event) => {
            setJob({
              id: event.jobId,
              state: event.state,
              progress: event.progress,
              message: event.message,
              title: mediaInfo.title,
              format: targetFormat,
              resolution: targetResolution,
              outputFilename: event.outputFilename,
              outputSize: event.outputSize,
              error: event.error,
            });
            if (event.state === 'completed') {
              setSavedNative(true);
              if (recordedJobIdRef.current !== event.jobId) {
                recordedJobIdRef.current = event.jobId;
                onRecordHistory({
                  source: 'url',
                  url: mediaInfo.url,
                  platformLabel: mediaInfo.platformLabel,
                  title: mediaInfo.title,
                  format: targetFormat,
                  resolution: formatResolutionLabel(targetResolution, targetFormat),
                  outputSize: event.outputSize,
                  thumbnail: mediaInfo.thumbnail,
                });
              }
            } else if (event.state === 'error') {
              setJobError(event.error || 'Gagal mengunduh di perangkat.');
            }
          },
        );
        nativeDisposeRef.current = dispose;
        setJob({
          id: jobId,
          state: 'downloading',
          progress: 5,
          message:
            targetFormat === 'mp3'
              ? 'Menyiapkan ekstraksi MP3 di perangkat...'
              : 'Menyiapkan pengunduhan di perangkat...',
          title: mediaInfo.title,
          format: targetFormat,
          resolution: targetResolution,
        });
      } catch (err) {
        setJobError(err instanceof Error ? err.message : 'Gagal memulai pengunduhan di perangkat.');
      } finally {
        setStartingJob(false);
      }
      return;
    }

    try {
      const res = await fetch(apiUrl('/api/download'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: mediaInfo.url,
          title: mediaInfo.title,
          format: targetFormat,
          resolution: targetResolution,
          audioBitrate,
          fps,
          noAudio: AUDIO_ONLY_FORMATS.has(targetFormat) ? false : noAudio,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
          cookieToken: cookieToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Tidak dapat memulai pengunduhan.');
      }

      setJob({
        id: data.jobId,
        state: 'queued',
        progress: 5,
        message:
          targetFormat === 'mp3'
            ? 'Menyiapkan ekstraksi audio MP3...'
            : 'Menyiapkan pengunduhan...',
        title: data.title || mediaInfo.title,
        format: targetFormat,
        resolution: targetResolution,
      });
      startPolling(data.jobId, mediaInfo, targetFormat, targetResolution);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Gagal memulai pengunduhan.');
    } finally {
      setStartingJob(false);
    }
  }

  async function triggerFileDownload(jobId: string, filename?: string) {
    setSavingFile(true);
    setJobError(null);
    try {
      await downloadJobFile(jobId, filename);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : 'Gagal menyimpan berkas.');
    } finally {
      setSavingFile(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-4 pt-12 pb-10 sm:px-6 lg:pt-16">
      {/* Focused Hero */}
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="headline-balance text-[clamp(2rem,4.6vw,3.35rem)] font-bold leading-[1.1] tracking-[-0.03em] text-slate-900 dark:text-white">
          {activeHero.title}
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
          {activeHero.subtitle}
        </p>
      </div>

      {/* Dominant Focal Anchor: URL Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="mt-8 rounded-xl border border-slate-200 bg-white p-2 shadow-sm transition-colors focus-within:border-[#0B5FFF] focus-within:ring-4 focus-within:ring-[#0B5FFF]/10 dark:border-slate-800 dark:bg-[#111827] dark:focus-within:border-blue-500 dark:focus-within:ring-blue-500/15"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex flex-1 items-center">
            <input
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (inspectError) setInspectError(null);
              }}
              placeholder="Tempel tautan video di sini (https://...)"
              aria-label="Tautan video media sosial"
              className="h-12 w-full bg-transparent pr-24 pl-3.5 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
            />
            <div className="absolute right-2 flex items-center gap-1">
              {url && (
                <button
                  type="button"
                  onClick={() => {
                    setUrl('');
                    setMediaInfo(null);
                    setInspectError(null);
                    setJob(null);
                    setJobError(null);
                  }}
                  aria-label="Hapus tautan"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handlePaste}
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Tempel</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={inspecting || !url.trim()}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#0B5FFF] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#094DD4] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5FFF] focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {inspecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Memeriksa...</span>
              </>
            ) : (
              <>
                <span>Ambil Video</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>

      {/* Quiet metadata hint */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-xs text-slate-500 dark:text-slate-400">
        <span>Resolusi hingga 4K (2160p)</span>
        <span aria-hidden="true">·</span>
        <span>Bebas pop-up iklan</span>
        <span aria-hidden="true">·</span>
        <span>Tanpa watermark</span>
        {onShuffleTitle && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onShuffleTitle}
              className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-[#0B5FFF] dark:text-slate-300 dark:hover:text-blue-400"
            >
              <Shuffle className="h-3 w-3" />
              <span>Acak judul</span>
            </button>
          </>
        )}
      </div>

      {/* Inspection Error */}
      {inspectError && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/70 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{inspectError}</p>
        </div>
      )}

      {/* Loading Skeleton matching result card */}
      {inspecting && !mediaInfo && (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="aspect-video w-full animate-pulse rounded-lg bg-slate-200 sm:w-64 sm:shrink-0 dark:bg-slate-800" />
            <div className="flex-1 space-y-3 py-1">
              <div className="h-4 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-6 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="mt-4 h-10 w-full animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      )}

      {/* Inspected Media Result */}
      {mediaInfo && !inspecting && (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-col gap-6 sm:flex-row">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-100 sm:w-64 sm:shrink-0 dark:bg-slate-800">
              <MediaThumbnail
                src={mediaInfo.thumbnail}
                alt={mediaInfo.title}
                platformLabel={mediaInfo.platformLabel}
                className="h-full w-full"
              />
            </div>

            <div className="min-w-0 flex-1">
              {/* Unboxed metadata line */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {mediaInfo.platform !== 'unknown' && (
                  <PlatformIcon platform={mediaInfo.platform} className="h-4 w-4 shrink-0" />
                )}
                <span className="text-slate-700 dark:text-slate-300">{mediaInfo.platformLabel}</span>
                {mediaInfo.author && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{mediaInfo.author}</span>
                  </>
                )}
                {mediaInfo.duration && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDuration(mediaInfo.duration)}</span>
                  </>
                )}
                {mediaInfo.fileSize && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatBytes(mediaInfo.fileSize)}</span>
                  </>
                )}
              </div>

              <h2 className="mt-2 line-clamp-2 text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                {mediaInfo.title}
              </h2>

              <a
                href={mediaInfo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-[#0B5FFF] dark:text-slate-400 dark:hover:text-blue-400"
              >
                <span className="max-w-xs truncate">{mediaInfo.url}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>

              {/* Status note / actionable yt-dlp cookies helper */}
              {mediaInfo.note && (
                <div
                  className={`mt-4 flex items-start gap-2.5 rounded-lg border p-3.5 text-xs leading-relaxed ${
                    mediaInfo.directDownloadAvailable
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                  }`}
                >
                  {mediaInfo.directDownloadAvailable ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <p>{mediaInfo.note}</p>

                    {(mediaInfo.ytdlpErrorCode === 'bot-check' ||
                      mediaInfo.ytdlpErrorCode === 'auth-required' ||
                      cookieToken) && (
                      <div className="space-y-2.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setShowAdminCookies((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-900/90 underline underline-offset-2 hover:opacity-80 dark:text-amber-200/90"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>
                            {showAdminCookies
                              ? 'Sembunyikan opsi lanjutan server'
                              : 'Opsi lanjutan server (khusus admin)'}
                          </span>
                        </button>

                        {(showAdminCookies || cookieToken) && (
                          <div className="space-y-2.5 rounded-md border border-amber-200/70 bg-white/50 p-2.5 dark:border-amber-800/60 dark:bg-slate-900/40">
                            <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80">
                              Pengguna umum tidak perlu mengunggah cookies jika server backend sudah dikonfigurasi dengan Cobalt, Piped, Invidious, atau <code>YTDLP_COOKIES_PATH</code>.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                ref={cookieInputRef}
                                type="file"
                                accept=".txt,text/plain"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void handleCookieUpload(f);
                                }}
                              />
                              <button
                                type="button"
                                disabled={cookieUploading}
                                onClick={() => cookieInputRef.current?.click()}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100/60 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
                              >
                                {cookieUploading ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Upload className="h-3.5 w-3.5" />
                                )}
                                <span>{cookieToken ? 'Ganti cookies.txt' : 'Unggah cookies.txt'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setShowCookiePaste((v) => !v)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-300/80 bg-transparent px-3 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100/50 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-slate-800/60"
                              >
                                <ClipboardPaste className="h-3.5 w-3.5" />
                                <span>{showCookiePaste ? 'Tutup Kolom' : 'Tempel Teks'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setShowCookieGuide((v) => !v)}
                                className="inline-flex h-8 items-center px-1.5 text-xs font-medium text-amber-900 underline underline-offset-2 hover:opacity-80 dark:text-amber-200"
                              >
                                {showCookieGuide ? 'Sembunyikan panduan' : 'Cara ambil cookies.txt'}
                              </button>

                              {cookieToken && (
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveCookies()}
                                  className="inline-flex h-8 items-center rounded-md px-2 text-xs font-medium text-red-700 underline underline-offset-2 hover:opacity-80 dark:text-red-400"
                                >
                                  Hapus cookies
                                </button>
                              )}
                            </div>

                            {showCookiePaste && (
                              <div className="space-y-2 rounded-md border border-amber-200/80 bg-white/80 p-2.5 dark:border-amber-800/70 dark:bg-slate-900/80">
                                <textarea
                                  value={cookieText}
                                  onChange={(e) => setCookieText(e.target.value)}
                                  rows={4}
                                  placeholder="# Netscape HTTP Cookie File&#10;.youtube.com	TRUE	/	TRUE	..."
                                  className="w-full rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-[#0B5FFF] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                />
                                <button
                                  type="button"
                                  disabled={cookieUploading || !cookieText.trim()}
                                  onClick={() => void handleCookieTextSubmit()}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-800 disabled:opacity-50"
                                >
                                  {cookieUploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                  <span>Simpan &amp; Periksa Ulang</span>
                                </button>
                              </div>
                            )}

                            {showCookieGuide && (
                              <ol className="list-decimal space-y-1 rounded-md border border-amber-200/80 bg-white/75 py-2.5 pr-3 pl-6 text-[11px] leading-relaxed text-slate-700 dark:border-amber-800/70 dark:bg-slate-900/70 dark:text-slate-300">
                                <li>Buka YouTube di browser Anda (Chrome/Edge/Firefox) dalam keadaan sudah masuk akun.</li>
                                <li>
                                  Pasang ekstensi ekspor format Netscape (seperti <strong>Get cookies.txt LOCALLY</strong>), lalu ekspor cookies untuk <code>youtube.com</code>.
                                </li>
                                <li>
                                  Untuk penggunaan APK publik, sebaiknya pasang berkas tersebut di sisi server melalui variabel lingkungan <code>YTDLP_COOKIES_PATH</code> atau gunakan server Cobalt/Piped/Invidious.
                                </li>
                              </ol>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {cookieStatus && (
                      <p className="text-[11px] font-medium opacity-90">{cookieStatus}</p>
                    )}

                    {!mediaInfo.directDownloadAvailable && (
                      <button
                        type="button"
                        onClick={onSwitchToConverter}
                        className="block font-semibold underline underline-offset-2 hover:opacity-80"
                      >
                        Buka Konverter File Lokal
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Hairline divider */}
          <div className="my-5 border-t border-slate-100 dark:border-slate-800" />

          {/* Format & Resolution Controls */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="single-format"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Format Keluaran
              </label>
              <select
                id="single-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as MediaFormat)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-[#0B5FFF] focus:outline-none focus:ring-2 focus:ring-[#0B5FFF]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <optgroup label="Video">
                  {FORMAT_OPTIONS.filter((f) => f.group === 'video').map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} — {f.desc}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Audio">
                  {FORMAT_OPTIONS.filter((f) => f.group === 'audio').map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} — {f.desc}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Animasi">
                  {FORMAT_OPTIONS.filter((f) => f.group === 'animasi').map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} — {f.desc}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label
                htmlFor="single-resolution"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Resolusi Video
              </label>
              <select
                id="single-resolution"
                disabled={isAudioOnly}
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ResolutionOption)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-[#0B5FFF] focus:outline-none focus:ring-2 focus:ring-[#0B5FFF]/15 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {RESOLUTION_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.detail})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Primary Download & 1-Click MP3 Action Row */}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={
                startingJob ||
                (!mediaInfo.directDownloadAvailable && !mediaInfo.ytdlpInstalled) ||
                job?.state === 'downloading' ||
                job?.state === 'converting'
              }
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B5FFF] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#094DD4] active:bg-[#0842B5] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap sm:flex-1 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {startingJob || job?.state === 'downloading' || job?.state === 'converting' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 shrink-0" />
                  <span>
                    Unduh {format.toUpperCase()}
                    {!isAudioOnly && resolution !== 'original' ? ` (${resolution}p)` : ''}
                  </span>
                </>
              )}
            </button>

            {format !== 'mp3' && (
              <button
                type="button"
                onClick={() => void handleDownload('mp3', 'original')}
                disabled={
                  startingJob ||
                  (!mediaInfo.directDownloadAvailable && !mediaInfo.ytdlpInstalled) ||
                  job?.state === 'downloading' ||
                  job?.state === 'converting'
                }
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-5 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:border-[#0B5FFF] hover:bg-[#0B5FFF]/5 hover:text-[#0B5FFF] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap sm:w-auto dark:border-slate-700 dark:bg-slate-800/80 dark:text-white dark:hover:border-blue-400 dark:hover:text-blue-400"
              >
                <Music className="h-4 w-4 shrink-0" />
                <span>Unduh sebagai MP3 ({audioBitrate.replace('k', ' kbps')})</span>
              </button>
            )}
          </div>

          {/* Advanced conversion toggle */}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{showAdvanced ? 'Sembunyikan opsi konversi lanjutan' : 'Opsi konversi lanjutan'}</span>
            </button>

            {showAdvanced && (
              <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
                <div>
                  <label
                    htmlFor="single-bitrate"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Bitrate Audio
                  </label>
                  <select
                    id="single-bitrate"
                    value={audioBitrate}
                    disabled={noAudio && !isAudioOnly}
                    onChange={(e) => setAudioBitrate(e.target.value as AudioBitrateOption)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {BITRATE_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="single-fps"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Frame Rate
                  </label>
                  <select
                    id="single-fps"
                    value={fps}
                    disabled={isAudioOnly}
                    onChange={(e) => setFps(e.target.value as FpsOption)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {FPS_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="single-trim-start"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Mulai Potong (MM:SS)
                  </label>
                  <input
                    id="single-trim-start"
                    type="text"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    placeholder="00:00"
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="single-trim-end"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Akhir Potong (MM:SS)
                  </label>
                  <input
                    id="single-trim-end"
                    type="text"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    placeholder="00:30"
                    className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                {!isAudioOnly && (
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={noAudio}
                      onChange={(e) => setNoAudio(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0B5FFF] focus:ring-[#0B5FFF]"
                    />
                    <span>Hapus trek audio (bisukan video)</span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Live Job Progress */}
          {job && job.state !== 'error' && (
            <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-4 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200">{job.message}</span>
                <span className="font-mono font-medium tabular-nums text-slate-600 dark:text-slate-400">
                  {job.progress}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    job.state === 'completed' ? 'bg-emerald-600' : 'bg-[#0B5FFF] dark:bg-blue-500'
                  }`}
                  style={{ width: `${Math.max(4, job.progress)}%` }}
                />
              </div>

              {isNative && (job.state === 'downloading' || job.state === 'converting') && (
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void nativeCancelDownload(job.id)}
                    className="inline-flex h-8 items-center rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-red-400"
                  >
                    Batalkan Unduhan
                  </button>
                </div>
              )}

              {job.state === 'completed' && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {savedNative ? 'Tersimpan di Downloads/SimpanVid' : 'Siap diunduh'}
                    </span>
                    <span aria-hidden="true" className="mx-2">·</span>
                    <span className="font-mono tabular-nums">{job.outputFilename}</span>
                    {job.outputSize && (
                      <>
                        <span aria-hidden="true" className="mx-2">·</span>
                        <span className="font-mono tabular-nums">{formatBytes(job.outputSize)}</span>
                      </>
                    )}
                  </div>
                  {!savedNative && (
                    <button
                      type="button"
                      disabled={savingFile}
                      onClick={() => void triggerFileDownload(job.id, job.outputFilename)}
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                    >
                      {savingFile ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>{savingFile ? 'Menyiapkan...' : 'Simpan Berkas'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {jobError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{jobError}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
