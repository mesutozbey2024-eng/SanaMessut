import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Heart, ImageOff, Pencil, Trash2 } from 'lucide-react';
import FlashcardStatusPicker from '@/components/games/FlashcardStatusPicker';
import SentenceSpeakButton from '@/components/SentenceSpeakButton';
import WordImage from '@/components/WordImage';
import { useSentences } from '@/contexts/SentenceContext';
import { describeError } from '@/lib/errors';
import type { Sentence, SentenceLearningStatus } from '@/lib/sentences';

interface SentenceCardProps {
  sentence: Sentence;
  onEdit: (sentence: Sentence) => void;
  onDelete: (sentence: Sentence) => void;
  isExpanded: boolean;
  onToggle: () => void;
  isSelectable?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
  onLongPress?: () => void;
}

export default function SentenceCard({ sentence, onEdit, onDelete, isExpanded, onToggle, isSelectable = false, isSelected = false, onSelect, onLongPress }: SentenceCardProps) {
  const { sentenceLists, toggleSentenceFavorite, updateSentenceStatus } = useSentences();
  const [error, setError] = useState<string | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => () => {
    if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current);
  }, []);

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handlePointerDown = () => {
    if (isSelectable || !onLongPress) return;
    cancelLongPress();
    longPressTimer.current = window.setTimeout(() => {
      suppressClick.current = true;
      onLongPress();
      longPressTimer.current = null;
    }, 500);
  };

  const handleCardClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (isSelectable && onSelect) {
      onSelect();
      return;
    }
    onToggle();
  };

  const listName = sentenceLists.find((item) => item.id === sentence.list_id)?.name;

  const handleFavorite = async () => {
    setError(null);
    try {
      await toggleSentenceFavorite(sentence.id, !sentence.is_favorite);
    } catch (err) {
      setError(describeError(err));
    }
  };

  const handleStatusChange = async (status: SentenceLearningStatus) => {
    setError(null);
    try {
      await updateSentenceStatus(sentence.id, status);
    } catch (err) {
      setError(describeError(err));
    }
  };

  return (
    <article className={`rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${isSelected ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200'}`}>
      <div
        role="button"
        tabIndex={0}
        onClick={handleCardClick}
        onPointerDown={handlePointerDown}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); handleCardClick(); } }}
        aria-expanded={isExpanded}
        className="relative w-full select-none cursor-pointer p-4 text-center transition hover:bg-slate-50 sm:p-5"
      >
        {isSelectable && onSelect && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onSelect(); }}
            aria-label={isSelected ? 'Seçimi kaldır' : 'Seç'}
            aria-pressed={isSelected}
            className={`absolute left-4 top-4 flex h-6 w-6 items-center justify-center rounded-md border transition ${isSelected ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-transparent hover:border-blue-400'}`}
          >
            <span className="sr-only">{isSelected ? 'Seçili' : 'Seçili değil'}</span>
            {isSelected && <span aria-hidden="true">✓</span>}
          </button>
        )}
        <div className="min-w-0">
          <h3 className="break-words text-lg font-bold leading-6 text-slate-900">{sentence.finnish}</h3>
          <p className="break-words text-sm leading-5 text-slate-600">{sentence.turkish}</p>
        </div>
        <div className="mt-3 flex min-h-9 items-center justify-center gap-1.5 sm:gap-2">
          <span onClick={(event) => event.stopPropagation()}>
            <SentenceSpeakButton text={sentence.finnish} label="Fince cümleyi dinle" />
          </span>
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); handleFavorite(); }}
            aria-label={sentence.is_favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            aria-pressed={sentence.is_favorite}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
              sentence.is_favorite ? 'bg-rose-50 text-rose-600 hover:bg-rose-100' : 'text-slate-400 hover:bg-slate-100 hover:text-rose-600'
            }`}
          >
            <Heart className={`h-4 w-4 ${sentence.is_favorite ? 'fill-rose-600' : ''}`} />
          </button>
          <span onClick={(event) => event.stopPropagation()}>
            <FlashcardStatusPicker status={sentence.learning_status} disabled={false} onSelect={handleStatusChange} />
          </span>
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onEdit(sentence); }}
            aria-label="Cümleyi düzenle"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-blue-700"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onDelete(sentence); }}
            aria-label="Cümleyi sil"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <ChevronDown
          className={`absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400 transition ${isExpanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </div>

      {isExpanded && (
        <div className="border-t border-slate-100 p-4 sm:p-5">
          <div className="flex gap-4">
            <WordImage
              src={sentence.image_url}
              alt={sentence.finnish}
              className="h-20 w-20 shrink-0 rounded-xl sm:h-24 sm:w-24"
            />
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-base font-bold text-slate-900">{sentence.finnish}</h3>
              <p className="break-words text-sm text-slate-600">{sentence.turkish}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                {listName && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">{listName}</span>}
                {sentence.grammar_note && <span className="break-words rounded-full bg-blue-50 px-2.5 py-1 text-blue-800">Not: {sentence.grammar_note}</span>}
                {sentence.focus_expression && <span className="break-words rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">Odak: {sentence.focus_expression}</span>}
                {!sentence.image_url && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 text-orange-900">
                    <ImageOff className="h-3.5 w-3.5" /> Görsel yok
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                <span className="text-xs text-slate-500">
                  Doğru {sentence.correct_count} · Yanlış {sentence.wrong_count}
                </span>
              </div>
            </div>
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
      )}
    </article>
  );
}
