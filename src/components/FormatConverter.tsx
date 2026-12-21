import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileVideo,
  Loader2,
  RotateCcw,
  Upload,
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
  nativeConvertLocalFile,
  nativePickAndProbeLocalMedia,
} from '../lib/nativeEngine';
import type {
  AudioBitrateOption,
  FpsOption,
  HistoryItem,
  JobStatus,
  MediaFormat,
  ResolutionOption,
  UploadInfo,
} from '../types/media';

interface FormatConverterProps {
  onRecordHistory: (item: Omit<HistoryItem, 'id' | 'timestamp'>) => void;
}

export function FormatConverter({ onRecordHistory }: FormatConverterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<number | null>(null);
  const nativeDisposeRef = useRef<(() => void) | null>(null);
  const recordedIdRef = useRef<string | null>(null);
  const isNative = isNativeAndroidEngine();

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadInfo, setUploadInfo] = useState<UploadInfo | null>(null);

  const [format, setFormat] = useState<MediaFormat>('mp4');
  const [resolution, setResolution] = useState<ResolutionOption>('original');
  const [audioBitrate, setAudioBitrate] = useState<AudioBitrateOption>('192k');
  const [fps, setFps] = useState<FpsOption>('original');
  const [noAudio, setNoAudio] = useState(false);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  const [converting, setConverting] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [savedNative, setSavedNative] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);

  const isAudioOnly = AUDIO_ONLY_FORMATS.has(format);

  useEffect(() => {
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      if (nativeDisposeRef.current) {
        nativeDisposeRef.current();
        nativeDisposeRef.current = null;
      }
    };
  }, []);

  async function handleNativePick() {
    setUploadError(null);
    setConvertError(null);
    setJob(null);
    setSavedNative(false);
    setUploading(true);
    try {
      const info = await nativePickAndProbeLocalMedia();
      if (!info) return; // User cancelled system file picker
      setUploadInfo(info);
      setFormat(!info.hasVideo && info.hasAudio ? 'mp3' : 'mp4');
      setResolution('original');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal membaca berkas dari perangkat.',
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleFileSelected(file: File) {
    setUploadError(null);
    setConvertError(null);
    setJob(null);
    setSavedNative(false);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(apiUrl('/api/upload-probe'), {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal membaca berkas media.');
      }
      const info = data as UploadInfo;
      setUploadInfo(info);
      if (!info.hasVideo && info.hasAudio) {
        setFormat('mp3');
      } else {
        setFormat('mp4');
      }
      setResolution('original');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah berkas.');
    } finally {
      setUploading(false);
    }
  }

  function onInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void handleFileSelected(file);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (isNative) {
      void handleNativePick();
      return;
    }
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileSelected(file);
  }

  function resetAll() {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (nativeDisposeRef.current) {
      nativeDisposeRef.current();
      nativeDisposeRef.current = null;
    }
    setUploadInfo(null);
    setUploadError(null);
    setConvertError(null);
    setSavedNative(false);
    setJob(null);
    setStartTime('');
    setEndTime('');
    setNoAudio(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleConvert() {
    if (!uploadInfo) return;
    setConverting(true);
    setConvertError(null);
    setSavedNative(false);
    setJob(null);

    if (isNative) {
      if (nativeDisposeRef.current) {
        nativeDisposeRef.current();
        nativeDisposeRef.current = null;
      }
      try {
        const { jobId, title, dispose } = await nativeConvertLocalFile(
          {
            uploadId: uploadInfo.uploadId,
            format,
            resolution,
            audioBitrate,
            fps,
            noAudio,
            startTime: startTime.trim() || undefined,
            endTime: endTime.trim() || undefined,
          },
          (event) => {
            setJob({
              id: event.jobId,
              state: event.state,
              progress: event.progress,
              message: event.message,
              title: uploadInfo.originalName,
              format,
              resolution,
              outputFilename: event.outputFilename,
              outputSize: event.outputSize,
              error: event.error,
            });
            if (event.state === 'completed') {
              setConverting(false);
              setSavedNative(true);
              if (recordedIdRef.current !== event.jobId) {
                recordedIdRef.current = event.jobId;
                onRecordHistory({
                  source: 'konverter',
                  platformLabel: 'Konverter Offline',
                  title: uploadInfo.originalName,
                  format,
                  resolution: formatResolutionLabel(resolution, format),
                  outputSize: event.outputSize,
                });
              }
            } else if (event.state === 'error') {
              setConverting(false);
              setConvertError(event.error || 'Konversi gagal diproses.');
            }
          },
        );
        nativeDisposeRef.current = dispose;
        setJob({
          id: jobId,
          state: 'converting',
          progress: 5,
          message: 'Menyiapkan ffmpeg bawaan di HP...',
          title: title || uploadInfo.originalName,
          format,
          resolution,
        });
      } catch (err) {
        setConverting(false);
        setConvertError(
          err instanceof Error ? err.message : 'Gagal memulai konversi offline.',
        );
      }
      return;
    }

    try {
      const res = await fetch(apiUrl('/api/convert'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId: uploadInfo.uploadId,
          format,
          resolution,
          audioBitrate,
          fps,
          noAudio,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memulai konversi.');
      }

      const jobId = data.jobId as string;
      setJob({
        id: jobId,
        state: 'converting',
        progress: 5,
        message: 'Memulai konversi berkas...',
        title: data.title || uploadInfo.originalName,
        format,
        resolution,
      });

      pollRef.current = window.setInterval(async () => {
        try {
          const pollRes = await fetch(apiUrl(`/api/jobs/${jobId}`));
          if (!pollRes.ok) return;
          const status = (await pollRes.json()) as JobStatus;
          setJob(status);

          if (status.state === 'completed') {
            if (pollRef.current !== null) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setConverting(false);
            if (recordedIdRef.current !== status.id) {
              recordedIdRef.current = status.id;
              onRecordHistory({
                source: 'konverter',
                platformLabel: 'Konverter Lokal',
                title: status.title || uploadInfo.originalName,
                format,
                resolution: formatResolutionLabel(resolution, format),
                outputSize: status.outputSize,
              });
            }
          } else if (status.state === 'error') {
            if (pollRef.current !== null) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            setConverting(false);
            setConvertError(status.error || 'Konversi gagal diproses.');
          }
        } catch {
          // Keep polling
        }
      }, 800);
    } catch (err) {
      setConverting(false);
      setConvertError(err instanceof Error ? err.message : 'Gagal memulai konversi.');
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-12">
      <div className="max-w-2xl">
        <h1 className="headline-balance text-3xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
          Konverter Format Video &amp; Audio
        </h1>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-400">
          Unggah berkas media dari perangkat Anda untuk diubah ke MP4, WebM, MKV, MOV, AVI, MP3, M4A, WAV, FLAC, atau GIF. Mendukung pengaturan resolusi hingga 4K (2160p), pemotongan durasi, dan penyesuaian bitrate secara langsung.
        </p>
      </div>

      {isNative && (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Mode offline aktif — konversi berkas berjalan langsung di HP memakai <strong>ffmpeg</strong> bawaan APK tanpa server dan tanpa kuota internet. Hasil otomatis tersimpan di <strong>Downloads/SimpanVid</strong>.
          </p>
        </div>
      )}

      {/* Dropzone */}
      {!uploadInfo && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`mt-7 flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center transition-colors ${
            dragging
              ? 'border-[#0B5FFF] bg-[#0B5FFF]/5 dark:border-blue-500 dark:bg-blue-500/10'
              : 'border-slate-300 bg-white hover:border-slate-400 dark:border-slate-700 dark:bg-[#111827] dark:hover:border-slate-600'
          }`}
        >
          {!isNative && (
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,audio/*,.mkv,.avi,.mov,.webm,.flac,.m4a,.mp4,.mp3,.wav,.gif"
              onChange={onInputChange}
              className="hidden"
            />
          )}

          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {uploading ? (
              <Loader2 className="h-5 w-5 animate-spin text-[#0B5FFF]" />
            ) : (
              <Upload className="h-5 w-5" />
            )}
          </div>

          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
            {uploading
              ? 'Menganalisis berkas media...'
              : isNative
                ? 'Pilih video atau audio dari HP'
                : 'Seret & letakkan berkas di sini'}
          </h2>
          <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
            {isNative
              ? 'Mendukung MP4, WebM, MKV, MOV, AVI, MP3, M4A, WAV, FLAC, dan GIF. Semua diproses langsung di perangkat Anda.'
              : 'Mendukung MP4, WebM, MKV, MOV, AVI, MP3, M4A, WAV, FLAC, dan GIF hingga 150 MB. Berkas sementara dihapus otomatis setelah 30 menit.'}
          </p>

          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              if (isNative) {
                void handleNativePick();
              } else {
                fileInputRef.current?.click();
              }
            }}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B5FFF] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#094DD4] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <span>Pilih Berkas dari Perangkat</span>
          </button>

          {uploadError && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2 text-xs font-medium text-red-700 dark:text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {/* Loaded File Inspector & Conversion Controls */}
      {uploadInfo && (
        <div className="mt-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0B5FFF]/10 text-[#0B5FFF] dark:bg-blue-500/15 dark:text-blue-400">
                <FileVideo className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                  {uploadInfo.originalName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">{formatBytes(uploadInfo.size)}</span>
                  {uploadInfo.width && uploadInfo.height && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {uploadInfo.width}×{uploadInfo.height}
                      </span>
                    </>
                  )}
                  {uploadInfo.duration && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDuration(uploadInfo.duration)}
                      </span>
                    </>
                  )}
                  {uploadInfo.videoCodec && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{uploadInfo.videoCodec}</span>
                    </>
                  )}
                  {uploadInfo.audioCodec && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{uploadInfo.audioCodec}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={resetAll}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 whitespace-nowrap dark:border-slate-700 dark:text-slate-300 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Ganti Berkas</span>
            </button>
          </div>

          <div className="my-5 border-t border-slate-100 dark:border-slate-800" />

          {/* Format Matrix (Segmented interactive buttons) */}
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Pilih Format Tujuan
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={converting}
                    onClick={() => setFormat(opt.id)}
                    className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-[#0B5FFF] bg-[#0B5FFF]/5 text-slate-900 dark:border-blue-500 dark:bg-blue-500/10 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <span className="text-sm font-semibold">{opt.label}</span>
                    <span className="mt-0.5 text-[11px] text-slate-500 capitalize dark:text-slate-400">
                      {opt.group}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Encoding Parameters */}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="conv-res"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Resolusi Keluaran
              </label>
              <select
                id="conv-res"
                value={resolution}
                disabled={isAudioOnly || converting}
                onChange={(e) => setResolution(e.target.value as ResolutionOption)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {RESOLUTION_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.detail})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="conv-bitrate"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Bitrate Audio
              </label>
              <select
                id="conv-bitrate"
                value={audioBitrate}
                disabled={(noAudio && !isAudioOnly) || converting}
                onChange={(e) => setAudioBitrate(e.target.value as AudioBitrateOption)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                htmlFor="conv-fps"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Frame Rate
              </label>
              <select
                id="conv-fps"
                value={fps}
                disabled={isAudioOnly || converting}
                onChange={(e) => setFps(e.target.value as FpsOption)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {FPS_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="conv-start"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Mulai
                </label>
                <input
                  id="conv-start"
                  type="text"
                  disabled={converting}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  placeholder="00:00"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 placeholder:text-slate-400 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="conv-end"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Akhir
                </label>
                <input
                  id="conv-end"
                  type="text"
                  disabled={converting}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  placeholder="00:30"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums text-slate-900 placeholder:text-slate-400 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            {!isAudioOnly && format !== 'gif' ? (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={noAudio}
                  disabled={converting}
                  onChange={(e) => setNoAudio(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0B5FFF] focus:ring-[#0B5FFF]"
                />
                <span>Hapus suara (video bisu)</span>
              </label>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {format === 'gif'
                  ? 'GIF otomatis tanpa audio dan dioptimalkan palet warnanya.'
                  : 'Trek video akan dilepas, hanya audio yang diekstrak.'}
              </span>
            )}

            <button
              type="button"
              onClick={handleConvert}
              disabled={converting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B5FFF] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#094DD4] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {converting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Mengonversi...</span>
                </>
              ) : (
                <span>Mulai Konversi ke {format.toUpperCase()}</span>
              )}
            </button>
          </div>

          {/* Live progress & completed state */}
          {job && job.state !== 'error' && (
            <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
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

              {isNative && job.state === 'converting' && (
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void nativeCancelDownload(job.id)}
                    className="inline-flex h-8 items-center rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-red-400"
                  >
                    Batalkan Konversi
                  </button>
                </div>
              )}

              {job.state === 'completed' && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {savedNative
                        ? 'Tersimpan di Downloads/SimpanVid'
                        : 'Konversi selesai'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{job.outputFilename}</span>
                    {job.outputSize && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatBytes(job.outputSize)}
                        </span>
                      </>
                    )}
                    {job.width && job.height && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {job.width}×{job.height}
                        </span>
                      </>
                    )}
                  </div>

                  {!savedNative && (
                    <button
                      type="button"
                      disabled={savingFile}
                      onClick={async () => {
                        setSavingFile(true);
                        setConvertError(null);
                        try {
                          await downloadJobFile(job.id, job.outputFilename);
                        } catch (err) {
                          setConvertError(
                            err instanceof Error ? err.message : 'Gagal menyimpan berkas.',
                          );
                        } finally {
                          setSavingFile(false);
                        }
                      }}
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                    >
                      {savingFile ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>{savingFile ? 'Menyiapkan...' : 'Unduh Hasil'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {convertError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{convertError}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
