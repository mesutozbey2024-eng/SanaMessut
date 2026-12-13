import { useEffect } from 'react';
import { Search, X } from 'lucide-react';
import MultiSelectField from '@/components/MultiSelectField';
import {
  EMPTY_SENTENCE_FILTERS,
  SENTENCE_LEARNING_STATUS_OPTIONS,
  type SentenceFilters,
  type SentenceLearningStatus,
  type SentenceList,
} from '@/lib/sentences';

interface SentenceFilterBarProps {
  filters: SentenceFilters;
  onChange: (filters: SentenceFilters) => void;
  sentenceLists: SentenceList[];
  showListFilter?: boolean;
  hideSearch?: boolean;
  hideFavoritesOnly?: boolean;
  noImageAvailable?: boolean;
}

export default function SentenceFilterBar({
  filters,
  onChange,
  sentenceLists,
  showListFilter = false,
  hideSearch = false,
  hideFavoritesOnly = false,
  noImageAvailable,
}: SentenceFilterBarProps) {
  const hasActiveFilters = JSON.stringify(filters) !== JSON.stringify(EMPTY_SENTENCE_FILTERS);
  const canUseNoImage = noImageAvailable ?? true;

  useEffect(() => {
    if (!canUseNoImage && filters.noImage) onChange({ ...filters, noImage: false });
  }, [canUseNoImage, filters, onChange]);

  const update = (patch: Partial<SentenceFilters>) => onChange({ ...filters, ...patch });

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      {!hideSearch && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={filters.search}
            onChange={(event) => update({ search: event.target.value })}
            placeholder="Fince veya Türkçe cümle ara"
            className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {showListFilter && (
          <MultiSelectField
            label="Cümle Listeleri"
            options={sentenceLists.map((list) => ({ value: list.id, label: list.name }))}
            selected={filters.listIds}
            allLabel="Tüm cümle listeleri"
            onChange={(listIds) => update({ listIds })}
          />
        )}
        <MultiSelectField
          label="Öğrenme durumu"
          options={SENTENCE_LEARNING_STATUS_OPTIONS}
          selected={filters.statuses}
          allLabel="Durum seçin"
          onChange={(statuses) => update({ statuses: statuses as SentenceLearningStatus[] })}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          {!hideFavoritesOnly && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={filters.favoritesOnly}
                onChange={(event) => update({ favoritesOnly: event.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
              />
              Sadece favoriler
            </label>
          )}
          <label className={`inline-flex items-center gap-2 text-sm font-semibold ${canUseNoImage ? 'cursor-pointer text-slate-700' : 'cursor-not-allowed text-slate-400'}`}>
            <input
              type="checkbox"
              checked={filters.noImage}
              disabled={!canUseNoImage}
              onChange={(event) => update({ noImage: event.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            />
            Sadece görselsiz
          </label>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => onChange({ ...EMPTY_SENTENCE_FILTERS })}
            className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 transition hover:text-blue-900"
          >
            <X className="h-4 w-4" /> Filtreleri temizle
          </button>
        )}
      </div>
    </div>
  );
}
