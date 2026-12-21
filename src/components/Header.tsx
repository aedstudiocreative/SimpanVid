import { Moon, Sun } from 'lucide-react';
import type { AppView } from '../types/media';

interface HeaderProps {
  onNavigate: (view: AppView) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Header({ onNavigate, isDark, onToggleTheme }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-sky-200/70 bg-[#EEF4FB]/80 backdrop-blur-xl dark:border-sky-300/12 dark:bg-[#050911]/80">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onNavigate('pengunduh')}
          className="group inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:text-white dark:focus-visible:ring-offset-[#050911]"
        >
          <img
            src="/favicon.png"
            alt=""
            width={28}
            height={28}
            className="sv-logo-glow h-7 w-7 rounded-lg object-cover ring-1 ring-sky-300/50 transition-transform duration-200 group-hover:scale-105"
          />
          <span className="sv-title-gradient">SimpanVid</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-sky-200/90 bg-white/80 px-3.5 text-xs font-medium text-slate-700 backdrop-blur-md transition-all hover:border-sky-400/60 hover:text-sky-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-300/20 dark:bg-[#0B1322]/80 dark:text-sky-100 dark:hover:border-sky-400/50 dark:hover:text-white"
        >
          {isDark ? <Sun className="h-3.5 w-3.5 text-sky-300" /> : <Moon className="h-3.5 w-3.5 text-blue-600" />}
          <span>{isDark ? 'Terang' : 'Gelap'}</span>
        </button>
      </div>
    </header>
  );
}
