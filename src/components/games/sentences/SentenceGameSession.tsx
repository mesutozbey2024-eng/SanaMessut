import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, FlipHorizontal2, Heart, Pause, Pencil, Play, RotateCcw, SkipBack, SkipForward, Undo2, Volume2, X } from 'lucide-react';
import GameTopBar from '@/components/games/GameTopBar';
import SentenceGameResults from '@/components/games/sentences/SentenceGameResults';
import FlashcardStatusPicker from '@/components/games/FlashcardStatusPicker';
import SentenceSpeakButton from '@/components/SentenceSpeakButton';
import SentenceFormModal from '@/components/SentenceFormModal';
import SentenceCardImage from '@/components/games/sentences/SentenceCardImage';
import SentenceGameShell, {
  SentenceGameBackButton,
  SentenceGamePrimaryButton,
  SentenceGameSecondaryButton,
} from '@/components/games/sentences/SentenceGameShell';
import { useKeepAliveAudio } from '@/hooks/useKeepAliveAudio';
import { useSentenceListeningPlayer } from '@/hooks/useSentenceListeningPlayer';
import { useMediaSession } from '@/hooks/useMediaSession';
import type { SentenceListeningSettings } from '@/lib/sentenceListening';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useSentences } from '@/contexts/SentenceContext';
import {
  buildSentenceChoiceQuestion,
  buildSentenceFocusDistractors,
  getSentenceFocusSplit,
  getPlayableSentencePool,
  type SentenceChoiceMode,
} from '@/lib/games/sentencePool';
import { shuffle } from '@/lib/random';
import { speakWithPreferredEngine, stopPreferredSpeech } from '@/lib/speech';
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


const AUTO_CONTINUE_MS = 1000;

function isSentenceQuiz(id: SentenceGameId): id is SentenceQuizGameId {
  return id !== 'sentence-flashcards' && id !== 'sentence-listen-fi-tr' && id !== 'sentence-listen-tr-fi';
}

function isListeningPairGame(id: SentenceGameId): boolean {
  return id === 'sentence-listen-fi-tr' || id === 'sentence-listen-tr-fi';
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
  const isPairGame = isListeningPairGame(gameId);
  const keepAlive = useKeepAliveAudio(isPairGame || gameId === 'sentence-listen-order-words');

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
  const [isRevealed, setIsRevealed] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const indexRef = useRef(index);
  indexRef.current = index;
  const continueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAnswersRef = useRef<SentenceAnswer[] | null>(null);

  const choiceMode: SentenceChoiceMode | null = gameId === 'sentence-choose-fi' ? 'fi'
    : gameId === 'sentence-choose-tr' ? 'tr'
      : gameId === 'sentence-listen-choose-tr' ? 'listen-tr'
        : null;

  // Oyun başlamadan önce geçerli soru havuzu: sayfayla AYNI kural paylaşılır
  // (getPlayableSentencePool), böylece oturumda boş ekran oluşamaz.
  const playableSentences = useMemo(
    () => getPlayableSentencePool(gameId, sentences),
    [gameId, sentences],
  );

  const total = playableSentences.length;
  const current = playableSentences[index] as Sentence | undefined;

  const choiceQuestion = useMemo(() => {
    if (!choiceMode || !current) return null;
    return buildSentenceChoiceQuestion(current, playableSentences, choiceMode);
    // Soru, cümle başına bir kez üretilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, choiceMode]);

  const blankQuestion = useMemo(() => {
    if (gameId !== 'sentence-fill-blank' || !current) return null;
    return getSentenceFocusSplit(current);
  }, [current, gameId]);

  const blankOptions = useMemo(() => {
    if (!blankQuestion || !current) return null;
    const distractors = buildSentenceFocusDistractors(current, playableSentences);
    if (!distractors) return null;
    return shuffle([blankQuestion.focus, ...distractors]);
  }, [blankQuestion, current, playableSentences]);

  const targetTokens = useMemo(
    () => (current ? tokenizeSentence(current.finnish) : []),
    [current],
  );

  // Sonuçlar başarıyla kaydedilmeden tamamlanma ekranı gösterilmez.
  // Kayıt sürerken tekrar deneme/Bitir düğmeleri devre dışı kalır; aynı oturum
  // için eş zamanlı ikinci kayıt oluşamaz. sessionKey sayesinde kısmen başarılı
  // kayıtlar tekrar denendiğinde işlenmiş cevaplar sayaçları ikinci kez artırmaz.
  const sessionKeyRef = useRef(`${gameId}:${crypto.randomUUID()}`);
  const saveResults = useCallback(async (allAnswers: SentenceAnswer[]) => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      if (isSentenceQuiz(gameId)) {
        await recordSentenceAnswers(gameId, allAnswers, sessionKeyRef.current);
      } else {
        await recordSentenceGameCompletion(gameId, sentences.map((sentence) => sentence.id), sessionKeyRef.current);
      }
      setFinished(true);
    } catch (error) {
      setSaveError(describeError(error));
    } finally {
      setIsSaving(false);
    }
  }, [gameId, isSaving, recordSentenceAnswers, recordSentenceGameCompletion, sentences]);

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
    setIsRevealed(false);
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

  // Cevabı yalnızca kaydeder; geçiş gösterilen geri bildirimdeki Devam butonuyla yapılır.
  const recordAnswer = useCallback((sentenceId: string, correct: boolean) => {
    if (answersRef.current.some((answer) => answer.sentenceId === sentenceId)) return;
    setAnswers([...answersRef.current, { sentenceId, correct }]);
  }, []);

  const goNext = useCallback(() => {
    if (indexRef.current + 1 >= total) finishGame(answersRef.current);
    else goToIndex(indexRef.current + 1);
  }, [finishGame, goToIndex, total]);

  const goPrevious = useCallback(() => {
    if (indexRef.current === 0) return;
    setAnswers((previous) => previous.slice(0, -1));
    goToIndex(indexRef.current - 1);
  }, [goToIndex]);

  const revealCurrent = useCallback(() => {
    if (!current || isRevealed) return;
    setIsRevealed(true);
    if (choiceQuestion) {
      setSelectedOption(choiceQuestion.answer);
      setWasCorrect(false);
      answerAndAdvance(current.id, false, AUTO_CONTINUE_MS);
      return;
    }
    if (blankQuestion) {
      setSelectedOption(blankQuestion.focus);
      setWasCorrect(false);
      answerAndAdvance(current.id, false, AUTO_CONTINUE_MS);
    }
  }, [answerAndAdvance, blankQuestion, choiceQuestion, current, isRevealed]);

  // Soru başına sıralama oyunu hazırlığı.
  useEffect(() => {
    if (finished || saveError || !current) return;
    if (gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words') {
      const tokens = tokenizeSentence(current.finnish);
      setPlacedTokens([]);
      setRemainingTokens(shuffle(tokens));
      setOrderResult(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, gameId, finished]);

  // sentence-listen-order-words: hız + Fince sesi + tekrar sayısı + otomatik oynatma
  // dinleme ayarları bu oyunda da uygulanır; cümle değişince önceki ses kesilir.
  useEffect(() => {
    if (gameId !== 'sentence-listen-order-words' || finished || saveError || !current) return;
    if (!listening.autoplay) return;
    let cancelled = false;
    const run = async () => {
      for (let attempt = 0; attempt < listening.repeatCount && !cancelled; attempt += 1) {
        const ok = await speakWithPreferredEngine(current.finnish, { language: 'fi', rate: listening.rate, voiceURI: listening.fiVoiceURI });
        if (!ok || cancelled) return;
      }
    };
    void run();
    return () => {
      cancelled = true;
      stopPreferredSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, gameId, finished, listening]);

  // Dinleme oynatıcısının efektini yeniden tetiklememesi için onFinish
  // yeniden render'larda aynı refersta tutulur.
  const finishRef = useRef(finishGame);
  finishRef.current = finishGame;
  const handlePairFinish = useCallback(() => finishRef.current(answersRef.current), []);

  // Oyun kapanınca bekleyen tüm ses ve zamanlayıcılar temizlenir.
  useEffect(() => {
    const timer = continueTimerRef.current;
    return () => {
      if (timer) clearTimeout(timer);
      stopPreferredSpeech();
    };
  }, []);

  // 1. Cümle Kartları: yeni kart geldiğinde Fince otomatik okunur; önceki ses
  // durdurulur, oyundan çıkınca ses temizlenir (kelime FlashcardGame davranışı).
  const flashcardSpeechKey = gameId === 'sentence-flashcards' && !finished ? current?.id ?? null : null;
  useEffect(() => {
    if (!flashcardSpeechKey) return;
    const sentence = playableSentences.find((item) => item.id === flashcardSpeechKey);
    if (!sentence) return;
    void speakWithPreferredEngine(sentence.finnish, { language: 'fi', rate: listening.rate, voiceURI: listening.fiVoiceURI });
    return () => {
      stopPreferredSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flashcardSpeechKey]);

  useBackLayer(true, () => {
    if (!finished) onExit();
  });

  // Kayıt hatası: oyun ekranı yerine açıklayıcı uyarı + yeniden deneme gösterilir.
  if (saveError) {
    return (
      <SentenceGameShell title={title} current={total} total={total} onExit={onExit} isSaving={isSaving} saveError={saveError}>
        <div className="flex h-full flex-col items-center justify-center gap-4">
          <p className="max-w-sm text-center text-sm font-semibold text-slate-700">
            Sonuçlar kaydedilemediği için oyun tamamlanmadı. Tekrar deneyebilirsiniz.
          </p>
          <SentenceGamePrimaryButton
            disabled={isSaving}
            onClick={() => {
              const pending = pendingAnswersRef.current;
              if (pending) void saveResults(pending);
            }}
          >
            {isSaving ? 'Kaydediliyor...' : 'Tekrar dene'}
          </SentenceGamePrimaryButton>
        </div>
      </SentenceGameShell>
    );
  }

  if (finished) {
    return (
      <div className="flex h-full flex-col">
        <GameTopBar title={title} current={total} total={total} onExit={onExit} />
        <div className="mx-auto w-full max-w-3xl overflow-y-auto p-4">
          <SentenceGameResults
            title={title}
            total={total}
            answers={isSentenceQuiz(gameId) ? answers : undefined}
            sentences={sentences}
            onRetryWrong={isSentenceQuiz(gameId) ? onRetryWrong : undefined}
            onNext={onNext}
            onExit={onExit}
          />
        </div>
      </div>
    );
  }

  if (!current) return null;

  // 1. Cümle Kartları: tam karta dokunarak iki yönlü çevirme; görsel alanı görsel yokken boş kalır.
  // 1. Cümle Kartları: tam karta dokunarak iki yönlü çevirme; görsel alanı görsel yokken boş kalır.
  if (gameId === 'sentence-flashcards') {
    const isFlipped = flippedIds.includes(current.id);
    const flipCard = () => {
      setFlippedIds((ids) => (ids.includes(current.id) ? ids.filter((id) => id !== current.id) : [...ids, current.id]));
    };
    return (
      <>
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          <>
            <SentenceGameBackButton onClick={() => goToIndex(Math.max(0, index - 1))} disabled={index === 0} />
            <SentenceGameSecondaryButton onClick={goNext}>
              {index + 1 >= total ? 'Bitir' : 'Sonraki'} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </SentenceGameSecondaryButton>
          </>
        )}
      >
        <div className="desktop-game-scale flex h-full flex-col justify-start gap-4">
          {/* İç içe buton olmadan tam kart tıklanabilir: iç butonlar olayı durdurur. */}
          <div
            role="button"
            tabIndex={0}
            onClick={flipCard}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                flipCard();
              }
            }}
            aria-label={isFlipped ? 'Türkçe tarafı gösteriliyor; Fince tarafa dönmek için dokunun' : 'Fince tarafı gösteriliyor; Türkçe tarafa dönmek için dokunun'}
            className="flex min-h-64 w-full cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-md transition select-none"
          >
            {isFlipped ? (
              <>
                <p className="break-words text-lg font-semibold text-slate-900">{current.turkish}</p>
                {current.grammar_note && <p className="break-words text-sm text-slate-500">{current.grammar_note}</p>}
                <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                  <SentenceSpeakButton text={current.finnish} label="Fince cümleyi dinle" />
                </span>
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
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => void toggleSentenceFavorite(current.id, !current.is_favorite)}
              aria-label={current.is_favorite ? 'Favoriden çıkar' : 'Favorilere ekle'}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${current.is_favorite ? 'bg-rose-50 text-rose-600 hover:bg-rose-100' : 'text-slate-400 hover:bg-slate-100 hover:text-rose-600'}`}
            >
              <Heart className={`h-4.5 w-4.5 ${current.is_favorite ? 'fill-rose-600' : ''}`} aria-hidden="true" />
            </button>
            <FlashcardStatusPicker
              status={current.learning_status}
              disabled={false}
              onSelect={(status) => void updateSentenceStatus(current.id, status)}
            />
            <SentenceSpeakButton text={current.finnish} label="Fince cümleyi dinle" />
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              aria-label="Cümleyi düzenle"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-blue-700"
            >
              <Pencil className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={flipCard}
              aria-label={isFlipped ? 'Fince cümleyi göster' : 'Cümle anlamını göster'}
              aria-pressed={isFlipped}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:bg-slate-100 hover:text-blue-700 ${isFlipped ? 'bg-blue-50 text-blue-700' : 'text-slate-400'}`}
            >
              <FlipHorizontal2 className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </SentenceGameShell>
      {isEditing && <SentenceFormModal sentence={current} onClose={() => setIsEditing(false)} />}
      </>
    );
  }

  // 2. Cümledeki Eksik Kelimeyi Bul (yalnızca geçerli odak ifadeli cümleler kuyruğa alınır).
  if (gameId === 'sentence-fill-blank' && blankQuestion && blankOptions) {
    return (
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          <>
            <SentenceGameBackButton onClick={goPrevious} disabled={index === 0} />
            {selectedOption === null && (
              <SentenceGameSecondaryButton onClick={revealCurrent}>
                <Eye className="h-4 w-4" /> Cevabı göster
              </SentenceGameSecondaryButton>
            )}
          </>
        )}
      >
        <div className="desktop-game-scale flex h-full flex-col items-center justify-start gap-6 overflow-y-auto">
          <SentenceCardImage
            src={current.image_url}
            alt=""
            className="aspect-square w-full max-w-xs rounded-2xl"
          />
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
              {isRevealed ? `Cevap gösterildi: ${blankQuestion.focus}` : wasCorrect ? 'Doğru!' : `Doğru cevap: ${blankQuestion.focus}`}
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
              <SentenceGameBackButton onClick={goPrevious} disabled={index === 0} />
              <div className="flex items-center gap-2">
                {!isRevealed && (
                  <SentenceGameSecondaryButton
                    onClick={() => {
                      if (!current) return;
                      setPlacedTokens(targetTokens);
                      setRemainingTokens([]);
                      setOrderResult(false);
                      setIsRevealed(true);
                      recordAnswer(current.id, false);
                      continueTimerRef.current = setTimeout(goNext, AUTO_CONTINUE_MS);
                    }}
                  >
                    <Eye className="h-4 w-4" /> Cevabı göster
                  </SentenceGameSecondaryButton>
                )}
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
                    if (!current || placedTokens.length !== targetTokens.length || orderResult !== null) return;
                    const correct = placedTokens.every((token, position) => token === targetTokens[position]);
                    setOrderResult(correct);
                    setIsRevealed(false);
                    recordAnswer(current.id, correct);
                    continueTimerRef.current = setTimeout(goNext, AUTO_CONTINUE_MS);
                  }}
                  disabled={placedTokens.length !== targetTokens.length}
                >
                  Kontrol et
                </SentenceGamePrimaryButton>
              </div>
            </>
          ) : (
            <>
              <SentenceGameBackButton onClick={goPrevious} disabled={index === 0} />
              <SentenceGamePrimaryButton onClick={goNext}>
                {index + 1 >= total ? 'Bitir' : 'Devam'}
              </SentenceGamePrimaryButton>
            </>
          )
        )}
      >
        <div className="desktop-game-scale flex h-full flex-col items-center justify-start gap-5 overflow-y-auto">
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
            <div className={`w-full max-w-2xl space-y-2 rounded-2xl border p-4 text-sm font-semibold ${orderResult ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
              <p className="flex items-center gap-1.5">
                {orderResult ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                {isRevealed ? 'Cevap gösterildi' : orderResult ? 'Doğru!' : 'Yanlış — doğru cevap:'}
              </p>
              {!orderResult && <p className="break-words font-bold text-slate-900">{current.finnish}</p>}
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
              <SentenceGameBackButton onClick={goPrevious} disabled={index === 0} />
              <div className="flex items-center gap-2">
                <SentenceGameSecondaryButton
                  onClick={() => {
                    if (!current || typedResult !== null) return;
                    setTyped(current.finnish);
                    setTypedResult(false);
                    setIsRevealed(true);
                    setAnswers([...answersRef.current, { sentenceId: current.id, correct: false }]);
                    continueTimerRef.current = setTimeout(goNext, AUTO_CONTINUE_MS);
                  }}
                >
                  <Eye className="h-4 w-4" /> Cevabı göster
                </SentenceGameSecondaryButton>
                <SentenceGamePrimaryButton
                onClick={() => {
                  if (!current || typedResult !== null || typed.trim() === '') return;
                  const correct = normalizeTyped(typed) === normalizeTyped(current.finnish);
                  setTypedResult(correct);
                  setIsRevealed(false);
                  const nextAnswers = [...answersRef.current, { sentenceId: current.id, correct }];
                  setAnswers(nextAnswers);
                  continueTimerRef.current = setTimeout(goNext, AUTO_CONTINUE_MS);
                }}
                disabled={typed.trim() === ''}
                >
                  Kontrol et
                </SentenceGamePrimaryButton>
              </div>
            </>
          ) : (
            <>
              <SentenceGameBackButton onClick={goPrevious} disabled={index === 0} />
              <SentenceGamePrimaryButton onClick={goNext}>
                {index + 1 >= total ? 'Bitir' : 'Sonraki'}
              </SentenceGamePrimaryButton>
            </>
          )
        )}
      >
        <div className="desktop-game-scale flex h-full flex-col items-center justify-start gap-5 overflow-y-auto">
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
              <SentenceSpeakButton text={current.finnish} label="Fince cümleyi dinle" />
            </div>
          )}
        </div>
      </SentenceGameShell>
    );
  }

  // 10/11. Dinleme çifti oyunları: ayrı oynatıcı bileşeni (kanca kuralları için).
  if (isPairGame) {
    return (
      <SentencePairPlayerGame
        key={gameId}
        gameId={gameId as 'sentence-listen-fi-tr' | 'sentence-listen-tr-fi'}
        title={title}
        queue={playableSentences}
        listening={listening}
        keepAlive={keepAlive}
        onExit={onExit}
        onFinish={handlePairFinish}
      />
    );
  }

  // 2/3/5. Seçmeli sorular.
  if (choiceQuestion) {
    return (
      <SentenceGameShell
        title={title}
        current={index + 1}
        total={total}
        onExit={onExit}
        controls={(
          <>
            <SentenceGameBackButton onClick={goPrevious} disabled={index === 0} />
            {selectedOption === null && (
              <SentenceGameSecondaryButton onClick={revealCurrent}>
                <Eye className="h-4 w-4" /> Cevabı göster
              </SentenceGameSecondaryButton>
            )}
          </>
        )}
      >
        <div className="desktop-game-scale flex h-full flex-col items-center justify-start gap-6 overflow-y-auto">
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
              {isRevealed ? `Cevap gösterildi: ${choiceQuestion.answer}` : wasCorrect ? 'Doğru!' : `Doğru cevap: ${choiceQuestion.answer}`}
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
                    if (!correct) {
                      answerAndAdvance(choiceQuestion.sentence.id, false, AUTO_CONTINUE_MS);
                      return;
                    }
                    // Doğru seçim: cevap kartındaki görsel açılır, Fince cümle
                    // telaffuz edilir; konuşma bitince sonraki cümleye geçilir.
                    recordAnswer(choiceQuestion.sentence.id, true);
                    void (async () => {
                      await speakWithPreferredEngine(choiceQuestion.sentence.finnish, {
                        language: 'fi',
                        rate: listening.rate,
                        voiceURI: listening.fiVoiceURI,
                      });
                      goNext();
                    })();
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
          {selectedOption !== null && wasCorrect && (
            <SentenceCardImage
              src={choiceQuestion.sentence.image_url}
              alt=""
              className="aspect-square w-full max-w-xs rounded-2xl"
            />
          )}
        </div>
      </SentenceGameShell>
    );
  }

  return null;
}

// Dinleme çifti oyunları (Fince-Türkçe / Türkçe-Fince): kelime ListeningPlayer
// tasarımında, tüm seslendirme ayarlarını uygulayan tek oynatıcı.
function SentencePairPlayerGame({
  gameId,
  title,
  queue,
  listening,
  keepAlive,
  onExit,
  onFinish,
}: {
  gameId: 'sentence-listen-fi-tr' | 'sentence-listen-tr-fi';
  title: string;
  queue: Sentence[];
  listening: SentenceListeningSettings;
  keepAlive: () => void;
  onExit: () => void;
  onFinish: () => void;
}) {
  const { index, isPlaying, play, pause, replay, goTo, lastIndex } = useSentenceListeningPlayer(queue, gameId, listening, onFinish);
  const sentence = queue[index];
  const [autoPlayed, setAutoPlayed] = useState(false);

  // Otomatik oynatma açıksa ilk cümle kendiliğinden başlar (yalnız mount'ta).
  useEffect(() => {
    if (!listening.autoplay || autoPlayed) return;
    setAutoPlayed(true);
    keepAlive();
    play();
  }, [autoPlayed, listening.autoplay, keepAlive, play]);

  const startPlayback = useCallback(() => {
    keepAlive();
    play();
  }, [keepAlive, play]);

  // Mevcut cümleyi baştan okur: zaten çalıyorken play() yeni sesi başlatmadığı
  // için replay efekti tetiklenir; önceki ses efekt temizleyicide iptal edilir.
  const replayCurrent = useCallback(() => {
    keepAlive();
    replay();
  }, [keepAlive, replay]);

  const handleToggle = useCallback(() => {
    if (isPlaying) pause();
    else startPlayback();
  }, [isPlaying, pause, startPlayback]);

  useMediaSession({
    title: sentence?.finnish ?? '',
    artist: sentence?.turkish ?? '',
    artworkUrl: sentence?.image_url ?? null,
    isPlaying,
    onPlay: startPlayback,
    onPause: pause,
    onNext: () => goTo(index + 1),
    onPrevious: () => goTo(index - 1),
  });

  if (!sentence) return null;

  return (
    <SentenceGameShell
      title={title}
      current={index + 1}
      total={queue.length}
      onExit={onExit}
      controls={(
        <>
          <SentenceGameBackButton onClick={() => goTo(index - 1)} disabled={index === 0} />
          <div className="flex items-center gap-2">
            <SentenceGameSecondaryButton onClick={replayCurrent}>
              <Volume2 className="h-4 w-4" /> Tekrar dinle
            </SentenceGameSecondaryButton>
            <SentenceGamePrimaryButton
              onClick={() => {
                if (index >= lastIndex) onFinish();
                else goTo(index + 1);
              }}
            >
              {index >= lastIndex ? 'Bitir' : 'Sonraki'}
            </SentenceGamePrimaryButton>
          </div>
        </>
      )}
    >
      <div className="desktop-game-scale flex h-full flex-col items-center justify-start gap-6 overflow-y-auto">
        <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="break-words text-lg font-semibold leading-relaxed text-slate-900">
            {gameId === 'sentence-listen-fi-tr' ? sentence.finnish : sentence.turkish}
          </p>
          <p className="mt-3 break-words text-base leading-relaxed text-slate-600">
            {gameId === 'sentence-listen-fi-tr' ? sentence.turkish : sentence.finnish}
          </p>
        </div>
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            aria-label="Önceki cümle"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
          >
            <SkipBack className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleToggle}
            aria-label={isPlaying ? 'Duraklat' : 'Oynat'}
            className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-blue-700 text-white shadow-lg shadow-blue-200 transition hover:bg-blue-800"
          >
            {isPlaying ? <Pause className="h-7 w-7" /> : <Play className="ml-1 h-7 w-7" />}
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={index >= lastIndex}
            aria-label="Sonraki cümle"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => goTo(0)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-slate-900"
          >
            <RotateCcw className="h-4 w-4" /> Listenin başına dön
          </button>
          <button
            type="button"
            onClick={replayCurrent}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-slate-900"
          >
            <Volume2 className="h-4 w-4" /> Cümleyi tekrar oku
          </button>
        </div>
        <p className="text-xs font-semibold text-slate-500">
          {index + 1} / {queue.length} cümle · {isPlaying ? 'çalıyor' : 'duraklatıldı'}
        </p>
      </div>
    </SentenceGameShell>
  );
}
