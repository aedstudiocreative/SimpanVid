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

export type AudioBitrateOption = '320k' | '256k' | '192k' | '128k' | '96k';

export type FpsOption = 'original' | '60' | '30' | '24';

export type AppView = 'pengunduh' | 'batch' | 'konverter' | 'riwayat';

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

export interface JobStatus {
  id: string;
  state: 'queued' | 'downloading' | 'converting' | 'completed' | 'error';
  progress: number;
  message: string;
  title: string;
  format: string;
  resolution: string;
  outputFilename?: string;
  outputSize?: number;
  width?: number;
  height?: number;
  duration?: number;
  error?: string;
}

export interface UploadInfo {
  uploadId: string;
  originalName: string;
  size: number;
  duration?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  hasAudio: boolean;
  hasVideo: boolean;
}

export interface BatchItem {
  id: string;
  url: string;
  status: 'pending' | 'inspecting' | 'ready' | 'needs-ytdlp' | 'downloading' | 'completed' | 'error';
  info?: MediaInfo;
  format: MediaFormat;
  resolution: ResolutionOption;
  progress: number;
  jobId?: string;
  outputFilename?: string;
  outputSize?: number;
  error?: string;
}

export interface HistoryItem {
  id: string;
  source: 'url' | 'konverter';
  url?: string;
  platformLabel: string;
  title: string;
  format: MediaFormat;
  resolution: string;
  outputSize?: number;
  thumbnail?: string;
  timestamp: number;
}
