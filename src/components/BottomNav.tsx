import { Download, History, Layers, Repeat2 } from 'lucide-react';
import type { ComponentType } from 'react';
import type { AppView } from '../types/media';

interface BottomNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: 'pengunduh', label: 'Pengunduh', icon: Download },
  { id: 'batch', label: 'Unduh Batch', icon: Layers },
  { id: 'konverter', label: 'Konverter', icon: Repeat2 },
  { id: 'riwayat', label: 'Riwayat', icon: History },
];

export function BottomNav({ activeView, onNavigate }: BottomNavProps) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-sky-200/80 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-sky-300/15 dark:bg-[#050911]/88"
    >
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-4 items-center px-2">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400 ${
                active
                  ? 'text-[#1D6BFF] dark:text-sky-300'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-sky-100'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[3px] w-12 -translate-x-1/2 rounded-b-full bg-gradient-to-r from-[#1A5EFF] via-[#38BDF8] to-[#1A5EFF] shadow-[0_2px_14px_rgba(56,189,248,0.85)]"
                />
              )}
              <Icon
                className={`h-[19px] w-[19px] stroke-[2] transition-transform duration-150 ${
                  active ? 'scale-105 drop-shadow-[0_0_8px_rgba(56,189,248,0.65)]' : ''
                }`}
              />
              <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
