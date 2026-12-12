import { LEARNING_GAME_IDS } from '@/lib/games/wordProgress';
import type { GameId } from '@/lib/games/types';
import { ALL_WORDS_OPTION_ID, FOLDER_PREFIX } from '@/lib/wordFilters';
import type { Category, Folder, Word } from '@/lib/vocabulary';

export interface LearningProgress {
  learned: number;
  review: number;
  wrong: number;
  total: number;
}

export interface CategoryOption {
  value: string;
  label: string;
  progress: LearningProgress;
}

export const FAVORITES_OPTION_ID = '__favorites__';

function getProgressState(word: Word, gameId: GameId): 'learned' | 'review' | 'wrong' | 'not_studied' {
  const entry = word.game_progress?.[gameId];
  if (entry?.attempted && (entry.wrong === true || entry.mastered === false)) return 'wrong';
  if (word.learning_status === 'review') return 'review';
  if (word.learning_status === 'learned' || entry?.mastered === true) return 'learned';
  return 'not_studied';
}

function getProgress(words: Word[], gameId?: GameId): LearningProgress {
  const gameIds = gameId ? [gameId] : LEARNING_GAME_IDS;
  let learned = 0;
  let review = 0;
  let wrong = 0;
  for (const word of words) {
    for (const currentGameId of gameIds) {
      const state = getProgressState(word, currentGameId);
      if (state === 'learned') learned += 1;
      if (state === 'review') review += 1;
      if (state === 'wrong') wrong += 1;
    }
  }
  return { learned, review, wrong, total: words.length * gameIds.length };
}

export function getLearningProgress(words: Word[]): LearningProgress {
  const progress = getProgress(words);
  const divisor = LEARNING_GAME_IDS.length;
  return {
    learned: progress.learned / divisor,
    review: progress.review / divisor,
    wrong: progress.wrong / divisor,
    total: words.length,
  };
}

export function getGameProgress(words: Word[], gameId: GameId): LearningProgress {
  return getProgress(words, gameId);
}

function matchesCategoryFilter(word: Pick<Word, 'category_id' | 'is_favorite'>, categoryIds: string[]): boolean {
  if (categoryIds.length === 0 || categoryIds.includes(ALL_WORDS_OPTION_ID)) return true;
  return categoryIds.some((id) => id === FAVORITES_OPTION_ID ? word.is_favorite : word.category_id === id);
}

export function getSelectionProgress(words: Word[], categoryIds: string[]): LearningProgress {
  return getLearningProgress(categoryIds.length === 0 ? words : words.filter((word) => matchesCategoryFilter(word, categoryIds)));
}

export function getCategoryOptions(
  categories: Category[],
  words: Word[],
  excludeFavorites = false,
  folders: Folder[] = [],
): CategoryOption[] {
  const wordsByCategory = new Map<string, Word[]>();
  for (const word of words) {
    if (!word.category_id) continue;
    const list = wordsByCategory.get(word.category_id) ?? [];
    list.push(word);
    wordsByCategory.set(word.category_id, list);
  }
  // Klasör seçeneği, kendi altındaki tüm listelerin (alt klasörler dahil) kelimelerini kapsar.
  const descendantListsOf = (folderId: string): string[] => {
    const childFolders = folders.filter((folder) => folder.parent_id === folderId);
    const result = childFolders.flatMap((child) => descendantListsOf(child.id));
    result.push(...categories.filter((category) => category.folder_id === folderId).map((category) => category.id));
    return result;
  };
  const entries: { id: string; label: string; isFolder: boolean; position: number }[] = [
    ...folders.map((folder) => ({ id: folder.id, label: folder.name, isFolder: true, position: folder.position })),
    ...categories.map((category) => ({ id: category.id, label: category.name, isFolder: false, position: category.position })),
  ];
  const options = entries.map((entry) => {
    const listIds = entry.isFolder ? descendantListsOf(entry.id) : [entry.id];
    const entryWords = listIds.flatMap((listId) => wordsByCategory.get(listId) ?? []);
    return {
      value: entry.isFolder ? FOLDER_PREFIX + entry.id : entry.id,
      label: entry.label,
      progress: getLearningProgress(entryWords),
    };
  });
  if (excludeFavorites) return options;
  const favoriteWords = words.filter((word) => word.is_favorite);
  return [
    { value: FAVORITES_OPTION_ID, label: 'Favoriler', progress: getLearningProgress(favoriteWords) },
    ...options,
  ];
}
