import { useEffect, useState } from 'react';
import { BatchDownloader } from './components/BatchDownloader';
import { BottomNav } from './components/BottomNav';
import { FormatConverter } from './components/FormatConverter';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { InfoModal, type InfoDocId } from './components/InfoModal';
import { ShowcaseSection } from './components/ShowcaseSection';
import { SingleDownloader } from './components/SingleDownloader';
import {
  appendHistoryItem,
  clearAllHistory,
  loadHistory,
  removeHistoryItem,
} from './lib/history';
import type { AppView, HistoryItem } from './types/media';

const THEME_KEY = 'simpanvid_theme';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('pengunduh');
  const [activeInfoDoc, setActiveInfoDoc] = useState<InfoDocId | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [reuseUrl, setReuseUrl] = useState<string | undefined>(undefined);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  function handleNavigate(view: AppView) {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleRecordHistory(item: Omit<HistoryItem, 'id' | 'timestamp'>) {
    setHistory(appendHistoryItem(item));
  }

  function handleRemoveHistory(id: string) {
    setHistory(removeHistoryItem(id));
  }

  function handleClearHistory() {
    setHistory(clearAllHistory());
  }

  function handleReuseUrl(url: string) {
    setReuseUrl(url);
    setActiveView('pengunduh');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FA] text-slate-900 transition-colors dark:bg-[#0B0F17] dark:text-slate-100">
      <Header
        onNavigate={handleNavigate}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex-1">
        {activeView === 'pengunduh' && (
          <>
            <SingleDownloader
              initialUrl={reuseUrl}
              onConsumeInitialUrl={() => setReuseUrl(undefined)}
              onSwitchToConverter={() => handleNavigate('konverter')}
              onRecordHistory={handleRecordHistory}
            />
            <ShowcaseSection />
          </>
        )}

        {activeView === 'batch' && (
          <BatchDownloader
            onRecordHistory={handleRecordHistory}
            onSwitchToConverter={() => handleNavigate('konverter')}
          />
        )}

        {activeView === 'konverter' && (
          <FormatConverter onRecordHistory={handleRecordHistory} />
        )}

        {activeView === 'riwayat' && (
          <HistoryView
            items={history}
            onReuseUrl={handleReuseUrl}
            onRemoveItem={handleRemoveHistory}
            onClearAll={handleClearHistory}
            onStartDownloading={() => handleNavigate('pengunduh')}
          />
        )}
      </main>

      {/* Footer extends behind fixed BottomNav so zero empty gap remains underneath */}
      <footer className="border-t border-slate-200 bg-white pb-[calc(4rem+env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-3 px-4 py-5 text-center text-xs text-slate-500 sm:flex-row sm:text-left dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-start">
            <button
              type="button"
              onClick={() => setActiveInfoDoc('tentang')}
              className="transition-colors hover:text-slate-900 dark:hover:text-white"
            >
              Tentang Aplikasi
            </button>
            <button
              type="button"
              onClick={() => setActiveInfoDoc('syarat')}
              className="transition-colors hover:text-slate-900 dark:hover:text-white"
            >
              Syarat &amp; Ketentuan
            </button>
            <button
              type="button"
              onClick={() => setActiveInfoDoc('privasi')}
              className="transition-colors hover:text-slate-900 dark:hover:text-white"
            >
              Kebijakan &amp; Privasi
            </button>
          </div>
          <p className="font-medium text-slate-600 dark:text-slate-300">
            @ {new Date().getFullYear()} SimpanVid | Aed Studio Creative
          </p>
        </div>
      </footer>

      <BottomNav activeView={activeView} onNavigate={handleNavigate} />

      <InfoModal
        activeDoc={activeInfoDoc}
        onSelectDoc={setActiveInfoDoc}
        onClose={() => setActiveInfoDoc(null)}
      />
    </div>
  );
}
