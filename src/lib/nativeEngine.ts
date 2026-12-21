import type {
  AudioBitrateOption,
  FpsOption,
  MediaFormat,
  MediaInfo,
  ResolutionOption,
} from '../types/media';

export interface NativeProgressEvent {
  jobId: string;
  state: 'downloading' | 'converting' | 'completed' | 'error';
  progress: number;
  message: string;
  outputFilename?: string;
  outputSize?: number;
  error?: string;
}

interface NativePluginHandle {
  remove: () => Promise<void>;
}

interface SimpanVidNativePlugin {
  getVersion: () => Promise<{ ready: boolean; engine: string; ytdlpVersion: string }>;
  updateEngine: () => Promise<{ status: string; ytdlpVersion: string }>;
  inspect: (params: { url: string }) => Promise<MediaInfo>;
  download: (params: {
    jobId: string;
    url: string;
    title: string;
    format: MediaFormat;
    resolution: ResolutionOption;
    audioBitrate: AudioBitrateOption;
    fps: FpsOption;
    noAudio: boolean;
    startTime?: string;
    endTime?: string;
  }) => Promise<{ jobId: string; title: string }>;
  cancel: (params: { jobId: string }) => Promise<{ ok: boolean }>;
  addListener: (
    eventName: 'downloadProgress',
    callback: (event: NativeProgressEvent) => void,
  ) => Promise<NativePluginHandle>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      SimpanVidNative?: SimpanVidNativePlugin;
    };
  };
}

function getNativePlugin(): SimpanVidNativePlugin | null {
  if (typeof window === 'undefined') return null;
  const win = window as CapacitorWindow;
  return win.Capacitor?.Plugins?.SimpanVidNative ?? null;
}

export function isNativeAndroidEngine(): boolean {
  return getNativePlugin() !== null;
}

export async function nativeGetVersion(): Promise<{
  ready: boolean;
  engine: string;
  ytdlpVersion: string;
}> {
  const plugin = getNativePlugin();
  if (!plugin) throw new Error('Mesin native APK tidak tersedia.');
  return plugin.getVersion();
}

export async function nativeUpdateEngine(): Promise<{
  status: string;
  ytdlpVersion: string;
}> {
  const plugin = getNativePlugin();
  if (!plugin) throw new Error('Mesin native APK tidak tersedia.');
  return plugin.updateEngine();
}

export async function nativeInspect(url: string): Promise<MediaInfo> {
  const plugin = getNativePlugin();
  if (!plugin) throw new Error('Mesin native APK tidak tersedia.');
  return plugin.inspect({ url });
}

export async function nativeStartDownload(
  params: {
    url: string;
    title: string;
    format: MediaFormat;
    resolution: ResolutionOption;
    audioBitrate: AudioBitrateOption;
    fps: FpsOption;
    noAudio: boolean;
    startTime?: string;
    endTime?: string;
  },
  onProgress: (event: NativeProgressEvent) => void,
): Promise<{ jobId: string; dispose: () => void }> {
  const plugin = getNativePlugin();
  if (!plugin) throw new Error('Mesin native APK tidak tersedia.');

  const jobId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let handle: NativePluginHandle | null = null;
  const dispose = () => {
    if (handle) {
      void handle.remove().catch(() => {});
      handle = null;
    }
  };

  handle = await plugin.addListener('downloadProgress', (event) => {
    if (event.jobId !== jobId) return;
    onProgress(event);
    if (event.state === 'completed' || event.state === 'error') {
      dispose();
    }
  });

  try {
    await plugin.download({
      jobId,
      ...params,
    });
  } catch (err) {
    dispose();
    throw err;
  }

  return { jobId, dispose };
}

export async function nativeCancelDownload(jobId: string): Promise<void> {
  const plugin = getNativePlugin();
  if (!plugin) return;
  await plugin.cancel({ jobId }).catch(() => {});
}
