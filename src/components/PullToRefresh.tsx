import { Loader2, ArrowDown } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  disabled?: boolean;
  children: ReactNode;
}

const PULL_THRESHOLD = 68;
const MAX_PULL = 96;

function isInteractiveStart(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('input, textarea, select, [role="dialog"], [data-no-ptr="true"]'),
  );
}

export function PullToRefresh({
  onRefresh,
  disabled = false,
  children,
}: PullToRefreshProps) {
  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (disabled || refreshing || e.touches.length !== 1) return;
    if (window.scrollY > 2) return;
    if (isInteractiveStart(e.target)) return;
    startYRef.current = e.touches[0].clientY;
    pullingRef.current = false;
  }

  function handleTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (disabled || refreshing || startYRef.current === null || e.touches.length !== 1) {
      return;
    }
    if (window.scrollY > 2 && !pullingRef.current) {
      startYRef.current = null;
      return;
    }
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 12) {
      pullingRef.current = true;
      // Gentle resistance curve so pulling feels tactile and natural
      const damped = Math.min(MAX_PULL, Math.round((delta - 12) * 0.55));
      setPullDistance(damped);
    } else if (pullingRef.current) {
      setPullDistance(0);
    }
  }

  async function handleTouchEnd() {
    if (startYRef.current === null && !pullingRef.current) return;
    const reachedThreshold = pullDistance >= PULL_THRESHOLD;
    startYRef.current = null;
    pullingRef.current = false;

    if (!reachedThreshold || refreshing || disabled) {
      setPullDistance(0);
      return;
    }

    setRefreshing(true);
    setPullDistance(52);
    try {
      await Promise.resolve(onRefresh());
      await new Promise((resolve) => window.setTimeout(resolve, 420));
    } finally {
      setRefreshing(false);
      setPullDistance(0);
    }
  }

  const ready = pullDistance >= PULL_THRESHOLD;
  const visible = pullDistance > 6 || refreshing;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => void handleTouchEnd()}
      onTouchCancel={() => {
        startYRef.current = null;
        pullingRef.current = false;
        if (!refreshing) setPullDistance(0);
      }}
      className="relative flex flex-1 flex-col"
    >
      {/* Floating indicator anchored near top of content */}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed left-1/2 top-16 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-slate-700 shadow-md backdrop-blur transition-all duration-150 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          transform: `translate(-50%, ${Math.max(-16, pullDistance - 48)}px)`,
        }}
      >
        {refreshing ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0B5FFF] dark:text-blue-400" />
            <span>Menyegarkan tampilan...</span>
          </>
        ) : (
          <>
            <ArrowDown
              className={`h-3.5 w-3.5 text-[#0B5FFF] transition-transform duration-150 dark:text-blue-400 ${
                ready ? 'rotate-180' : ''
              }`}
            />
            <span>{ready ? 'Lepas untuk segarkan' : 'Tarik ke bawah untuk segarkan'}</span>
          </>
        )}
      </div>

      <div
        className="flex flex-1 flex-col transition-transform duration-150 ease-out"
        style={{
          transform: pullDistance > 0 ? `translateY(${Math.min(36, pullDistance * 0.45)}px)` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
