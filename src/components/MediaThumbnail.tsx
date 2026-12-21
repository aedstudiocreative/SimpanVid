import { Film } from 'lucide-react';
import { useState } from 'react';
import { buildThumbnailSrc } from '../lib/constants';

interface MediaThumbnailProps {
  src?: string;
  alt: string;
  platformLabel?: string;
  className?: string;
}

export function MediaThumbnail({ src, alt, platformLabel, className = '' }: MediaThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = !failed ? buildThumbnailSrc(src) : undefined;

  if (!resolvedSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-400 dark:bg-slate-800/80 dark:text-slate-500 ${className}`}
        aria-label={alt}
      >
        <Film className="h-6 w-6 stroke-[1.5]" />
        {platformLabel && (
          <span className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {platformLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
