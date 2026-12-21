import type { AudioBitrateOption, FpsOption, MediaFormat, ResolutionOption } from '../types/media';
import { apiUrl } from './api';
import { isNativeAndroidEngine } from './nativeEngine';

export interface FormatDef {
  id: MediaFormat;
  label: string;
  group: 'video' | 'audio' | 'animasi';
  desc: string;
}

export const FORMAT_OPTIONS: FormatDef[] = [
  { id: 'mp4', label: 'MP4', group: 'video', desc: 'Kompatibel di semua perangkat (H.264)' },
  { id: 'webm', label: 'WebM', group: 'video', desc: 'Efisien untuk web (VP9 / Opus)' },
  { id: 'mkv', label: 'MKV', group: 'video', desc: 'Wadah fleksibel kualitas penuh' },
  { id: 'mov', label: 'MOV', group: 'video', desc: 'Ideal untuk editing & macOS' },
  { id: 'avi', label: 'AVI', group: 'video', desc: 'Kompatibilitas pemutar klasik' },
  { id: 'mp3', label: 'MP3', group: 'audio', desc: 'Audio universal ukuran ringan' },
  { id: 'm4a', label: 'M4A', group: 'audio', desc: 'Audio AAC kualitas jernih' },
  { id: 'wav', label: 'WAV', group: 'audio', desc: 'Audio PCM tanpa kompresi' },
  { id: 'flac', label: 'FLAC', group: 'audio', desc: 'Audio lossless resolusi tinggi' },
  { id: 'gif', label: 'GIF', group: 'animasi', desc: 'Klip animasi pendek tanpa suara' },
];

export const AUDIO_ONLY_FORMATS = new Set<MediaFormat>(['mp3', 'm4a', 'wav', 'flac']);

export const RESOLUTION_OPTIONS: Array<{ id: ResolutionOption; label: string; detail: string }> = [
  { id: 'original', label: 'Asli', detail: 'Ikuti sumber' },
  { id: '2160', label: '4K (2160p)', detail: 'Ultra HD' },
  { id: '1440', label: '2K (1440p)', detail: 'Quad HD' },
  { id: '1080', label: '1080p', detail: 'Full HD' },
  { id: '720', label: '720p', detail: 'HD' },
  { id: '480', label: '480p', detail: 'SD' },
  { id: '360', label: '360p', detail: 'Hemat data' },
];

export const BITRATE_OPTIONS: Array<{ id: AudioBitrateOption; label: string }> = [
  { id: '320k', label: '320 kbps' },
  { id: '256k', label: '256 kbps' },
  { id: '192k', label: '192 kbps' },
  { id: '128k', label: '128 kbps' },
  { id: '96k', label: '96 kbps' },
];

export const FPS_OPTIONS: Array<{ id: FpsOption; label: string }> = [
  { id: 'original', label: 'FPS Asli' },
  { id: '60', label: '60 fps' },
  { id: '30', label: '30 fps' },
  { id: '24', label: '24 fps' },
];

export const SUPPORTED_PLATFORMS = [
  'YouTube',
  'TikTok',
  'Instagram',
  'Facebook',
  'X (Twitter)',
  'Reddit',
  'Vimeo',
  'Dailymotion',
  'Pinterest',
  'Threads',
  'SoundCloud',
  'Tautan Langsung (.mp4 / .webm / .mp3)',
];

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes <= 0) {
    return '—';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(val >= 100 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function formatResolutionLabel(res: string, format: MediaFormat): string {
  if (AUDIO_ONLY_FORMATS.has(format)) return 'Audio';
  if (res === '2160') return '4K · 2160p';
  if (res === '1440') return '2K · 1440p';
  if (res === 'original') return 'Resolusi Asli';
  return `${res}p`;
}

export function formatRelativeDate(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(timestamp).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function buildThumbnailSrc(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('/')) return apiUrl(rawUrl);
  if (isNativeAndroidEngine()) return rawUrl;
  return apiUrl(`/api/thumbnail?url=${encodeURIComponent(rawUrl)}`);
}
