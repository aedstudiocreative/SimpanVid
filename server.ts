import { ZipArchive } from 'archiver';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import multer from 'multer';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  UPLOADS_DIR,
  createJob,
  deleteCookiesFile,
  ensureTempDirs,
  getCookiesPath,
  getJob,
  getUpload,
  saveCookiesFile,
  saveUpload,
  startCleanupScheduler,
  updateJob,
} from './server/jobs.ts';
import {
  detectCapabilities,
  downloadAndConvertUrl,
  inspectMediaUrl,
  probeLocalFile,
  runFfmpegJob,
} from './server/media.ts';
import {
  isAllowedAudioBitrate,
  isAllowedFormat,
  isAllowedFps,
  isAllowedResolution,
  safeFetch,
  sanitizeFilename,
  validateTimeOffset,
} from './server/security.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

ensureTempDirs();
startCleanupScheduler();

const app = express();

// Strict origin-allowlisted CORS for Capacitor Android APK & configured web origins
const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);
const EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
for (const origin of EXTRA_ALLOWED_ORIGINS) {
  DEFAULT_ALLOWED_ORIGINS.add(origin);
}

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && DEFAULT_ALLOWED_ORIGINS.has(origin.replace(/\/+$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Type, Content-Length');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  } else if (req.method === 'OPTIONS') {
    res.status(403).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '1mb' }));

// Configure multer for local file uploads (max 150 MB, random UUID filename on disk)
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 10);
    cb(null, `${crypto.randomUUID()}${ext || '.bin'}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = new Set([
      '.mp4',
      '.webm',
      '.mov',
      '.mkv',
      '.avi',
      '.m4v',
      '.mp3',
      '.m4a',
      '.wav',
      '.flac',
      '.ogg',
      '.aac',
      '.gif',
    ]);
    if (mime.startsWith('video/') || mime.startsWith('audio/') || mime === 'image/gif' || allowedExt.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Format berkas tidak didukung. Gunakan file video atau audio.'));
    }
  },
});

const cookieUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
});

// 1. Server capabilities
app.get('/api/capabilities', async (_req, res) => {
  const caps = await detectCapabilities();
  res.json(caps);
});

// 1b. Optional session-scoped cookies.txt upload or paste for YouTube bot verification / private media
function isValidNetscapeCookies(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  return lines.some((l) => l.split('\t').length >= 6);
}

app.post('/api/cookies', (req, res) => {
  const contentType = (req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const text = typeof req.body?.content === 'string' ? req.body.content : '';
    if (!text.trim()) {
      res.status(400).json({ error: 'Tempel isi cookies.txt terlebih dahulu.' });
      return;
    }
    if (Buffer.byteLength(text, 'utf8') > 1024 * 1024) {
      res.status(400).json({ error: 'Isi cookies melebihi batas 1 MB.' });
      return;
    }
    if (!isValidNetscapeCookies(text)) {
      res.status(400).json({
        error: 'Format tidak dikenali. Pastikan menggunakan format Netscape cookies.txt (kolom dipisahkan tab).',
      });
      return;
    }
    const cookieToken = saveCookiesFile(text);
    res.json({ cookieToken });
    return;
  }

  cookieUpload.single('file')(req, res, (err: unknown) => {
    if (err) {
      res.status(400).json({ error: 'Berkas cookies tidak valid atau melebihi batas 1 MB.' });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ error: 'Pilih berkas cookies.txt terlebih dahulu.' });
      return;
    }
    const text = req.file.buffer.toString('utf8');
    if (!isValidNetscapeCookies(text)) {
      res.status(400).json({
        error: 'Format berkas tidak dikenali. Gunakan format Netscape cookies.txt (kolom dipisahkan tab).',
      });
      return;
    }
    const cookieToken = saveCookiesFile(text);
    res.json({ cookieToken });
  });
});

app.delete('/api/cookies/:token', (req, res) => {
  deleteCookiesFile(req.params.token);
  res.json({ ok: true });
});

// 2. Inspect single social/media URL
app.post('/api/inspect', async (req, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const cookiesPath = getCookiesPath(req.body?.cookieToken);
  if (!url) {
    res.status(400).json({ error: 'Masukkan tautan video terlebih dahulu.' });
    return;
  }

  try {
    const info = await inspectMediaUrl(url, cookiesPath);
    res.json(info);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memeriksa tautan video.';
    res.status(400).json({ error: msg });
  }
});

// 3. Inspect batch of URLs (max 20, concurrency 4)
app.post('/api/inspect-batch', async (req, res) => {
  const rawUrls: unknown = req.body?.urls;
  const cookiesPath = getCookiesPath(req.body?.cookieToken);
  if (!Array.isArray(rawUrls) || rawUrls.length === 0) {
    res.status(400).json({ error: 'Daftar tautan tidak boleh kosong.' });
    return;
  }

  const urls = Array.from(
    new Set(
      rawUrls
        .filter((u): u is string => typeof u === 'string')
        .map((u) => u.trim())
        .filter(Boolean),
    ),
  ).slice(0, 20);

  const results: Array<{ url: string; info?: unknown; error?: string }> = new Array(urls.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < urls.length) {
      const idx = cursor++;
      const targetUrl = urls[idx];
      try {
        const info = await inspectMediaUrl(targetUrl, cookiesPath);
        results[idx] = { url: targetUrl, info };
      } catch (err) {
        results[idx] = {
          url: targetUrl,
          error: err instanceof Error ? err.message : 'Gagal memeriksa tautan.',
        };
      }
    }
  }

  const concurrency = Math.min(4, urls.length);
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  res.json({ results });
});

// 4. Start real download & conversion job from a URL
app.post('/api/download', async (req, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const rawFormat = typeof req.body?.format === 'string' ? req.body.format.toLowerCase() : 'mp4';
  const rawResolution = typeof req.body?.resolution === 'string' ? req.body.resolution : '1080';
  const rawBitrate = typeof req.body?.audioBitrate === 'string' ? req.body.audioBitrate : '192k';
  const rawFps = typeof req.body?.fps === 'string' ? req.body.fps : 'original';
  const noAudio = Boolean(req.body?.noAudio);

  if (!url) {
    res.status(400).json({ error: 'Tautan video diperlukan.' });
    return;
  }
  if (!isAllowedFormat(rawFormat)) {
    res.status(400).json({ error: 'Format keluaran tidak didukung.' });
    return;
  }
  if (!isAllowedResolution(rawResolution)) {
    res.status(400).json({ error: 'Resolusi yang dipilih tidak valid.' });
    return;
  }
  if (!isAllowedAudioBitrate(rawBitrate)) {
    res.status(400).json({ error: 'Bitrate audio tidak valid.' });
    return;
  }
  if (!isAllowedFps(rawFps)) {
    res.status(400).json({ error: 'Frame rate tidak valid.' });
    return;
  }

  let startTime: string | undefined;
  let endTime: string | undefined;
  try {
    startTime = validateTimeOffset(req.body?.startTime);
    endTime = validateTimeOffset(req.body?.endTime);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Format waktu tidak valid.' });
    return;
  }

  try {
    const cookiesPath = getCookiesPath(req.body?.cookieToken);
    const caps = await detectCapabilities();
    const fallbackTitle = typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim()
      : undefined;

    const info = await inspectMediaUrl(url, cookiesPath);
    const hasProvider =
      info.directDownloadAvailable ||
      caps.ytdlp ||
      caps.cobalt ||
      (info.platform === 'youtube' && (caps.piped || caps.invidious));
    if (!hasProvider) {
      res.status(422).json({
        error:
          info.note ||
          `Server ini belum terhubung ke mesin ekstraksi (Cobalt/Piped/Invidious/yt-dlp) untuk ${info.platformLabel}.`,
        code: 'REQUIRES_YTDLP',
        platform: info.platformLabel,
      });
      return;
    }

    const jobTitle = fallbackTitle || info.title;
    const job = createJob({
      title: jobTitle,
      format: rawFormat,
      resolution: rawResolution,
      message: rawFormat === 'mp3' ? 'Menyiapkan ekstraksi MP3...' : 'Memulai pengunduhan...',
    });

    res.json({ jobId: job.id, title: jobTitle });

    // Process asynchronously so client can poll real progress
    downloadAndConvertUrl({
      jobId: job.id,
      url: info.url,
      directMediaUrl: info.directMediaUrl,
      title: jobTitle,
      format: rawFormat,
      resolution: rawResolution,
      audioBitrate: rawBitrate,
      fps: rawFps,
      noAudio,
      startTime,
      endTime,
      cookiesPath,
    }).catch((err) => {
      updateJob(job.id, {
        state: 'error',
        progress: 0,
        error: err instanceof Error ? err.message : 'Gagal memproses unduhan.',
        message: 'Proses gagal.',
      });
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memulai unduhan.' });
  }
});

// 5. Upload local media file and probe metadata via ffprobe
app.post('/api/upload-probe', (req, res) => {
  upload.single('file')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'Gagal mengunggah berkas.';
      res.status(400).json({ error: msg });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Pilih berkas video atau audio terlebih dahulu.' });
      return;
    }

    const id = crypto.randomUUID();
    const probe = await probeLocalFile(req.file.path);
    const record = saveUpload({
      id,
      originalName: req.file.originalname || 'media',
      filePath: req.file.path,
      mimeType: req.file.mimetype || 'application/octet-stream',
      size: req.file.size,
      duration: probe.duration,
      width: probe.width,
      height: probe.height,
      videoCodec: probe.videoCodec,
      audioCodec: probe.audioCodec,
      hasAudio: probe.hasAudio,
      hasVideo: probe.hasVideo,
    });

    res.json({
      uploadId: record.id,
      originalName: record.originalName,
      size: record.size,
      duration: record.duration,
      width: record.width,
      height: record.height,
      videoCodec: record.videoCodec,
      audioCodec: record.audioCodec,
      hasAudio: record.hasAudio,
      hasVideo: record.hasVideo,
    });
  });
});

// 6. Convert uploaded local file with real ffmpeg
app.post('/api/convert', async (req, res) => {
  const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
  const rawFormat = typeof req.body?.format === 'string' ? req.body.format.toLowerCase() : 'mp4';
  const rawResolution = typeof req.body?.resolution === 'string' ? req.body.resolution : 'original';
  const rawBitrate = typeof req.body?.audioBitrate === 'string' ? req.body.audioBitrate : '192k';
  const rawFps = typeof req.body?.fps === 'string' ? req.body.fps : 'original';
  const noAudio = Boolean(req.body?.noAudio);

  const record = getUpload(uploadId);
  if (!record || !fs.existsSync(record.filePath)) {
    res.status(404).json({ error: 'Berkas sumber tidak ditemukan atau sudah kedaluwarsa. Unggah ulang.' });
    return;
  }
  if (!isAllowedFormat(rawFormat)) {
    res.status(400).json({ error: 'Format keluaran tidak didukung.' });
    return;
  }
  if (!isAllowedResolution(rawResolution)) {
    res.status(400).json({ error: 'Resolusi tidak valid.' });
    return;
  }
  if (!isAllowedAudioBitrate(rawBitrate)) {
    res.status(400).json({ error: 'Bitrate audio tidak valid.' });
    return;
  }
  if (!isAllowedFps(rawFps)) {
    res.status(400).json({ error: 'Frame rate tidak valid.' });
    return;
  }

  let startTime: string | undefined;
  let endTime: string | undefined;
  try {
    startTime = validateTimeOffset(req.body?.startTime);
    endTime = validateTimeOffset(req.body?.endTime);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Format waktu tidak valid.' });
    return;
  }

  const baseTitle = path.basename(record.originalName, path.extname(record.originalName)) || 'media';
  const job = createJob({
    title: baseTitle,
    format: rawFormat,
    resolution: rawResolution,
    message: 'Memulai konversi...',
  });

  res.json({ jobId: job.id, title: baseTitle });

  runFfmpegJob({
    jobId: job.id,
    inputPath: record.filePath,
    title: baseTitle,
    format: rawFormat,
    resolution: rawResolution,
    audioBitrate: rawBitrate,
    fps: rawFps,
    noAudio,
    startTime,
    endTime,
    cleanupInput: false,
  }).catch((err) => {
    updateJob(job.id, {
      state: 'error',
      progress: 0,
      error: err instanceof Error ? err.message : 'Konversi gagal.',
      message: 'Konversi gagal.',
    });
  });
});

// 7. Job status polling
app.get('/api/jobs/:id', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Tugas tidak ditemukan.' });
    return;
  }
  res.json({
    id: job.id,
    state: job.state,
    progress: job.progress,
    message: job.message,
    title: job.title,
    format: job.format,
    resolution: job.resolution,
    outputFilename: job.outputFilename,
    outputSize: job.outputSize,
    width: job.width,
    height: job.height,
    duration: job.duration,
    error: job.error,
  });
});

const MIME_BY_FORMAT: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  flac: 'audio/flac',
  gif: 'image/gif',
};

// 8. Stream finished file download
app.get('/api/jobs/:id/file', (req, res) => {
  const job = getJob(req.params.id);
  if (!job || job.state !== 'completed' || !job.outputPath || !fs.existsSync(job.outputPath)) {
    res.status(404).json({ error: 'Berkas hasil belum siap atau sudah kedaluwarsa.' });
    return;
  }

  const downloadName = sanitizeFilename(
    job.outputFilename || `${job.title}.${job.format}`,
    `simpanvid.${job.format}`,
  );
  const asciiFallback = downloadName
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/["\\]/g, '')
    .trim() || `simpanvid.${job.format}`;
  const stat = fs.statSync(job.outputPath);
  const contentType = MIME_BY_FORMAT[job.format.toLowerCase()] || 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
  );

  const stream = fs.createReadStream(job.outputPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membaca berkas hasil.' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
});

// 9. Batch ZIP download of completed jobs
app.post('/api/batch-zip', (req, res) => {
  const jobIds: unknown = req.body?.jobIds;
  if (!Array.isArray(jobIds) || jobIds.length === 0) {
    res.status(400).json({ error: 'Tidak ada berkas yang dipilih untuk diarsipkan.' });
    return;
  }

  const completed = Array.from(new Set(jobIds.filter((id): id is string => typeof id === 'string')))
    .slice(0, 20)
    .map((id) => getJob(id))
    .filter((job): job is NonNullable<typeof job> => Boolean(job && job.state === 'completed' && job.outputPath && fs.existsSync(job.outputPath)));

  if (!completed.length) {
    res.status(404).json({ error: 'Belum ada berkas selesai yang tersedia untuk diunduh sebagai ZIP.' });
    return;
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="simpanvid-batch.zip"');

  const archive = new ZipArchive({ zlib: { level: 5 } });
  archive.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membuat arsip ZIP.' });
    } else {
      res.end();
    }
  });
  archive.pipe(res);

  const usedNames = new Set<string>();
  for (const job of completed) {
    let entryName = sanitizeFilename(job.outputFilename || `${job.title}.${job.format}`, `media.${job.format}`);
    if (usedNames.has(entryName)) {
      const ext = path.extname(entryName);
      const base = entryName.slice(0, entryName.length - ext.length);
      let counter = 2;
      while (usedNames.has(`${base}-${counter}${ext}`)) counter++;
      entryName = `${base}-${counter}${ext}`;
    }
    usedNames.add(entryName);
    archive.file(job.outputPath!, { name: entryName });
  }

  archive.finalize().catch(() => {
    if (!res.headersSent) res.end();
  });
});

// 10. Safe SSRF-checked thumbnail proxy
app.get('/api/thumbnail', async (req, res) => {
  const target = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!target) {
    res.status(400).end();
    return;
  }

  try {
    const upstream = await safeFetch(target, { method: 'GET' }, 3, 7000);
    if (!upstream.ok) {
      res.status(404).end();
      return;
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      res.status(415).end();
      return;
    }

    const contentLen = Number(upstream.headers.get('content-length') || 0);
    if (contentLen > 5 * 1024 * 1024) {
      res.status(413).end();
      return;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) {
      res.status(413).end();
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch {
    res.status(404).end();
  }
});

// Serve frontend
async function start(): Promise<void> {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SimpanVid server berjalan di http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
