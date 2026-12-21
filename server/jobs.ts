import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type JobState = 'queued' | 'downloading' | 'converting' | 'completed' | 'error';

export interface JobRecord {
  id: string;
  state: JobState;
  progress: number; // 0..100
  message: string;
  title: string;
  format: string;
  resolution: string;
  outputFilename?: string;
  outputPath?: string;
  outputSize?: number;
  width?: number;
  height?: number;
  duration?: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface UploadRecord {
  id: string;
  originalName: string;
  filePath: string;
  mimeType: string;
  size: number;
  duration?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  hasAudio: boolean;
  hasVideo: boolean;
  createdAt: number;
}

interface CookieRecord {
  token: string;
  filePath: string;
  createdAt: number;
}

export const JOBS_DIR = path.join(os.tmpdir(), 'simpanvid-jobs');
export const UPLOADS_DIR = path.join(os.tmpdir(), 'simpanvid-uploads');
export const COOKIES_DIR = path.join(os.tmpdir(), 'simpanvid-cookies');

const MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes

const jobs = new Map<string, JobRecord>();
const uploads = new Map<string, UploadRecord>();
const cookiesStore = new Map<string, CookieRecord>();

export function ensureTempDirs(): void {
  fs.mkdirSync(JOBS_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(COOKIES_DIR, { recursive: true, mode: 0o700 });
}

export function createJob(params: {
  title: string;
  format: string;
  resolution: string;
  message?: string;
}): JobRecord {
  const id = crypto.randomUUID();
  const now = Date.now();
  const job: JobRecord = {
    id,
    state: 'queued',
    progress: 0,
    message: params.message ?? 'Menyiapkan antrean...',
    title: params.title,
    format: params.format,
    resolution: params.resolution,
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(id, job);
  return job;
}

export function updateJob(id: string, patch: Partial<JobRecord>): JobRecord | undefined {
  const job = jobs.get(id);
  if (!job) return undefined;
  Object.assign(job, patch, { updatedAt: Date.now() });
  return job;
}

export function getJob(id: string): JobRecord | undefined {
  return jobs.get(id);
}

export function saveUpload(record: Omit<UploadRecord, 'createdAt'>): UploadRecord {
  const full: UploadRecord = { ...record, createdAt: Date.now() };
  uploads.set(record.id, full);
  return full;
}

export function getUpload(id: string): UploadRecord | undefined {
  return uploads.get(id);
}

export function saveCookiesFile(content: string): string {
  const token = crypto.randomUUID();
  const filePath = path.join(COOKIES_DIR, `${token}.txt`);
  fs.writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });
  cookiesStore.set(token, { token, filePath, createdAt: Date.now() });
  return token;
}

export function getCookiesPath(token?: unknown): string | undefined {
  if (typeof token === 'string' && token.trim()) {
    const rec = cookiesStore.get(token.trim());
    if (rec && fs.existsSync(rec.filePath)) {
      return rec.filePath;
    }
  }
  const envPath = process.env.YTDLP_COOKIES_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }
  return undefined;
}

export function deleteCookiesFile(token: string): boolean {
  const rec = cookiesStore.get(token);
  if (!rec) return false;
  safeUnlink(rec.filePath);
  cookiesStore.delete(token);
  return true;
}

export function safeUnlink(filePath?: string): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

export function cleanupExpiredFiles(): void {
  const now = Date.now();

  for (const [id, job] of jobs.entries()) {
    if (now - job.updatedAt > MAX_AGE_MS) {
      safeUnlink(job.outputPath);
      jobs.delete(id);
    }
  }

  for (const [id, upload] of uploads.entries()) {
    if (now - upload.createdAt > MAX_AGE_MS) {
      safeUnlink(upload.filePath);
      uploads.delete(id);
    }
  }

  for (const [token, rec] of cookiesStore.entries()) {
    if (now - rec.createdAt > MAX_AGE_MS) {
      safeUnlink(rec.filePath);
      cookiesStore.delete(token);
    }
  }
}

export function startCleanupScheduler(): void {
  const timer = setInterval(cleanupExpiredFiles, 5 * 60 * 1000);
  timer.unref();
}
