import { List, RotateCcw, SkipForward, Sparkles, Trophy } from 'lucide-react';
import SentenceSpeakButton from '@/components/SentenceSpeakButton';
import type { Sentence } from '@/lib/sentences';
import type { SentenceAnswer } from '@/components/games/sentences/SentenceGameSession';

interface SentenceGameResultsProps {
  title: string;
  total: number;
  // Quiz oyunlarında cevap listesi; quiz olmayan oyunlarda tanımsızdır ve
  // başarı oranı yerine tamamlanan cümle sayısı gösterilir (kelime kartları deneyimi).
  answers?: SentenceAnswer[];
  sentences: Sentence[];
  onRetryWrong?: (ids: string[]) => void;
  onNext?: () => void;
  onExit: () => void;
}

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON_BASE} bg-blue-700 text-white hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-600`;
const SECONDARY = `${BUTTON_BASE} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

// Kelime GameResults ile aynı kart tasarımı: süsler, madalya, yüzde veya
// tamamlanan sayı, üçlü istatistik şeridi, yanlış listesi ve bitiş düğmeleri.
export default function SentenceGameResults({
  title,
  total,
  answers,
  sentences,
  onRetryWrong,
  onNext,
  onExit,
}: SentenceGameResultsProps) {
  const isQuiz = answers !== undefined;
  const correctCount = isQuiz ? answers.filter((answer) => answer.correct).length : 0;
  const wrongCount = isQuiz ? answers.length - correctCount : 0;
  const percent = isQuiz && answers.length > 0 ? Math.round((correctCount / answers.length) * 100) : 0;

  const wrongSentenceIds = isQuiz
    ? [...new Set(answers.filter((answer) => !answer.correct).map((answer) => answer.sentenceId))]
    : [];
  const wrongEntries = wrongSentenceIds
    .map((id) => sentences.find((sentence) => sentence.id === id))
    .filter((sentence): sentence is Sentence => Boolean(sentence));

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <Sparkles className="absolute left-6 top-6 h-5 w-5 animate-pulse text-amber-400" aria-hidden="true" />
        <Sparkles className="absolute right-8 top-10 h-4 w-4 animate-pulse text-blue-400 [animation-delay:300ms]" aria-hidden="true" />
        <Sparkles className="absolute bottom-8 left-10 h-4 w-4 animate-pulse text-emerald-400 [animation-delay:500ms]" aria-hidden="true" />
        <span className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <Trophy className="h-7 w-7" aria-hidden="true" />
        </span>
        <p className="mt-4 text-sm font-medium text-slate-500">{title} tamamlandı</p>
        {isQuiz ? (
          <>
            <p className="mt-1 text-5xl font-extrabold text-slate-900">%{percent}</p>
            <p className="mt-1 text-sm text-slate-600">başarı oranı</p>
          </>
        ) : (
          <>
            <p className="mt-1 text-5xl font-extrabold text-slate-900">{total}</p>
            <p className="mt-1 text-sm text-slate-600">cümle tamamlandı</p>
          </>
        )}

        {isQuiz && (
          <dl className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-slate-50 p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500 opacity-80">Cümle</dt>
              <dd className="mt-1 text-2xl font-bold text-slate-900">{total}</dd>
            </div>
            <div className="rounded-2xl bg-emerald-50 p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-emerald-700 opacity-80">Doğru</dt>
              <dd className="mt-1 text-2xl font-bold text-emerald-800">{correctCount}</dd>
            </div>
            <div className="rounded-2xl bg-rose-50 p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-rose-700 opacity-80">Yanlış</dt>
              <dd className="mt-1 text-2xl font-bold text-rose-800">{wrongCount}</dd>
            </div>
          </dl>
        )}
      </div>

      {wrongEntries.length > 0 && (
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <List className="h-5 w-5 text-rose-600" aria-hidden="true" />
            Yanlış cevaplanan cümleler
          </h3>
          <ul className="divide-y divide-slate-100">
            {wrongEntries.map((sentence) => (
              <li key={sentence.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-slate-900">{sentence.finnish}</p>
                  <p className="break-words text-sm text-slate-500">{sentence.turkish}</p>
                </div>
                <SentenceSpeakButton text={sentence.finnish} label="Fince telaffuz" />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {onRetryWrong && (
          <button type="button" onClick={() => onRetryWrong(wrongSentenceIds)} disabled={!wrongSentenceIds.length} className={PRIMARY}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Yanlışları tekrar et
          </button>
        )}
        {onNext && (
          <button type="button" onClick={onNext} className={SECONDARY}>
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            Sonraki oyuna geç
          </button>
        )}
        <button type="button" onClick={onExit} className={SECONDARY}>
          <List className="h-4 w-4" aria-hidden="true" />
          Oyun listesine dön
        </button>
      </div>
    </div>
  );
}
