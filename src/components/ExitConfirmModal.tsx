import { LogOut, X } from 'lucide-react';
import { useEffect } from 'react';

interface ExitConfirmModalProps {
  open: boolean;
  isNative: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ExitConfirmModal({
  open,
  isNative,
  onCancel,
  onConfirm,
}: ExitConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 px-4 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Tutup dialog"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
          <LogOut className="h-5 w-5" />
        </div>

        <h2
          id="exit-modal-title"
          className="mt-4 text-lg font-bold tracking-tight text-slate-900 dark:text-white"
        >
          Mau cabut dulu?
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {isNative
            ? 'Yakin mau keluar dari SimpanVid sekarang? Pastikan tidak ada unduhan atau konversi yang masih berjalan.'
            : 'Anda sedang di versi web. Tutup tab browser jika ingin keluar dari SimpanVid.'}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Nanti Dulu
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-700"
          >
            {isNative ? 'Keluar' : 'Tutup'}
          </button>
        </div>
      </div>
    </div>
  );
}
