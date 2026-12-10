import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

interface StickyHeaderProps {
  title: string;
  onBack?: () => void;
  subtitle?: ReactNode;
  right?: ReactNode;
}

export default function StickyHeader({ title, onBack, subtitle, right }: StickyHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md" style={{ paddingTop: 'var(--safe-area-inset-top)' }}>
      <div className="relative mx-auto flex h-12 max-w-6xl items-center gap-3 px-4 sm:h-14 sm:px-6">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Geri"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-slate-700 transition hover:bg-blue-100"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <h1 className="pointer-events-none absolute left-1/2 top-1/2 max-w-[calc(100%_-_5rem)] -translate-x-1/2 -translate-y-1/2 truncate text-center text-lg font-bold text-blue-800 sm:max-w-[calc(100%_-_7rem)] sm:text-xl">
          {title}
        </h1>
        {(subtitle || right) && (
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {subtitle && <div className="text-xs font-semibold text-slate-600">{subtitle}</div>}
            {right}
          </div>
        )}
      </div>
    </header>
  );
}
