import type { GameId, QuizGameId } from '@/lib/games/types';
import type { GameProgressMap, LearningStatus, Word } from '@/lib/vocabulary';

export const LEARNING_GAME_IDS: GameId[] = [
  'flashcards', 'choose-word', 'find-image', 'turkish-find-image', 'read-choose', 'listen-choose',
  'matching', 'image-matching', 'type-word', 'image-type', 'listen-fi-tr', 'listen-tr-fi',
];

export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60, 120, 240, 365];
export const REVIEW_CORRECT_GAMES_THRESHOLD = 2;

export interface WordProgressPatch {
  correct_count: number;
  wrong_count: number;
  last_studied_at: string;
  learned_at: string | null;
  review_count: number;
  learning_status: LearningStatus;
  completed_game_types: string[];
  game_progress: GameProgressMap;
}

function setGameProgress(word: Word, gameId: GameId, mastered: boolean): GameProgressMap {
  return {
    ...word.game_progress,
    [gameId]: { attempted: true, mastered, wrong: !mastered },
  };
}

export function isGameMastered(word: Word, gameId: GameId): boolean {
  return word.game_progress?.[gameId]?.mastered === true;
}

export function isGameWrong(word: Word, gameId: GameId): boolean {
  const progress = word.game_progress?.[gameId];
  return progress?.attempted === true && (progress.wrong === true || progress.mastered === false);
}

export function getMasteredGameCount(word: Word): number {
  return LEARNING_GAME_IDS.filter((gameId) => isGameMastered(word, gameId)).length;
}

function isFullyMastered(progress: GameProgressMap): boolean {
  return LEARNING_GAME_IDS.every((gameId) => progress[gameId]?.mastered === true);
}

function buildFullyMasteredProgress(existing: GameProgressMap): GameProgressMap {
  const next: GameProgressMap = { ...existing };
  for (const gameId of LEARNING_GAME_IDS) {
    next[gameId] = { attempted: true, mastered: true, wrong: false };
  }
  return next;
}

function countMasteredGames(progress: GameProgressMap): number {
  return LEARNING_GAME_IDS.filter((gameId) => progress[gameId]?.mastered === true).length;
}

// Oyun cevapları öğrenme durumunu yalnızca yükseltebilir: tüm oyunlar tamamlanınca
// veya "tekrar edilmeli" kelime eşik sayıda oyunu doğru bitirince kelime öğrenilir.
// Yanlış cevap durumu düşürmez; yalnızca ilgili oyunun kaydını bozar.
function resolveLearned(word: Word, progress: GameProgressMap): boolean {
  if (word.learning_status === 'learned') return false;
  if (isFullyMastered(progress)) return true;
  if (word.learning_status === 'review' && countMasteredGames(progress) >= REVIEW_CORRECT_GAMES_THRESHOLD) return true;
  return false;
}

function buildPatch(
  word: Word,
  gameId: GameId,
  gameProgress: GameProgressMap,
  correct: boolean,
  nowIso: string,
): WordProgressPatch {
  const becameLearned = resolveLearned(word, gameProgress);
  const finalProgress = becameLearned && !isFullyMastered(gameProgress)
    ? buildFullyMasteredProgress(gameProgress)
    : gameProgress;
  return {
    correct_count: correct ? word.correct_count + 1 : word.correct_count,
    wrong_count: correct ? word.wrong_count : word.wrong_count + 1,
    last_studied_at: nowIso,
    learned_at: becameLearned ? (word.learned_at ?? nowIso) : word.learned_at,
    review_count: becameLearned && word.learning_status === 'review' ? word.review_count + 1 : word.review_count,
    learning_status: becameLearned ? 'learned' : word.learning_status,
    completed_game_types: LEARNING_GAME_IDS.filter((id) => finalProgress[id]?.mastered === true),
    game_progress: finalProgress,
  };
}

export function getProgressPatch(word: Word, gameId: QuizGameId, correct: boolean, nowIso: string): WordProgressPatch {
  return buildPatch(word, gameId, setGameProgress(word, gameId, correct), correct, nowIso);
}

export function getGameCompletionPatch(word: Word, gameId: GameId, nowIso: string): WordProgressPatch {
  const patch = buildPatch(word, gameId, setGameProgress(word, gameId, true), true, nowIso);
  return { ...patch, wrong_count: word.wrong_count };
}
