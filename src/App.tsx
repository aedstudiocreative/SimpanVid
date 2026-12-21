import { useCallback, useEffect, useState } from 'react';
import { BatchDownloader } from './components/BatchDownloader';
import { BottomNav } from './components/BottomNav';
import { ExitConfirmModal } from './components/ExitConfirmModal';
import { FormatConverter } from './components/FormatConverter';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { InfoModal, type InfoDocId } from './components/InfoModal';
import { PullToRefresh } from './components/PullToRefresh';
import { ShowcaseSection } from './components/ShowcaseSection';
import { SingleDownloader } from './components/SingleDownloader';
import {
  appendHistoryItem,
  clearAllHistory,
  loadHistory,
  removeHistoryItem,
} from './lib/history';
import { isNativeAndroidEngine, nativeExitApp } from './lib/nativeEngine';
import type { AppView, HistoryItem } from './types/media';

const THEME_KEY = 'simpanvid_theme';
const TITLE_VARIANT_COUNT = 6;

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('pengunduh');
  const [activeInfoDoc, setActiveInfoDoc] = useState<InfoDocId | null>(null);
  const [showExitModal, setShowExitModal] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());
  const [reuseUrl, setReuseUrl] = useState<string | undefined>(undefined);
  const [titleVariant, setTitleVariant] = useState<number>(() =>
    Math.floor(Math.random() * TITLE_VARIANT_COUNT),
  );
  const isNative = isNativeAndroidEngine();

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#050911' : '#EEF4FB');
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  // Handle Android hardware / gesture back button dispatched by MainActivity
  useEffect(() => {
    function handleHardwareBack() {
      if (activeInfoDoc !== null) {
        setActiveInfoDoc(null);
        return;
      }
      if (showExitModal) {
        setShowExitModal(false);
        return;
      }
      if (activeView !== 'pengunduh') {
        setActiveView('pengunduh');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setShowExitModal(true);
    }

    window.addEventListener('simpanvid:back', handleHardwareBack);
    return () => window.removeEventListener('simpanvid:back', handleHardwareBack);
  }, [activeInfoDoc, showExitModal, activeView]);

  const handleShuffleTitle = useCallback(() => {
    setTitleVariant((prev) => (prev + 1) % TITLE_VARIANT_COUNT);
  }, []);

  const handlePullRefresh = useCallback(() => {
    setHistory(loadHistory());
    setTitleVariant((prev) => (prev + 1) % TITLE_VARIANT_COUNT);
  }, []);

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

  function handleConfirmExit() {
    setShowExitModal(false);
    if (isNative) {
      void nativeExitApp();
    }
  }

  return (
    <div className="sv-ambient-bg relative flex min-h-screen flex-col text-slate-900 transition-colors dark:text-slate-100">
      <div
        aria-hidden="true"
        className="sv-hero-aura pointer-events-none fixed left-1/2 top-[-120px] z-0 h-[360px] w-[min(92vw,760px)] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(37,137,255,0.22)_0%,rgba(56,189,248,0.12)_42%,transparent_72%)] blur-2xl dark:bg-[radial-gradient(ellipse_at_center,rgba(37,137,255,0.34)_0%,rgba(56,189,248,0.16)_42%,transparent_72%)]"
      />
      <Header
        onNavigate={handleNavigate}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <PullToRefresh
        onRefresh={handlePullRefresh}
        disabled={activeInfoDoc !== null || showExitModal}
      >
        <main className="flex-1">
          {activeView === 'pengunduh' && (
            <>
              <SingleDownloader
                initialUrl={reuseUrl}
                titleVariant={titleVariant}
                onShuffleTitle={handleShuffleTitle}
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
      </PullToRefresh>

      {/* Footer extends behind fixed BottomNav so zero empty gap remains underneath */}
      <footer className="relative z-10 border-t border-sky-200/70 bg-white/70 pb-[calc(4rem+env(safe-area-inset-bottom))] backdrop-blur-md dark:border-sky-300/10 dark:bg-[#050911]/80">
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

      <ExitConfirmModal
        open={showExitModal}
        isNative={isNative}
        onCancel={() => setShowExitModal(false)}
        onConfirm={handleConfirmExit}
      />
    </div>
  );
}
