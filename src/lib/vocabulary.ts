import type { GameId } from '@/lib/games/types';

export type LearningStatus = 'not_studied' | 'learned' | 'review';

export type ImageSource = 'upload' | 'ai_generated' | 'google_ai_mode';

export const LEARNING_STATUS_OPTIONS: { value: LearningStatus; label: string }[] = [
  { value: 'not_studied', label: 'Öğrenilmedi' },
  { value: 'learned', label: 'Öğrenildi' },
  { value: 'review', label: 'Tekrar edilmeli' },
];

export const DEFAULT_CATEGORY_NAMES = [
  'İnsanlar',
  'Yiyecekler ve İçecekler',
  'Giyim',
  'Ev',
  'Hayvanlar',
];

export interface Category {
  id: string;
  name: string;
  position: number;
  folder_id: string | null;
  created_at: string;
}

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  position: number;
  created_at: string;
}

export interface GameProgressEntry {
  attempted: boolean;
  mastered: boolean;
  wrong?: boolean;
}

export type GameProgressMap = Partial<Record<GameId, GameProgressEntry>>;

export interface Word {
  id: string;
  finnish: string;
  turkish: string;
  category_id: string | null;
  subcategory_id: string | null;
  image_url: string | null;
  image_source: ImageSource | null;
  image_credit: string | null;
  example_fi: string | null;
  example_tr: string | null;
  grammar_note: string | null;
  is_favorite: boolean;
  learning_status: LearningStatus;
  learning_status_manual: boolean;
  completed_game_types: string[];
  game_progress: GameProgressMap;
  correct_count: number;
  wrong_count: number;
  review_count: number;
  learned_at: string | null;
  last_studied_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WordFormValues {
  finnish: string;
  turkish: string;
  category_id: string | null;
  image_url: string | null;
  image_source: ImageSource | null;
  image_credit: string | null;
  example_fi: string | null;
  example_tr: string | null;
  grammar_note: string | null;
}

export function foldForSearch(text: string): string {
  return text.trim().toLocaleLowerCase('tr-TR');
}

export function normalizeFinnish(text: string): string {
  return text.trim().toLocaleLowerCase('fi-FI');
}
