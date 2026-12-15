import type { ImageSource } from '@/lib/vocabulary';

export type SentenceLearningStatus = 'not_studied' | 'learned' | 'review';

export const SENTENCE_LEARNING_STATUS_OPTIONS: { value: SentenceLearningStatus; label: string }[] = [
  { value: 'not_studied', label: 'Öğrenilmedi' },
  { value: 'learned', label: 'Öğrenildi' },
  { value: 'review', label: 'Tekrar edilmeli' },
];

export const SENTENCE_GAME_IDS = [
  'sentence-flashcards',
  'sentence-choose-fi',
  'sentence-choose-tr',
  'sentence-matching',
  'sentence-listen-choose-tr',
  'sentence-fill-blank',
  'sentence-order-words',
  'sentence-listen-order-words',
  'sentence-type-fi',
  'sentence-listen-fi-tr',
  'sentence-listen-tr-fi',
] as const;

export type SentenceGameId = (typeof SENTENCE_GAME_IDS)[number];
export type SentenceQuizGameId = Exclude<SentenceGameId, 'sentence-listen-fi-tr' | 'sentence-listen-tr-fi'>;

export interface SentenceList {
  id: string;
  name: string;
  position: number;
  created_at: string;
}

export interface SentenceGameProgressEntry {
  attempted: boolean;
  mastered: boolean;
  wrong?: boolean;
}

export type SentenceGameProgressMap = Partial<Record<SentenceGameId, SentenceGameProgressEntry>>;

export interface Sentence {
  id: string;
  finnish: string;
  turkish: string;
  list_id: string | null;
  grammar_note: string | null;
  focus_expression: string | null;
  image_url: string | null;
  image_source: ImageSource | null;
  image_credit: string | null;
  is_favorite: boolean;
  learning_status: SentenceLearningStatus;
  learning_status_manual: boolean;
  completed_game_types: string[];
  game_progress: SentenceGameProgressMap;
  correct_count: number;
  wrong_count: number;
  review_count: number;
  learned_at: string | null;
  last_studied_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SentenceFormValues {
  finnish: string;
  turkish: string;
  list_id: string | null;
  grammar_note: string | null;
  focus_expression: string | null;
  image_url: string | null;
  image_source: ImageSource | null;
  image_credit: string | null;
}

export const SENTENCE_LIST_NAME_MAX = 80;
export const SENTENCE_FINNISH_MAX = 500;
export const SENTENCE_TURKISH_MAX = 500;
export const SENTENCE_NOTE_MAX = 1000;
export const SENTENCE_FOCUS_MAX = 120;

export function normalizeFinnishSentence(text: string): string {
  return text.trim().toLocaleLowerCase('fi-FI').replace(/\s+/g, ' ');
}

export function foldForSearchSentence(text: string): string {
  return text.trim().toLocaleLowerCase('tr-TR');
}

export function findDuplicateSentences(
  sentences: Sentence[],
  finnish: string,
  excludeId: string | null,
): Sentence[] {
  const target = normalizeFinnishSentence(finnish);
  if (target === '') return [];
  return sentences.filter((s) => s.deleted_at === null && s.id !== excludeId && normalizeFinnishSentence(s.finnish) === target);
}

export function findDuplicateSentenceLists(lists: SentenceList[], name: string, excludeId: string | null): SentenceList[] {
  const target = name.trim().toLocaleLowerCase('tr-TR');
  if (target === '') return [];
  return lists.filter((list) => list.id !== excludeId && list.name.trim().toLocaleLowerCase('tr-TR') === target);
}

// --- Oyun ilerlemesi (kelime sisteminden bağımsız) ---

export const SENTENCE_REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60, 120, 240, 365];
export const SENTENCE_REVIEW_CORRECT_GAMES_THRESHOLD = 2;
export const SENTENCE_LEARNING_GAME_IDS: SentenceGameId[] = [...SENTENCE_GAME_IDS];

export function isSentenceGameMastered(sentence: Sentence, gameId: SentenceGameId): boolean {
  return sentence.game_progress[gameId]?.mastered === true;
}

export function isSentenceGameWrong(sentence: Sentence, gameId: SentenceGameId): boolean {
  const entry = sentence.game_progress[gameId];
  return entry?.attempted === true && entry.mastered === false;
}

export function getSentenceMasteredGameCount(sentence: Sentence): number {
  return SENTENCE_LEARNING_GAME_IDS.filter((id) => isSentenceGameMastered(sentence, id)).length;
}

function nextSentenceStatus(sentence: Sentence): SentenceLearningStatus {
  if (sentence.learning_status === 'learned') return 'learned';
  const masteredCount = getSentenceMasteredGameCount(sentence);
  if (masteredCount >= SENTENCE_LEARNING_GAME_IDS.length) return 'learned';
  if (sentence.learning_status === 'review' && masteredCount >= SENTENCE_REVIEW_CORRECT_GAMES_THRESHOLD) return 'learned';
  return sentence.learning_status;
}

// Kelime tarafındaki buildFullyMasteredProgress gibi: cümle öğrenildi durumuna
// geçtiğinde tüm oyun kayıtları tamamlanmış olarak işaretlenir.
function isFullyMasteredSentenceProgress(progress: SentenceGameProgressMap): boolean {
  return SENTENCE_LEARNING_GAME_IDS.every((gameId) => progress[gameId]?.mastered === true);
}

function buildFullyMasteredSentenceProgress(existing: SentenceGameProgressMap): SentenceGameProgressMap {
  const next: SentenceGameProgressMap = { ...existing };
  for (const gameId of SENTENCE_LEARNING_GAME_IDS) {
    next[gameId] = { attempted: true, mastered: true, wrong: false };
  }
  return next;
}

export interface SentenceProgressPatch {
  correct_count: number;
  wrong_count: number;
  last_studied_at: string;
  learned_at: string | null;
  review_count: number;
  learning_status: SentenceLearningStatus;
  learning_status_manual: boolean;
  completed_game_types: string[];
  game_progress: SentenceGameProgressMap;
}

function withEntry(sentence: Sentence, gameId: SentenceGameId, entry: SentenceGameProgressEntry): SentenceGameProgressMap {
  return { ...sentence.game_progress, [gameId]: entry };
}

export function getSentenceQuizPatch(
  sentence: Sentence,
  gameId: SentenceQuizGameId,
  correct: boolean,
  nowIso: string,
): SentenceProgressPatch {
  const entry = sentence.game_progress[gameId];
  const nextEntry: SentenceGameProgressEntry = correct
    ? { attempted: true, mastered: true, wrong: entry?.wrong }
    : { attempted: true, mastered: false, wrong: true };
  const progress = withEntry(sentence, gameId, nextEntry);
  const nextStatus = nextSentenceStatus({ ...sentence, game_progress: progress });
  const becameLearned = nextStatus === 'learned' && sentence.learning_status !== 'learned';
  const finalProgress = becameLearned && !isFullyMasteredSentenceProgress(progress)
    ? buildFullyMasteredSentenceProgress(progress)
    : progress;
  const completed = SENTENCE_LEARNING_GAME_IDS.filter((id) => finalProgress[id]?.mastered === true);
  return {
    correct_count: sentence.correct_count + (correct ? 1 : 0),
    wrong_count: sentence.wrong_count + (correct ? 0 : 1),
    last_studied_at: nowIso,
    learned_at: becameLearned ? (sentence.learned_at ?? nowIso) : sentence.learned_at,
    review_count: becameLearned && sentence.learning_status === 'review' ? sentence.review_count + 1 : sentence.review_count,
    learning_status: nextStatus,
    learning_status_manual: sentence.learning_status_manual,
    completed_game_types: completed,
    game_progress: finalProgress,
  };
}

export function getSentenceGameCompletionPatch(sentence: Sentence, gameId: SentenceGameId, nowIso: string): SentenceProgressPatch {
  const entry = sentence.game_progress[gameId];
  const progress = withEntry(sentence, gameId, { attempted: true, mastered: true, wrong: entry?.wrong });
  const nextStatus = nextSentenceStatus({ ...sentence, game_progress: progress });
  const becameLearned = nextStatus === 'learned' && sentence.learning_status !== 'learned';
  const finalProgress = becameLearned && !isFullyMasteredSentenceProgress(progress)
    ? buildFullyMasteredSentenceProgress(progress)
    : progress;
  const completed = SENTENCE_LEARNING_GAME_IDS.filter((id) => finalProgress[id]?.mastered === true);
  return {
    correct_count: sentence.correct_count,
    wrong_count: sentence.wrong_count,
    last_studied_at: nowIso,
    learned_at: becameLearned ? (sentence.learned_at ?? nowIso) : sentence.learned_at,
    review_count: becameLearned && sentence.learning_status === 'review' ? sentence.review_count + 1 : sentence.review_count,
    learning_status: nextStatus,
    learning_status_manual: sentence.learning_status_manual,
    completed_game_types: completed,
    game_progress: finalProgress,
  };
}

// --- Toplu filtreleme/sıralama yardımcıları ---

export type SentenceOrder = 'added' | 'alphabetical' | 'random';

export const SENTENCE_ORDER_OPTIONS: { value: SentenceOrder; label: string }[] = [
  { value: 'added', label: 'Eklenme sırası' },
  { value: 'alphabetical', label: 'Fince alfabetik' },
  { value: 'random', label: 'Rastgele' },
];

export interface SentenceFilters {
  search: string;
  listIds: string[];
  statuses: SentenceLearningStatus[];
  favoritesOnly: boolean;
  noImage: boolean;
  wrongOnly: boolean;
}

export const EMPTY_SENTENCE_FILTERS: SentenceFilters = {
  search: '',
  listIds: [],
  statuses: [],
  favoritesOnly: false,
  noImage: false,
  wrongOnly: false,
};

export const ALL_SENTENCE_STATUSES: SentenceLearningStatus[] = ['not_studied', 'learned', 'review'];

export function filterSentences(sentences: Sentence[], filters: SentenceFilters): Sentence[] {
  const search = foldForSearchSentence(filters.search);
  return sentences.filter((sentence) => {
    if (search !== '' && !sentence.finnish.toLocaleLowerCase('fi-FI').includes(search) && !sentence.turkish.toLocaleLowerCase('tr-TR').includes(search)) {
      return false;
    }
    if (filters.favoritesOnly && !sentence.is_favorite) return false;
    if (filters.noImage && sentence.image_url) return false;
    if (filters.wrongOnly && !SENTENCE_GAME_IDS.some((id) => isSentenceGameWrong(sentence, id))) return false;
    if (filters.statuses.length > 0 && !filters.statuses.includes(sentence.learning_status)) return false;
    if (filters.listIds.length > 0 && (sentence.list_id === null || !filters.listIds.includes(sentence.list_id))) return false;
    return true;
  });
}

export function sortSentences(sentences: Sentence[], order: SentenceOrder): Sentence[] {
  const result = [...sentences];
  if (order === 'alphabetical') {
    result.sort((a, b) => a.finnish.localeCompare(b.finnish, 'fi-FI'));
  } else if (order === 'random') {
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
  } else {
    result.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  return result;
}

export interface SentenceLearningProgress {
  learned: number;
  review: number;
  wrong: number;
  total: number;
}

export function getSentenceProgress(sentences: Sentence[]): SentenceLearningProgress {
  return {
    learned: sentences.filter((s) => s.learning_status === 'learned').length,
    review: sentences.filter((s) => s.learning_status === 'review').length,
    wrong: sentences.filter((s) => SENTENCE_GAME_IDS.some((id) => isSentenceGameWrong(s, id))).length,
    total: sentences.length,
  };
}

// Oyun bazlı ilerleme: her oyunun ilerlemesi yalnızca kendi oyun kaydına göre hesaplanır
// (kelime tarafındaki getGameProgress(pool, gameId) yaklaşımının cümle karşılığı).
export function getSentenceGameProgress(sentences: Sentence[], gameId: SentenceGameId): SentenceLearningProgress {
  return {
    learned: sentences.filter((s) => isSentenceGameMastered(s, gameId)).length,
    review: 0,
    wrong: sentences.filter((s) => isSentenceGameWrong(s, gameId)).length,
    total: sentences.length,
  };
}
