import { Moon, Sun } from 'lucide-react';
import type { AppView } from '../types/media';

interface HeaderProps {
  onNavigate: (view: AppView) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Header({ onNavigate, isDark, onToggleTheme }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F7F8FA]/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B0F17]/90">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onNavigate('pengunduh')}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5FFF] focus-visible:ring-offset-2 dark:text-white dark:focus-visible:ring-offset-[#0B0F17]"
        >
          <img
            src="/favicon.png"
            alt=""
            width={26}
            height={26}
            className="h-[26px] w-[26px] rounded-lg object-cover ring-1 ring-slate-200/80 dark:ring-slate-700/80"
          />
          <span>SimpanVid</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5FFF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:text-white"
        >
          {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{isDark ? 'Terang' : 'Gelap'}</span>
        </button>
      </div>
    </header>
  );
}
