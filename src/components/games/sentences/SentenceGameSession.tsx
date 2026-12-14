import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Heart, List, Trophy, Undo2, Volume2, X } from 'lucide-react';
import GameEndActions from '@/components/games/GameEndActions';
import GameTopBar from '@/components/games/GameTopBar';
import FlashcardStatusPicker from '@/components/games/FlashcardStatusPicker';
import SpeakButton from '@/components/SpeakButton';
import SentenceCardImage from '@/components/games/sentences/SentenceCardImage';
import SentenceGameShell, {
  SentenceGameBackButton,
  SentenceGamePrimaryButton,
  SentenceGameSecondaryButton,
} from '@/components/games/sentences/SentenceGameShell';
import { useKeepAliveAudio } from '@/hooks/useKeepAliveAudio';
import type { SentenceListeningSettings } from '@/lib/sentenceListening';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useSentences } from '@/contexts/SentenceContext';
import { shuffle } from '@/lib/random';
import { speakWithPreferredEngine } from '@/lib/speech';
import { describeError } from '@/lib/errors';
import type {
  Sentence,
  SentenceGameId,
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
  listeningSettings?: SentenceListeningSettings;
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
const MATCHING_MAX_GROUP_SIZE = 4;

function isSentenceQuiz(id: SentenceGameId): id is SentenceQuizGameId {
  return id !== 'sentence-flashcards' && id !== 'sentence-listen-fi-tr' && id !== 'sentence-listen-tr-fi';
}

function isListeningPairGame(id: SentenceGameId): boolean {
  return id === 'sentence-listen-fi-tr' || id === 'sentence-listen-tr-fi';
}

function foldText(text: string, language: 'fi' | 'tr'): string {
  return text.trim().toLocaleLowerCase(language === 'fi' ? 'fi-FI' : 'tr-TR').replace(/\s+/g, ' ');
}

// Dört seçenekli oyunlar: doğru cevap + birbirinden farklı üç yanlış metin.
// Aynı metne sahip kayıtlar tekrar seçenek olarak kullanılmaz.
function buildChoiceQuestion(target: Sentence, pool: Sentence[], mode: ChoiceMode): ChoiceQuestion | null {
  const optionLanguage: 'fi' | 'tr' = mode === 'fi' ? 'fi' : 'tr';
  const getText = (sentence: Sentence) => (optionLanguage === 'fi' ? sentence.finnish : sentence.turkish);
  const answer = getText(target);
  const seen = new Set([foldText(answer, optionLanguage)]);
  const distractors: string[] = [];
  for (const item of shuffle(pool.filter((candidate) => candidate.id !== target.id))) {
    const text = getText(item).trim();
    if (!text) continue;
    const key = foldText(text, optionLanguage);
    if (seen.has(key)) continue;
    seen.add(key);
    distractors.push(text);
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) return null;

  if (mode === 'fi') {
    return { sentence: target, prompt: target.turkish, speakPrompt: false, options: shuffle([answer, ...distractors]), answer };
  }
  if (mode === 'listen-tr') {
    return { sentence: target, prompt: target.finnish, speakPrompt: true, options: shuffle([answer, ...distractors]), answer };
  }
  return { sentence: target, prompt: target.finnish, speakPrompt: false, options: shuffle([answer, ...distractors]), answer };
}

interface FocusSplit {
  before: string;
  focus: string;
  after: string;
}

// Boşluk doldurma için geçerlilik: odak ifade boş değil, Fince cümlede bulunuyor ve yalnızca bir kez geçiyor.
function getValidFocusSplit(sentence: Sentence): FocusSplit | null {
  const focus = sentence.focus_expression?.trim();
  if (!focus) return null;
  const haystack = sentence.finnish.toLocaleLowerCase('fi-FI');
  const needle = focus.toLocaleLowerCase('fi-FI');
  const first = haystack.indexOf(needle);
  if (first === -1) return null;
  if (haystack.indexOf(needle, first + 1) !== -1) return null;
  return {
    before: sentence.finnish.slice(0, first),
    focus: sentence.finnish.slice(first, first + focus.length),
    after: sentence.finnish.slice(first + focus.length),
  };
}

// Eşleştirme: kalan sonucu tekli grup bırakmadan dengeli gruplara böler.
function buildBalancedGroups<T>(items: T[], maxGroupSize: number): T[][] {
  if (items.length === 0) return [];
  const groupCount = Math.ceil(items.length / maxGroupSize);
  const baseSize = Math.floor(items.length / groupCount);
  const remainder = items.length % groupCount;
  const groups: T[][] = [];
  let offset = 0;
  for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
    const size = baseSize + (groupIndex < remainder ? 1 : 0);
    groups.push(items.slice(offset, offset + size));
    offset += size;
  }
  return groups;
}

function tokenizeSentence(sentence: string): string[] {
  return sentence.split(/\s+/).filter((token) => token.length > 0);
}

function normalizeTyped(text: string): string {
  return text.trim().toLocaleLowerCase('fi-FI').replace(/\s+/g, ' ').replace(/[.,!?;:]+$/g, '');
}

export default function SentenceGameSession({ gameId, title, sentences, onExit, onNext, onRetryWrong, listeningSettings }: SentenceGameSessionProps) {
  // Dinleme oyunlarında bağımsız cümle dinleme ayarları kullanılır; tanımsızsa makul varsayılanlar geçerlidir.
  const listening = useMemo<SentenceListeningSettings>(() => listeningSettings ?? {
    fiTrOrder: 'fi_tr',
    trFiOrder: 'tr_fi',
    repeatCount: 1,
    languageGapSeconds: 0,
    pauseSeconds: 2,
    autoplay: true,
    rate: 0.9,
    fiVoiceURI: null,
    trVoiceURI: null,
  }, [listeningSettings]);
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
  const [, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const indexRef = useRef(index);
  indexRef.current = index;
  const continueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAnswersRef = useRef<SentenceAnswer[] | null>(null);

  const choiceMode: ChoiceMode | null = gameId === 'sentence-choose-fi' ? 'fi'
    : gameId === 'sentence-choose-tr' ? 'tr'
      : gameId === 'sentence-listen-choose-tr' ? 'listen-tr'
        : null;

  // Oyun başlamadan önce geçerli soru havuzu: benzersiz seçenek üretilemeyen
  // cümleler seçmeli ve boşluk doldurma oyunlarında kuyruğa alınmaz.
  const playableSentences = useMemo(() => {
    if (choiceMode) {
      return sentences.filter((sentence) => buildChoiceQuestion(sentence, sentences, choiceMode) !== null);
    }
    if (gameId === 'sentence-fill-blank') {
      return sentences.filter((sentence) => {
        const split = getValidFocusSplit(sentence);
        if (!split) return false;
        const seen = new Set([foldText(split.focus, 'fi')]);
        let found = 0;
        for (const other of sentences) {
          if (other.id === sentence.id) continue;
          const otherFocus = other.focus_expression?.trim();
          if (!otherFocus || getValidFocusSplit(other) === null) continue;
          const key = foldText(otherFocus, 'fi');
          if (seen.has(key)) continue;
          seen.add(key);
          found += 1;
          if (found >= 3) return true;
        }
        return false;
      });
    }
    return sentences;
  }, [sentences, gameId, choiceMode]);

  const total = playableSentences.length;
  const current = playableSentences[index] as Sentence | undefined;

  const choiceQuestion = useMemo(() => {
    if (!choiceMode || !current) return null;
    return buildChoiceQuestion(current, playableSentences, choiceMode);
    // Soru, cümle başına bir kez üretilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, choiceMode]);

  const blankQuestion = useMemo(() => {
    if (gameId !== 'sentence-fill-blank' || !current) return null;
    return getValidFocusSplit(current);
  }, [current, gameId]);

  const blankOptions = useMemo(() => {
    if (!blankQuestion || !current) return null;
    const seen = new Set([foldText(blankQuestion.focus, 'fi')]);
    const distractors: string[] = [];
    for (const other of shuffle(playableSentences)) {
      if (other.id === current.id) continue;
      const otherFocus = other.focus_expression?.trim();
      if (!otherFocus || !getValidFocusSplit(other)) continue;
      const key = foldText(otherFocus, 'fi');
      if (seen.has(key)) continue;
      seen.add(key);
      distractors.push(otherFocus);
      if (distractors.length === 3) break;
    }
    if (distractors.length < 3) return null;
    return shuffle([blankQuestion.focus, ...distractors]);
  }, [blankQuestion, current, playableSentences]);

  const targetTokens = useMemo(
    () => (current ? tokenizeSentence(current.finnish) : []),
    [current],
  );

  const matchingGroups = useMemo(() => {
    if (gameId !== 'sentence-matching') return [];
    return buildBalancedGroups(sentences, MATCHING_MAX_GROUP_SIZE);
  }, [gameId, sentences]);

  const currentGroup = useMemo(() => matchingGroups[index] ?? [], [matchingGroups, index]);
  const fiSide = useMemo(() => shuffle(currentGroup), [currentGroup]);
  const trSide = useMemo(() => shuffle(currentGroup), [currentGroup]);

  // Sonuçlar başarıyla kaydedilmeden tamamlanma ekranı gösterilmez.
  const saveResults = useCallback(async (allAnswers: SentenceAnswer[]) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      if (isSentenceQuiz(gameId)) {
        await recordSentenceAnswers(gameId, allAnswers);
      } else {
        await recordSentenceGameCompletion(gameId, sentences.map((sentence) => sentence.id));
      }
      setFinished(true);
    } catch (error) {
      setSaveError(describeError(error));
    } finally {
      setIsSaving(false);
    }
  }, [gameId, recordSentenceAnswers, recordSentenceGameCompletion, sentences]);

  const finishGame = useCallback((allAnswers: SentenceAnswer[]) => {
    pendingAnswersRef.current = allAnswers;
    void saveResults(allAnswers);
  }, [saveResults]);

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

  const goNext = useCallback(() => {
    if (indexRef.current + 1 >= total) finishGame(answersRef.current);
    else goToIndex(indexRef.current + 1);
  }, [finishGame, goToIndex, total]);

  // Soru başına sıralama oyunu hazırlığı + dinleme oyununda cümleyi otomatik seslendirme.
  useEffect(() => {
    if (finished || saveError || !current) return;
    if (gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words') {
      const tokens = tokenizeSentence(current.finnish);
      setPlacedTokens([]);
      setRemainingTokens(shuffle(tokens));
      setOrderResult(null);
      if (gameId === 'sentence-listen-order-words') {
        keepAlive();
        void speakWithPreferredEngine(current.finnish, { language: 'fi', rate: listening.rate, voiceURI: listening.fiVoiceURI });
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
    const firstOk = await speakWithPreferredEngine(first, {
      language: firstLang,
      rate: listening.rate,
      voiceURI: firstLang === 'fi' ? listening.fiVoiceURI : listening.trVoiceURI,
    });
    if (firstOk) {
      await new Promise((resolve) => setTimeout(resolve, Math.max(400, listening.languageGapSeconds * 1000)));
      await speakWithPreferredEngine(second, {
        language: secondLang,
        rate: listening.rate,
        voiceURI: secondLang === 'fi' ? listening.fiVoiceURI : listening.trVoiceURI,
      });
    }
    setIsSpeakingPair(false);
  }, [listening]);

  // Dinleme çifti oyunları: her cümle otomatik okunur.
  useEffect(() => {
    if (!isListeningPairGame(gameId) || finished || saveError || !current) return;
    keepAlive();
    void speakPairSequence(current, gameId === 'sentence-listen-fi-tr');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, gameId, finished]);

  useBackLayer(true, () => {
    if (!finished) onExit();
  });

  // Kayıt hatası: oyun ekranı yerine açıklayıcı uyarı + yeniden deneme gösterilir.
  if (saveError) {
    return (
      <SentenceGameShell title={title} current={total} total={total} onExit={onExit} saveError={saveError}>
        <div className="flex h-full flex-col items-center justify-center gap-4">
          <p className="max-w-sm text-center text-sm font-semibold text-slate-700">
            Sonuçlar kaydedilemediği için oyun tamamlanmadı. Tekrar deneyebilirsiniz.
          </p>
          <SentenceGamePrimaryButton
            onClick={() => {
              const pending = pendingAnswersRef.current;
              if (pending) void saveResults(pending);
            }}
          >
            Tekrar dene
          </SentenceGamePrimaryButton>
        </div>
      </SentenceGameShell>
    );
  }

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

  // 1. Cümle Kartları: tam karta dokunarak çevirme; görsel alanı görsel yokken boş kalır.
  if (gameId === 'sentence-flashcards') {
    const isFlipped = flippedIds.includes(current.id);
    return (
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          <>
            <SentenceGameBackButton onClick={() => goToIndex(Math.max(0, index - 1))} disabled={index === 0} />
            <SentenceGamePrimaryButton onClick={goNext}>
              {index + 1 >= total ? 'Bitir' : 'Sonraki'}
            </SentenceGamePrimaryButton>
          </>
        )}
      >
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
                <SentenceCardImage
                  src={current.image_url}
                  alt=""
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
        </div>
      </SentenceGameShell>
    );
  }

  // 4. Eşleştirme: dengeli gruplar halinde Fince-Türkçe çiftleri.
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
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={matchingGroups.length}
        onExit={onExit}
        controls={(
          <p className="w-full text-center text-xs font-semibold text-slate-600">
            Önce bir Fince cümleye, ardından karşılığı olan Türkçe cümleye dokunun.
          </p>
        )}
      >
        <div className="desktop-game-scale mx-auto h-full overflow-y-auto">
          <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3">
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
                    className={`w-full break-words rounded-2xl border px-3 py-3 text-left text-sm font-semibold transition ${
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
                    className={`w-full break-words rounded-2xl border px-3 py-3 text-left text-sm font-semibold transition ${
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
        </div>
      </SentenceGameShell>
    );
  }

  // 6. Cümledeki Eksik Kelimeyi Bul (yalnızca geçerli odak ifadeli cümleler kuyruğa alınır).
  if (gameId === 'sentence-fill-blank' && blankQuestion && blankOptions) {
    return (
      <SentenceGameShell title={title} current={index + 1} total={total} onExit={onExit}>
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
      </SentenceGameShell>
    );
  }

  // 7/8. Kelime sıralama: kelime kutucukları, dokunarak yerleştir/geri al.
  if (gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words') {
    return (
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          orderResult === null ? (
            <>
              <span />
              <div className="flex items-center gap-2">
                <SentenceGameSecondaryButton
                  onClick={() => {
                    setRemainingTokens((tokens) => [...tokens, ...placedTokens]);
                    setPlacedTokens([]);
                  }}
                  disabled={placedTokens.length === 0}
                >
                  <Undo2 className="h-4 w-4" /> Geri al
                </SentenceGameSecondaryButton>
                <SentenceGamePrimaryButton
                  onClick={() => {
                    if (placedTokens.length !== targetTokens.length || orderResult !== null) return;
                    const correct = placedTokens.every((token, position) => token === targetTokens[position]);
                    setOrderResult(correct);
                    answerAndAdvance(current.id, correct);
                  }}
                  disabled={placedTokens.length !== targetTokens.length}
                >
                  Kontrol et
                </SentenceGamePrimaryButton>
              </div>
            </>
          ) : (
            <>
              <span />
              <SentenceGamePrimaryButton onClick={goNext}>Devam</SentenceGamePrimaryButton>
            </>
          )
        )}
      >
        <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-5 overflow-y-auto">
          {gameId === 'sentence-listen-order-words' && (
            <button
              type="button"
              onClick={() => void speakWithPreferredEngine(current.finnish, { language: 'fi', rate: listening.rate, voiceURI: listening.fiVoiceURI })}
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
        </div>
      </SentenceGameShell>
    );
  }

  // 9. Fince Cümleyi Yaz: doğru/yanlış fark etmeksizin sonuç gösterilir, Sonraki ile ilerlenir.
  if (gameId === 'sentence-type-fi') {
    return (
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          typedResult === null ? (
            <>
              <span />
              <SentenceGamePrimaryButton
                onClick={() => {
                  if (!current || typedResult !== null || typed.trim() === '') return;
                  const correct = normalizeTyped(typed) === normalizeTyped(current.finnish);
                  setTypedResult(correct);
                  const nextAnswers = [...answersRef.current, { sentenceId: current.id, correct }];
                  setAnswers(nextAnswers);
                }}
                disabled={typed.trim() === ''}
              >
                Kontrol et
              </SentenceGamePrimaryButton>
            </>
          ) : (
            <>
              <span />
              <SentenceGamePrimaryButton
                onClick={() => {
                  if (indexRef.current + 1 >= total) finishGame(answersRef.current);
                  else goToIndex(indexRef.current + 1);
                }}
              >
                Sonraki
              </SentenceGamePrimaryButton>
            </>
          )
        )}
      >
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
        </div>
      </SentenceGameShell>
    );
  }

  // 10/11. Dinleme çifti oyunları: cümleler sırayla otomatik okunur.
  if (isListeningPairGame(gameId)) {
    return (
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          <>
            <SentenceGameBackButton onClick={() => goToIndex(Math.max(0, index - 1))} disabled={index === 0} />
            <div className="flex items-center gap-2">
              <SentenceGameSecondaryButton onClick={() => void speakPairSequence(current, gameId === 'sentence-listen-fi-tr')}>
                <Volume2 className="h-4 w-4" /> Tekrar dinle
              </SentenceGameSecondaryButton>
              <SentenceGamePrimaryButton onClick={goNext}>
                {index + 1 >= total ? 'Bitir' : 'Sonraki'}
              </SentenceGamePrimaryButton>
            </div>
          </>
        )}
      >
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
        </div>
      </SentenceGameShell>
    );
  }

  // 2/3/5. Seçmeli sorular.
  if (choiceQuestion) {
    return (
      <SentenceGameShell title={title} current={index + 1} total={total} onExit={onExit}>
        <div className="desktop-game-scale flex h-full flex-col items-center justify-center gap-6 overflow-y-auto">
          {choiceQuestion.speakPrompt && (
            <button
              type="button"
              onClick={() => void speakWithPreferredEngine(choiceQuestion.prompt, { language: 'fi', rate: listening.rate, voiceURI: listening.fiVoiceURI })}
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
      </SentenceGameShell>
    );
  }

  return null;
}
