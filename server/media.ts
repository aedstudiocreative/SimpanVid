import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import {
  resolveSafeChildPath,
  safeFetch,
  sanitizeFilename,
  validatePublicUrl,
  validateTimeOffset,
} from './security.ts';
import { JOBS_DIR, safeUnlink, updateJob } from './jobs.ts';

const execFileAsync = promisify(execFile);

export type PlatformId =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'reddit'
  | 'vimeo'
  | 'dailymotion'
  | 'pinterest'
  | 'threads'
  | 'soundcloud'
  | 'direct'
  | 'unknown';

export type MediaFormat =
  | 'mp4'
  | 'webm'
  | 'mkv'
  | 'mov'
  | 'avi'
  | 'mp3'
  | 'm4a'
  | 'wav'
  | 'flac'
  | 'gif';

export type ResolutionOption = 'original' | '2160' | '1440' | '1080' | '720' | '480' | '360';

export interface ServerCapabilities {
  ffmpeg: boolean;
  ffprobe: boolean;
  ytdlp: boolean;
  cobalt: boolean;
  piped: boolean;
  invidious: boolean;
}

export interface MediaInfo {
  url: string;
  platform: PlatformId;
  platformLabel: string;
  title: string;
  author?: string;
  thumbnail?: string;
  duration?: number;
  width?: number;
  height?: number;
  availableResolutions: number[];
  directDownloadAvailable: boolean;
  extractionMode: 'cobalt' | 'piped' | 'invidious' | 'yt-dlp' | 'direct-url' | 'metadata-only';
  directMediaUrl?: string;
  mimeType?: string;
  fileSize?: number;
  ytdlpInstalled?: boolean;
  ytdlpErrorCode?: 'bot-check' | 'auth-required' | 'unavailable' | 'other';
  ytdlpError?: string;
  note?: string;
}

export interface ProbeResult {
  duration?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  hasVideo: boolean;
  hasAudio: boolean;
}

const AUDIO_FORMATS = new Set<MediaFormat>(['mp3', 'm4a', 'wav', 'flac']);

const PLATFORM_LABELS: Record<PlatformId, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  x: 'X (Twitter)',
  reddit: 'Reddit',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  pinterest: 'Pinterest',
  threads: 'Threads',
  soundcloud: 'SoundCloud',
  direct: 'Tautan Langsung',
  unknown: 'Web Video',
};

const DIRECT_MEDIA_EXTENSIONS = /\.(mp4|webm|mov|mkv|m4v|avi|mp3|m4a|wav|flac|ogg)(\?|#|$)/i;

let cachedCapabilities: ServerCapabilities | null = null;
let ytdlpBinary = 'yt-dlp';

async function checkBinary(cmd: string, args: string[]): Promise<boolean> {
  try {
    await execFileAsync(cmd, args, { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}

function getProviderConfig() {
  return {
    cobaltUrl: process.env.COBALT_API_URL?.trim().replace(/\/+$/, '') || '',
    cobaltKey: process.env.COBALT_API_KEY?.trim() || '',
    pipedUrl: process.env.PIPED_API_URL?.trim().replace(/\/+$/, '') || '',
    invidiousUrl: process.env.INVIDIOUS_API_URL?.trim().replace(/\/+$/, '') || '',
  };
}

function hasZeroCookieProviderFor(platform: PlatformId, caps: ServerCapabilities): boolean {
  if (platform === 'unknown') return false;
  if (caps.cobalt) return true;
  if (platform === 'youtube' && (caps.piped || caps.invidious)) return true;
  return false;
}

export async function detectCapabilities(): Promise<ServerCapabilities> {
  const providers = getProviderConfig();
  if (cachedCapabilities) {
    return {
      ...cachedCapabilities,
      cobalt: Boolean(providers.cobaltUrl),
      piped: Boolean(providers.pipedUrl),
      invidious: Boolean(providers.invidiousUrl),
    };
  }

  const customYtdlp = process.env.YTDLP_PATH?.trim();
  const [ffmpeg, ffprobe, ytdlpCustom, ytdlpDefault] = await Promise.all([
    checkBinary('ffmpeg', ['-version']),
    checkBinary('ffprobe', ['-version']),
    customYtdlp ? checkBinary(customYtdlp, ['--version']) : Promise.resolve(false),
    checkBinary('yt-dlp', ['--version']),
  ]);

  if (ytdlpCustom && customYtdlp) {
    ytdlpBinary = customYtdlp;
  } else if (ytdlpDefault) {
    ytdlpBinary = 'yt-dlp';
  }

  cachedCapabilities = {
    ffmpeg,
    ffprobe,
    ytdlp: ytdlpCustom || ytdlpDefault,
    cobalt: Boolean(providers.cobaltUrl),
    piped: Boolean(providers.pipedUrl),
    invidious: Boolean(providers.invidiousUrl),
  };
  return cachedCapabilities;
}

export function detectPlatform(rawUrl: string): PlatformId {
  let host = '';
  let pathname = '';
  try {
    const parsed = new URL(rawUrl);
    host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    pathname = parsed.pathname.toLowerCase();
  } catch {
    return 'unknown';
  }

  if (DIRECT_MEDIA_EXTENSIONS.test(pathname)) return 'direct';
  if (host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    return 'youtube';
  }
  if (host.endsWith('tiktok.com')) return 'tiktok';
  if (host.endsWith('instagram.com') || host === 'instagr.am') return 'instagram';
  if (host.endsWith('facebook.com') || host === 'fb.watch' || host === 'fb.com') return 'facebook';
  if (host === 'x.com' || host.endsWith('twitter.com') || host === 't.co') return 'x';
  if (host.endsWith('reddit.com') || host === 'v.redd.it' || host === 'redd.it') return 'reddit';
  if (host.endsWith('vimeo.com')) return 'vimeo';
  if (host.endsWith('dailymotion.com') || host === 'dai.ly') return 'dailymotion';
  if (host.endsWith('pinterest.com') || host === 'pin.it') return 'pinterest';
  if (host.endsWith('threads.net')) return 'threads';
  if (host.endsWith('soundcloud.com')) return 'soundcloud';

  return 'unknown';
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#x27;/g, "'");
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i',
    );
    const match1 = html.match(regex1);
    if (match1?.[1]) return decodeHtmlEntities(match1[1].trim());

    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i',
    );
    const match2 = html.match(regex2);
    if (match2?.[1]) return decodeHtmlEntities(match2[1].trim());
  }
  return undefined;
}

function extractTitleTag(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1].trim()) : undefined;
}

function parseTimeToSeconds(raw: string): number | undefined {
  const m = raw.match(/(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return undefined;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function parseDurationInput(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  const parts = trimmed.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function defaultResolutionsFor(maxHeight?: number): number[] {
  const all = [2160, 1440, 1080, 720, 480, 360];
  if (!maxHeight) return all;
  const filtered = all.filter((r) => r <= maxHeight);
  return filtered.length ? filtered : [maxHeight];
}

export async function probeLocalFile(filePath: string): Promise<ProbeResult> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 15_000 },
    );

    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
      }>;
    };

    const streams = parsed.streams ?? [];
    const video = streams.find((s) => s.codec_type === 'video');
    const audio = streams.find((s) => s.codec_type === 'audio');
    const durationNum = parsed.format?.duration ? Number(parsed.format.duration) : undefined;

    return {
      duration: durationNum && Number.isFinite(durationNum) ? durationNum : undefined,
      width: video?.width,
      height: video?.height,
      videoCodec: video?.codec_name,
      audioCodec: audio?.codec_name,
      hasVideo: Boolean(video),
      hasAudio: Boolean(audio),
    };
  } catch {
    return {
      hasVideo: false,
      hasAudio: false,
    };
  }
}

async function fetchOembedJson(endpoint: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await safeFetch(endpoint, { headers: { Accept: 'application/json' } }, 3, 9000);
    if (!res.ok) return null;
    const text = await res.text();
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function getOembedEndpoint(platform: PlatformId, encodedUrl: string): string | null {
  switch (platform) {
    case 'youtube':
      return `https://www.youtube.com/oembed?url=${encodedUrl}&format=json`;
    case 'tiktok':
      return `https://www.tiktok.com/oembed?url=${encodedUrl}`;
    case 'vimeo':
      return `https://vimeo.com/api/oembed.json?url=${encodedUrl}`;
    case 'dailymotion':
      return `https://www.dailymotion.com/services/oembed?url=${encodedUrl}`;
    case 'x':
      return `https://publish.twitter.com/oembed?url=${encodedUrl}`;
    case 'reddit':
      return `https://www.reddit.com/oembed?url=${encodedUrl}`;
    case 'soundcloud':
      return `https://soundcloud.com/oembed?format=json&url=${encodedUrl}`;
    default:
      return null;
  }
}

export function extractYoutubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = parsed.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const shorts = parsed.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (shorts?.[1]) return shorts[1];
  } catch {
    return null;
  }
  return null;
}

function formatYtdlpError(
  rawError: string,
  platformLabel: string,
): { code: 'bot-check' | 'auth-required' | 'unavailable' | 'other'; message: string } {
  const lower = rawError.toLowerCase();
  if (lower.includes('not a bot') || lower.includes('confirm you’re not a bot') || lower.includes("confirm you're not a bot")) {
    return {
      code: 'bot-check',
      message:
        `${platformLabel} membatasi permintaan otomatis dari alamat IP server ini. Untuk pengalaman tanpa cookies bagi pengguna APK, hubungkan server backend Cobalt/Piped/Invidious atau server yt-dlp ber-IP residensial.`,
    };
  }
  if (lower.includes('private video') || lower.includes('video unavailable') || lower.includes('has been removed')) {
    return {
      code: 'unavailable',
      message: `Video di ${platformLabel} tidak tersedia, bersifat privat, atau telah dihapus.`,
    };
  }
  if (lower.includes('sign in') || lower.includes('login') || lower.includes('cookies')) {
    return {
      code: 'auth-required',
      message:
        `${platformLabel} memerlukan autentikasi untuk konten ini. Hubungkan backend tanpa cookies (Cobalt/Piped/Invidious) atau gunakan kredensial sisi server.`,
    };
  }
  if (lower.includes('requested format is not available')) {
    return {
      code: 'other',
      message:
        `Format yang dipilih belum tersedia dari ${platformLabel} untuk tautan ini. Coba resolusi lain (mis. 1080p atau Asli).`,
    };
  }
  const firstLine = rawError
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('ERROR:')) || rawError.split('\n')[0] || '';
  return {
    code: 'other',
    message: firstLine.replace(/^ERROR:\s*/i, '').slice(0, 220) || `Gagal memproses tautan dari ${platformLabel}.`,
  };
}

async function resolveWithCobalt(params: {
  url: string;
  isAudioOnly: boolean;
  resolution: ResolutionOption;
  audioBitrate: string;
}): Promise<string | null> {
  const { cobaltUrl, cobaltKey } = getProviderConfig();
  if (!cobaltUrl) return null;

  const videoQuality =
    params.resolution === 'original' ? 'max' : params.resolution;
  const bitrateNum = params.audioBitrate.replace(/k$/i, '');
  const allowedCobaltBitrates = new Set(['320', '256', '128', '96']);
  const cobaltBitrate = allowedCobaltBitrates.has(bitrateNum) ? bitrateNum : '128';

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (cobaltKey) {
    headers.Authorization = `Api-Key ${cobaltKey}`;
  }

  const res = await fetch(`${cobaltUrl}/`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      url: params.url,
      videoQuality,
      audioFormat: 'mp3',
      audioBitrate: cobaltBitrate,
      downloadMode: params.isAudioOnly ? 'audio' : 'auto',
      filenameStyle: 'basic',
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    status?: string;
    url?: string;
    picker?: Array<{ type?: string; url?: string }>;
    audio?: string;
  };

  let candidateUrl: string | undefined;
  if ((data.status === 'tunnel' || data.status === 'redirect' || data.status === 'stream') && typeof data.url === 'string') {
    candidateUrl = data.url;
  } else if (params.isAudioOnly && typeof data.audio === 'string') {
    candidateUrl = data.audio;
  } else if (data.status === 'picker' && Array.isArray(data.picker)) {
    const picked = params.isAudioOnly
      ? data.picker.find((p) => p.type === 'audio' && p.url) || data.picker.find((p) => p.url)
      : data.picker.find((p) => p.type === 'video' && p.url) || data.picker.find((p) => p.url);
    candidateUrl = picked?.url;
  }

  if (!candidateUrl) return null;
  const validated = await validatePublicUrl(candidateUrl);
  return validated.toString();
}

interface PipedStream {
  url?: string;
  quality?: string;
  height?: number;
  bitrate?: number;
  mimeType?: string;
  videoOnly?: boolean;
}

interface PipedStreamsResponse {
  title?: string;
  uploader?: string;
  thumbnailUrl?: string;
  duration?: number;
  audioStreams?: PipedStream[];
  videoStreams?: PipedStream[];
}

async function fetchPipedStreams(ytId: string): Promise<PipedStreamsResponse | null> {
  const { pipedUrl } = getProviderConfig();
  if (!pipedUrl) return null;
  const res = await fetch(`${pipedUrl}/streams/${encodeURIComponent(ytId)}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return null;
  return (await res.json()) as PipedStreamsResponse;
}

async function resolveWithPiped(
  rawUrl: string,
  isAudioOnly: boolean,
  resolution: ResolutionOption,
): Promise<string | null> {
  const ytId = extractYoutubeId(rawUrl);
  if (!ytId) return null;
  const data = await fetchPipedStreams(ytId);
  if (!data) return null;

  let candidateUrl: string | undefined;
  if (isAudioOnly) {
    const audios = (data.audioStreams ?? []).filter((s) => typeof s.url === 'string');
    audios.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
    candidateUrl = audios[0]?.url;
  } else {
    const targetH = resolution === 'original' ? 2160 : Number(resolution);
    const videos = (data.videoStreams ?? []).filter(
      (s) => typeof s.url === 'string' && s.videoOnly !== true,
    );
    const parseHeight = (s: PipedStream) => {
      if (typeof s.height === 'number') return s.height;
      const m = (s.quality || '').match(/(\d{3,4})p/i);
      return m ? Number(m[1]) : 0;
    };
    const withinTarget = videos.filter((s) => parseHeight(s) <= targetH);
    const pool = withinTarget.length ? withinTarget : videos;
    pool.sort((a, b) => parseHeight(b) - parseHeight(a));
    candidateUrl = pool[0]?.url;
  }

  if (!candidateUrl) return null;
  const validated = await validatePublicUrl(candidateUrl);
  return validated.toString();
}

interface InvidiousFormatStream {
  url?: string;
  itag?: string;
  type?: string;
  qualityLabel?: string;
  resolution?: string;
  bitrate?: string;
}

interface InvidiousVideoResponse {
  title?: string;
  author?: string;
  lengthSeconds?: number;
  videoThumbnails?: Array<{ url?: string; width?: number }>;
  formatStreams?: InvidiousFormatStream[];
  adaptiveFormats?: InvidiousFormatStream[];
}

async function fetchInvidiousVideo(ytId: string): Promise<InvidiousVideoResponse | null> {
  const { invidiousUrl } = getProviderConfig();
  if (!invidiousUrl) return null;
  const res = await fetch(`${invidiousUrl}/api/v1/videos/${encodeURIComponent(ytId)}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return null;
  return (await res.json()) as InvidiousVideoResponse;
}

async function resolveWithInvidious(
  rawUrl: string,
  isAudioOnly: boolean,
  resolution: ResolutionOption,
): Promise<string | null> {
  const ytId = extractYoutubeId(rawUrl);
  if (!ytId) return null;
  const data = await fetchInvidiousVideo(ytId);
  if (!data) return null;

  let candidateUrl: string | undefined;
  if (isAudioOnly) {
    const audios = (data.adaptiveFormats ?? []).filter(
      (s) => typeof s.url === 'string' && (s.type || '').startsWith('audio/'),
    );
    audios.sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
    candidateUrl = audios[0]?.url || (data.formatStreams ?? []).find((s) => s.url)?.url;
  } else {
    const targetH = resolution === 'original' ? 2160 : Number(resolution);
    const videos = (data.formatStreams ?? []).filter((s) => typeof s.url === 'string');
    const parseHeight = (s: InvidiousFormatStream) => {
      const m = `${s.resolution || ''} ${s.qualityLabel || ''}`.match(/(\d{3,4})p/i);
      return m ? Number(m[1]) : 0;
    };
    const withinTarget = videos.filter((s) => parseHeight(s) <= targetH);
    const pool = withinTarget.length ? withinTarget : videos;
    pool.sort((a, b) => parseHeight(b) - parseHeight(a));
    candidateUrl = pool[0]?.url;
  }

  if (!candidateUrl) return null;
  const validated = await validatePublicUrl(candidateUrl);
  return validated.toString();
}

function getYtdlpBaseArgs(cookiesPath?: string): string[] {
  return [
    '--js-runtimes',
    `node:${process.execPath}`,
    '--remote-components',
    'ejs:github',
    '--no-playlist',
    '--no-warnings',
    '--socket-timeout',
    '15',
    '--concurrent-fragments',
    '4',
    '--buffer-size',
    '16K',
    '--http-chunk-size',
    '10M',
    ...(cookiesPath ? ['--cookies', cookiesPath] : []),
  ];
}

async function inspectWithYtdlp(
  rawUrl: string,
  platform: PlatformId,
  cookiesPath?: string,
): Promise<MediaInfo> {
  const baseArgs = ['--dump-single-json', '--skip-download', ...getYtdlpBaseArgs(cookiesPath)];

  let stdout = '';
  try {
    const result = await execFileAsync(ytdlpBinary, [...baseArgs, '--', rawUrl], {
      timeout: 45_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    stdout = result.stdout;
  } catch (firstErr) {
    const firstStderr =
      firstErr && typeof firstErr === 'object' && 'stderr' in firstErr
        ? String((firstErr as { stderr?: unknown }).stderr || '')
        : '';
    if (
      platform === 'youtube' &&
      firstStderr.toLowerCase().includes('requested format is not available')
    ) {
      const retry = await execFileAsync(
        ytdlpBinary,
        [
          ...baseArgs,
          '--extractor-args',
          'youtube:player_client=web_safari,mweb,android',
          '--',
          rawUrl,
        ],
        {
          timeout: 45_000,
          maxBuffer: 16 * 1024 * 1024,
        },
      );
      stdout = retry.stdout;
    } else {
      throw firstErr;
    }
  }

  const info = JSON.parse(stdout) as {
    title?: string;
    uploader?: string;
    channel?: string;
    thumbnail?: string;
    duration?: number;
    width?: number;
    height?: number;
    formats?: Array<{ height?: number; vcodec?: string }>;
  };

  const heights = new Set<number>();
  for (const f of info.formats ?? []) {
    if (f.vcodec && f.vcodec !== 'none' && typeof f.height === 'number' && f.height >= 240) {
      if (f.height >= 2000) heights.add(2160);
      else if (f.height >= 1400) heights.add(1440);
      else if (f.height >= 1000) heights.add(1080);
      else if (f.height >= 700) heights.add(720);
      else if (f.height >= 460) heights.add(480);
      else heights.add(360);
    }
  }

  const sortedRes = Array.from(heights).sort((a, b) => b - a);
  return {
    url: rawUrl,
    platform,
    platformLabel: PLATFORM_LABELS[platform],
    title: info.title || `Video ${PLATFORM_LABELS[platform]}`,
    author: info.uploader || info.channel,
    thumbnail: info.thumbnail,
    duration: typeof info.duration === 'number' ? info.duration : undefined,
    width: info.width,
    height: info.height,
    availableResolutions: sortedRes.length ? sortedRes : [2160, 1440, 1080, 720, 480, 360],
    directDownloadAvailable: true,
    extractionMode: 'yt-dlp',
    ytdlpInstalled: true,
  };
}

export async function inspectMediaUrl(rawUrl: string, cookiesPath?: string): Promise<MediaInfo> {
  const validUrl = await validatePublicUrl(rawUrl);
  const normalizedUrl = validUrl.toString();
  const platform = detectPlatform(normalizedUrl);
  const capabilities = await detectCapabilities();

  // 1. Direct media link (.mp4, .webm, .mov, .mp3, etc.)
  if (platform === 'direct') {
    let contentType: string | undefined;
    let contentLength: number | undefined;
    try {
      const head = await safeFetch(normalizedUrl, { method: 'HEAD' }, 4, 9000);
      contentType = head.headers.get('content-type') ?? undefined;
      const lenHeader = head.headers.get('content-length');
      if (lenHeader && /^\d+$/.test(lenHeader)) {
        contentLength = Number(lenHeader);
      }
    } catch {
      // Proceed even if HEAD is rejected by CDN
    }

    const fileBase = decodeURIComponent(validUrl.pathname.split('/').pop() || 'media');
    const cleanTitle = fileBase.replace(/\.[^.]+$/, '') || 'Media Langsung';

    return {
      url: normalizedUrl,
      platform: 'direct',
      platformLabel: PLATFORM_LABELS.direct,
      title: cleanTitle,
      mimeType: contentType,
      fileSize: contentLength,
      availableResolutions: [2160, 1440, 1080, 720, 480, 360],
      directDownloadAvailable: true,
      extractionMode: 'direct-url',
      directMediaUrl: normalizedUrl,
      note: 'Tautan media langsung terdeteksi. Siap diunduh dan dikonversi hingga 4K dengan ffmpeg.',
    };
  }

  // 2. Zero-cookie metadata enrichment for YouTube via Piped / Invidious if configured
  if (platform === 'youtube' && (capabilities.piped || capabilities.invidious)) {
    const ytId = extractYoutubeId(normalizedUrl);
    if (ytId) {
      if (capabilities.piped) {
        try {
          const piped = await fetchPipedStreams(ytId);
          if (piped?.title) {
            return {
              url: normalizedUrl,
              platform,
              platformLabel: PLATFORM_LABELS[platform],
              title: piped.title,
              author: piped.uploader,
              thumbnail: piped.thumbnailUrl || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
              duration: typeof piped.duration === 'number' ? piped.duration : undefined,
              availableResolutions: defaultResolutionsFor(2160),
              directDownloadAvailable: true,
              extractionMode: 'piped',
              ytdlpInstalled: capabilities.ytdlp,
              note: 'Siap diunduh tanpa cookies melalui server Piped.',
            };
          }
        } catch {
          // Fallback to next provider
        }
      }
      if (capabilities.invidious) {
        try {
          const inv = await fetchInvidiousVideo(ytId);
          if (inv?.title) {
            const bestThumb = (inv.videoThumbnails ?? [])
              .slice()
              .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;
            return {
              url: normalizedUrl,
              platform,
              platformLabel: PLATFORM_LABELS[platform],
              title: inv.title,
              author: inv.author,
              thumbnail: bestThumb || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
              duration: typeof inv.lengthSeconds === 'number' ? inv.lengthSeconds : undefined,
              availableResolutions: defaultResolutionsFor(2160),
              directDownloadAvailable: true,
              extractionMode: 'invidious',
              ytdlpInstalled: capabilities.ytdlp,
              note: 'Siap diunduh tanpa cookies melalui server Invidious.',
            };
          }
        } catch {
          // Fallback to next provider
        }
      }
    }
  }

  // 3. Full yt-dlp extraction if binary is installed on the host server
  let ytdlpParsedError: { code: 'bot-check' | 'auth-required' | 'unavailable' | 'other'; message: string } | undefined;
  if (capabilities.ytdlp && platform !== 'unknown') {
    try {
      return await inspectWithYtdlp(normalizedUrl, platform, cookiesPath);
    } catch (err) {
      const rawMsg =
        err && typeof err === 'object' && 'stderr' in err && typeof (err as { stderr?: unknown }).stderr === 'string'
          ? (err as { stderr: string }).stderr
          : err instanceof Error
            ? err.message
            : '';
      ytdlpParsedError = formatYtdlpError(rawMsg, PLATFORM_LABELS[platform]);
    }
  }

  // 4. Official public oEmbed metadata
  const encoded = encodeURIComponent(normalizedUrl);
  const oembedEndpoint = getOembedEndpoint(platform, encoded);
  let title = '';
  let author: string | undefined;
  let thumbnail: string | undefined;
  let directMediaUrl: string | undefined;

  if (oembedEndpoint) {
    const data = await fetchOembedJson(oembedEndpoint);
    if (data) {
      if (typeof data.title === 'string') title = data.title;
      if (typeof data.author_name === 'string') author = data.author_name;
      if (typeof data.thumbnail_url === 'string') thumbnail = data.thumbnail_url;
    }
  }

  // Fallback YouTube thumbnail URL when oEmbed is blocked
  if (platform === 'youtube' && !thumbnail) {
    const ytId = extractYoutubeId(normalizedUrl);
    if (ytId) {
      thumbnail = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    }
  }

  // 5. OpenGraph metadata inspection for direct og:video or missing title/thumbnail
  if (!title || !thumbnail || platform === 'instagram' || platform === 'facebook' || platform === 'pinterest' || platform === 'threads' || platform === 'unknown') {
    try {
      const pageRes = await safeFetch(
        normalizedUrl,
        { headers: { Accept: 'text/html,application/xhtml+xml' } },
        3,
        9000,
      );
      const ctype = pageRes.headers.get('content-type') || '';
      if (ctype.startsWith('video/') || ctype.startsWith('audio/')) {
        const lenHeader = pageRes.headers.get('content-length');
        const fileBase = decodeURIComponent(validUrl.pathname.split('/').pop() || 'media');
        return {
          url: normalizedUrl,
          platform: 'direct',
          platformLabel: PLATFORM_LABELS.direct,
          title: fileBase.replace(/\.[^.]+$/, '') || 'Media Langsung',
          mimeType: ctype,
          fileSize: lenHeader && /^\d+$/.test(lenHeader) ? Number(lenHeader) : undefined,
          availableResolutions: [2160, 1440, 1080, 720, 480, 360],
          directDownloadAvailable: true,
          extractionMode: 'direct-url',
          directMediaUrl: normalizedUrl,
        };
      }
      if (ctype.includes('text/html')) {
        const html = (await pageRes.text()).slice(0, 180_000);
        if (!title) {
          title =
            extractMetaContent(html, ['og:title', 'twitter:title']) ||
            extractTitleTag(html) ||
            '';
        }
        if (!thumbnail) {
          const ogImg = extractMetaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image']);
          if (ogImg) thumbnail = ogImg;
        }
        const ogVideo = extractMetaContent(html, ['og:video:secure_url', 'og:video:url', 'og:video']);
        if (ogVideo && DIRECT_MEDIA_EXTENSIONS.test(ogVideo)) {
          directMediaUrl = ogVideo;
        }
      }
    } catch {
      // Gracefully keep any oEmbed metadata gathered
    }
  }

  if (!title) {
    title = `Media ${PLATFORM_LABELS[platform]} — ${validUrl.hostname}`;
  }

  const hasDirectStream = Boolean(directMediaUrl);
  const zeroCookieReady = hasZeroCookieProviderFor(platform, capabilities);
  const extractionMode: MediaInfo['extractionMode'] = hasDirectStream
    ? 'direct-url'
    : capabilities.cobalt && platform !== 'unknown'
      ? 'cobalt'
      : capabilities.piped && platform === 'youtube'
        ? 'piped'
        : capabilities.invidious && platform === 'youtube'
          ? 'invidious'
          : 'metadata-only';

  const note = hasDirectStream
    ? 'Aliran video publik terdeteksi dan siap diproses hingga 4K dengan ffmpeg.'
    : zeroCookieReady
      ? `Siap diunduh tanpa cookies menggunakan mesin ekstraksi server (${PLATFORM_LABELS[platform]}).`
      : capabilities.ytdlp
        ? ytdlpParsedError?.message ||
          `Metadata ${PLATFORM_LABELS[platform]} berhasil diambil. Klik Unduh atau Unduh sebagai MP3 untuk mencoba ekstraksi.`
        : `Metadata ${PLATFORM_LABELS[platform]} berhasil diambil. Hubungkan server backend (Cobalt/Piped/Invidious/yt-dlp) untuk mengaktifkan unduhan langsung.`;

  return {
    url: normalizedUrl,
    platform,
    platformLabel: PLATFORM_LABELS[platform],
    title,
    author,
    thumbnail,
    availableResolutions: defaultResolutionsFor(2160),
    directDownloadAvailable: hasDirectStream || zeroCookieReady,
    extractionMode,
    directMediaUrl,
    ytdlpInstalled: capabilities.ytdlp,
    ytdlpErrorCode: zeroCookieReady ? undefined : ytdlpParsedError?.code,
    ytdlpError: zeroCookieReady ? undefined : ytdlpParsedError?.message,
    note,
  };
}

export interface ConvertOptions {
  jobId: string;
  inputPath: string;
  title: string;
  format: MediaFormat;
  resolution: ResolutionOption;
  audioBitrate: string;
  fps: string;
  noAudio: boolean;
  startTime?: string;
  endTime?: string;
  cleanupInput?: boolean;
}

export async function runFfmpegJob(opts: ConvertOptions): Promise<void> {
  const safeBase = sanitizeFilename(opts.title, 'simpanvid-hasil');
  const suffix = opts.resolution !== 'original' && !AUDIO_FORMATS.has(opts.format) ? `_${opts.resolution}p` : '';
  const outputFilename = `${safeBase}${suffix}.${opts.format}`;
  const diskFilename = `${opts.jobId}.${opts.format}`;
  const outputPath = resolveSafeChildPath(JOBS_DIR, diskFilename);

  const probe = await probeLocalFile(opts.inputPath);
  const startSec = parseTimeToSecondsOrSec(opts.startTime);
  const endSec = parseTimeToSecondsOrSec(opts.endTime);

  let effectiveDuration = probe.duration;
  if (typeof startSec === 'number' && typeof endSec === 'number' && endSec > startSec) {
    effectiveDuration = endSec - startSec;
  } else if (typeof startSec === 'number' && typeof probe.duration === 'number') {
    effectiveDuration = Math.max(0.5, probe.duration - startSec);
  }

  const args: string[] = ['-y', '-hide_banner', '-threads', '0'];

  const cleanStart = validateTimeOffset(opts.startTime);
  const cleanEnd = validateTimeOffset(opts.endTime);
  if (cleanStart) {
    args.push('-ss', cleanStart);
  }

  args.push('-i', opts.inputPath);

  if (cleanEnd) {
    if (cleanStart && typeof startSec === 'number' && typeof endSec === 'number' && endSec > startSec) {
      args.push('-t', String(endSec - startSec));
    } else {
      args.push('-to', cleanEnd);
    }
  }

  const isAudioOnly = AUDIO_FORMATS.has(opts.format);
  const srcVCodec = (probe.videoCodec || '').toLowerCase();
  const srcACodec = (probe.audioCodec || '').toLowerCase();
  const canStreamCopyVideo =
    opts.resolution === 'original' &&
    opts.fps === 'original' &&
    (opts.format === 'mp4' || opts.format === 'mkv' || opts.format === 'mov') &&
    (srcVCodec === 'h264' || srcVCodec === 'avc1');
  const canStreamCopyAac = srcACodec === 'aac' || srcACodec === 'mp4a';

  if (isAudioOnly) {
    args.push('-vn');
    switch (opts.format) {
      case 'mp3':
        args.push('-c:a', 'libmp3lame', '-b:a', opts.audioBitrate);
        break;
      case 'm4a':
        if (canStreamCopyAac && !cleanStart && !cleanEnd) {
          args.push('-c:a', 'copy');
        } else {
          args.push('-c:a', 'aac', '-b:a', opts.audioBitrate);
        }
        break;
      case 'wav':
        args.push('-c:a', 'pcm_s16le');
        break;
      case 'flac':
        args.push('-c:a', 'flac');
        break;
    }
  } else if (opts.format === 'gif') {
    const height = opts.resolution !== 'original' ? Math.min(Number(opts.resolution), 720) : 480;
    const gifFps = opts.fps !== 'original' ? Math.min(Number(opts.fps), 24) : 12;
    args.push(
      '-an',
      '-vf',
      `fps=${gifFps},scale=-2:'min(${height},ih)':flags=bicubic,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
    );
  } else {
    // Video formats: mp4, webm, mkv, mov, avi
    const filters: string[] = [];
    if (opts.resolution !== 'original') {
      const targetH = Number(opts.resolution);
      // Force even dimensions for H.264/VP9 compatibility
      filters.push(`scale=-2:${targetH}:flags=bicubic`);
    }
    if (opts.fps !== 'original') {
      filters.push(`fps=${opts.fps}`);
    }
    if (filters.length) {
      args.push('-vf', filters.join(','));
    }

    if (opts.format === 'webm') {
      args.push(
        '-c:v',
        'libvpx-vp9',
        '-crf',
        '30',
        '-b:v',
        '0',
        '-deadline',
        'realtime',
        '-cpu-used',
        '5',
        '-row-mt',
        '1',
      );
      if (opts.noAudio) args.push('-an');
      else args.push('-c:a', 'libopus', '-b:a', opts.audioBitrate);
    } else if (opts.format === 'avi') {
      args.push('-c:v', 'mpeg4', '-q:v', '4');
      if (opts.noAudio) args.push('-an');
      else args.push('-c:a', 'libmp3lame', '-b:a', opts.audioBitrate);
    } else if (canStreamCopyVideo) {
      // Fast remux/mute/trim without costly re-encoding when source is already H.264
      args.push('-c:v', 'copy');
      if (opts.format === 'mp4' || opts.format === 'mov') {
        args.push('-movflags', '+faststart');
      }
      if (opts.noAudio) args.push('-an');
      else if (canStreamCopyAac) args.push('-c:a', 'copy');
      else args.push('-c:a', 'aac', '-b:a', opts.audioBitrate);
    } else {
      // mp4, mkv, mov (fast H.264 re-encode)
      args.push('-c:v', 'libx264', '-preset', 'superfast', '-crf', '22', '-pix_fmt', 'yuv420p');
      if (opts.format === 'mp4' || opts.format === 'mov') {
        args.push('-movflags', '+faststart');
      }
      if (opts.noAudio) args.push('-an');
      else if (canStreamCopyAac) args.push('-c:a', 'copy');
      else args.push('-c:a', 'aac', '-b:a', opts.audioBitrate);
    }
  }

  args.push(outputPath);

  updateJob(opts.jobId, {
    state: 'converting',
    progress: 5,
    message: `Mengonversi ke ${opts.format.toUpperCase()}${opts.resolution !== 'original' && !isAudioOnly ? ` (${opts.resolution}p)` : ''}...`,
  });

  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrBuf = '';

    const timeout = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error('Waktu konversi habis. Coba durasi atau resolusi lebih rendah.'));
    }, 5 * 60 * 1000);

    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderrBuf = (stderrBuf + text).slice(-4000);
      if (effectiveDuration && effectiveDuration > 0) {
        const currentSec = parseTimeToSeconds(text);
        if (typeof currentSec === 'number') {
          const pct = Math.min(96, Math.max(8, Math.round((currentSec / effectiveDuration) * 100)));
          updateJob(opts.jobId, { progress: pct });
        }
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timeout);
      reject(new Error(`Gagal menjalankan ffmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      clearTimeout(timeout);
      if (code === 0) {
        resolve();
      } else {
        const lastLine = stderrBuf
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .pop();
        reject(new Error(lastLine || `Konversi gagal (kode ${code}).`));
      }
    });
  }).catch((err) => {
    safeUnlink(outputPath);
    if (opts.cleanupInput) safeUnlink(opts.inputPath);
    throw err;
  });

  if (opts.cleanupInput) {
    safeUnlink(opts.inputPath);
  }

  const stat = fs.statSync(outputPath);
  const outProbe = await probeLocalFile(outputPath);

  updateJob(opts.jobId, {
    state: 'completed',
    progress: 100,
    message: 'Selesai dan siap diunduh.',
    outputFilename,
    outputPath,
    outputSize: stat.size,
    width: outProbe.width,
    height: outProbe.height,
    duration: outProbe.duration,
  });
}

function parseTimeToSecondsOrSec(raw: string | undefined): number | undefined {
  return parseDurationInput(raw);
}

async function downloadRemoteStreamToJob(params: {
  jobId: string;
  targetUrl: string;
  title: string;
  format: MediaFormat;
  resolution: ResolutionOption;
  audioBitrate: string;
  fps: string;
  noAudio: boolean;
  startTime?: string;
  endTime?: string;
  message?: string;
}): Promise<void> {
  await validatePublicUrl(params.targetUrl);

  updateJob(params.jobId, {
    state: 'downloading',
    progress: 10,
    message: params.message || 'Mengambil aliran media...',
  });

  const response = await safeFetch(params.targetUrl, { method: 'GET' }, 4, 30_000);
  if (!response.ok || !response.body) {
    throw new Error(`Sumber mengembalikan status HTTP ${response.status}.`);
  }

  const maxDownloadBytes = 150 * 1024 * 1024; // 150 MB
  const contentLen = Number(response.headers.get('content-length') || 0);
  if (contentLen > maxDownloadBytes) {
    throw new Error('Ukuran berkas melebihi batas 150 MB untuk pemrosesan server.');
  }

  const tempInputPath = resolveSafeChildPath(JOBS_DIR, `${params.jobId}_src.bin`);
  const writeStream = fs.createWriteStream(tempInputPath);

  let downloadedBytes = 0;
  const bodyStream = Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream);

  bodyStream.on('data', (chunk: Buffer) => {
    downloadedBytes += chunk.length;
    if (downloadedBytes > maxDownloadBytes) {
      bodyStream.destroy(new Error('Ukuran berkas melebihi batas maksimum 150 MB.'));
      return;
    }
    if (contentLen > 0) {
      const pct = Math.min(50, Math.max(10, Math.round((downloadedBytes / contentLen) * 50)));
      updateJob(params.jobId, { progress: pct });
    }
  });

  try {
    await pipeline(bodyStream, writeStream);
  } catch (err) {
    safeUnlink(tempInputPath);
    throw err;
  }

  await runFfmpegJob({
    jobId: params.jobId,
    inputPath: tempInputPath,
    title: params.title,
    format: params.format,
    resolution: params.resolution,
    audioBitrate: params.audioBitrate,
    fps: params.fps,
    noAudio: params.noAudio,
    startTime: params.startTime,
    endTime: params.endTime,
    cleanupInput: true,
  });
}

export async function downloadAndConvertUrl(params: {
  jobId: string;
  url: string;
  directMediaUrl?: string;
  title: string;
  format: MediaFormat;
  resolution: ResolutionOption;
  audioBitrate: string;
  fps: string;
  noAudio: boolean;
  startTime?: string;
  endTime?: string;
  cookiesPath?: string;
}): Promise<void> {
  const capabilities = await detectCapabilities();
  const isAudioOnly = AUDIO_FORMATS.has(params.format);
  const platform = detectPlatform(params.url);

  // Waterfall Step 1: Direct media URL or og:video URL
  if (params.directMediaUrl) {
    await downloadRemoteStreamToJob({
      ...params,
      targetUrl: params.directMediaUrl,
      message: 'Mengambil aliran media langsung...',
    });
    return;
  }

  // Waterfall Step 2: Zero-cookie Cobalt API (if configured via COBALT_API_URL)
  if (capabilities.cobalt && platform !== 'unknown') {
    updateJob(params.jobId, {
      state: 'downloading',
      progress: 8,
      message: 'Mengekstrak aliran tanpa cookies (Cobalt)...',
    });
    try {
      const cobaltStream = await resolveWithCobalt({
        url: params.url,
        isAudioOnly,
        resolution: params.resolution,
        audioBitrate: params.audioBitrate,
      });
      if (cobaltStream) {
        await downloadRemoteStreamToJob({
          ...params,
          targetUrl: cobaltStream,
          message: isAudioOnly
            ? 'Mengunduh trek audio untuk konversi MP3...'
            : 'Mengunduh aliran video...',
        });
        return;
      }
    } catch {
      // Fallback to next provider in waterfall
    }
  }

  // Waterfall Step 3: Zero-cookie Piped API for YouTube (if configured via PIPED_API_URL)
  if (capabilities.piped && platform === 'youtube') {
    updateJob(params.jobId, {
      state: 'downloading',
      progress: 9,
      message: 'Mengekstrak aliran tanpa cookies (Piped)...',
    });
    try {
      const pipedStream = await resolveWithPiped(params.url, isAudioOnly, params.resolution);
      if (pipedStream) {
        await downloadRemoteStreamToJob({
          ...params,
          targetUrl: pipedStream,
          message: isAudioOnly
            ? 'Mengunduh trek audio untuk konversi MP3...'
            : 'Mengunduh aliran video...',
        });
        return;
      }
    } catch {
      // Fallback to next provider in waterfall
    }
  }

  // Waterfall Step 4: Zero-cookie Invidious API for YouTube (if configured via INVIDIOUS_API_URL)
  if (capabilities.invidious && platform === 'youtube') {
    updateJob(params.jobId, {
      state: 'downloading',
      progress: 9,
      message: 'Mengekstrak aliran tanpa cookies (Invidious)...',
    });
    try {
      const invStream = await resolveWithInvidious(params.url, isAudioOnly, params.resolution);
      if (invStream) {
        await downloadRemoteStreamToJob({
          ...params,
          targetUrl: invStream,
          message: isAudioOnly
            ? 'Mengunduh trek audio untuk konversi MP3...'
            : 'Mengunduh aliran video...',
        });
        return;
      }
    } catch {
      // Fallback to next provider in waterfall
    }
  }

  // Waterfall Step 5: yt-dlp (with server YTDLP_COOKIES_PATH or optional session cookie if present)
  if (capabilities.ytdlp) {
    const tempBase = resolveSafeChildPath(JOBS_DIR, `${params.jobId}_src`);
    const outTemplate = `${tempBase}.%(ext)s`;
    const formatExpr = isAudioOnly
      ? 'bestaudio/best'
      : params.resolution === 'original'
        ? 'bestvideo+bestaudio/best'
        : `bestvideo[height<=${params.resolution}]+bestaudio/best[height<=${params.resolution}]/bestvideo+bestaudio/best`;

    updateJob(params.jobId, {
      state: 'downloading',
      progress: 10,
      message: isAudioOnly
        ? 'Mengunduh trek audio untuk konversi MP3...'
        : 'Mengunduh aliran video dari sumber...',
    });

    const runYtdlpOnce = (extraArgs: string[], selectedFormat: string) =>
      new Promise<void>((resolve, reject) => {
        const ytdlpArgs = [
          ...getYtdlpBaseArgs(params.cookiesPath),
          ...extraArgs,
          '-f',
          selectedFormat,
          '--newline',
          ...(isAudioOnly ? [] : ['--merge-output-format', 'mp4']),
          '-o',
          outTemplate,
          '--',
          params.url,
        ];

        const proc = spawn(ytdlpBinary, ytdlpArgs, { stdio: ['ignore', 'pipe', 'pipe'] });

        let stderr = '';
        proc.stdout.on('data', (chunk: Buffer) => {
          const line = chunk.toString();
          const pctMatch = line.match(/(\d+(?:\.\d+)?)%/);
          if (pctMatch) {
            const pct = Math.min(55, Math.max(10, Math.round(Number(pctMatch[1]) * 0.55)));
            updateJob(params.jobId, { progress: pct });
          }
        });
        proc.stderr.on('data', (chunk: Buffer) => {
          stderr = (stderr + chunk.toString()).slice(-2000);
        });
        proc.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(stderr || 'yt-dlp failed'));
        });
        proc.on('error', reject);
      });

    try {
      await runYtdlpOnce([], formatExpr);
    } catch (firstErr) {
      const rawMsg = firstErr instanceof Error ? firstErr.message : '';
      if (
        platform === 'youtube' &&
        rawMsg.toLowerCase().includes('requested format is not available')
      ) {
        try {
          await runYtdlpOnce(
            ['--extractor-args', 'youtube:player_client=web_safari,mweb,android'],
            isAudioOnly ? 'bestaudio/best' : 'bestvideo+bestaudio/best',
          );
        } catch (retryErr) {
          const retryMsg = retryErr instanceof Error ? retryErr.message : rawMsg;
          const parsed = formatYtdlpError(retryMsg, PLATFORM_LABELS[platform]);
          throw new Error(parsed.message);
        }
      } else {
        const parsed = formatYtdlpError(rawMsg, PLATFORM_LABELS[platform]);
        throw new Error(parsed.message);
      }
    }

    const files = fs
      .readdirSync(JOBS_DIR)
      .filter(
        (f) =>
          f.startsWith(`${params.jobId}_src.`) &&
          !f.endsWith('.part') &&
          !f.endsWith('.ytdl') &&
          !f.endsWith('.temp'),
      );
    if (!files.length) {
      throw new Error('Berkas hasil unduhan tidak ditemukan.');
    }
    const downloadedPath = resolveSafeChildPath(JOBS_DIR, files[0]);

    await runFfmpegJob({
      jobId: params.jobId,
      inputPath: downloadedPath,
      title: params.title,
      format: params.format,
      resolution: params.resolution,
      audioBitrate: params.audioBitrate,
      fps: params.fps,
      noAudio: params.noAudio,
      startTime: params.startTime,
      endTime: params.endTime,
      cleanupInput: true,
    });
    return;
  }

  // Final fallback for direct URLs when no provider/yt-dlp is enabled
  await downloadRemoteStreamToJob({
    ...params,
    targetUrl: params.url,
    message: 'Mengambil aliran media langsung...',
  });
}
