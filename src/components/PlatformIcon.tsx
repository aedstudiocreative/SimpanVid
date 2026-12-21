import type { PlatformId } from '../types/media';

interface PlatformIconProps {
  platform: Exclude<PlatformId, 'unknown'>;
  className?: string;
}

export function PlatformIcon({ platform, className = 'h-6 w-6' }: PlatformIconProps) {
  switch (platform) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0000" />
          <path d="M10 9.2L15.4 12 10 14.8V9.2Z" fill="#FFFFFF" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#111827" />
          <path
            d="M14.2 6.2c.4 1.6 1.5 2.7 3.1 2.9v2.2c-1.1 0-2.1-.3-3.1-.9v4.1a3.9 3.9 0 1 1-3.4-3.9v2.3a1.6 1.6 0 1 0 1.2 1.6V6.2h2.2Z"
            fill="#FFFFFF"
          />
          <path
            d="M13.5 6.2c.4 1.6 1.5 2.7 3.1 2.9v.7c-1.4-.2-2.5-1.1-3.1-2.5v-.1h-1.5v7.5"
            stroke="#25F4EE"
            strokeWidth="0.9"
            fill="none"
          />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F58529" />
              <stop offset="50%" stopColor="#DD2A7B" />
              <stop offset="100%" stopColor="#515BD4" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#ig-grad)" />
          <rect x="6.5" y="6.5" width="11" height="11" rx="3.2" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
          <circle cx="12" cy="12" r="2.7" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
          <circle cx="15.3" cy="8.7" r="0.9" fill="#FFFFFF" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#1877F2" />
          <path
            d="M13.4 19v-6.2h2.1l.3-2.4h-2.4V8.8c0-.7.2-1.2 1.2-1.2h1.3V5.4c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v1.8H8.7v2.4h2.1V19h2.6Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F172A" />
          <path
            d="M16.7 6.5h2l-4.4 5 5.1 6h-4l-3.1-3.9-3.6 3.9h-2l4.7-5.3L6.6 6.5h4.1l2.8 3.6 3.2-3.6Zm-.7 9.9h1.1L9.9 7.5H8.7l7.3 8.9Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'reddit':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#FF4500" />
          <circle cx="12" cy="13" r="4.8" fill="#FFFFFF" />
          <circle cx="7.4" cy="11.6" r="1.1" fill="#FFFFFF" />
          <circle cx="16.6" cy="11.6" r="1.1" fill="#FFFFFF" />
          <circle cx="10.2" cy="12.5" r="0.85" fill="#FF4500" />
          <circle cx="13.8" cy="12.5" r="0.85" fill="#FF4500" />
          <path d="M10.2 15c.5.5 1.1.7 1.8.7s1.3-.2 1.8-.7" stroke="#FF4500" strokeWidth="1" strokeLinecap="round" fill="none" />
          <path d="M12 8.2l1-2.5 2.4.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="16" cy="6.4" r="0.9" fill="#FFFFFF" />
        </svg>
      );
    case 'vimeo':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#1AB7EA" />
          <path
            d="M17.9 9.4c-.1 1.4-1 3.3-2.9 5.7-1.9 2.5-3.5 3.7-4.8 3.7-.8 0-1.5-.7-2-2.2l-1.1-4c-.4-1.5-.8-2.2-1.3-2.2-.1 0-.5.2-1.1.7L4 10.2c.7-.6 1.4-1.2 2-1.8.9-.8 1.6-1.2 2-1.2 1.1-.1 1.7.6 1.9 2.2.3 1.7.4 2.7.5 3.1.3 1.4.7 2.1 1 2.1.3 0 .8-.5 1.4-1.4.6-.9.9-1.6 1-2.1.1-.8-.2-1.3-1-1.3-.4 0-.7.1-1.1.2.7-2.4 2.1-3.5 4.2-3.4 1.5 0 2.1 1 2 2.8Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'dailymotion':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#0066DC" />
          <path
            d="M15.4 6.5v11h-2.2v-1c-.6.7-1.4 1.1-2.4 1.1-2.1 0-3.6-1.7-3.6-4s1.5-4 3.6-4c1 0 1.8.4 2.4 1.1V6.5h2.2Zm-2.1 7.1c0-1.2-.8-2-1.9-2s-1.9.8-1.9 2 .8 2 1.9 2 1.9-.8 1.9-2Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'pinterest':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#E60023" />
          <path
            d="M12.2 6.2c-3.1 0-4.9 2.1-4.9 4.3 0 1.1.6 2.3 1.5 2.7.2.1.3 0 .3-.2l.3-1.1c0-.1 0-.2-.1-.3-.3-.4-.5-1-.5-1.6 0-1.6 1.2-3 3.2-3 1.7 0 2.9 1.1 2.9 2.7 0 1.8-.9 3.1-2.1 3.1-.7 0-1.2-.6-1-1.3.2-.8.6-1.7.6-2.3 0-.5-.3-1-.9-1-.7 0-1.2.7-1.2 1.7 0 .6.2 1 .2 1l-.9 3.7c-.2.9-.1 2 0 2.2 0 .1.1.1.2 0 .1-.1 1-1.3 1.3-2.3l.5-1.7c.3.5 1 .9 1.8.9 2.4 0 4.1-2.2 4.1-5 0-2.6-2.2-4.7-5.4-4.7Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'threads':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#18181B" />
          <path
            d="M15.6 11.4c-.2-2.2-1.5-3.6-3.7-3.6-1.5 0-2.7.7-3.3 1.8l1.4.8c.4-.6 1-1 1.8-1 1.1 0 1.8.6 2 1.6-1.1-.3-2.3-.2-3.2.2-1.3.6-2 1.7-1.9 3 .1 1.4 1.2 2.4 2.7 2.4 1.4 0 2.4-.7 2.9-1.9.4.3.8.8.8 1.5 0 1.5-1.3 2.5-3.4 2.5-2.6 0-4.3-1.8-4.3-4.6 0-2.9 1.8-4.8 4.4-4.8 1.9 0 3.2.8 3.9 2.1m-4.2 3.8c-.7 0-1.2-.4-1.3-.9 0-.6.5-1.1 1.5-1.3.6-.1 1.3-.1 2 .1-.1 1.3-.9 2.1-2.2 2.1Z"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'soundcloud':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#FF5500" />
          <path
            d="M5.5 13v2.5M7.5 11.5v4M9.5 10.5v5"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M11.5 15.5h5.2a2.2 2.2 0 0 0 .2-4.4 3.4 3.4 0 0 0-5.4-1.7v6.1Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'direct':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#0B5FFF" />
          <path
            d="M12 7v7.5m0 0-3-3m3 3 3-3M7.5 17h9"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      );
  }
}
