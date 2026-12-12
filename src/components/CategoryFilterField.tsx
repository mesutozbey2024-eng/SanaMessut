import { useMemo, useState } from 'react';
import { ArrowDownAZ, ArrowUpDown } from 'lucide-react';
import MultiSelectField from '@/components/MultiSelectField';
import LearningBattery from '@/components/LearningBattery';
import type { Category, Folder, Word } from '@/lib/vocabulary';
import { getCategoryOptions, getLearningProgress, getSelectionProgress } from '@/lib/learningProgress';
import { ALL_WORDS_OPTION_ID } from '@/lib/wordFilters';

interface CategoryFilterFieldProps {
  label: string;
  categories: Category[];
  words: Word[];
  selected: string[];
  onChange: (selected: string[]) => void;
  folders?: Folder[];
  excludeFavorites?: boolean;
  includeAllWords?: boolean;
  hideSelectionProgress?: boolean;
}

export default function CategoryFilterField({
  label,
  categories,
  words,
  selected,
  onChange,
  folders = [],
  excludeFavorites = false,
  includeAllWords = false,
  hideSelectionProgress = false,
}: CategoryFilterFieldProps) {
  const [alphaSort, setAlphaSort] = useState(false);
  const options = useMemo(() => {
    const categoryOptions = getCategoryOptions(categories, words, excludeFavorites, folders);
    return includeAllWords
      ? [{ value: ALL_WORDS_OPTION_ID, label: 'Tüm kelimeler', progress: getLearningProgress(words) }, ...categoryOptions]
      : categoryOptions;
  }, [categories, words, folders, excludeFavorites, includeAllWords]);
  const sortedOptions = alphaSort
    ? [...options].sort((a, b) => a.label.localeCompare(b.label, 'tr-TR'))
    : options;
  const progress = getSelectionProgress(words, selected);
  const handleChange = (next: string[]) => {
    if (!includeAllWords) {
      onChange(next);
      return;
    }
    if (next.includes(ALL_WORDS_OPTION_ID)) {
      onChange(selected.includes(ALL_WORDS_OPTION_ID) ? next.filter((value) => value !== ALL_WORDS_OPTION_ID) : [ALL_WORDS_OPTION_ID]);
      return;
    }
    onChange(next);
  };
  const caption =
    selected.length === 0
      ? 'Tüm kelimeler'
      : selected.length === 1
        ? options.find((option) => option.value === selected[0])?.label ?? ''
        : `${selected.length} kelime listesi seçili`;

  const sortButton = (
    <button
      type="button"
      onClick={() => setAlphaSort((v) => !v)}
      aria-label={alphaSort ? 'Alfabetik sıralama açık' : 'Alfabetik sıralama kapalı'}
      aria-pressed={alphaSort}
      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition ${
        alphaSort ? 'bg-blue-100 text-blue-800' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {alphaSort ? <ArrowDownAZ className="h-3.5 w-3.5" /> : <ArrowUpDown className="h-3.5 w-3.5" />}
      {alphaSort ? 'A-Z' : 'Sıralı'}
    </button>
  );

  return (
    <div className="space-y-2">
      <MultiSelectField
        label={label}
        options={sortedOptions}
        selected={selected}
        allLabel={includeAllWords ? 'Tüm kelimeler' : 'Tüm kelime listeleri'}
        onChange={handleChange}
        headerExtra={sortButton}
      />
      {!hideSelectionProgress && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{caption}</p>
          <LearningBattery progress={progress} />
        </div>
      )}
    </div>
  );
}
