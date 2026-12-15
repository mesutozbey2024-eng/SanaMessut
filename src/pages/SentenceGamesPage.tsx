import { useCallback, useMemo, useState } from 'react';
import { Check, ChevronDown, Heart, SlidersHorizontal, XCircle } from 'lucide-react';
import SentenceGameSession from '@/components/games/sentences/SentenceGameSession';
import SentenceGameFilterFields from '@/components/games/sentences/SentenceGameFilterFields';
import SentenceListeningSettingsPanel from '@/components/games/sentences/SentenceListeningSettingsPanel';
import LearningBattery from '@/components/LearningBattery';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useSentenceGameSettings } from '@/hooks/useSentenceGameSettings';
import { useStoredState } from '@/hooks/useStoredState';
import { DEFAULT_SENTENCE_LISTENING_SETTINGS, type SentenceListeningSettings } from '@/lib/sentenceListening';
import { useSentences } from '@/contexts/SentenceContext';
import { useAppHeader } from '@/contexts/AppHeaderContext';
import {
  SENTENCE_GAME_DEFINITIONS,
  getNextSentenceGameDefinition,
} from '@/lib/games/sentenceGameDefinitions';
import { isSentenceGameWrong, getSentenceProgress, getSentenceGameProgress, SENTENCE_LEARNING_STATUS_OPTIONS } from '@/lib/sentences';
import { getPlayableSentencePool } from '@/lib/games/sentencePool';
import type { SentenceGameId } from '@/lib/sentences';
import type { Sentence } from '@/lib/sentences';

interface ActiveGame {
  gameId: SentenceGameId;
  sentences: Sentence[];
  attempt: number;
}

const MIN_MATCHING_POOL = 2;
const MIN_ORDER_POOL = 1;

// Oyunun gerçek oynanabilir havuzu, oturumla AYNI kuraldan (getPlayableSentencePool)
// hesaplanır; kayıt sayısı tek başına yeterli değildir, metinler gerçekten farklı olmalıdır.
function getSetupIssues(
  gameId: SentenceGameId,
  pool: Sentence[],
): string[] {
  const playable = getPlayableSentencePool(gameId, pool);
  if (playable.length > 0) return [];

  const issues: string[] = [];
  if (gameId === 'sentence-matching') {
    issues.push(pool.length < MIN_MATCHING_POOL
      ? 'Eşleştirme için en az 2 cümle gerekli.'
      : 'Eşleştirme için geçerli cümle çifti bulunamadı.');
    return issues;
  }
  if (gameId === 'sentence-choose-fi' || gameId === 'sentence-choose-tr' || gameId === 'sentence-listen-choose-tr') {
    issues.push(
      pool.length < 4
        ? 'Bu oyun için en az 4 cümle gerekli (doğru cevap + 3 farklı yanlış).'
        : 'Bu oyun başlatılamadı: doğru cevap ve üç farklı yanlış cevap üretilemedi. Seçenek metinleri birbirinden farklı olmalıdır; aynı çeviriye sahip cümleler seçenek sayılmaz. Cümleleri düzenleyerek çevirileri çeşitlendirebilirsiniz.',
    );
    return issues;
  }
  if (gameId === 'sentence-fill-blank') {
    issues.push(
      pool.some((sentence) => sentence.focus_expression?.trim())
        ? 'Bu oyun başlatılamadı: geçerli odak ifadeler bulunamadı. Odak ifade Fince cümlede yalnızca bir kez geçmeli ve dört farklı odak ifadesi gereklidir. Cümleleri düzenleyerek odak ifadeleri ekleyebilirsiniz.'
        : 'Bu oyun için en az bir cümlede odak ifade tanımlı olmalı.',
    );
    return issues;
  }
  if ((gameId === 'sentence-order-words' || gameId === 'sentence-listen-order-words') && pool.length < MIN_ORDER_POOL) {
    issues.push('Bu oyun için en az 1 cümle gerekli.');
  }
  return issues;
}

function getNextGameId(currentId: SentenceGameId): SentenceGameId | null {
  return getNextSentenceGameDefinition(currentId)?.id ?? null;
}

export default function SentenceGamesPage() {
  const { sentences, sentenceLists } = useSentences();
  const { config, updateConfig } = useSentenceGameSettings();
  const [showFilterSettings, setShowFilterSettings] = useState(false);
  const [showListeningSettings, setShowListeningSettings] = useState(false);
  const [activeGame, setActiveGame] = useState<ActiveGame | null>(null);
  const [sentenceListeningSettings, setSentenceListeningSettings] = useStoredState<SentenceListeningSettings>(
    'sanamessut.sentenceListeningSettings',
    DEFAULT_SENTENCE_LISTENING_SETTINGS,
  );

  useBackLayer(showFilterSettings || showListeningSettings, () => {
    setShowFilterSettings(false);
    setShowListeningSettings(false);
  });

  const exitToList = useCallback(() => setActiveGame(null), []);

  const activeDefinition = activeGame
    ? SENTENCE_GAME_DEFINITIONS.find((item) => item.id === activeGame.gameId)
    : undefined;

  useAppHeader(activeGame ? {
    title: activeDefinition?.title ?? 'Oyun',
    onBack: exitToList,
    hideChrome: true,
  } : null);

  const gameSentences = useMemo(() => {
    let pool = sentences;
    if (config.listIds.length > 0) {
      pool = pool.filter((sentence) => sentence.list_id !== null && config.listIds.includes(sentence.list_id));
    }
    if (config.statuses.length > 0) {
      pool = pool.filter((sentence) => config.statuses.includes(sentence.learning_status));
    }
    if (config.favoritesOnly) {
      pool = pool.filter((sentence) => sentence.is_favorite);
    }
    if (config.wrongOnly) {
      pool = pool.filter((sentence) => SENTENCE_GAME_DEFINITIONS.some((def) => isSentenceGameWrong(sentence, def.id)));
    }
    if (config.order === 'alphabetical') {
      pool = [...pool].sort((a, b) => a.finnish.localeCompare(b.finnish, 'fi-FI'));
    } else if (config.order === 'turkish') {
      pool = [...pool].sort((a, b) => a.turkish.localeCompare(b.turkish, 'tr-TR'));
    } else if (config.order === 'added') {
      pool = [...pool].sort((a, b) => a.created_at.localeCompare(b.created_at));
    }
    return pool;
  }, [sentences, config]);

  const poolByGame = useMemo(() => {
    const map = new Map<SentenceGameId, Sentence[]>();
    for (const def of SENTENCE_GAME_DEFINITIONS) {
      map.set(def.id, gameSentences);
    }
    return map;
  }, [gameSentences]);

  const launchGame = (gameId: SentenceGameId) => {
    if (getSetupIssues(gameId, gameSentences).length > 0) return;
    const playable = getPlayableSentencePool(gameId, gameSentences);
    // Sıralama ayarı oynanabilir havuza uygulanır; yalnız 'rastgele' yeniden karıştırır.
    const selected = config.order === 'random' ? shufflePool(playable) : playable;
    if (selected.length === 0) return;
    setActiveGame({ gameId, sentences: selected, attempt: 0 });
  };

  const startNextGame = (currentId: SentenceGameId) => {
    const next = getNextGameId(currentId);
    if (!next) return;
    launchGame(next);
  };

  const retryWrong = (ids: string[]) => {
    setActiveGame((previous) => previous && {
      gameId: previous.gameId,
      sentences: gameSentences.filter((sentence) => ids.includes(sentence.id)),
      attempt: previous.attempt + 1,
    });
  };

  if (activeGame) {
    const title = activeDefinition?.title ?? '';
    const hasNextGame = getNextGameId(activeGame.gameId) !== null;
    const sessionKey = `${activeGame.gameId}-${activeGame.attempt}`;
    return (
      <div className="fixed inset-0 z-40 h-[100dvh] w-full overflow-hidden overscroll-none">
        <SentenceGameSession
          key={sessionKey}
          gameId={activeGame.gameId}
          title={title}
          sentences={activeGame.sentences}
          listeningSettings={sentenceListeningSettings}
          onExit={exitToList}
          onRetryWrong={retryWrong}
          onNext={hasNextGame ? () => startNextGame(activeGame.gameId) : undefined}
        />
      </div>
    );
  }

  const selectedLists = config.listIds.length === 0
    ? [{ id: '__all_sentences__', name: 'Tüm cümleler' }]
    : config.listIds.map((id) => {
        const list = sentenceLists.find((item) => item.id === id);
        return { id, name: list?.name ?? 'Bilinmeyen liste' };
      });

  const toggleFavoritesOnly = () => updateConfig({ ...config, favoritesOnly: !config.favoritesOnly });
  const toggleWrongOnly = () => updateConfig({ ...config, wrongOnly: !config.wrongOnly });

  const selectedStatusLabels = config.statuses
    .map((status) => SENTENCE_LEARNING_STATUS_OPTIONS.find((option) => option.value === status)?.label)
    .filter((label): label is string => Boolean(label));

  return (
    <div className="space-y-4">
      {sentences.length === 0 && (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Oynamak için cümleler gerekli. Cümleler sekmesinden liste seçip cümle ekleyin.
        </p>
      )}

      <button
        type="button"
        onClick={() => setShowListeningSettings((open) => !open)}
        aria-expanded={showListeningSettings}
        aria-label="Cümle dinleme ayarlarını aç"
        className="relative inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-2 text-center text-blue-900 shadow-sm transition hover:bg-blue-100"
      >
        <SlidersHorizontal className="absolute left-4 h-5 w-5 text-blue-700" />
        <span className="text-sm font-bold">Cümle Dinleme Ayarları</span>
        <ChevronDown className={`h-5 w-5 transition ${showListeningSettings ? 'rotate-180' : ''}`} />
      </button>

      {showListeningSettings && (
        <SentenceListeningSettingsPanel
          settings={sentenceListeningSettings}
          onChange={setSentenceListeningSettings}
        />
      )}

      <button
        type="button"
        onClick={() => setShowFilterSettings((open) => !open)}
        aria-expanded={showFilterSettings}
        className="relative inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-2 text-center text-blue-900 shadow-sm transition hover:bg-blue-100"
      >
        <SlidersHorizontal className="absolute left-4 h-5 w-5 text-blue-700" />
        <span className="text-sm font-bold">Cümle Oyun Ayarları</span>
        <ChevronDown className={`h-5 w-5 transition ${showFilterSettings ? 'rotate-180' : ''}`} />
      </button>

      {selectedLists.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-center shadow-sm">
          <button
            type="button"
            onClick={() => setShowFilterSettings((open) => !open)}
            aria-expanded={showFilterSettings}
            className="w-full space-y-1 text-center"
          >
            {selectedLists.map((list) => {
              const listSentences = list.id === '__all_sentences__'
                ? sentences
                : sentences.filter((sentence) => sentence.list_id === list.id);
              return (
                <div key={list.id}>
                  <p className="truncate text-center text-lg font-extrabold text-slate-900">{list.name}</p>
                  <LearningBattery
                    progress={getSentenceProgress(listSentences)}
                    label={`${list.name} ilerlemesi`}
                  />
                </div>
              );
            })}
            <ChevronDown className={`mx-auto h-5 w-5 text-slate-500 transition ${showFilterSettings ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={toggleFavoritesOnly}
              aria-pressed={config.favoritesOnly}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                config.favoritesOnly
                  ? 'border-rose-500 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${config.favoritesOnly ? 'fill-rose-500 text-rose-600' : 'text-slate-400'}`} />
              Sadece favoriler
            </button>
            <button
              type="button"
              onClick={toggleWrongOnly}
              aria-pressed={config.wrongOnly}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                config.wrongOnly
                  ? 'border-amber-500 bg-amber-50 text-amber-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <XCircle className={`h-3.5 w-3.5 ${config.wrongOnly ? 'text-amber-600' : 'text-slate-400'}`} />
              Sadece yanlışlar
            </button>
          </div>
          {showFilterSettings && (
            <div className="space-y-4 border-t border-slate-100 pt-4 text-left">
              <SentenceGameFilterFields
                config={config}
                onChange={updateConfig}
                sentenceLists={sentenceLists}
                sentences={sentences}
              />
              {selectedStatusLabels.length > 0 && (
                <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                  Öğrenme durumu:
                  {selectedStatusLabels.map((label) => (
                    <span key={label} className="inline-flex items-center gap-1 rounded-full border border-blue-600 bg-blue-50 px-2.5 py-1 text-blue-950">
                      <Check className="h-3 w-3 text-blue-700" aria-hidden="true" />
                      {label}
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <ul className="grid grid-cols-2 gap-2 sm:gap-4">
        {SENTENCE_GAME_DEFINITIONS.map((game) => {
          const Icon = game.icon;
          const pool = poolByGame.get(game.id) ?? [];
          const issues = getSetupIssues(game.id, pool);
          const canPlay = pool.length > 0 && issues.length === 0;
          return (
            <li key={game.id}>
              <button
                type="button"
                onClick={() => (canPlay ? launchGame(game.id) : setShowFilterSettings(true))}
                className="group flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-sm transition hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-100 sm:rounded-3xl sm:p-6"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 transition group-hover:bg-blue-700 group-hover:text-white">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="block text-base font-bold leading-tight text-slate-900 sm:text-lg">
                  {game.title}
                </span>
                <span className="w-full">
                  <LearningBattery progress={getSentenceGameProgress(pool, game.id)} label={`${game.title} ilerlemesi`} showCompletionCount />
                </span>
                {canPlay ? (
                  <span className="text-sm font-semibold text-blue-700">Oyna</span>
                ) : (
                  <span className="text-sm font-semibold text-slate-400">Ayar gerekli</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function shufflePool(pool: Sentence[]): Sentence[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
