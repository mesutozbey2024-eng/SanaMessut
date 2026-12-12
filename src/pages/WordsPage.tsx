import { useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Download, FileUp, Search, SlidersHorizontal } from 'lucide-react';
import BulkExportModal from '@/components/BulkExportModal';
import MissingImageNotice from '@/components/MissingImageNotice';
import WordFilterBar from '@/components/WordFilterBar';
import WordImportModal from '@/components/WordImportModal';
import WordList from '@/components/WordList';
import { useLibrary } from '@/contexts/LibraryContext';
import SortDropdown from '@/components/SortDropdown';
import { useStoredState } from '@/hooks/useStoredState';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useAppHeader } from '@/contexts/AppHeaderContext';
import { ALL_WORDS_OPTION_ID, EMPTY_WORD_FILTERS, filterWords, type WordFilters } from '@/lib/wordFilters';
import { sortWordsByListMode, WORD_LIST_SORT_OPTIONS, type WordListSort } from '@/lib/wordSort';

const WORD_SORT_KEY = 'sanasto.wordListSort';
const DEFAULT_WORD_FILTERS: WordFilters = { ...EMPTY_WORD_FILTERS, categoryIds: [ALL_WORDS_OPTION_ID] };

interface WordsPageProps {
  onBack?: () => void;
}

export default function WordsPage({ onBack }: WordsPageProps) {
  const { words, categories } = useLibrary();
  useAppHeader(onBack ? { title: `Tüm Kelimeler (${words.length})`, onBack } : null);
  const [filters, setFilters] = useState<WordFilters>(DEFAULT_WORD_FILTERS);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const filterContainerRef = useRef<HTMLDivElement>(null);
  useDismissOnOutside(filterContainerRef, showFilters || showSearch, () => {
    setShowFilters(false);
    setShowSearch(false);
  });
  useBackLayer(showFilters || showSearch, () => {
    setShowFilters(false);
    setShowSearch(false);
  });
  const [sortSettings, setSortSettings] = useStoredState<{ mode: WordListSort }>(WORD_SORT_KEY, { mode: 'added' });
  const sortMode = sortSettings.mode;

  const visibleWords = useMemo(() => {
    return sortWordsByListMode(filterWords(words, filters), sortMode);
  }, [words, filters, sortMode]);
  const hasFilters = filters.search !== '' || filters.statuses.length > 0 || filters.favoritesOnly || filters.noImage || filters.categoryIds.some((id) => id !== ALL_WORDS_OPTION_ID);
  const updateFilters = (next: WordFilters) => {
    setFilters(next.categoryIds.length === 0 ? { ...next, categoryIds: [ALL_WORDS_OPTION_ID] } : next);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setIsImporting(true)}
            className="inline-flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
          >
            <FileUp className="h-5 w-5 shrink-0" /> <span>Yeni Kelime Ekle</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExporting(true)}
            className="inline-flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
          >
            <Download className="h-5 w-5 shrink-0" /> <span>Dışa Aktar</span>
          </button>
        </div>
      </div>

      <MissingImageNotice
        count={words.filter((word) => !word.image_url).length}
        onShow={() => setFilters({ ...DEFAULT_WORD_FILTERS, noImage: true })}
      />

      <div ref={filterContainerRef} className="space-y-2">
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            aria-expanded={showSearch}
            onClick={() => {
              setShowSearch((open) => !open);
              setShowFilters(false);
            }}
            className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ara</span>
          </button>
          <button
            type="button"
            aria-label="Filtreler"
            aria-expanded={showFilters}
            onClick={() => {
              setShowFilters((open) => !open);
              setShowSearch(false);
            }}
            className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Filtreler</span>
          </button>
          <SortDropdown
            label="Kelime sıralaması"
            options={WORD_LIST_SORT_OPTIONS}
            value={sortMode}
            buttonContent={(
              <span className="flex flex-col items-center justify-center gap-1">
                <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                <span>Sırala</span>
              </span>
            )}
            showChevron={false}
            buttonClassName="flex min-h-16 min-w-0 w-full flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100 focus:border-blue-400 focus:outline-none focus:ring-4 focus:ring-blue-100"
            onChange={(mode) => setSortSettings({ mode })}
          />
        </div>
        {showSearch && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={filters.search}
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
              placeholder={`${words.length} kelime içinde ara...`}
              aria-label="Kelime ara"
              autoFocus
              className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>
        )}
        {showFilters && (
          <WordFilterBar
            filters={filters}
            onChange={updateFilters}
            hideSearch
            excludeFavorites
            includeAllWords
            hideCategoryProgress
          />
        )}
      </div>

      <WordList
        words={visibleWords}
        emptyTitle={hasFilters ? 'Bu filtrelere uyan kelime yok' : 'Henüz kelime eklemediniz'}
        emptyText={
          hasFilters
            ? 'Filtreleri temizleyerek bütün kelimelerinizi tekrar görebilirsiniz.'
            : 'Sağ üstteki "Yeni Kelime Ekle" butonuyla ilk kelimenizi ekleyerek başlayın.'
        }
      />

      {isExporting && (
        <BulkExportModal
          words={words}
          categories={categories}
          onClose={() => setIsExporting(false)}
        />
      )}
      {isImporting && <WordImportModal onClose={() => setIsImporting(false)} />}
    </div>
  );
}
