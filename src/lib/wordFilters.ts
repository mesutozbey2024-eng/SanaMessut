import { foldForSearch, type Category, type Folder, type LearningStatus, type Word } from '@/lib/vocabulary';

export type { Folder };

export interface WordFilters {
  search: string;
  categoryIds: string[];
  statuses: LearningStatus[];
  favoritesOnly: boolean;
  noImage: boolean;
}

export const EMPTY_WORD_FILTERS: WordFilters = {
  search: '',
  categoryIds: [],
  statuses: [],
  favoritesOnly: false,
  noImage: false,
};


export const FAVORITES_OPTION_ID = '__favorites__';
export const ALL_WORDS_OPTION_ID = '__all_words__';
export const FOLDER_PREFIX = 'folder:';

export function isCategoryInFolder(category: Category | undefined, folderId: string, folders: Folder[]): boolean {
  if (!category) return false;
  let current = category.folder_id ?? null;
  while (current) {
    if (current === folderId) return true;
    current = folders.find((folder) => folder.id === current)?.parent_id ?? null;
  }
  return false;
}

// 'folder:<id>' seçimlerini o klasörün altındaki tüm listelerin kimliklerine genişletir;
// diğer değerler (liste kimlikleri, favoriler, tüm kelimeler) aynen kalır.
export function expandFolderCategoryIds(
  categoryIds: string[],
  folders: Folder[],
  categories: Category[],
): string[] {
  const hasFolder = categoryIds.some((id) => id.startsWith(FOLDER_PREFIX));
  if (!hasFolder) return categoryIds;
  const expanded = new Set<string>();
  for (const id of categoryIds) {
    if (!id.startsWith(FOLDER_PREFIX)) {
      expanded.add(id);
      continue;
    }
    const folderId = id.slice(FOLDER_PREFIX.length);
    for (const category of categories) {
      if (isCategoryInFolder(category, folderId, folders)) expanded.add(category.id);
    }
  }
  return [...expanded];
}

export function matchesCategories(
  word: Pick<Word, 'category_id' | 'is_favorite'>,
  categoryIds: string[],
  folders?: Folder[],
  categories?: Category[],
): boolean {
  if (categoryIds.length === 0 || categoryIds.includes(ALL_WORDS_OPTION_ID)) return true;
  const category = categories && word.category_id ? categories.find((item) => item.id === word.category_id) : undefined;
  return categoryIds.some((id) => {
    if (id === FAVORITES_OPTION_ID) return word.is_favorite;
    if (id.startsWith(FOLDER_PREFIX)) {
      if (!folders || !categories) return false;
      return isCategoryInFolder(category, id.slice(FOLDER_PREFIX.length), folders);
    }
    return word.category_id === id;
  });
}

export const ALL_LEARNING_STATUSES: LearningStatus[] = ['learned', 'not_studied', 'review'];

export interface WordSelectionFilters {
  categoryIds: string[];
  learningStatuses: LearningStatus[];
  favoritesOnly: boolean;
}

export function matchesSelectionFilters(
  word: Word,
  filters: WordSelectionFilters,
  folders?: Folder[],
  categories?: Category[],
): boolean {
  if (!matchesCategories(word, filters.categoryIds, folders, categories)) return false;
  if (filters.favoritesOnly && !word.is_favorite) return false;
  return filters.learningStatuses.includes(word.learning_status);
}

export function filterWords(words: Word[], filters: WordFilters, folders?: Folder[], categories?: Category[]): Word[] {
  const query = foldForSearch(filters.search);
  return words.filter((word) => {
    if (query && !foldForSearch(word.finnish).includes(query) && !foldForSearch(word.turkish).includes(query)) {
      return false;
    }
    if (!matchesCategories(word, filters.categoryIds, folders, categories)) return false;
    if (filters.statuses.length > 0 && !filters.statuses.includes(word.learning_status)) return false;
    if (filters.noImage && word.image_url) return false;
    if (filters.favoritesOnly && !word.is_favorite) return false;
    return true;
  });
}
