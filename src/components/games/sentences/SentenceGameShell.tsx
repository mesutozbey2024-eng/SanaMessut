import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import GameTopBar from '@/components/games/GameTopBar';

interface SentenceGameShellProps {
  title: string;
  current: number;
  total: number;
  onExit: () => void;
  isSaving?: boolean;
  saveError?: string | null;
  children: ReactNode;
  controls?: ReactNode;
}

// Kelime oyunlarındaki (GameSession) ortak ekran düzeninin cümle karşılığı:
// üst oyun çubuğu + native-game-content/desktop-game-scale içerik alanı + sabit alt kontrol çubuğu.
export default function SentenceGameShell({
  title,
  current,
  total,
  onExit,
  isSaving = false,
  saveError = null,
  children,
  controls,
}: SentenceGameShellProps) {
  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
      {saveError && (
        <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          Sonuç kaydedilemedi: {saveError}. Devam düğmesine tekrar basarak deneyebilirsiniz.
        </p>
      )}
      {isSaving && !saveError && (
        <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-800">Sonuçlar kaydediliyor...</p>
      )}
      <GameTopBar title={title} current={current} total={total} onExit={onExit} />
      <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden px-2 pb-16 pt-0 sm:px-4 sm:pb-20 sm:pt-0">
        <div className="desktop-game-scale h-full">{children}</div>
      </div>
      {controls && (
        <div
          className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-3 py-2 backdrop-blur sm:px-5"
          style={{ paddingBottom: 'calc(var(--safe-area-inset-bottom) + 0.5rem)' }}
        >
          {controls}
        </div>
      )}
    </div>
  );
}

export function SentenceGameBackButton({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 disabled:opacity-40"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Önceki
    </button>
  );
}

export function SentenceGameSecondaryButton({ onClick, disabled = false, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function SentenceGamePrimaryButton({ onClick, disabled = false, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
