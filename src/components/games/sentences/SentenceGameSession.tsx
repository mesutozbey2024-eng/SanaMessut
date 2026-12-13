import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Heart, List, Trophy, Undo2, Volume2, X } from 'lucide-react';
import GameTopBar from '@/components/games/GameTopBar';
import GameEndActions from '@/components/games/GameEndActions';
import FlashcardStatusPicker from '@/components/games/FlashcardStatusPicker';
import SpeakButton from '@/components/SpeakButton';
import WordImage from '@/components/WordImage';
import { useKeepAliveAudio } from '@/hooks/useKeepAliveAudio';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useSentences } from '@/contexts/SentenceContext';
import { shuffle } from '@/lib/random';
import { speakWithPreferredEngine } from '@/lib/speech';
import type {
  Sentence,
  SentenceGameId,
  SentenceLearningStatus,
  SentenceQuizGameId,
} from '@/lib/sentences';

export interface SentenceGameProps {
  gameId: SentenceGameId;
  title: string;
  sentences: Sentence[];
  onExit: () => void;
  onNext?: () => void;
}

export interface SentenceAnswer {
  sentenceId: string;
  correct: boolean;
}

interface SentenceGameSessionProps extends SentenceGameProps {
  onRetryWrong: (ids: string[]) => void;
}

type ChoiceMode = 'fi' | 'tr' | 'listen-tr';

interface ChoiceQuestion {
  sentence: Sentence;
  prompt: string;
  speakPrompt: boolean;
  options: string[];
  answer: string;
}

const AUTO_CONTINUE_MS = 1000;
const MATCHING_GROUP_SIZE = 4;

function isSentenceQuiz(id: SentenceGameId): id is SentenceQuizGameId {
  return id !== 'sentence-flashcards' && id !== 'sentence-listen-fi-tr' && id !== 'sentence-listen-tr-fi';
}

function isListeningPairGame(id: SentenceGameId): boolean {
  return id === 'sentence-listen-fi-tr' || id === 'sentence-listen-tr-fi';
}

function buildChoiceQuestion(target: Sentence, pool: Sentence[], mode: ChoiceMode): ChoiceQuestion {
  const distractors = shuffle(pool.filter((item) => item.id !== target.id)).slice(0, 3);
  if (mode === 'fi') {
    return {
      sentence: target,
      prompt: target.turkish,
      speakPrompt: false,
      options: shuffle([target.finnish, ...distractors.map((item) => item.finnish)]),
      answer: target.finnish,
    };
  }
  if (mode === 'listen-tr') {
    return {
      sentence: target,
      prompt: target.finnish,
      speakPrompt: true,
      options: shuffle([target.turkish, ...distractors.map((item) => item.turkish)]),
      answer: target.turkish,
    };
  }
  return {
    sentence: target,
    prompt: target.finnish,
    speakPrompt: false,
    options: shuffle([target.turkish, ...distractors.map((item) => item.turkish)]),
    answer: target.turkish,
  };
}

interface FocusSplit {
  before: string;
  focus: string;
  after: string;
}

function splitFocus(sentence: Sentence): FocusSplit | null {
  const focus = sentence.focus_expression?.trim();
  if (!focus) return null;
  const index = sentence.finnish.toLocaleLowerCase('fi-FI').indexOf(focus.toLocaleLowerCase('fi-FI'));
  if (index === -1) return null;
  return {
    before: sentence.finnish.slice(0, index),
    focus: sentence.finnish.slice(index, index + focus.length),
    after: sentence.finnish.slice(index + focus.length),
  };
}

function tokenizeSentence(sentence: string): string[] {
  return sentence.split(/\s+/).filter((token) => token.length > 0);
}

function normalizeTyped(text: string): string {
  return text.trim().toLocaleLowerCase('fi-FI').replace(/\s+/g, ' ').replace(/[.,!?;:]+$/g, '');
}

export default function SentenceGameSession({ gameId, title, sentences, onExit, onNext, onRetryWrong }: SentenceGameSessionProps) {
  const { toggleSentenceFavorite, updateSentenceStatus, recordSentenceAnswers, recordSentenceGameCompletion } = useSentences();
  const keepAlive = useKeepAliveAudio(isListeningPairGame(gameId));

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<SentenceAnswer[]>([]);
  const [finished, setFinished] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [wasCorrect, setWasCorrect] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedResult, setTypedResult] = useState<boolean | null>(null);
  const [placedTokens, setPlacedTokens] = useState<string[]>([]);
  const [remainingTokens, setRemainingTokens] = useState<string[]>([]);
  const [orderResult, setOrderResult] = useState<boolean | null>(null);
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [selectedFiId, setSelectedFiId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [mismatchIds, setMismatchIds] = useState<string[]>([]);
  const [groupWrongIds, setGroupWrongIds] = useState<string[]>([]);
  const [isSpeakingPair, setIsSpeakingPair] = useState(false);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const indexRef = useRef(index);
  indexRef.current = index;
  const continueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const total = sentences.length;
  const current = sentences[index] as Sentence | undefined;

  const choiceMode: ChoiceMode | null = gameId === 'sentence-choose-fi' ? 'fi'
    : gameId === 'sentence-choose-tr' ? 'tr'
      : gameId === 'sentence-listen-choose-tr' ? 'listen-tr'
        : null;

  const choiceQuestion = useMemo(() => {
    if (!choiceMode || !current) return null;
    return buildChoiceQuestion(current, sentences, choiceMode);
    // Soru, kelime havuzuna göre soru başına bir kez üretilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const blankQuestion = useMemo(() => {
    if (gameId !== 'sentence-fill-blank' || !current) return null;
    return splitFocus(current);
  }, [current, gameId]);

  const blankOptions = useMemo(() => {
    if (!blankQuestion || !current) return null;
    const others = sentences
      .filter((item) => item.id !== current.id)
      .map((item) => item.focus_expression?.trim() ?? splitFocus(item)?.focus)
      .filter((value): value is string => Boolean(value));
    return shuffle([blankQuestion.focus, ...shuffle(others).slice(0, 3)]);
  }, [blankQuestion, current, sentences]);

  const targetTokens = useMemo(
    () => (current ? tokenizeSentence(current.finnish) : []),
    [current],
  );

  const matchingGroups = useMemo(() => {
    if (gameId !== 'sentence-matching') return [];
    const result: Sentence[][] = [];
    for (let start = 0; start < sentences.length; start += MATCHING_GROUP_SIZE) {
      result.push(sentences.slice(start, start + MATCHING_GROUP_SIZE));
    }
    return result;
  }, [gameId, sentences]);

  const currentGroup = matchingGroups[index] ?? [];
  const fiSide = useMemo(() => shuffle(currentGroup), [currentGroup]);
  const trSide = useMemo(() => shuffle(currentGroup), [currentGroup]);

  const finishGame = useCallback((allAnswers: SentenceAnswer[]) => {
    if (isSentenceQuiz(gameId)) {
      void recordSentenceAnswers(gameId, allAnswers);
    } else {
      void recordSentenceGameCompletion(gameId, sentences.map((sentence) => sentence.id));
    }
    setFinished(true);
  }, [gameId, recordSentenceAnswers, recordSentenceGameCompletion, sentences]);

  const resetQuestionState = useCallback(() => {
    setSelectedOption(null);
    setWasCorrect(false);
    setTyped('');
    setTypedResult(null);
    setPlacedTokens([]);
    setRemainingTokens([]);
    setOrderResult(null);
    setSelectedFiId(null);
    setMatchedIds([]);
    setMismatchIds([]);
    setGroupWrongIds([]);
  }, []);

  const goToIndex = useCallback((nextIndex: number) => {
    if (continueTimerRef.current) {
      clearTimeout(continueTimerRef.current);
      continueTimerRef.current = null;
    }
    resetQuestionState();
    setIndex(nextIndex);
  }, [resetQuestionState]);

  const answerAndAdvance = useCallback((sentenceId: string, correct: boolean, autoDelay = 0) => {
    const nextAnswers = [...answersRef.current, { sentenceId, correct }];
    setAnswers(nextAnswers);
    const go = () => {
      if (indexRef.current + 1 >= total) {
        finishGame(nextAnswers);
      } else {
        goToIndex(indexRef.current + 1);
      }
    };
    if (autoDelay > 0) {
      continueTimerRef.current = setTimeout(go, autoDelay);
    } else {
      go();
    }
  }, [finishGame, goToIndex, total]);

  // Soru başına sıralama oyunu hazırlığı + dinleme oyununda cümleyi otomatik seslendirme.
  useEffect(() => {
    if (finished || !current) return;
    if (gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words') {
      const tokens = tokenizeSentence(current.finnish);
      setPlacedTokens([]);
      setRemainingTokens(shuffle(tokens));
      setOrderResult(null);
      if (gameId === 'sentence-listen-order-words') {
        keepAlive();
        void speakWithPreferredEngine(current.finnish, { language: 'fi', rate: 0.9, voiceURI: null });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, gameId, finished]);

  useEffect(() => {
    return () => {
      if (continueTimerRef.current) clearTimeout(continueTimerRef.current);
    };
  }, []);

  const speakPairSequence = useCallback(async (sentence: Sentence, fiFirst: boolean) => {
    setIsSpeakingPair(true);
    const first = fiFirst ? sentence.finnish : sentence.turkish;
    const second = fiFirst ? sentence.turkish : sentence.finnish;
    const firstLang = fiFirst ? 'fi' : 'tr';
    const secondLang = fiFirst ? 'tr' : 'fi';
    const firstOk = await speakWithPreferredEngine(first, { language: firstLang, rate: 0.9, voiceURI: null });
    if (firstOk) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await speakWithPreferredEngine(second, { language: secondLang, rate: 0.9, voiceURI: null });
    }
    setIsSpeakingPair(false);
  }, []);

  // Dinleme çifti oyunları: her cümle otomatik okunur.
  useEffect(() => {
    if (!isListeningPairGame(gameId) || finished || !current) return;
    keepAlive();
    void speakPairSequence(current, gameId === 'sentence-listen-fi-tr');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, gameId, finished]);

  useBackLayer(true, () => {
    if (!finished) onExit();
  });

  if (finished) {
    const correctCount = answers.filter((answer) => answer.correct).length;
    const wrongIds = [...new Set(answers.filter((answer) => !answer.correct).map((answer) => answer.sentenceId))];
    const wrongSentences = wrongIds
      .map((id) => sentences.find((sentence) => sentence.id === id))
      .filter((sentence): sentence is Sentence => Boolean(sentence));
    const wrongAnswerMap = new Map<string, boolean>();
    for (const answer of answers) {
      if (!answer.correct) wrongAnswerMap.set(answer.sentenceId, true);
    }
    const wrongEntries = wrongSentences.filter((sentence) => wrongAnswerMap.has(sentence.id));
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={total} total={total} onExit={onExit} />
        <div className="mx-auto w-full max-w-3xl space-y-6 overflow-y-auto p-4">
          <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
            <span className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-sm font-medium text-slate-500">{title} tamamlandı</p>
            <p className="mt-1 text-5xl font-extrabold text-slate-900">
              %{total === 0 ? 0 : Math.round((correctCount / Math.max(1, answers.length)) * 100)}
            </p>
            <p className="mt-1 text-sm text-slate-600">başarı oranı</p>
            <dl className="mt-6 grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-slate-50 p-4">
                <dt className="text-xs font-semibold uppercase text-slate-500">Cümle</dt>
                <dd className="mt-1 text-2xl font-bold text-slate-900">{total}</dd>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-4">
                <dt className="text-xs font-semibold uppercase text-emerald-700">Doğru</dt>
                <dd className="mt-1 text-2xl font-bold text-emerald-800">{correctCount}</dd>
              </div>
              <div className="rounded-2xl bg-rose-50 p-4">
                <dt className="text-xs font-semibold uppercase text-rose-700">Yanlış</dt>
                <dd className="mt-1 text-2xl font-bold text-rose-800">{answers.length - correctCount}</dd>
              </div>
            </dl>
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
                    <SpeakButton text={sentence.finnish} language="fi" label="Fince telaffuz" />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <GameEndActions
            wrongCount={wrongIds.length}
            onRetryWrong={() => onRetryWrong(wrongIds)}
            onNext={onNext}
            onExit={onExit}
          />
        </div>
      </div>
    );
  }

  if (!current) return null;

  // 1. Cümle Kartları: tam karta dokunarak çevirme.
  if (gameId === 'sentence-flashcards') {
    const isFlipped = flippedIds.includes(current.id);
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-hidden px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale flex h-full flex-col justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                if (!isFlipped) setFlippedIds((ids) => [...ids, current.id]);
              }}
              aria-label={isFlipped ? 'Kartı çevir' : 'Kartı çevirmek için dokunun'}
              className="flex min-h-64 w-full flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-md transition"
            >
              {isFlipped ? (
                <>
                  <p className="break-words text-lg font-semibold text-slate-900">{current.turkish}</p>
                  {current.grammar_note && <p className="break-words text-sm text-slate-500">{current.grammar_note}</p>}
                  <SpeakButton text={current.finnish} language="fi" label="Fince cümleyi dinle" />
                </>
              ) : (
                <>
                  <WordImage
                    src={current.image_url}
                    alt=""
                    fit="cover"
                    className="aspect-square w-full max-w-xs rounded-2xl"
                  />
                  <p className="break-words text-xl font-bold leading-relaxed text-slate-900">{current.finnish}</p>
                </>
              )}
            </button>
          <div className="flex items-center gap-3">
            <FlashcardStatusPicker
              status={current.learning_status}
              disabled={false}
              onSelect={(status) => void updateSentenceStatus(current.id, status)}
            />
            <button
              type="button"
              onClick={() => void toggleSentenceFavorite(current.id, !current.is_favorite)}
              aria-label={current.is_favorite ? 'Favoriden çıkar' : 'Favorilere ekle'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 transition hover:scale-105"
            >
              <Heart className={`h-5 w-5 ${current.is_favorite ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => goToIndex(Math.max(0, index - 1))}
              disabled={index === 0}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
            >
              Önceki
            </button>
            <button
              type="button"
              onClick={() => {
                if (index + 1 >= total) finishGame(answersRef.current);
                else goToIndex(index + 1);
              }}
              className="rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-800"
            >
              {index + 1 >= total ? 'Bitir' : 'Sonraki'}
            </button>
          </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Eşleştirme: küçük gruplar halinde Fince-Türkçe çiftleri.
  if (gameId === 'sentence-matching') {
    const completeGroup = () => {
      const entries: SentenceAnswer[] = currentGroup.map((sentence) => ({
        sentenceId: sentence.id,
        correct: !groupWrongIds.includes(sentence.id),
      }));
      const nextAnswers = [...answersRef.current, ...entries];
      setAnswers(nextAnswers);
      if (index + 1 >= matchingGroups.length) {
        finishGame(nextAnswers);
      } else {
        goToIndex(index + 1);
      }
    };
    const handleFiClick = (fiId: string) => {
      if (matchedIds.includes(fiId)) return;
      setSelectedFiId(fiId);
    };
    const handleTrClick = (trId: string) => {
      if (!selectedFiId || matchedIds.includes(trId)) return;
      if (selectedFiId === trId) {
        const nextMatched = [...matchedIds, trId];
        setMatchedIds(nextMatched);
        setSelectedFiId(null);
        setMismatchIds([]);
        if (nextMatched.length === currentGroup.length) {
          setTimeout(completeGroup, 600);
        }
      } else {
        setMismatchIds([selectedFiId, trId]);
        setGroupWrongIds((ids) => (ids.includes(selectedFiId) ? ids : [...ids, selectedFiId]));
        setTimeout(() => setMismatchIds([]), 700);
        setSelectedFiId(null);
      }
    };
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={matchingGroups.length} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale mx-auto grid max-w-3xl grid-cols-2 gap-3">
            <div className="space-y-2">
              {fiSide.map((sentence) => {
                const matched = matchedIds.includes(sentence.id);
                const mismatch = mismatchIds.includes(sentence.id);
                const selected = selectedFiId === sentence.id;
                return (
                  <button
                    key={sentence.id}
                    type="button"
                    onClick={() => handleFiClick(sentence.id)}
                    disabled={matched}
                    className={`w-full rounded-2xl border px-3 py-3 text-left text-sm font-semibold transition ${
                      matched ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : mismatch ? 'border-rose-400 bg-rose-50 text-rose-800'
                          : selected ? 'border-blue-400 bg-blue-50 text-blue-900'
                            : 'border-slate-200 bg-white text-slate-900 hover:border-blue-300'
                    }`}
                  >
                    {sentence.finnish}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2">
              {trSide.map((sentence) => {
                const matched = matchedIds.includes(sentence.id);
                const mismatch = mismatchIds.includes(sentence.id);
                return (
                  <button
                    key={sentence.id}
                    type="button"
                    onClick={() => handleTrClick(sentence.id)}
                    disabled={matched}
                    className={`w-full rounded-2xl border px-3 py-3 text-left text-sm font-semibold transition ${
                      matched ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : mismatch ? 'border-rose-400 bg-rose-50 text-rose-800'
                          : 'border-slate-200 bg-white text-slate-900 hover:border-blue-300'
                    }`}
                  >
                    {sentence.turkish}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mx-auto mt-4 max-w-3xl text-center text-xs text-slate-500">
            Önce bir Fince cümleye, ardından karşılığı olan Türkçe cümleye dokunun.
          </p>
        </div>
      </div>
    );
  }

  // 6. Cümledeki Eksik Kelimeyi Bul (odak ifade).
  if (gameId === 'sentence-fill-blank' && blankQuestion && blankOptions) {
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-6 overflow-y-auto">
          <p className="max-w-xl break-words text-center text-lg font-semibold leading-relaxed text-slate-900">
            {blankQuestion.before}
            <span className="mx-1 inline-block rounded-lg border-2 border-dashed border-blue-400 bg-blue-50 px-3 py-0.5 text-blue-700">
              {selectedOption !== null ? blankQuestion.focus : '? ? ?'}
            </span>
            {blankQuestion.after}
          </p>
          {selectedOption !== null && (
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${wasCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>
              {wasCorrect ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              {wasCorrect ? 'Doğru!' : `Doğru cevap: ${blankQuestion.focus}`}
            </p>
          )}
          <div className="grid w-full max-w-xl gap-2">
            {blankOptions.map((option) => {
              const isSelected = selectedOption === option;
              const isAnswer = option === blankQuestion.focus;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    if (selectedOption !== null) return;
                    const correct = option === blankQuestion.focus;
                    setSelectedOption(option);
                    setWasCorrect(correct);
                    answerAndAdvance(current.id, correct, AUTO_CONTINUE_MS);
                  }}
                  disabled={selectedOption !== null}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                    selectedOption !== null && isAnswer ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : isSelected ? 'border-rose-400 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white text-slate-900 hover:border-blue-300'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
          </div>
        </div>
      </div>
    );
  }

  // 7/8. Kelime sıralama: kelime kutucukları, dokunarak yerleştir/geri al.
  if (gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words') {
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-5 overflow-y-auto">
          {gameId === 'sentence-listen-order-words' && (
            <button
              type="button"
              onClick={() => void speakWithPreferredEngine(current.finnish, { language: 'fi', rate: 0.9, voiceURI: null })}
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
            >
              <Volume2 className="h-5 w-5" /> Cümleyi dinle
            </button>
          )}
          <div className="min-h-16 w-full max-w-2xl rounded-2xl border-2 border-dashed border-slate-300 bg-white p-3">
            <div className="flex flex-wrap gap-2">
              {placedTokens.map((token, position) => (
                <button
                  key={`${token}-${position}`}
                  type="button"
                  disabled={orderResult !== null}
                  onClick={() => {
                    setRemainingTokens((tokens) => [...tokens, token]);
                    setPlacedTokens((tokens) => tokens.filter((_, i) => i !== position));
                  }}
                  className="rounded-xl bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-900"
                >
                  {token}
                </button>
              ))}
              {placedTokens.length === 0 && (
                <span className="p-2 text-sm text-slate-400">Kelimelere dokunarak cümleyi kurun</span>
              )}
            </div>
          </div>
          <div className="flex max-w-2xl flex-wrap justify-center gap-2">
            {remainingTokens.map((token, position) => (
              <button
                key={`${token}-${position}`}
                type="button"
                disabled={orderResult !== null}
                onClick={() => {
                  setRemainingTokens((tokens) => tokens.filter((_, i) => i !== position));
                  setPlacedTokens((tokens) => [...tokens, token]);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:border-blue-300"
              >
                {token}
              </button>
            ))}
          </div>
          {orderResult !== null && (
            <div className={`flex items-center gap-2 text-sm font-semibold ${orderResult ? 'text-emerald-700' : 'text-rose-700'}`}>
              {orderResult ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              {orderResult ? 'Doğru!' : `Doğru cevap: ${current.finnish}`}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {orderResult === null ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (placedTokens.length !== targetTokens.length || orderResult !== null) return;
                    const correct = placedTokens.every((token, position) => token === targetTokens[position]);
                    setOrderResult(correct);
                    answerAndAdvance(current.id, correct);
                  }}
                  disabled={placedTokens.length !== targetTokens.length}
                  className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
                >
                  Kontrol et
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRemainingTokens((tokens) => [...tokens, ...placedTokens]);
                    setPlacedTokens([]);
                  }}
                  disabled={placedTokens.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  <Undo2 className="h-4 w-4" /> Geri al
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (index + 1 >= total) finishGame(answersRef.current);
                  else goToIndex(index + 1);
                }}
                className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
              >
                Devam
              </button>
            )}
          </div>
          </div>
        </div>
      </div>
    );
  }

  // 9. Fince Cümleyi Yaz: affedici karşılaştırma, sonrasında doğrusunu göster + söyle.
  if (gameId === 'sentence-type-fi') {
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-5 overflow-y-auto">
          <p className="max-w-xl break-words text-center text-lg font-semibold leading-relaxed text-slate-900">{current.turkish}</p>
          <textarea
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            disabled={typedResult !== null}
            rows={3}
            enterKeyHint="done"
            placeholder="Fince cümleyi yazın..."
            className="w-full max-w-xl resize-y rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          {typedResult !== null && (
            <div className={`w-full max-w-xl space-y-2 rounded-2xl border p-4 text-sm font-semibold ${typedResult ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
              <p className="flex items-center gap-1.5">
                {typedResult ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                {typedResult ? 'Doğru!' : 'Doğru cevap:'}
              </p>
              {!typedResult && <p className="break-words font-bold text-slate-900">{current.finnish}</p>}
              <SpeakButton text={current.finnish} language="fi" label="Fince cümleyi dinle" />
            </div>
          )}
          {typedResult === null ? (
            <button
              type="button"
              onClick={() => {
                if (!current || typedResult !== null || typed.trim() === '') return;
                const correct = normalizeTyped(typed) === normalizeTyped(current.finnish);
                setTypedResult(correct);
                answerAndAdvance(current.id, correct, correct ? AUTO_CONTINUE_MS : 0);
              }}
              disabled={typed.trim() === ''}
              className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
            >
              Kontrol et
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (index + 1 >= total) finishGame(answersRef.current);
                else goToIndex(index + 1);
              }}
              className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
            >
              Devam
            </button>
          )}
          </div>
        </div>
      </div>
    );
  }

  // 10/11. Dinleme çifti oyunları: cümleler sırayla otomatik okunur.
  if (isListeningPairGame(gameId)) {
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-6 overflow-y-auto">
          {isSpeakingPair && <p className="text-sm font-semibold text-blue-700">Okunuyor...</p>}
          <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p className="break-words text-lg font-semibold leading-relaxed text-slate-900">
              {gameId === 'sentence-listen-fi-tr' ? current.finnish : current.turkish}
            </p>
            <p className="mt-3 break-words text-base leading-relaxed text-slate-600">
              {gameId === 'sentence-listen-fi-tr' ? current.turkish : current.finnish}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => goToIndex(Math.max(0, index - 1))}
              disabled={index === 0}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
            >
              Önceki
            </button>
            <button
              type="button"
              onClick={() => void speakPairSequence(current, gameId === 'sentence-listen-fi-tr')}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-800"
            >
              <Volume2 className="h-5 w-5" /> Tekrar dinle
            </button>
            <button
              type="button"
              onClick={() => {
                if (index + 1 >= total) finishGame(answersRef.current);
                else goToIndex(index + 1);
              }}
              className="rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-800"
            >
              {index + 1 >= total ? 'Bitir' : 'Sonraki'}
            </button>
          </div>
          </div>
        </div>
      </div>
    );
  }

  // 2/3/5. Seçmeli sorular.
  if (choiceQuestion) {
    return (
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="native-game-content mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-hidden px-2 pb-16 pt-2 sm:px-4 sm:pb-20 sm:pt-3">
          <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-6 overflow-y-auto">
          {choiceQuestion.speakPrompt && (
            <button
              type="button"
              onClick={() => void speakWithPreferredEngine(choiceQuestion.prompt, { language: 'fi', rate: 0.9, voiceURI: null })}
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
            >
              <Volume2 className="h-5 w-5" /> Cümleyi dinle
            </button>
          )}
          <p className="max-w-xl break-words text-center text-lg font-semibold leading-relaxed text-slate-900">
            {choiceQuestion.prompt}
          </p>
          {selectedOption !== null && (
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${wasCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>
              {wasCorrect ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              {wasCorrect ? 'Doğru!' : `Doğru cevap: ${choiceQuestion.answer}`}
            </p>
          )}
          <div className="grid w-full max-w-xl gap-2">
            {choiceQuestion.options.map((option) => {
              const isSelected = selectedOption === option;
              const isAnswer = option === choiceQuestion.answer;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    if (selectedOption !== null) return;
                    const correct = option === choiceQuestion.answer;
                    setSelectedOption(option);
                    setWasCorrect(correct);
                    answerAndAdvance(choiceQuestion.sentence.id, correct, AUTO_CONTINUE_MS);
                  }}
                  disabled={selectedOption !== null}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                    selectedOption !== null && isAnswer ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : isSelected ? 'border-rose-400 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white text-slate-900 hover:border-blue-300'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
