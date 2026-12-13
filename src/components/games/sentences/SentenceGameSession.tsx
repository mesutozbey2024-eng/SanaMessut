import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw, Undo2, X, Volume2, Heart } from 'lucide-react';
import GameTopBar from '@/components/games/GameTopBar';
import GameEndActions from '@/components/games/GameEndActions';
import FlashcardStatusPicker from '@/components/games/FlashcardStatusPicker';
import SpeakButton from '@/components/SpeakButton';
import { useSpeaker } from '@/hooks/useSpeaker';
import { useKeepAliveAudio } from '@/hooks/useKeepAliveAudio';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useSentences } from '@/contexts/SentenceContext';
import { shuffle } from '@/lib/random';
import { speakWithPreferredEngine } from '@/lib/speech';
import {
  SENTENCE_GAME_IDS,
  isSentenceGameWrong,
  type Sentence,
  type SentenceGameId,
  type SentenceLearningStatus,
} from '@/lib/sentences';
import type { SentenceQuizGameId } from '@/lib/sentences';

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

type ChoiceQuestion = {
  sentence: Sentence;
  prompt: string;
  promptLanguage: 'fi' | 'tr';
  speakPrompt: boolean;
  options: string[];
  answer: string;
  optionIsFinnish: boolean;
};

const MIN_CHOICE_POOL = 5;
const MATCHING_GROUP_SIZE = 4;

function buildChoiceQuestion(target: Sentence, pool: Sentence[], mode: 'fi' | 'tr' | 'listen-tr'): ChoiceQuestion {
  const distractors = shuffle(pool.filter((item) => item.id !== target.id)).slice(0, 3);
  if (mode === 'fi') {
    return {
      sentence: target,
      prompt: target.turkish,
      promptLanguage: 'tr',
      speakPrompt: false,
      options: shuffle([target.finnish, ...distractors.map((item) => item.finnish)]),
      answer: target.finnish,
      optionIsFinnish: true,
    };
  }
  if (mode === 'listen-tr') {
    return {
      sentence: target,
      prompt: target.finnish,
      promptLanguage: 'fi',
      speakPrompt: true,
      options: shuffle([target.turkish, ...distractors.map((item) => item.turkish)]),
      answer: target.turkish,
      optionIsFinnish: false,
    };
  }
  return {
    sentence: target,
    prompt: target.finnish,
    promptLanguage: 'fi',
    speakPrompt: false,
    options: shuffle([target.turkish, ...distractors.map((item) => item.turkish)]),
    answer: target.turkish,
    optionIsFinnish: false,
  };
}

function splitFocus(sentence: Sentence): { before: string; focus: string; after: string } | null {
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

export function tokenizeSentence(sentence: string): string[] {
  return sentence.split(/\s+/).filter((token) => token.length > 0);
}

function normalizeTyped(text: string): string {
  return text.trim().toLocaleLowerCase('fi-FI').replace(/\s+/g, ' ').replace(/[.,!?;:]+$/g, '');
}

export default function SentenceGameSession({ gameId, title, sentences, onExit, onNext, onRetryWrong }: SentenceGameSessionProps) {
  const { toggleSentenceFavorite, updateSentenceStatus, recordSentenceAnswers, recordSentenceGameCompletion } = useSentences();
  const speak = useSpeaker();
  const keepAlive = useKeepAliveAudio(gameId === 'sentence-listen-order-words');

  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [answers, setAnswers] = useState<SentenceAnswer[]>([]);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [wasCorrect, setWasCorrect] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedResult, setTypedResult] = useState<boolean | null>(null);
  const [placedTokens, setPlacedTokens] = useState<string[]>([]);
  const [remainingTokens, setRemainingTokens] = useState<string[]>([]);
  const [orderResult, setOrderResult] = useState<boolean | null>(null);
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [matchedPairIds, setMatchedPairIds] = useState<string[]>([]);
  const [mismatchPairIds, setMismatchPairIds] = useState<string[]>([]);
  const [groups, setGroups] = useState<Sentence[][]>([]);

  const total = sentences.length;
  const current = sentences[index] as Sentence | undefined;

  const choiceQuestions = useMemo(() => {
    if (!current) return null;
    const mode = gameId === 'sentence-choose-fi' ? 'fi'
      : gameId === 'sentence-listen-choose-tr' ? 'listen-tr'
        : 'tr';
    return buildChoiceQuestion(current, sentences, mode);
  }, [current, gameId, sentences]);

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

  useEffect(() => {
    if (gameId !== 'sentence-order-words' && gameId !== 'sentence-listen-order-words') return;
    if (!current) return;
    setPlacedTokens([]);
    setRemainingTokens(shuffle(targetTokens));
    setOrderResult(null);
    if (gameId === 'sentence-listen-order-words') {
      keepAlive();
      void speakWithPreferredEngine(current.finnish, { language: 'fi', rate: 0.9, voiceURI: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, gameId]);

  const finishGame = useCallback((allAnswers: SentenceAnswer[]) => {
    if (isSentenceQuiz(gameId)) {
      void recordSentenceAnswers(gameId, allAnswers);
    } else {
      void recordSentenceGameCompletion(gameId, sentences.map((sentence) => sentence.id));
    }
    setFinished(true);
  }, [gameId, recordSentenceAnswers, recordSentenceGameCompletion, sentences]);

  const advanceAfterAnswer = useCallback((sentenceId: string, correct: boolean) => {
    const nextAnswers = [...answers, { sentenceId, correct }];
    setAnswers(nextAnswers);
    if (index + 1 >= total) {
      finishGame(nextAnswers);
    } else {
      setIndex((value) => value + 1);
    }
  }, [answers, finishGame, index, total]);

  function isSentenceQuiz(id: SentenceGameId): id is SentenceQuizGameId {
    return id !== 'sentence-flashcards' && id !== 'sentence-listen-fi-tr' && id !== 'sentence-listen-tr-fi';
  }

  const answerChoice = (option: string) => {
    if (!choiceQuestions || selectedOption !== null) return;
    const correct = option === choiceQuestions.answer;
    setSelectedOption(option);
    setWasCorrect(correct);
    advanceAfterAnswer(choiceQuestions.sentence.id, correct);
  };

  const answerBlank = (option: string) => {
    if (!blankQuestion || selectedOption !== null) return;
    const correct = option === blankQuestion.focus;
    setSelectedOption(option);
    setWasCorrect(correct);
    advanceAfterAnswer(current!.id, correct);
  };

  const submitTyped = () => {
    if (!current || typedResult !== null || typed.trim() === '') return;
    const correct = normalizeTyped(typed) === normalizeTyped(current.finnish);
    setTypedResult(correct);
    advanceAfterAnswer(current.id, correct);
  };

  const submitOrder = () => {
    if (!current || orderResult !== null) return;
    if (placedTokens.length !== targetTokens.length) return;
    const correct = placedTokens.every((token, position) => token === targetTokens[position]);
    setOrderResult(correct);
    advanceAfterAnswer(current.id, correct);
  };

  // Cümle kartları: dokunma ile çevir, durum/favori kaydı.
  const handleFlashcard = (sentence: Sentence) => {
    if (!flippedIds.includes(sentence.id)) {
      setFlippedIds((current) => [...current, sentence.id]);
    }
  };

  const flashcardStatus = async (sentence: Sentence, status: SentenceLearningStatus) => {
    await updateSentenceStatus(sentence.id, status);
  };

  const toggleFlashcardFavorite = async (sentence: Sentence) => {
    await toggleSentenceFavorite(sentence.id, !sentence.is_favorite);
  };

  const previousFlashcard = () => setIndex((value) => Math.max(0, value - 1));
  const nextFlashcard = () => {
    if (index + 1 >= total) {
      finishGame(answers);
    } else {
      setIndex((value) => value + 1);
    }
  };

  // Eşleştirme: küçük gruplar halinde Fince-Türkçe çiftleri.
  const matchingGroups = useMemo(() => {
    if (gameId !== 'sentence-matching') return [];
    const result: Sentence[][] = [];
    let pool = [...sentences];
    while (pool.length > 0) {
      result.push(pool.slice(0, MATCHING_GROUP_SIZE));
      pool = pool.slice(MATCHING_GROUP_SIZE);
    }
    return result;
  }, [gameId, sentences]);

  useEffect(() => {
    setGroups(matchingGroups);
    setIndex(0);
    setMatchedPairIds([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchingGroups.length]);

  const currentGroup = groups[index] ?? [];
  const fiSide = useMemo(() => shuffle(currentGroup), [currentGroup]);
  const trSide = useMemo(() => shuffle(currentGroup), [currentGroup]);

  const handleMatch = (fiId: string, trId: string) => {
    if (fiId === trId) {
      setMatchedPairIds((current) => [...current, fiId]);
      setMismatchPairIds([]);
      if (matchedPairIds.length + 1 === currentGroup.length) {
        const groupAnswers: SentenceAnswer[] = currentGroup.map((sentence) => ({ sentenceId: sentence.id, correct: true }));
        const nextAnswers = [...answers, ...groupAnswers];
        setAnswers(nextAnswers);
        if (index + 1 >= groups.length) {
          finishGame(nextAnswers);
        } else {
          setIndex((value) => value + 1);
          setMatchedPairIds([]);
        }
      }
    } else {
      setMismatchPairIds([fiId, trId]);
    }
  };

  useBackLayer(true, () => {
    if (finished) return;
    onExit();
  });

  if (finished) {
    const correctCount = answers.filter((answer) => answer.correct).length;
    const wrongIds = answers.filter((answer) => !answer.correct).map((answer) => answer.sentenceId);
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={total} total={total} onExit={onExit} />
        <div className="mx-auto w-full max-w-3xl space-y-6 overflow-y-auto p-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p className="text-sm font-medium text-slate-500">{title} tamamlandı</p>
            <p className="mt-1 text-5xl font-extrabold text-slate-900">
              %{total === 0 ? 0 : Math.round((correctCount / total) * 100)}
            </p>
            <p className="mt-1 text-sm text-slate-600">başarı oranı</p>
            <dl className="mt-6 grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-slate-50 p-4"><dt className="text-xs font-semibold uppercase opacity-80">Toplam</dt><dd className="mt-1 text-2xl font-bold">{total}</dd></div>
              <div className="rounded-2xl bg-emerald-50 p-4"><dt className="text-xs font-semibold uppercase opacity-80">Doğru</dt><dd className="mt-1 text-2xl font-bold">{correctCount}</dd></div>
              <div className="rounded-2xl bg-rose-50 p-4"><dt className="text-xs font-semibold uppercase opacity-80">Yanlış</dt><dd className="mt-1 text-2xl font-bold">{total - correctCount}</dd></div>
            </dl>
          </div>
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

  // --- Oyun gövdeleri ---
  if (gameId === 'sentence-flashcards') {
    const isFlipped = flippedIds.includes(current.id);
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-4">
          <button
            type="button"
            onClick={() => handleFlashcard(current)}
            className="flex min-h-64 w-full max-w-xl flex-col items-center justify-center gap-4 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-md transition"
          >
            {isFlipped ? (
              <>
                <p className="text-lg font-semibold text-slate-900">{current.turkish}</p>
                {current.grammar_note && <p className="text-sm text-slate-500">{current.grammar_note}</p>}
                <SpeakButton text={current.finnish} language="fi" label="Fince cümleyi dinle" />
              </>
            ) : (
              <p className="break-words text-xl font-bold text-slate-900">{current.finnish}</p>
            )}
          </button>
          <div className="flex items-center gap-3">
            <FlashcardStatusPicker status={current.learning_status} disabled={false} onSelect={(status) => void flashcardStatus(current, status)} />
            <button
              type="button"
              onClick={() => void toggleFlashcardFavorite(current)}
              aria-label="Favori"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 transition hover:scale-105"
            >
              <Heart className={`h-5 w-5 ${current.is_favorite ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={previousFlashcard} disabled={index === 0} className="rounded-xl border border-slate-300 px-5 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40">
              Önceki
            </button>
            <button type="button" onClick={nextFlashcard} className="rounded-xl bg-blue-700 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-800">
              {index + 1 >= total ? 'Bitir' : 'Sonraki'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (gameId === 'sentence-matching') {
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={index + 1} total={groups.length} onExit={onExit} />
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3">
            <div className="space-y-2">
              {fiSide.map((sentence) => {
                const matched = matchedPairIds.includes(sentence.id);
                const mismatch = mismatchPairIds.includes(sentence.id);
                return (
                  <button
                    key={sentence.id}
                    type="button"
                    onClick={() => handleMatch(sentence.id, selectedOption ?? '')}
                    className={`w-full rounded-2xl border px-3 py-3 text-left text-sm font-semibold transition ${
                      matched ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : mismatch ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-slate-200 bg-white hover:border-blue-300'
                    }`}
                  >
                    {sentence.finnish}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2">
              {trSide.map((sentence) => {
                const matched = matchedPairIds.includes(sentence.id);
                return (
                  <button
                    key={sentence.id}
                    type="button"
                    onClick={() => {
                      if (matched) return;
                      setSelectedOption(sentence.id);
                    }}
                    className={`w-full rounded-2xl border px-3 py-3 text-left text-sm font-semibold transition ${
                      matched ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white hover:border-blue-300'
                    }`}
                  >
                    {sentence.turkish}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mx-auto mt-4 max-w-3xl text-center text-xs text-slate-500">Önce bir Fince cümle, ardından karşılığı olan Türkçe cümleye dokunun.</p>
        </div>
      </div>
    );
  }

  if (gameId === 'sentence-fill-blank' && blankQuestion && blankOptions) {
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-4">
          <p className="max-w-xl break-words text-center text-lg font-semibold text-slate-900">
            {blankQuestion.before}
            <span className="mx-1 inline-block rounded-lg border-2 border-dashed border-blue-400 bg-blue-50 px-3 py-0.5 text-blue-700">
              {selectedOption !== null ? blankQuestion.focus : '? ? ?'}
            </span>
            {blankQuestion.after}
          </p>
          {selectedOption !== null && (
            <p className={`text-sm font-semibold ${wasCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>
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
                  onClick={() => answerBlank(option)}
                  disabled={selectedOption !== null}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                    selectedOption !== null && isAnswer ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : isSelected ? 'border-rose-400 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white hover:border-blue-300'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if ((gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words')) {
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-4">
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
                    setRemainingTokens((current) => [...current, token]);
                    setPlacedTokens((current) => current.filter((_, i) => i !== position));
                  }}
                  className="rounded-xl bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-900"
                >
                  {token}
                </button>
              ))}
              {placedTokens.length === 0 && <span className="p-2 text-sm text-slate-400">Kelimelere dokunarak cümleyi kurun</span>}
            </div>
          </div>
          <div className="flex max-w-2xl flex-wrap justify-center gap-2">
            {remainingTokens.map((token, position) => (
              <button
                key={`${token}-${position}`}
                type="button"
                disabled={orderResult !== null}
                onClick={() => {
                  setRemainingTokens((current) => current.filter((_, i) => i !== position));
                  setPlacedTokens((current) => [...current, token]);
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
          <div className="flex items-center gap-3">
            {orderResult === null ? (
              <button
                type="button"
                onClick={submitOrder}
                disabled={placedTokens.length !== targetTokens.length}
                className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
              >
                Kontrol et
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (index + 1 >= total) finishGame(answers);
                  else setIndex((value) => value + 1);
                }}
                className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
              >
                Devam
              </button>
            )}
            <button
              type="button"
              disabled={orderResult !== null}
              onClick={() => {
                setPlacedTokens((current) => [...current, ...remainingTokens]);
                setRemainingTokens([]);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" /> Sıfırla
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (gameId === 'sentence-type-fi') {
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-4">
          <p className="max-w-xl break-words text-center text-lg font-semibold text-slate-900">{current.turkish}</p>
          <textarea
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            disabled={typedResult !== null}
            rows={2}
            placeholder="Fince cümleyi yazın..."
            className="w-full max-w-xl rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          {typedResult !== null && (
            <div className={`space-y-1 text-center text-sm font-semibold ${typedResult ? 'text-emerald-700' : 'text-rose-700'}`}>
              <p>{typedResult ? 'Doğru!' : `Doğru cevap: ${current.finnish}`}</p>
              <SpeakButton text={current.finnish} language="fi" label="Fince cümleyi dinle" />
            </div>
          )}
          {typedResult === null ? (
            <button
              type="button"
              onClick={submitTyped}
              disabled={typed.trim() === ''}
              className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
            >
              Kontrol et
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTyped('');
                setTypedResult(null);
                if (index + 1 >= total) finishGame(answers);
                else setIndex((value) => value + 1);
              }}
              className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
            >
              Devam
            </button>
          )}
        </div>
      </div>
    );
  }

  // Seçmeli sorular (sentence-choose-fi, sentence-choose-tr, sentence-listen-choose-tr)
  if (choiceQuestions) {
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={index + 1} total={total} onExit={onExit} />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-4">
          {choiceQuestions.speakPrompt && (
            <button
              type="button"
              onClick={() => void speakWithPreferredEngine(choiceQuestions.prompt, { language: 'fi', rate: 0.9, voiceURI: null })}
              className="inline-flex items-center gap-2 rounded-2xl bg-blue-700 px-6 py-3 font-semibold text-white transition hover:bg-blue-800"
            >
              <Volume2 className="h-5 w-5" /> Cümleyi dinle
            </button>
          )}
          <p className="max-w-xl break-words text-center text-lg font-semibold text-slate-900">{choiceQuestions.prompt}</p>
          {selectedOption !== null && (
            <p className={`text-sm font-semibold ${wasCorrect ? 'text-emerald-700' : 'text-rose-700'}`}>
              {wasCorrect ? 'Doğru!' : `Doğru cevap: ${choiceQuestions.answer}`}
            </p>
          )}
          <div className="grid w-full max-w-xl gap-2">
            {choiceQuestions.options.map((option) => {
              const isSelected = selectedOption === option;
              const isAnswer = option === choiceQuestions.answer;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => answerChoice(option)}
                  disabled={selectedOption !== null}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                    selectedOption !== null && isAnswer ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : isSelected ? 'border-rose-400 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white hover:border-blue-300'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
