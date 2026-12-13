import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Heart, SlidersHorizontal, XCircle } from 'lucide-react';
import FlashcardGame from '@/components/games/FlashcardGame';
import GameFilterFields from '@/components/games/GameFilterFields';
import GameSession from '@/components/games/GameSession';
import ListeningGame from '@/components/games/ListeningGame';
import ListeningSettingsPanel from '@/components/listening/ListeningSettingsPanel';
import LearningBattery from '@/components/LearningBattery';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useGameSettings } from '@/hooks/useGameSettings';
import { useStoredState } from '@/hooks/useStoredState';
import { useLibrary } from '@/contexts/LibraryContext';
import { useAppHeader } from '@/contexts/AppHeaderContext';
import {
  getCandidateWords,
  getSetupIssues,
  selectGameWords,
  type GameSetupConfig,
} from '@/lib/games/gameConfig';
import { GAME_DEFINITIONS, getNextGameDefinition } from '@/lib/games/gameDefinitions';
import SentenceGamesPage from '@/pages/SentenceGamesPage';
import {
  DEFAULT_LISTENING_SETTINGS,
  type ListeningOrder,
  type ListeningSettings,
} from '@/lib/listening';
import { getGameProgress, getLearningProgress } from '@/lib/learningProgress';
import { isGameWrong } from '@/lib/games/wordProgress';
import { FAVORITES_OPTION_ID, matchesSelectionFilters } from '@/lib/wordFilters';
import type { GameId, QuizGameId } from '@/lib/games/types';
import type { Word } from '@/lib/vocabulary';

function isQuizGame(gameId: GameId): gameId is QuizGameId {
  return gameId !== 'flashcards' && gameId !== 'listen-fi-tr' && gameId !== 'listen-tr-fi';
}

function isListeningGame(gameId: GameId): boolean {
  return gameId === 'listen-fi-tr' || gameId === 'listen-tr-fi';
}

type FinnishListeningOrder = Extract<ListeningOrder, 'fi_tr' | 'fi_only'>;
type TurkishListeningOrder = Extract<ListeningOrder, 'tr_fi' | 'tr_only'>;

interface ListeningModes {
  fiTrOrder: FinnishListeningOrder;
  trFiOrder: TurkishListeningOrder;
}

interface ActiveGame {
  gameId: GameId;
  words: Word[];
  questionLibrary: Word[];
  attempt: number;
}

export default function GamesPage() {
  const { words, categories } = useLibrary();
  const [section, setSection] = useState<'words' | 'sentences'>('words');
  const gameConfig = useGameSettings();
  const [showFilterSettings, setShowFilterSettings] = useState(false);
  const [showListeningSettings, setShowListeningSettings] = useState(false);
  const [activeGame, setActiveGame] = useState<ActiveGame | null>(null);
  const [listeningSettings, setListeningSettings] = useStoredState<ListeningSettings>(
    'sanasto.listeningSettings',
    DEFAULT_LISTENING_SETTINGS,
  );
  const [listeningModes, setListeningModes] = useStoredState<ListeningModes>(
    'sanasto.listeningModes',
    { fiTrOrder: 'fi_tr', trFiOrder: 'tr_fi' },
  );
  // Geri tuşu için: açık paneller en üstteki katman olarak kapanır.
  const openGamePanels = showFilterSettings || showListeningSettings;
  useBackLayer(openGamePanels, () => {
    setShowFilterSettings(false);
    setShowListeningSettings(false);
  });

  const settingsRef = useRef<HTMLDivElement>(null);
  useDismissOnOutside(settingsRef, openGamePanels, () => {
    setShowFilterSettings(false);
    setShowListeningSettings(false);
  });

  const categoryConfig: GameSetupConfig = gameConfig.config;

  const gameWords = useMemo(
    () => words.filter((word) => matchesSelectionFilters(word, categoryConfig)),
    [words, categoryConfig],
  );

  const poolByGame = useMemo(() => {
    const map = new Map<GameId, Word[]>();
    for (const def of GAME_DEFINITIONS) {
      map.set(def.id, getCandidateWords(gameWords, categoryConfig, def.requiresImage));
    }
    return map;
  }, [gameWords, categoryConfig]);

  const updateCategoryConfig = (next: GameSetupConfig) => {
    gameConfig.updateConfig(next);
  };

  const launchGame = (gameId: GameId) => {
    const def = GAME_DEFINITIONS.find((item) => item.id === gameId)!;
    const selectedWords = selectGameWords(gameWords, categoryConfig, def.requiresImage);
    const pool = poolByGame.get(gameId) ?? [];
    const wrongWords = selectedWords.filter((word) => isGameWrong(word, gameId));
    const gameWordList = wrongWords.length > 0 ? wrongWords : selectedWords;
    if (gameWordList.length === 0 || getSetupIssues(def, pool, gameWords, categoryConfig).length > 0) {
      return;
    }
    setActiveGame({ gameId, words: gameWordList, questionLibrary: gameWords, attempt: 0 });
  };

  const startNextGame = (currentId: GameId) => {
    const next = getNextGameDefinition(currentId);
    if (!next) return;
    launchGame(next.id);
  };

  const exitToList = useCallback(() => {
    setActiveGame(null);
  }, []);

  const retryWrong = (wordIds: string[]) => {
    setActiveGame((previous) =>
      previous && isQuizGame(previous.gameId)
        ? {
            gameId: previous.gameId,
            words: gameWords.filter((word) => wordIds.includes(word.id)),
            questionLibrary: previous.questionLibrary,
            attempt: previous.attempt + 1,
          }
        : previous,
    );
  };

  useAppHeader(activeGame ? {
    title: GAME_DEFINITIONS.find((item) => item.id === activeGame.gameId)?.title ?? 'Oyun',
    onBack: exitToList,
    hideChrome: true,
  } : null);

  if (activeGame) {
    const title = GAME_DEFINITIONS.find((item) => item.id === activeGame.gameId)?.title ?? '';
    const hasNextGame = getNextGameDefinition(activeGame.gameId) !== undefined;
    const sessionKey = `${activeGame.gameId}-${activeGame.attempt}`;
    const onNext = hasNextGame ? () => startNextGame(activeGame.gameId) : undefined;
    return (
      <div className="fixed inset-0 z-40 h-[100dvh] w-full overflow-hidden overscroll-none">
        {isListeningGame(activeGame.gameId) ? (
          <ListeningGame
            key={sessionKey}
            order={activeGame.gameId === 'listen-fi-tr' ? listeningModes.fiTrOrder : listeningModes.trFiOrder}
            words={activeGame.words}
            config={categoryConfig}
            settings={listeningSettings}
            title={title}
            onExit={exitToList}
            onNext={onNext}
          />
        ) : isQuizGame(activeGame.gameId) ? (
          <GameSession
            key={sessionKey}
            gameId={activeGame.gameId}
            words={activeGame.words}
            questionLibrary={activeGame.questionLibrary}
            onExit={exitToList}
            onRetryWrong={retryWrong}
            onNext={onNext}
          />
        ) : (
          <FlashcardGame
            key={sessionKey}
            title={title}
            words={activeGame.words}
            onExit={exitToList}
            onNext={onNext}
          />
        )}
      </div>
    );
  }

  const selectedLists = categoryConfig.categoryIds.length === 0
    ? [{ id: '__all_words__', name: 'Tüm kelimeler', words }]
    : categoryConfig.categoryIds.map((id) => {
        if (id === FAVORITES_OPTION_ID) {
          const favWords = words.filter((word) => word.is_favorite);
          return { id, name: 'Favoriler', words: favWords };
        }
        const category = categories.find((category) => category.id === id);
        const listWords = words.filter((word) => word.category_id === id);
        return { id, name: category?.name ?? 'Bilinmeyen liste', words: listWords };
      });

  const favoritesActive = categoryConfig.favoritesOnly;
  const wrongOnlyActive = categoryConfig.wrongOnly;

  const toggleFavoritesOnly = () => {
    updateCategoryConfig({ ...categoryConfig, favoritesOnly: !categoryConfig.favoritesOnly });
  };

  const toggleWrongOnly = () => {
    updateCategoryConfig({ ...categoryConfig, wrongOnly: !categoryConfig.wrongOnly });
  };

  if (section === 'sentences' && !activeGame) {
    return (
      <div className="space-y-4">
        <GameSectionSwitcher section={section} onChange={setSection} />
        <SentenceGamesPage />
      </div>
    );
  }

  return (
    <div ref={settingsRef} className="space-y-4">
      <GameSectionSwitcher section={section} onChange={setSection} />
      {gameWords.length === 0 && (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Oynamak için kelimeler gerekli. Listeler ve Kelimeler sekmesinden liste seçip kelime ekleyin.
        </p>
      )}

      <button
        type="button"
        onClick={() => setShowListeningSettings((open) => !open)}
        aria-expanded={showListeningSettings}
        aria-label="Dinleme ayarlarını aç"
        className="relative inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-2 text-center text-blue-900 shadow-sm transition hover:bg-blue-100"
      >
        <SlidersHorizontal className="absolute left-4 h-5 w-5 text-blue-700" />
        <span className="text-sm font-bold">Dinleme Ayarları</span>
        <ChevronDown className={`h-5 w-5 transition ${showListeningSettings ? 'rotate-180' : ''}`} />
      </button>

      {showListeningSettings && (
        <ListeningSettingsPanel
          settings={listeningSettings}
          onChange={setListeningSettings}
          fiTrOrder={listeningModes.fiTrOrder}
          trFiOrder={listeningModes.trFiOrder}
          onFiTrOrderChange={(fiTrOrder) => setListeningModes((current) => ({ ...current, fiTrOrder }))}
          onTrFiOrderChange={(trFiOrder) => setListeningModes((current) => ({ ...current, trFiOrder }))}
          hideHeader
        />
      )}

      {selectedLists.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-center shadow-sm">
          <button
            type="button"
            onClick={() => setShowFilterSettings((open) => !open)}
            aria-expanded={showFilterSettings}
            className="w-full space-y-1 text-center"
          >
            {selectedLists.map((list) => (
              <div key={list.id}>
                <p className="truncate text-center text-lg font-extrabold text-slate-900">{list.name}</p>
                <LearningBattery progress={getLearningProgress(list.words)} label={`${list.name} ilerlemesi`} />
              </div>
            ))}
            <ChevronDown className={`mx-auto h-5 w-5 text-slate-500 transition ${showFilterSettings ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={toggleFavoritesOnly}
              aria-pressed={favoritesActive}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                favoritesActive
                  ? 'border-rose-500 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${favoritesActive ? 'fill-rose-500 text-rose-600' : 'text-slate-400'}`} />
              Sadece favoriler
            </button>
            <button
              type="button"
              onClick={toggleWrongOnly}
              aria-pressed={wrongOnlyActive}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                wrongOnlyActive
                  ? 'border-amber-500 bg-amber-50 text-amber-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <XCircle className={`h-3.5 w-3.5 ${wrongOnlyActive ? 'text-amber-600' : 'text-slate-400'}`} />
              Sadece yanlışlar
            </button>
          </div>
          {showFilterSettings && (
            <div className="space-y-4 border-t border-slate-100 pt-4 text-left">
              <GameFilterFields
                config={categoryConfig}
                onChange={updateCategoryConfig}
                categories={categories}
                words={words}
              />
              {gameConfig.saveError && (
                <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Ayarlar kaydedilemedi: {gameConfig.saveError}</p>
              )}
            </div>
          )}
        </div>
      )}

      <ul className="grid grid-cols-2 gap-2 sm:gap-4">
        {GAME_DEFINITIONS.map((game) => {
          const Icon = game.icon;
          const pool = poolByGame.get(game.id) ?? [];
          const issues = getSetupIssues(game, pool, gameWords, categoryConfig);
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
                <span className="w-full pt-1">
                  <LearningBattery progress={getGameProgress(pool, game.id)} label={`${game.title} ilerlemesi`} showCompletionCount />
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

function GameSectionSwitcher({ section, onChange }: { section: 'words' | 'sentences'; onChange: (next: 'words' | 'sentences') => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
      <button
        type="button"
        onClick={() => onChange('words')}
        aria-pressed={section === 'words'}
        className={`rounded-xl px-4 py-2 text-sm font-bold transition ${section === 'words' ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-600 hover:bg-white/60'}`}
      >
        Kelime Oyunları
      </button>
      <button
        type="button"
        onClick={() => onChange('sentences')}
        aria-pressed={section === 'sentences'}
        className={`rounded-xl px-4 py-2 text-sm font-bold transition ${section === 'sentences' ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-600 hover:bg-white/60'}`}
      >
        Cümle Oyunları
      </button>
    </div>
  );
}
