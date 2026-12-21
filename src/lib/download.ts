import { apiUrl } from './api';

function parseDispositionFilename(header: string | null): string | undefined {
  if (!header) return undefined;
  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // Fallback below
    }
  }
  const plainMatch = header.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i);
  const raw = plainMatch?.[1] || plainMatch?.[2];
  return raw ? raw.trim().replace(/^"|"$/g, '') : undefined;
}

export async function downloadJobFile(
  jobId: string,
  fallbackFilename?: string,
): Promise<void> {
  const res = await fetch(apiUrl(`/api/jobs/${encodeURIComponent(jobId)}/file`), {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: '*/*',
    },
  });

  if (!res.ok) {
    let message = 'Gagal mengunduh berkas dari server.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // Keep default message
    }
    throw new Error(message);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      'Server mengembalikan halaman HTML alih-alih berkas media. Muat ulang halaman lalu coba unduh kembali.',
    );
  }

  const filename =
    fallbackFilename ||
    parseDispositionFilename(res.headers.get('content-disposition')) ||
    `simpanvid-${jobId}`;

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Keep object URL alive long enough for mobile browsers (Edge/Chrome Android) to finish saving
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 60_000);
  }
}
