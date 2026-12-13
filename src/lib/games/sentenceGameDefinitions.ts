import {
  Headphones,
  Layers,
  Link,
  ListChecks,
  Puzzle,
  Search,
  SortAsc,
  Type,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import type { SentenceGameId, SentenceQuizGameId } from '@/lib/sentences';

export interface SentenceGameDefinition {
  id: SentenceGameId;
  title: string;
  description: string;
  icon: LucideIcon;
  /** Number of answer options (null = not a choice game). */
  optionCount: number | null;
  isListening?: boolean;
}

export const SENTENCE_GAME_DEFINITIONS: SentenceGameDefinition[] = [
  {
    id: 'sentence-flashcards',
    title: '1. Cümle Kartları',
    description: 'Cümle kartlarını çevirin, dinleyin, bildiklerinizi işaretleyin.',
    icon: Layers,
    optionCount: null,
  },
  {
    id: 'sentence-choose-fi',
    title: '2. Fincesini Seç',
    description: 'Türkçe cümleyi görün, doğru Fince cümleyi seçin.',
    icon: ListChecks,
    optionCount: 4,
  },
  {
    id: 'sentence-choose-tr',
    title: '3. Türkçesini Seç',
    description: 'Fince cümleyi görün, doğru Türkçe anlamı seçin.',
    icon: ListChecks,
    optionCount: 4,
  },
  {
    id: 'sentence-matching',
    title: '4. Fince-Türkçe Cümle Eşleştirme',
    description: 'Fince ve Türkçe cümle çiftlerini eşleştirin.',
    icon: Link,
    optionCount: null,
  },
  {
    id: 'sentence-listen-choose-tr',
    title: '5. Fince Dinle Türkçesini Seç',
    description: 'Fince cümleyi dinleyin, doğru Türkçe anlamı seçin.',
    icon: Headphones,
    optionCount: 4,
  },
  {
    id: 'sentence-fill-blank',
    title: '6. Cümledeki Eksik Kelimeyi Bul',
    description: 'Cümledeki boşluğa düşen ifadeyi bulun.',
    icon: Search,
    optionCount: 4,
  },
  {
    id: 'sentence-order-words',
    title: '7. Fince Kelimeleri Sıralama',
    description: 'Karışık kelimelerden Fince cümleyi kurun.',
    icon: SortAsc,
    optionCount: null,
  },
  {
    id: 'sentence-listen-order-words',
    title: '8. Dinle ve Kelimeleri Sırala',
    description: 'Cümleyi dinleyin, kelimeleri doğru sıraya dizin.',
    icon: SortAsc,
    optionCount: null,
    isListening: true,
  },
  {
    id: 'sentence-type-fi',
    title: '9. Fince Cümleyi Yaz',
    description: 'Türkçe anlamdan yola çıkarak Fince cümleyi yazın.',
    icon: Type,
    optionCount: null,
  },
  {
    id: 'sentence-listen-fi-tr',
    title: '10. Fince-Türkçe Dinleme',
    description: 'Cümleleri önce Fince, sonra Türkçe olarak dinleyin.',
    icon: Volume2,
    optionCount: null,
    isListening: true,
  },
  {
    id: 'sentence-listen-tr-fi',
    title: '11. Türkçe-Fince Dinleme',
    description: 'Cümleleri önce Türkçe, sonra Fince olarak dinleyin.',
    icon: Volume2,
    optionCount: null,
    isListening: true,
  },
];

export function getSentenceGameDefinition(id: SentenceGameId): SentenceGameDefinition {
  const definition = SENTENCE_GAME_DEFINITIONS.find((item) => item.id === id);
  if (!definition) throw new Error(`Bilinmeyen cümle oyunu: ${id}`);
  return definition;
}

export function isSentenceQuizGame(id: SentenceGameId): id is SentenceQuizGameId {
  return id !== 'sentence-flashcards' && id !== 'sentence-listen-fi-tr' && id !== 'sentence-listen-tr-fi';
}

export function getNextSentenceGameDefinition(currentId: SentenceGameId): SentenceGameDefinition | null {
  const index = SENTENCE_GAME_DEFINITIONS.findIndex((item) => item.id === currentId);
  if (index === -1 || index + 1 >= SENTENCE_GAME_DEFINITIONS.length) return null;
  return SENTENCE_GAME_DEFINITIONS[index + 1];
}

export const PUZZLE_ICON = Puzzle;
