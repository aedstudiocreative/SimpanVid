import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateIPv4(mapped);
    }
  }
  // fc00::/7 unique local addresses
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  // fe80::/10 link-local
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true;
  }
  // ff00::/8 multicast
  if (normalized.startsWith('ff')) return true;
  return false;
}

export function isPrivateIp(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return isPrivateIPv4(address);
  if (family === 6) return isPrivateIPv6(address);
  return true;
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Tautan URL tidak boleh kosong.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Format tautan URL tidak valid.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Hanya tautan http:// dan https:// yang diizinkan.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Tautan dengan kredensial tertanam tidak diizinkan.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new Error('Nama host pada URL tidak valid.');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('Akses ke alamat jaringan internal tidak diizinkan.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new Error('Akses ke alamat IP privat atau lokal tidak diizinkan.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length) {
      throw new Error('Domain tidak dapat ditemukan.');
    }
    for (const record of records) {
      if (isPrivateIp(record.address)) {
        throw new Error('Domain mengarah ke alamat jaringan internal yang diblokir.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('internal')) {
      throw err;
    }
    if (err instanceof Error && err.message.includes('Domain tidak dapat')) {
      throw err;
    }
    // Some sandboxed DNS environments may reject direct lookup briefly — rethrow clearly
    throw new Error('Tidak dapat memverifikasi host tujuan. Periksa kembali tautan Anda.');
  }

  return parsed;
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = 4,
  timeoutMs = 12_000,
): Promise<Response> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validUrl = await validatePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(validUrl.toString(), {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; SimpanVid/1.0; +https://simpanvid.local)',
          ...(init.headers ?? {}),
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return response;
        }
        if (hop === maxRedirects) {
          throw new Error('Terlalu banyak pengalihan tautan (redirect).');
        }
        currentUrl = new URL(location, validUrl).toString();
        continue;
      }

      return response;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Gagal mengakses tautan setelah beberapa pengalihan.');
}

export function sanitizeFilename(name: string, fallback = 'simpanvid-media'): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 96);

  return cleaned || fallback;
}

export function resolveSafeChildPath(baseDir: string, filename: string): string {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, path.basename(filename));
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('Jalur berkas tidak valid.');
  }
  return resolved;
}

export function validateTimeOffset(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  if (/^\d{1,5}(\.\d{1,3})?$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\d{1,2}:[0-5]\d(:[0-5]\d(\.\d{1,3})?)?$/.test(trimmed)) {
    return trimmed;
  }
  throw new Error('Format waktu potong harus berupa detik (contoh: 15) atau MM:SS / HH:MM:SS.');
}

export function isAllowedFormat(format: string): format is
  | 'mp4'
  | 'webm'
  | 'mkv'
  | 'mov'
  | 'avi'
  | 'mp3'
  | 'm4a'
  | 'wav'
  | 'flac'
  | 'gif' {
  return ['mp4', 'webm', 'mkv', 'mov', 'avi', 'mp3', 'm4a', 'wav', 'flac', 'gif'].includes(format);
}

export function isAllowedResolution(res: string): res is
  | 'original'
  | '2160'
  | '1440'
  | '1080'
  | '720'
  | '480'
  | '360' {
  return ['original', '2160', '1440', '1080', '720', '480', '360'].includes(res);
}

export function isAllowedAudioBitrate(bitrate: string): bitrate is
  | '320k'
  | '256k'
  | '192k'
  | '128k'
  | '96k' {
  return ['320k', '256k', '192k', '128k', '96k'].includes(bitrate);
}

export function isAllowedFps(fps: string): fps is 'original' | '60' | '30' | '24' {
  return ['original', '60', '30', '24'].includes(fps);
}
