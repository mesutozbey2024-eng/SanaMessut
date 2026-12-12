import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  FileUp,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import BulkExportModal from '@/components/BulkExportModal';
import StickyHeader from '@/components/StickyHeader';
import MissingImageNotice from '@/components/MissingImageNotice';
import SortDropdown from '@/components/SortDropdown';
import WordFilterBar from '@/components/WordFilterBar';
import WordImportModal from '@/components/WordImportModal';
import WordList from '@/components/WordList';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useStoredState } from '@/hooks/useStoredState';
import { useLibrary } from '@/contexts/LibraryContext';
import { ALL_WORDS_OPTION_ID, EMPTY_WORD_FILTERS, filterWords, type WordFilters } from '@/lib/wordFilters';
import { sortWordsByListMode, WORD_LIST_SORT_OPTIONS, type WordListSort } from '@/lib/wordSort';
import type { Category, Folder, Word } from '@/lib/vocabulary';
import { useAppHeader } from '@/contexts/AppHeaderContext';

const WORD_SORT_KEY = 'sanasto.wordListSort';
const FAVORITES_ID = '__favorites__';

interface CategoryDetailPageProps {
  category: Category;
  overrideWords?: Word[];
  onBack: () => void;
}

export default function CategoryDetailPage({ category, overrideWords, onBack }: CategoryDetailPageProps) {
  const isUncategorized = category.id === '__uncategorized__';
  const isFavorites = category.id === FAVORITES_ID;
  const { words: allWords, categories, folders, isLoading } = useLibrary();
  const categoryWords = useMemo(
    () =>
      overrideWords ??
      allWords.filter((word) =>
        isUncategorized ? !word.category_id : word.category_id === category.id,
      ),
    [allWords, category.id, isUncategorized, overrideWords],
  );

  useAppHeader({ title: `${category.name} (${categoryWords.length})`, onBack });

  if (isLoading) return null;

  return (
    <div className="space-y-6">
      <CategoryWordsTab
        categoryId={category.id}
        isUncategorized={isUncategorized}
        isFavorites={isFavorites}
        categoryWords={categoryWords}
        allWords={allWords}
        categories={categories}
        folders={folders}
        showPageHeader={false}
      />
    </div>
  );
}

function CategoryWordsTab({
  categoryId,
  isUncategorized,
  isFavorites,
  categoryWords,
  allWords,
  categories,
  folders,
  showPageHeader,
}: {
  categoryId: string;
  isUncategorized: boolean;
  isFavorites: boolean;
  categoryWords: Word[];
  allWords: Word[];
  categories: Category[];
  folders: Folder[];
  showPageHeader: boolean;
}) {
  const [filters, setFilters] = useState<WordFilters>(() =>
    isFavorites ? { ...EMPTY_WORD_FILTERS, categoryIds: [ALL_WORDS_OPTION_ID] } : EMPTY_WORD_FILTERS,
  );
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  useBackLayer(showSearch, () => setShowSearch(false));
  useBackLayer(showFilters, () => setShowFilters(false));
  const filterContainerRef = useRef<HTMLDivElement>(null);
  useDismissOnOutside(filterContainerRef, showFilters || showSearch, () => {
    setShowFilters(false);
    setShowSearch(false);
  });
  const [sortSettings, setSortSettings] = useStoredState<{ mode: WordListSort }>(WORD_SORT_KEY, { mode: 'added' });
  const sortMode = sortSettings.mode;

  const scopedFilters = useMemo<WordFilters>(
    () => ({ ...filters, categoryIds: isFavorites ? filters.categoryIds : [categoryId] }),
    [filters, categoryId, isFavorites],
  );

  const visibleWords = useMemo(
    () => sortWordsByListMode(filterWords(categoryWords, scopedFilters, folders, categories), sortMode),
    [categoryWords, scopedFilters, sortMode, folders, categories],
  );

  const hasNonCategoryFilters =
    filters.search !== '' ||
    filters.statuses.length > 0 ||
    filters.favoritesOnly ||
    filters.noImage ||
    (isFavorites && filters.categoryIds.some((id) => id !== ALL_WORDS_OPTION_ID));
  const updateFilters = (next: WordFilters) => {
    setFilters(
      isFavorites && next.categoryIds.length === 0
        ? { ...next, categoryIds: [ALL_WORDS_OPTION_ID] }
        : next,
    );
  };

  return (
    <div className="space-y-4">
      {showPageHeader && <StickyHeader title="Kelime ekle ve düzenle" onBack={() => {}} />}
      {!isFavorites && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsImporting(true)}
              className="inline-flex min-h-20 flex-col items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
            >
              <FileUp className="h-5 w-5 shrink-0" /> <span>Yeni Kelime Ekle</span>
            </button>
            <button
              type="button"
              onClick={() => setIsExporting(true)}
              className="inline-flex min-h-20 flex-col items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
            >
              <Download className="h-5 w-5 shrink-0" /> <span>Dışa aktar</span>
            </button>
          </div>
        </div>
      )}
      {isFavorites && (
        <button
          type="button"
          onClick={() => setIsExporting(true)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
        >
          <Download className="h-4 w-4 shrink-0" /> <span>Dışa aktar</span>
        </button>
      )}

      {!isFavorites && (
        <MissingImageNotice
          count={categoryWords.filter((word) => !word.image_url).length}
          onShow={() => setFilters({ ...EMPTY_WORD_FILTERS, noImage: true })}
        />
      )}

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
              placeholder={`${categoryWords.length} kelime içinde ara...`}
              aria-label="Kelime listesindeki kelimelerde ara"
              autoFocus
              className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>
        )}
        {showFilters && (
          <CategoryWordFilterBar filters={filters} onChange={updateFilters} isFavorites={isFavorites} categoryWords={categoryWords} />
        )}
      </div>

      <WordList
        words={visibleWords}
        emptyTitle={hasNonCategoryFilters ? 'Bu filtrelere uyan kelime yok' : 'Bu kelime listesinde henüz kelime yok'}
        emptyText={
          hasNonCategoryFilters
            ? 'Filtreleri temizleyerek bütün kelimeleri tekrar görebilirsiniz.'
            : 'Yukarıdaki "Yeni Kelime Ekle" butonuyla ilk kelimenizi ekleyin.'
        }
      />

      {isExporting && (
        <BulkExportModal
          words={allWords}
          categories={categories}
          folders={folders}
          initialCategoryIds={isUncategorized ? [] : [categoryId]}
          onClose={() => setIsExporting(false)}
        />
      )}
      {isImporting && (
        <WordImportModal
          onClose={() => setIsImporting(false)}
          defaultCategoryId={isUncategorized ? null : categoryId}
        />
      )}

    </div>
  );
}

function CategoryWordFilterBar({ filters, onChange, isFavorites, categoryWords }: { filters: WordFilters; onChange: (filters: WordFilters) => void; isFavorites: boolean; categoryWords: Word[] }) {
  return (
    <WordFilterBar
      filters={filters}
      onChange={onChange}
      hideCategoryFilter={!isFavorites}
      hideSearch
      hideFavoritesOnly={isFavorites}
      hideNoImage={isFavorites}
      excludeFavorites={isFavorites}
      includeAllWords={isFavorites}
      noImageAvailable={categoryWords.some((word) => !word.image_url)}
    />
  );
}
