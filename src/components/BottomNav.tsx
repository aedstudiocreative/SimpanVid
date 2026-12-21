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
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200/90 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-slate-800/90 dark:bg-[#0B0F17]/90"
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
              className={`relative flex h-full min-h-[44px] flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0B5FFF] ${
                active
                  ? 'text-[#0B5FFF] dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-0.5 w-10 -translate-x-1/2 rounded-b-full bg-[#0B5FFF] dark:bg-blue-400"
                />
              )}
              <Icon className="h-[19px] w-[19px] stroke-[2]" />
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
